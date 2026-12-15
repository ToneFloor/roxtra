// Pure helpers for the game-page extras (src/content/gameextras.ts). No DOM, no network: unit tested.
// Adapted from RoValra (GPL-3.0) content/features/games/tab/Subplaces.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) shared/gameBookmarks.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/badgeSort.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/about/botDetector.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) content/features/games/friendsPlayed.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.

const time = (v: unknown): number => {
  const t = new Date(String(v ?? "")).getTime();
  return Number.isFinite(t) ? t : 0;
};
export const positiveId = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
export const placeIdFromPath = (path: string): number | null => positiveId(/\/games\/(\d+)/.exec(path)?.[1]);
export const badgeIdFromHref = (href: string): number | null => positiveId(/\/badges\/(\d+)/i.exec(href)?.[1]);

// ── Subplaces ────────────────────────────────────────────────────────────────
export type Place = { id: number; name: string; isRootPlace: boolean; created: string; updated: string };
export type PlaceSort = "default" | "updated" | "created" | "name";
export type Order = "asc" | "desc";

/** Rows of `develop.roblox.com/v2/universes/{id}/places` -> clean list (bad rows and duplicate ids dropped). */
export function normalizePlaces(rows: unknown): Place[] {
  const seen = new Set<number>();
  const out: Place[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const id = positiveId(r?.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: String(r?.name ?? `Place ${id}`), isRootPlace: r?.isRootPlace === true, created: String(r?.created ?? ""), updated: String(r?.updated ?? "") });
  }
  return out;
}

/** "default" = main place first (then the API order); asc reverses that. Other sorts follow `order`. Never mutates. */
export function sortPlaces(list: Place[], sort: PlaceSort, order: Order): Place[] {
  const m = order === "asc" ? 1 : -1;
  const out = [...list];
  if (sort === "updated") out.sort((a, b) => (time(a.updated) - time(b.updated)) * m);
  else if (sort === "created") out.sort((a, b) => (time(a.created) - time(b.created)) * m);
  else if (sort === "name") out.sort((a, b) => a.name.localeCompare(b.name) * m);
  else {
    out.sort((a, b) => Number(b.isRootPlace) - Number(a.isRootPlace));
    if (order === "asc") out.reverse();
  }
  return out;
}

export const filterPlaces = (list: Place[], q: string): Place[] => {
  const t = q.trim().toLowerCase();
  return t ? list.filter((p) => p.name.toLowerCase().includes(t)) : list;
};

// ── Bookmarks (local only) ───────────────────────────────────────────────────
export const BOOKMARKS_KEY = "roxtra.gameBookmarks";
export const DEFAULT_CATEGORY_ID = "uncategorized";
export type Bookmark = { universeId: number; rootPlaceId: number; name: string; categoryIds: string[]; addedAt: number };
export type BookmarkState = { version: 1; categories: { id: string; name: string }[]; bookmarks: Record<string, Bookmark> };
export type BookmarkOp =
  | { type: "save"; universeId: number; rootPlaceId: number; name?: string; categoryIds?: string[]; newCategory?: string }
  | { type: "remove"; universeId: number }
  | { type: "deleteCategory"; categoryId: string };

/** Accepts anything stored (or nothing) and returns a valid state: unknown categories dropped, empty category lists fall back to Uncategorized. */
export function normalizeBookmarks(v?: unknown): BookmarkState {
  const val = v as { categories?: unknown; bookmarks?: unknown } | null | undefined;
  const categories = [{ id: DEFAULT_CATEGORY_ID, name: "Uncategorized" }];
  const ids = new Set([DEFAULT_CATEGORY_ID]);
  for (const c of Array.isArray(val?.categories) ? (val!.categories as { id?: unknown; name?: unknown }[]) : []) {
    if (typeof c?.id !== "string" || ids.has(c.id) || typeof c.name !== "string" || !c.name.trim()) continue;
    categories.push({ id: c.id, name: c.name.trim().slice(0, 60) });
    ids.add(c.id);
  }
  const bookmarks: Record<string, Bookmark> = {};
  const entries = val?.bookmarks && typeof val.bookmarks === "object" ? Object.values(val.bookmarks as Record<string, Partial<Bookmark>>) : [];
  for (const e of entries) {
    const universeId = positiveId(e?.universeId), rootPlaceId = positiveId(e?.rootPlaceId);
    if (!universeId || !rootPlaceId) continue;
    const valid = [...new Set((Array.isArray(e.categoryIds) ? e.categoryIds : []).filter((c) => ids.has(c)))];
    bookmarks[universeId] = {
      universeId, rootPlaceId, name: typeof e.name === "string" ? e.name.slice(0, 120) : "",
      categoryIds: valid.length ? valid : [DEFAULT_CATEGORY_ID], addedAt: Number(e.addedAt) > 0 ? Number(e.addedAt) : 0,
    };
  }
  return { version: 1, categories, bookmarks };
}

