// Quick buy (buy/offer.ts, buy/outcome.ts, buy/words.ts), ported from test/unit/quickbuy.test.mjs with the same assertions: offer mapping from Roblox's details answers, the purchase request, reading the answer.
// Fixtures are trimmed copies of live answers (2026-12-17): economy v2 assets 104131847054135 (UGC emote, Group seller),
// 1028606 (old Limited), catalog v1 bundles 192 (Korblox). No network.
import assert from "node:assert/strict";

import { load } from "../kit.mjs";
const m = await load("", { code: `export * from "./features/catalog-buying/buy/offer"; export * from "./features/catalog-buying/buy/outcome"; export * from "./features/catalog-buying/buy/words";` });

const UGC = { TargetId: 104131847054135, ProductType: "Collectible Item", AssetId: 104131847054135, ProductId: 3550811229, Name: "Jamal Brazil Groove", AssetTypeId: 61,
  Creator: { Id: 2672802560, Name: "Setalcix Emote Creations", CreatorType: "Group", CreatorTargetId: 11245608, HasVerifiedBadge: true },
  PriceInRobux: 55, IsForSale: true, IsPublicDomain: false, IsLimited: false, IsLimitedUnique: false, Remaining: 0, SaleLocation: { SaleLocationType: 5, UniverseIds: [] },
  CollectibleItemId: "b3ae456b-9e80-4077-8853-c5a65d86c3eb", CollectibleProductId: "2e8a5dc9-34ff-4467-97a9-777772cfcc8a",
  CollectiblesItemDetails: { CollectibleLowestResalePrice: null, IsForSale: true, TotalQuantity: 0, IsLimited: false } };
const LIMITED = { ...UGC, AssetId: 1028606, Name: "Red Baseball Cap", IsForSale: false, IsLimited: true, CollectiblesItemDetails: { IsLimited: true } };
const BUNDLE = { id: 192, name: "Korblox Deathspeaker", bundleType: "BodyParts", creator: { id: 1, name: "Roblox", type: "User", hasVerifiedBadge: true },
  product: { id: 4220707046826442, type: "productType", isPublicDomain: false, isForSale: true, priceInRobux: 17000, isFree: false, noPriceText: null },
  collectibleItemDetail: { collectibleItemId: "27734c91-60e2-4640-bb79-4e43768f86ee", collectibleProductId: "e7fe4c46-49d6-450a-b2d8-3298ff48fe92", price: 17000,
    saleLocation: { saleLocationType: "ShopAndAllExperiences", saleLocationTypeId: 5, universeIds: [], enabledUniverseIds: [] }, saleStatus: "OnSale", collectibleItemType: "NonLimited" } };

// ── id mapping ──
let r = m.offerFromAsset(UGC);
assert.equal(r.ok, true);
assert.deepEqual(r.offer, { kind: "Asset", id: 104131847054135, name: "Jamal Brazil Groove", price: 55, sellerId: 11245608, sellerType: "Group", sellerName: "Setalcix Emote Creations",
  collectibleItemId: "b3ae456b-9e80-4077-8853-c5a65d86c3eb", collectibleProductId: "2e8a5dc9-34ff-4467-97a9-777772cfcc8a", productId: 3550811229 });
assert.equal(r.offer.sellerId, 11245608, "seller is the group (CreatorTargetId), not the group's owner id (Creator.Id)");
assert.deepEqual(m.offerFromAsset(LIMITED), { ok: false, reason: "limited", name: "Red Baseball Cap" }, "Limiteds never buy from the card");
assert.equal(m.offerFromAsset({ ...UGC, IsLimitedUnique: true }).reason, "limited");
assert.equal(m.offerFromAsset({ ...UGC, IsLimited: true }).reason, "limited", "legacy Limited flag alone");
assert.equal(m.offerFromAsset({ ...UGC, CollectiblesItemDetails: { IsLimited: true } }).reason, "limited", "UGC limited (collectible) opens the page");
assert.equal(m.offerFromAsset({ ...UGC, IsForSale: false }).reason, "offsale");
assert.equal(m.offerFromAsset({ ...UGC, SaleLocation: { SaleLocationType: 2 } }).reason, "experiences");
assert.equal(m.offerFromAsset({ ...UGC, SaleLocation: { SaleLocationType: 4 } }).reason, "experiences");
assert.equal(m.offerFromAsset({ ...UGC, SaleLocation: { SaleLocationType: 1 } }).ok, true);
assert.equal(m.offerFromAsset({ ...UGC, SaleLocation: null }).ok, true, "older items without a sale location");
assert.equal(m.offerFromAsset({ ...UGC, PriceInRobux: null }).reason, "unknown", "no price, no buy");
assert.equal(m.offerFromAsset({ ...UGC, PriceInRobux: null, IsPublicDomain: true }).offer.price, 0, "public domain = free");
assert.equal(m.offerFromAsset({ ...UGC, PriceInRobux: 0 }).offer.price, 0);
assert.equal(m.offerFromAsset({ ...UGC, PriceInRobux: 5.5 }).reason, "unknown");
assert.equal(m.offerFromAsset({ ...UGC, CollectibleItemId: "../../evil" }).reason, "unknown", "ids that are not UUIDs never reach a URL");
assert.equal(m.offerFromAsset({ ...UGC, CollectibleProductId: null }).reason, "unknown", "collectible without product id");
const legacy = m.offerFromAsset({ ...UGC, CollectibleItemId: null, CollectibleProductId: null });
assert.equal(legacy.ok, true); assert.equal(legacy.offer.collectibleItemId, null); assert.equal(legacy.offer.productId, 3550811229);
assert.equal(m.offerFromAsset({ ...UGC, Creator: { Name: "x" } }).reason, "unknown", "no seller id");
assert.equal(m.offerFromAsset(null).reason, "unknown");
assert.equal(m.offerFromAsset({ errors: [{ code: 0 }] }).reason, "unknown");

