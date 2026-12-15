// Local background notifications: friend activity, trades, watched items. All settings default OFF.
// Everything is local: requests go only to roblox.com with the user's own session, the log and the watch lists never leave
// the browser, and there is no server of our own.
//
//  - Friends: no loop of its own. It is a PresenceHook on the playtime poll (src/background/playtime.ts): the watched
//    friends' ids ride in the SAME presence request, and this file only diffs the answer.
//  - Trades + items: one alarm ("rx-notify", every 5 minutes). Trades: one cheap count call per wake (two with the
//    outbound count), the lists only when a count moved (or every 6th wake as a safety net). Items: ONE batched
//    catalog-details call per 10 minutes for all watched items (at most 20).
// MV3 workers sleep, so nothing is kept in memory: state lives in chrome.storage.local (rx.nt.*), the CSRF token and
// user id in storage.session. State is saved BEFORE a notification is shown, so a worker that dies mid-way can miss
// an event but can never show it twice. Clicking a notification only opens a normal roblox.com page; nothing joins a game.
import { loadSettings, type Settings } from "../shared/settingsCore";
import {
  EMPTY_TRADES, ITEM_GAP, K_EXTRA, K_ISNAP, K_ITEMS, K_LOG, K_META, K_NAMES, K_PINS, K_PRES, K_SEEN, K_TRADES, TRADE_GAP,
  appendLog, cleanWatches, clickUrl, dedupe, diffItem, diffPresence, diffTrades, friendNote, indexDetails, inQuietHours,
  isDue, itemKey, itemNote, itemsBody, limitNotes, logRowsFor, mergeNames, needsReconcile, newTradeEvent, parseCount, parsePending,
  resolvedEvent, snapOf, tradeNote, watchList,
  type FriendEvent, type ItemEvent, type ItemSnap, type LogRow, type Names, type Note, type Pending, type PresSnap, type Seen, type TradeEvent, type TradeState,
} from "../shared/notify";
import { BACKOFF_MIN, HttpError, LOGGED_OUT_MIN, getJson } from "./rbx";
import { setPresenceHook, type PresenceHook } from "./playtime";

const ALARM = "rx-notify";
const SETTINGS_KEY = "roxtra.settings";
const K_SEEN_T = K_SEEN + ".t";
const K_SEEN_I = K_SEEN + ".i";
const TRADES = "https://trades.roblox.com/v1/trades";
const CATALOG = "https://catalog.roblox.com/v1/catalog/items/details";
const USERS = "https://users.roblox.com/v1/users";
const MAX_SHOWN = 5;
const MAX_RESOLVE = 5; // trade detail calls per wake

export type NotifyMeta = { lastTrades?: number; lastItems?: number; backoffUntil?: number; backoffStep?: number; status?: string; statusAt?: number };
export type NotifyStatus = "off" | "backoff" | "offline" | "toosoon" | "loggedout" | "ratelimited" | "error" | "ok";
export type NotifyDeps = { fetch?: typeof fetch; now?: number; online?: boolean };

const get = async <T>(key: string, fallback: T): Promise<T> => ((await chrome.storage.local.get(key))[key] as T | undefined) ?? fallback;
const set = (o: Record<string, unknown>) => chrome.storage.local.set(o);

/** Shown notifications. Logging happens elsewhere, so quiet hours or a missing permission only silence the pop-up. */
async function show(notes: Note[], s: Settings, now: number): Promise<number> {
  if (!notes.length || !chrome.notifications) return 0;
  if (s["notify.quiet"] === true && inQuietHours(now, s["notify.quietFrom"], s["notify.quietTo"])) return 0;
  let n = 0;
  for (const note of limitNotes(notes, MAX_SHOWN, now)) {
    try {
      await chrome.notifications.create(note.id, { type: "basic", iconUrl: chrome.runtime.getURL("icons/128.png"), title: note.title, message: note.message });
      n++;
    } catch { /* a refused notification is not an error worth stopping for */ }
  }
  return n;
}