let counter = 0;
const defaultId = () => (globalThis.crypto?.randomUUID?.() ?? `c${Date.now().toString(36)}${(counter++).toString(36)}`);

/** Returns a NEW normalised state. Throws on invalid input so a bad call never corrupts storage. */
export function applyBookmarkOp(value: unknown, op: BookmarkOp, now = Date.now(), makeId: () => string = defaultId): BookmarkState {
  const state = normalizeBookmarks(value);
  if (op?.type === "deleteCategory") {
    if (typeof op.categoryId !== "string" || op.categoryId === DEFAULT_CATEGORY_ID) throw new Error("Invalid category");
    if (!state.categories.some((c) => c.id === op.categoryId)) throw new Error("Category no longer exists");
    state.categories = state.categories.filter((c) => c.id !== op.categoryId);
    for (const b of Object.values(state.bookmarks)) {
      b.categoryIds = b.categoryIds.filter((c) => c !== op.categoryId);
      if (!b.categoryIds.length) b.categoryIds = [DEFAULT_CATEGORY_ID];
    }
    return state;
  }
  if (op?.type !== "save" && op?.type !== "remove") throw new Error("Invalid bookmark operation");
  const universeId = positiveId(op.universeId);
  if (!universeId) throw new Error("Invalid universe");
  if (op.type === "remove") { delete state.bookmarks[universeId]; return state; }
  const rootPlaceId = positiveId(op.rootPlaceId);
  if (!rootPlaceId) throw new Error("Invalid root place");
  let categoryIds = Array.isArray(op.categoryIds) ? op.categoryIds : [DEFAULT_CATEGORY_ID];
  if (typeof op.newCategory === "string") {
    const name = op.newCategory.trim();
    if (!name || name.length > 60) throw new Error("Category must contain 1-60 characters");
    let cat = state.categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (!cat) { cat = { id: makeId(), name }; state.categories.push(cat); }
    categoryIds = [...categoryIds, cat.id];
  }
  categoryIds = [...new Set(categoryIds)].filter((c) => state.categories.some((x) => x.id === c));
  if (!categoryIds.length) categoryIds = [DEFAULT_CATEGORY_ID];
  const prev = state.bookmarks[universeId];
  state.bookmarks[universeId] = {
    universeId, rootPlaceId, name: (op.name ?? prev?.name ?? "").slice(0, 120), categoryIds, addedAt: prev?.addedAt || now,
  };
  return state;
}

/** Bookmarks for the list panel: newest first; `categoryId` null = all. */
export function listBookmarks(state: BookmarkState, categoryId: string | null): Bookmark[] {
  return Object.values(state.bookmarks)
    .filter((b) => categoryId === null || b.categoryIds.includes(categoryId))
    .sort((a, b) => b.addedAt - a.addedAt || a.universeId - b.universeId);
}

// ── Badges ───────────────────────────────────────────────────────────────────
export type BadgeInfo = {
  id: number; name: string; description: string; created: string; updated: string;
  awarded: number; pastDay: number; winRate: number;
};
export type BadgeSort = "default" | "updated" | "newest" | "oldest" | "mostWon" | "leastWon" | "wonYesterday" | "rarest" | "easiest" | "name";
export const BADGE_SORTS: { value: BadgeSort; label: string }[] = [
  { value: "default", label: "Default order" }, { value: "updated", label: "Recently updated" },
  { value: "newest", label: "Newest" }, { value: "oldest", label: "Oldest" },
  { value: "mostWon", label: "Most won" }, { value: "leastWon", label: "Least won" },
  { value: "wonYesterday", label: "Most won yesterday" }, { value: "rarest", label: "Rarest" },
  { value: "easiest", label: "Easiest" }, { value: "name", label: "Name (A-Z)" },
];

/** Rows of `badges.roblox.com/v1/universes/{id}/badges` (fields we use only). */
export function normalizeBadges(rows: unknown): BadgeInfo[] {
  const out: BadgeInfo[] = [];
  const seen = new Set<number>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const id = positiveId(r?.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id, name: String(r?.displayName || r?.name || `Badge ${id}`), description: String(r?.displayDescription ?? r?.description ?? ""),
      created: String(r?.created ?? ""), updated: String(r?.updated ?? ""),
      awarded: Number(r?.statistics?.awardedCount) || 0, pastDay: Number(r?.statistics?.pastDayAwardedCount) || 0,
      winRate: Number(r?.statistics?.winRatePercentage) || 0,
    });
  }
  return out;
}

