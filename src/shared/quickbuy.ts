// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-87.js (offer lookup `j` ~362-420: asset economy v2 details / bundle details -> collectible ids, price, seller; purchase-item body ~650-665; result reading `de` ~474-560), src/main-1.js:286171-286200 (purchase-item request/response schema), src/main-deferred/chunk-200.js:800-870 (legacy products body, error wording)
// Quick buy on Marketplace cards: pure logic only (no DOM, no network). Unit tested in test/unit/quickbuy.test.mjs.
//
// Checked against Roblox's own bundles on 2026-12-17 (js.rbxcdn.com ...-ItemPurchase.js and ...-ItemPurchaseUpsell.js):
//  - Items with a collectibleItemId (every catalog asset and bundle sampled live, old Roblox items included) are bought with
//    POST apis.roblox.com/marketplace-sales/v1/item/{collectibleItemId}/purchase-item and the body
//    { collectibleItemId, expectedCurrency: 1, expectedPrice, expectedPurchaserId, expectedPurchaserType: "User",
//      expectedSellerId, expectedSellerType, idempotencyKey, collectibleProductId }.
//    The answer is { purchased, purchaseResult, pending, errorMessage? } (InsufficientBalance, PriceMismatch, QuantityExhausted,
//    Flooded, FaeRequired), or { failureReason, expirationTimeInMinutes } for economic restrictions.
//  - Anything without one goes through POST economy.roblox.com/v1/purchases/products/{productId} with
//    { expectedCurrency: 1, expectedPrice, expectedSellerId } -> { purchased, reason, errorMsg, statusCode? }.
//  - Resale (purchase-resale) is never used here: Limiteds open their item page.

export type Kind = "Asset" | "Bundle";
export type Offer = {
  kind: Kind; id: number; name: string;
  /** Exact Robux price Roblox reports for a new copy (0 = free). Sent as expectedPrice: Roblox refuses if it differs. */
  price: number;
  sellerId: number; sellerType: "User" | "Group"; sellerName: string | null;
  collectibleItemId: string | null; collectibleProductId: string | null; productId: number | null;
};
export type NoOffer = { reason: "limited" | "offsale" | "experiences" | "unknown"; name: string | null };
export type OfferResult = { ok: true; offer: Offer } | ({ ok: false } & NoOffer);

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const posInt = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown): string | null => (typeof v === "string" && UUID.test(v) ? v : null);
const no = (reason: NoOffer["reason"], name: string | null = null): OfferResult => ({ ok: false, reason, name });

// SaleLocationType ids (economy v2 `SaleLocation.SaleLocationType`, bundle `saleLocation.saleLocationTypeId`; live bundle 192 says
// "ShopAndAllExperiences" = 5). Types that include the shop can be bought on the website; experience-only ones cannot.
const SHOP_IDS = new Set([1, 3, 5, 7]);
const SHOP_NAMES = new Set(["ShopOnly", "ShopAndMyExperiences", "ShopAndAllExperiences", "ShopAndExperiencesById"]);
/** true = the website may sell it, false = only inside experiences, null = Roblox sent no sale location (older items: allowed). */
export function shopSale(loc: unknown): boolean | null {
  if (!loc || typeof loc !== "object") return null;
  const l = loc as Record<string, unknown>;
  const id = l.SaleLocationType ?? l.saleLocationTypeId;
  if (isNum(id)) return id === 0 ? null : SHOP_IDS.has(id);
  const name = str(l.saleLocationType);
  return name ? SHOP_NAMES.has(name) : null;
}

/** `GET economy.roblox.com/v2/assets/{id}/details` (PascalCase; public). */
export function offerFromAsset(d: unknown): OfferResult {
  const x = d as Record<string, unknown> | null;
  if (!x || typeof x !== "object" || !posInt(x.AssetId) || !str(x.Name)) return no("unknown");
  const name = str(x.Name);
  const cd = x.CollectiblesItemDetails as Record<string, unknown> | null | undefined;
  if (x.IsLimited === true || x.IsLimitedUnique === true || cd?.IsLimited === true) return no("limited", name);
  if (x.IsForSale !== true) return no("offsale", name);
  if (shopSale(x.SaleLocation) === false) return no("experiences", name);
  const price = isNum(x.PriceInRobux) ? x.PriceInRobux : x.IsPublicDomain === true ? 0 : null;
  const c = x.Creator as Record<string, unknown> | null | undefined;
  const sellerId = posInt(c?.CreatorTargetId);
  if (price === null || price < 0 || !Number.isInteger(price) || !sellerId) return no("unknown", name);
  const cid = uuid(x.CollectibleItemId), cpid = uuid(x.CollectibleProductId), productId = posInt(x.ProductId);
  if (x.CollectibleItemId != null && !cid) return no("unknown", name); // an id we cannot read safely
  if (cid ? !cpid : !productId) return no("unknown", name);
  return { ok: true, offer: { kind: "Asset", id: x.AssetId as number, name, price, sellerId, sellerType: c?.CreatorType === "Group" ? "Group" : "User",
    sellerName: str(c?.Name) || null, collectibleItemId: cid, collectibleProductId: cid ? cpid : null, productId } };
}

