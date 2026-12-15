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
