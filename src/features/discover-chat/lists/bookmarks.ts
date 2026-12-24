// The old Bookmark button's games (until 0.8.0) move once into the playlists. The old copy is deleted afterwards: nothing may be lost here.
import { isObj, num, posId, text, Unreadable } from "./clean";
import { BOOKMARKS_ID, MAX_NAME, readPlaylists, withBookmarks, type Item, type Playlist, type PlaylistState } from "./playlists";

export const BOOKMARKS_KEY = "roxtra.gameBookmarks";

type Old = { item: Item; categories: unknown[] };
/** The old games, oldest first, and the categories by id. One damaged entry is skipped; a damaged whole throws. */
function readOld(v: unknown): { games: Old[]; names: Map<unknown, string> } {
  if (!isObj(v) || (v["bookmarks"] !== undefined && !isObj(v["bookmarks"]))) throw new Unreadable("bookmarks");
  const games = Object.values(v["bookmarks"] ?? {}).flatMap((b): Old[] => {
    const universeId = isObj(b) && posId(b["universeId"]), rootPlaceId = isObj(b) && posId(b["rootPlaceId"]);
    return isObj(b) && universeId && rootPlaceId ? [{ item: { universeId, rootPlaceId, name: text(b["name"], 120), note: "", addedAt: Math.max(0, num(posId(b["addedAt"]) ?? b["addedAt"])) /* digits as text are a date too */ }, categories: Array.isArray(b["categoryIds"]) ? b["categoryIds"] : [] }] : [];
  }).sort((a, b) => a.item.addedAt - b.item.addedAt || a.item.universeId - b.item.universeId);
  const names = new Map<unknown, string>();
  for (const c of Array.isArray(v["categories"]) ? v["categories"] : []) {
    const name = isObj(c) ? text(c["name"], MAX_NAME) : "";
    if (isObj(c) && name && c["id"] && typeof c["id"] === "string" && c["id"] !== "uncategorized") names.set(c["id"], name);
  }
  return { games, names };
}

/** What to store as playlists; null: nothing to move. No limit applies, they only stop new additions. */
export function mergeBookmarks(playlists: unknown, legacy: unknown, now = Date.now()): PlaylistState | null {
  if (legacy === undefined) return null;
  const s = readPlaylists(playlists);
  if (s.bookmarksMigrated) return null;
  const { games, names } = readOld(legacy);
  withBookmarks(s, now);
  const lists = new Map(s.lists.map((l) => [l, new Set(l.items.map((i) => i.universeId))]));
  const add = (l: Playlist, item: Item) => {
    const has = lists.get(l)!;
    if (!has.has(item.universeId)) { has.add(item.universeId); l.items.push({ ...item }); }
  };
  const named = (name: string): Playlist => {
    let l = s.lists.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!l) { l = { id: "p" + crypto.randomUUID(), name, createdAt: now, items: [] }; s.lists.push(l); lists.set(l, new Set()); }
    return l;
  };
  for (const { item } of games) add(s.lists[0]!, item);
  for (const [id, name] of names) for (const { item, categories } of games) if (categories.includes(id)) add(named(name), item); // new lists in the order the categories were saved
  return { ...s, bookmarksMigrated: true };
}

/** Asked about what was read back. Only a yes lets the old key go. */
export function allMoved(playlists: unknown, legacy: unknown): boolean {
  try {
    const s = readPlaylists(playlists), there = new Set(s.lists.find((l) => l.id === BOOKMARKS_ID)?.items.map((i) => i.universeId));
    return s.bookmarksMigrated === true && readOld(legacy).games.every((g) => there.has(g.item.universeId));
  } catch { return false; } // unreadable: keep the old copy
}