r = m.offerFromBundle(BUNDLE);
assert.equal(r.ok, true);
assert.deepEqual(r.offer, { kind: "Bundle", id: 192, name: "Korblox Deathspeaker", price: 17000, sellerId: 1, sellerType: "User", sellerName: "Roblox",
  collectibleItemId: "27734c91-60e2-4640-bb79-4e43768f86ee", collectibleProductId: "e7fe4c46-49d6-450a-b2d8-3298ff48fe92", productId: 4220707046826442 });
assert.equal(m.offerFromBundle({ ...BUNDLE, collectibleItemDetail: { ...BUNDLE.collectibleItemDetail, collectibleItemType: "Limited" } }).reason, "limited");
assert.equal(m.offerFromBundle({ ...BUNDLE, product: { ...BUNDLE.product, isForSale: false } }).reason, "offsale");
assert.equal(m.offerFromBundle({ ...BUNDLE, collectibleItemDetail: { ...BUNDLE.collectibleItemDetail, saleStatus: "OffSale" } }).reason, "offsale");
assert.equal(m.offerFromBundle({ ...BUNDLE, collectibleItemDetail: { ...BUNDLE.collectibleItemDetail, saleLocation: { saleLocationType: "ExperiencesById", saleLocationTypeId: 4 } } }).reason, "experiences");
assert.equal(m.offerFromBundle({ ...BUNDLE, product: { ...BUNDLE.product, priceInRobux: null, isFree: true }, collectibleItemDetail: { ...BUNDLE.collectibleItemDetail, price: null } }).offer.price, 0);
assert.equal(m.offerFromBundle({ ...BUNDLE, creator: { name: "Roblox" } }).reason, "unknown");

assert.equal(m.detailsUrl("Asset", 5), "https://economy.roblox.com/v2/assets/5/details");
assert.equal(m.detailsUrl("Bundle", 192), "https://catalog.roblox.com/v1/bundles/192/details");
assert.equal(m.ownedUrl(10, "Bundle", 192), "https://inventory.roblox.com/v1/users/10/items/Bundle/192/is-owned");
assert.equal(m.itemPath("Bundle", 192), "/bundles/192"); assert.equal(m.itemPath("Asset", 7), "/catalog/7");

// ── request body ──
const KEY = "11111111-2222-4333-8444-555555555555";
let q = m.purchaseRequest(m.offerFromAsset(UGC).offer, 10, KEY);
assert.equal(q.url, "https://apis.roblox.com/marketplace-sales/v1/item/b3ae456b-9e80-4077-8853-c5a65d86c3eb/purchase-item");
assert.equal(q.collectible, true);
assert.deepEqual(q.body, { collectibleItemId: "b3ae456b-9e80-4077-8853-c5a65d86c3eb", expectedCurrency: 1, expectedPrice: 55, expectedPurchaserId: "10",
  expectedPurchaserType: "User", expectedSellerId: 11245608, expectedSellerType: "Group", idempotencyKey: KEY, collectibleProductId: "2e8a5dc9-34ff-4467-97a9-777772cfcc8a" });
assert.deepEqual(Object.keys(q.body).sort(), ["collectibleItemId", "collectibleProductId", "expectedCurrency", "expectedPrice", "expectedPurchaserId", "expectedPurchaserType", "expectedSellerId", "expectedSellerType", "idempotencyKey"],
  "exactly the fields Roblox's own ItemPurchase.js sends (no rentalOptionDays, offers or resale instance)");
