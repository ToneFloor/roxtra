// The Continue row: Roblox's own "recently visited" order, plus private games by the day you last played them. Rules only.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:195217-195384 (accurate Continue, private games)
import { isObj, list, num, text } from "../data/read";

export type Game = { universeId: number; placeId: number; name: string };
const once = <T extends Game>(games: readonly T[]): T[] => [...new Map([...games].reverse().map((g) => [g.universeId, g])).values()].reverse();

/** The RecentlyVisited list of the search landing page. null: no usable list, so the row stays as it is. */
export function parseRecentlyVisited(raw: unknown): Game[] | null {
  const sort = list(isObj(raw) ? raw["sorts"] : null).filter(isObj).find((x) => x["sortId"] === "RecentlyVisited");
  const games = once(list(sort?.["games"]).filter(isObj).map((g) => ({ universeId: num(g["universeId"]), placeId: num(g["rootPlaceId"]) || num(g["placeId"]), name: text(g["name"]).trim() })).filter((g) => g.universeId && g.placeId));
  return games.length ? games : null;
}
/** Only what Roblox calls exactly "Private", in the order of `order`. */
export function parsePrivateUniverses(raw: unknown, order: readonly number[] = []): Game[] {
  const rank = (g: Game) => { const i = order.indexOf(g.universeId); return i < 0 ? order.length : i; };
  return once(list(isObj(raw) ? raw["data"] : null).filter(isObj).filter((r) => r["privacyType"] === "Private")
    .map((r) => ({ universeId: num(r["id"]), placeId: num(r["rootPlaceId"]), name: text(r["name"]).trim() })).filter((g) => g.universeId && g.placeId && g.name)).sort((a, b) => rank(a) - rank(b));
}
/** Games worth asking about: played lately and not in the row, last played first. `last`: game -> local day (YYYY-MM-DD). */
export const privateCandidates = (last: ReadonlyMap<number, string>, shown: ReadonlySet<number>, max = 40): number[] =>
  [...last].filter(([u]) => !shown.has(u)).sort((a, b) => b[1].localeCompare(a[1]) || a[0] - b[0]).slice(0, max).map(([u]) => u);

/** A private game goes before the first game last played on an earlier day. A game with no known day is never jumped over. */
function interleave<T extends Game>(row: readonly T[], priv: readonly Game[], day: ReadonlyMap<number, string>): (T | Game)[] {
  const have = new Set(row.map((g) => g.universeId)), wait = priv.filter((g) => !have.has(g.universeId)), out: (T | Game)[] = [];
  for (const g of row) {
    const played = day.get(g.universeId);
    while (played && wait[0] && (day.get(wait[0].universeId) ?? "") > played) out.push(wait.shift()!);
    out.push(g);
  }
  return [...out, ...wait];
}
/** The new row, never longer than the old one (30 when it was empty). A game the row already has keeps its own object, so the page
 *  reuses Roblox's tile. `recent` and `priv` are null when off or unavailable. */
export function mergeContinue<T extends Game>(row: T[], recent: readonly Game[] | null, priv: readonly Game[] | null, day: ReadonlyMap<number, string>): (T | Game)[] {
  if (!recent?.length && !priv?.length) return row;
  const cap = row.length || 30, mine = new Map(row.filter((g) => g.universeId).map((g) => [g.universeId, g]));
  if (!recent?.length) return interleave(row, priv!, day).slice(0, cap);
  const first = once(priv?.length ? interleave(recent, priv, day) : [...recent]), used = new Set(first.map((g) => g.universeId));
  return [...first.map((g) => mine.get(g.universeId) ?? g), ...row.filter((g) => !g.universeId || !used.has(g.universeId))].slice(0, cap);
}
/** Same games, same order: then the page is not touched. */
export const sameContinue = (a: readonly Game[], b: readonly Game[]): boolean => a.length === b.length && a.every((g, i) => g === b[i]);

/** Both ids in a game tile's link. 0: not there. */
export function tileIds(href: string): { universeId: number; placeId: number } {
  try {
    const u = new URL(href, "https://www.roblox.com");
    return { universeId: num(u.searchParams.get("universeId")), placeId: num(u.searchParams.get("placeId")) || num(/\/games\/(\d+)(?:\/|$)/.exec(u.pathname)?.[1]) };
  } catch { return { universeId: 0, placeId: 0 }; }
}
