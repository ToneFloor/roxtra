// Pure logic for the server browser (no DOM, no network): normalising, health hints, filters, sorting,
// the quick-join pickers, local history of joined servers, friend marks and private-server pin/hide.
// Adapted from RoValra (GPL-3.0) content/features/games/serverlist/recentservers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/pinPrivateServers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/hidePrivateServers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-210.js (join probe body ~8190, status/queue handling ~9819-9860), src/main-1.js (join script schema 56983-57052, status 22 = queue 174601)
import { JOIN_URL, REGION_JOIN_URL } from "./regionRule";
import { lookupRegion, findPlace, type Place, type RegionView, viewPlace } from "./regions";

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
/** `ownerId` is the Roblox user id of the owner (null when Roblox does not say): the server browser shows renewal date, invite link and regenerate only on the viewer's own servers. */
export type PrivRow = { id: string; name: string; owner: string; ownerId: number | null; playing: number; max: number; accessCode: string | null };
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
      ownerId: ((v) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null))((o.owner as { id?: unknown } | undefined)?.id ?? o.ownerId),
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

// ── private servers: pin, hide and saved links (local only, nothing is sent to Roblox) ───────────────
export const PRIVATE_KEY = "roxtra.servers.private";
export const PRIVATE_CAP = 200;
export const LINK_CAP = 100;
/** A private-server link somebody gave you, kept for the game page it was saved on. `url` is always the canonical form from parsePrivateLink. */
export type SavedLink = { placeId: number; url: string; name: string; at: number };
export type PrivateState = { pinned: string[]; hidden: string[]; links: SavedLink[] };
const cleanIds = (a: unknown): string[] => [...new Set((Array.isArray(a) ? a : []).filter(isServerId))].slice(0, PRIVATE_CAP);

export type LinkParse = { ok: true; url: string } | { ok: false; error: string };
/**
 * Accepts the two kinds of private-server invite link Roblox hands out: `roblox.com/share?code=...&type=Server` and
 * `roblox.com/games/<place>/...?privateServerLinkCode=...`. Returns the canonical https URL, or why it is refused.
 * A link with a place in it must be for `placeId` (the page it is saved on). A share link has no place in it, so it is taken on trust.
 */
export function parsePrivateLink(text: string, placeId: number): LinkParse {
  const bad = (error: string): LinkParse => ({ ok: false, error });
  let u: URL;
  try { u = new URL(String(text).trim()); } catch { return bad("Paste a private server link."); }
  if (u.protocol !== "https:" || (u.hostname !== "www.roblox.com" && u.hostname !== "roblox.com")) return bad("That is not a roblox.com link.");
  if (u.pathname.replace(/\/+$/, "") === "/share") {
    const code = u.searchParams.get("code") ?? "";
    if ((u.searchParams.get("type") ?? "").toLowerCase() !== "server" || !/^[A-Za-z0-9]{8,64}$/.test(code)) return bad("That share link is not a private server link.");
    return { ok: true, url: `https://www.roblox.com/share?code=${code}&type=Server` };
  }
  const game = /^\/games\/(\d+)(?:\/|$)/.exec(u.pathname)?.[1];
  const code = u.searchParams.get("privateServerLinkCode") ?? "";
  if (!game || !/^[A-Za-z0-9_-]{1,64}$/.test(code)) return bad("That is not a private server link.");
  if (Number(game) !== placeId) return bad("That link is for a different experience.");
  return { ok: true, url: `https://www.roblox.com/games/${game}?privateServerLinkCode=${code}` };
}

