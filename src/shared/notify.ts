// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/background.js:60085-60270 (new-release watch: Rq, Vpe)
// Pure logic for the local background notifications (friend activity, trades, watched items).
// No chrome.*, no DOM, no network: the background worker (src/background/notify.ts) feeds snapshots in and
// shows whatever events come out. Every function is a pure diff so it can be unit tested (test/unit/notify.test.mjs).
//
// Storage keys (all chrome.storage.local, prefix rx.nt. so "Delete all" on the Playtime page never touches them):
//   rx.nt.pres    PresSnap       last seen presence per watched friend (baseline for diffs)           PER ACCOUNT
//   rx.nt.lastSeen LastSeen      when each watched friend was last seen online (written by the same presence check)   PER ACCOUNT
//   rx.nt.log     LogRow[]       friend activity log (<= 500 rows, <= 30 days)                          PER ACCOUNT
//   rx.nt.seen(.t/.i) Seen       dedupe memory: event key -> time it was first raised                   PER ACCOUNT
//   rx.nt.friends number[]       extra friends chosen on the Activity page (pins: roxtra.friends.pins@<id>, same account)  PER ACCOUNT
//   rx.nt.trades  TradeState     pending trades we know about                                            PER ACCOUNT
//   rx.nt.items   Watch[]        watched catalog items (<= 20)                                           PER ACCOUNT
//   rx.nt.isnap   Record<key, ItemSnap>   last seen price snapshot per watched item                      PER ACCOUNT
//   rx.nt.creators Creator[]     watched UGC creators (user or group, <= 10), new-release watch           PER ACCOUNT
//   rx.nt.csnap   Record<creatorKey, string[]>   item ids already seen per creator (<= 100 each)           PER ACCOUNT
//   rx.nt.names   Names          friend id -> display name / username (public data, a cache)            GLOBAL
//   rx.nt.meta    NotifyMeta     polling bookkeeping (nothing lives in service-worker memory)           GLOBAL
// "PER ACCOUNT" keys really carry the Roblox user id ("rx.nt.log@42", src/shared/userScope.ts); the constants below are the BASE
// names. Old unscoped keys are moved to the signed-in account once (migrateNotify). The pins key is still shared by all accounts
// (it is written by the Friends and Home scripts) and is read here as is.
import { migrateUnscoped, type Area } from "./userScope";

export const K_PREFIX = "rx.nt.";
export const K_PRES = "rx.nt.pres";
export const K_LOG = "rx.nt.log";
export const K_LASTSEEN = "rx.nt.lastSeen";
export const K_SEEN = "rx.nt.seen";
export const K_NAMES = "rx.nt.names";
export const K_EXTRA = "rx.nt.friends";
export const K_TRADES = "rx.nt.trades";
export const K_ITEMS = "rx.nt.items";
export const K_ALERTS = "rx.nt.alerts";
export const K_ISNAP = "rx.nt.isnap";
export const K_META = "rx.nt.meta";
export const K_SEEN_T = K_SEEN + ".t";
export const K_SEEN_I = K_SEEN + ".i";
export const K_CREATORS = "rx.nt.creators";
export const K_CSNAP = "rx.nt.csnap";
export const K_SEEN_R = K_SEEN + ".r";
/** Base keys that hold ONE account's notification state. */
export const NT_USER_BASES = [K_PRES, K_LASTSEEN, K_LOG, K_SEEN, K_SEEN_T, K_SEEN_I, K_EXTRA, K_TRADES, K_ITEMS, K_ISNAP];
// (the creator keys are new, so no legacy unscoped copy exists that migrateNotify would have to move: they are not listed here)
export const NT_GROUP = "nt";
/** Moves legacy unscoped notification keys to the signed-in account (once). Safe from the worker, a page and a content script. */
export const migrateNotify = (area: Area, userId: unknown, now = Date.now()): Promise<boolean> => migrateUnscoped(area, NT_GROUP, userId, NT_USER_BASES, now);
/** Pinned friends are kept by the Friends tools (src/content/friends.ts and home.ts) under this base key, per account (K_PINS@<user id>); we only read it. */
export const K_PINS = "roxtra.friends.pins";

