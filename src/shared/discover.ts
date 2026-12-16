// Adapted from RoValra (GPL-3.0) content/features/games/about/events.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Pure logic for the discovery tools (src/content/discover.ts, src/content/events.ts, src/shared/discoverUi.ts).
// No DOM, no network, no chrome.*: unit tested in test/unit/discover.test.mjs.
// Parts: card parsing + like ratio, chart card sort/filter, the roulette (candidates, filters, random pick),
// local playlists (with JSON import/export), the local "hide" list, virtual events + the .ics builder, event reminders.
// Roblox shapes were checked live (logged out) on 2026-12-15: apis.roblox.com/explore-api/v1/get-sorts,
// games.roblox.com/v1/games/votes and apis.roblox.com/virtual-events/v1/universes/{id}/virtual-events.
import { BOOKMARKS_KEY, normalizeBookmarks, positiveId } from "./gameextras";
import { K_MONTH, OTHER, UNKNOWN, dayKey, mergeMonths, monthKeysBack } from "./playtime";

export { BOOKMARKS_KEY, K_MONTH, positiveId };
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

/** Compact players label like Roblox's own (79.7K). */
export function formatCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "0";
  const fix = (v: number) => v.toFixed(1).replace(/\.0$/, "");
  if (n < 1000) return String(Math.round(n));
  if (n < 1e6) return fix(n / 1e3) + "K";
  if (n < 1e9) return fix(n / 1e6) + "M";
  return fix(n / 1e9) + "B";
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
export type HiddenState = { version: 1; items: Record<string, { universeId: number; name: string; at: number }> };
export type HiddenOp = { type: "hide"; universeId: number; name?: string } | { type: "unhide"; universeId: number } | { type: "clear" };
export const MAX_HIDDEN = 2000;

export function normalizeHidden(v?: unknown): HiddenState {
  const out: HiddenState = { version: 1, items: {} };
  const items = isObj(v) && isObj(v.items) ? Object.values(v.items) : [];
  for (const e of items) {
    if (!isObj(e)) continue;
    const universeId = positiveId(e.universeId);
    if (!universeId || Object.keys(out.items).length >= MAX_HIDDEN) continue;
    out.items[universeId] = { universeId, name: str(e.name, 120), at: num(e.at) };
  }
  return out;
}
export function applyHiddenOp(value: unknown, op: HiddenOp, now = Date.now()): HiddenState {
  const s = normalizeHidden(value);
  if (op?.type === "clear") return { version: 1, items: {} };
  if (op?.type !== "hide" && op?.type !== "unhide") throw new Error("Invalid hide operation");
  const universeId = positiveId(op.universeId);
  if (!universeId) throw new Error("Invalid universe");
  if (op.type === "unhide") { delete s.items[universeId]; return s; }
  if (!s.items[universeId] && Object.keys(s.items).length >= MAX_HIDDEN) throw new Error("Hidden list is full");
  s.items[universeId] = { universeId, name: str(op.name, 120), at: s.items[universeId]?.at ?? now };
  return s;
}
export const hiddenIds = (v: unknown): Set<number> => new Set(Object.keys(normalizeHidden(v).items).map(Number));

