// Pure logic for the server browser (no DOM, no network): normalising, health hints, filters, sorting,
// the quick-join pickers, local history of joined servers, friend marks and private-server pin/hide.
// Adapted from RoValra (GPL-3.0) content/features/games/serverlist/recentservers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/pinPrivateServers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/hidePrivateServers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.

/** One server as Roxtra uses it. `fps`/`ping` are null when Roblox does not send them. */
export type Srv = { id: string; playing: number; max: number; fps: number | null; ping: number | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Roblox server ids are UUIDs. Mock data in tests uses short ids, so only reject anything that could break out of a URL. */
export const isServerId = (s: unknown): s is string => typeof s === "string" && s.length > 0 && s.length <= 64 && /^[A-Za-z0-9_-]+$/.test(s);
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Keep only well-formed rows (id, playing >= 0, max > 0). Duplicate ids keep the first. */
export function normalizeServers(raw: unknown): Srv[] {
  const out: Srv[] = [];
  const seen = new Set<string>();
  for (const r of Array.isArray(raw) ? raw : []) {
    const o = r as Record<string, unknown> | null;
    if (!o || !isServerId(o.id) || seen.has(o.id)) continue;
    const playing = num(o.playing), max = num(o.maxPlayers);
    if (playing == null || max == null || playing < 0 || max <= 0) continue;
    seen.add(o.id);
    out.push({ id: o.id, playing, max, fps: num(o.fps), ping: num(o.ping) });
  }
  return out;
}

/** Add `incoming` to `base`, newer data replaces older rows with the same id. Returns a new array. */
export function mergeServers(base: Srv[], incoming: Srv[]): Srv[] {
  const map = new Map(base.map((s) => [s.id, s]));
  for (const s of incoming) map.set(s.id, s);
  return [...map.values()];
}

// ── health hints (from the numbers the public endpoint already returns) ─────────────────────────────
// Roblox servers target 60 fps. `ping` is what the endpoint reports; Roblox does not document whose ping it is,
// so it is shown as a hint, not a measurement.
export const FPS_GOOD = 55, FPS_OK = 40, FPS_LAGGY = 30;
export const PING_GOOD = 120, PING_OK = 250, PING_LAGGY = 350;

export type Level = "good" | "ok" | "poor" | "unknown";
export type Health = { level: Level; fps: Level; ping: Level; laggy: boolean };

export const fpsLevel = (fps: number | null): Level => (fps == null ? "unknown" : fps >= FPS_GOOD ? "good" : fps >= FPS_OK ? "ok" : "poor");
export const pingLevel = (ping: number | null): Level => (ping == null ? "unknown" : ping <= PING_GOOD ? "good" : ping <= PING_OK ? "ok" : "poor");
const RANK: Record<Level, number> = { good: 0, ok: 1, poor: 2, unknown: -1 };

export function health(s: Pick<Srv, "fps" | "ping">): Health {
  const f = fpsLevel(s.fps), p = pingLevel(s.ping);
  const known = [f, p].filter((l) => l !== "unknown");
  const level: Level = known.length ? known.reduce((a, b) => (RANK[b] > RANK[a] ? b : a)) : "unknown";
  // laggy = the server itself struggles (low fps), or the connection is bad, or both are mediocre together
  const laggy = (s.fps != null && s.fps < FPS_LAGGY) || (s.ping != null && s.ping > PING_LAGGY) ||
    (s.fps != null && s.ping != null && s.fps < FPS_OK && s.ping > PING_OK);
  return { level, fps: f, ping: p, laggy };
}

/** 0..1, higher is better; null when neither number is known. */
export function healthScore(s: Pick<Srv, "fps" | "ping">): number | null {
  const parts: number[] = [];
  if (s.fps != null) parts.push(Math.max(0, Math.min(s.fps, 60)) / 60);
  if (s.ping != null) parts.push(1 - Math.max(0, Math.min(s.ping, 400)) / 400);
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

export const isFull = (s: Pick<Srv, "playing" | "max">) => s.playing >= s.max;
/** at most 10% of the capacity (but at least 1 player counts as near-empty only on tiny servers) */
export const nearEmptyLimit = (max: number) => Math.max(1, Math.floor(max * 0.1));
export const isNearEmpty = (s: Pick<Srv, "playing" | "max">) => s.playing <= nearEmptyLimit(s.max);
export const isAlmostFull = (s: Pick<Srv, "playing" | "max">) => !isFull(s) && s.playing >= Math.ceil(s.max * 0.9);
export type Fill = "full" | "almost-full" | "near-empty" | "normal";
export const fillState = (s: Pick<Srv, "playing" | "max">): Fill => (isFull(s) ? "full" : isAlmostFull(s) ? "almost-full" : isNearEmpty(s) ? "near-empty" : "normal");

// ── filters and sorting (client side, over already fetched pages) ─────────────────────────────────────
export type Filters = { hideFull: boolean; hideNearEmpty: boolean; hideLaggy: boolean; min: number | null; max: number | null; friendIds?: ReadonlySet<string> | null };
export const NO_FILTERS: Filters = { hideFull: false, hideNearEmpty: false, hideLaggy: false, min: null, max: null, friendIds: null };

/** "12" -> 12, "" / "abc" / "-3" / "1.5" -> null (no limit). */
export function parseCount(v: unknown): number | null {
  const t = String(v ?? "").trim();
  return /^\d{1,4}$/.test(t) ? Number(t) : null;
}

export function filterServers(list: readonly Srv[], f: Filters): Srv[] {
  return list.filter((s) => {
    if (f.hideFull && isFull(s)) return false;
    if (f.hideNearEmpty && isNearEmpty(s)) return false;
    if (f.hideLaggy && health(s).laggy) return false;
    if (f.min != null && s.playing < f.min) return false;
    if (f.max != null && s.playing > f.max) return false;
    if (f.friendIds && !f.friendIds.has(s.id)) return false;
    return true;
  });
}

export type SortKey = "fewest" | "most" | "ping" | "fps" | "health";
/** Never mutates. Missing numbers always sort last. Ties break on id so the order is stable between renders. */
export function sortServers(list: readonly Srv[], key: SortKey): Srv[] {
  const byId = (a: Srv, b: Srv) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const nullLast = (a: number | null, b: number | null, dir: 1 | -1) => (a == null ? (b == null ? 0 : 1) : b == null ? -1 : (a - b) * dir);
  const cmp: Record<SortKey, (a: Srv, b: Srv) => number> = {
    fewest: (a, b) => a.playing - b.playing,
    most: (a, b) => b.playing - a.playing,
    ping: (a, b) => nullLast(a.ping, b.ping, 1),
    fps: (a, b) => nullLast(a.fps, b.fps, -1),
    health: (a, b) => nullLast(healthScore(a), healthScore(b), -1),
  };
  return [...list].sort((a, b) => cmp[key](a, b) || byId(a, b));
}

// ── quick-join pickers ───────────────────────────────────────────────────────────────────────────────
const joinable = (s: Srv, minFree = 1) => s.max - s.playing >= minFree;
const better = (a: Srv, b: Srv) => (healthScore(b) ?? -1) - (healthScore(a) ?? -1) || (a.id < b.id ? -1 : 1);

/** Random joinable server; servers flagged laggy are skipped unless nothing else is left. `rnd` is injectable for tests. */
export function pickRandom(list: readonly Srv[], rnd: () => number = Math.random): Srv | null {
  const open = list.filter((s) => joinable(s));
  const calm = open.filter((s) => !health(s).laggy);
  const pool = calm.length ? calm : open;
  if (!pool.length) return null;
  return pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))];
}
/** The server with the fewest players that still has room (>= 1 player: an empty one is a dead entry). Ties: better health. */
export function pickSmallest(list: readonly Srv[]): Srv | null { return pickEmptiest(list, 1); }
/** Fewest players, but at least `n`. Null when no loaded server has that many yet. */
export function pickEmptiest(list: readonly Srv[], n: number): Srv | null {
  const c = list.filter((s) => joinable(s) && s.playing >= Math.max(1, n)).sort((a, b) => a.playing - b.playing || better(a, b));
  return c[0] ?? null;
}
/** Most players while keeping `minFree` open slots (default 1). Ties: better health. */
export function pickFullestWithRoom(list: readonly Srv[], minFree = 1): Srv | null {
  const c = list.filter((s) => joinable(s, Math.max(1, minFree))).sort((a, b) => b.playing - a.playing || better(a, b));
  return c[0] ?? null;
}