export const MAX_WATCH_FRIENDS = 50;
export const MAX_LOG = 500;
export const LOG_DAYS = 30;
export const MAX_ITEMS = 20;
export const MAX_CREATORS = 10;
export const MAX_KNOWN = 100;   // item ids remembered per watched creator (RoGold: 100)
export const TTL_RELEASE = 7 * 24 * 3600_000;
export const MAX_NAMES = 300;
export const MAX_PENDING = 50;
export const MAX_SEEN = 400;
export const TTL_PRESENCE = 5 * 60_000;       // a friend flapping offline/online or in/out of one game is announced once per 5 min
export const TTL_TRADE = 14 * 24 * 3600_000;
export const TTL_ITEM = 24 * 3600_000;
export const TRADE_GAP = 5 * 60_000;
export const ITEM_GAP = 10 * 60_000;

const posInt = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

// ── Quiet hours ──────────────────────────────────────────────────────────────
const hour = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(23, Math.max(0, Math.floor(v))) : fallback);

/** True when `now` (local time) is inside [from, to). Wraps midnight (22 to 8). from === to means "never quiet". */
export function inQuietHours(now: number, from: unknown, to: unknown): boolean {
  const f = hour(from, 22), t = hour(to, 8);
  if (f === t) return false;
  const h = new Date(now).getHours();
  return f < t ? h >= f && h < t : h >= f || h < t;
}

// ── Dedupe ───────────────────────────────────────────────────────────────────
export type Seen = Record<string, number>;
export type Keyed = { key: string; ttl: number };

/** Drop events already raised inside their TTL. Returns the fresh ones and the new memory (old entries pruned, capped). */
export function dedupe<T extends Keyed>(events: T[], seen: Seen, now: number): { fresh: T[]; seen: Seen } {
  const next: Seen = {};
  for (const [k, t] of Object.entries(seen)) if (typeof t === "number" && t <= now + 60_000 && now - t < 30 * 24 * 3600_000) next[k] = t;
  const fresh: T[] = [];
  for (const e of events) {
    const at = next[e.key];
    if (at !== undefined && now - at < e.ttl) continue;
    next[e.key] = now;
    fresh.push(e);
  }
  const keys = Object.keys(next);
  if (keys.length > MAX_SEEN) {
    keys.sort((a, b) => next[a] - next[b]);
    for (const k of keys.slice(0, keys.length - MAX_SEEN)) delete next[k];
  }
  return { fresh, seen: next };
}

// ── Which friends to watch ───────────────────────────────────────────────────
/** Chosen friends first, then pinned ones (when `usePins`), unique, valid ids only, capped at 50. */
export function watchList(chosen: unknown, pins: unknown, usePins: boolean, cap = MAX_WATCH_FRIENDS): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  const take = (src: unknown) => {
    if (!Array.isArray(src)) return;
    for (const v of src) { const id = posInt(v); if (id && !seen.has(id) && out.length < cap) { seen.add(id); out.push(id); } }
  };
  take(chosen);
  if (usePins) take(pins);
  return out;
}

/** Ids for ONE presence request: the user's own id (when playtime tracking needs it) plus the watched friends. */
export function presenceIds(self: number, watch: number[]): number[] {
  const out = self > 0 ? [self] : [];
  for (const id of watch) if (id !== self) out.push(id);
  return out;
}

// ── Friend presence ──────────────────────────────────────────────────────────
export type PresSnap = Record<string, { t: number; k: string }>;
export type FriendEvent = { kind: "online" | "game"; id: number; game: string; rp: number; p: number; key: string; ttl: number };

const cleanName = (v: unknown, max = 80) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");

