// Adapted from RoValra (GPL-3.0) content/features/catalog/pricefloor.js + recentlyViewed.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Pure logic for the item-page "More details" strip. No DOM, no network. Verified by test/unit/itemextras.test.mjs.
import { robuxAfterTax } from "./trade";

export type ItemType = "Asset" | "Bundle";

/** `/catalog/123/name`, `/bundles/123/name`, with an optional locale prefix such as `/de`. */
export function parseItemPath(pathname: string): { id: number; type: ItemType } | null {
  const m = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(catalog|bundles)\/(\d+)/i.exec(pathname);
  if (!m) return null;
  return { id: Number(m[2]), type: m[1].toLowerCase() === "bundles" ? "Bundle" : "Asset" };
}

/** The subset of `GET catalog.roblox.com/v1/catalog/items/{id}/details` we use. */
export type Details = {
  id?: number; itemType?: string; name?: string; assetType?: number; bundleType?: number;
  taxonomy?: { taxonomyName: string }[]; isPBR?: boolean; itemRestrictions?: string[];
  price?: number | null; lowestPrice?: number | null; lowestResalePrice?: number | null;
  priceStatus?: string; isOffSale?: boolean; owned?: boolean;
  bundledItems?: { id: number; type: string; name?: string; assetType?: number }[];
  // limited-time sale end, stock and where the item can be bought (catalog items/details; all optional, read tolerantly)
  offSaleDeadline?: string | null; unitsAvailableForConsumption?: number | null; totalQuantity?: number | null;
  collectibleItemId?: string | null; saleLocation?: { saleLocationType?: string; universeIds?: number[]; enabledUniverseIds?: number[] } | null;
};

