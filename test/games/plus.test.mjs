// The with-Plus price of a pass: ported from test/unit/gamestore.test.mjs, checks unchanged.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load("", { code: 'export * from "./features/games/logic/items"; export * from "./features/games/logic/plus";' });
const pass = (o) => ({ id: 1, productId: 11, name: "A", isForSale: true, price: 50, userBasePriceInRobux: 50, priceDiscountDetails: [], isOwned: false, displayName: "A", displayDescription: "", displayIconImageAssetId: 9, ...o });
const items = m.normalizePasses([
  pass({ id: 1, displayName: "Zebra Pass", price: 300, userBasePriceInRobux: 300 }),
  pass({ id: 2, displayName: "apple pass", price: 50, userBasePriceInRobux: 50, isOwned: true }),
  pass({ id: 3, displayName: "Off Sale 10", isForSale: false, price: null, userBasePriceInRobux: 0 }),
  pass({ id: 4, displayName: "Sale pass", price: 80, userBasePriceInRobux: 100 }),
]);

// ── Plus price ──
const tier10 = { pct: 10, assumed: false, member: false, label: "" };
assert.equal(m.plusFor(items[0], tier10).plus, 270, "300 -> 270");
assert.equal(m.plusFor(items[0], tier10).save, 30);
assert.equal(m.plusFor(items[0], null), null, "no tier -> nothing");
assert.equal(m.plusFor(items[2], tier10), null, "off sale -> nothing");
assert.equal(m.plusFor(items[1], tier10), null, "owned pass (price 50) gets no Plus price");
assert.equal(m.plusFor({ ...items[1], owned: false }, tier10).plus, 45, "same pass unowned: 50 -> 45");
assert.equal(m.plusFor(items[3], tier10).plus, 80, "already discounted by Roblox: not discounted twice");
assert.equal(m.plusFor(items[3], tier10).applied, true);
assert.equal(m.plusFor(items[0], { ...tier10, member: true }), null, "a member's pass that Roblox did not cut has no discount");
assert.equal(m.plusFor(items[3], { ...tier10, member: true }).applied, true);
assert.equal(m.plusFor(m.normalizePasses([pass({ id: 20, price: 0, userBasePriceInRobux: 0 })])[0], tier10), null, "free -> nothing");
assert.equal(m.plusFor(m.normalizePasses([pass({ id: 21, price: 2_000_000, userBasePriceInRobux: 2_000_000 })])[0], tier10), null, "over 1,000,000 -> nothing");
assert.equal(m.plusFor(items[0], { ...tier10, pct: 20 }).plus, 240);
