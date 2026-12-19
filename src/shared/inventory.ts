// Pure logic for the Roxtra inventory / favorites panel. No DOM, no network.
// Concept reference: RoValra's profile RAP overlay (search + item cards) and RoGold's inventory page
// (acquired date, sort, search, local archive). Re-written from scratch against Roblox's public endpoints; no code copied.
import { csvCell } from "./transactions";

// ── Categories ───────────────────────────────────────────────────────────────
/** id 0 is Roxtra's own "Limiteds" view (inventory.roblox.com/v1/users/{id}/assets/collectibles, which carries RAP). */
export type Category = {
  id: number; label: string; group: string;
  /** Ask the catalog for price / Limited status. False for creator assets (audio, decals, places...) that are not on the catalog. */
  prices: boolean;
  /** Valid for catalog.roblox.com/v1/favorites/users/{id}/favorites/{id}/assets. */
  favorites: boolean;
  /** Listed by inventory.roblox.com/v1/users/{id}/categories (the Avatars category exists for favorites only). */
  inventory: boolean;
};
const c = (id: number, label: string, group: string, prices = true, favorites = true, inventory = true): Category => ({ id, label, group, prices, favorites, inventory });
// Asset-type ids and names as listed by inventory.roblox.com/v1/users/{id}/categories (checked live 2026-12-15).
export const CATEGORIES: Category[] = [
  c(0, "Limiteds (with RAP)", "Limiteds", true, false),
  c(8, "Head accessories", "Accessories"), c(42, "Face accessories", "Accessories"), c(43, "Neck", "Accessories"),
  c(44, "Shoulder", "Accessories"), c(45, "Front", "Accessories"), c(46, "Back", "Accessories"), c(47, "Waist", "Accessories"),
  c(19, "Gear", "Accessories"), c(41, "Hair", "Accessories"),
  c(64, "T-shirts (layered)", "Clothing"), c(65, "Shirts (layered)", "Clothing"), c(68, "Sweaters", "Clothing"), c(67, "Jackets", "Clothing"),
  c(66, "Pants (layered)", "Clothing"), c(69, "Shorts", "Clothing"), c(72, "Skirts", "Clothing"), c(70, "Left shoe", "Clothing"), c(71, "Right shoe", "Clothing"),
  c(2, "Classic T-shirts", "Classic clothing"), c(11, "Classic shirts", "Classic clothing"), c(12, "Classic pants", "Classic clothing"),
  c(88, "Faces (makeup)", "Makeup"), c(90, "Eyes", "Makeup"), c(89, "Lips", "Makeup"), c(77, "Eyelashes", "Makeup"), c(76, "Eyebrows", "Makeup"),
  c(61, "Emotes", "Emotes and animations"), c(48, "Climb", "Emotes and animations"), c(50, "Fall", "Emotes and animations"),
  c(51, "Idle", "Emotes and animations"), c(52, "Jump", "Emotes and animations"), c(53, "Run", "Emotes and animations"),
  c(54, "Swim", "Emotes and animations"), c(55, "Walk", "Emotes and animations"),
  c(92, "Backgrounds", "Other"), c(16, "Avatars", "Other", true, true, false),
  c(24, "Animations", "Other", false), c(3, "Audio", "Other", false), c(13, "Decals", "Other", false), c(10, "Models and packages", "Other", false),
  c(38, "Plugins", "Other", false), c(40, "Meshes", "Other", false), c(62, "Video", "Other", false), c(9, "Places", "Other", false),
  c(34, "Game passes", "Other", false, false), c(21, "Badges", "Other", false, false),
];
export const categoriesFor = (mode: Mode): Category[] => CATEGORIES.filter((x) => (mode === "favorites" ? x.favorites : x.inventory));
export const DEFAULT_CATEGORY: Record<Mode, number> = { inventory: 0, favorites: 8 };

// ── Page routing ─────────────────────────────────────────────────────────────
export type Mode = "inventory" | "favorites";
/** /users/{id}/inventory... or /users/{id}/favorites... only. Anything else (friends, profile, a non-numeric id) is null. */
export function parsePath(pathname: string): { uid: number; mode: Mode } | null {
  const m = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?users\/(\d{1,15})\/(inventory|favorites)(?:\/|$)/i.exec(pathname);
  if (!m) return null;
  const uid = Number(m[1]);
  return Number.isSafeInteger(uid) && uid > 0 ? { uid, mode: m[2].toLowerCase() as Mode } : null;
}