function cleanLinks(a: unknown): SavedLink[] {
  const out: SavedLink[] = [];
  const seen = new Set<string>();
  for (const r of Array.isArray(a) ? a : []) {
    const o = r as Record<string, unknown> | null;
    const placeId = typeof o?.placeId === "number" && Number.isInteger(o.placeId) && o.placeId > 0 ? o.placeId : 0;
    if (!o || !placeId || typeof o.url !== "string") continue;
    const p = parsePrivateLink(o.url, placeId);
    if (!p.ok || p.url !== o.url || seen.has(p.url) || out.length >= LINK_CAP) continue;
    seen.add(p.url);
    out.push({ placeId, url: p.url, name: typeof o.name === "string" ? o.name.trim().slice(0, 60) : "", at: typeof o.at === "number" && o.at > 0 ? o.at : 0 });
  }
  return out;
}
export function normalizePrivate(raw: unknown): PrivateState {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pinned = cleanIds(o.pinned);
  return { pinned, hidden: cleanIds(o.hidden).filter((id) => !pinned.includes(id)), links: cleanLinks(o.links) };
}
/** Saves a link for this game. The same link twice is kept once (its first name stays). Throws the reason when it is refused. */
export function addLink(st: PrivateState, placeId: number, text: string, name: string, now = Date.now()): PrivateState {
  const p = parsePrivateLink(text, placeId);
  if (!p.ok) throw new Error(p.error);
  if (st.links.some((l) => l.url === p.url)) return st;
  if (st.links.length >= LINK_CAP) throw new Error(`At most ${LINK_CAP} saved links.`);
  return { ...st, links: [{ placeId, url: p.url, name: name.trim().slice(0, 60), at: now }, ...st.links] };
}
export const removeLink = (st: PrivateState, url: string): PrivateState => ({ ...st, links: st.links.filter((l) => l.url !== url) });
export const linksFor = (st: PrivateState, placeId: number): SavedLink[] => st.links.filter((l) => l.placeId === placeId);

/** Pinning a hidden server unhides it; toggling again unpins. Newest pin goes first. */
export function togglePin(st: PrivateState, id: string): PrivateState {
  if (!isServerId(id)) return st;
  return st.pinned.includes(id)
    ? { ...st, pinned: st.pinned.filter((x) => x !== id) }
    : { ...st, pinned: [id, ...st.pinned].slice(0, PRIVATE_CAP), hidden: st.hidden.filter((x) => x !== id) };
}
/** Hiding a pinned server unpins it; toggling again shows it again. */
export function toggleHide(st: PrivateState, id: string): PrivateState {
  if (!isServerId(id)) return st;
  return st.hidden.includes(id)
    ? { ...st, hidden: st.hidden.filter((x) => x !== id) }
    : { ...st, pinned: st.pinned.filter((x) => x !== id), hidden: [id, ...st.hidden].slice(0, PRIVATE_CAP) };
}
/** Pinned first (most recent pin first), then the rest in Roblox's order. Hidden ones are returned separately. */
export function arrangePrivate<T extends { id: string }>(rows: readonly T[], st: Pick<PrivateState, "pinned" | "hidden">): { shown: T[]; hidden: T[] } {
  const hidden = rows.filter((r) => st.hidden.includes(r.id));
  const rest = rows.filter((r) => !st.hidden.includes(r.id));
  const pinOrder = (r: T) => { const i = st.pinned.indexOf(r.id); return i < 0 ? Infinity : i; };
  const cmp = (a: number, b: number) => (a === b ? 0 : a < b ? -1 : 1); // not a - b: Infinity - Infinity is NaN
  const shown = rest.map((r, i) => ({ r, i })).sort((a, b) => cmp(pinOrder(a.r), pinOrder(b.r)) || a.i - b.i).map((x) => x.r);
  return { shown, hidden };
}

// ── server region (one join-info request per server, answered once per tab session) ────────────────
// Roblox's public list has no location. gamejoin's join-game-instance answers "can this account join server X" with a join script that
// names the data centre and the server address. That is the same request the Play button makes. Roxtra sends it for a server that is on
// screen (a few at a time, capped per page, see AutoRegion), or on a click of Show region / Show regions, and never launches anything with
// the answer. Every lookup goes to REGION_JOIN_URL: the tag makes the one network rule in regionRule.ts apply the Roblox app User-Agent to it.
export { JOIN_URL, REGION_JOIN_URL };
/** Exactly RoGold's probe body (chunk-210.js ~8190): the place and the server id, nothing else. */
export const joinProbeBody = (placeId: number, serverId: string) => ({ placeId, gameId: serverId });
/** RoGold: status 22 = queued (rf = no joinScript and status != 22), status 12 = private/reserved server you cannot join from here. */
export const STATUS_QUEUE = 22, STATUS_PRIVATE = 12;
export const REGION_BATCH_CAP = 10, REGION_BATCH_PAUSE_MS = 1500;
/** Automatic lookups (servers scrolled into view): at most this many requests per page load, one every REGION_BATCH_PAUSE_MS. Clicks do not count. */
export const REGION_AUTO_CAP = 12;
/** After this many answers in a row without a location, automatic lookups stop for the page (Roblox is refusing; no point asking more). */
export const REGION_AUTO_MISS_LIMIT = 3;
export const REGION_KEY = "rx.servers.region";
export const REGION_STORE_CAP = 300;