// ── join links (a click only; Roxtra never joins by itself) ───────────────────────────────────────────
export const joinUrl = (placeId: number, serverId: string) =>
  `https://www.roblox.com/games/start?placeId=${placeId}&gameInstanceId=${encodeURIComponent(serverId)}`;
/** UNVERIFIED parameter name (accessCode): mock only until checked in a signed-in browser. */
export const privateJoinUrl = (placeId: number, accessCode: string) =>
  `https://www.roblox.com/games/start?placeId=${placeId}&accessCode=${encodeURIComponent(accessCode)}`;

// ── recent servers (local history of servers joined through Roxtra's buttons) ─────────────────────────
export const RECENT_KEY = "roxtra.servers.recent";
export const RECENT_PER_PLACE = 15, RECENT_PLACES = 40;
export type RecentEntry = { id: string; t: number };
export type RecentState = Record<string, RecentEntry[]>;

export function normalizeRecent(raw: unknown): RecentState {
  const out: RecentState = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [place, arr] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d+$/.test(place) || !Array.isArray(arr)) continue;
    const seen = new Set<string>();
    const rows: RecentEntry[] = [];
    for (const e of arr) {
      const o = e as Record<string, unknown> | null;
      if (!o || !isServerId(o.id) || typeof o.t !== "number" || !Number.isFinite(o.t) || seen.has(o.id)) continue;
      seen.add(o.id); rows.push({ id: o.id, t: o.t });
    }
    if (rows.length) out[place] = rows.sort((a, b) => b.t - a.t).slice(0, RECENT_PER_PLACE);
  }
  return out;
}
/** New state with `serverId` at the front of the place's list (moved if already there). Oldest places and rows are dropped past the caps. */
export function addRecent(state: RecentState, placeId: number, serverId: string, now: number): RecentState {
  if (!Number.isInteger(placeId) || placeId <= 0 || !isServerId(serverId)) return state;
  const key = String(placeId);
  const rows = [{ id: serverId, t: now }, ...(state[key] ?? []).filter((e) => e.id !== serverId)].slice(0, RECENT_PER_PLACE);
  const next: RecentState = { ...state, [key]: rows };
  const keys = Object.keys(next);
  if (keys.length > RECENT_PLACES) {
    keys.sort((a, b) => (next[b][0]?.t ?? 0) - (next[a][0]?.t ?? 0));
    for (const k of keys.slice(RECENT_PLACES)) delete next[k];
  }
  return next;
}
export function removeRecent(state: RecentState, placeId: number, serverId?: string): RecentState {
  const key = String(placeId);
  if (!state[key]) return state;
  const next = { ...state };
  if (serverId === undefined) delete next[key];
  else { next[key] = next[key].filter((e) => e.id !== serverId); if (!next[key].length) delete next[key]; }
  return next;
}
export type RecentRow = RecentEntry & { live: Srv | null };
/** A rejoin link is only offered while the server still appears in the lists Roxtra has loaded. */
export function recentRows(entries: readonly RecentEntry[], pool: readonly Srv[]): RecentRow[] {
  const byId = new Map(pool.map((s) => [s.id, s]));
  return entries.map((e) => ({ ...e, live: byId.get(e.id) ?? null }));
}
export function agoText(now: number, t: number): string {
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

// ── friends in servers ────────────────────────────────────────────────────────────────────────────────
export type FriendServer = Srv & { friends: { id: number | null; name: string }[] };
/** Rows of `servers/Friend` (logged in only): the same server shape plus `players` with names. Rows with no readable friend are dropped. */
export function normalizeFriendServers(raw: unknown): FriendServer[] {
  const base = normalizeServers(raw);
  const byId = new Map<string, Record<string, unknown>>();
  for (const r of Array.isArray(raw) ? raw : []) if (r && typeof (r as { id?: unknown }).id === "string") byId.set((r as { id: string }).id, r as Record<string, unknown>);
  const out: FriendServer[] = [];
  for (const s of base) {
    const players = byId.get(s.id)?.players;
    const friends: FriendServer["friends"] = [];
    for (const p of Array.isArray(players) ? players : []) {
      const o = p as Record<string, unknown> | null;
      const name = typeof o?.displayName === "string" && o.displayName ? o.displayName : typeof o?.name === "string" ? o.name : "";
      if (!name) continue;
      friends.push({ id: typeof o?.id === "number" && o.id > 0 ? o.id : null, name });
    }
    if (friends.length) out.push({ ...s, friends });
  }
  return out;
}
export type PrivRow = { id: string; name: string; owner: string; playing: number; max: number; accessCode: string | null };
/** Rows of `games/{placeId}/private-servers`. The id is `vipServerId` (a number), kept as a string. */
export function normalizePrivateRows(raw: unknown): PrivRow[] {
  const out: PrivRow[] = [];
  const seen = new Set<string>();
  for (const r of Array.isArray(raw) ? raw : []) {
    const o = r as Record<string, unknown> | null;
    if (!o) continue;
    const id = typeof o.vipServerId === "number" || typeof o.vipServerId === "string" ? String(o.vipServerId) : "";
    if (!isServerId(id) || seen.has(id)) continue;
    seen.add(id);
    const owner = (o.owner as { displayName?: unknown; name?: unknown } | undefined) ?? {};
    out.push({
      id,
      name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 80) : "Private server",
      owner: typeof owner.displayName === "string" && owner.displayName ? owner.displayName : typeof owner.name === "string" ? owner.name : "",
      playing: num(o.playing) ?? 0, max: num(o.maxPlayers) ?? 0,
      accessCode: typeof o.accessCode === "string" && isServerId(o.accessCode) ? o.accessCode : null,
    });
  }
  return out;
}
export const friendIdSet =(fs: readonly FriendServer[]): Set<string> => new Set(fs.map((f) => f.id));
export function friendLabel(names: readonly string[], show = 3): string {
  const n = names.filter(Boolean);
  if (n.length <= show) return n.join(", ");
  return `${n.slice(0, show).join(", ")} +${n.length - show}`;
}

