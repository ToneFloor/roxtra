// The rules of the Continue row: Roblox's two answers, which games to ask about, the new order, a tile's link. No page, no network.
import { isObj, list, num, once, text } from "../data/read";

export type Game = { universeId: number; placeId: number; name: string };

/** What can be shown of a list of either answer, by universe id. The two name their ids differently; `places`: best first. */
function usable(entries: unknown, universe: string, places: readonly string[], fits: (g: Game, entry: Record<string, unknown>) => boolean = () => true): Map<number, Game> {
  const found = new Map<number, Game>();
  for (const entry of list(entries)) {
    if (!isObj(entry)) continue;
    const game: Game = { universeId: num(entry[universe]), placeId: 0, name: text(entry["name"]).trim() };
    for (const field of places) game.placeId ||= num(entry[field]);
    if (game.universeId && game.placeId && !found.has(game.universeId) && fits(game, entry)) found.set(game.universeId, game);
  }
  return found;
}

/** The games played last, latest first. null: the answer has no such list, which never means "nothing played". */
export function parseRecentlyVisited(raw: unknown): Game[] | null {
  if (!isObj(raw)) return null;
  for (const sort of list(raw["sorts"])) {
    if (!isObj(sort) || sort["sortId"] !== "RecentlyVisited") continue; // its title depends on the language
    const played = usable(sort["games"], "universeId", ["rootPlaceId", "placeId"]);
    return played.size ? [...played.values()] : null;
  }
  return null;
}

/** Only what Roblox calls exactly "Private", sorted as in `order`. */
export function parsePrivateUniverses(raw: unknown, order: readonly number[] = []): Game[] {
  const found = usable(isObj(raw) && raw["data"], "id", ["rootPlaceId"], (g, entry) => entry["privacyType"] === "Private" && g.name !== "");
  const asked = order.flatMap((u) => found.get(u) ?? []);
  return [...new Set([...asked, ...found.values()])];
}

/** Played lately and not in `shown`, latest first. 50: more than most play in a month, and the ids still fit into one address. */
export function privateCandidates(last: ReadonlyMap<number, string>, shown: ReadonlySet<number>, max = 50): number[] {
  const byDay = new Map<string, number[]>();
  for (const [u, day] of last) if (!shown.has(u)) byDay.set(day, [...(byDay.get(day) ?? []), u]);
  const days = [...byDay.keys()].sort().reverse();
  return days.flatMap((day) => byDay.get(day)!.sort((a, b) => a - b)).slice(0, max);
}

const ROOM = 30; // for a row without tiles: about what one row of Home holds
/** The row in its new order, never longer than it was. What it has already keeps its own object, because the page finds Roblox's tile by it. */
export function mergeContinue<T extends Game>(row: T[], recent: readonly Game[] | null, priv: readonly Game[] | null, day: ReadonlyMap<number, string>): (T | Game)[] {
  const played = recent ?? [], hidden = priv ?? [];
  if (played.length + hidden.length === 0) return row;
  const key = (g: T | Game) => g.universeId || g; // a tile without an id is like no other
  const own = new Map(once<T>(row, key).map((g) => [key(g), g])), mine = (g: Game): T | Game => own.get(key(g)) ?? g;
  const head = once<T | Game>(played.length ? played.map(mine) : row, key), there = new Set(head.map(key));
  for (const g of once(hidden, key)) {
    if (there.has(key(g))) continue;
    const last = day.get(g.universeId), at = last === undefined ? -1 : head.findIndex((o) => { const d = day.get(o.universeId); return d !== undefined && d < last; });
    head.splice(at < 0 ? head.length : at, 0, mine(g));
  }
  return once<T | Game>([...head, ...row], key).slice(0, row.length || ROOM);
}

/** The very same objects at the same places. */
export function sameContinue(a: readonly Game[], b: readonly Game[]): boolean {
  let alike = 0;
  while (alike < a.length && a[alike] === b[alike]) alike++;
  return alike === Math.max(a.length, b.length);
}

/** 0: not in the link. */
export function tileIds(href: string): { universeId: number; placeId: number } {
  const ids = { universeId: 0, placeId: 0 }, base = "https://www.roblox.com";
  if (!URL.canParse(href, base)) return ids;
  const link = new URL(href, base), path = link.pathname.split("/");
  ids.universeId = num(link.searchParams.get("universeId"));
  ids.placeId = num(link.searchParams.get("placeId")) || num(path[path.indexOf("games") + 1]); // no "games": path[0], always empty
  return ids;
}
