// Servers as numbers: reading Roblox's rows, health, filters, order, and which one a quick join takes. No page, no requests.
export type Srv = { id: string; playing: number; max: number; /** null: Roblox did not say. */ fps: number | null; ping: number | null };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
/** Nothing that could change an address. */
export const isServerId = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(s);
const num = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
export type Obj = Record<string, unknown>;
export const rows = (v: unknown): Obj[] => Array.isArray(v) ? v.filter((x): x is Obj => !!x && typeof x === "object") : [];

export function normalizeServers(raw: unknown): Srv[] {
  const out = new Map<string, Srv>();
  for (const o of rows(raw)) {
    const id = o["id"], playing = num(o["playing"]), max = num(o["maxPlayers"]);
    if (!isServerId(id) || out.has(id) || playing === null || max === null || playing < 0 || max <= 0) continue;
    out.set(id, { id, playing, max, fps: num(o["fps"]), ping: num(o["ping"]) });
  }
  return [...out.values()];
}
export const mergeServers = (base: readonly Srv[], incoming: readonly Srv[]): Srv[] => [...new Map([...base, ...incoming].map((s) => [s.id, s])).values()];

// ── health. Servers aim for 60 fps; Roblox does not say whose ping it reports, so both are hints ──
export const FPS_GOOD = 55, FPS_OK = 40, FPS_LAGGY = 30, PING_GOOD = 120, PING_OK = 250, PING_LAGGY = 350;
export type Level = "good" | "ok" | "poor" | "unknown";
export const fpsLevel = (fps: number | null): Level => fps === null ? "unknown" : fps >= FPS_GOOD ? "good" : fps >= FPS_OK ? "ok" : "poor";
export const pingLevel = (ping: number | null): Level => ping === null ? "unknown" : ping <= PING_GOOD ? "good" : ping <= PING_OK ? "ok" : "poor";
type Numbers = Pick<Srv, "fps" | "ping">;
export function health(s: Numbers): { level: Level; fps: Level; ping: Level; laggy: boolean } {
  const fps = fpsLevel(s.fps), ping = pingLevel(s.ping), level = (["poor", "ok", "good"] as const).find((l) => l === fps || l === ping) ?? "unknown"; // the worse of the two
  const slow = s.fps ?? 60, far = s.ping ?? 0;
  return { level, fps, ping, laggy: slow < FPS_LAGGY || far > PING_LAGGY || (slow < FPS_OK && far > PING_OK) };
}
/** 0 to 1; null when Roblox gave neither number. */
export function healthScore(s: Numbers): number | null {
  const clamp = (v: number, top: number) => Math.max(0, Math.min(v, top)) / top;
  const parts = [s.fps === null ? null : clamp(s.fps, 60), s.ping === null ? null : 1 - clamp(s.ping, 400)].filter((p) => p !== null);
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}
type Room = Pick<Srv, "playing" | "max">;
export const isFull = (s: Room): boolean => s.playing >= s.max;
export const nearEmptyLimit = (max: number): number => Math.max(1, Math.floor(max * 0.1));
export const isNearEmpty = (s: Room): boolean => s.playing <= nearEmptyLimit(s.max);
export const isAlmostFull = (s: Room): boolean => !isFull(s) && s.playing >= Math.ceil(s.max * 0.9);
export const fillState = (s: Room): "full" | "almost-full" | "near-empty" | "normal" => isFull(s) ? "full" : isAlmostFull(s) ? "almost-full" : isNearEmpty(s) ? "near-empty" : "normal";

// ── filters and order, over what is loaded: never a request ──
export type Filters = { hideFull: boolean; hideNearEmpty: boolean; hideLaggy: boolean; min: number | null; max: number | null; friendIds?: ReadonlySet<string> | null };
export const NO_FILTERS: Filters = { hideFull: false, hideNearEmpty: false, hideLaggy: false, min: null, max: null, friendIds: null };
/** "12" is 12; anything that is not a plain count means no limit. */
export const parseCount = (v: unknown): number | null => { const t = String(v ?? "").trim(); return /^\d{1,4}$/.test(t) ? Number(t) : null; };
export const filterServers = (list: readonly Srv[], f: Filters): Srv[] => list.filter((s) =>
  !((f.hideFull && isFull(s)) || (f.hideNearEmpty && isNearEmpty(s)) || (f.hideLaggy && health(s).laggy) || (f.min !== null && s.playing < f.min) || (f.max !== null && s.playing > f.max) || (f.friendIds && !f.friendIds.has(s.id))));

