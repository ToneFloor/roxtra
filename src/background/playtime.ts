// Local playtime tracker. Runs only while the `playtime.track` setting is on (default OFF).
// MV3 service workers sleep, so nothing is kept in memory between wakes: an alarm (1 min) wakes the worker,
// every fact it needs (settings, user id, CSRF token, back-off deadline, totals) lives in chrome.storage.
// Per wake: at most one users/authenticated call (cached 10 min) and one presence call. Nothing is sent anywhere
// except to roblox.com with the user's own session; the totals never leave the browser.
//
// This one presence poll is shared: the friend notifications (src/background/notify.ts) register a PresenceHook that
// adds the watched friends' ids to the SAME request (never a second loop) and receives the answer. When playtime
// tracking is off but the hook wants friends, the alarm runs for the hook only; the user's own id is still looked up (cached
// 10 minutes) because the watched friends and the log belong to that account, but it is not put in the presence request.
// Playtime is stored PER ROBLOX ACCOUNT (keys carry the user id, src/shared/userScope.ts); with no known user nothing is written.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { presenceIds } from "../shared/notify";
import { BACKOFF_MIN, HttpError, LOGGED_OUT_MIN, forgetUserId, getJson, userId } from "./rbx";
import {
  K_GAMES, K_META, K_MONTH, K_RECENT, addTick, dayKey, expiredMonthKeys, migratePlaytime, monthKeysBack, monthOf, parsePresence,
  pruneDays, type DayMap, type GameInfo, type Meta, type Session,
} from "../shared/playtime";
import { K_LAST_USER, baseOf, lastUser, rememberUser, scopedKey } from "../shared/userScope";

const ALARM = "rx-playtime";
const SETTINGS_KEY = "roxtra.settings";
const S_UID_KEY = "rx.pt.uid"; // storage.session key the id cache in ./rbx uses
const PRESENCE = "https://presence.roblox.com/v1/presence/users";
const MIN_GAP = 45_000;        // ignore a second tick this soon after the last one (duplicate wakes)

export type TickStatus = "off" | "backoff" | "offline" | "toosoon" | "busy" | "loggedout" | "ratelimited" | "error" | "idle" | "playing" | "watching";
export type TickDeps = { fetch?: typeof fetch; now?: number; online?: boolean };

/** A second consumer of the presence poll. `wants(s)` = the feature is switched on (cheap, no storage); `ids` = friend ids of ONE
 *  account to add to the request (<= 50; [] = nobody to watch); `handle` gets the raw answer after tracking is done, with the
 *  account it belongs to (its errors never affect tracking); `keys` = storage keys whose change can change `ids` (so the alarm
 *  is re-evaluated; scoped keys match by their base name). */
export type PresenceHook = {
  keys: string[];
  wants(s: Settings): boolean;
  ids(s: Settings, uid: number): Promise<number[]>;
  handle(json: unknown, now: number, s: Settings, ids: number[], f: typeof fetch, uid: number): Promise<void>;
};
let hook: PresenceHook | null = null;
export function setPresenceHook(h: PresenceHook | null) { hook = h; void ensureAlarm(); }
const hookWants = (s: Settings): boolean => { try { return !!hook && hook.wants(s); } catch { return false; } };
const hookIds = async (s: Settings, uid: number): Promise<number[]> => { try { return hook && uid > 0 ? await hook.ids(s, uid) : []; } catch { return []; } };

const readMeta = async (): Promise<Meta> => ((await chrome.storage.local.get(K_META))[K_META] as Meta | undefined) ?? {};
const writeMeta = async (m: Meta, patch: Meta) => { await chrome.storage.local.set({ [K_META]: { ...m, ...patch } }); };

let running = false;

/** One poll. Safe to call at any time; exported for tests (real polling is only ever triggered by the alarm). */
export async function runTick(deps: TickDeps = {}): Promise<TickStatus> {
  if (running) return "busy"; // in-memory lock only guards overlapping calls inside ONE awake worker
  running = true;
  try { return await tick(deps); } finally { running = false; }
}

