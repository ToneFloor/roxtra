// Breaks if: a Robux pack shows as an item of the shop, a pass and a product with the same id are mixed up, a used or old discount is shown, or an
// off-sale pass shows a price.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load("", { code: 'export * from "./features/games/logic/shop"; export * from "./features/games/logic/items";' }), NOW = Date.parse("2026-12-21T12:00:00Z");

test("shop categories", () => {
  const c = m.parseShop({ categories: [{ name: "Boosts", items: [{ type: "Product", id: 5 }, { type: "GamePass", id: 5 }, { type: "Robux", id: 9 }] }, { name: "Robux", items: [{ type: "Robux", id: 9 }] }, { items: [{ type: "GamePass", id: 6 }] }] });
  assert.deepEqual(c.map((x) => [x.name, [...x.keys]]), [["Boosts", ["product 5", "pass 5"]], ["More", ["pass 6"]]]);
  assert.throws(() => m.parseShop({}));
});
test("discounts", () => {
  const o = (title, over = {}) => ({ offerStatus: "AVAILABLE", expirationTimeInUTC: null, presentationData: [{ type: "BANNER", banner: { title, modal: { body: "b" } } }], ...over });
  const got = m.parseOffers({ offers: [o("A"), o("used", { offerStatus: "REDEEMED" }), o("old", { expirationTimeInUTC: "2026-12-01T00:00:00Z" }), o("", {}), o("B", { expirationTimeInUTC: "2026-12-25T00:00:00Z" }), null] }, NOW);
  assert.deepEqual(got.map((x) => [x.title, x.text, x.ends]), [["A", "b", null], ["B", "b", Date.parse("2026-12-25T00:00:00Z")]]);
  assert.throws(() => m.parseOffers({ errors: [] }, NOW));
});
test("the record of a pass", () => {
  const r = { Name: "VIP", Description: "d", PriceInRobux: 50, IsForSale: false, IconImageAssetId: 3, Creator: { Name: "g", CreatorTargetId: 4, CreatorType: "Group" } };
  const p = m.parsePassRecord(r);
  assert.deepEqual([p.price, p.maker, p.placeId], [null, { id: 4, name: "g", type: "Group" }, null]);
  assert.equal(m.parsePassRecord({ ...r, IsForSale: true }).price, 50);
  assert.throws(() => m.parsePassRecord({ errors: [{ code: 1 }] }));
});