// ── Roulette ─────────────────────────────────────────────────────────────────
export type Candidate = {
  universeId: number; rootPlaceId: number; name: string; players: number; up: number; down: number; genre: string;
};
/** Rows of `explore-api/v1/get-sorts` (`sorts[].games[]`) -> unique candidates. Ads, rows without ids and duplicates are dropped. */
export function candidatesFromSorts(json: unknown): Candidate[] {
  const sorts = isObj(json) && Array.isArray(json.sorts) ? json.sorts : [];
  const seen = new Set<number>();
  const out: Candidate[] = [];
  for (const s of sorts) {
    const games = isObj(s) && Array.isArray(s.games) ? s.games : [];
    for (const g of games) {
      if (!isObj(g) || g.isSponsored === true) continue;
      const universeId = positiveId(g.universeId), rootPlaceId = positiveId(g.rootPlaceId);
      if (!universeId || !rootPlaceId || seen.has(universeId)) continue;
      seen.add(universeId);
      out.push({
        universeId, rootPlaceId, name: str(g.name, 120) || `Experience ${universeId}`,
        players: Math.max(0, Math.floor(num(g.playerCount))), up: Math.max(0, num(g.totalUpVotes)), down: Math.max(0, num(g.totalDownVotes)),
        genre: str(g.genreL1, 40),
      });
    }
  }
  return out;
}
export const nextSortsToken = (json: unknown): string => (isObj(json) && typeof json.nextSortsPageToken === "string" ? json.nextSortsPageToken : "");
/** Merge new candidates into a pool, keeping the first copy of each universe. Returns how many were new. */
export function mergePool(pool: Candidate[], more: Candidate[]): number {
  const have = new Set(pool.map((c) => c.universeId));
  let added = 0;
  for (const c of more) if (!have.has(c.universeId)) { have.add(c.universeId); pool.push(c); added++; }
  return added;
}

export type RouletteFilters = {
  minPlayers: number; maxPlayers: number; /** 0 = no maximum */ minRating: number;
  skipBookmarked: boolean; skipPlayed: boolean; skipHidden: boolean;
};
export const defaultRouletteFilters = (): RouletteFilters => ({ minPlayers: 0, maxPlayers: 0, minRating: 0, skipBookmarked: true, skipPlayed: true, skipHidden: true });
export function normalizeRouletteFilters(v?: unknown): RouletteFilters {
  const d = defaultRouletteFilters();
  if (!isObj(v)) return d;
  const n = (x: unknown, max: number) => Math.min(max, Math.max(0, Math.floor(num(x))));
  return {
    minPlayers: n(v.minPlayers, 1e8), maxPlayers: n(v.maxPlayers, 1e8), minRating: n(v.minRating, 100),
    skipBookmarked: typeof v.skipBookmarked === "boolean" ? v.skipBookmarked : d.skipBookmarked,
    skipPlayed: typeof v.skipPlayed === "boolean" ? v.skipPlayed : d.skipPlayed,
    skipHidden: typeof v.skipHidden === "boolean" ? v.skipHidden : d.skipHidden,
  };
}
export type Exclusions = { bookmarked: Set<number>; played: Set<number>; hidden: Set<number> };

/** Candidates that pass every filter. A game with no votes has no rating, so a minimum rating excludes it. */
export function filterPool(pool: Candidate[], f: RouletteFilters, ex: Exclusions): Candidate[] {
  return pool.filter((c) => {
    if (c.players < f.minPlayers) return false;
    if (f.maxPlayers > 0 && c.players > f.maxPlayers) return false;
    if (f.minRating > 0) { const r = likePercent(c.up, c.down); if (r == null || r < f.minRating) return false; }
    if (f.skipBookmarked && ex.bookmarked.has(c.universeId)) return false;
    if (f.skipPlayed && ex.played.has(c.universeId)) return false;
    if (f.skipHidden && ex.hidden.has(c.universeId)) return false;
    return true;
  });
}

/**
 * Random pick that avoids ids already shown (`seen`) until every candidate was shown, then starts over.
 * `rand` is injectable (returns [0,1)). Returns null only for an empty list.
 */
export function pickRandom<T extends { universeId: number }>(list: T[], seen: Set<number> = new Set(), rand: () => number = Math.random): { pick: T; recycled: boolean } | null {
  if (!list.length) return null;
  let from = list.filter((c) => !seen.has(c.universeId));
  const recycled = from.length === 0;
  if (recycled) from = list;
  const i = Math.min(from.length - 1, Math.max(0, Math.floor(rand() * from.length)));
  return { pick: from[i], recycled };
}

