// Adapted from RoValra (GPL-3.0) content/features/catalog/{pricefloor,ownedSince,lastEquipped,recentlyViewed}.js @284a706 and src/content/features/sitewide/PreviousPrice.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Everything the item pages work out from Roblox's answers. Pure: no page, no requests, no storage.

import { grouped } from "../../core/whole";
export type ItemType = "Asset" | "Bundle";
export type ItemRef = { readonly type: ItemType; readonly id: number };
export const itemKey = (r: ItemRef): string => `${r.type}:${r.id}`;

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" ? v as Raw : {});
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** A Roblox id, given as a number or as digits. */
export const posId = (v: unknown): number | null => {
  const n = typeof v === "string" && /^\d{1,20}$/.test(v) ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/** /catalog/N/... or /bundles/N/..., absolute or relative, with or without a language in front. */
export function cardItem(href: string | null | undefined): ItemRef | null {
  if (!href) return null;
  let path: string;
  try { path = new URL(href, "https://www.roblox.com").pathname; } catch { return null; }
  const m = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(catalog|bundles)\/(\d{1,20})(?:\/|$)/i.exec(path), id = posId(m?.[2]);
  return m && id ? { type: m[1]!.toLowerCase() === "bundles" ? "Bundle" : "Asset", id } : null;
}
export const parseItemPath = (path: string): ItemRef | null => cardItem(path);

const slug = (s: string) => encodeURIComponent(s.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "item");
export const itemHref = (r: ItemRef, name: string): string => `/${r.type === "Bundle" ? "bundles" : "catalog"}/${r.id}/${slug(name)}`;
export const gameHref = (placeId: number, name: string): string => `/games/${placeId}/${slug(name)}`;
export const robux = (n: number): string => `R$ ${grouped(Math.round(n))}`;

// ── the item's details ──
/** The part of `catalog/v1/catalog/items/{id}/details` (and of the batch answer) we use. Roblox leaves out what does not apply. */
export type ItemDetails = {
  id?: number; itemType?: string; name?: string; assetType?: number; bundleType?: number;
  taxonomy?: { taxonomyName: string }[]; isPBR?: boolean; itemRestrictions?: string[];
  price?: number | null; lowestPrice?: number | null; lowestResalePrice?: number | null;
  priceStatus?: string; isOffSale?: boolean; owned?: boolean;
  bundledItems?: { id: number; type: string; name?: string; assetType?: number }[];
  offSaleDeadline?: string | null; unitsAvailableForConsumption?: number | null; totalQuantity?: number | null;
  collectibleItemId?: string | null; saleLocation?: { universeIds?: unknown; enabledUniverseIds?: unknown; saleLocationType?: unknown } | null; saleLocationType?: unknown;
};
/** Checks one item of an answer. null: not an item, or a field we count on has another shape. Never a half-read item with a wrong price. */
export function parseDetails(json: unknown): (ItemDetails & { id: number }) | null {
  const o = obj(json), id = posId(o.id);
  if (!id) return null;
  for (const k of ["price", "lowestPrice", "lowestResalePrice"]) if (o[k] != null && !(num(o[k]) && o[k] >= 0)) return null;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : undefined);
  return { ...(o as ItemDetails), id,
    name: typeof o.name === "string" ? o.name : undefined,
    itemRestrictions: Array.isArray(o.itemRestrictions) ? o.itemRestrictions.filter((x) => typeof x === "string") : undefined,
    taxonomy: list(o.taxonomy) as ItemDetails["taxonomy"], bundledItems: list(o.bundledItems) as ItemDetails["bundledItems"],
    owned: o.owned === true, collectibleItemId: typeof o.collectibleItemId === "string" && /^[\w-]{8,64}$/.test(o.collectibleItemId) ? o.collectibleItemId : null };
}
export const oneItem = (json: unknown): ItemDetails & { id: number } => { const d = parseDetails(json); if (!d) throw new Error("not an item"); return d; };
export const manyItems = (json: unknown): Map<string, ItemDetails> => {
  const rows = obj(json).data;
  if (!Array.isArray(rows)) throw new Error("not a list of items");
  return new Map(rows.map(parseDetails).filter((d) => !!d).map((d) => [itemKey({ type: d.itemType === "Bundle" ? "Bundle" : "Asset", id: d.id }), d]));
};