// ── Friends (rides on the playtime presence poll) ────────────────────────────
const friendHook: PresenceHook = {
  keys: [K_PINS, K_EXTRA],
  async ids(s) {
    if (s["notify.friends"] !== true) return [];
    const got = await chrome.storage.local.get([K_PINS, K_EXTRA]);
    return watchList(got[K_EXTRA], got[K_PINS], s["notify.friendsPinned"] !== false);
  },
  async handle(json, now, s, ids, f) {
    const got = await chrome.storage.local.get([K_PRES, K_SEEN, K_NAMES, K_LOG]);
    const { next, events } = diffPresence((got[K_PRES] as PresSnap) ?? {}, json, ids, { online: s["notify.friendEvents"] === "both" });
    await set({ [K_PRES]: next }); // baseline first: a crash below can drop an event but never repeat one
    if (!events.length) return;
    const d = dedupe<FriendEvent>(events, (got[K_SEEN] as Seen) ?? {}, now);
    await set({ [K_SEEN]: d.seen });
    if (!d.fresh.length) return;

    let names = (got[K_NAMES] as Names) ?? {};
    const missing = [...new Set(d.fresh.map((e) => e.id))].filter((id) => !names[String(id)]);
    if (missing.length) {
      try { names = mergeNames(names, await getJson(f, USERS, { method: "POST", body: JSON.stringify({ userIds: missing, excludeBannedUsers: false }) })); } catch { /* ids stay as "User 123" */ }
    }
    const rows: LogRow[] = logRowsFor(d.fresh, names, now);
    await set({ [K_NAMES]: names, [K_LOG]: appendLog(got[K_LOG], rows, now) });
    await show(d.fresh.map((e) => friendNote(e, names, now)), s, now);
  },
};
setPresenceHook(friendHook);

// ── Trades ───────────────────────────────────────────────────────────────────
async function tradesStep(f: typeof fetch, now: number, s: Settings): Promise<void> {
  const st: TradeState = { ...EMPTY_TRADES, ...(await get<Partial<TradeState>>(K_TRADES, {})) };
  const inc = parseCount(await getJson(f, `${TRADES}/Inbound/count`, { method: "GET" }));
  if (inc === null) throw new HttpError(0);
  // Roblox has no Outbound count: GET /v1/trades/Outbound/count answers 400 "Invalid trade status type." (checked live
  // 2026-12-15). Same budget as two count calls: the inbound count plus the outbound LIST every wake; the inbound list
  // is read only when its count moved, nothing is known yet, or on the periodic safety pass.
  const wake = (st.wake + 1) % 1_000_000;
  const list = async (dir: "Inbound" | "Outbound") => parsePending(await getJson(f, `${TRADES}/${dir}?limit=25&sortOrder=Desc`, { method: "GET" }), dir === "Inbound" ? "in" : "out");
  const inbound: Pending[] = needsReconcile({ ...st, wake }, inc, null) ? await list("Inbound") : st.pending.filter((p) => p.dir === "in");
  const current: Pending[] = [...inbound, ...(await list("Outbound"))];
  const { added, gone } = diffTrades(st, current);
  const events: TradeEvent[] = added.map(newTradeEvent);
  const look = gone.slice(0, MAX_RESOLVE);
  for (const p of look) {
    let status: unknown;
    try { status = ((await getJson(f, `${TRADES}/${p.id}`, { method: "GET" })) as { status?: unknown })?.status; }
    catch (e) { if (e instanceof HttpError && (e.status === 401 || e.status === 429)) throw e; continue; }
    const ev = resolvedEvent(p, status);
    if (ev) events.push(ev);
  }
  const carry = gone.slice(MAX_RESOLVE); // not looked at yet: stay pending and force another pass next wake
  const d = dedupe<TradeEvent>(events, await get<Seen>(K_SEEN_T, {}), now);
  await set({
    [K_TRADES]: { ready: true, inCount: carry.length ? -1 : inc, outCount: st.outCount, pending: [...current, ...carry].slice(0, 100), wake } satisfies TradeState,
    [K_SEEN_T]: d.seen,
  });
  await show(d.fresh.map((e) => tradeNote(e, now)), s, now);
}

// ── Watched items ────────────────────────────────────────────────────────────
async function itemsStep(f: typeof fetch, now: number, s: Settings): Promise<void> {
  const watches = cleanWatches(await get<unknown>(K_ITEMS, []));
  if (!watches.length) return;
  const json = await getJson(f, CATALOG, { method: "POST", body: JSON.stringify(itemsBody(watches)) });
  if (!Array.isArray((json as { data?: unknown })?.data)) throw new HttpError(0);
  const idx = indexDetails(json);
  const prev = await get<Record<string, ItemSnap>>(K_ISNAP, {});
  const next: Record<string, ItemSnap> = {};
  const events: ItemEvent[] = [];
  for (const w of watches) {
    const k = itemKey(w);
    const cur = snapOf(idx.get(k));
    if (!cur) { if (prev[k]) next[k] = prev[k]; continue; } // not in the answer: keep what we knew
    events.push(...diffItem(w, prev[k], cur));
    next[k] = cur;
  }
  const d = dedupe<ItemEvent>(events, await get<Seen>(K_SEEN_I, {}), now);
  await set({ [K_ISNAP]: next, [K_SEEN_I]: d.seen });
  await show(d.fresh.map((e) => itemNote(e, now)), s, now);
}