export type JoinInfo = { status: number | null; message: string; dataCenterId: number | null; address: string | null; udmuxAddress: string | null; queuePosition: number };

const posInt = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);
const str = (v: unknown, max = 200): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const ipOrNull = (v: unknown): string | null => (typeof v === "string" && /^[0-9a-fA-F:.]{3,45}$/.test(v) ? v : null);

/** Reads a gamejoin answer tolerantly: joinScript may be an object or a JSON string, any field may be missing. Never throws. */
export function parseJoinInfo(raw: unknown): JoinInfo {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  let js: unknown = o.joinScript;
  if (typeof js === "string") { try { js = JSON.parse(js); } catch { js = null; } }
  const j = (js && typeof js === "object" ? js : {}) as Record<string, unknown>;
  const ud = Array.isArray(j.UdmuxEndpoints) ? (j.UdmuxEndpoints[0] as Record<string, unknown> | undefined) : undefined;
  return {
    status: typeof o.status === "number" && Number.isInteger(o.status) ? o.status : null,
    message: str(o.message),
    dataCenterId: posInt(j.DataCenterId),
    address: ipOrNull(j.MachineAddress),
    udmuxAddress: ipOrNull(ud?.Address),
    queuePosition: posInt(o.queuePosition) ?? 0,
  };
}

/** What the row remembers about one server. Never holds the join ticket or the server's address. */
export type RegionAnswer = { status: number | null; message: string; dc: number | null; queue: number; place: Place | null; hasScript: boolean };

export function answerFromJoin(info: JoinInfo): RegionAnswer {
  const hasScript = info.dataCenterId != null || info.address != null;
  return {
    status: info.status, message: info.message, dc: info.dataCenterId, queue: info.queuePosition,
    place: hasScript ? findPlace(info.dataCenterId, info.address, info.udmuxAddress) : null, hasScript,
  };
}

export type RegionLine = { kind: "region" | "queue" | "private" | "message"; text: string; flag: string; queue: number; view: RegionView | null };
/** Text for a row. Region and queue position can both show; otherwise whatever Roblox said (status + message) is shown as is. */
export function describeAnswer(a: RegionAnswer): RegionLine {
  if (a.hasScript) {
    const view = viewPlace(a.place, a.dc);
    return { kind: "region", text: view.label, flag: view.flag, queue: a.queue, view };
  }
  if (a.queue > 0) return { kind: "queue", text: `In Roblox's join queue: position ${a.queue}`, flag: "", queue: a.queue, view: null };
  if (a.status === STATUS_PRIVATE) return { kind: "private", text: `Roblox would not share this server's location${a.message ? ` ("${a.message}")` : ""}. Checked 2026-12-16: a plain browser request is refused for public servers too; Roxtra sends the Roblox app's User-Agent on this lookup, and Roblox may still refuse.`, flag: "", queue: 0, view: null };
  return { kind: "message", text: a.message ? `Roblox says: ${a.message}` : a.status != null ? `Roblox answered with status ${a.status} and no location.` : "Roblox sent no location for this server.", flag: "", queue: 0, view: null };
}

/** Roblox's reason from an error body ({errors:[{message}]}), else a generic line. */
export function joinErrorText(status: number, body: unknown): string {
  const e = (body as { errors?: { message?: unknown }[]; message?: unknown } | null | undefined);
  const m = str(e?.errors?.[0]?.message) || str(e?.message);
  if (m) return `Roblox says: ${m}`;
  return status === 401 || status === 403 ? "Roblox did not accept the lookup (are you signed in? it may also ask for a check)." : `Roblox answered with an error (${status}).`;
}

