// Experiences of a community or player: hidden games, and the rows and totals of the creator dashboard. null is "Roblox did not say", never 0.
// Hidden games and place visits adapted from RoValra (GPL-3.0) features/groups/hiddenGroupGames.js, placevisits.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { csv } from "./format";
import { count, id, image, obj, rows, str, time } from "./parse";

export type Listed = { readonly id: number; readonly name: string; readonly placeId: number | null; /** false: private. null: unknown. */ readonly active: boolean | null; readonly created: number | null; readonly updated: number | null; readonly visits: number | null };
/** Rows of develop v1 universes, games v2 games and gamesV2. Archived ones are left out. */
export const parseList = (raw: unknown): Listed[] => rows(raw).flatMap((r) => {
  const uid = id(r["id"]);
  return !uid || r["isArchived"] === true ? [] : [{ id: uid, name: str(r["name"]), placeId: id(obj(r["rootPlace"])["id"] ?? r["rootPlaceId"]) || null,
    active: typeof r["isActive"] === "boolean" ? r["isActive"] : null, created: time(r["created"]), updated: time(r["updated"]), visits: count(r["placeVisits"]) }];
});
/** In the list of all games, but not in the public one. */
export const hiddenOnly = <T extends { readonly id: number }>(all: readonly T[], pub: readonly { readonly id: number }[]): T[] => { const known = new Set(pub.map((g) => g.id)); return all.filter((g) => !known.has(g.id)); };
/** Known numbers added up. null when none is known. */
export const sum = (list: readonly (number | null)[]): number | null => list.reduce<number | null>((n, x) => (x == null ? n : (n ?? 0) + x), null);

export type Game = {
  readonly universeId: number; readonly placeId: number | null; readonly name: string; readonly playing: number | null; readonly visits: number | null; readonly favorites: number | null;
  readonly up: number | null; readonly down: number | null; readonly created: number | null; readonly updated: number | null; readonly active: boolean | null; readonly icon: string | null;
};
const byId = (answers: readonly unknown[], key = "id") => new Map(answers.flatMap(rows).map((r) => [id(r[key]), r]));
/** One row per experience. Details win over the listing; what neither has stays null. */
export function merge(list: readonly Listed[], details: readonly unknown[], votes: readonly unknown[], icons: readonly unknown[] = [], favorites: ReadonlyMap<number, number> = new Map()): Game[] {
  const det = byId(details), vot = byId(votes), ico = byId(icons, "targetId"), seen = new Set<number>();
  return list.filter((l) => !seen.has(l.id) && !!seen.add(l.id)).map((l) => {
    const d = det.get(l.id) ?? {}, v = vot.get(l.id) ?? {}, i = ico.get(l.id) ?? {};
    return { universeId: l.id, placeId: id(d["rootPlaceId"]) || l.placeId, name: str(d["name"]) || l.name || `Experience ${l.id}`,
      playing: count(d["playing"]), visits: count(d["visits"]) ?? l.visits, favorites: count(d["favoritedCount"]) ?? favorites.get(l.id) ?? null,
      up: count(v["upVotes"]), down: count(v["downVotes"]), created: time(d["created"]) ?? l.created, updated: time(d["updated"]) ?? l.updated, active: l.active,
      icon: i["state"] === "Completed" ? image(i["imageUrl"]) : null };
  });
}
/** Of `ids`, the ones whose details have no favourite count. Pass only ids whose details request worked: a failed one must not cause more requests. */
export const noFavorites = (details: readonly unknown[], ids: readonly number[]): number[] => { const have = byId(details); return ids.filter((x) => count(have.get(x)?.["favoritedCount"]) == null); };

/** 0 to 1. null: no votes, or unknown. */
export const likeRatio = (up: number | null, down: number | null): number | null => { const u = Math.max(0, up ?? 0), d = Math.max(0, down ?? 0); return u + d > 0 ? u / (u + d) : null; };
export const ratioText = (r: number | null): string => (r == null ? "-" : `${Math.round(r * 1000) / 10}%`);

type Counts = Pick<Game, "playing" | "visits" | "favorites" | "up" | "down">;
export type Totals = Counts & { readonly count: number; readonly ratio: number | null };
/** Adds up what is known. `unread` says how many are missing in it. */
export function totals(games: readonly Counts[]): Totals {
  const add = (k: keyof Counts) => (games.length ? sum(games.map((g) => g[k])) : 0), up = add("up"), down = add("down");
  return { count: games.length, playing: add("playing"), visits: add("visits"), favorites: add("favorites"), up, down, ratio: likeRatio(up, down) };
}
export const unread = (games: readonly Counts[]): number => games.filter((g) => g.playing == null || g.visits == null).length;

export type SortKey = "name" | "playing" | "visits" | "favorites" | "likes" | "ratio" | "created" | "updated";
/** A copy, sorted. Unknown values come last in both directions. */
export function sortGames<G extends Counts & Pick<Game, "universeId" | "name" | "created" | "updated">>(games: readonly G[], key: SortKey, dir: 1 | -1 = -1): G[] {
  const value = (g: G) => (key === "name" ? null : key === "ratio" ? likeRatio(g.up, g.down) : key === "likes" ? g.up : g[key]);
  return [...games].sort((a, b) => {
    if (key === "name") return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) * dir || a.universeId - b.universeId;
    const x = value(a), y = value(b);
    return x == null || y == null ? Number(x == null) - Number(y == null) || a.universeId - b.universeId : (x - y) * dir || a.universeId - b.universeId;
  });
}

export const hubUrl = (universeId: number): string => `https://create.roblox.com/dashboard/creations/experiences/${universeId}/overview`;
export const gameUrl = (placeId: number | null): string => (placeId ? `https://www.roblox.com/games/${placeId}/-` : "");
export const CSV_HEAD = ["Universe ID", "Place ID", "Name", "Playing", "Visits", "Favourites", "Likes", "Dislikes", "Like ratio", "Created", "Updated", "Creator Hub"] as const;
const iso = (ms: number | null) => (ms == null ? "" : new Date(ms).toISOString());
/** Unknown is an empty cell. */
export const gamesCsv = (games: readonly Game[]): string => csv(CSV_HEAD, games.map((g) => {
  const r = likeRatio(g.up, g.down);
  return [g.universeId, g.placeId, g.name, g.playing, g.visits, g.favorites, g.up, g.down, r == null ? null : Math.round(r * 10000) / 10000, iso(g.created), iso(g.updated), hubUrl(g.universeId)];
}));
