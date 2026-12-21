// The one-time move of the old Bookmark button's games (roxtra.gameBookmarks@<id>) into the Bookmarks playlist.
// Bookmark format adapted from RoValra (GPL-3.0) shared/gameBookmarks.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { isObj, num, posId, text, Unreadable } from "./clean";
import { BOOKMARKS_ID, MAX_LISTS, MAX_NAME, type Item, type PlaylistState, readPlaylists, withBookmarks } from "./playlists";

export const BOOKMARKS_KEY = "roxtra.gameBookmarks";
const NO_CATEGORY = "uncategorized";
type Old = Omit<Item, "note"> & { categories: string[] };

function readOld(v: unknown): { categories: { id: string; name: string }[]; games: Old[] } {
  if (!isObj(v) || (v["bookmarks"] !== undefined && !isObj(v["bookmarks"]))) throw new Unreadable("old bookmarks");
  const categories: { id: string; name: string }[] = [], games = new Map<number, Old>();
  for (const c of Array.isArray(v["categories"]) ? v["categories"] : []) {
    const name = isObj(c) ? text(c["name"], MAX_NAME) : "", id = isObj(c) ? c["id"] : null;
    if (typeof id === "string" && id !== NO_CATEGORY && name && !categories.some((x) => x.id === id)) categories.push({ id, name });
  }
  for (const e of Object.values(v["bookmarks"] ?? {})) {
    const universeId = isObj(e) ? posId(e["universeId"]) : null, rootPlaceId = isObj(e) ? posId(e["rootPlaceId"]) : null;
    if (!isObj(e) || !universeId || !rootPlaceId) continue;
    games.set(universeId, { universeId, rootPlaceId, name: text(e["name"], 120), addedAt: Math.max(0, num(Number(e["addedAt"]))), categories: Array.isArray(e["categoryIds"]) ? e["categoryIds"].filter((x) => typeof x === "string") : [] });
  }
  return { categories, games: [...games.values()].sort((a, b) => a.addedAt - b.addedAt || a.universeId - b.universeId) };
}

/** What to store for playlists, or null when there is nothing to move. Every bookmark lands in Bookmarks, oldest first; each old category
 *  that holds games is also a playlist of its name. Nothing is cut, whatever the limits say: they stop new games, not old ones. */
export function mergeBookmarks(playlists: unknown, legacy: unknown, now = Date.now()): PlaylistState | null {
  const s = readPlaylists(playlists);
  if (legacy === undefined || s.bookmarksMigrated) return null; // a list moved before is never merged again: removed games stay removed
  const old = readOld(legacy);
  withBookmarks(s, now);
  const put = (to: { items: Item[] }, games: Old[]) => {
    const have = new Set(to.items.map((i) => i.universeId));
    for (const { categories: _, ...g } of games) if (!have.has(g.universeId)) to.items.push({ ...g, note: "" });
  };
  put(s.lists[0]!, old.games);
  for (const c of old.categories) {
    const games = old.games.filter((g) => g.categories.includes(c.id));
    if (!games.length) continue;
    let list = s.lists.find((l) => l.name.toLowerCase() === c.name.toLowerCase());
    if (!list) {
      if (s.lists.length > MAX_LISTS) continue; // the games themselves are in Bookmarks
      s.lists.push(list = { id: "p" + crypto.randomUUID(), name: c.name, createdAt: now, items: [] });
    }
    put(list, games);
  }
  return { ...s, bookmarksMigrated: true };
}
/** Every old bookmark is in what was stored: only then may the old key go. */
export function allMoved(playlists: unknown, legacy: unknown): boolean {
  const s = readPlaylists(playlists), have = new Set(s.lists.find((l) => l.id === BOOKMARKS_ID)?.items.map((i) => i.universeId));
  return !!s.bookmarksMigrated && readOld(legacy).games.every((g) => have.has(g.universeId));
}
