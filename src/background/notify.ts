// Derived in part from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/background.js:60085-60270 (creator new-release watch)
// Local background notifications: friend activity, trades, watched items. All settings default OFF.
// Everything is local: requests go only to roblox.com with the user's own session, the log and the watch lists never leave
// the browser, and there is no server of our own.
//
//  - Friends: no loop of its own. It is a PresenceHook on the playtime poll (src/background/playtime.ts): the watched
//    friends' ids ride in the SAME presence request, and this file only diffs the answer.
//  - Trades + items: one alarm ("rx-notify", every 5 minutes). Trades: one cheap count call per wake (two with the
//    outbound count), the lists only when a count moved (or every 6th wake as a safety net). Items: ONE batched
//    catalog-details call per 10 minutes for all watched items (at most 20), plus (notify.newReleases) one public catalog
//    search per watched creator (at most 10) in the same window.
// Everything about people (baselines, the log, watch lists, trade state) is stored PER ROBLOX ACCOUNT: the keys carry the
// signed-in user id (src/shared/userScope.ts), so switching accounts never mixes histories. The id comes from the same cached
// users/authenticated lookup the playtime poll uses; with no known id nothing per-user is read or written.
// MV3 workers sleep, so nothing is kept in memory: state lives in chrome.storage.local (rx.nt.*), the CSRF token and
// user id in storage.session. State is saved BEFORE a notification is shown, so a worker that dies mid-way can miss
// an event but can never show it twice. Clicking a notification only opens a normal roblox.com page; nothing joins a game.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { G_FRIENDS, migrateGroup } from "../shared/userStores";
import {
  EMPTY_TRADES, ITEM_GAP, K_ALERTS, K_CREATORS, K_CSNAP, K_EXTRA, K_ISNAP, K_ITEMS, K_SEEN_R, K_LASTSEEN, K_LOG, K_META, K_NAMES, K_PINS, K_PRES, K_SEEN, K_SEEN_I, K_SEEN_T, K_TRADES, TRADE_GAP,
  migrateNotify, recordLastSeen, appendLog, cleanCreators, cleanWatches, clickUrl, creatorKey, creatorSearchUrl, dedupe, diffItem, diffReleases, parseReleases, releaseNote, diffPresence, diffTrades, friendNote, indexDetails, inQuietHours,
  isDue, itemAlerts, itemKey, itemNote, itemsBody, limitNotes, logRowsFor, mergeNames, needsReconcile, newTradeEvent, parseCount, parsePending,
  resolvedEvent, snapOf, tradeNote, watchList,
  type FriendEvent, type ItemAlert, type Watch, type ItemEvent, type ReleaseEvent, type ItemSnap, type LogRow, type Names, type Note, type Pending, type PresSnap, type Seen, type TradeEvent, type TradeState,
} from "../shared/notify";
import { scopedKey, seenUsers } from "../shared/userScope";
import { EMPTY_MSG, INBOX, K_MSG, UNREAD, messageNote, needsInbox, newMessages, parseInbox, type MsgState } from "../shared/msgnotify";
import { onPing } from "../shared/workerPing";
import { BACKOFF_MIN, HttpError, LOGGED_OUT_MIN, getJson, knownUser, onForget, rememberLogin, userId } from "./rbx";
import { setPresenceHook, type PresenceHook } from "./playtime";

const ALARM = "rx-notify";
const SETTINGS_KEY = "roxtra.settings";
const TRADES = "https://trades.roblox.com/v1/trades";
const CATALOG = "https://catalog.roblox.com/v1/catalog/items/details";
const USERS = "https://users.roblox.com/v1/users";
const MAX_SHOWN = 5;
const MAX_RESOLVE = 5; // trade detail calls per wake

export type NotifyMeta = { lastTrades?: number; lastItems?: number; lastMsgs?: number; backoffUntil?: number; backoffStep?: number; status?: string; statusAt?: number };
export type NotifyStatus = "off" | "backoff" | "offline" | "toosoon" | "loggedout" | "ratelimited" | "error" | "ok";
export type NotifyDeps = { fetch?: typeof fetch; now?: number; online?: boolean };