/** Which rows a "Show regions" click asks about: in list order, skipping full servers (Roblox may queue the account for those), answered and duplicate ones, at most `cap`. */
export function pickRegionBatch(rows: readonly Pick<Srv, "id" | "playing" | "max">[], answered: (id: string) => boolean, cap = REGION_BATCH_CAP): string[] {
  const out: string[] = [];
  for (const r of rows) {
    if (out.length >= cap) break;
    if (isFull(r) || answered(r.id) || out.includes(r.id)) continue;
    out.push(r.id);
  }
  return out;
}

/**
 * Budget for the automatic lookups of one page: a fixed number of real requests, and a stop after a run of answers that carry no location.
 * Only the content script's queue asks it; cached answers never reach it (RegionBook answers those without a request).
 */
export class AutoRegion {
  private sent = 0; private misses = 0;
  constructor(private cap = REGION_AUTO_CAP, private missLimit = REGION_AUTO_MISS_LIMIT) {}
  get left(): number { return this.stopped ? 0 : Math.max(0, this.cap - this.sent); }
  get stopped(): boolean { return this.misses >= this.missLimit; }
  /** true = one more request may go out now; counts it. */
  take(): boolean { if (this.left <= 0) return false; this.sent++; return true; }
  record(a: Pick<RegionAnswer, "hasScript">): void { this.misses = a.hasScript ? 0 : this.misses + 1; }
}

/** "Join closest": the open server with the lowest ping Roblox measured for this account (the best "nearest" signal there is: Roxtra does not know where you are). Ties: better health. null = no open server has a ping. */
export function pickClosest(list: readonly Srv[]): Srv | null {
  const c = list.filter((s) => joinable(s) && s.ping != null).sort((a, b) => (a.ping as number) - (b.ping as number) || better(a, b));
  return c[0] ?? null;
}

export type RegionStore = { load(): Record<string, RegionAnswer>; save(all: Record<string, RegionAnswer>): void };
export type AskResult = { ok: true; answer: RegionAnswer; cached: boolean } | { ok: false; reason: "rate-limit" | "failed"; retryAfter: number; text: string };

/**
 * Answer book: at most ONE request per server id per tab session (the store is sessionStorage in the page).
 * An answer from Roblox is kept even when it says "full" or "private". A 429 (Roblox did not process it) or a network failure is not kept,
 * so the next click may try again; two clicks at once share one request. `fetcher` throws {status, retryAfter, body} like ApiError.
 */
export class RegionBook {
  private map = new Map<string, RegionAnswer>();
  private busy = new Map<string, Promise<AskResult>>();
  constructor(private store: RegionStore | null = null) {
    try { for (const [k, v] of Object.entries(store?.load() ?? {})) if (isServerId(k) && v && typeof v === "object") this.map.set(k, v); } catch { /* unreadable store: start empty */ }
  }
  get(id: string): RegionAnswer | undefined { return this.map.get(id); }
  has(id: string): boolean { return this.map.has(id); }
  get size(): number { return this.map.size; }
  ask(id: string, fetcher: () => Promise<unknown>): Promise<AskResult> {
    if (!isServerId(id)) return Promise.resolve({ ok: false, reason: "failed", retryAfter: 0, text: "Not a server id." });
    const hit = this.map.get(id);
    if (hit) return Promise.resolve({ ok: true, answer: hit, cached: true });
    const run = this.busy.get(id);
    if (run) return run;
    const p = (async (): Promise<AskResult> => {
      try {
        const answer = answerFromJoin(parseJoinInfo(await fetcher()));
        this.remember(id, answer);
        return { ok: true, answer, cached: false };
      } catch (e) {
        const x = e as { status?: unknown; retryAfter?: unknown; body?: unknown };
        const status = typeof x?.status === "number" ? x.status : 0;
        if (status === 429) return { ok: false, reason: "rate-limit", retryAfter: Math.max(1, Number(x.retryAfter) || 30), text: "Roblox limits these lookups." };
        if (status >= 400) { // Roblox did answer: keep what it said so this server is never asked twice
          const answer: RegionAnswer = { status: null, message: joinErrorText(status, x.body).replace(/^Roblox says: /, ""), dc: null, queue: 0, place: null, hasScript: false };
          if (status === 401 || status === 403) return { ok: false, reason: "failed", retryAfter: 0, text: joinErrorText(status, x.body) };
          this.remember(id, answer);
          return { ok: true, answer, cached: false };
        }
        return { ok: false, reason: "failed", retryAfter: 0, text: "Could not reach Roblox." };
      } finally { this.busy.delete(id); }
    })();
    this.busy.set(id, p);
    return p;
  }
  private remember(id: string, a: RegionAnswer) {
    this.map.set(id, a);
    while (this.map.size > REGION_STORE_CAP) this.map.delete(this.map.keys().next().value as string);
    try { this.store?.save(Object.fromEntries(this.map)); } catch { /* storage full or blocked: still cached in memory */ }
  }
}
export { lookupRegion };