const posId = (v: unknown): number | null => {
  const n = typeof v === "string" && /^\d{1,20}$/.test(v) ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

// ── Price floor ───────────────────────────────────────────────────────────────
/** Query string for `itemconfiguration.roblox.com/v1/items/price-floor`, or null when the item has no type to ask about. */
export function priceFloorQuery(d: Details, isBundlePage: boolean): string | null {
  const tax = (n: string) => !!d.taxonomy?.some((t) => t.taxonomyName === n);
  const fullMask = tax("Full Masks");
  let kind = isBundlePage ? d.bundleType : d.assetType;
  if (tax("Heads")) kind = 2;
  if (!kind && !fullMask) return null;
  const collectible = d.itemRestrictions?.includes("Collectible") ? 1 : 2;
  let q = `collectibleItemType=${collectible}&creationType=1&isPbr=${!!d.isPBR}&isBodysuit=${tax("Bodysuit")}`;
  q += fullMask ? "&categoryId=full_mask%7Cm4.1fullmask_20260224%7C6" : `&${isBundlePage ? "bundleType" : "assetType"}=${kind}`;
  return q;
}

export type FloorStatus = { status: "above" | "at" | "below"; diff: number };
/** Where a price sits against the floor. `at` means the item sells exactly at the floor. */
export function floorStatus(price: number, floor: number): FloorStatus {
  const diff = price - floor;
  return { status: diff > 0 ? "above" : diff < 0 ? "below" : "at", diff: Math.abs(diff) };
}

// ── Fee ───────────────────────────────────────────────────────────────────────
/** What the seller keeps of `price` after the 30% marketplace fee (floored, as Roblox does) and the fee itself. */
export function afterFee(price: number): { receive: number; fee: number } {
  const p = Math.max(0, Math.floor(price));
  const receive = robuxAfterTax(p);
  return { receive, fee: p - receive };
}

/** Parse a user-typed price ("1,584", " 50 ") to a non-negative integer, or null. */
export function parsePrice(s: string): number | null {
  const t = s.replace(/[,\s_]/g, "");
  if (!/^\d{1,10}$/.test(t)) return null;
  return Number(t);
}

/** Price the item is on offer at right now (lowest of sale/resale), or null. */
export function listedPrice(d: Details): number | null {
  if (num(d.lowestPrice)) return d.lowestPrice;
  if (num(d.price)) return d.price;
  return null;
}
/** Price used by the recently-viewed list (null = off sale). */
export function currentPrice(d: Details): number | null {
  if (d.priceStatus === "Off Sale") return null;
  return listedPrice(d);
}

// ── Owned since / last equipped (avatar-inventory pages) ──────────────────────
export type InvItem = { itemId: number; acquisitionTime?: string; lastEquipTime?: string };
export type OwnedInfo = { acquired?: string; lastEquipped?: string };

export function findInInventory(items: InvItem[] | undefined, assetId: number): InvItem | null {
  return items?.find((i) => i.itemId === assetId) ?? null;
}
export function mergeOwned(...found: (InvItem | null)[]): OwnedInfo {
  const out: OwnedInfo = {};
  for (const f of found) {
    if (!f) continue;
    out.acquired ??= f.acquisitionTime || undefined;
    out.lastEquipped ??= f.lastEquipTime || undefined;
  }
  return out;
}

const UNITS: [number, string][] = [[365 * 86400, "year"], [30 * 86400, "month"], [86400, "day"], [3600, "hour"], [60, "minute"]];
export function agoText(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "unknown";
  const s = Math.max(0, Math.floor((now - t) / 1000));
  for (const [sec, name] of UNITS) {
    if (s >= sec) { const n = Math.floor(s / sec); return `${n} ${name}${n === 1 ? "" : "s"} ago`; }
  }
  return "just now";
}

// ── Bundles an asset comes in ─────────────────────────────────────────────────
export type BundleRef = { id: number; name: string; count: number; price: number | null };
type RawBundle = { id: number; name: string; items?: unknown[]; product?: { priceInRobux?: number | null; isForSale?: boolean } | null };
export function normalizeBundles(raw: { data?: RawBundle[] } | null | undefined): BundleRef[] {
  return (raw?.data ?? [])
    .filter((b) => b && num(b.id) && typeof b.name === "string")
    .map((b) => ({
      id: b.id, name: b.name, count: b.items?.length ?? 0,
      price: b.product?.isForSale !== false && num(b.product?.priceInRobux) ? b.product!.priceInRobux! : null,
    }));
}

// ── Recently viewed (local only) ─────────────────────────────────────────────
export const RECENT_MAX = 30;
/** price: number = last known, null = was off sale, undefined = never looked up yet. */
export type Recent = { id: number; type: ItemType; name: string; price?: number | null; at: number };

export function sanitizeRecent(raw: unknown): Recent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is Recent => !!e && num(e.id) && (e.type === "Asset" || e.type === "Bundle") && typeof e.name === "string" && num(e.at))
    .map((e) => ({ id: e.id, type: e.type, name: e.name.slice(0, 120), price: num(e.price) ? e.price : e.price === null ? null : undefined, at: e.at }))
    .slice(0, RECENT_MAX);
}
/** Newest first, one entry per item, capped. */
export function pushRecent(list: Recent[], e: Recent, max = RECENT_MAX): Recent[] {
  return [e, ...list.filter((x) => !(x.id === e.id && x.type === e.type))].slice(0, max);
}
export const removeRecent = (list: Recent[], id: number, type: ItemType): Recent[] => list.filter((x) => !(x.id === id && x.type === type));

export type PriceChange = { kind: "same" | "cheaper" | "pricier" | "offSale" | "backOnSale"; diff: number };
/** `saved` = price when you last looked, `now` = price today (null = off sale). */
export function priceChange(saved: number | null, now: number | null): PriceChange {
  if (saved === null && now !== null) return { kind: "backOnSale", diff: 0 };
  if (saved !== null && now === null) return { kind: "offSale", diff: 0 };
  if (saved === null || now === null || saved === now) return { kind: "same", diff: 0 };
  return { kind: now < saved ? "cheaper" : "pricier", diff: Math.abs(now - saved) };
}

// ── Moved from shared/btrextras.ts (catalog cards, File row, Updated / Sales rows) ─────────────────────────────
export type ItemRef = { type: "Asset" | "Bundle"; id: number };

/** /catalog/N/... or /bundles/N/... (optionally under a /xx/ or /xx-yy/ locale prefix, absolute or relative) -> the item. */
export function cardItem(href: string | null | undefined): ItemRef | null {
  if (!href) return null;
  let path = href;
  try { path = new URL(href, "https://www.roblox.com").pathname; } catch { return null; }
  const m = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(catalog|bundles)\/(\d{1,20})(?:\/|$)/i.exec(path);
  const id = m ? posId(m[2]) : null;
  return m && id ? { type: m[1].toLowerCase() === "bundles" ? "Bundle" : "Asset", id } : null;
}
export const itemKey = (r: ItemRef) => `${r.type}:${r.id}`;