const get = async <T>(key: string, fallback: T): Promise<T> => ((await chrome.storage.local.get(key))[key] as T | undefined) ?? fallback;
const set = (o: Record<string, unknown>) => chrome.storage.local.set(o);
/** The account's own key for a base name. `uid` always comes from a real lookup (> 0), so this is never null in practice. */
const sk = (base: string, uid: number): string => scopedKey(base, uid) ?? `${base}@0`;
/** Read / write helpers for one account's values, addressed by BASE name. */
const getU = <T>(base: string, uid: number, fallback: T): Promise<T> => get<T>(sk(base, uid), fallback);
const setU = (uid: number, o: Record<string, unknown>) => set(Object.fromEntries(Object.entries(o).map(([b, v]) => [sk(b, uid), v])));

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
  wants: (s) => s["notify.friends"] === true,
  async ids(s, uid) {
    if (s["notify.friends"] !== true) return [];
    await migrateNotify(chrome.storage.local, uid);
    await migrateGroup(chrome.storage.local, G_FRIENDS, uid); // pins are per account too (the Friends / Home scripts write them)
    const got = await chrome.storage.local.get([sk(K_PINS, uid), sk(K_EXTRA, uid)]);
    return watchList(got[sk(K_EXTRA, uid)], got[sk(K_PINS, uid)], s["notify.friendsPinned"] !== false);
  },
  async handle(json, now, s, ids, f, uid) {
    const got = await chrome.storage.local.get([sk(K_PRES, uid), sk(K_SEEN, uid), K_NAMES, sk(K_LOG, uid), sk(K_LASTSEEN, uid)]);
    // "last seen" rides on this same answer (no extra request); written only when it changed
    const seenNow = recordLastSeen(got[sk(K_LASTSEEN, uid)], json, ids, now);
    if (JSON.stringify(seenNow) !== JSON.stringify(got[sk(K_LASTSEEN, uid)] ?? {})) await setU(uid, { [K_LASTSEEN]: seenNow });
    const { next, events } = diffPresence((got[sk(K_PRES, uid)] as PresSnap) ?? {}, json, ids, { online: s["notify.friendEvents"] === "both" });
    await setU(uid, { [K_PRES]: next }); // baseline first: a crash below can drop an event but never repeat one
    if (!events.length) return;
    const d = dedupe<FriendEvent>(events, (got[sk(K_SEEN, uid)] as Seen) ?? {}, now);
    await setU(uid, { [K_SEEN]: d.seen });
    if (!d.fresh.length) return;

    let names = (got[K_NAMES] as Names) ?? {};
    const missing = [...new Set(d.fresh.map((e) => e.id))].filter((id) => !names[String(id)]);
    if (missing.length) {
      try { names = mergeNames(names, await getJson(f, USERS, { method: "POST", body: JSON.stringify({ userIds: missing, excludeBannedUsers: false }) })); } catch { /* ids stay as "User 123" */ }
    }
    const rows: LogRow[] = logRowsFor(d.fresh, names, now);
    await set({ [K_NAMES]: names, [sk(K_LOG, uid)]: appendLog(got[sk(K_LOG, uid)], rows, now) });
    await show(d.fresh.map((e) => friendNote(e, names, now)), s, now);
  },
};
setPresenceHook(friendHook);