// ── the viewer's own private servers: renewal date, invite link, regenerate (logged in) ──────────────
const asRec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const asStr = (v: unknown): string => (typeof v === "string" ? v : "");
export type VipDetails = {
  link: string;
  active: boolean | null;
  expired: boolean;
  /** ms since epoch, null when unknown. */
  expiresAt: number | null;
  price: number | null;
  /** true = renews, false = will lapse, null = unknown. */
  renews: boolean | null;
  /** permissions.friendsAllowed (RoGold private-servers schema): null when not sent. */
  friendsAllowed: boolean | null;
};

/**
 * `GET games/v1/vip-servers/{id}` (RoValra privateserver.js reads link, active, accessCode, subscription.expired; the rest of the
 * subscription fields come from Roblox's public VIP-server model and RoGold's private-servers schema). All UNVERIFIED logged in.
 */
export function normalizeVipDetails(raw: unknown): VipDetails | null {
  const r = asRec(raw);
  if (!r) return null;
  const s = asRec(r.subscription);
  const exp = Date.parse(asStr(s?.expirationDate ?? r.expirationDate));
  const renewFlag = s?.hasRecurringProfile ?? s?.willRenew ?? r.willRenew;
  return {
    link: asStr(r.link), active: typeof r.active === "boolean" ? r.active : null,
    expired: s?.expired === true || (s?.active === false && Number.isFinite(exp) && exp < Date.now()),
    expiresAt: Number.isFinite(exp) ? exp : null, price: num(s?.price ?? r.priceInRobux),
    renews: typeof renewFlag === "boolean" ? renewFlag : null,
    friendsAllowed: typeof asRec(r.permissions)?.friendsAllowed === "boolean" ? asRec(r.permissions)!.friendsAllowed as boolean : null,
  };
}

/** Only an https roblox.com game link is ever copied. */
export function safeInviteLink(link: string): string | null {
  try {
    const u = new URL(link);
    return u.protocol === "https:" && (u.hostname === "www.roblox.com" || u.hostname === "roblox.com") && /^\/games\//i.test(u.pathname) ? u.href : null;
  } catch { return null; }
}

/** Regenerating a link only makes sense for a live subscription that is allowed to join (RoValra disables it when inactive). */
export const canRegenerate = (d: VipDetails | null): boolean => !!d && !d.expired && d.active !== false;

export function renewalText(d: VipDetails | null, now: number, fmtDate: (ms: number) => string = (ms) => new Date(ms).toISOString().slice(0, 10)): string {
  if (!d) return "Details unavailable";
  if (d.expired) return d.expiresAt ? `Expired ${fmtDate(d.expiresAt)}` : "Expired";
  const price = d.price !== null && d.price > 0 ? ` for R$ ${d.price.toLocaleString("en-US")}` : "";
  if (d.expiresAt === null) return d.renews === false ? "Will not renew" : "Subscription active";
  if (d.expiresAt < now) return `Expired ${fmtDate(d.expiresAt)}`;
  return d.renews === false ? `Ends ${fmtDate(d.expiresAt)} (will not renew)` : `Renews ${fmtDate(d.expiresAt)}${price}`;
}
