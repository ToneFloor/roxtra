// Playlists (key roxtra.playlists@<id>): shape, limits, every change, export and import. No DOM, no chrome.*.
import { isObj, num, posId, text, Unreadable } from "./clean";

export const PLAYLISTS_KEY = "roxtra.playlists";
export const MAX_LISTS = 50, MAX_ITEMS = 200, MAX_BOOKMARKS = 2000, MAX_NAME = 60, MAX_NOTE = 300;
/** The built-in list. Always first, not counted in MAX_LISTS, never renamed or deleted. */
export const BOOKMARKS_ID = "bookmarks", BOOKMARKS_NAME = "Bookmarks";

export type Item = { universeId: number; rootPlaceId: number; name: string; note: string; addedAt: number };
export type Playlist = { id: string; name: string; createdAt: number; items: Item[] };
/** `bookmarksMigrated` is saved together with the moved games, so the mark and the data can't disagree. */
export type PlaylistState = { version: 1; lists: Playlist[]; bookmarksMigrated?: true };
export type PlaylistOp =
  | { type: "create"; name: string; id?: string } | { type: "rename"; id: string; name: string } | { type: "delete"; id: string }
  | { type: "add"; id: string; item: { universeId: number; rootPlaceId: number; name?: string } }
  | { type: "remove"; id: string; universeId: number }
  | { type: "move"; id: string; universeId: number; to: number }
  | { type: "note"; id: string; universeId: number; note: string }
  | { type: "putBack"; id: string; item: Item; to: number } | { type: "putListBack"; list: Playlist; to: number };

export const roomIn = (id: string): number => id === BOOKMARKS_ID ? MAX_BOOKMARKS : MAX_ITEMS;
const own = (s: PlaylistState) => s.lists.filter((l) => l.id !== BOOKMARKS_ID).length;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const newId = (): string => "p" + crypto.randomUUID();
const byName = (s: PlaylistState, name: string) => s.lists.find((l) => same(l.name, name));

function readItem(v: unknown): Item | null {
  if (!isObj(v)) return null;
  const universeId = posId(v["universeId"]), rootPlaceId = posId(v["rootPlaceId"]);
  return universeId && rootPlaceId ? { universeId, rootPlaceId, name: text(v["name"], 120), note: text(v["note"], MAX_NOTE), addedAt: Math.max(0, num(v["addedAt"])) } : null;
}
/** Every usable list in `raw`. Broken entries go, a game counts once per list, a repeated list id gets a new one. Nothing is cut for being too long. */
export function readLists(raw: readonly unknown[]): Playlist[] {
  const out: Playlist[] = [], ids = new Set<string>();
  for (const l of raw) {
    const name = isObj(l) ? text(l["name"], MAX_NAME) : "";
    if (!isObj(l) || !name) continue;
    let id = text(l["id"], 80);
    if (!id || ids.has(id)) id = newId();
    ids.add(id);
    const items = new Map<number, Item>();
    for (const e of Array.isArray(l["items"]) ? l["items"] : []) { const it = readItem(e); if (it && !items.has(it.universeId)) items.set(it.universeId, it); }
    out.push({ id, name, createdAt: Math.max(0, num(l["createdAt"])), items: [...items.values()] });
  }
  return out;
}
/** Nothing stored is no lists. A value that is there but is no list throws: it is kept, never written over. */
export function readPlaylists(v: unknown): PlaylistState {
  if (v === undefined) return { version: 1, lists: [] };
  const raw = Array.isArray(v) ? v : isObj(v) && Array.isArray(v["lists"]) ? v["lists"] : null;
  if (!raw) throw new Unreadable("playlists");
  return { version: 1, lists: readLists(raw), ...(isObj(v) && v["bookmarksMigrated"] === true ? { bookmarksMigrated: true as const } : {}) };
}

/** Bookmarks present and first. A list the user called "Bookmarks" becomes it and keeps its games. Changes `s`. */
export function withBookmarks(s: PlaylistState, now = 0): PlaylistState {
  const at = s.lists.findIndex((l) => l.id === BOOKMARKS_ID), i = at >= 0 ? at : s.lists.findIndex((l) => same(l.name, BOOKMARKS_NAME));
  const [l] = i >= 0 ? s.lists.splice(i, 1) : [{ id: "", name: "", createdAt: now, items: [] }];
  s.lists.unshift({ ...l!, id: BOOKMARKS_ID, name: BOOKMARKS_NAME });
  return s;
}

