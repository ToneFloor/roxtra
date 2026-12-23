// Game completion: which badges somebody has, per game, against the badges the game gives. No DOM, no requests.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. RoGold's own backend is
// not used: totals come from Roblox's public badge lists.
import { byName } from "../../../core/format";

const DAY = 86_400_000;
/** Reading stops after this many badges of one user, and after this many pages of one game. */
export const MAX_OWNED = 15_000, MAX_UNIVERSE_PAGES = 10;
export const RETRY_ROUNDS = 2, RETRY_DELAY = 5_000;
export const CACHE_MS = 7 * DAY, STALE_MS = DAY, CACHE_USERS = 10;

export type Badge = { id: number; name: string; desc: string; enabled: boolean; iconId: number; awarded: number; rate: number; created?: string };
/** order: its place in the user's list, newest first. */
export type OwnedBadge = Badge & { placeId: number; order: number };
export type Place = { universeId: number; name: string };
export type Game = {
  placeId: number; universeId: number | null; name: string;
  owned: number[]; ownedObtainable: number;
  /** null: not known, or too many to count. */
  total: number | null; obtainable: number | null;
  /** The lowest `order` of its badges: lower is more recent. */
  recent: number;
};
export type Mode = "obtainable" | "all";
export type SortBy = "completion" | "badges" | "name" | "recent";

const num = (v: unknown, or = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : or);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const isId = (n: number): boolean => Number.isSafeInteger(n) && n > 0;

export function parseBadge(raw: unknown): Badge | null {
  const r = (raw ?? {}) as Record<string, unknown>, id = num(r.id), s = (r.statistics ?? {}) as Record<string, unknown>;
  return isId(id) ? {
    id, name: str(r.displayName) || str(r.name) || `Badge ${id}`, desc: str(r.displayDescription) || str(r.description), enabled: r.enabled !== false,
    iconId: num(r.displayIconImageId, num(r.iconImageId)), awarded: Math.max(0, num(s.awardedCount)), rate: Math.max(0, num(s.winRatePercentage)), created: str(r.created) || undefined,
  } : null;
}
const list = (raw: unknown) => { const r = raw as { data?: unknown; nextPageCursor?: unknown } | null; return { data: Array.isArray(r?.data) ? r.data as unknown[] : [], next: str(r?.nextPageCursor) || null }; };
/** A page of a user's badges. `start`: rows read before it. */
export function parseOwnedPage(raw: unknown, start: number): { rows: OwnedBadge[]; next: string | null } {
  const { data, next } = list(raw), rows: OwnedBadge[] = [];
  for (const d of data) {
    const b = parseBadge(d), placeId = num((d as { awarder?: { id?: unknown } } | null)?.awarder?.id);
    if (b && isId(placeId)) rows.push({ ...b, placeId, order: start + rows.length });
  }
  return { rows, next };
}
export function parseUniversePage(raw: unknown): { rows: Badge[]; next: string | null } {
  const { data, next } = list(raw);
  return { rows: data.map(parseBadge).filter((b) => b !== null), next };
}
export const parsePlaceDetails = (raw: unknown): Map<number, Place> => new Map((Array.isArray(raw) ? raw as (Record<string, unknown> | null)[] : []).flatMap((p) => {
  const placeId = num(p?.placeId), universeId = num(p?.universeId);
  return placeId > 0 && universeId > 0 ? [[placeId, { universeId, name: str(p?.name) }] as const] : [];
}));

/** You can still get it: it is on, and more than two players have it. */
export const isObtainable = (b: Pick<Badge, "enabled" | "awarded">): boolean => b.enabled && b.awarded > 2;
/** A word for the share of players who win it, 0 to 1. */
export const rarity = (rate: number): string => ([[0.01, "Impossible"], [0.05, "Extreme"], [0.1, "Hard"], [0.25, "Challenging"], [0.5, "Moderate"]] as const).find(([max]) => rate < max)?.[1] ?? "Easy";