/** `GET catalog.roblox.com/v1/bundles/{id}/details` (camelCase; public). */
export function offerFromBundle(d: unknown): OfferResult {
  const x = d as Record<string, unknown> | null;
  if (!x || typeof x !== "object" || !posInt(x.id) || !str(x.name)) return no("unknown");
  const name = str(x.name);
  const p = x.product as Record<string, unknown> | null | undefined;
  const ci = x.collectibleItemDetail as Record<string, unknown> | null | undefined;
  const type = str(ci?.collectibleItemType);
  if (type && type !== "NonLimited") return no("limited", name);
  if (p?.isForSale !== true || (ci && ci.saleStatus != null && ci.saleStatus !== "OnSale")) return no("offsale", name);
  if (shopSale(ci?.saleLocation) === false) return no("experiences", name);
  const price = isNum(p.priceInRobux) ? p.priceInRobux : isNum(ci?.price) ? ci.price : p.isFree === true ? 0 : null;
  const c = x.creator as Record<string, unknown> | null | undefined;
  const sellerId = posInt(c?.id);
  if (price === null || price < 0 || !Number.isInteger(price) || !sellerId) return no("unknown", name);
  const cid = uuid(ci?.collectibleItemId), cpid = uuid(ci?.collectibleProductId), productId = posInt(p.id);
  if (ci?.collectibleItemId != null && !cid) return no("unknown", name);
  if (cid ? !cpid : !productId) return no("unknown", name);
  return { ok: true, offer: { kind: "Bundle", id: x.id as number, name, price, sellerId, sellerType: c?.type === "Group" ? "Group" : "User",
    sellerName: str(c?.name) || null, collectibleItemId: cid, collectibleProductId: cid ? cpid : null, productId } };
}

/** Where the details come from (both public GETs). */
export const detailsUrl = (kind: Kind, id: number): string =>
  kind === "Bundle" ? `https://catalog.roblox.com/v1/bundles/${id}/details` : `https://economy.roblox.com/v2/assets/${id}/details`;
/** `GET inventory.roblox.com/v1/users/{uid}/items/{Asset|Bundle}/{id}/is-owned` -> true/false. */
export const ownedUrl = (uid: number, kind: Kind, id: number): string => `https://inventory.roblox.com/v1/users/${uid}/items/${kind}/${id}/is-owned`;
export const itemPath = (kind: Kind, id: number): string => `/${kind === "Bundle" ? "bundles" : "catalog"}/${id}`;

export type PurchaseRequest = { url: string; body: Record<string, unknown>; collectible: boolean };
/** The one request that spends Robux. `key` must be a fresh idempotency key per confirmed click (resends of the same click reuse it). */
export function purchaseRequest(o: Offer, purchaserId: number, key: string): PurchaseRequest {
  if (!posInt(purchaserId)) throw new Error("bad purchaser");
  if (o.collectibleItemId) {
    if (!uuid(o.collectibleItemId) || !uuid(o.collectibleProductId) || !UUID.test(key)) throw new Error("bad collectible ids");
    return {
      url: `https://apis.roblox.com/marketplace-sales/v1/item/${o.collectibleItemId}/purchase-item`, collectible: true,
      body: {
        collectibleItemId: o.collectibleItemId, expectedCurrency: 1, expectedPrice: o.price,
        expectedPurchaserId: String(purchaserId), expectedPurchaserType: "User",
        expectedSellerId: o.sellerId, expectedSellerType: o.sellerType, idempotencyKey: key, collectibleProductId: o.collectibleProductId,
      },
    };
  }
  if (!posInt(o.productId)) throw new Error("bad product id");
  return { url: `https://economy.roblox.com/v1/purchases/products/${o.productId}`, collectible: false,
    body: { expectedCurrency: 1, expectedPrice: o.price, expectedSellerId: o.sellerId } };
}

export type Outcome =
  | { kind: "bought"; pending: boolean }
  | { kind: "refused"; code: string; message: string; owned?: boolean; openPage?: boolean }
  | { kind: "unknown"; message: string };