/** A new state with one change. Throws with a sentence for the user when it can't be made; then nothing may be written. */
export function changePlaylists(stored: unknown, op: PlaylistOp, now = Date.now()): PlaylistState {
  const s = readPlaylists(stored);
  if ("id" in op && op.id === BOOKMARKS_ID) withBookmarks(s, now);
  const freeName = (raw: string, except?: Playlist): string => {
    const name = text(raw, MAX_NAME), taken = byName(s, name);
    if (!name) throw new Error("Give the playlist a name");
    if (taken && taken !== except) throw new Error("A playlist with that name exists");
    return name;
  };
  if (op.type === "create") {
    const name = freeName(op.name);
    if (own(s) >= MAX_LISTS) throw new Error(`At most ${MAX_LISTS} playlists. Delete one first.`);
    s.lists.push({ id: op.id && !s.lists.some((l) => l.id === op.id) ? op.id : newId(), name, createdAt: now, items: [] });
    return s;
  }
  if (op.type === "putListBack") {
    if (!s.lists.some((l) => l.id === op.list.id)) s.lists.splice(Math.max(0, op.to), 0, byName(s, op.list.name) ? { ...op.list, name: (op.list.name.slice(0, MAX_NAME - 6) + " (old)") } : op.list);
    return s;
  }
  const list = s.lists.find((l) => l.id === op.id);
  if (!list) throw new Error("That playlist no longer exists");
  const at = "universeId" in op ? list.items.findIndex((i) => i.universeId === op.universeId) : -1;
  switch (op.type) {
    case "rename":
      if (list.id === BOOKMARKS_ID) throw new Error("The Bookmarks playlist cannot be renamed");
      list.name = freeName(op.name, list);
      return s;
    case "delete":
      if (list.id === BOOKMARKS_ID) throw new Error("The Bookmarks playlist cannot be deleted");
      s.lists.splice(s.lists.indexOf(list), 1);
      return s;
    case "add": {
      const item = readItem({ ...op.item, addedAt: now });
      if (!item) throw new Error("That is not an experience");
      if (list.items.some((i) => i.universeId === item.universeId)) return s;
      if (list.items.length >= roomIn(list.id)) throw new Error(`“${list.name}” is full (at most ${roomIn(list.id).toLocaleString("en-US")} experiences per playlist).`);
      list.items.push(item);
      return s;
    }
    case "putBack":
      if (!list.items.some((i) => i.universeId === op.item.universeId)) list.items.splice(Math.max(0, op.to), 0, op.item);
      return s;
    case "remove": if (at >= 0) list.items.splice(at, 1); return s;
    case "move": {
      if (at < 0) throw new Error("Not in this playlist");
      const [it] = list.items.splice(at, 1);
      list.items.splice(Math.max(0, Math.floor(num(op.to))), 0, it!);
      return s;
    }
    case "note":
      if (at < 0) throw new Error("Not in this playlist");
      list.items[at]!.note = text(op.note, MAX_NOTE);
      return s;
    default: throw new Error("Unknown change");
  }
}

// ── export and import ──
export const FILE_NAME = "roxtra-playlists.json";
/** Our own largest export, every note full, is about 8 MB. */
export const MAX_FILE = 10_000_000;
export const exportPlaylists = (s: PlaylistState, now = Date.now()): string =>
  JSON.stringify({ app: "roxtra", kind: "playlists", version: 1, exportedAt: new Date(now).toISOString(), lists: s.lists }, null, 2);

/** The lists in an exported file. Slow for a big file: run it off the page (worker.ts). */
export function readFile(json: string): Playlist[] {
  if (json.length > MAX_FILE) throw new Error("That file is too big (at most 10 MB)");
  let v: unknown;
  try { v = JSON.parse(json); } catch { throw new Error("That is not a JSON file"); }
  const lists = readLists(Array.isArray(v) ? v : isObj(v) && Array.isArray(v["lists"]) ? v["lists"] : []);
  if (!lists.length) throw new Error("No playlists found in that file");
  return lists;
}

export type ImportPlan = { state: PlaylistState; addedLists: number; addedItems: number; /** What there is no room for. Tell the user before saving. */ left: { lists: string[]; games: { list: string; count: number }[] } };
/** Merge `incoming`: into the list with the same id or name, else as a new list. A game already there stays as it is, with its note. */
export function planImport(stored: unknown, incoming: readonly Playlist[]): ImportPlan {
  const state = readPlaylists(stored), left: ImportPlan["left"] = { lists: [], games: [] };
  let addedLists = 0, addedItems = 0;
  for (const inc of incoming) {
    let to = state.lists.find((l) => l.id === inc.id) ?? byName(state, inc.name);
    if (!to) {
      if (inc.id !== BOOKMARKS_ID && own(state) >= MAX_LISTS) { left.lists.push(inc.name); continue; }
      state.lists.push(to = { ...inc, items: [] });
      addedLists++;
    }
    const have = new Set(to.items.map((i) => i.universeId)), fresh = inc.items.filter((i) => !have.has(i.universeId));
    const fits = fresh.slice(0, Math.max(0, roomIn(to.id) - to.items.length));
    to.items.push(...fits);
    addedItems += fits.length;
    if (fits.length < fresh.length) left.games.push({ list: to.name, count: fresh.length - fits.length });
  }
  return { state, addedLists, addedItems, left };
}
/** "3 playlists (A, B, C) and 50 experiences for “Big” don't fit." Empty when everything does. */
export function leftOut({ lists, games }: ImportPlan["left"]): string {
  const n = lists.length, parts = [
    ...(n ? [`${n} playlist${n === 1 ? "" : "s"} (${lists.slice(0, 5).join(", ")}${n > 5 ? ` and ${n - 5} more` : ""})`] : []),
    ...games.map((g) => `${g.count} experience${g.count === 1 ? "" : "s"} for “${g.list}”`)];
  return parts.length ? `${parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts.at(-1) : parts[0]} won't fit.` : "";
}