/** Ownership flags from a catalog `items/details` batch reply, when Roblox includes them (a boolean `owned` per row).
 *  null when the reply carries no such flag at all (then the caller asks per item). */
export function ownedFromBatch(json: unknown): Map<string, boolean> | null {
  const rows = (json as { data?: unknown })?.data;
  if (!Array.isArray(rows)) return null;
  const out = new Map<string, boolean>();
  for (const r of rows as Record<string, unknown>[]) {
    const id = posId(r?.id);
    if (!id || typeof r?.owned !== "boolean") continue;
    out.set(itemKey({ type: r.itemType === "Bundle" ? "Bundle" : "Asset", id }), r.owned);
  }
  return out.size ? out : null;
}

/** The per-tab owned cache: { uid, at, v: { "Asset:1": true } }. Entries older than `ttl` or for another account are dropped. */
export type OwnedCache = { uid: number; at: number; v: Record<string, boolean> };
export function readOwnedCache(raw: string | null, uid: number, now: number, ttl = 10 * 60_000): Record<string, boolean> {
  try {
    const c = JSON.parse(raw ?? "null") as OwnedCache | null;
    if (!c || c.uid !== uid || typeof c.at !== "number" || now - c.at > ttl || now < c.at || typeof c.v !== "object" || !c.v) return {};
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(c.v)) if (/^(Asset|Bundle):\d{1,20}$/.test(k) && typeof v === "boolean") out[k] = v;
    return out;
  } catch { return {}; }
}
export function writeOwnedCache(prev: Record<string, boolean>, add: Map<string, boolean>, uid: number, now: number, cap = 2000): string {
  const v: Record<string, boolean> = { ...prev };
  for (const [k, b] of add) v[k] = b;
  const keys = Object.keys(v);
  for (const k of keys.slice(0, Math.max(0, keys.length - cap))) delete v[k]; // keep the newest `cap`
  return JSON.stringify({ uid, at: now, v } satisfies OwnedCache);
}

/** Asset types that are files a person can open in Studio (models, accessories, clothing templates, animations...).
 *  Left out: images, audio, meshes, places, badges, passes, videos, font families and other non-model types. */
const NOT_MODEL = new Set([1, 3, 4, 9, 16, 21, 34, 39, 40, 62, 63, 73, 74, 75, 76, 77, 78, 79]);
export const isModelType = (assetTypeId: number) => Number.isSafeInteger(assetTypeId) && assetTypeId > 0 && !NOT_MODEL.has(assetTypeId);

/** assetdelivery link that downloads the asset file (Roblox's own download route, the session cookie decides access). */
export function downloadUrl(id: number, version?: number): string {
  return `https://assetdelivery.roblox.com/v1/asset/?id=${id}${version && version > 0 ? `&version=${version}` : ""}`;
}
/** Suggested file name: the item name made safe + .rbxm (binary) or .rbxmx (XML). */
export function fileName(name: string, id: number, xml: boolean): string {
  const base = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || `asset-${id}`;
  return `${base}.${xml ? "rbxmx" : "rbxm"}`;
}

export type Version = { n: number; created: string; published: boolean | null };
/** develop.roblox.com/v1/assets/{id}/saved-versions rows, read tolerantly (field casing has changed over the years). */
export function parseVersions(json: unknown): { list: Version[]; next: string | null } {
  const o = json as { data?: unknown; nextPageCursor?: unknown };
  const list: Version[] = [];
  if (Array.isArray(o?.data)) for (const r of o.data as Record<string, unknown>[]) {
    const n = posId(r?.assetVersionNumber ?? r?.AssetVersionNumber ?? r?.versionNumber);
    if (!n) continue;
    const created = String(r?.created ?? r?.Created ?? "");
    const pub = r?.isPublished ?? r?.IsPublished;
    list.push({ n, created: isNaN(Date.parse(created)) ? "" : created, published: typeof pub === "boolean" ? pub : null });
  }
  list.sort((a, b) => b.n - a.n);
  return { list, next: typeof o?.nextPageCursor === "string" && o.nextPageCursor ? o.nextPageCursor : null };
}

