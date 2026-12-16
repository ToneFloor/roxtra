// Adapted from RoValra (GPL-3.0) content/features/games/about/events.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Pure logic for the discovery tools (src/content/discover.ts, src/shared/discoverUi.ts).
// No DOM, no network, no chrome.*: unit tested in test/unit/discover.test.mjs.
// Parts: card parsing + like ratio, chart card sort/filter,
// local playlists (with JSON import/export), the local "hide" list, virtual events + the .ics builder, event reminders.
// Roblox shapes were checked live (logged out) on 2026-12-15: games.roblox.com/v1/games/votes and apis.roblox.com/virtual-events/v1/universes/{id}/virtual-events.
import { BOOKMARKS_KEY, DEFAULT_CATEGORY_ID, normalizeBookmarks, positiveId } from "./gameextras";

export { BOOKMARKS_KEY, positiveId };
export const HIDDEN_KEY = "roxtra.hiddenGames";
export const PLAYLISTS_KEY = "roxtra.playlists";
/** Event reminders: written here by the event panel, read by whatever raises the notification. Shape: ReminderState. */
export const REMINDERS_KEY = "roxtra.eventReminders";

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

// ── Counts and ratings ───────────────────────────────────────────────────────
/** "79.7K" / "1.2M" / "950" -> number. null when it is not a count. */
export function parseCount(text: string | null | undefined): number | null {
  const m = /^\s*([\d][\d.,]*)\s*([KMB])?\+?\s*$/i.exec(text ?? "");
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const mult = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] ?? "").toUpperCase() as "K" | "M" | "B"] ?? 1;
  return Math.round(n * mult);
}

/** Like ratio as Roblox shows it: the share of up votes, rounded DOWN (checked on 100 live cards: floor matched 100, round 55). null without votes. */
export function likePercent(up: number, down: number): number | null {
  const u = Math.max(0, num(up)), d = Math.max(0, num(down));
  return u + d > 0 ? Math.floor((u * 100) / (u + d)) : null;
}
/** One-decimal ratio for tooltips, e.g. "89.4%". Never rounds up to 100.0 unless every vote is an up vote. */
export function likeExact(up: number, down: number): string | null {
  const u = Math.max(0, num(up)), d = Math.max(0, num(down));
  if (u + d <= 0) return null;
  return (Math.floor((u * 1000) / (u + d)) / 10).toFixed(1) + "%";
}

/** universeId from a chart card link (`id` attribute, else the `universeId=` query value). */
export function universeIdFromCard(id: string | null | undefined, href: string | null | undefined): number | null {
  const direct = positiveId(id);
  if (direct) return direct;
  const m = /[?&]universeId=(\d+)/.exec(href ?? "");
  return positiveId(m?.[1]);
}
/** universeId and placeId of a chart card link. Logged-in (SDUI) cards carry both in the query string (`...?placeId=1&universeId=2`); the path `/games/<placeId>/` is the fallback for placeId. */
export function idsFromHref(href: string | null | undefined): { universeId: number | null; placeId: number | null } {
  let u: URL | null = null;
  try { u = new URL(href ?? "", "https://www.roblox.com"); } catch { /* not a URL */ }
  return {
    universeId: positiveId(u?.searchParams.get("universeId")),
    placeId: positiveId(u?.searchParams.get("placeId")) ?? positiveId(/\/games\/(\d+)/.exec(u?.pathname ?? "")?.[1]),
  };
}
/** "93%" -> 93; anything else -> null. */
export const parsePercent = (t: string | null | undefined): number | null => { const m = /^\s*(\d{1,3})\s*%/.exec(t ?? ""); return m ? Math.min(100, Number(m[1])) : null; };
export const placeIdFromHref = (href: string | null | undefined): number | null => positiveId(/\/games\/(\d+)/.exec(href ?? "")?.[1]);

// ── Chart cards: client-side sort and filter ─────────────────────────────────
export type CardRow = { key: number; name: string; players: number | null; ratio: number | null; index: number };
export type CardSort = "default" | "players" | "rating" | "name";
export const CARD_SORTS: { value: CardSort; label: string }[] = [
  { value: "default", label: "Roblox order" }, { value: "players", label: "Players" }, { value: "rating", label: "Rating" }, { value: "name", label: "Name" },
];

/**
 * Display order for one list of cards. Returns the keys in order. Stable; rows without the sorted value always go last
 * (whichever direction), "default" restores the original index order. Never mutates.
 */
