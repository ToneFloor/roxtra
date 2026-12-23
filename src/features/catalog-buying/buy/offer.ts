// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-87.js
// (offer lookup, purchase-item body, reading the result) and chunk-118.js (resale body).
// What an item costs, from Roblox's answers, and the one request that buys it. Pure: no page, no network.
// Checked against Roblox's own ItemPurchase.js and ItemPurchaseUpsell.js on 2026-12-17. Items with a collectibleItemId use marketplace-sales;
// the rest use economy's products address, which has no idempotency key.
import type { Kind, Listing, Offer, OfferResult, NoOffer, PurchaseRequest } from "./types";

type Row = Record<string, unknown>;
export const row = (v: unknown): Row | null => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Row : null;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const posInt = (v: unknown): number | null => typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null;
const str = (v: unknown): string => typeof v === "string" ? v : "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuid = (v: unknown): string | null => typeof v === "string" && UUID.test(v) ? v.toLowerCase() : null; // one spelling: the record of payments compares them
const no = (reason: NoOffer["reason"], name: string | null = null): OfferResult => ({ ok: false, reason, name });

const SHOP_IDS = new Set([1, 3, 5, 7]), SHOP_NAMES = new Set(["ShopOnly", "ShopAndMyExperiences", "ShopAndAllExperiences", "ShopAndExperiencesById"]);
/** false: only sold inside experiences. null: Roblox sent no sale location (older items, allowed). */
export function shopSale(loc: unknown): boolean | null {
  const l = row(loc);
  if (!l) return null;
  const id = l["SaleLocationType"] ?? l["saleLocationTypeId"];
  if (num(id)) return id === 0 ? null : SHOP_IDS.has(id);
  const name = str(l["saleLocationType"]);
  return name ? SHOP_NAMES.has(name) : null;
}

type Raw = { kind: Kind; id: number; name: string; price: number | null; seller: unknown; sellerType: unknown; sellerName: unknown; item: unknown; product: unknown; legacy: unknown };
function offer(r: Raw): OfferResult {
  const sellerId = posInt(r.seller), cid = uuid(r.item), cpid = uuid(r.product), productId = posInt(r.legacy);
  if (r.price === null || r.price < 0 || !Number.isInteger(r.price) || !sellerId) return no("unknown", r.name);
  if (r.item != null && !cid) return no("unknown", r.name); // an id we can't read safely
  if (cid ? !cpid : !productId) return no("unknown", r.name);
  return { ok: true, offer: { kind: r.kind, id: r.id, name: r.name, price: r.price, sellerId, sellerType: r.sellerType === "Group" ? "Group" : "User", sellerName: str(r.sellerName) || null,
    collectibleItemId: cid, collectibleProductId: cid ? cpid : null, productId } };
}

/** GET economy.roblox.com/v2/assets/{id}/details (PascalCase). */
export function offerFromAsset(d: unknown): OfferResult {
  const x = row(d), id = posInt(x?.["AssetId"]), name = str(x?.["Name"]);
  if (!x || !id || !name) return no("unknown");
  if (x["IsLimited"] === true || x["IsLimitedUnique"] === true || row(x["CollectiblesItemDetails"])?.["IsLimited"] === true) return no("limited", name);
  if (x["IsForSale"] !== true) return no("offsale", name);
  if (shopSale(x["SaleLocation"]) === false) return no("experiences", name);
  const p = x["PriceInRobux"], c = row(x["Creator"]);
  return offer({ kind: "Asset", id, name, price: num(p) ? p : x["IsPublicDomain"] === true ? 0 : null, seller: c?.["CreatorTargetId"], sellerType: c?.["CreatorType"], sellerName: c?.["Name"],
    item: x["CollectibleItemId"], product: x["CollectibleProductId"], legacy: x["ProductId"] });
}
/** GET catalog.roblox.com/v1/bundles/{id}/details (camelCase). */
export function offerFromBundle(d: unknown): OfferResult {
  const x = row(d), id = posInt(x?.["id"]), name = str(x?.["name"]);
  if (!x || !id || !name) return no("unknown");
  const p = row(x["product"]), ci = row(x["collectibleItemDetail"]), type = str(ci?.["collectibleItemType"]);
  if (type && type !== "NonLimited") return no("limited", name);
  if (p?.["isForSale"] !== true || (ci?.["saleStatus"] != null && ci["saleStatus"] !== "OnSale")) return no("offsale", name);
  if (shopSale(ci?.["saleLocation"]) === false) return no("experiences", name);
  const a = p["priceInRobux"], b = ci?.["price"], c = row(x["creator"]);
  return offer({ kind: "Bundle", id, name, price: num(a) ? a : num(b) ? b : p["isFree"] === true ? 0 : null, seller: c?.["id"], sellerType: c?.["type"], sellerName: c?.["name"],
    item: ci?.["collectibleItemId"], product: ci?.["collectibleProductId"], legacy: p["id"] });
}

export const detailsUrl = (kind: Kind, id: number): string => kind === "Bundle" ? `https://catalog.roblox.com/v1/bundles/${id}/details` : `https://economy.roblox.com/v2/assets/${id}/details`;
export const ownedUrl = (uid: number, kind: Kind, id: number): string => `https://inventory.roblox.com/v1/users/${uid}/items/${kind}/${id}/is-owned`;
export const balanceUrl = (uid: number): string => `https://economy.roblox.com/v1/users/${uid}/currency`;
export const resellersUrl = (item: string): string => `https://apis.roblox.com/marketplace-sales/v1/item/${item}/resellers?limit=100`;
export const itemPath = (kind: Kind, id: number): string => `/${kind === "Bundle" ? "bundles" : "catalog"}/${id}`;

