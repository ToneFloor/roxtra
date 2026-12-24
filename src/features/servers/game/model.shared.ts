// Servers as numbers: Roblox's rows, health, filters, order, which one a quick join takes, links. No page, no requests, no storage, no kit.
export type Srv = { id: string; playing: number; max: number; /** null: Roblox did not say. */ fps: number | null; ping: number | null };
export type Obj = Record<string, unknown>;
export type Filters = { hideFull: boolean; hideNearEmpty: boolean; hideLaggy: boolean; min: number | null; max: number | null; friendIds?: ReadonlySet<string> | null };
export type SortKey = "fewest" | "most" | "ping" | "fps" | "health";
/** The store fills in missing names later, in these same objects. */
export type FriendServer = Srv & { friends: { id: number | null; name: string }[] };

// ── reading: never throws ──
/** It goes into addresses, so nothing else may pass. */
export const isServerId = (s: unknown): s is string => typeof s === "string" && /^[\w-]{1,64}$/.test(s);
export const rows = (v: unknown): Obj[] => Array.isArray(v) ? v.filter((o): o is Obj => !!o && typeof o === "object") : [];
const num = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;

function read<T extends Srv>(raw: unknown, shape: (s: Srv, o: Obj) => T | null): T[] {
  const all = new Map<string, T>();
  for (const o of rows(raw)) {
    const id = o["id"], playing = num(o["playing"]), max = num(o["maxPlayers"]);
    if (!isServerId(id) || all.has(id) || playing === null || playing < 0 || max === null || max <= 0) continue;
    const s = shape({ id, playing, max, fps: num(o["fps"]), ping: num(o["ping"]) }, o);
    if (s) all.set(id, s);
  }
  return [...all.values()];
}
export const normalizeServers = (raw: unknown): Srv[] => read(raw, (s) => s);
/** The incoming numbers win, at the place the server had. */
export function mergeServers(base: readonly Srv[], incoming: readonly Srv[]): Srv[] {
  const all = new Map<string, Srv>();
  for (const list of [base, incoming]) for (const s of list) all.set(s.id, s);
  return [...all.values()];
}

const word = (v: unknown): string => typeof v === "string" ? v.trim() : "";
export const normalizeFriendServers = (raw: unknown): FriendServer[] => read(raw, (s, o) => {
  const friends = rows(o["players"]).map((p) => { const id = num(p["id"]); return { id: id !== null && id > 0 ? id : null, name: word(p["displayName"]) || word(p["name"]) }; }).filter((f) => f.id !== null || f.name);
  return friends.length ? { ...s, friends } : null;
});
/** null: no limit. Six digits are more than any server holds. */
export const parseCount = (v: unknown): number | null => /^\d{1,6}$/.test(word(v)) ? Number(word(v)) : null;

// ── health. A server aims for 60 fps; whose ping Roblox reports it does not say. Both are hints ──
/** Half of what a server aims for: movement stutters. */
export const FPS_LAGGY = 30;
export const FPS_OK = 45;
/** Aiming and jumping miss. */
export const PING_LAGGY = 350;
/** From here on a delay is felt. */
export const PING_OK = 200;
const FPS_GOOD = 55, PING_GOOD = 120;
type Vitals = Pick<Srv, "fps" | "ping">;

/** The worse of the two numbers decides. One that is missing counts neither for nor against. */
export function health({ fps, ping }: Vitals): { level: "good" | "ok" | "poor" | "unknown"; laggy: boolean } {
  const f = fps ?? Infinity, p = ping ?? -Infinity;
  return {
    level: fps === null && ping === null ? "unknown" : f < FPS_OK || p > PING_OK ? "poor" : f < FPS_GOOD || p > PING_GOOD ? "ok" : "good",
    laggy: f < FPS_LAGGY || p > PING_LAGGY || (f < FPS_OK && p > PING_OK),
  };
}
/** The level first, so that "Best health" never shows a poor server above an OK one; inside a level the mean of the known numbers, each from 0 to 1. */
function score(s: Vitals): number {
  const { level, laggy } = health(s);
  if (level === "unknown") return -Infinity;
  const smooth = s.fps === null ? null : Math.min(60, Math.max(0, s.fps)) / 60, near = s.ping === null ? null : PING_OK / (PING_OK + Math.max(0, s.ping));
  return (laggy ? 0 : { poor: 1, ok: 2, good: 3 }[level]) + ((smooth ?? near)! + (near ?? smooth)!) / 2; // a missing one is taken to be like the other
}