export function orderCards(rows: CardRow[], sort: CardSort, dir: "asc" | "desc"): number[] {
  const m = dir === "asc" ? 1 : -1;
  const out = [...rows];
  const byIndex = (a: CardRow, b: CardRow) => a.index - b.index;
  if (sort === "default") out.sort(byIndex);
  else if (sort === "name") out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) * m || byIndex(a, b));
  else {
    const v = (r: CardRow) => (sort === "players" ? r.players : r.ratio);
    out.sort((a, b) => {
      const x = v(a), y = v(b);
      if (x == null && y == null) return byIndex(a, b);
      if (x == null) return 1;
      if (y == null) return -1;
      return (x - y) * m || byIndex(a, b);
    });
  }
  return out.map((r) => r.key);
}

export type CardFilter = { q: string; minPlayers: number; minRating: number };
export const emptyCardFilter = (): CardFilter => ({ q: "", minPlayers: 0, minRating: 0 });
export const isCardFiltering = (f: CardFilter) => !!f.q.trim() || f.minPlayers > 0 || f.minRating > 0;
/** Rows with an unknown value are KEPT by a numeric filter (not enough data to say no) except when the filter needs that value and it is missing and > 0 is asked: then dropped. */
export function cardMatches(r: CardRow, f: CardFilter): boolean {
  const q = f.q.trim().toLowerCase();
  if (q && !r.name.toLowerCase().includes(q)) return false;
  if (f.minPlayers > 0 && (r.players == null || r.players < f.minPlayers)) return false;
  if (f.minRating > 0 && (r.ratio == null || r.ratio < f.minRating)) return false;
  return true;
}

// ── Hidden experiences (local "hide from recommendations") ───────────────────
// ── Hide list + block rules (one store, key roxtra.hiddenGames) ───────────────
/** A creator to block. `id`/`type` are known when the rule came from a profile or community link; a typed name matches by exact name (any case). */
export type BlockCreator = { id: number | null; type: "User" | "Group" | null; name: string };
export type HiddenState = {
  version: 1; items: Record<string, { universeId: number; name: string; at: number }>;
  /** Lower-case words: an experience or item whose name contains one is hidden. */
  keywords: string[]; creators: BlockCreator[];
};
export type BlockRules = Pick<HiddenState, "keywords" | "creators">;
export type HiddenOp =
  | { type: "hide"; universeId: number; name?: string } | { type: "unhide"; universeId: number } | { type: "clear" }
  | { type: "blockKeyword"; keyword: string } | { type: "unblockKeyword"; keyword: string }
  | { type: "blockCreator"; text: string } | { type: "unblockCreator"; key: string };
export const MAX_HIDDEN = 2000, MAX_KEYWORDS = 100, MAX_CREATORS = 100, MAX_KEYWORD = 40;