/**
 * Compare a presence answer with the last snapshot.
 * - first sight of a friend (no snapshot) records a baseline and raises nothing
 * - a friend missing from the answer keeps their old snapshot (a partial answer never invents events)
 * - "game": now in a game and not in that same game before; "online": was offline and is now online (not in a game)
 * - `online` = false drops the online events (game starts only)
 * - the next snapshot only holds friends that are still watched
 */
export function diffPresence(prev: PresSnap, json: unknown, watch: number[], opts: { online: boolean }): { next: PresSnap; events: FriendEvent[] } {
  const list = (json as { userPresences?: unknown })?.userPresences;
  const next: PresSnap = {};
  const wanted = new Set(watch);
  for (const [k, v] of Object.entries(prev)) if (wanted.has(Number(k))) next[k] = v;
  if (!Array.isArray(list)) return { next, events: [] };
  const events: FriendEvent[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const p = raw as Record<string, unknown>;
    const id = posInt(p.userId);
    if (!id || !wanted.has(id) || typeof p.userPresenceType !== "number") continue;
    const type = p.userPresenceType === 4 ? 0 : p.userPresenceType; // 4 = invisible, treat as offline
    const rp = posInt(p.rootPlaceId) || posInt(p.placeId);
    const k = type === 2 ? String(rp || "hidden") : "";
    const before = next[String(id)];
    next[String(id)] = { t: type, k };
    if (!before) continue; // baseline
    if (type === 2 && before.k !== k) {
      events.push({ kind: "game", id, game: cleanName(p.lastLocation), rp, p: posInt(p.placeId), key: `g:${id}:${k}`, ttl: TTL_PRESENCE });
    } else if (opts.online && type >= 1 && type !== 2 && before.t === 0) {
      events.push({ kind: "online", id, game: "", rp: 0, p: 0, key: `o:${id}`, ttl: TTL_PRESENCE });
    }
  }
  return { next, events };
}

// ── Friends' "last seen" (same presence answer, no extra request) ───────────────────────────────
/** friend id -> time (ms) of the last presence check that found them online, in a game or in Studio. */
export type LastSeen = Record<string, number>;
export const MAX_LAST_SEEN = 200;

/** A stored last-seen map with bad entries dropped (reads from storage are never trusted). */
export function cleanLastSeen(v: unknown): LastSeen {
  const out: LastSeen = {};
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (posInt(Number(k)) && typeof x === "number" && Number.isFinite(x) && x > 0) out[k] = x;
  }
  return out;
}

/** Fold one presence answer into the last-seen map. Anyone not offline in this answer gets `now`; a friend missing from the answer
 *  keeps the old time (a partial answer never erases anything). Only watched friends are kept; bad stored values are dropped. */
export function recordLastSeen(prev: unknown, json: unknown, watch: number[], now: number): LastSeen {
  const old = cleanLastSeen(prev);
  const wanted = new Set(watch);
  const next: LastSeen = {};
  for (const [k, v] of Object.entries(old)) if (wanted.has(Number(k))) next[k] = v;
  const list = (json as { userPresences?: unknown })?.userPresences;
  if (Array.isArray(list)) {
    for (const raw of list) {
      const p = raw as Record<string, unknown> | null;
      const id = posInt(p?.userId);
      if (!p || !id || !wanted.has(id) || typeof p.userPresenceType !== "number") continue;
      if (p.userPresenceType >= 1 && p.userPresenceType <= 3) next[String(id)] = now; // 4 = invisible: treated as offline, like diffPresence
    }
  }
  const keys = Object.keys(next);
  if (keys.length > MAX_LAST_SEEN) for (const k of keys.sort((a, b) => next[a] - next[b]).slice(0, keys.length - MAX_LAST_SEEN)) delete next[k];
  return next;
}