// ── filters and order ──
export const isFull = (s: Pick<Srv, "playing" | "max">): boolean => s.playing >= s.max;
/** A tenth of the places, and one player always. */
const nearEmpty = (s: Srv): boolean => s.playing <= Math.max(1, s.max / 10);
export const filterServers = (list: readonly Srv[], f: Filters): Srv[] => list.filter((s) => !(f.hideFull && isFull(s)) && !(f.hideNearEmpty && nearEmpty(s)) && !(f.hideLaggy && health(s).laggy)
  && (f.min === null || s.playing >= f.min) && (f.max === null || s.playing <= f.max) && (!f.friendIds || f.friendIds.has(s.id)));

/** The highest comes first; -Infinity: not known, so last. */
const RANK: Record<SortKey, (s: Srv) => number> = { fewest: (s) => -s.playing, most: (s) => s.playing, ping: (s) => s.ping === null ? -Infinity : -s.ping, fps: (s) => s.fps ?? -Infinity, health: score };
const order = (...keys: SortKey[]) => (a: Srv, b: Srv): number => {
  for (const k of keys) { const x = RANK[k](a), y = RANK[k](b); if (x !== y) return x > y ? -1 : 1; }
  return Number(a.id > b.id) - Number(a.id < b.id);
};
export const sortServers = (list: readonly Srv[], key: SortKey): Srv[] => [...list].sort(order(key));

// ── picking: only where there is room and somebody plays. Roblox also lists dead servers, with nobody in them ──
const open = (list: readonly Srv[]): Srv[] => list.filter((s) => s.playing >= 1 && !isFull(s));
const best = (list: readonly Srv[], key: SortKey): Srv | null => open(list).sort(order(key, "health"))[0] ?? null;
const steady = (s: Srv): boolean => !health(s).laggy;
/** Laggy ones only when nothing else is left. */
export function pickRandom(list: readonly Srv[], rnd: () => number = Math.random): Srv | null {
  const room = open(list), from = room.some(steady) ? room.filter(steady) : room;
  return from[Math.min(from.length - 1, Math.floor(rnd() * from.length))] ?? null;
}
export const pickEmptiest = (list: readonly Srv[], n: number): Srv | null => best(list.filter((s) => s.playing >= n), "fewest");
export const pickFullestWithRoom = (list: readonly Srv[]): Srv | null => best(list, "most");
/** The lowest ping is the nearest there is: ROXTRA doesn't know where the user is. */
export const pickClosest = (list: readonly Srv[]): Srv | null => best(list.filter((s) => s.ping !== null), "ping");

// ── words and links ──
const start = (placeId: number, name: string, value: string): string => `https://www.roblox.com/games/start?placeId=${placeId}&${name}=${encodeURIComponent(value)}`;
export const joinUrl = (placeId: number, serverId: string): string => start(placeId, "gameInstanceId", serverId);
/** The name `accessCode` was never checked with a signed-in account. */
export const privateJoinUrl = (placeId: number, accessCode: string): string => start(placeId, "accessCode", accessCode);
export const friendIdSet = (list: readonly FriendServer[]): Set<string> => new Set(list.map((s) => s.id));
/** "Ann, ben, cat and 2 more". A name that is not there yet counts among "more". */
export function friendLabel(names: readonly string[]): string {
  const said = names.filter(Boolean).slice(0, 3), more = names.length - said.length;
  if (!said.length) return more > 1 ? `${more} friends` : more ? "A friend" : "";
  return said.join(", ") + (more ? ` and ${more} more` : "");
}