q = m.purchaseRequest(m.offerFromBundle(BUNDLE).offer, 10, KEY);
assert.equal(q.body.expectedPrice, 17000); assert.equal(q.body.expectedSellerType, "User"); assert.equal(q.body.expectedSellerId, 1);
q = m.purchaseRequest(legacy.offer, 10, KEY);
assert.deepEqual(q, { url: "https://economy.roblox.com/v1/purchases/products/3550811229", collectible: false, body: { expectedCurrency: 1, expectedPrice: 55, expectedSellerId: 11245608 } });
assert.throws(() => m.purchaseRequest(m.offerFromAsset(UGC).offer, 0, KEY), "no purchaser");
assert.throws(() => m.purchaseRequest(m.offerFromAsset(UGC).offer, 10, "not-a-key"), "idempotency key must be a UUID");
assert.throws(() => m.purchaseRequest({ ...m.offerFromAsset(UGC).offer, collectibleItemId: "x/../y" }, 10, KEY));

// ── error parsing ──
assert.deepEqual(m.readOutcome(200, { purchased: true, purchaseResult: "Purchase transaction success.", pending: false }), { kind: "bought", pending: false });
assert.deepEqual(m.readOutcome(200, { purchased: true, pending: true }), { kind: "bought", pending: true });
assert.deepEqual(m.readOutcome(200, { purchased: true, reason: "Success", productId: 1 }), { kind: "bought", pending: false }, "legacy products answer");
const ref = (s, b) => m.readOutcome(s, b);
assert.match(ref(200, { purchased: false, errorMessage: "InsufficientBalance" }).message, /not have enough Robux/);
assert.equal(ref(200, { purchased: false, errorMessage: "PriceMismatch" }).code, "PriceMismatch");
assert.match(ref(200, { purchased: false, errorMessage: "PriceMismatch" }).message, /price changed/i);
assert.match(ref(200, { purchased: false, reason: "PriceChanged" }).message, /price changed/i);
assert.match(ref(200, { purchased: false, errorMessage: "QuantityExhausted" }).message, /Sold out/);
assert.equal(ref(200, { purchased: false, reason: "AlreadyOwned" }).owned, true);
assert.equal(ref(200, { purchased: false, purchaseResult: "You already own this item." }).owned, true);
assert.match(ref(200, { purchased: false, reason: "NotForSale" }).message, /off sale/);
assert.equal(ref(200, { purchased: false, errorMessage: "FaeRequired" }).openPage, true);
assert.equal(ref(200, { purchased: false, reason: "TwoStepVerificationRequired" }).openPage, true);
assert.equal(ref(200, { purchased: false, purchaseResult: "Flooded" }).code, "Flooded");
assert.equal(ref(429, null).code, "Flooded");
assert.match(ref(200, { failureReason: "x", expirationTimeInMinutes: 30 }).message, /30 min/);
assert.equal(ref(200, { purchased: false, purchaseResult: "Something new" }).kind, "refused");
assert.match(ref(200, { purchased: false, purchaseResult: "Something new" }).message, /Something new/);
// 0.8.0 called this "refused: Nothing was bought", which nobody can know: Buy then worked again with a new key. "unknown" keeps it on record.
assert.equal(ref(200, { purchased: true, statusCode: 500 }).kind, "unknown", "an error status inside a 200 is not a success, and not a promise that nothing was bought");
assert.equal(ref(403, { errors: [{ code: 0, message: "Challenge is required to authorize the request" }] }).openPage, true);
assert.equal(ref(401, null).code, "LoggedOut");
assert.match(ref(400, { errors: [{ code: 1, message: "Bad <b>thing</b>" }] }).message, /Bad <b>thing<\/b>/, "Roblox text is passed through as text (h() renders text nodes)");
for (const s of [0, 500, 502, 503]) assert.equal(ref(s, null).kind, "unknown", `HTTP ${s}: unknown, never 'bought' or 'retry'`);
assert.equal(ref(200, { hello: 1 }).kind, "unknown");
assert.equal(ref(200, "not json").kind, "unknown");

// ── confirm numbers ──
assert.deepEqual(m.summary({ price: 55, balance: 1000 }), { price: "R$ 55", balance: "R$ 1,000", after: "R$ 945", short: 0, plus: null });
assert.deepEqual(m.summary({ price: 0, balance: 3 }), { price: "Free", balance: "R$ 3", after: "R$ 3", short: 0, plus: null });
assert.deepEqual(m.summary({ price: 250, balance: 100 }), { price: "R$ 250", balance: "R$ 100", after: null, short: 150, plus: null });
assert.equal(m.summary({ price: 250, balance: 250 }).after, "R$ 0");
assert.match(m.summary({ price: 100, balance: 500, plus: { plus: 90, pct: 10, assumed: true } }).plus, /^~R\$ 90 with Plus \(10% off\)/);
assert.equal(m.summary({ price: 100, balance: 500, plus: { plus: 100, pct: 10, assumed: false } }).plus, null, "no saving, no line");

// ── card label ──
assert.equal(m.cardLabel("55", false), "Buy");
assert.equal(m.cardLabel("1,250", false), "Buy");
assert.equal(m.cardLabel("Free", false), "Get");
assert.equal(m.cardLabel("Off Sale", false), null);
assert.equal(m.cardLabel("55", true), "View");

console.log("quickbuy: ok");