async function tick(deps: TickDeps): Promise<TickStatus> {
  const now = deps.now ?? Date.now();
  const f = deps.fetch ?? fetch;
  const s = await loadSettings();
  const wantSelf = s["playtime.track"] === true;
  const wantFriends = hookWants(s);
  const hint = (await lastUser(chrome.storage.local)) ?? 0; // who the last poll was for; only decides whether a poll is worth making
  let watch = wantFriends && hint ? await hookIds(s, hint) : [];
  // nothing to do: tracking off and (friends off, or we know whose friends and there are none to watch)
  if (!wantSelf && !(wantFriends && (!hint || watch.length))) { await chrome.alarms?.clear(ALARM); return "off"; }
  const meta = await readMeta();
  if (meta.backoffUntil && now < meta.backoffUntil) return "backoff";
  const online = deps.online ?? (typeof navigator === "undefined" || navigator.onLine !== false);
  if (!online) return "offline"; // no request at all
  if (meta.lastTick && now - meta.lastTick >= 0 && now - meta.lastTick < MIN_GAP) return "toosoon";
  await writeMeta(meta, { lastTick: now }); // claim this minute before any await on the network
  meta.lastTick = now;

  let presence: Exclude<ReturnType<typeof parsePresence>, null> = { inGame: false };
  let json: unknown;
  let uid = 0;
  try {
    uid = await userId(f, now); // every stored fact below belongs to this account
    await rememberUser(chrome.storage.local, uid);
    if (wantFriends && uid !== hint) watch = await hookIds(s, uid); // the signed-in account changed since the last poll
    if (!wantSelf && !watch.length) { await chrome.alarms?.clear(ALARM); return "off"; }
    json = await getJson(f, PRESENCE, { method: "POST", body: JSON.stringify({ userIds: presenceIds(wantSelf ? uid : 0, watch) }) });
    if (wantSelf) {
      const p = parsePresence(json, uid);
      if (!p) throw new HttpError(0); // malformed answer: count nothing, back off a little
      presence = p;
    } else if (!Array.isArray((json as { userPresences?: unknown })?.userPresences)) throw new HttpError(0);
  } catch (e) {
    const err = e instanceof HttpError ? e : new HttpError(0);
    if (err.status === 401) {
      await forgetUserId();
      await writeMeta(meta, { backoffUntil: now + LOGGED_OUT_MIN * 60_000, status: "loggedout", statusAt: now });
      return "loggedout";
    }
    const step = Math.min(meta.backoffStep ?? 0, BACKOFF_MIN.length - 1);
    const wait = Math.max(BACKOFF_MIN[step] * 60_000, err.retryAfter * 1000);
    await writeMeta(meta, { backoffStep: step + 1, backoffUntil: now + wait, status: err.status === 429 ? "ratelimited" : "error", statusAt: now });
    return err.status === 429 ? "ratelimited" : "error";
  }

  const today = dayKey(now);
  const patch: Meta = { backoffStep: 0, backoffUntil: 0, lastOk: now, status: presence.inGame ? "playing" : "idle", statusAt: now };
  if (wantSelf) await migratePlaytime(chrome.storage.local, uid, now); // legacy unscoped data goes to this account, once
  if (wantSelf && presence.inGame) {
    const mk = scopedKey(K_MONTH + monthOf(today), uid), kr = scopedKey(K_RECENT, uid), kg = scopedKey(K_GAMES, uid);
    if (mk && kr && kg) {
      const got = await chrome.storage.local.get([mk, kr, kg]);
      const next = addTick(
        { month: (got[mk] as DayMap) ?? {}, recent: (got[kr] as Session[]) ?? [], games: (got[kg] as Record<string, GameInfo>) ?? {} },
        { u: presence.u, p: presence.p, rp: presence.rp }, now);
      await chrome.storage.local.set({ [mk]: next.month, [kr]: next.recent, [kg]: next.games });
    }
  }
  if (meta.lastPrune !== today) { await pruneStorage(today); patch.lastPrune = today; }
  await writeMeta(meta, patch);
  if (watch.length && hook) { try { await hook.handle(json, now, s, watch, f, uid); } catch { /* notifications must never break tracking */ } }
  return !wantSelf ? "watching" : presence.inGame ? "playing" : "idle";
}

/** Once a day: delete month shards (of every saved account) that are fully expired and trim each account's oldest shard. */
async function pruneStorage(today: string) {
  const all = await chrome.storage.local.get(null);
  const dead = expiredMonthKeys(Object.keys(all), today);
  if (dead.length) await chrome.storage.local.remove(dead);
  const oldest = monthKeysBack(today).pop()!;
  for (const key of Object.keys(all)) {
    if (baseOf(key) !== oldest) continue;
    const shard = all[key] as DayMap | undefined;
    if (!shard) continue;
    const kept = pruneDays(shard, today);
    if (kept !== shard) await chrome.storage.local.set({ [key]: kept });
  }
}

/** Create or clear the alarm to match the setting. Cheap and idempotent; runs on every worker wake. */
export async function ensureAlarm(): Promise<void> {
  if (!chrome.alarms) return;
  const s = await loadSettings();
  // no network here: the last account the worker saw decides whether friends are worth polling (a cold start polls once to learn it)
  const hint = (await lastUser(chrome.storage.local)) ?? 0;
  const on = s["playtime.track"] === true || (hookWants(s) && (!hint || (await hookIds(s, hint)).length > 0));
  const has = await chrome.alarms.get(ALARM);
  if (on && !has) chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: 1 });
  else if (!on && has) await chrome.alarms.clear(ALARM);
}

// Listeners are registered synchronously at top level so alarm wake-ups are never missed.
chrome.alarms?.onAlarm.addListener((a) => { if (a.name === ALARM) void runTick(); });
chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && (c[SETTINGS_KEY] || Object.keys(c).some((k) => hook?.keys.includes(baseOf(k))))) void ensureAlarm(); });
// The cached user id is dropped when the account switcher changes the session (or a 401 says we are logged out): forget the
// "last account" hint too and re-evaluate, so the next poll learns who is signed in now (forgetUserId lives in ./rbx).
chrome.storage.onChanged.addListener((c, area) => { if (area === "session" && c[S_UID_KEY] && c[S_UID_KEY].newValue === undefined) void chrome.storage.local.remove(K_LAST_USER).then(() => ensureAlarm()); });
chrome.runtime.onInstalled?.addListener(() => void ensureAlarm());
chrome.runtime.onStartup?.addListener(() => void ensureAlarm());
chrome.runtime.onMessage.addListener((msg, sender) => {
  // the game-page chip asks us to open the Playtime page (a web page cannot open extension pages itself)
  if (msg?.type === "rx-open-playtime" && sender.id === chrome.runtime.id) chrome.tabs.create({ url: chrome.runtime.getURL("options/playtime.html") });
});
void ensureAlarm();
(globalThis as { __rxPlaytime?: unknown }).__rxPlaytime = { runTick, ensureAlarm, setPresenceHook };