/** economy v2 asset details -> the bits the item page adds: updated date and sales (when Roblox reports any). */
export function assetFacts(json: unknown): { updated: string | null; created: string | null; sales: number | null; typeId: number | null } {
  const o = (json ?? {}) as Record<string, unknown>;
  const date = (v: unknown) => (typeof v === "string" && !isNaN(Date.parse(v)) ? v : null);
  const sales = typeof o.Sales === "number" && Number.isSafeInteger(o.Sales) && o.Sales > 0 ? o.Sales : null;
  return { updated: date(o.Updated), created: date(o.Created), sales, typeId: posId(o.AssetTypeId) };
}

/** Updated differs from Created by more than a minute (otherwise "Updated" says nothing new). */
export const wasUpdated = (created: string | null, updated: string | null) =>
  !!updated && (!created || Math.abs(Date.parse(updated) - Date.parse(created)) > 60_000);

// ── WP2 additions: sale timer, owned price, stock, friends, sold-in, RAP tip ─────────────────────────────────────
const LIMITED_RESTRICTIONS = new Set(["Limited", "LimitedUnique", "Collectible"]);
export const isLimitedItem = (d?: { itemRestrictions?: string[] } | null) => !!d?.itemRestrictions?.some((r) => LIMITED_RESTRICTIONS.has(r));

/** "3d 4h", "5h 12m", "9m", "under a minute". Two units at most. */
export function remainingText(ms: number): string {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 1) return "under a minute";
  const d = Math.floor(m / 1440), hr = Math.floor((m % 1440) / 60), mn = m % 60;
  if (d) return `${d}d ${hr}h`;
  if (hr) return `${hr}h ${mn}m`;
  return `${mn}m`;
}

export type SaleTimer = { at: string; ms: number; text: string };
/** Limited-time items carry a hidden sale end (`offSaleDeadline`). Only a deadline still ahead of us counts. */
export function saleTimer(d: Pick<Details, "offSaleDeadline">, now = Date.now()): SaleTimer | null {
  const at = d.offSaleDeadline;
  if (typeof at !== "string") return null;
  const t = Date.parse(at);
  if (!Number.isFinite(t) || t <= now) return null;
  return { at, ms: t - now, text: remainingText(t - now) };
}

/** Roblox hides the price of an item you own. The price it is on sale at now, or null when it is off sale or has none. */
export function ownedPrice(d: Details): number | null {
  if (!d.owned || d.isOffSale || d.priceStatus === "Off Sale") return null;
  return listedPrice(d);
}

export type Left = { left: number; total: number };
/** "12 left": only for limited items that report both a stock and a total. */
export function leftCount(d: Pick<Details, "itemRestrictions" | "unitsAvailableForConsumption" | "totalQuantity">): Left | null {
  if (!isLimitedItem(d)) return null;
  const left = d.unitsAvailableForConsumption, total = d.totalQuantity;
  if (!num(left) || !num(total) || total <= 0 || left < 0 || left > total) return null;
  return { left, total };
}
export const leftText = (l: Left) => (l.left === 0 ? "Sold out" : `${l.left.toLocaleString("en-US")} left`);

/** Catalog `items/details` batch rows -> stock per item key (only limited items that report one). */
export function leftFromBatch(json: unknown): Map<string, Left> {
  const out = new Map<string, Left>();
  const rows = (json as { data?: unknown })?.data;
  if (!Array.isArray(rows)) return out;
  for (const r of rows as (Record<string, unknown> & Details)[]) {
    const id = posId(r?.id), l = id ? leftCount(r) : null;
    if (id && l) out.set(itemKey({ type: r.itemType === "Bundle" ? "Bundle" : "Asset", id }), l);
  }
  return out;
}

/** What the new RAP could be after someone buys at `price`.
 *  ESTIMATE: Roblox does not publish its RAP rule. Community write-ups describe a moving average that moves about a tenth of the way
 *  towards each sale price; RAP_STEP is that guess, kept in one place so it is easy to change. */
export const RAP_STEP = 0.1;
export function rapAfter(rap: number, price: number): number | null {
  if (!num(rap) || !num(price) || rap <= 0 || price <= 0) return null;
  return Math.round(rap + (price - rap) * RAP_STEP);
}

