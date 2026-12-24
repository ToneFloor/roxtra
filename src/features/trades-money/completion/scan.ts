// Game completion without page or network: reading Roblox's answers, badges by game, counting, sorting, and whether a saved result still counts.
import { byName } from "../../../core/format";

export const MAX_OWNED = 15_000; // 150 requests, one after the other. Not higher: saved results that ended here would pass for full ones
export const MAX_UNIVERSE_PAGES = 10;
export const RETRY_ROUNDS = 3; // with the delay below: half a minute at most, for a limit that lasts some seconds
export const RETRY_DELAY = 5_000;
export const CACHE_MS = 7 * 86_400_000; // the setting's description promises it
export const CACHE_USERS = 10; // the biggest take some hundred KB each, and the browser gives an extension 10 MB
const MIN_WINNERS = 5; // fewer can be the maker and the testers alone
const CLOCK_SLACK = 60_000;

/** awarded: how many players have it. rate: Roblox's win rate, 0 to 1. */
export type Badge = { id: number; name: string; desc: string; enabled: boolean; awarded: number; rate: number };
/** order: its place in the player's list, 0 is the newest. */
export type OwnedBadge = Badge & { placeId: number; order: number };
export type Place = { universeId: number; name: string };
/** Saved. universeId null: Roblox did not say. total, obtainable null: not known. recent: the lowest `order` among its badges. */
export type Game = { placeId: number; universeId: number | null; name: string; owned: number[]; ownedObtainable: number; total: number | null; obtainable: number | null; recent: number };
export type Mode = "obtainable" | "all";
export type SortBy = "completion" | "badges" | "name" | "recent";
/** percent: 0 to 100, not rounded. */
export type Figure = { owned: number; total: number | null; percent: number | null };
/** Saved. */
export type Cached = { t: number; uid: number; badges: number; games: Game[] };

type Raw = Readonly<Record<string, unknown>>;
const obj = (v: unknown): Raw => (typeof v === "object" && v !== null ? (v as Raw) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const amount = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0);
/** One page of a list: the rows that `read` can use, and where the next page starts. */
function page<T>(raw: unknown, read: (row: unknown) => T | null): { rows: T[]; next: string | null } {
  const { data, nextPageCursor } = obj(raw), rows: T[] = [];
  for (const row of arr(data)) {
    const good = read(row);
    if (good) rows.push(good);
  }
  return { rows, next: text(nextPageCursor) || null };
}

export function parseBadge(raw: unknown): Badge | null {
  const b = obj(raw), s = obj(b.statistics);
  if (!isId(b.id)) return null;
  return { id: b.id, name: text(b.displayName) || text(b.name) || `Badge ${b.id}`, desc: text(b.displayDescription) || text(b.description), enabled: b.enabled !== false, awarded: amount(s.awardedCount), rate: Math.min(1, amount(s.winRatePercentage)) };
}
function parseOwned(raw: unknown): Omit<OwnedBadge, "order"> | null {
  const badge = parseBadge(raw), { id } = obj(obj(raw).awarder);
  return badge && isId(id) ? { ...badge, placeId: id } : null;
}
/** `start`: how many rows were read before this page. Only usable rows get a number. */
export function parseOwnedPage(raw: unknown, start: number): { rows: OwnedBadge[]; next: string | null } {
  const { rows, next } = page(raw, parseOwned);
  return { rows: rows.map((b, i) => ({ ...b, order: start + i })), next };
}
export const parseUniversePage = (raw: unknown): { rows: Badge[]; next: string | null } => page(raw, parseBadge);
export function parsePlaceDetails(raw: unknown): Map<number, Place> {
  const out = new Map<number, Place>();
  for (const r of arr(raw)) { const { placeId, universeId, name } = obj(r); if (isId(placeId) && isId(universeId)) out.set(placeId, { universeId, name: text(name) }); }
  return out;
}

export const isObtainable = (b: Pick<Badge, "enabled" | "awarded">): boolean => b.enabled && b.awarded >= MIN_WINNERS;