const BADGE_CMP: Record<Exclude<BadgeSort, "default">, (a: BadgeInfo, b: BadgeInfo) => number> = {
  updated: (a, b) => time(b.updated) - time(a.updated),
  newest: (a, b) => time(b.created) - time(a.created),
  oldest: (a, b) => time(a.created) - time(b.created),
  mostWon: (a, b) => b.awarded - a.awarded,
  leastWon: (a, b) => a.awarded - b.awarded,
  wonYesterday: (a, b) => b.pastDay - a.pastDay,
  rarest: (a, b) => a.winRate - b.winRate,
  easiest: (a, b) => b.winRate - a.winRate,
  name: (a, b) => a.name.localeCompare(b.name),
};
/** Stable; "default" keeps the API order. Never mutates. */
export const sortBadges = (list: BadgeInfo[], sort: BadgeSort): BadgeInfo[] =>
  sort === "default" || !BADGE_CMP[sort] ? [...list] : [...list].sort(BADGE_CMP[sort]);

/**
 * `badges.roblox.com/v1/users/{uid}/badges/awarded-dates?badgeIds=...` -> badgeId -> ISO date.
 * Returns null when the body is not the expected shape (so callers do NOT mark anything as "not owned").
 */
export function parseAwardedDates(resp: unknown): Map<number, string> | null {
  const data = (resp as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return null;
  const m = new Map<number, string>();
  for (const e of data) {
    const id = positiveId(e?.badgeId);
    if (id && time(e?.awardedDate)) m.set(id, String(e.awardedDate));
  }
  return m;
}

// ── Bot / ghost game detector ────────────────────────────────────────────────
export const BOT_SIMILARITY = 5;     // max differing bits (of 64) for two headshots to count as "the same avatar"
export const BOT_WINDOW = 10;        // headshots are compared inside windows of this many (about two servers' worth)
export const BOT_SOME_PCT = 10;
export const BOT_LOTS_PCT = 20;
export const BOT_MIN_SAMPLE = 60;    // fewer usable headshots than this = no verdict

/** 64-bit average hash: 64 grayscale values (8x8) -> "0101..." where 1 = brighter than the mean. */
export function aHash(gray: ArrayLike<number>): string {
  let sum = 0;
  for (let i = 0; i < gray.length; i++) sum += gray[i];
  const avg = sum / (gray.length || 1);
  let h = "";
  for (let i = 0; i < gray.length; i++) h += gray[i] > avg ? "1" : "0";
  return h;
}
export function hashDistance(a: string, b: string): number {
  let d = 0;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) d++;
  return d;
}

export type BotScore = { sampled: number; bots: number; pct: number; level: "none" | "some" | "lots" | "unknown" };
/**
 * A headshot counts as bot-like when another headshot in the same window of BOT_WINDOW looks (almost) identical.
 * Each player is counted once (RoValra's version collected hashes in a Set, so identical avatars collapsed into one).
 * `null` entries (image failed to load) are skipped before windowing.
 */
export function scoreBots(hashes: (string | null)[], minSample = BOT_MIN_SAMPLE): BotScore {
  const hs = hashes.filter((h): h is string => !!h);
  if (hs.length < minSample) return { sampled: hs.length, bots: 0, pct: 0, level: "unknown" };
  let bots = 0;
  for (let s = 0; s < hs.length; s += BOT_WINDOW) {
    const w = hs.slice(s, s + BOT_WINDOW);
    for (let i = 0; i < w.length; i++) {
      for (let j = 0; j < w.length; j++) {
        if (i !== j && hashDistance(w[i], w[j]) <= BOT_SIMILARITY) { bots++; break; }
      }
    }
  }
  const pct = (bots / hs.length) * 100;
  return { sampled: hs.length, bots, pct, level: pct > BOT_LOTS_PCT ? "lots" : pct > BOT_SOME_PCT ? "some" : "none" };
}

// ── Friends who played ───────────────────────────────────────────────────────
export type FriendPlayed = { id: number; lastPlayed: string | null; ms: number };
/** `friends.roblox.com/v1/users/{uid}/friendsWhoPlayed` rows -> newest first, bad/duplicate rows dropped. */
export function normalizeFriendsPlayed(resp: unknown): FriendPlayed[] {
  const data = (resp as { data?: unknown } | null)?.data;
  const seen = new Set<number>();
  const out: FriendPlayed[] = [];
  for (const e of Array.isArray(data) ? data : []) {
    const id = positiveId(e?.friendUserId ?? e?.FriendUserId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const ts = e?.lastPlayedTimestamp ?? e?.LastPlayedTimestamp;
    const ms = ts ? Date.parse(String(ts)) : NaN;
    out.push({ id, lastPlayed: Number.isFinite(ms) ? String(ts) : null, ms: Number.isFinite(ms) ? ms : 0 });
  }
  return out.sort((a, b) => b.ms - a.ms || a.id - b.id);
}