const LIMITED = new Set(["Limited", "LimitedUnique", "Collectible"]);
export const isLimitedItem = (d?: Pick<ItemDetails, "itemRestrictions"> | null): boolean => !!d?.itemRestrictions?.some((r) => LIMITED.has(r));
export const offSale = (d: ItemDetails): boolean => !!d.isOffSale || d.priceStatus === "Off Sale";

// ── prices ──
/** What the seller keeps of `price` after the 30% fee, rounded down like Roblox does, and the fee itself. */
export function afterFee(price: number): { receive: number; fee: number } {
  const p = Math.max(0, Math.floor(price)), receive = Math.floor((p * 70) / 100); // p * 0.7 is one short for 90 and 142 others below 10,000
  return { receive, fee: p - receive };
}
/** A typed price ("1,584", " 50 ") as a whole number, or null. */
export function parsePrice(s: string): number | null {
  const t = s.replace(/[,\s_]/g, "");
  return /^\d{1,10}$/.test(t) ? Number(t) : null;
}
/** What the item is on offer for: the lowest of sale and resale. */
export const listedPrice = (d: ItemDetails): number | null => (num(d.lowestPrice) ? d.lowestPrice : num(d.price) ? d.price : null);
/** null: off sale. */
export const currentPrice = (d: ItemDetails): number | null => (offSale(d) ? null : listedPrice(d));
/** Roblox hides the price of an item you own. null: not owned, off sale, or no price. */
export const ownedPrice = (d: ItemDetails): number | null => (!d.owned || offSale(d) ? null : listedPrice(d));
/** What an off-sale item was sold for. null: it is on sale, or Roblox doesn't say: 0 and 1 stand on many retired items and mean nothing. */
export const wasPrice = (d: ItemDetails): number | null => (offSale(d) && num(d.price) && d.price > 1 ? d.price : null);
/** The day an off-sale item left the shop, when Roblox says. Not a day that is still ahead, and not its "no date" years. */
export function lastOnSale(d: Pick<ItemDetails, "offSaleDeadline">, now = Date.now()): number | null {
  const t = typeof d.offSaleDeadline === "string" ? Date.parse(d.offSaleDeadline) : NaN;
  return t <= now && t > Date.UTC(2006, 0) ? t : null;
}
/** The cheapest copy for sale by another player. */
export const resalePrice = (d: ItemDetails): number | null => (num(d.lowestResalePrice) && d.lowestResalePrice > 0 ? d.lowestResalePrice : null);

/** The prices a seller could get, for "You receive". A resale price has its own box, so it is not listed here. */
export function feeRows(d: ItemDetails): { label: "Price" | "Sale price"; price: number }[] {
  const resale = resalePrice(d), listed = listedPrice(d), rows: { label: "Price" | "Sale price"; price: number }[] = [];
  if (resale === null && listed !== null && listed > 0 && !offSale(d)) rows.push({ label: "Price", price: listed });
  if (num(d.price) && d.price > 0 && !offSale(d) && d.price !== resale && !rows.some((r) => r.price === d.price)) rows.push({ label: "Sale price", price: d.price });
  return rows;
}