const CHECK = "Check your inventory before you try again.";
const MESSAGES: Record<string, { message: string; owned?: boolean; openPage?: boolean }> = {
  InsufficientBalance: { message: "You do not have enough Robux. Nothing was bought." },
  InsufficientFunds: { message: "You do not have enough Robux. Nothing was bought." },
  PriceMismatch: { message: "The price changed. Nothing was bought; hover the card and press Buy again to see the new price." },
  PriceChanged: { message: "The price changed. Nothing was bought; hover the card and press Buy again to see the new price." },
  QuantityExhausted: { message: "Sold out. Nothing was bought." },
  AlreadyOwned: { message: "You already own this.", owned: true },
  NotForSale: { message: "This item is off sale. Nothing was bought." },
  Flooded: { message: "Roblox says you are buying too fast. Nothing was bought; wait a minute and try again." },
  FaeRequired: { message: "Roblox asks for age verification for this item. Nothing was bought; buy it on its item page.", openPage: true },
  TwoStepVerificationRequired: { message: "Roblox asks for 2-Step Verification before this purchase. Nothing was bought; buy it on its item page.", openPage: true },
};
const known = (code: string) => MESSAGES[code] ?? (/already\s*own/i.test(code) ? MESSAGES.AlreadyOwned : null);

/** Read Roblox's answer. `status` is the HTTP status (0 = no answer / timeout); `body` the parsed JSON when there was one. */
export function readOutcome(status: number, body: unknown): Outcome {
  const b = (body && typeof body === "object" ? body : null) as Record<string, unknown> | null;
  if (status === 0 || status === 408) return { kind: "unknown", message: `No answer from Roblox, so the purchase may or may not have gone through. ${CHECK}` };
  if (status >= 500) return { kind: "unknown", message: `Roblox had an error (HTTP ${status}); the purchase may or may not have gone through. ${CHECK}` };
  if (status === 429) return { kind: "refused", code: "Flooded", ...MESSAGES.Flooded };
  if (status === 401) return { kind: "refused", code: "LoggedOut", message: "You are logged out of Roblox. Nothing was bought." };
  if (b && typeof b.failureReason === "string" && isNum(b.expirationTimeInMinutes))
    return { kind: "refused", code: "EconomicRestriction", message: `Roblox is holding purchases on your account for about ${Math.max(1, Math.round(b.expirationTimeInMinutes))} min. Nothing was bought.` };
  const code = [b?.errorMessage, b?.reason, b?.purchaseResult].map(str).find((c) => c && c !== "Success" && known(c))
    ?? [b?.errorMessage, b?.reason, b?.purchaseResult].map(str).find((c) => c && c !== "Success") ?? "";
  if (status >= 200 && status < 300 && b?.purchased === true && !(isNum(b.statusCode) && b.statusCode >= 400))
    return { kind: "bought", pending: b.pending === true };
  if (code && known(code)) return { kind: "refused", code, ...known(code)! };
  if (status === 403) return { kind: "refused", code: "Challenge", message: "Roblox wants to verify this purchase. Nothing was bought; buy it on its item page.", openPage: true };
  const errs = Array.isArray(b?.errors) ? (b!.errors as Record<string, unknown>[]) : [];
  const said = str(errs[0]?.userFacingMessage) || str(errs[0]?.message) || str(b?.errorMsg);
  if (b?.purchased === false || status >= 400 || (isNum(b?.statusCode) && (b!.statusCode as number) >= 400))
    return { kind: "refused", code: code || `HTTP ${status}`, message: `Roblox refused the purchase${said ? `: ${said.slice(0, 160)}` : code ? ` (${code})` : ""}. Nothing was bought.` };
  return { kind: "unknown", message: `Roblox's answer could not be read. ${CHECK}` };
}

export type Summary = { price: string; balance: string; after: string | null; short: number; plus: string | null };
const R = (n: number): string => `R$ ${Math.round(n).toLocaleString("en-US")}`;
/** The numbers the confirm shows. `plus` is a quote from plus.ts (null when Plus does not apply). */
export function summary(o: { price: number; balance: number; plus?: { plus: number; pct: number; assumed: boolean } | null }): Summary {
  const after = o.balance - o.price;
  const p = o.plus && o.plus.plus < o.price ? o.plus : null;
  return {
    price: o.price === 0 ? "Free" : R(o.price), balance: R(o.balance),
    after: after >= 0 ? R(after) : null, short: after < 0 ? -after : 0,
    plus: p ? `${p.assumed ? "~" : ""}${R(p.plus)} with Plus (${p.pct}% off) if Roblox applies it at checkout` : null,
  };
}

/** What the card button should say before any lookup: from the card's own price text and restriction icon. */
export function cardLabel(priceText: string | null | undefined, limitedIcon: boolean): "Buy" | "Get" | "View" | null {
  if (limitedIcon) return "View";
  const t = (priceText ?? "").trim();
  if (/^free$/i.test(t)) return "Get";
  if (/off\s*sale|not\s*for\s*sale|unavailable/i.test(t)) return null;
  return "Buy";
}