export const cleanKeyword = (v: unknown): string => str(v, MAX_KEYWORD).toLowerCase().replace(/\s+/g, " ");
export const creatorKey = (c: BlockCreator): string => (c.id ? `${c.type ?? "User"}:${c.id}` : `n:${c.name.toLowerCase()}`);
/** A profile / community link (/users/123/profile, /communities/123/..., /groups/123/...) gives an id; anything else is taken as an exact name. */
export function parseCreatorInput(text: string): BlockCreator | null {
  const t = String(text ?? "").trim();
  if (!t) return null;
  const link = /^https?:\/\/(?:www\.)?roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(users|communities|groups)\/(\d{1,15})(?:[/?#]|$)/i.exec(t);
  if (link) return { id: Number(link[2]), type: link[1].toLowerCase() === "users" ? "User" : "Group", name: "" };
  if (/^https?:\/\//i.test(t) || t.length > 60) return null;
  const name = t.replace(/^@/, "").trim();
  return name.length >= 3 ? { id: null, type: null, name } : null;
}
function cleanCreator(c: unknown): BlockCreator | null {
  if (!isObj(c)) return null;
  const id = positiveId(c.id), name = str(c.name, 60);
  const type = c.type === "Group" ? "Group" : c.type === "User" ? "User" : null;
  if (id) return { id, type: type ?? "User", name };
  return name.length >= 3 ? { id: null, type: null, name } : null;
}

export function normalizeHidden(v?: unknown): HiddenState {
  const out: HiddenState = { version: 1, items: {}, keywords: [], creators: [] };
  const items = isObj(v) && isObj(v.items) ? Object.values(v.items) : [];
  for (const e of items) {
    if (!isObj(e)) continue;
    const universeId = positiveId(e.universeId);
    if (!universeId || Object.keys(out.items).length >= MAX_HIDDEN) continue;
    out.items[universeId] = { universeId, name: str(e.name, 120), at: num(e.at) };
  }
  for (const k of isObj(v) && Array.isArray(v.keywords) ? v.keywords : []) {
    const w = cleanKeyword(k);
    if (w.length >= 2 && !out.keywords.includes(w) && out.keywords.length < MAX_KEYWORDS) out.keywords.push(w);
  }
  const seen = new Set<string>();
  for (const c of isObj(v) && Array.isArray(v.creators) ? v.creators : []) {
    const cc = cleanCreator(c);
    if (cc && !seen.has(creatorKey(cc)) && out.creators.length < MAX_CREATORS) { seen.add(creatorKey(cc)); out.creators.push(cc); }
  }
  return out;
}
export function applyHiddenOp(value: unknown, op: HiddenOp, now = Date.now()): HiddenState {
  const s = normalizeHidden(value);
  switch (op?.type) {
    case "clear": s.items = {}; return s; // "Unhide all" never touches the block rules
    case "blockKeyword": {
      const w = cleanKeyword(op.keyword);
      if (w.length < 2) throw new Error("A keyword needs at least 2 characters");
      if (!s.keywords.includes(w)) { if (s.keywords.length >= MAX_KEYWORDS) throw new Error(`At most ${MAX_KEYWORDS} keywords`); s.keywords.push(w); }
      return s;
    }
    case "unblockKeyword": s.keywords = s.keywords.filter((k) => k !== cleanKeyword(op.keyword)); return s;
    case "blockCreator": {
      const c = parseCreatorInput(op.text);
      if (!c) throw new Error("Paste a profile or community link, or type the exact name (3 letters or more)");
      if (!s.creators.some((x) => creatorKey(x) === creatorKey(c))) { if (s.creators.length >= MAX_CREATORS) throw new Error(`At most ${MAX_CREATORS} creators`); s.creators.push(c); }
      return s;
    }
    case "unblockCreator": s.creators = s.creators.filter((c) => creatorKey(c) !== op.key); return s;
    case "hide": case "unhide": break;
    default: throw new Error("Invalid hide operation");
  }
  const universeId = positiveId(op.universeId);
  if (!universeId) throw new Error("Invalid universe");
  if (op.type === "unhide") { delete s.items[universeId]; return s; }
  if (!s.items[universeId] && Object.keys(s.items).length >= MAX_HIDDEN) throw new Error("Hidden list is full");
  s.items[universeId] = { universeId, name: str(op.name, 120), at: s.items[universeId]?.at ?? now };
  return s;
}
export const hasRules = (r: Partial<BlockRules> | null | undefined): boolean => !!r && ((r.keywords?.length ?? 0) > 0 || (r.creators?.length ?? 0) > 0);
export const keywordBlocked = (r: Pick<BlockRules, "keywords">, name: string): string | null => {
  const t = String(name ?? "").toLowerCase();
  return r.keywords.find((k) => t.includes(k)) ?? null;
};
/** `by` = who made it, as far as the page or API says: an id (with type) and/or a name. A rule with an id needs the id (and type, when both are known) to match; a name rule matches the exact name in any case. */
export function creatorBlocked(r: Pick<BlockRules, "creators">, by: { id?: number | null; type?: string | null; name?: string | null }): BlockCreator | null {
  const name = (by.name ?? "").trim().toLowerCase();
  for (const c of r.creators) {
    if (c.id) { if (by.id === c.id && (!by.type || !c.type || by.type === c.type)) return c; continue; }
    if (name && name === c.name.toLowerCase()) return c;
  }
  return null;
}
export type Maker = { id: number; type: string; name: string };
/** `games/v1/games?universeIds=` -> universe id -> creator {id, type: "User"|"Group", name}. Rows without a creator id are left out. */
export function gameMakers(resp: unknown): Map<number, Maker> {
  const out = new Map<number, Maker>();
  for (const d of isObj(resp) && Array.isArray(resp.data) ? resp.data : []) {
    const c = isObj(d) && isObj(d.creator) ? d.creator : null, u = isObj(d) ? positiveId(d.id) : null, id = c ? positiveId(c.id) : null;
    if (u && c && id) out.set(u, { id, type: c.type === "Group" ? "Group" : "User", name: str(c.name, 80) });
  }
  return out;
}
/** `catalog/v1/catalog/items/details` -> "Asset:123" / "Bundle:45" -> creator. `creatorType` is "User" / "Group" (or 1 / 2 in some answers). */
export function catalogMakers(resp: unknown): Map<string, Maker> {
  const out = new Map<string, Maker>();
  for (const d of isObj(resp) && Array.isArray(resp.data) ? resp.data : []) {
    if (!isObj(d)) continue;
    const id = positiveId(d.id), who = positiveId(d.creatorTargetId);
    if (!id || !who) continue;
    const t = d.creatorType;
    out.set(`${d.itemType === "Bundle" ? "Bundle" : "Asset"}:${id}`, { id: who, type: t === "Group" || t === 2 ? "Group" : "User", name: str(d.creatorName, 80) });
  }
  return out;
}
/** Why a card is blocked ("keyword: x" / "creator: y"), or null. Pure: the caller supplies the creator when it knows it. */
export function blockReason(r: BlockRules, card: { name: string; creator?: { id?: number | null; type?: string | null; name?: string | null } | null }): string | null {
  const k = keywordBlocked(r, card.name);
  if (k) return `keyword: ${k}`;
  const c = card.creator ? creatorBlocked(r, card.creator) : null;
  return c ? `creator: ${c.name || c.id}` : null;
}
export const hiddenIds = (v: unknown): Set<number> => new Set(Object.keys(normalizeHidden(v).items).map(Number));

// ── Playlists (local) ────────────────────────────────────────────────────────
export type PlaylistItem = { universeId: number; rootPlaceId: number; name: string; note: string; addedAt: number };
export type Playlist = { id: string; name: string; createdAt: number; items: PlaylistItem[] };
/** `bookmarksMigrated` is written in the same save as the migrated lists (see migrateBookmarks): the marker and the data can never disagree. */
export type PlaylistState = { version: 1; lists: Playlist[]; bookmarksMigrated?: true };
export const MAX_LISTS = 50, MAX_ITEMS = 200, MAX_NAME = 60, MAX_NOTE = 300;
/** The built-in "Bookmarks" playlist (the old Bookmark button, merged in). It cannot be renamed or deleted, is not counted in MAX_LISTS,
 *  and holds up to MAX_BOOKMARKS games because the old bookmark list had no cap and nothing may be dropped by the move. */
export const BOOKMARKS_LIST_ID = "bookmarks";
export const BOOKMARKS_LIST_NAME = "Bookmarks";
export const MAX_BOOKMARKS = 2000;
const itemCap = (id: string) => (id === BOOKMARKS_LIST_ID ? MAX_BOOKMARKS : MAX_ITEMS);
export type PlaylistOp =
  | { type: "create"; name: string; id?: string }
  | { type: "rename"; id: string; name: string }
  | { type: "delete"; id: string }
  | { type: "add"; id: string; item: { universeId: number; rootPlaceId: number; name?: string } }
  | { type: "remove"; id: string; universeId: number }
  | { type: "move"; id: string; universeId: number; to: number }
  | { type: "note"; id: string; universeId: number; note: string };

let idCounter = 0;
const newId = () => `p${Date.now().toString(36)}${(idCounter++).toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

function normalizeItem(e: unknown): PlaylistItem | null {
  if (!isObj(e)) return null;
  const universeId = positiveId(e.universeId), rootPlaceId = positiveId(e.rootPlaceId);
  if (!universeId || !rootPlaceId) return null;
  return { universeId, rootPlaceId, name: str(e.name, 120), note: str(e.note, MAX_NOTE), addedAt: Math.max(0, num(e.addedAt)) };
}
/** Anything stored (or nothing) -> valid state: bad items dropped, duplicate item ids and list ids collapsed, caps enforced. */
export function normalizePlaylists(v?: unknown): PlaylistState {
  const out: PlaylistState = { version: 1, lists: [] };
  if (isObj(v) && v.bookmarksMigrated === true) out.bookmarksMigrated = true;
  const raw = isObj(v) && Array.isArray(v.lists) ? v.lists : Array.isArray(v) ? v : [];
  const ids = new Set<string>();
  let counted = 0; // lists other than the built-in one
  for (const l of raw) {
    if (!isObj(l)) continue;
    const name = str(l.name, MAX_NAME);
    if (!name) continue;
    let id = str(l.id, 80);
    if (!id || ids.has(id)) id = newId();
    if (id !== BOOKMARKS_LIST_ID && counted >= MAX_LISTS) continue;
    if (id !== BOOKMARKS_LIST_ID) counted++;
    ids.add(id);
    const seen = new Set<number>();
    const items: PlaylistItem[] = [];
    for (const e of Array.isArray(l.items) ? l.items : []) {
      const it = normalizeItem(e);
      if (!it || seen.has(it.universeId) || items.length >= itemCap(id)) continue;
      seen.add(it.universeId);
      items.push(it);
    }
    out.lists.push({ id, name, createdAt: Math.max(0, num(l.createdAt)), items });
  }
  return out;
}

/** Returns a NEW normalised state; throws on invalid input so a bad call never corrupts storage. Adding an item already in the list changes nothing. */
export function applyPlaylistOp(value: unknown, op: PlaylistOp, now = Date.now()): PlaylistState {
  const s = normalizePlaylists(value);
  if (!op || typeof op !== "object") throw new Error("Invalid playlist operation");
  if ((op as { id?: unknown }).id === BOOKMARKS_LIST_ID) withBookmarksList(s, now); // the built-in list exists from the first time it is used
  if (op.type === "create") {
    const name = str(op.name, MAX_NAME);
    if (!name) throw new Error("Give the playlist a name");
    if (s.lists.filter((l) => l.id !== BOOKMARKS_LIST_ID).length >= MAX_LISTS) throw new Error(`At most ${MAX_LISTS} playlists`);
    if (s.lists.some((l) => l.name.toLowerCase() === name.toLowerCase())) throw new Error("A playlist with that name exists");
    const id = op.id && !s.lists.some((l) => l.id === op.id) ? op.id : newId();
    s.lists.push({ id, name, createdAt: now, items: [] });
    return s;
  }
  const list = s.lists.find((l) => l.id === (op as { id: string }).id);
  if (!list) throw new Error("That playlist no longer exists");
  switch (op.type) {
    case "rename": {
      if (list.id === BOOKMARKS_LIST_ID) throw new Error("The Bookmarks playlist cannot be renamed");
      const name = str(op.name, MAX_NAME);
      if (!name) throw new Error("Give the playlist a name");
      if (s.lists.some((l) => l !== list && l.name.toLowerCase() === name.toLowerCase())) throw new Error("A playlist with that name exists");
      list.name = name;
      return s;
    }
    case "delete":
      if (list.id === BOOKMARKS_LIST_ID) throw new Error("The Bookmarks playlist cannot be deleted");
      s.lists = s.lists.filter((l) => l !== list); return s;
    case "add": {
      const universeId = positiveId(op.item?.universeId), rootPlaceId = positiveId(op.item?.rootPlaceId);
      if (!universeId || !rootPlaceId) throw new Error("Invalid experience");
      if (list.items.some((i) => i.universeId === universeId)) return s;
      if (list.items.length >= itemCap(list.id)) throw new Error(`At most ${itemCap(list.id)} experiences per playlist`);
      list.items.push({ universeId, rootPlaceId, name: str(op.item.name, 120), note: "", addedAt: now });
      return s;
    }
    case "remove": list.items = list.items.filter((i) => i.universeId !== op.universeId); return s;
    case "move": {
      const from = list.items.findIndex((i) => i.universeId === op.universeId);
      if (from < 0) throw new Error("Not in this playlist");
      const to = Math.min(list.items.length - 1, Math.max(0, Math.floor(num(op.to))));
      const [it] = list.items.splice(from, 1);
      list.items.splice(to, 0, it);
      return s;
    }
    case "note": {
      const it = list.items.find((i) => i.universeId === op.universeId);
      if (!it) throw new Error("Not in this playlist");
      it.note = str(op.note, MAX_NOTE);
      return s;
    }
    default: throw new Error("Invalid playlist operation");
  }
}

/** The state with the built-in Bookmarks list present and first. A user list already called "Bookmarks" becomes the built-in one (its items stay). Mutates and returns `s`. */
export function withBookmarksList(s: PlaylistState, now = 0): PlaylistState {
  let i = s.lists.findIndex((l) => l.id === BOOKMARKS_LIST_ID);
  if (i < 0) i = s.lists.findIndex((l) => l.name.toLowerCase() === BOOKMARKS_LIST_NAME.toLowerCase());
  if (i < 0) { s.lists.unshift({ id: BOOKMARKS_LIST_ID, name: BOOKMARKS_LIST_NAME, createdAt: now, items: [] }); return s; }
  const [l] = s.lists.splice(i, 1);
  l.id = BOOKMARKS_LIST_ID; l.name = BOOKMARKS_LIST_NAME;
  s.lists.unshift(l);
  return s;
}

/**
 * The one-time move of the old Bookmark button's data (key roxtra.gameBookmarks, `legacy`) into the playlists (`playlists`).
 * Every bookmarked game goes into the built-in "Bookmarks" list, oldest first so the order is kept. A game already in the list
 * stays once (its note wins). Each old category that holds games becomes a playlist of the same name, so nothing the old
 * categories said is lost. `changed` is true when the result must be written; the marker `bookmarksMigrated` is part of that
 * same write, so a second run is a no-op and a game removed from Bookmarks later never comes back from the old key.
 * Pure. Readers that must not write (Power Search, Surprise me) use bookmarkItems(), which runs this in memory.
 */
export function migrateBookmarks(playlists: unknown, legacy: unknown, now = Date.now()): { state: PlaylistState; changed: boolean } {
  const s = normalizePlaylists(playlists);
  const done = s.bookmarksMigrated === true;
  withBookmarksList(s, now);
  if (done) return { state: s, changed: false };
  const old = normalizeBookmarks(legacy);
  const entries = Object.values(old.bookmarks).sort((a, b) => a.addedAt - b.addedAt || a.universeId - b.universeId);
  const put = (list: Playlist, b: { universeId: number; rootPlaceId: number; name: string; addedAt: number }) => {
    if (list.items.some((i) => i.universeId === b.universeId) || list.items.length >= itemCap(list.id)) return;
    list.items.push({ universeId: b.universeId, rootPlaceId: b.rootPlaceId, name: b.name, note: "", addedAt: b.addedAt });
  };
  const main = s.lists[0];
  for (const b of entries) put(main, b);
  for (const c of old.categories) {
    if (c.id === DEFAULT_CATEGORY_ID) continue;
    const name = str(c.name, MAX_NAME);
    const members = entries.filter((b) => b.categoryIds.includes(c.id));
    if (!name || !members.length) continue;
    let list = s.lists.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (!list) {
      if (s.lists.filter((l) => l.id !== BOOKMARKS_LIST_ID).length >= MAX_LISTS) continue;
      list = { id: newId(), name, createdAt: now, items: [] };
      s.lists.push(list);
    }
    for (const b of members) put(list, b);
  }
  s.bookmarksMigrated = true;
  return { state: s, changed: true };
}

/** The games in the built-in Bookmarks list, newest first, for readers that only look (Power Search, Surprise me). Includes the old key's games until the move has been written. */
export function bookmarkItems(playlists: unknown, legacy: unknown): PlaylistItem[] {
  const main = migrateBookmarks(playlists, legacy).state.lists[0];
  return [...main.items].sort((a, b) => b.addedAt - a.addedAt || a.universeId - b.universeId);
}

export const playlistsWith = (state: PlaylistState, universeId: number): Playlist[] => state.lists.filter((l) => l.items.some((i) => i.universeId === universeId));

export function exportPlaylists(state: PlaylistState, now = Date.now()): string {
  return JSON.stringify({ app: "roxtra", kind: "playlists", version: 1, exportedAt: new Date(now).toISOString(), lists: normalizePlaylists(state).lists }, null, 2);
}
/**
 * Merge an exported file into the current state. A list with the same id or the same name (any case) gets the new items appended
 * (existing items and their notes win); other lists are added with a fresh id when theirs is taken. Throws on text that is not JSON or holds no playlist.
 */
export function importPlaylists(current: unknown, text: string): { state: PlaylistState; addedLists: number; addedItems: number } {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error("That is not a JSON file"); }
  const incoming = normalizePlaylists(parsed);
  if (!incoming.lists.length) throw new Error("No playlists found in that file");
  const state = normalizePlaylists(current);
  let addedLists = 0, addedItems = 0;
  for (const inc of incoming.lists) {
    let target = state.lists.find((l) => l.id === inc.id) ?? state.lists.find((l) => l.name.toLowerCase() === inc.name.toLowerCase());
    if (!target) {
      if (state.lists.filter((l) => l.id !== BOOKMARKS_LIST_ID).length >= MAX_LISTS) continue;
      target = { id: state.lists.some((l) => l.id === inc.id) ? newId() : inc.id, name: inc.name, createdAt: inc.createdAt, items: [] };
      state.lists.push(target);
      addedLists++;
    }
    for (const it of inc.items) {
      if (target.items.length >= itemCap(target.id)) break;
      if (target.items.some((i) => i.universeId === it.universeId)) continue;
      target.items.push(it);
      addedItems++;
    }
  }
  return { state, addedLists, addedItems };
}

// ── Virtual events ───────────────────────────────────────────────────────────
export type GameEvent = {
  id: string; title: string; subtitle: string; description: string; startMs: number; endMs: number | null;
  universeId: number; placeId: number; host: string; category: string; thumbnailId: number | null;
};
export type EventPhase = "live" | "upcoming" | "past";

const ms = (v: unknown): number | null => {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
};

/** Rows of `virtual-events/v1/universes/{id}/virtual-events` -> clean list. Rows without an id or start time, cancelled ones and duplicate ids are dropped. */
export function normalizeEvents(json: unknown): GameEvent[] {
  const rows = isObj(json) && Array.isArray(json.data) ? json.data : [];
  const seen = new Set<string>();
  const out: GameEvent[] = [];
  for (const r of rows) {
    if (!isObj(r)) continue;
    const id = typeof r.id === "string" || typeof r.id === "number" ? String(r.id).trim() : "";
    const time = isObj(r.eventTime) ? r.eventTime : {};
    const startMs = ms(time.startUtc);
    if (!/^\d+$/.test(id) || startMs == null || seen.has(id)) continue;
    if (/^(cancel+ed|deleted)$/i.test(String(r.eventStatus ?? ""))) continue;
    seen.add(id);
    const endMs = ms(time.endUtc);
    const cat = Array.isArray(r.eventCategories) && isObj(r.eventCategories[0]) ? str(r.eventCategories[0].category, 40) : "";
    const thumb = Array.isArray(r.thumbnails) && isObj(r.thumbnails[0]) ? positiveId(r.thumbnails[0].mediaId) : null;
    out.push({
      id, title: str(r.displayTitle, 200) || str(r.title, 200) || "Event", subtitle: str(r.displaySubtitle, 200) || str(r.subtitle, 200),
      description: str(r.displayDescription, 2000) || str(r.description, 2000), startMs, endMs: endMs != null && endMs > startMs ? endMs : null,
      universeId: positiveId(r.universeId) ?? 0, placeId: positiveId(r.placeId) ?? 0,
      host: isObj(r.host) ? str(r.host.hostName, 80) : "", category: cat, thumbnailId: thumb,
    });
  }
  return out;
}
/** "live": started and not ended (no end time counts as live, like RoValra); "past": ended; else "upcoming". */
export function eventPhase(e: Pick<GameEvent, "startMs" | "endMs">, now: number): EventPhase {
  if (e.startMs > now) return "upcoming";
  return e.endMs == null || e.endMs > now ? "live" : "past";
}
/** Live events first (latest start first), then upcoming by start time. Past events are dropped. */
export function sortEvents(list: GameEvent[], now: number): GameEvent[] {
  const live = list.filter((e) => eventPhase(e, now) === "live").sort((a, b) => b.startMs - a.startMs);
  const up = list.filter((e) => eventPhase(e, now) === "upcoming").sort((a, b) => a.startMs - b.startMs);
  return [...live, ...up];
}
/** Counter response of `virtual-events/v1/virtual-events/{id}/rsvps/counters`. null when the shape is wrong (so no fake 0). */
export function goingCount(json: unknown): number | null {
  const c = isObj(json) && isObj(json.counters) ? json.counters.going : undefined;
  return typeof c === "number" && Number.isFinite(c) && c >= 0 ? Math.floor(c) : null;
}
/** Local, readable time ("Fri, Dec 18, 12:00 PM"). `timeZone` is for tests; the browser's zone is the default. */
export function formatEventTime(t: number, opts: { locale?: string; timeZone?: string; zone?: boolean } = {}): string {
  return new Intl.DateTimeFormat(opts.locale, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: opts.timeZone, timeZoneName: opts.zone ? "short" : undefined }).format(new Date(t));
}
/** "in 3d 4h" / "in 25 min" / "starting now". Future only; the live state is shown by the phase chip. */
export function untilText(t: number, now: number): string {
  const d = t - now;
  if (d <= 60_000) return "starting now";
  const min = Math.round(d / 60_000);
  if (min < 60) return `in ${min} min`;
  const hr = Math.floor(min / 60);
  if (hr < 48) return `in ${hr}h${min % 60 ? ` ${min % 60}m` : ""}`;
  return `in ${Math.floor(hr / 24)}d ${hr % 24}h`;
}

// ── .ics (RFC 5545) ──────────────────────────────────────────────────────────
/** UTC timestamp `YYYYMMDDTHHMMSSZ`. */
export function icsDate(t: number): string {
  return new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}
/** TEXT escaping: backslash, semicolon, comma and line breaks; other control characters are removed. */
export function icsEscape(text: string): string {
  return String(text ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}
/** Fold one content line at 75 octets (UTF-8), never inside a character. Continuation lines start with one space. */
export function icsFold(line: string): string[] {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "", bytes = 0, limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > limit) { out.push(cur); cur = " "; bytes = 1; limit = 75; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out;
}
const slug = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "") || "event";
export type IcsEvent = { id: string; title: string; subtitle?: string; description?: string; startMs: number; endMs?: number | null; url?: string; location?: string };
/** A whole VCALENDAR. Times are UTC. An event with no (or a bad) end gets one hour. `alarmMin` adds a display alarm that many minutes before. */
export function buildIcs(events: IcsEvent[], opts: { now?: number; alarmMin?: number | null; prodId?: string } = {}): string {
  const now = opts.now ?? Date.now();
  const lines: string[] = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:${opts.prodId ?? "-//Roxtra//Roblox events//EN"}`, "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const e of events) {
    if (!Number.isFinite(e.startMs)) continue;
    const end = e.endMs != null && e.endMs > e.startMs ? e.endMs : e.startMs + 3600_000;
    const desc = [e.subtitle, e.description, e.url].filter((x) => x && String(x).trim()).join("\n\n");
    lines.push("BEGIN:VEVENT", `UID:${slug(e.id)}@roxtra`, `DTSTAMP:${icsDate(now)}`, `DTSTART:${icsDate(e.startMs)}`, `DTEND:${icsDate(end)}`, `SUMMARY:${icsEscape(e.title)}`);
    if (desc) lines.push(`DESCRIPTION:${icsEscape(desc)}`);
    if (e.url) lines.push(`URL:${String(e.url).replace(/[\r\n]/g, "")}`);
    if (e.location) lines.push(`LOCATION:${icsEscape(e.location)}`);
    if (opts.alarmMin && opts.alarmMin > 0) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(e.title)}`, `TRIGGER:-PT${Math.floor(opts.alarmMin)}M`, "END:VALARM");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.flatMap(icsFold).join("\r\n") + "\r\n";
}
export const eventUrl = (id: string) => `https://www.roblox.com/events/${id}`;

// ── Event reminders (saved here; background/notify.ts alerts) ────────────────
export type Reminder = { id: string; universeId: number; placeId: number; title: string; startMs: number; endMs: number | null; leadMin: number; remindAtMs: number; addedAt: number };
export type ReminderState = { version: 1; items: Record<string, Reminder> };
export const MAX_REMINDERS = 200;
export type ReminderOp =
  | { type: "add"; event: Pick<GameEvent, "id" | "universeId" | "placeId" | "title" | "startMs" | "endMs">; leadMin: number }
  | { type: "remove"; id: string }
  | { type: "prune" };
export const LEAD_CHOICES = [5, 15, 30, 60];
const clampLead = (n: unknown) => Math.min(1440, Math.max(1, Math.floor(num(n)) || 15));

export function normalizeReminders(v?: unknown): ReminderState {
  const out: ReminderState = { version: 1, items: {} };
  const items = isObj(v) && isObj(v.items) ? Object.values(v.items) : [];
  for (const r of items) {
    if (!isObj(r) || Object.keys(out.items).length >= MAX_REMINDERS) continue;
    const id = typeof r.id === "string" && /^\d+$/.test(r.id) ? r.id : "";
    const startMs = num(r.startMs);
    if (!id || startMs <= 0) continue;
    const leadMin = clampLead(r.leadMin);
    out.items[id] = {
      id, universeId: positiveId(r.universeId) ?? 0, placeId: positiveId(r.placeId) ?? 0, title: str(r.title, 200) || "Event",
      startMs, endMs: num(r.endMs) > startMs ? num(r.endMs) : null, leadMin, remindAtMs: startMs - leadMin * 60_000, addedAt: Math.max(0, num(r.addedAt)),
    };
  }
  return out;
}
/** `remindAtMs` is always recomputed from the start time and lead, so the notifier can trust it. */
export function applyReminderOp(value: unknown, op: ReminderOp, now = Date.now()): ReminderState {
  const s = normalizeReminders(value);
  if (op?.type === "remove") { delete s.items[op.id]; return s; }
  if (op?.type === "prune") {
    for (const r of Object.values(s.items)) if ((r.endMs ?? r.startMs + 3600_000) <= now) delete s.items[r.id];
    return s;
  }
  if (op?.type !== "add") throw new Error("Invalid reminder operation");
  const e = op.event;
  if (!/^\d+$/.test(String(e?.id)) || !(e.startMs > 0)) throw new Error("Invalid event");
  if (!s.items[e.id] && Object.keys(s.items).length >= MAX_REMINDERS) throw new Error("Reminder list is full");
  const leadMin = clampLead(op.leadMin);
  s.items[e.id] = {
    id: e.id, universeId: e.universeId, placeId: e.placeId, title: str(e.title, 200) || "Event", startMs: e.startMs,
    endMs: e.endMs != null && e.endMs > e.startMs ? e.endMs : null, leadMin, remindAtMs: e.startMs - leadMin * 60_000, addedAt: s.items[e.id]?.addedAt ?? now,
  };
  return s;
}