/** Bookmarked universe ids from the stored bookmark state (read-only use of gameextras' normaliser). */
export const bookmarkedIds = (stored: unknown): Set<number> => new Set(Object.keys(normalizeBookmarks(stored).bookmarks).map(Number));
/** Universe ids with any tracked playtime, from the `rx.pt.m.*` month shards in storage (read-only). The folded OTHER / UNKNOWN buckets are not games. */
export function playedIds(store: Record<string, unknown>, userId?: unknown): Set<number> {
  const out = new Set<number>();
  for (const row of Object.values(mergeMonths(store, userId))) {
    for (const [u, minutes] of Object.entries(row)) {
      if (u === OTHER || u === UNKNOWN || !(minutes > 0)) continue;
      const id = positiveId(u);
      if (id) out.add(id);
    }
  }
  return out;
}
/** Storage keys to read for playedIds(): the signed-in account's own month shards (playtime is stored per account); [] when no
 *  account is known. Without `userId` the legacy unscoped keys (kept for old callers). */
export const playtimeKeys = (now = Date.now(), userId?: unknown): string[] => monthKeysBack(dayKey(now), undefined, userId);

// ── Playlists (local) ────────────────────────────────────────────────────────
export type PlaylistItem = { universeId: number; rootPlaceId: number; name: string; note: string; addedAt: number };
export type Playlist = { id: string; name: string; createdAt: number; items: PlaylistItem[] };
export type PlaylistState = { version: 1; lists: Playlist[] };
export const MAX_LISTS = 50, MAX_ITEMS = 200, MAX_NAME = 60, MAX_NOTE = 300;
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
  const raw = isObj(v) && Array.isArray(v.lists) ? v.lists : Array.isArray(v) ? v : [];
  const ids = new Set<string>();
  for (const l of raw) {
    if (!isObj(l) || out.lists.length >= MAX_LISTS) continue;
    const name = str(l.name, MAX_NAME);
    if (!name) continue;
    let id = str(l.id, 80);
    if (!id || ids.has(id)) id = newId();
    ids.add(id);
    const seen = new Set<number>();
    const items: PlaylistItem[] = [];
    for (const e of Array.isArray(l.items) ? l.items : []) {
      const it = normalizeItem(e);
      if (!it || seen.has(it.universeId) || items.length >= MAX_ITEMS) continue;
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
  if (op.type === "create") {
    const name = str(op.name, MAX_NAME);
    if (!name) throw new Error("Give the playlist a name");
    if (s.lists.length >= MAX_LISTS) throw new Error(`At most ${MAX_LISTS} playlists`);
    if (s.lists.some((l) => l.name.toLowerCase() === name.toLowerCase())) throw new Error("A playlist with that name exists");
    const id = op.id && !s.lists.some((l) => l.id === op.id) ? op.id : newId();
    s.lists.push({ id, name, createdAt: now, items: [] });
    return s;
  }
  const list = s.lists.find((l) => l.id === (op as { id: string }).id);
  if (!list) throw new Error("That playlist no longer exists");
  switch (op.type) {
    case "rename": {
      const name = str(op.name, MAX_NAME);
      if (!name) throw new Error("Give the playlist a name");
      if (s.lists.some((l) => l !== list && l.name.toLowerCase() === name.toLowerCase())) throw new Error("A playlist with that name exists");
      list.name = name;
      return s;
    }
    case "delete": s.lists = s.lists.filter((l) => l !== list); return s;
    case "add": {
      const universeId = positiveId(op.item?.universeId), rootPlaceId = positiveId(op.item?.rootPlaceId);
      if (!universeId || !rootPlaceId) throw new Error("Invalid experience");
      if (list.items.some((i) => i.universeId === universeId)) return s;
      if (list.items.length >= MAX_ITEMS) throw new Error(`At most ${MAX_ITEMS} experiences per playlist`);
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
      if (state.lists.length >= MAX_LISTS) continue;
      target = { id: state.lists.some((l) => l.id === inc.id) ? newId() : inc.id, name: inc.name, createdAt: inc.createdAt, items: [] };
      state.lists.push(target);
      addedLists++;
    }
    for (const it of inc.items) {
      if (target.items.length >= MAX_ITEMS) break;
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