// ── The 5-minute alarm ───────────────────────────────────────────────────────
let running = false;

/** One wake of the trades/items alarm. Exported for tests (real polling is only ever triggered by the alarm). */
export async function runNotifyTick(deps: NotifyDeps = {}): Promise<NotifyStatus> {
  if (running) return "toosoon";
  running = true;
  try { return await notifyTick(deps); } finally { running = false; }
}

async function notifyTick(deps: NotifyDeps): Promise<NotifyStatus> {
  const now = deps.now ?? Date.now();
  const f = deps.fetch ?? fetch;
  const s = await loadSettings();
  const trades = s["notify.trades"] === true, items = s["notify.items"] === true;
  if (!trades && !items) { await chrome.alarms?.clear(ALARM); return "off"; }
  const meta = await get<NotifyMeta>(K_META, {});
  if (meta.backoffUntil && now < meta.backoffUntil) return "backoff";
  const online = deps.online ?? (typeof navigator === "undefined" || navigator.onLine !== false);
  if (!online) return "offline";
  const doTrades = trades && isDue(meta.lastTrades, now, TRADE_GAP);
  const doItems = items && isDue(meta.lastItems, now, ITEM_GAP) && cleanWatches(await get<unknown>(K_ITEMS, [])).length > 0;
  if (!doTrades && !doItems) return "toosoon";
  const claimed: NotifyMeta = { ...meta, ...(doTrades ? { lastTrades: now } : {}), ...(doItems ? { lastItems: now } : {}) };
  await set({ [K_META]: claimed }); // claim these windows before any network call

  try {
    if (doTrades) await tradesStep(f, now, s);
    if (doItems) await itemsStep(f, now, s);
  } catch (e) {
    const err = e instanceof HttpError ? e : new HttpError(0);
    if (err.status === 401) {
      await set({ [K_META]: { ...claimed, backoffUntil: now + LOGGED_OUT_MIN * 60_000, status: "loggedout", statusAt: now } });
      return "loggedout";
    }
    const step = Math.min(claimed.backoffStep ?? 0, BACKOFF_MIN.length - 1);
    const wait = Math.max(BACKOFF_MIN[step] * 60_000, err.retryAfter * 1000);
    await set({ [K_META]: { ...claimed, backoffStep: step + 1, backoffUntil: now + wait, status: err.status === 429 ? "ratelimited" : "error", statusAt: now } });
    return err.status === 429 ? "ratelimited" : "error";
  }
  await set({ [K_META]: { ...claimed, backoffStep: 0, backoffUntil: 0, status: "ok", statusAt: now } });
  return "ok";
}

/** A feature that is switched off forgets its baseline, so turning it on later starts fresh instead of announcing what happened while it was off. */
async function dropStale(s: Settings): Promise<void> {
  const dead: string[] = [];
  if (s["notify.friends"] !== true) dead.push(K_PRES);
  if (s["notify.trades"] !== true) dead.push(K_TRADES);
  if (s["notify.items"] !== true) dead.push(K_ISNAP);
  if (!dead.length) return;
  const have = await chrome.storage.local.get(dead);
  const present = dead.filter((k) => k in have);
  if (present.length) await chrome.storage.local.remove(present);
}

/** Create or clear the 5-minute alarm to match the settings. Cheap and idempotent; runs on every worker wake. */
export async function ensureNotifyAlarm(): Promise<void> {
  const s = await loadSettings();
  await dropStale(s);
  if (!chrome.alarms) return;
  const on = s["notify.trades"] === true || (s["notify.items"] === true && cleanWatches(await get<unknown>(K_ITEMS, [])).length > 0);
  const has = await chrome.alarms.get(ALARM);
  if (on && !has) chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: 5 });
  else if (!on && has) await chrome.alarms.clear(ALARM);
}

// Listeners are registered synchronously at top level so wake-ups are never missed.
chrome.alarms?.onAlarm.addListener((a) => { if (a.name === ALARM) void runNotifyTick(); });
chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && (c[SETTINGS_KEY] || c[K_ITEMS])) void ensureNotifyAlarm(); });
chrome.runtime.onInstalled?.addListener(() => void ensureNotifyAlarm());
chrome.runtime.onStartup?.addListener(() => void ensureNotifyAlarm());
chrome.notifications?.onClicked?.addListener((id) => {
  const url = clickUrl(id);
  if (url) chrome.tabs.create({ url });
  void chrome.notifications.clear(id);
});
void ensureNotifyAlarm();
(globalThis as { __rxNotify?: unknown }).__rxNotify = { runNotifyTick, ensureNotifyAlarm, friendHook };
