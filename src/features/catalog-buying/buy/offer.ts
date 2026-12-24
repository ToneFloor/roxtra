// What Roblox sells for an id, the requests that buy it, and which raw requests would spend Robux. Computes only: no page, network or storage.
import type { Kind, Listing, Offer, OfferResult, PurchaseRequest } from "./types";

type Row = Record<string, unknown>;
export const row = (v: unknown): Row | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? v as Row : null);
export const posInt = (v: unknown): number | null => (Number.isSafeInteger(v) && (v as number) > 0 ? v as number : null);
/** In lower case: the record of payments compares these texts. */
export const uuid = (v: unknown): string | null => (typeof v === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(v) ? v.toLowerCase() : null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const seller = (v: unknown): Offer["sellerType"] => (v === "Group" ? "Group" : "User");

// ── offers ──
const SHOP_IDS: readonly unknown[] = [1, 3, 5, 7], SHOP_NAMES = ["ShopOnly", "ShopAndMyExperiences", "ShopAndAllExperiences", "ShopAndExperiencesById"];
/** Can it be bought on the website? false: only inside games. null: Roblox did not say. */
export function shopSale(loc: unknown): boolean | null {
  const l = row(loc), all = [l?.["SaleLocationType"], l?.["saleLocationTypeId"], l?.["saleLocationType"]];
  const id = all.find((v) => typeof v === "number"), name = all.find(text);
  if (id !== undefined) return id === 0 ? null : SHOP_IDS.includes(id);
  return name === undefined ? null : SHOP_NAMES.includes(name as string);
}

/** The two answers under one set of names, still unchecked. */
type Raw = { id: unknown; name: unknown; limited: boolean; onSale: boolean; place: unknown; prices: unknown[]; free: boolean; sellerId: unknown; sellerType: unknown; sellerName: unknown; item: unknown; itemProduct: unknown; product: unknown };
function offer(kind: Kind, r: Raw): OfferResult {
  const id = posInt(r.id), name = text(r.name);
  if (!id || !name) return { ok: false, reason: "unknown", name: null };
  if (r.limited) return { ok: false, reason: "limited", name };
  if (!r.onSale) return { ok: false, reason: "offsale", name };
  if (shopSale(r.place) === false) return { ok: false, reason: "experiences", name };
  const said = r.prices.find((p) => typeof p === "number") ?? (r.free ? 0 : null), price = said === 0 ? 0 : posInt(said), sellerId = posInt(r.sellerId);
  const sold = r.item != null, item = uuid(r.item), itemProduct = sold ? uuid(r.itemProduct) : null, product = posInt(r.product); // an unreadable collectible id never falls back to the old product
  if (price === null || !sellerId || (sold ? !item || !itemProduct : !product)) return { ok: false, reason: "unknown", name };
  return { ok: true, offer: { kind, id, name, price, sellerId, sellerType: seller(r.sellerType), sellerName: text(r.sellerName), collectibleItemId: item, collectibleProductId: itemProduct, productId: product } };
}
export function offerFromAsset(d: unknown): OfferResult {
  const a = row(d) ?? {}, by = row(a["Creator"]);
  return offer("Asset", {
    id: a["AssetId"], name: a["Name"], limited: [a["IsLimited"], a["IsLimitedUnique"], row(a["CollectiblesItemDetails"])?.["IsLimited"]].includes(true),
    onSale: a["IsForSale"] === true, place: a["SaleLocation"], prices: [a["PriceInRobux"]], free: a["IsPublicDomain"] === true,
    sellerId: by?.["CreatorTargetId"], sellerType: by?.["CreatorType"], sellerName: by?.["Name"], // Creator.Id is another number, for a group not the group's
    item: a["CollectibleItemId"], itemProduct: a["CollectibleProductId"], product: a["ProductId"],
  });
}
export function offerFromBundle(d: unknown): OfferResult {
  const b = row(d) ?? {}, by = row(b["creator"]), p = row(b["product"]), c = row(b["collectibleItemDetail"]);
  return offer("Bundle", {
    id: b["id"], name: b["name"], limited: (c?.["collectibleItemType"] ?? "NonLimited") !== "NonLimited",
    onSale: p?.["isForSale"] === true && (c?.["saleStatus"] ?? "OnSale") === "OnSale", place: c?.["saleLocation"], prices: [p?.["priceInRobux"], c?.["price"]], free: p?.["isFree"] === true,
    sellerId: by?.["id"], sellerType: by?.["type"], sellerName: by?.["name"],
    item: c?.["collectibleItemId"], itemProduct: c?.["collectibleProductId"], product: p?.["id"],
  });
}
/** A reseller's row as a listing. An empty list: a part of it can't be read. */
function listed(v: unknown): Listing[] {
  const r = row(v), from = row(r?.["seller"]), price = posInt(r?.["price"]), sellerId = posInt(from?.["sellerId"]);
  const collectibleProductId = uuid(r?.["collectibleProductId"]), collectibleItemInstanceId = uuid(r?.["collectibleItemInstanceId"]);
  if (!price || !sellerId || !collectibleProductId || !collectibleItemInstanceId) return [];
  return [{ price, sellerId, sellerType: seller(from?.["sellerType"]), collectibleProductId, collectibleItemInstanceId }];
}
/** The cheapest copy of a Limited that can be read whole; of equal prices the first, as sort keeps their order. */
export function cheapestListing(resp: unknown): Listing | null {
  const rows = row(resp)?.["data"];
  return Array.isArray(rows) ? rows.flatMap(listed).sort((a, b) => a.price - b.price)[0] ?? null : null;
}

// ── addresses ──
const SALES = "https://apis.roblox.com/marketplace-sales/v1/item";
export const detailsUrl = (kind: Kind, id: number): string => (kind === "Bundle" ? `https://catalog.roblox.com/v1/bundles/${id}/details` : `https://economy.roblox.com/v2/assets/${id}/details`);
export const ownedUrl = (uid: number, kind: Kind, id: number): string => `https://inventory.roblox.com/v1/users/${uid}/items/${kind}/${id}/is-owned`;
export const balanceUrl = (uid: number): string => `https://economy.roblox.com/v1/users/${uid}/currency`;
export const resellersUrl = (item: string): string => `${SALES}/${item}/resellers?limit=100`;
export const itemPath = (kind: Kind, id: number): string => `/${kind === "Bundle" ? "bundles" : "catalog"}/${id}`;

// ── requests ──
function must<T>(v: T | null, what: string): T { if (v === null) throw new Error(`Can't buy: bad ${what}`); return v; }
type Sale = Pick<Offer, "price" | "sellerId" | "sellerType"> & { collectibleProductId: string | null };
/** The nine fields of the marketplace. Roblox refuses when price or seller is not the real one: that protects the user. */
const saleBody = (item: string, s: Sale, buyer: number, key: string): Row => ({
  collectibleItemId: item, collectibleProductId: must(uuid(s.collectibleProductId), "product id"), expectedCurrency: 1, expectedPrice: must(s.price === 0 ? 0 : posInt(s.price), "price"),
  expectedPurchaserId: String(must(posInt(buyer), "buyer")), expectedPurchaserType: "User", expectedSellerId: must(posInt(s.sellerId), "seller"), expectedSellerType: s.sellerType,
  idempotencyKey: must(uuid(key) && key, "key"), // as it was given: a second try must carry the same text
});
/** A new copy. `key`: one per confirmed payment. */
export function purchaseRequest(o: Offer, purchaserId: number, key: string): PurchaseRequest {
  if (o.collectibleItemId !== null) {
    const item = must(uuid(o.collectibleItemId), "item id");
    return { url: `${SALES}/${item}/purchase-item`, collectible: true, body: saleBody(item, o, purchaserId, key) };
  }
  must(posInt(purchaserId), "buyer"); must(uuid(key), "key"); // not sent here: this address knows no key
  return { url: `https://economy.roblox.com/v1/purchases/products/${must(posInt(o.productId), "product id")}`, collectible: false,
    body: { expectedCurrency: 1, expectedPrice: must(o.price === 0 ? 0 : posInt(o.price), "price"), expectedSellerId: must(posInt(o.sellerId), "seller") } };
}
/** One reseller's copy. This body was never checked against a real purchase. */
export function resaleRequest(item: string, l: Listing, purchaserId: number, key: string): PurchaseRequest {
  const id = must(uuid(item), "item id");
  must(posInt(l.price), "price"); // no reseller's copy is free
  return { url: `${SALES}/${id}/purchase-resale`, collectible: true, body: { ...saleBody(id, l, purchaserId, key), collectibleItemInstanceId: must(uuid(l.collectibleItemInstanceId), "copy id"), rentalOptionDays: null } };
}

// ── raw requests that spend ──
/** Roblox reads /0007/, /+7/ and /%207/ as /7/. One spelling, so that a repeat is seen. */
export const noZeros = (path: string): string => path.split("/").map((part) => part.replace(/^(?:[\t-\r ]|%20|%0[9a-d])*(?:\+|%2b)?(?:[\t-\r ]|%20|%0[9a-d])*0*(\d+)(?:[\t-\r ]|%20|%0[9a-d])*$/i, "$1")).join("/");

type Paid = { kind: string; target: string; ids: Record<string, string | number> };
const ID = "([\\da-f]{8}(?:-[\\da-f]{4}){3}-[\\da-f]{12})";
const paid = (kind: string, target: string, ids: Paid["ids"] = {}): Paid => ({ kind, target, ids });
/** Every value of a field: Roblox reads names in any letter case. */
const values = (body: unknown, name: string): unknown[] => Object.entries(row(body) ?? {}).flatMap(([k, v]) => (k.toLowerCase() === name ? [v] : []));
const PAYMENTS: readonly [method: string, path: RegExp, make: (id: string, body: unknown) => Paid | null][] = [
  ["POST", new RegExp(`^/marketplace-sales/v1/item/${ID}/purchase-item$`), (id) => paid("buy", `item:${id}`, { item: id })],
  ["POST", new RegExp(`^/marketplace-sales/v1/item/${ID}/purchase-resale$`), (id) => paid("buy_resale", id)],
  ["POST", /^\/v1\/purchases\/products\/(\d+)$/, (n) => { const product = posInt(Number(n)); return paid("buy", `product:${n}`, product ? { product } : {}); }], // too long for a number: the target alone names it
  ["POST", /^\/game-passes\/v1\/game-passes\/(\d+)\/purchase$/, (n) => paid("buy", `GamePass:${n}`)],
  ["PATCH", /^\/v1\/vip-servers\/(\d+)\/subscription$/, (n, body) => { const on = values(body, "active"); return on.length && on.every((v) => v === false) ? null : paid("ps_renew", n); }],
  ["PATCH", /^\/v1\/vip-servers\/(\d+)$/, (n, body) => (values(body, "active").some((v) => v !== false) ? paid("ps_on", n) : null)],
  ["POST", /^\/v1\/games\/vip-servers\/(\d+)$/, (n, body) => paid("ps_create", `${n}:${(text(values(body, "name").at(-1)) ?? "").trim()}`)],
];
/** What a raw request to Roblox would pay for, or null. */
export function spendOf(method: string, url: string, body: unknown): Paid | null {
  if (!URL.canParse(url)) return null;
  const u = new URL(url), verb = method.toUpperCase(), path = noZeros(u.pathname).toLowerCase().replace(/\/+$/, "");
  if (!/(?:^|\.)roblox\.com\.?$/.test(u.hostname)) return null; // a dot at the end is the same host
  for (const [m, re, make] of PAYMENTS) { const hit = m === verb ? re.exec(path) : null; if (hit) return make(hit[1]!, body); }
  return null;
}
