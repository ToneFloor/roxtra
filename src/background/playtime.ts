// Local playtime tracker. Runs only while the `playtime.track` setting is on (default OFF).
// MV3 service workers sleep, so nothing is kept in memory between wakes: an alarm (1 min) wakes the worker,
// every fact it needs (settings, user id, CSRF token, back-off deadline, totals) lives in chrome.storage.
// Per wake: at most one users/authenticated call (cached 10 min) and one presence call. Nothing is sent anywhere
// except to roblox.com with the user's own session; the totals never leave the browser.
//
// This one presence poll is shared: the friend notifications (src/background/notify.ts) register a PresenceHook that
// adds the watched friends' ids to the SAME request (never a second loop) and receives the answer. When playtime
// tracking is off but the hook wants friends, the alarm runs for the hook only and the user's own id is not even looked up.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { presenceIds } from "../shared/notify";
import { BACKOFF_MIN, HttpError, LOGGED_OUT_MIN, forgetUserId, getJson, userId } from "./rbx";
import {
  K_GAMES, K_META, K_MONTH, K_RECENT, addTick, dayKey, expiredMonthKeys, monthKeysBack, monthOf, parsePresence,
  pruneDays, type DayMap, type GameInfo, type Meta, type Session,
} from "../shared/playtime";

const ALARM = "rx-playtime";
const SETTINGS_KEY = "roxtra.settings";
const PRESENCE = "https://presence.roblox.com/v1/presence/users";
const MIN_GAP = 45_000;        // ignore a second tick this soon after the last one (duplicate wakes)

export type TickStatus = "off" | "backoff" | "offline" | "toosoon" | "busy" | "loggedout" | "ratelimited" | "error" | "idle" | "playing" | "watching";
export type TickDeps = { fetch?: typeof fetch; now?: number; online?: boolean };

/** A second consumer of the presence poll. `ids` = friend ids to add to the request (<= 50; [] = not wanted, e.g. setting off);
 *  `handle` gets the raw answer after tracking is done (its errors never affect tracking); `keys` = storage keys whose change
 *  can change `ids` (so the alarm is re-evaluated). */
export type PresenceHook = {
  keys: string[];
  ids(s: Settings): Promise<number[]>;
  handle(json: unknown, now: number, s: Settings, ids: number[], f: typeof fetch): Promise<void>;
};
let hook: PresenceHook | null = null;
export function setPresenceHook(h: PresenceHook | null) { hook = h; void ensureAlarm(); }
const hookIds = async (s: Settings): Promise<number[]> => { try { return hook ? await hook.ids(s) : []; } catch { return []; } };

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
  const watch = await hookIds(s);
  if (!wantSelf && !watch.length) { await chrome.alarms?.clear(ALARM); return "off"; }
  const meta = await readMeta();
  if (meta.backoffUntil && now < meta.backoffUntil) return "backoff";
  const online = deps.online ?? (typeof navigator === "undefined" || navigator.onLine !== false);
  if (!online) return "offline"; // no request at all
  if (meta.lastTick && now - meta.lastTick >= 0 && now - meta.lastTick < MIN_GAP) return "toosoon";
  await writeMeta(meta, { lastTick: now }); // claim this minute before any await on the network
  meta.lastTick = now;

  let presence: Exclude<ReturnType<typeof parsePresence>, null> = { inGame: false };
  let json: unknown;
  try {
    const uid = wantSelf ? await userId(f, now) : 0; // notifications only: no need to know who we are
    json = await getJson(f, PRESENCE, { method: "POST", body: JSON.stringify({ userIds: presenceIds(uid, watch) }) });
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
  if (wantSelf && presence.inGame) {
    const mk = K_MONTH + monthOf(today);
    const got = await chrome.storage.local.get([mk, K_RECENT, K_GAMES]);
    const next = addTick(
      { month: (got[mk] as DayMap) ?? {}, recent: (got[K_RECENT] as Session[]) ?? [], games: (got[K_GAMES] as Record<string, GameInfo>) ?? {} },
      { u: presence.u, p: presence.p, rp: presence.rp }, now);
    await chrome.storage.local.set({ [mk]: next.month, [K_RECENT]: next.recent, [K_GAMES]: next.games });
  }
  if (meta.lastPrune !== today) { await pruneStorage(today); patch.lastPrune = today; }
  await writeMeta(meta, patch);
  if (watch.length && hook) { try { await hook.handle(json, now, s, watch, f); } catch { /* notifications must never break tracking */ } }
  return !wantSelf ? "watching" : presence.inGame ? "playing" : "idle";
}

/** Once a day: delete month shards that are fully expired and trim the oldest shard. */
async function pruneStorage(today: string) {
  const all = await chrome.storage.local.get(null);
  const dead = expiredMonthKeys(Object.keys(all), today);
  if (dead.length) await chrome.storage.local.remove(dead);
  const oldest = monthKeysBack(today).pop()!;
  const shard = all[oldest] as DayMap | undefined;
  if (shard) {
    const kept = pruneDays(shard, today);
    if (kept !== shard) await chrome.storage.local.set({ [oldest]: kept });
  }
}

/** Create or clear the alarm to match the setting. Cheap and idempotent; runs on every worker wake. */
export async function ensureAlarm(): Promise<void> {
  if (!chrome.alarms) return;
  const s = await loadSettings();
  const on = s["playtime.track"] === true || (await hookIds(s)).length > 0;
  const has = await chrome.alarms.get(ALARM);
  if (on && !has) chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: 1 });
  else if (!on && has) await chrome.alarms.clear(ALARM);
}

// Listeners are registered synchronously at top level so alarm wake-ups are never missed.
chrome.alarms?.onAlarm.addListener((a) => { if (a.name === ALARM) void runTick(); });
chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && (c[SETTINGS_KEY] || hook?.keys.some((k) => k in c))) void ensureAlarm(); });
chrome.runtime.onInstalled?.addListener(() => void ensureAlarm());
chrome.runtime.onStartup?.addListener(() => void ensureAlarm());
chrome.runtime.onMessage.addListener((msg, sender) => {
  // the game-page chip asks us to open the Playtime page (a web page cannot open extension pages itself)
  if (msg?.type === "rx-open-playtime" && sender.id === chrome.runtime.id) chrome.tabs.create({ url: chrome.runtime.getURL("options/playtime.html") });
});
void ensureAlarm();
(globalThis as { __rxPlaytime?: unknown }).__rxPlaytime = { runTick, ensureAlarm, setPresenceHook };
