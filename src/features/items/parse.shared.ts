// What the item pages work out from Roblox's answers: which item a link is, what it costs, what a seller keeps, dates, bundles, versions.
// No page, no request. An answer that can't be read is never a price, and never "nothing".
import { many } from "../../core/format";

type Row = Record<string, unknown>;
const row = (v: unknown): Row | null => (typeof v !== "object" || Array.isArray(v) ? null : v as Row | null);
const list = (v: unknown): unknown[] | undefined => (Array.isArray(v) ? v : undefined);
const rows = (v: unknown): Row[] => list(v)?.map(row).filter((r) => r !== null) ?? [];
const words = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
/** Roblox's date text, when it is a date. */
const day = (v: unknown): string | undefined => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : undefined);
const amount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

// ── items and links ──
export type ItemType = "Asset" | "Bundle";
export type ItemRef = { readonly type: ItemType; readonly id: number };
/** Also the key in saved lists: it never changes. */
export const itemKey = (r: ItemRef): string => `${r.type}:${r.id}`;
/** An id as a number, or as a text of digits only. */
export function posId(v: unknown): number | null {
  if (typeof v === "string") return /^\d{1,20}$/.test(v) ? posId(+v) : null;
  return Number.isSafeInteger(v) && v as number > 0 ? v as number : null;
}
const PAGES = new Map<string, ItemType>([["catalog", "Asset"], ["bundles", "Bundle"]]);
/** Reads a path step by step: maybe a language ("de", "pt-br"), then the kind of page, then the id. What follows is only for people. */
export function parseItemPath(path: string): ItemRef | null {
  const [before, ...steps] = path.split("/");
  if (/^[a-z]{2}(-[a-z]{2,4})?$/i.test(steps[0] ?? "")) steps.shift();
  const type = PAGES.get((steps[0] ?? "").toLowerCase()), id = posId(steps[1]);
  return before === "" && type && id ? { type, id } : null;
}
export const cardItem = (href: string | null | undefined): ItemRef | null => parseItemPath(/^(?:(?:https?:)?\/\/[^/?#]*)?([^?#]*)/i.exec(href ?? "")?.[1] ?? "");
/** Roblox ignores it, but it must not be empty. */
const slug = (name: string): string => name.match(/\w+/g)?.join("-") ?? "unnamed";
export const itemHref = (r: ItemRef, name: string): string => `/${r.type === "Bundle" ? "bundles" : "catalog"}/${r.id}/${slug(name)}`;
export const gameHref = (placeId: number, name: string): string => `/games/${placeId}/${slug(name)}`;

// ── details ──
export type ItemDetails = {
  id?: number; itemType?: string; name?: string; assetType?: number; bundleType?: number; taxonomy?: { taxonomyName: string }[]; isPBR?: boolean; itemRestrictions?: string[];
  price?: number | null; lowestPrice?: number | null; lowestResalePrice?: number | null; priceStatus?: string; isOffSale?: boolean; owned?: boolean;
  bundledItems?: { id: number; type: string; name?: string; assetType?: number }[];
  offSaleDeadline?: string | null; unitsAvailableForConsumption?: number | null; totalQuantity?: number | null; collectibleItemId?: string | null;
  saleLocation?: { universeIds?: number[]; enabledUniverseIds?: number[]; saleLocationType?: string } | null; saleLocationType?: string; byRoblox?: boolean;
};
const ids = (v: unknown): number[] | undefined => list(v)?.flatMap((x) => posId(x) ?? []);
const said = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
/** A missing price is fine; one that can't be read refuses the whole item. */
export function parseDetails(json: unknown): (ItemDetails & { id: number }) | null {
  const o = row(json), id = posId(o?.["id"]);
  if (!o || !id) return null;
  const { price = null, lowestPrice = null, lowestResalePrice = null, unitsAvailableForConsumption: units, totalQuantity: total, collectibleItemId: cid } = o;
  if (![price, lowestPrice, lowestResalePrice].every((p) => p === null || amount(p))) return null;
  const place = row(o["saleLocation"]);
  return {
    id, itemType: said(o["itemType"]), name: said(o["name"]), assetType: posId(o["assetType"]) ?? undefined, bundleType: posId(o["bundleType"]) ?? undefined,
    taxonomy: list(o["taxonomy"]) && rows(o["taxonomy"]).flatMap((t) => { const taxonomyName = words(t["taxonomyName"]); return taxonomyName ? [{ taxonomyName }] : []; }),
    isPBR: o["isPBR"] === true, itemRestrictions: list(o["itemRestrictions"])?.filter((x) => typeof x === "string"),
    price: price as number | null, lowestPrice: lowestPrice as number | null, lowestResalePrice: lowestResalePrice as number | null, priceStatus: said(o["priceStatus"]), isOffSale: o["isOffSale"] === true, owned: o["owned"] === true,
    bundledItems: list(o["bundledItems"]) && rows(o["bundledItems"]).flatMap((i) => { const part = posId(i["id"]), type = words(i["type"]); return part && type ? [{ id: part, type, name: said(i["name"]), assetType: posId(i["assetType"]) ?? undefined }] : []; }),
    offSaleDeadline: said(o["offSaleDeadline"]) ?? null, unitsAvailableForConsumption: amount(units) ? units : null, totalQuantity: amount(total) ? total : null,
    collectibleItemId: typeof cid === "string" && /^[\w-]{8,64}$/.test(cid) ? cid : null, // it goes into an address
    saleLocation: place && { universeIds: ids(place["universeIds"]), enabledUniverseIds: ids(place["enabledUniverseIds"]), saleLocationType: said(place["saleLocationType"]) }, saleLocationType: said(o["saleLocationType"]), byRoblox: o["creatorType"] === "User" && o["creatorTargetId"] === 1,
  };
}
export function oneItem(json: unknown): ItemDetails & { id: number } {
  const d = parseDetails(json);
  if (!d) throw new Error("not an item");
  return d;
}
/** By itemKey. An answer without its list throws: it does not mean "no items". */
export function manyItems(json: unknown): Map<string, ItemDetails> {
  const sent = list(row(json)?.["data"]), byKey = new Map<string, ItemDetails>();
  if (!sent) throw new Error("catalog answer has no data list");
  for (const entry of sent) {
    const d = parseDetails(entry);
    if (d) byKey.set(itemKey({ type: d.itemType === "Bundle" ? "Bundle" : "Asset", id: d.id }), d);
  }
  return byKey;
}
export const isLimitedItem = (d?: Pick<ItemDetails, "itemRestrictions"> | null): boolean => !!d?.itemRestrictions?.some((r) => r === "Limited" || r === "LimitedUnique" || r === "Collectible");
export const offSale = (d: ItemDetails): boolean => d.isOffSale === true || d.priceStatus === "Off Sale";

// ── prices ──
/** What Roblox pays the seller of a resold Limited, in percent: 70 for its own, 50 for one the community made (its page "Marketplace fees and commissions"). */
export const resaleShare = (d: ItemDetails): number => (d.itemRestrictions?.includes("Collectible") && !d.byRoblox ? 50 : 70);
/** Whole numbers all the way: price * 0.7 is 1 too low for some prices, 90 is the first. */
export function afterFee(price: number, share: number): { receive: number; fee: number } {
  const p = Math.max(0, Math.trunc(price)), receive = Math.floor((p * share) / 100);
  return { receive, fee: p - receive };
}
export function parsePrice(s: string): number | null {
  const digits = s.replace(/[\s,_]/g, "");
  return /^\d{1,10}$/.test(digits) ? Number(digits) : null;
}
export const listedPrice = (d: ItemDetails): number | null => d.lowestPrice ?? d.price ?? null;
/** null: nobody sells it now. Roblox calls a sold-out Limited off sale also while people resell it, and gives it the price 0 when nobody does. */
export const currentPrice = (d: ItemDetails): number | null => (offSale(d) || d.priceStatus === "No Resellers" ? resalePrice(d) : listedPrice(d));
export const ownedPrice = (d: ItemDetails): number | null => (d.owned === true ? currentPrice(d) : null);
/** Roblox sends 0 when nobody sells one. */
export const resalePrice = (d: ItemDetails): number | null => d.lowestResalePrice || null;
/** Below any price creators can set today (classic clothing starts at 5): on a retired item that is a leftover, not a price somebody paid. */
const REAL_PRICE = 5;
export const wasPrice = (d: ItemDetails): number | null => (offSale(d) && d.price && d.price >= REAL_PRICE ? d.price : null);
const OPENED = Date.UTC(2006, 0, 1); // Roblox opened in 2006: an earlier date means "no date"
export function lastOnSale(d: Pick<ItemDetails, "offSaleDeadline">, now = Date.now()): number | null {
  const at = Date.parse(d.offSaleDeadline ?? "");
  return at >= OPENED && at <= now ? at : null;
}
/** null: an item without a kind has no floor to ask for. */
export function priceFloorQuery(d: ItemDetails, isBundle: boolean): string | null {
  const is = (name: string) => !!d.taxonomy?.some((t) => t.taxonomyName === name), type = is("Heads") ? 2 : isBundle ? d.bundleType : d.assetType;
  const kind = is("Full Masks") ? "categoryId=full_mask%7Cm4.1fullmask_20260224%7C6" : type ? `${isBundle ? "bundleType" : "assetType"}=${type}` : null; // the id is Roblox's own, date and all
  return kind && `collectibleItemType=${d.itemRestrictions?.includes("Collectible") ? 1 : 2}&creationType=1&isPbr=${d.isPBR === true}&isBodysuit=${is("Bodysuit")}&${kind}`;
}
export function parseFloor(json: unknown): number {
  const floor = row(json)?.["priceFloor"];
  if (!amount(floor)) throw new Error("no price floor");
  return floor;
}
export const floorStatus = (price: number, floor: number): { status: "above" | "at" | "below"; diff: number } => ({ status: price > floor ? "above" : price < floor ? "below" : "at", diff: Math.abs(price - floor) });
/** Measured by players; Roblox publishes no rule. So it is an estimate, and must be called one. */
export const RAP_STEP = 0.1;
export const rapAfter = (rap: number, price: number): number | null => (rap > 0 && price > 0 ? Math.round(rap + (price - rap) * RAP_STEP) : null);

// ── time ──
/** The same words as an item's "3 days left" in the avatar editor: hours below two days. */
export function remainingText(ms: number): string {
  const m = Math.floor(ms / 60_000), hours = Math.floor(m / 60);
  return m < 1 ? "under a minute" : hours >= 48 ? many(Math.floor(hours / 24), "day") : hours ? many(hours, "hour") : many(m, "minute");
}
export function saleTimer(d: Pick<ItemDetails, "offSaleDeadline">, now = Date.now()): { at: string; ms: number; text: string } | null {
  const at = d.offSaleDeadline ?? "", ms = Date.parse(at) - now;
  return ms > 0 ? { at, ms, text: remainingText(ms) } : null;
}

// ── inventory ──
export type InvItem = { itemId: number; acquisitionTime?: string; lastEquipTime?: string };
export type OwnedInfo = { acquired?: string; lastEquipped?: string };
export function parseInventoryPage(json: unknown): { items: InvItem[]; next: string } {
  const o = row(json);
  if (!Array.isArray(o?.["avatarInventoryItems"])) throw new Error("not an inventory");
  return { next: words(o["nextPageToken"]), items: rows(o["avatarInventoryItems"]).flatMap((r) => { const itemId = posId(r["itemId"]); return itemId ? [{ itemId, acquisitionTime: day(r["acquisitionTime"]), lastEquipTime: day(r["lastEquipTime"]) }] : []; }) };
}
export const findInInventory = (items: readonly InvItem[] | undefined, id: number): InvItem | null => items?.find((i) => i.itemId === id) ?? null;
/** The first known date of each kind wins. */
export function mergeOwned(...found: (InvItem | null)[]): OwnedInfo {
  const acquired = found.find((f) => f?.acquisitionTime)?.acquisitionTime, lastEquipped = found.find((f) => f?.lastEquipTime)?.lastEquipTime;
  return { ...(acquired ? { acquired } : {}), ...(lastEquipped ? { lastEquipped } : {}) };
}

// ── bundles, games, asset records, versions ──
export type BundleRef = { id: number; name: string; count: number; price: number | null };
export const normalizeBundles = (raw: unknown): BundleRef[] => rows(row(raw)?.["data"]).flatMap((b) => {
  const id = posId(b["id"]), name = words(b["name"]), sale = row(b["product"]), price = sale?.["priceInRobux"];
  return id && name ? [{ id, name, count: list(b["items"])?.length ?? 0, price: sale?.["isForSale"] === true && amount(price) ? price : null }] : [];
});
/** Those where it is sold right now first. 8: a line or two of links, enough to find one. */
export const soldInUniverses = (d: { saleLocation?: ItemDetails["saleLocation"] } | null | undefined, cap = 8): number[] =>
  [...new Set([...ids(d?.saleLocation?.enabledUniverseIds) ?? [], ...ids(d?.saleLocation?.universeIds) ?? []])].slice(0, cap);
export type GameRef = { id: number; name: string; placeId: number };
export function parseGames(json: unknown, order: readonly number[]): GameRef[] {
  const found = new Map(rows(row(json)?.["data"]).flatMap((g) => { const id = posId(g["id"]), placeId = posId(g["rootPlaceId"]), name = words(g["name"]).slice(0, 80); return id && placeId && name ? [[id, { id, name, placeId }] as const] : []; }));
  return order.flatMap((id) => found.get(id) ?? []);
}
export type Facts = { updated: string | null; created: string | null; sales: number | null; typeId: number | null };
export function assetFacts(json: unknown): Facts {
  const o = row(json);
  return { updated: day(o?.["Updated"]) ?? null, created: day(o?.["Created"]) ?? null, sales: posId(o?.["Sales"]), typeId: posId(o?.["AssetTypeId"]) };
}
export type Creator = { id: number; type: string } | null;
export function assetCreator(json: unknown): Creator {
  const c = row(row(json)?.["Creator"]), type = words(c?.["CreatorType"]) || "User", id = posId(c?.["CreatorTargetId"]) ?? (type === "User" ? posId(c?.["Id"]) : null); // a community's own Id is its owner's
  return id ? { id, type } : null;
}
export const wasUpdated = (created: string | null, updated: string | null): boolean => !!updated && (!created || Math.abs(Date.parse(updated) - Date.parse(created)) > 60_000);
/** Admins have rank 254, the owner 255. */
export const mayEdit = (creator: Creator, me: number | null, roles: unknown): boolean => !!creator && !!me && (creator.type === "Group"
  ? rows(row(roles)?.["data"]).some((r) => row(r["group"])?.["id"] === creator.id && Number(row(r["role"])?.["rank"]) >= 254) : creator.id === me);
export type Version = { n: number; created: string; published: boolean | null };
export function parseVersions(json: unknown): { list: Version[]; next: string | null } {
  const o = row(json);
  return { next: words(o?.["nextPageCursor"]) || null, list: rows(o?.["data"]).flatMap((v) => {
    const n = posId(v["assetVersionNumber"] ?? v["AssetVersionNumber"] ?? v["versionNumber"]), live = v["isPublished"] ?? v["IsPublished"];
    return n ? [{ n, created: day(v["created"] ?? v["Created"]) ?? "", published: typeof live === "boolean" ? live : null }] : [];
  }).sort((a, b) => b.n - a.n) };
}