const mostBadges = (a: Game, b: Game) => b.owned.length - a.owned.length;
export function groupGames(owned: readonly OwnedBadge[], places: ReadonlyMap<number, Place>): Game[] {
  const by = new Map<number, Game & { has: Set<number> }>();
  for (const b of owned) {
    const p = places.get(b.placeId);
    let g = by.get(b.placeId);
    if (!g) by.set(b.placeId, g = { placeId: b.placeId, universeId: p?.universeId ?? null, name: p?.name || "Unknown game", owned: [], ownedObtainable: 0, total: null, obtainable: null, recent: b.order, has: new Set() });
    g.has.add(b.id);
    g.recent = Math.min(g.recent, b.order);
  }
  return [...by.values()].map(({ has, ...g }) => ({ ...g, owned: [...has] })).sort(mostBadges);
}
/** `all`: every badge of the game; null when there were too many to read. */
export function withTotals(g: Game, all: readonly Badge[] | null): Game {
  if (!all) return { ...g, total: null, obtainable: null, ownedObtainable: 0 };
  const mine = new Set(g.owned), can = all.filter(isObtainable);
  return { ...g, total: all.length, obtainable: can.length, ownedObtainable: can.filter((b) => mine.has(b.id)).length };
}

export type Figure = { owned: number; total: number | null; percent: number | null };
/** A game without any badge you can still get counts all of them. */
export function figure(g: Game, mode: Mode): Figure {
  const some = mode === "obtainable" && !!g.obtainable, total = some ? g.obtainable : g.total, has = some ? g.ownedObtainable : g.owned.length;
  if (!total || total < 0) return { owned: g.owned.length, total: null, percent: null };
  const owned = Math.min(has, total);
  return { owned, total, percent: (owned / total) * 100 };
}
export function sortGames(games: readonly Game[], by: SortBy, mode: Mode): Game[] {
  const done = (g: Game) => figure(g, mode).percent ?? -1;
  return [...games].sort({
    completion: (a: Game, b: Game) => done(b) - done(a) || mostBadges(a, b), badges: mostBadges,
    name: (a: Game, b: Game) => byName(a.name, b.name), recent: (a: Game, b: Game) => a.recent - b.recent,
  }[by]);
}
/** Yours first, newest on top; then the rest, rarest first. */
export function sortBadges<T extends { rate: number; owned: boolean; awardedAt?: string }>(badges: readonly T[]): T[] {
  const at = (b: T) => Date.parse(b.awardedAt ?? "") || 0;
  return [...badges].sort((a, b) => Number(b.owned) - Number(a.owned) || (a.owned ? at(b) - at(a) : a.rate - b.rate));
}
export function overall(games: readonly Game[], mode: Mode): { games: number; badges: number; complete: number; percent: number | null } {
  const known = games.map((g) => figure(g, mode)).filter((f) => f.total !== null), of = known.reduce((s, f) => s + (f.total ?? 0), 0);
  return {
    games: games.length, badges: games.reduce((s, g) => s + g.owned.length, 0), complete: known.filter((f) => f.owned === f.total).length,
    percent: of ? (known.reduce((s, f) => s + f.owned, 0) / of) * 100 : null,
  };
}
/** 0 to 100 over the whole scan. */
export const progress = (phase: "badges" | "places" | "totals" | "done", done = 0, of = 0): number =>
  ({ badges: Math.min(15, 5 + done / 500), places: 30, totals: 40 + (of > 0 ? Math.round((55 * done) / of) : 0), done: 100 })[phase];

/** Stored under `roxtra.completion.<uid>`. Only a complete scan is stored. */
export type Cached = { t: number; uid: number; badges: number; games: Game[] };
export function readCache(v: unknown, uid: number, now: number): Cached | null {
  const c = v as Cached | null;
  return c?.uid === uid && Array.isArray(c.games) && typeof c.t === "number" && now - c.t <= CACHE_MS && c.t <= now + 60_000 ? c : null;
}
/** `index` holds the time of each stored scan. Gives the ones to remove. */
export const evict = (index: Record<string, number>, keep = CACHE_USERS): string[] => Object.entries(index).sort((a, b) => b[1] - a[1]).slice(keep).map(([k]) => k);