/** The question for `itemconfiguration/v1/items/price-floor`, or null when the item has no type to ask about. */
export function priceFloorQuery(d: ItemDetails, isBundle: boolean): string | null {
  const tax = (n: string) => !!d.taxonomy?.some((t) => t.taxonomyName === n), mask = tax("Full Masks");
  const kind = tax("Heads") ? 2 : isBundle ? d.bundleType : d.assetType;
  if (!kind && !mask) return null;
  return `collectibleItemType=${d.itemRestrictions?.includes("Collectible") ? 1 : 2}&creationType=1&isPbr=${!!d.isPBR}&isBodysuit=${tax("Bodysuit")}`
    + (mask ? "&categoryId=full_mask%7Cm4.1fullmask_20260224%7C6" : `&${isBundle ? "bundleType" : "assetType"}=${kind}`);
}
export const parseFloor = (json: unknown): number => { const f = obj(json).priceFloor; if (!num(f) || f < 0) throw new Error("no price floor"); return f; };
/** "at": the item sells exactly at the floor. */
export function floorStatus(price: number, floor: number): { status: "above" | "at" | "below"; diff: number } {
  const diff = price - floor;
  return { status: diff > 0 ? "above" : diff < 0 ? "below" : "at", diff: Math.abs(diff) };
}

/** What RAP could become after someone buys at `price`. A guess: Roblox does not publish its rule. Players who measured it describe a moving
 *  average that goes about a tenth of the way to each sale price. */
export const RAP_STEP = 0.1;
export function rapAfter(rap: number, price: number): number | null {
  return num(rap) && num(price) && rap > 0 && price > 0 ? Math.round(rap + (price - rap) * RAP_STEP) : null;
}

// ── time ──
const UNITS: readonly [number, string][] = [[31_536_000, "year"], [2_592_000, "month"], [86_400, "day"], [3_600, "hour"], [60, "minute"]];
export function agoText(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "unknown";
  const s = Math.max(0, Math.floor((now - t) / 1000));
  for (const [sec, name] of UNITS) if (s >= sec) { const n = Math.floor(s / sec); return `${n} ${name}${n === 1 ? "" : "s"} ago`; }
  return "just now";
}
/** "3d 4h", "5h 12m", "9m", "under a minute". */
export function remainingText(ms: number): string {
  const m = Math.floor(Math.max(0, ms) / 60_000), d = Math.floor(m / 1440), hr = Math.floor((m % 1440) / 60);
  return m < 1 ? "under a minute" : d ? `${d}d ${hr}h` : hr ? `${hr}h ${m % 60}m` : `${m % 60}m`;
}
/** The end of a limited-time sale, which Roblox does not show. Only one that is still ahead counts. */
export function saleTimer(d: Pick<ItemDetails, "offSaleDeadline">, now = Date.now()): { at: string; ms: number; text: string } | null {
  const at = d.offSaleDeadline, t = typeof at === "string" ? Date.parse(at) : NaN;
  return Number.isFinite(t) && t > now ? { at: at!, ms: t - now, text: remainingText(t - now) } : null;
}
export const fullDate = (iso: string): string => new Date(iso).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });

// ── owned since, last equipped ──
export type InvItem = { itemId: number; acquisitionTime?: string; lastEquipTime?: string };
export type OwnedInfo = { acquired?: string; lastEquipped?: string };
export function parseInventoryPage(json: unknown): { items: InvItem[]; next: string } {
  const o = obj(json);
  if (!Array.isArray(o.avatarInventoryItems)) throw new Error("not an inventory page"); // an answer we can't read is not an empty inventory
  const time = (v: unknown) => (typeof v === "string" && !isNaN(Date.parse(v)) ? v : undefined);
  return { next: typeof o.nextPageToken === "string" ? o.nextPageToken : "",
    items: o.avatarInventoryItems.map(obj).flatMap((r) => { const itemId = posId(r.itemId); return itemId ? [{ itemId, acquisitionTime: time(r.acquisitionTime), lastEquipTime: time(r.lastEquipTime) }] : []; }) };
}
export const findInInventory = (items: readonly InvItem[] | undefined, id: number): InvItem | null => items?.find((i) => i.itemId === id) ?? null;
export function mergeOwned(...found: (InvItem | null)[]): OwnedInfo {
  const out: OwnedInfo = {};
  for (const f of found) {
    if (!f) continue;
    out.acquired ??= f.acquisitionTime || undefined;
    out.lastEquipped ??= f.lastEquipTime || undefined;
  }
  return out;
}