// ── Trades ───────────────────────────────────────────────────────────────────
async function tradesStep(f: typeof fetch, now: number, s: Settings, uid: number): Promise<void> {
  const st: TradeState = { ...EMPTY_TRADES, ...(await getU<Partial<TradeState>>(K_TRADES, uid, {})) };
  const inc = parseCount(await getJson(f, `${TRADES}/Inbound/count`, { method: "GET" }));
  if (inc === null) throw new HttpError(0);
  // Roblox has no Outbound count: GET /v1/trades/Outbound/count answers 400 "Invalid trade status type." (checked live
  // 2026-12-15). Same budget as two count calls: the inbound count plus the outbound LIST every wake; the inbound list
  // is read only when its count moved, nothing is known yet, or on the periodic safety pass.
  const wake = (st.wake + 1) % 1_000_000;
  const list = async (dir: "Inbound" | "Outbound") => {
    const page = await getJson(f, `${TRADES}/${dir}?limit=25&sortOrder=Desc`, { method: "GET" });
    if (!Array.isArray((page as { data?: unknown })?.data)) throw new HttpError(0);
    return parsePending(page, dir === "Inbound" ? "in" : "out");
  };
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
  const d = dedupe<TradeEvent>(events, await getU<Seen>(K_SEEN_T, uid, {}), now);
  await setU(uid, {
    [K_TRADES]: { ready: true, inCount: carry.length ? -1 : inc, outCount: st.outCount, pending: [...current, ...carry].slice(0, 100), wake } satisfies TradeState,
    [K_SEEN_T]: d.seen,
  });
  await show(d.fresh.map((e) => tradeNote(e, now)), s, now);
}

// ── New messages (shared/msgnotify.ts, RoGold-derived) ───────────────────────
// One unread-count call per wake; the first inbox page only when that count rose, before the first baseline, or every 6th wake.
async function messagesStep(f: typeof fetch, now: number, s: Settings, uid: number): Promise<void> {
  const st: MsgState = { ...EMPTY_MSG, ...(await getU<Partial<MsgState>>(K_MSG, uid, {})) };
  const count = parseCount(await getJson(f, UNREAD, { method: "GET" }));
  if (count === null) throw new HttpError(0);
  const wake = (st.wake + 1) % 1_000_000;
  if (!needsInbox(st, count, wake)) { await setU(uid, { [K_MSG]: { ...st, count, wake } satisfies MsgState }); return; }
  const inbox = parseInbox(await getJson(f, INBOX, { method: "GET" }));
  if (!inbox) throw new HttpError(0);
  const { fresh, seen } = newMessages(st, inbox, s["notify.trades"] === true);
  await setU(uid, { [K_MSG]: { ready: true, count, seen, wake } satisfies MsgState }); // baseline before the pop-up: never shown twice
  await show(fresh.map((m) => messageNote(m, now)), s, now);
}

// ── Watched items ────────────────────────────────────────────────────────────
async function itemsStep(f: typeof fetch, now: number, s: Settings, uid: number): Promise<void> {
  const watches = cleanWatches(await getU<unknown>(K_ITEMS, uid, []));
  if (watches.length) await watchedItemsStep(f, now, s, uid, watches);
  if (s["notify.newReleases"] !== false) await releasesStep(f, now, s, uid);
}

async function watchedItemsStep(f: typeof fetch, now: number, s: Settings, uid: number, watches: Watch[]): Promise<void> {
  const json = await getJson(f, CATALOG, { method: "POST", body: JSON.stringify(itemsBody(watches)) });
  if (!Array.isArray((json as { data?: unknown })?.data)) throw new HttpError(0);
  const idx = indexDetails(json);
  const prev = await getU<Record<string, ItemSnap>>(K_ISNAP, uid, {});
  const next: Record<string, ItemSnap> = {};
  const events: ItemEvent[] = [];
  for (const w of watches) {
    const k = itemKey(w);
    const cur = snapOf(idx.get(k));
    if (!cur) { if (prev[k]) next[k] = prev[k]; continue; } // not in the answer: keep what we knew
    events.push(...diffItem(w, prev[k], cur));
    next[k] = cur;
  }
  const d = dedupe<ItemEvent>(events, await getU<Seen>(K_SEEN_I, uid, {}), now);
  const notes = d.fresh.map((e) => itemNote(e, now));
  const updates: Record<string, unknown> = { [K_ISNAP]: next, [K_SEEN_I]: d.seen };
  if (notes.length) {
    const recent = d.fresh.map(({ id, type, name }, i) => ({ t: now, id, type, name, message: notes[i].message }));
    const old = await getU<unknown>(K_ALERTS, uid, []);
    updates[K_ALERTS] = [...recent, ...itemAlerts(old, now)].slice(0, 100);
  }
  await setU(uid, updates);
  await show(notes, s, now);
}

