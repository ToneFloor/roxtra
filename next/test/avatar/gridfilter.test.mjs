// The filters above Roblox's grid. Breaks when an off-sale item (Roblox often says price 0) counts as cheap, a Limited is judged by its old shop price,
// something Roblox says nothing about passes a filter, or a half-typed price hides everything.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";

const m = await load("features/avatar/classic/gridFilter.ts"), { classify } = await load("features/avatar/look/cost.ts");
const facts = (creator, row) => ({ ...classify(row), creator }), f = (p) => ({ ...m.NONE, ...p });
const cap = facts("Roblox", { price: 50, isOffSale: false }), old = facts("Bob", { price: 0, priceStatus: "Off Sale", isOffSale: true });
const crown = facts("Roblox", { price: 7, lowestResalePrice: 1584, isOffSale: true, itemRestrictions: ["Limited"] }), gone = facts("Roblox", { isOffSale: true, itemRestrictions: ["Collectible"] });

test("price", () => {
  assert.deepEqual([cap, old, crown, gone].map((x) => m.passes(x, f({ max: 100 }))), [true, false, false, false]);
  assert.deepEqual([cap, old, crown, gone].map((x) => m.passes(x, f({ min: 1000 }))), [false, false, true, false]);
  assert.deepEqual(["", "12", " 0 ", "-5", "1.5", "abc", "9".repeat(13)].map(m.typedPrice), [null, 12, 0, null, null, null, null]);
});
test("sale, Limited, creator", () => {
  assert.deepEqual([cap, old, crown, gone].map((x) => m.passes(x, f({ sale: "on" }))), [true, false, true, false]);
  assert.deepEqual([cap, old, crown, gone].map((x) => m.passes(x, f({ sale: "off" }))), [false, true, false, true]);
  assert.deepEqual([cap, old, crown, gone].map((x) => m.passes(x, f({ limited: true }))), [false, false, true, true]);
  assert.deepEqual([cap, old].map((x) => m.passes(x, f({ creator: " ROB " }))), [true, false]);
});
test("not known: passes no filter, and everything passes no filter at all", () => {
  for (const p of [{ sale: "off" }, { sale: "on" }, { min: 0 }, { limited: true }, { creator: "bob" }]) assert.equal(m.passes(null, f(p)), false);
  assert.equal(m.passes(null, m.NONE), true); assert.equal(m.inUse(f({ creator: "  " })), 0); assert.equal(m.inUse(f({ min: 1, max: 2, limited: true })), 2);
});
test("words in any order", () => {
  assert.ok(m.named("Red Valkyrie Helm", "helm RED")); assert.ok(!m.named("Red Valkyrie", "red cap")); assert.ok(m.named("x", ""));
});