// ── bundles ──
export type BundleRef = { id: number; name: string; count: number; price: number | null };
export function normalizeBundles(raw: unknown): BundleRef[] {
  const rows = obj(raw).data;
  return (Array.isArray(rows) ? rows : []).map(obj).filter((b) => num(b.id) && typeof b.name === "string").map((b) => {
    const p = obj(b.product);
    return { id: b.id as number, name: b.name as string, count: Array.isArray(b.items) ? b.items.length : 0, price: p.isForSale !== false && num(p.priceInRobux) ? p.priceInRobux : null };
  });
}

// ── games that sell the item ──
export function soldInUniverses(d: { saleLocation?: ItemDetails["saleLocation"] } | null | undefined, cap = 8): number[] {
  const ids = [d?.saleLocation?.enabledUniverseIds, d?.saleLocation?.universeIds].flatMap((l) => (Array.isArray(l) ? l.map(posId) : []));
  return [...new Set(ids.filter((x) => x !== null))].slice(0, cap);
}
export type GameRef = { id: number; name: string; placeId: number };
/** In the order asked; games without a name or a page are left out. */
export function parseGames(json: unknown, order: readonly number[]): GameRef[] {
  const data = obj(json).data, rows = new Map<number, GameRef>();
  if (Array.isArray(data)) for (const r of data.map(obj)) {
    const id = posId(r.id), placeId = posId(r.rootPlaceId);
    if (id && placeId && typeof r.name === "string" && r.name) rows.set(id, { id, name: r.name.slice(0, 80), placeId });
  }
  return order.map((i) => rows.get(i)).filter((x) => !!x);
}

// ── Roblox's own info rows, versions ──
export type Facts = { updated: string | null; created: string | null; sales: number | null; typeId: number | null };
export function assetFacts(json: unknown): Facts {
  const o = obj(json), date = (v: unknown) => (typeof v === "string" && !isNaN(Date.parse(v)) ? v : null);
  return { updated: date(o.Updated), created: date(o.Created), sales: num(o.Sales) && Number.isSafeInteger(o.Sales) && o.Sales > 0 ? o.Sales : null, typeId: posId(o.AssetTypeId) };
}
export type Creator = { id: number; type: string } | null;
export function assetCreator(json: unknown): Creator {
  const c = obj(obj(json).Creator), id = posId(c.CreatorTargetId ?? c.Id);
  return id ? { id, type: String(c.CreatorType ?? "") } : null;
}
/** More than a minute between the two, otherwise "Updated" says nothing new. */
export const wasUpdated = (created: string | null, updated: string | null): boolean => !!updated && (!created || Math.abs(Date.parse(updated) - Date.parse(created)) > 60_000);

/** Owner and admin ranks of a community may see an asset's versions. */
export function mayEdit(creator: Creator, me: number | null, roles: unknown): boolean {
  if (!creator || !me) return false;
  if (creator.type === "User") return creator.id === me;
  const rows = obj(roles).data;
  return creator.type === "Group" && Array.isArray(rows) && rows.map(obj).some((r) => obj(r.group).id === creator.id && Number(obj(r.role).rank ?? 0) >= 254);
}
export type Version = { n: number; created: string; published: boolean | null };
/** Field names in this answer have changed over the years, so several are read. */
export function parseVersions(json: unknown): { list: Version[]; next: string | null } {
  const o = obj(json), list = (Array.isArray(o.data) ? o.data.map(obj) : []).flatMap((r): Version[] => {
    const n = posId(r.assetVersionNumber ?? r.AssetVersionNumber ?? r.versionNumber), created = String(r.created ?? r.Created ?? ""), pub = r.isPublished ?? r.IsPublished;
    return n ? [{ n, created: isNaN(Date.parse(created)) ? "" : created, published: typeof pub === "boolean" ? pub : null }] : [];
  });
  return { list: list.sort((a, b) => b.n - a.n), next: typeof o.nextPageCursor === "string" && o.nextPageCursor ? o.nextPageCursor : null };
}