/** Universe ids the item can be bought in, from `saleLocation` (catalog details or marketplace-items details). Deduped, capped. */
export function soldInUniverses(d: { saleLocation?: { universeIds?: unknown; enabledUniverseIds?: unknown } | null } | null | undefined, cap = 8): number[] {
  const out: number[] = [];
  for (const list of [d?.saleLocation?.enabledUniverseIds, d?.saleLocation?.universeIds]) {
    if (!Array.isArray(list)) continue;
    for (const v of list) { const id = posId(v); if (id && !out.includes(id)) out.push(id); }
  }
  return out.slice(0, cap);
}
/** `games.roblox.com/v1/games?universeIds=` rows -> name + page for each, in the order asked. */
export function parseGames(json: unknown, order: number[]): { id: number; name: string; placeId: number }[] {
  const rows = new Map<number, { id: number; name: string; placeId: number }>();
  const data = (json as { data?: unknown })?.data;
  if (Array.isArray(data)) for (const r of data as Record<string, unknown>[]) {
    const id = posId(r?.id), placeId = posId(r?.rootPlaceId);
    if (id && placeId && typeof r.name === "string" && r.name) rows.set(id, { id, name: r.name.slice(0, 80), placeId });
  }
  return order.map((i) => rows.get(i)).filter((x): x is { id: number; name: string; placeId: number } => !!x);
}

// ── Friends who own this ─────────────────────────────────────────────────────
export const FRIEND_CHECK_CAP = 100; // is-owned calls per item page, at most
export type FriendOwners = { owners: { id: number; name: string }[]; checked: number; total: number; stopped?: boolean };
/** The friends to ask about: the first `cap` (Roblox lists the most recently active first). */
export const pickFriends = <T>(friends: T[], cap = FRIEND_CHECK_CAP): T[] => friends.slice(0, cap);
/** "3 friends own this" / "1 friend owns this" / "No friend owns this". */
export function friendsOwnText(n: number): string {
  return n <= 0 ? "No friend owns this" : n === 1 ? "1 friend owns this" : `${n.toLocaleString("en-US")} friends own this`;
}
/** Small line under the count: up to three names, then how many friends could be checked (and a note when Roblox slowed the check down). */
export function friendsOwnSub(f: FriendOwners): string {
  const names = f.owners.slice(0, 3).map((o) => o.name).join(", ");
  const more = f.owners.length > 3 ? ` and ${f.owners.length - 3} more` : "";
  const partial = f.checked < f.total ? `Checked ${f.checked} of ${f.total} friends (private inventories cannot be seen).` : "";
  const slow = f.stopped ? "Roblox asked us to slow down, so the rest were not checked." : "";
  return [names ? `${names}${more}.` : "", partial, slow].filter(Boolean).join(" ");
}

/** Tab cache for the friend lookups: one entry per item key, per account, each valid for 10 minutes from its own lookup. */
export type FriendsCache = { uid: number; v: Record<string, FriendOwners & { at: number }> };
const FRIEND_TTL = 10 * 60_000;
const parseFriendsCache = (raw: string | null, uid: number): FriendsCache["v"] => {
  try {
    const c = JSON.parse(raw ?? "null") as FriendsCache | null;
    return c && c.uid === uid && c.v && typeof c.v === "object" ? c.v : {};
  } catch { return {}; }
};
export function readFriendsCache(raw: string | null, uid: number, key: string, now: number): FriendOwners | null {
  const e = parseFriendsCache(raw, uid)[key];
  if (!e || !num(e.at) || now - e.at > FRIEND_TTL || now < e.at || !Array.isArray(e.owners) || !num(e.checked) || !num(e.total)) return null;
  return { owners: e.owners.filter((o) => o && posId(o.id) && typeof o.name === "string").slice(0, 200), checked: e.checked, total: e.total };
}
export function writeFriendsCache(raw: string | null, uid: number, key: string, val: FriendOwners, now: number, cap = 40): string {
  const v = { ...parseFriendsCache(raw, uid) };
  delete v[key];
  v[key] = { ...val, at: now };
  const keys = Object.keys(v);
  for (const k of keys.slice(0, Math.max(0, keys.length - cap))) delete v[k]; // oldest first
  return JSON.stringify({ uid, v } satisfies FriendsCache);
}