/** One row per game: two places of the same game are one, under the place of its newest badge. */
export function groupGames(owned: readonly OwnedBadge[], places: ReadonlyMap<number, Place>): Game[] {
  const games = new Map<string, Game>(), seen = new Set<number>();
  for (const b of [...owned].sort((x, y) => x.order - y.order)) {
    if (seen.has(b.id)) continue;
    seen.add(b.id);
    const place = places.get(b.placeId), key = place ? `game ${place.universeId}` : `place ${b.placeId}`;
    let g = games.get(key);
    if (!g) games.set(key, (g = { placeId: b.placeId, universeId: place?.universeId ?? null, name: "", owned: [], ownedObtainable: 0, total: null, obtainable: null, recent: b.order }));
    g.owned.push(b.id);
    g.name ||= place?.name ?? "";
  }
  return [...games.values()].map((g) => ({ ...g, name: g.name || "Unknown game" })).sort((x, y) => y.owned.length - x.owned.length);
}
/** `all`: the game's own list. null: it was too long. */
export function withTotals(g: Game, all: readonly Badge[] | null): Game {
  if (!all) return { ...g, ownedObtainable: 0, total: null, obtainable: null };
  const can = new Set(all.filter(isObtainable).map((b) => b.id));
  return { ...g, ownedObtainable: g.owned.filter((id) => can.has(id)).length, total: new Set(all.map((b) => b.id)).size, obtainable: can.size };
}

/** Are only obtainable badges counted here? A game that has none of them left counts all it has. */
export const onlyObtainable = (g: Game, mode: Mode): boolean => mode === "obtainable" && !!g.obtainable;
export function figure(g: Game, mode: Mode): Figure {
  const only = onlyObtainable(g, mode), total = only ? g.obtainable : g.total;
  if (!total) return { owned: g.owned.length, total: null, percent: null };
  const owned = Math.min(total, only ? g.ownedObtainable : g.owned.length);
  return { owned, total, percent: (owned / total) * 100 };
}
export function overall(games: readonly Game[], mode: Mode): { games: number; badges: number; complete: number; percent: number | null } {
  let badges = 0, complete = 0, have = 0, of = 0;
  for (const g of games) {
    const f = figure(g, mode);
    badges += g.owned.length;
    if (f.total === null) continue;
    have += f.owned; of += f.total;
    if (f.owned === f.total) complete++;
  }
  return { games: games.length, badges, complete, percent: of ? (have / of) * 100 : null };
}

export function sortGames(games: readonly Game[], by: SortBy, mode: Mode): Game[] {
  const most = (a: Game, b: Game) => b.owned.length - a.owned.length;
  if (by === "name") return [...games].sort((a, b) => byName(a.name, b.name));
  if (by === "recent") return [...games].sort((a, b) => a.recent - b.recent);
  if (by === "badges") return [...games].sort(most);
  const part = new Map(games.map((g) => [g, figure(g, mode).percent ?? -1]));
  return [...games].sort((a, b) => part.get(b)! - part.get(a)! || most(a, b));
}
/** The player's own first, the last earned on top; then the missing ones, rarest first. */
export function sortBadges<T extends { rate: number; owned: boolean; awardedAt?: string }>(badges: readonly T[]): T[] {
  const dated: { badge: T; time: number }[] = [], undated: T[] = [], missing: T[] = [];
  for (const badge of badges) {
    const time = badge.awardedAt ? Date.parse(badge.awardedAt) : NaN;
    if (!badge.owned) missing.push(badge);
    else if (Number.isNaN(time)) undated.push(badge);
    else dated.push({ badge, time });
  }
  dated.sort((x, y) => y.time - x.time);
  missing.sort((x, y) => x.rate - y.rate);
  return [...dated.map((d) => d.badge), ...undated, ...missing];
}

/** 0 to 100 for the bar. How many badges there will be is not known, so that part gets slower and never ends; the totals take by far the longest. */
export function progress(phase: "badges" | "places" | "totals", done = 0, of = 0): number {
  if (phase === "badges") return 15 * (1 - 1 / (1 + Math.max(0, done) / 1000));
  if (phase === "places") return 17;
  return 20 + 79 * (of > 0 ? Math.min(1, Math.max(0, done / of)) : 0);
}

const isGame = (v: unknown): boolean => {
  const g = obj(v);
  return isId(g.placeId) && (g.universeId === null || isId(g.universeId)) && typeof g.name === "string" && Array.isArray(g.owned) && g.owned.every(isId)
    && isCount(g.ownedObtainable) && (g.total === null || isCount(g.total)) && (g.obtainable === null || isCount(g.obtainable)) && isCount(g.recent);
};
/** One damaged game makes all of it unusable: it is read anew. */
export function readCache(v: unknown, uid: number, now: number): Cached | null {
  const c = obj(v), age = typeof c.t === "number" ? now - c.t : NaN;
  return c.uid === uid && age <= CACHE_MS && age >= -CLOCK_SLACK && Array.isArray(c.games) && c.games.every(isGame) ? (v as Cached) : null;
}
/** The keys to remove: all but the newest `keep`. */
export function evict(index: Record<string, number>, keep = CACHE_USERS): string[] {
  const oldestFirst = Object.keys(index).sort((a, b) => index[a]! - index[b]!);
  return oldestFirst.slice(0, Math.max(0, oldestFirst.length - keep));
}