// ── URLs (ids are validated so a bad value can never reshape the path) ──────
const int = (n: number, what: string): number => {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`bad ${what}: ${n}`);
  return n;
};
const tail = (cursor?: string | null) => (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
export type Order = "Asc" | "Desc";
export const canViewUrl = (uid: number) => `https://inventory.roblox.com/v1/users/${int(uid, "user id")}/can-view-inventory`;
export const inventoryUrl = (uid: number, assetTypeId: number, cursor?: string | null, order: Order = "Desc") =>
  `https://inventory.roblox.com/v2/users/${int(uid, "user id")}/inventory/${int(assetTypeId, "asset type")}?limit=100&sortOrder=${order === "Asc" ? "Asc" : "Desc"}${tail(cursor)}`;
export const collectiblesUrl = (uid: number, cursor?: string | null, order: Order = "Desc") =>
  `https://inventory.roblox.com/v1/users/${int(uid, "user id")}/assets/collectibles?limit=100&sortOrder=${order === "Asc" ? "Asc" : "Desc"}${tail(cursor)}`;
export const favoritesUrl = (uid: number, assetTypeId: number, cursor?: string | null) =>
  `https://catalog.roblox.com/v1/favorites/users/${int(uid, "user id")}/favorites/${int(assetTypeId, "asset type")}/assets?limit=100${tail(cursor)}`;
/** STATE-CHANGING (DELETE). Only used after the per-item confirm click. */
export const unfavoriteUrl = (uid: number, assetId: number) =>
  `https://catalog.roblox.com/v1/favorites/users/${int(uid, "user id")}/assets/${int(assetId, "asset id")}/favorite`;
export const requestUrl = (mode: Mode, uid: number, cat: Category, cursor: string | null, order: Order) =>
  mode === "favorites" ? favoritesUrl(uid, cat.id, cursor)
    : cat.id === 0 ? collectiblesUrl(uid, cursor, order) : inventoryUrl(uid, cat.id, cursor, order);

/** Roblox's own page for an item of this category. */
export function itemLink(cat: Category, id: number): string {
  const base = "https://www.roblox.com";
  if (cat.id === 34) return `${base}/game-pass/${id}`;
  if (cat.id === 21) return `${base}/badges/${id}`;
  if (cat.id === 9) return `${base}/games/${id}`;
  return cat.prices ? `${base}/catalog/${id}` : `${base}/library/${id}`;
}

/** Unfavoriting is offered only when the setting is on AND you are looking at your own favorites. */
export const canUnfavorite = (enabled: boolean, myId: number | null, pageUid: number, mode: Mode) =>
  enabled && mode === "favorites" && myId != null && myId === pageUid;

// ── Rows ─────────────────────────────────────────────────────────────────────
export type RawInv = {
  userAssetId?: number | null; assetId?: number | null; assetName?: string | null; name?: string | null;
  serialNumber?: number | null; created?: string | null; updated?: string | null;
  recentAveragePrice?: number | null; originalPrice?: number | null; assetStock?: number | null; isOnHold?: boolean | null;
};
export type RawFav = {
  id?: number | null; itemType?: string | null; name?: string | null; price?: number | null; lowestPrice?: number | null;
  lowestResalePrice?: number | null; priceStatus?: string | null; isOffSale?: boolean | null; itemRestrictions?: string[] | null;
  creatorName?: string | null; itemCreatedUtc?: string | null;
};
export type Detail = {
  price?: number | null; lowestPrice?: number | null; lowestResalePrice?: number | null; priceStatus?: string | null; isOffSale?: boolean | null;
  itemRestrictions?: string[] | null; creatorName?: string | null;
};
export type Row = {
  /** Unique within the grid: one per owned copy (userAssetId), or one per favorited asset. */
  key: string;
  assetId: number; userAssetId: number | null; name: string;
  /** Inventory: when you got this copy. Favorites: when the item was created on Roblox. ms, null if unknown. */
  at: number | null;
  serial: number | null; stock: number | null; rap: number | null;
  /** Robux. Limiteds use the lowest resale price. null = unknown or not for sale. */
  price: number | null;
  /** The catalog answered for this item and it has no price. */
  offSale: boolean;
  limited: boolean; held: boolean; creator: string;
  /** Rolimons Value (or RAP where Rolimons has none), set by the panel's Limiteds view; absent elsewhere. */
  value?: number | null;
  /** Load order, the tiebreaker that keeps sorting stable. */
  order: number;
};

const LIMITED_FLAGS = ["Limited", "LimitedUnique", "Collectible"];
export const isLimitedFlags = (r?: string[] | null) => !!r && r.some((x) => LIMITED_FLAGS.includes(x));
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** Serial 0 / price 0 from the API mean "none": only positive numbers count. */
const positive = (v: unknown): number | null => { const n = num(v); return n != null && n > 0 ? n : null; };
const ms = (v: unknown): number | null => { const t = typeof v === "string" ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };

/**
 * When did the CURRENT owner get this copy? `created` is when the copy was first minted; `updated` moves when a limited
 * is traded (checked live: a serial copy minted 2025-11 with updated 2026-09). Plain items have both within a few ms.
 */
export function acquiredAt(created?: string | null, updated?: string | null): number | null {
  const c = ms(created), u = ms(updated);
  if (c == null) return u;
  return u != null && u > c ? u : c;
}

/** From /v2/users/{id}/inventory/{type} (limited=false until the catalog says otherwise) or /v1/.../assets/collectibles (limited=true). */
export function normaliseInventory(list: RawInv[], limitedList = false, startOrder = 0): Row[] {
  const seen = new Set<string>(); const out: Row[] = [];
  for (const r of list ?? []) {
    const assetId = num(r?.assetId); if (assetId == null || assetId <= 0) continue;
    const uaid = num(r.userAssetId);
    const key = uaid != null ? `u${uaid}` : `a${assetId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      key, assetId, userAssetId: uaid, name: String(r.assetName ?? r.name ?? "").trim() || `Item ${assetId}`,
      at: acquiredAt(r.created, r.updated), serial: positive(r.serialNumber), stock: num(r.assetStock), rap: num(r.recentAveragePrice),
      price: null, offSale: false, limited: limitedList, held: !!r.isOnHold, creator: "", order: startOrder + out.length,
    });
  }
  return out;
}

/** Roblox answers off-sale items with price 0 and lowestPrice 0 (checked live), so the flag, not the number, says "not for sale". */
const isOffSale = (d: Detail) => d.isOffSale === true || /off\s*sale/i.test(d.priceStatus ?? "");
/** Limiteds: the lowest resale listing (an off-sale limited can still be resold). Everything else: the shelf price, null when off sale. */
const priceOf = (d: Detail, limited: boolean): number | null =>
  limited ? positive(d.lowestResalePrice) ?? positive(d.lowestPrice) ?? (isOffSale(d) ? null : num(d.price))
    : isOffSale(d) ? null : num(d.price) ?? num(d.lowestPrice);

/** Favorites rows come in catalog shape, so price / Limited / creator are already there. */
export function normaliseFavorites(list: RawFav[], startOrder = 0): Row[] {
  const seen = new Set<string>(); const out: Row[] = [];
  for (const r of list ?? []) {
    const id = num(r?.id); if (id == null || id <= 0) continue;
    const key = `a${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const limited = isLimitedFlags(r.itemRestrictions);
    const price = priceOf(r, limited);
    out.push({
      key, assetId: id, userAssetId: null, name: String(r.name ?? "").trim() || `Item ${id}`, at: ms(r.itemCreatedUtc),
      serial: null, stock: null, rap: null, price, offSale: price == null, limited, held: false,
      creator: String(r.creatorName ?? ""), order: startOrder + out.length,
    });
  }
  return out;
}

/** Fill price / Limited / creator from catalog details. Rows the catalog did not answer for stay "unknown". Returns new rows. */
export function mergeDetails(rows: Row[], details: Map<number, Detail>): Row[] {
  return rows.map((r) => {
    const d = details.get(r.assetId);
    if (!d) return r;
    const limited = r.limited || isLimitedFlags(d.itemRestrictions);
    const price = priceOf(d, limited);
    return { ...r, limited, price, offSale: price == null, creator: r.creator || String(d.creatorName ?? "") };
  });
}

// ── Filter / sort / totals ───────────────────────────────────────────────────
export type Filter = { text?: string; limitedOnly?: boolean; showArchived?: boolean; archived?: ReadonlySet<number> };

/** Every word must appear in the name, creator, asset id or serial number. Archived items are hidden unless showArchived. */
export function filterRows(rows: Row[], f: Filter): Row[] {
  const words = (f.text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (f.limitedOnly && !r.limited) return false;
    if (!f.showArchived && f.archived?.has(r.assetId)) return false;
    if (words.length) {
      const hay = `${r.name} ${r.creator} ${r.assetId} ${r.serial != null ? "#" + r.serial : ""}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

export type SortKey = "api" | "newest" | "oldest" | "name" | "priceAsc" | "priceDesc" | "rapDesc" | "valueDesc";
export const SORT_KEYS: SortKey[] = ["api", "newest", "oldest", "name", "priceAsc", "priceDesc", "rapDesc", "valueDesc"];
/** Which way Roblox should page for this sort, so "oldest" really starts at the oldest item and not at the end of the loaded pages. */
export const serverOrder = (s: SortKey): Order => (s === "oldest" ? "Asc" : "Desc");

/** New array, stable. Rows with no value for the key (no date / price / RAP) always go last, in both directions. */
export function sortRows(rows: Row[], key: SortKey): Row[] {
  const out = rows.slice();
  const by = (get: (r: Row) => number | null, dir: 1 | -1) => out.sort((a, b) => {
    const x = get(a), y = get(b);
    if (x == null && y == null) return a.order - b.order;
    if (x == null) return 1;
    if (y == null) return -1;
    return (x - y) * dir || a.order - b.order;
  });
  switch (key) {
    case "newest": return by((r) => r.at, -1);
    case "oldest": return by((r) => r.at, 1);
    case "priceAsc": return by((r) => r.price, 1);
    case "priceDesc": return by((r) => r.price, -1);
    case "rapDesc": return by((r) => r.rap, -1);
    case "valueDesc": return by((r) => r.value || null, -1);
    case "name": return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) || a.order - b.order);
    default: return out.sort((a, b) => a.order - b.order);
  }
}

export type Totals = { count: number; limited: number; rap: number; rapCount: number };
/** RAP is summed per copy (two copies of one item count twice), only over rows that carry a RAP. */
export function totals(rows: Row[]): Totals {
  const t: Totals = { count: rows.length, limited: 0, rap: 0, rapCount: 0 };
  for (const r of rows) {
    if (r.limited) t.limited++;
    if (r.rap != null) { t.rap += r.rap; t.rapCount++; }
  }
  return t;
}

// ── Local archive (hides items from Roxtra's grid only; never sent to Roblox) ──
export const ARCHIVE_CAP = 5000;
/** Stored value to a clean list: positive integers only, no duplicates, capped to the newest ARCHIVE_CAP. */
export function parseArchive(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<number>();
  for (const x of v) if (typeof x === "number" && Number.isSafeInteger(x) && x > 0) seen.add(x);
  return [...seen].slice(-ARCHIVE_CAP);
}
/** Add the id if missing, remove it if present. At the cap the oldest entry is dropped. Returns a new list. */
export function toggleArchive(list: number[], id: number): number[] {
  if (!Number.isSafeInteger(id) || id <= 0) return list;
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-ARCHIVE_CAP);
}

// ── CSV (cell escaping and formula guard come from the transactions helper) ──
export const CSV_HEADER = ["Name", "Asset ID", "User asset ID", "Serial", "Stock", "Date (UTC)", "Price (Robux)", "RAP", "Limited", "On hold", "Creator", "Archived"];
export function toCsv(rows: Row[], archived: ReadonlySet<number> = new Set()): string {
  const body = rows.map((r) => [
    r.name, r.assetId, r.userAssetId, r.serial, r.stock, r.at != null ? new Date(r.at).toISOString() : "",
    r.price, r.rap, r.limited, r.held, r.creator, archived.has(r.assetId),
  ]);
  return [CSV_HEADER, ...body].map((x) => x.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