// ── New releases from watched creators (RoGold "Item Notifier" newRelease) ──────────────────────
/** True when the watched-creator list is used and not empty. */
const hasCreators = async (s: Settings, uid: number): Promise<boolean> => s["notify.newReleases"] !== false && cleanCreators(await getU<unknown>(K_CREATORS, uid, [])).length > 0;

/** One public catalog search per watched creator (GET, <= 10 per window). The first sight of a creator is a silent baseline; later
 *  checks announce ids not remembered. State is saved BEFORE the pop-ups. One creator's odd answer or error never blocks the rest;
 *  only a login loss (401) or rate limit (429) stops the step (and backs the whole alarm off). */
async function releasesStep(f: typeof fetch, now: number, s: Settings, uid: number): Promise<void> {
  const creators = cleanCreators(await getU<unknown>(K_CREATORS, uid, []));
  if (!creators.length) return;
  const prev = await getU<Record<string, unknown>>(K_CSNAP, uid, {});
  const next: Record<string, string[]> = {};
  const events: ReleaseEvent[] = [];
  let fatal: HttpError | null = null;
  for (const c of creators) {
    const k = creatorKey(c);
    const old = prev[k];
    if (Array.isArray(old)) next[k] = old.filter((v): v is string => typeof v === "string"); // keep what we knew if this check fails
    if (fatal) continue;
    try {
      const rows = parseReleases(await getJson(f, creatorSearchUrl(c), { method: "GET" }));
      if (!rows) continue;
      const d = diffReleases(old, rows);
      next[k] = d.known;
      events.push(...d.events);
    } catch (e) {
      if (e instanceof HttpError && (e.status === 401 || e.status === 429)) fatal = e;
    }
  }
  const d = dedupe<ReleaseEvent>(events, await getU<Seen>(K_SEEN_R, uid, {}), now);
  const notes = d.fresh.map((e) => releaseNote(e, now));
  const updates: Record<string, unknown> = { [K_CSNAP]: next, [K_SEEN_R]: d.seen };
  if (notes.length) {
    const recent: ItemAlert[] = d.fresh.map(({ id, type, name }, i) => ({ t: now, id, type, name, message: notes[i].message }));
    updates[K_ALERTS] = [...recent, ...itemAlerts(await getU<unknown>(K_ALERTS, uid, []), now)].slice(0, 100);
  }
  await setU(uid, updates);
  await show(notes, s, now);
  if (fatal) throw fatal;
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
  const trades = s["notify.trades"] === true, items = s["notify.items"] === true, msgs = s["notify.messages"] === true;
  if (!trades && !items && !msgs) { await chrome.alarms?.clear(ALARM); return "off"; }
  const meta = await get<NotifyMeta>(K_META, {});
  if (meta.backoffUntil && now < meta.backoffUntil) return "backoff";
  const online = deps.online ?? (typeof navigator === "undefined" || navigator.onLine !== false);
  if (!online) return "offline";
  const hint = await knownUser(); // who the last wake was for, if that login is still the live one; the real id is looked up below
  const doTrades = trades && isDue(meta.lastTrades, now, TRADE_GAP);
  // an empty watch list needs no wake. With an unknown account that is found out after the id lookup (itemsStep returns early).
  const doItems = items && isDue(meta.lastItems, now, ITEM_GAP) && (!hint || cleanWatches(await getU<unknown>(K_ITEMS, hint, [])).length > 0 || await hasCreators(s, hint));
  const doMsgs = msgs && isDue(meta.lastMsgs, now, TRADE_GAP);
  if (!doTrades && !doItems && !doMsgs) return "toosoon";
  const claimed: NotifyMeta = { ...meta, ...(doTrades ? { lastTrades: now } : {}), ...(doItems ? { lastItems: now } : {}), ...(doMsgs ? { lastMsgs: now } : {}) };
  await set({ [K_META]: claimed }); // claim these windows before any network call

  try {
    const uid = await userId(f, now); // cached 10 minutes; a 401 here is the "logged out" pause below
    await rememberLogin(uid);
    await migrateNotify(chrome.storage.local, uid, now);
    if (doTrades) await tradesStep(f, now, s, uid);
    if (doItems) await itemsStep(f, now, s, uid);
    if (doMsgs) await messagesStep(f, now, s, uid);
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
  if (!hint) await ensureNotifyAlarm(); // the account was unknown: now it is, so an empty watch list stops the alarm
  return "ok";
}

/** A feature that is switched off forgets its baseline (for every account the worker has seen), so turning it on later starts fresh
 *  instead of announcing what happened while it was off. */
async function dropStale(s: Settings): Promise<void> {
  const dead: string[] = [];
  if (s["notify.friends"] !== true) dead.push(K_PRES);
  if (s["notify.trades"] !== true) dead.push(K_TRADES);
  if (s["notify.items"] !== true) dead.push(K_ISNAP);
  if (s["notify.items"] !== true || s["notify.newReleases"] === false) dead.push(K_CSNAP);
  if (s["notify.messages"] !== true) dead.push(K_MSG);
  if (!dead.length) return;
  const keys = (await seenUsers(chrome.storage.local)).flatMap((u) => dead.map((b) => sk(b, u)));
  if (!keys.length) return;
  const have = await chrome.storage.local.get(keys);
  const present = keys.filter((k) => k in have);
  if (present.length) await chrome.storage.local.remove(present);
}

/** Create or clear the 5-minute alarm to match the settings. Cheap and idempotent; runs at install/startup, after a settings or
 *  watch-list change (message from the writer) and when the account changes. */
export async function ensureNotifyAlarm(): Promise<void> {
  const s = await loadSettings();
  await dropStale(s);
  if (!chrome.alarms) return;
  const hint = await knownUser(); // no network here; an unknown account (or another login since) polls once to find out
  const on = s["notify.trades"] === true || s["notify.messages"] === true || (s["notify.items"] === true && (!hint || cleanWatches(await getU<unknown>(K_ITEMS, hint, [])).length > 0 || await hasCreators(s, hint)));
  const has = await chrome.alarms.get(ALARM);
  if (on && !has) chrome.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: 5 });
  else if (!on && has) await chrome.alarms.clear(ALARM);
}