/** The one request that spends Robux. `key`: one per confirmed click. */
export function purchaseRequest(o: Offer, purchaserId: number, key: string): PurchaseRequest {
  if (!posInt(purchaserId)) throw new Error("bad purchaser");
  if (o.collectibleItemId) {
    if (!uuid(o.collectibleItemId) || !uuid(o.collectibleProductId) || !uuid(key)) throw new Error("bad collectible ids");
    return { url: `https://apis.roblox.com/marketplace-sales/v1/item/${o.collectibleItemId}/purchase-item`, collectible: true,
      body: { collectibleItemId: o.collectibleItemId, expectedCurrency: 1, expectedPrice: o.price, expectedPurchaserId: String(purchaserId), expectedPurchaserType: "User",
        expectedSellerId: o.sellerId, expectedSellerType: o.sellerType, idempotencyKey: key, collectibleProductId: o.collectibleProductId } };
  }
  if (!posInt(o.productId)) throw new Error("bad product id");
  return { url: `https://economy.roblox.com/v1/purchases/products/${o.productId}`, collectible: false, body: { expectedCurrency: 1, expectedPrice: o.price, expectedSellerId: o.sellerId } };
}

/** GET .../resellers: the cheapest listing we can read. */
export function cheapestListing(resp: unknown): Listing | null {
  const data = row(resp)?.["data"];
  let best: Listing | null = null;
  for (const r of Array.isArray(data) ? data : []) {
    const x = row(r), s = row(x?.["seller"]), price = posInt(x?.["price"]), product = uuid(x?.["collectibleProductId"]), copy = uuid(x?.["collectibleItemInstanceId"]), sellerId = posInt(s?.["sellerId"]);
    if (!price || !product || !copy || !sellerId || (best && best.price <= price)) continue;
    best = { price, collectibleProductId: product, collectibleItemInstanceId: copy, sellerId, sellerType: s?.["sellerType"] === "Group" ? "Group" : "User" };
  }
  return best;
}
/** Buys one reseller's copy. Never checked against a real purchase. */
export function resaleRequest(item: string, l: Listing, purchaserId: number, key: string): PurchaseRequest {
  if (!uuid(item) || !uuid(key) || !posInt(purchaserId)) throw new Error("bad resale ids");
  return { url: `https://apis.roblox.com/marketplace-sales/v1/item/${item}/purchase-resale`, collectible: true,
    body: { collectibleItemId: item, expectedCurrency: 1, expectedPrice: l.price, expectedPurchaserId: String(purchaserId), expectedPurchaserType: "User",
      expectedSellerId: l.sellerId, expectedSellerType: l.sellerType, idempotencyKey: key, collectibleProductId: l.collectibleProductId,
      collectibleItemInstanceId: l.collectibleItemInstanceId, rentalOptionDays: null } };
}

/** "/0007/" is "/7/" to Roblox, and maybe "/+7/" and "/ 7/" too. An item id that starts with zeros stays. */
export const noZeros = (path: string): string => path.replace(/\/(?:\s|%20|%0[9-d]|\+|%2b)*0*(\d+)(?:\s|%20|%0[9-d])*(?=\/|$)/gi, "/$1");
/** A raw request to an address known to spend Robux: what it pays for, so the ledger can block a repeat. null: not a known purchase. */
export function spendOf(method: string, url: string, body: unknown): { kind: string; target: string; ids: Record<string, string | number> } | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (!/(^|\.)roblox\.com$/i.test(u.hostname)) return null;
  const at = `${method.toUpperCase()} ${noZeros(u.pathname).replace(/\/+$/, "").toLowerCase()}`;
  const all = Object.entries(row(body) ?? {}).map(([k, v]) => [k.toLowerCase(), v] as const), b: Record<string, unknown> = Object.fromEntries(all); // Roblox reads "Name" like "name"
  const off = all.filter(([k]) => k === "active").map(([, v]) => v === false); // written twice: any yes counts
  let m = /^POST \/marketplace-sales\/v1\/item\/([0-9a-f-]{36})\/purchase-(item|resale)$/.exec(at);
  if (m) return m[2] === "resale" ? { kind: "buy_resale", target: m[1]!, ids: {} } : { kind: "buy", target: `item:${m[1]}`, ids: { item: m[1]! } };
  if ((m = /^POST \/v1\/purchases\/products\/(\d+)$/.exec(at))) return { kind: "buy", target: `product:${m[1]}`, ids: { product: Number(m[1]) } };
  if ((m = /^POST \/game-passes\/v1\/game-passes\/(\d+)\/purchase$/.exec(at))) return { kind: "buy", target: `GamePass:${m[1]}`, ids: {} };
  if ((m = /^PATCH \/v1\/vip-servers\/(\d+)\/subscription$/.exec(at))) return off.length && !off.includes(false) ? null : { kind: "ps_renew", target: m[1]!, ids: {} };
  if ((m = /^PATCH \/v1\/vip-servers\/(\d+)$/.exec(at))) return off.includes(false) ? { kind: "ps_on", target: m[1]!, ids: {} } : null; // a new name or link costs nothing
  if ((m = /^POST \/v1\/games\/vip-servers\/(\d+)$/.exec(at))) return { kind: "ps_create", target: `${m[1]}:${str(b["name"]).trim()}`, ids: {} };
  return null;
}