export type SortKey = "fewest" | "most" | "ping" | "fps" | "health";
const VALUE: Record<SortKey, (s: Srv) => number | null> = { fewest: (s) => s.playing, most: (s) => -s.playing, ping: (s) => s.ping, fps: (s) => s.fps === null ? null : -s.fps, health: (s) => { const h = healthScore(s); return h === null ? null : -h; } };
const byId = (a: Srv, b: Srv): number => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
/** Unknown numbers last; equal ones by id, so the order never jumps between two draws. */
export const sortServers = (list: readonly Srv[], key: SortKey): Srv[] => {
  const of = VALUE[key];
  return [...list].sort((a, b) => { const x = of(a), y = of(b); return x === y ? byId(a, b) : x === null ? 1 : y === null ? -1 : x - y || byId(a, b); });
};

// ── which server a quick join takes ──
const joinable = (s: Srv, free = 1): boolean => s.max - s.playing >= free;
const better = (a: Srv, b: Srv): number => (healthScore(b) ?? -1) - (healthScore(a) ?? -1) || byId(a, b);
/** Laggy servers only when nothing else has room. A server with nobody in it is a dead entry. */
export function pickRandom(list: readonly Srv[], rnd: () => number = Math.random): Srv | null {
  const open = list.filter((s) => joinable(s) && s.playing > 0), calm = open.filter((s) => !health(s).laggy), pool = calm.length ? calm : open;
  return pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))] ?? null;
}
export const pickEmptiest = (list: readonly Srv[], n: number): Srv | null => list.filter((s) => joinable(s) && s.playing >= Math.max(1, n)).sort((a, b) => a.playing - b.playing || better(a, b))[0] ?? null;
export const pickSmallest = (list: readonly Srv[]): Srv | null => pickEmptiest(list, 1);
export const pickFullestWithRoom = (list: readonly Srv[], minFree = 1): Srv | null => list.filter((s) => joinable(s, Math.max(1, minFree))).sort((a, b) => b.playing - a.playing || better(a, b))[0] ?? null;
/** The lowest ping Roblox reports is the best "nearest" there is: ROXTRA does not know where you are. */
export const pickClosest = (list: readonly Srv[]): Srv | null => list.filter((s) => joinable(s) && s.ping !== null).sort((a, b) => a.ping! - b.ping! || better(a, b))[0] ?? null;

// ── links people can copy ──
export const joinUrl = (placeId: number, serverId: string): string => `https://www.roblox.com/games/start?placeId=${placeId}&gameInstanceId=${encodeURIComponent(serverId)}`;
/** Not checked signed in: the name "accessCode". */
export const privateJoinUrl = (placeId: number, accessCode: string): string => `https://www.roblox.com/games/start?placeId=${placeId}&accessCode=${encodeURIComponent(accessCode)}`;

// ── friends ──
export type FriendServer = Srv & { friends: { id: number | null; name: string }[] };
/** Roblox can send empty names; a server without one readable friend is left out. */
export function normalizeFriendServers(raw: unknown): FriendServer[] {
  const byServer = new Map(rows(raw).map((o) => [o["id"], o]));
  return normalizeServers(raw).map((s) => ({ ...s, friends: rows(byServer.get(s.id)?.["players"]).map((p) => {
    const id = p["id"], name = [p["displayName"], p["name"]].find((n) => typeof n === "string" && n);
    return { id: typeof id === "number" && id > 0 ? id : null, name: (name as string | undefined) ?? "" };
  }).filter((p) => p.name) })).filter((s) => s.friends.length);
}
export const friendIdSet = (list: readonly FriendServer[]): Set<string> => new Set(list.map((f) => f.id));
export function friendLabel(names: readonly string[], show = 3): string {
  const n = names.filter(Boolean);
  return n.slice(0, show).join(", ") + (n.length > show ? ` +${n.length - show}` : "");
}
export function agoText(now: number, t: number): string {
  const s = Math.max(0, Math.floor((now - t) / 1000));
  return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86_400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86_400)} d ago`;
}