/** "Last seen 3 h ago" text from a stored time; empty when unknown. */
export function lastSeenText(at: number | undefined, now: number): string {
  if (!at || !Number.isFinite(at) || at > now + 60_000) return "";
  const m = Math.floor((now - at) / 60_000);
  if (m < 3) return "Seen just now";
  if (m < 60) return `Seen ${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `Seen ${h} h ago`;
  const d = Math.floor(h / 24);
  return d < 60 ? `Seen ${d} days ago` : `Seen ${new Date(at).toLocaleDateString()}`;
}

// ── Friend activity log ──────────────────────────────────────────────────────
export type LogRow = { t: number; id: number; n: string; u: string; k: "online" | "game"; g: string; rp: number };
export type NameInfo = { n: string; u: string };
export type Names = Record<string, NameInfo>;

export const nameOf = (names: Names, id: number): NameInfo => names[String(id)] ?? { n: `User ${id}`, u: "" };

export function logRowsFor(events: FriendEvent[], names: Names, now: number): LogRow[] {
  return events.map((e) => { const nm = nameOf(names, e.id); return { t: now, id: e.id, n: nm.n, u: nm.u, k: e.kind, g: e.game, rp: e.rp }; });
}

/** Append, drop rows older than 30 days or malformed, keep the newest 500. Oldest first. Never mutates the inputs. */
export function appendLog(rows: unknown, add: LogRow[], now: number): LogRow[] {
  const old = Array.isArray(rows) ? rows : [];
  const oldest = now - LOG_DAYS * 24 * 3600_000;
  const ok = [...old, ...add].filter((r): r is LogRow => !!r && typeof r === "object" && typeof (r as LogRow).t === "number" && (r as LogRow).t >= oldest && (r as LogRow).t <= now + 60_000 && posInt((r as LogRow).id) > 0);
  return ok.length > MAX_LOG ? ok.slice(ok.length - MAX_LOG) : ok;
}

/** Newest first. Matches display name, username and game, case-insensitive; an empty query returns everything. */
export function searchLog(rows: LogRow[], query: string): LogRow[] {
  const q = query.trim().toLowerCase();
  const out = rows.filter((r) => !q || r.n.toLowerCase().includes(q) || r.u.toLowerCase().includes(q) || r.g.toLowerCase().includes(q));
  return out.sort((a, b) => b.t - a.t);
}

/** Display names from a users answer ({ data: [{ id, name, displayName }] }), merged into `names`, capped. */
export function mergeNames(names: Names, json: unknown): Names {
  const out: Names = { ...names };
  const data = (json as { data?: unknown })?.data;
  if (Array.isArray(data)) {
    for (const u of data) {
      const id = posInt((u as { id?: unknown })?.id);
      if (!id) continue;
      const un = cleanName((u as { name?: unknown }).name, 40);
      out[String(id)] = { n: cleanName((u as { displayName?: unknown }).displayName, 40) || un || `User ${id}`, u: un };
    }
  }
  const keys = Object.keys(out);
  if (keys.length > MAX_NAMES) for (const k of keys.slice(0, keys.length - MAX_NAMES)) delete out[k];
  return out;
}

// ── Trades ───────────────────────────────────────────────────────────────────
export type Pending = { id: number; dir: "in" | "out"; name: string };
export type TradeState = { ready: boolean; inCount: number; outCount: number; pending: Pending[]; wake: number };
export const EMPTY_TRADES: TradeState = { ready: false, inCount: -1, outCount: -1, pending: [], wake: 0 };
export type TradeEvent = { kind: "new" | "completed" | "declined"; id: number; name: string; key: string; ttl: number };

export const parseCount = (json: unknown): number | null => { const c = (json as { count?: unknown })?.count; return typeof c === "number" && Number.isInteger(c) && c >= 0 ? c : null; };

/** Pending trades from a list answer. Rows without a numeric id are skipped; capped. */
export function parsePending(json: unknown, dir: "in" | "out"): Pending[] {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const out: Pending[] = [];
  for (const t of data) {
    const id = posInt((t as { id?: unknown })?.id);
    if (!id) continue;
    const u = (t as { user?: { displayName?: unknown; name?: unknown } }).user;
    out.push({ id, dir, name: cleanName(u?.displayName, 40) || cleanName(u?.name, 40) || "Someone" });
  }
  return out.slice(0, MAX_PENDING);
}

/**
 * Whether the lists must be read this wake: nothing known yet, a count moved, or every 6th wake as a safety net
 * (one new and one finished trade in the same 5 minutes leave the inbound count unchanged).
 * `null` counts (a failed best-effort call) never trigger by themselves.
 */
export function needsReconcile(st: TradeState, inCount: number | null, outCount: number | null, every = 6): boolean {
  if (!st.ready) return true;
  if (inCount !== null && inCount !== st.inCount) return true;
  if (outCount !== null && st.outCount >= 0 && outCount !== st.outCount) return true;
  return st.wake > 0 && st.wake % every === 0;
}

/** New inbound trades and trades that left the pending lists. Nothing is "new" before the first baseline (`ready`). */
export function diffTrades(prev: TradeState, current: Pending[]): { added: Pending[]; gone: Pending[] } {
  const now = new Set(current.map((p) => p.id));
  const had = new Set(prev.pending.map((p) => p.id));
  return {
    added: prev.ready ? current.filter((p) => p.dir === "in" && !had.has(p.id)) : [],
    gone: prev.ready ? prev.pending.filter((p) => !now.has(p.id)) : [],
  };
}

/** What a finished trade means to the user. Declines of INBOUND trades are the user's own action, so they are silent. */
export function resolvedEvent(p: Pending, status: unknown): TradeEvent | null {
  if (status === "Completed") return { kind: "completed", id: p.id, name: p.name, key: `t:completed:${p.id}`, ttl: TTL_TRADE };
  if (status === "Declined" && p.dir === "out") return { kind: "declined", id: p.id, name: p.name, key: `t:declined:${p.id}`, ttl: TTL_TRADE };
  return null;
}
export const newTradeEvent = (p: Pending): TradeEvent => ({ kind: "new", id: p.id, name: p.name, key: `t:new:${p.id}`, ttl: TTL_TRADE });

// ── Watched items ────────────────────────────────────────────────────────────
export type ItemType = "Asset" | "Bundle";
export type Watch = { id: number; type: ItemType; name: string; target: number | null; added: number };
export type ItemSnap = { price: number | null; resale: number | null; onSale: boolean };
export type ItemAlert = { t: number; id: number; type: ItemType; name: string; message: string };
export function itemAlerts(raw: unknown, now: number): ItemAlert[] {
  const oldest = now - LOG_DAYS * 86_400_000;
  if (!Array.isArray(raw)) return [];
  return raw.filter((r) => r && typeof r.t === "number" && r.t >= oldest && r.t <= now + 60_000 &&
    posInt(r.id) && (r.type === "Asset" || r.type === "Bundle") && typeof r.name === "string" && typeof r.message === "string").slice(0, 100);
}

export type ItemEvent = { kind: "drop" | "onsale" | "resale"; id: number; type: ItemType; name: string; price: number; was: number | null; key: string; ttl: number };

export const itemKey = (w: { id: number; type: ItemType }) => `${w.type}:${w.id}`;

export function cleanWatches(raw: unknown): Watch[] {
  if (!Array.isArray(raw)) return [];
  const out: Watch[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const w = r as Partial<Watch>;
    const id = posInt(w?.id);
    const type: ItemType = w?.type === "Bundle" ? "Bundle" : "Asset";
    if (!id || seen.has(itemKey({ id, type })) || out.length >= MAX_ITEMS) continue;
    seen.add(itemKey({ id, type }));
    out.push({ id, type, name: cleanName(w?.name, 120) || `Item ${id}`, target: num(w?.target), added: typeof w?.added === "number" ? w.added : 0 });
  }
  return out;
}

export function addWatch(list: Watch[], w: Omit<Watch, "added">, now: number): { list: Watch[]; ok: boolean; reason?: "full" | "dup" | "bad" } {
  const id = posInt(w.id);
  if (!id) return { list, ok: false, reason: "bad" };
  if (list.some((x) => x.id === id && x.type === w.type)) return { list, ok: false, reason: "dup" };
  if (list.length >= MAX_ITEMS) return { list, ok: false, reason: "full" };
  return { list: [...list, { id, type: w.type, name: cleanName(w.name, 120) || `Item ${id}`, target: num(w.target), added: now }], ok: true };
}
export const removeWatch = (list: Watch[], id: number, type: ItemType): Watch[] => list.filter((x) => !(x.id === id && x.type === type));

/** Body of the ONE batched catalog-details call for all watched items. */
export const itemsBody = (list: Watch[]) => ({ items: list.slice(0, MAX_ITEMS).map((w) => ({ itemType: w.type, id: w.id })) });

/** Index a details answer by "Asset:123" / "Bundle:45" (Roblox may say AvatarAsset or a number for the type). */
export function indexDetails(json: unknown): Map<string, Record<string, unknown>> {
  const out = new Map<string, Record<string, unknown>>();
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return out;
  for (const d of data) {
    const id = posInt((d as { id?: unknown })?.id);
    if (!id) continue;
    const t = (d as { itemType?: unknown }).itemType;
    out.set(`${t === "Bundle" || t === 2 ? "Bundle" : "Asset"}:${id}`, d as Record<string, unknown>);
  }
  return out;
}

/** Price snapshot of one details row. A sold-out collectible or an off-sale item is not "on sale". */
export function snapOf(d: Record<string, unknown> | undefined): ItemSnap | null {
  if (!d) return null;
  const price = num(d.price) ?? num(d.lowestPrice);
  const resale = num(d.lowestResalePrice);
  const soldOut = !!d.collectibleItemId && (num(d.totalQuantity) ?? 0) > 0 && num(d.unitsAvailableForConsumption) === 0;
  return { price, resale, onSale: d.isOffSale !== true && !soldOut && price !== null };
}

/**
 * Events between two snapshots of a watched item. No previous snapshot = baseline, no events.
 * A target price applies to price drops and to resale drops (alert only at or below it); "back on sale" ignores it.
 */
export function diffItem(w: Watch, prev: ItemSnap | undefined, cur: ItemSnap): ItemEvent[] {
  if (!prev) return [];
  const ok = (p: number) => w.target === null || p <= w.target;
  const ev = (kind: ItemEvent["kind"], price: number, was: number | null): ItemEvent =>
    ({ kind, id: w.id, type: w.type, name: w.name, price, was, key: `i:${kind}:${itemKey(w)}:${price}`, ttl: TTL_ITEM });
  const out: ItemEvent[] = [];
  if (!prev.onSale && cur.onSale && cur.price !== null) out.push(ev("onsale", cur.price, prev.price));
  else if (prev.price !== null && cur.price !== null && cur.onSale && cur.price < prev.price && ok(cur.price)) out.push(ev("drop", cur.price, prev.price));
  if (cur.resale !== null && (prev.resale === null || cur.resale < prev.resale) && ok(cur.resale)) out.push(ev("resale", cur.resale, prev.resale));
  return out;
}

// ── Watched creators: new releases (RoGold "Item Notifier" newRelease) ───────────────────────────
export type CreatorType = "User" | "Group";
export type Creator = { id: number; type: CreatorType; name: string; added: number };
export type Release = { id: number; type: ItemType; name: string; price: number | null; creator: string };
export type ReleaseEvent = Release & { key: string; ttl: number };

export const creatorKey = (c: { id: number; type: CreatorType }) => `${c.type}:${c.id}`;

export function cleanCreators(raw: unknown): Creator[] {
  if (!Array.isArray(raw)) return [];
  const out: Creator[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const c = r as Partial<Creator>;
    const id = posInt(c?.id);
    const type: CreatorType = c?.type === "Group" ? "Group" : "User";
    if (!id || seen.has(creatorKey({ id, type })) || out.length >= MAX_CREATORS) continue;
    seen.add(creatorKey({ id, type }));
    out.push({ id, type, name: cleanName(c?.name, 80), added: typeof c?.added === "number" ? c.added : 0 });
  }
  return out;
}

export function addCreator(list: Creator[], c: { id: number; type: CreatorType; name?: string }, now: number): { list: Creator[]; ok: boolean; reason?: "full" | "dup" | "bad" } {
  const id = posInt(c.id);
  if (!id || (c.type !== "User" && c.type !== "Group")) return { list, ok: false, reason: "bad" };
  if (list.some((x) => x.id === id && x.type === c.type)) return { list, ok: false, reason: "dup" };
  if (list.length >= MAX_CREATORS) return { list, ok: false, reason: "full" };
  return { list: [...list, { id, type: c.type, name: cleanName(c.name, 80), added: now }], ok: true };
}
export const removeCreator = (list: Creator[], id: number, type: CreatorType): Creator[] => list.filter((x) => !(x.id === id && x.type === type));

/** A creator typed or pasted on the Activity page: a roblox.com profile / community / group link, or a bare id (then `fallback` says which kind). */
export function parseCreatorInput(text: string, fallback: CreatorType): { id: number; type: CreatorType } | null {
  const t = text.trim();
  if (/^\d{1,15}$/.test(t)) { const id = Number(t); return id > 0 ? { id, type: fallback } : null; }
  const m = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)?roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(users|communities|groups)\/(\d{1,15})(?:[/?#]|$)/i.exec(t);
  if (!m) return null;
  const id = Number(m[2]);
  return id > 0 ? { id, type: m[1].toLowerCase() === "users" ? "User" : "Group" } : null;
}

/** The one public catalog search per creator: newest-updated first, 30 rows (RoGold: SortType 3, limit 30). GET only. */
export const creatorSearchUrl = (c: { id: number; type: CreatorType }): string =>
  `https://catalog.roblox.com/v1/search/items/details?Category=All&CreatorTargetId=${c.id}&CreatorType=${c.type}&SortType=3&SortAggregation=5&Limit=30`;

/** Rows of a catalog search answer; null when the answer is not a search answer. */
export function parseReleases(json: unknown): Release[] | null {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return null;
  const out: Release[] = [];
  const seen = new Set<string>();
  for (const d of data) {
    const id = posInt((d as { id?: unknown })?.id);
    if (!id) continue;
    const t = (d as { itemType?: unknown }).itemType;
    const type: ItemType = t === "Bundle" || t === 2 ? "Bundle" : "Asset";
    if (seen.has(`${type}:${id}`)) continue;
    seen.add(`${type}:${id}`);
    const x = d as Record<string, unknown>;
    out.push({ id, type, name: cleanName(x.name, 120) || `Item ${id}`, price: num(x.price) ?? num(x.lowestPrice), creator: cleanName(x.creatorName, 80) });
  }
  return out;
}

const knownKey = (r: { id: number; type: ItemType }) => `${r.type === "Bundle" ? "b" : "a"}${r.id}`;

/**
 * Compare one creator's newest items with the ids remembered for them.
 * - `prev` undefined (never checked) = baseline: remembers what is there, raises nothing
 * - an id not remembered = a new release (an empty remembered list is a real baseline, so a first item still counts)
 * - the remembered list is the answer's ids followed by older remembered ones, capped at MAX_KNOWN
 */
export function diffReleases(prev: unknown, rows: Release[]): { known: string[]; events: ReleaseEvent[] } {
  const had = Array.isArray(prev) ? prev.filter((v): v is string => typeof v === "string") : null;
  const ids = rows.map(knownKey);
  const known = [...new Set([...ids, ...(had ?? [])])].slice(0, MAX_KNOWN);
  if (!had) return { known, events: [] };
  const old = new Set(had);
  const events = rows.filter((r) => !old.has(knownKey(r))).map((r): ReleaseEvent => ({ ...r, key: `r:${r.type}:${r.id}`, ttl: TTL_RELEASE }));
  return { known, events };
}

// ── Scheduling ───────────────────────────────────────────────────────────────
/** True when `gap` ms have passed since `last` (30 s tolerance so a 5-minute alarm can serve a 5-minute gap). A clock set back counts as due. */
export function isDue(last: number | undefined, now: number, gap: number, tolerance = 30_000): boolean {
  if (typeof last !== "number" || !Number.isFinite(last) || last <= 0) return true;
  return now < last || now - last + tolerance >= gap;
}

// ── Notification text and click targets ──────────────────────────────────────
export type Note = { id: string; title: string; message: string };
const R = (n: number) => `R$ ${Math.round(n).toLocaleString("en-US")}`;
const ID = "rxn:";

export function friendNote(e: FriendEvent, names: Names, now: number): Note {
  const nm = nameOf(names, e.id).n;
  return e.kind === "game"
    ? { id: `${ID}g:${e.rp}:${e.id}:${now}`, title: nm, message: e.game ? `Playing ${e.game}` : "Started playing a game" }
    : { id: `${ID}u:${e.id}:${now}`, title: nm, message: "Is online" };
}
export function tradeNote(e: TradeEvent, now: number): Note {
  const title = e.kind === "new" ? "New trade" : e.kind === "completed" ? "Trade completed" : "Trade declined";
  const message = e.kind === "new" ? `${e.name} sent you a trade` : e.kind === "completed" ? `Your trade with ${e.name} went through` : `${e.name} declined your trade`;
  return { id: `${ID}t:${e.id}:${now}`, title, message };
}
export function itemNote(e: ItemEvent, now: number): Note {
  const path = e.type === "Bundle" ? "b" : "i";
  const message = e.kind === "onsale" ? `Back on sale for ${R(e.price)}`
    : e.kind === "drop" ? `Price dropped to ${R(e.price)}${e.was !== null ? ` (was ${R(e.was)})` : ""}`
    : `New lowest resale: ${R(e.price)}${e.was !== null ? ` (was ${R(e.was)})` : ""}`;
  return { id: `${ID}${path}:${e.id}:${now}`, title: e.name, message };
}

export function releaseNote(e: ReleaseEvent, now: number): Note {
  const path = e.type === "Bundle" ? "b" : "i";
  return { id: `${ID}${path}:${e.id}:${now}`, title: e.name, message: `New release${e.creator ? ` by ${e.creator}` : ""}: ${e.price === null ? "no price" : R(e.price)}` };
}

/** At most `max` notifications at once: the rest collapse into one "+N more" line (its id has no click target). */
export function limitNotes(notes: Note[], max: number, now: number): Note[] {
  if (notes.length <= max) return notes;
  const shown = notes.slice(0, Math.max(0, max - 1));
  return [...shown, { id: `${ID}m:0:${now}`, title: "Roxtra", message: `${notes.length - shown.length} more notifications` }];
}

/**
 * Where clicking a notification goes. Always a normal roblox.com page: the game's page (never a join link, nothing
 * starts by itself), the friend's profile when the game is hidden, /trades, or the item page. Unknown ids give null.
 */
export function clickUrl(id: string): string | null {
  if (!id.startsWith(ID)) return null;
  const [type, a, b] = id.slice(ID.length).split(":");
  const n = (s: string | undefined) => (s && /^\d{1,15}$/.test(s) && Number(s) > 0 ? s : null);
  switch (type) {
    case "g": return n(a) ? `https://www.roblox.com/games/${a}` : a === "0" && n(b) ? `https://www.roblox.com/users/${b}/profile` : null;
    case "u": return n(a) ? `https://www.roblox.com/users/${a}/profile` : null;
    case "t": return "https://www.roblox.com/trades";
    case "pm": return "https://www.roblox.com/my/messages/#!/inbox"; // new message (shared/msgnotify.ts)
    case "i": return n(a) ? `https://www.roblox.com/catalog/${a}` : null;
    case "b": return n(a) ? `https://www.roblox.com/bundles/${a}` : null;
    default: return null;
  }
}