// ── private servers: pin and hide (local only, nothing is sent to Roblox) ─────────────────────────────
export const PRIVATE_KEY = "roxtra.servers.private";
export const PRIVATE_CAP = 200;
export type PrivateState = { pinned: string[]; hidden: string[] };
const cleanIds = (a: unknown): string[] => [...new Set((Array.isArray(a) ? a : []).filter(isServerId))].slice(0, PRIVATE_CAP);
export function normalizePrivate(raw: unknown): PrivateState {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pinned = cleanIds(o.pinned);
  return { pinned, hidden: cleanIds(o.hidden).filter((id) => !pinned.includes(id)) };
}
/** Pinning a hidden server unhides it; toggling again unpins. Newest pin goes first. */
export function togglePin(st: PrivateState, id: string): PrivateState {
  if (!isServerId(id)) return st;
  return st.pinned.includes(id)
    ? { pinned: st.pinned.filter((x) => x !== id), hidden: st.hidden }
    : { pinned: [id, ...st.pinned].slice(0, PRIVATE_CAP), hidden: st.hidden.filter((x) => x !== id) };
}
/** Hiding a pinned server unpins it; toggling again shows it again. */
export function toggleHide(st: PrivateState, id: string): PrivateState {
  if (!isServerId(id)) return st;
  return st.hidden.includes(id)
    ? { pinned: st.pinned, hidden: st.hidden.filter((x) => x !== id) }
    : { pinned: st.pinned.filter((x) => x !== id), hidden: [id, ...st.hidden].slice(0, PRIVATE_CAP) };
}
/** Pinned first (most recent pin first), then the rest in Roblox's order. Hidden ones are returned separately. */
export function arrangePrivate<T extends { id: string }>(rows: readonly T[], st: PrivateState): { shown: T[]; hidden: T[] } {
  const hidden = rows.filter((r) => st.hidden.includes(r.id));
  const rest = rows.filter((r) => !st.hidden.includes(r.id));
  const pinOrder = (r: T) => { const i = st.pinned.indexOf(r.id); return i < 0 ? Infinity : i; };
  const cmp = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1); // not a - b: Infinity - Infinity is NaN
  const shown = rest.map((r, i) => ({ r, i })).sort((a, b) => cmp(pinOrder(a.r), pinOrder(b.r)) || a.i - b.i).map((x) => x.r);
  return { shown, hidden };
}