// Listeners are registered synchronously at top level so wake-ups are never missed.
chrome.alarms?.onAlarm.addListener((a) => { if (a.name === ALARM) void runNotifyTick(); });
// Settings and watched items: their writers message the worker (src/shared/workerPing.ts). No storage.onChanged here:
// Chrome cannot filter it, so it woke the worker for every storage write from any tab.
onPing((keys) => { if (keys.includes(SETTINGS_KEY) || keys.includes(K_ITEMS) || keys.includes(K_CREATORS)) void ensureNotifyAlarm(); });
// forgetUserId (./rbx) dropped the "last account" hint: re-evaluate for whoever is signed in now
onForget(() => void ensureNotifyAlarm());
chrome.runtime.onInstalled?.addListener(() => { void ensureNotifyAlarm(); });
chrome.runtime.onStartup?.addListener(() => { void ensureNotifyAlarm(); });
chrome.notifications?.onClicked?.addListener((id) => {
  const url = clickUrl(id);
  if (url) chrome.tabs.create({ url });
  void chrome.notifications.clear(id);
});
// No top-level ensureNotifyAlarm(): alarms persist while the worker sleeps, so a cold wake does no storage work here.
(globalThis as { __rxNotify?: unknown }).__rxNotify = { runNotifyTick, ensureNotifyAlarm, friendHook };
