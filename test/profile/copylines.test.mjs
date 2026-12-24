// Copy outfit: what is owned, missing and buyable, the totals, and the exact list that would be bought.
// The purchases themselves: copyrun.test.mjs and test/catalog-buying/gate.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const C = await load("features/profile/copy/lines.ts");

test("groups, lines, bundles, totals, the plan and what is worn", () => {
// ── grouping ──
assert.equal(C.groupOf(8), "Accessories"); assert.equal(C.groupOf(46), "Accessories");
assert.equal(C.groupOf(11), "Clothing"); assert.equal(C.groupOf(67), "Clothing");
assert.equal(C.groupOf(79), "Head & face"); assert.equal(C.groupOf(18), "Head & face");
assert.equal(C.groupOf(28), "Body"); assert.equal(C.groupOf(51), "Animations"); assert.equal(C.groupOf(61), "Emotes"); assert.equal(C.groupOf(999), "Other");

// ── lines: owned vs missing ──
const items = [
  { id: 1, name: "Hat", typeId: 8 }, { id: 2, name: "Shirt", typeId: 11 }, { id: 3, name: "Free Tee", typeId: 2 },
  { id: 4, name: "Valk", typeId: 8 }, { id: 5, name: "Old Hat", typeId: 8 }, { id: 6, name: "Gone", typeId: 8 },
  { id: 7, name: "Torso", typeId: 27 }, { id: 8, name: "Left Arm", typeId: 29 }, { id: 9, name: "Dance", typeId: 61 }, { id: 1, name: "dup", typeId: 8 },
];
const rows = new Map([
  [1, { id: 1, name: "Hat", price: 100, priceStatus: "" }],
  [2, { id: 2, name: "Shirt", price: 5 }],
  [3, { id: 3, name: "Free Tee", price: 0, priceStatus: "Free" }],
  [4, { id: 4, name: "Valk", price: 0, priceStatus: "Off Sale", itemRestrictions: ["Limited"], lowestResalePrice: 25000 }],
  [5, { id: 5, name: "Old Hat", priceStatus: "Off Sale" }],
  [7, { id: 7, name: "Torso", priceStatus: "Off Sale" }],
  [8, { id: 8, name: "Left Arm", priceStatus: "Off Sale" }],
  [9, { id: 9, name: "Dance", price: 55 }],
]);
const owned = new Map([[1, true], [2, false], [3, false], [4, false], [5, false], [6, null], [7, false], [8, false], [9, false]]);
let lines = C.buildLines(items, rows, owned);
assert.equal(lines.length, 9, "duplicates dropped");
const st = Object.fromEntries(lines.map((l) => [l.id, l.status]));
assert.deepEqual(st, { 1: "owned", 2: "onsale", 3: "free", 4: "limited", 5: "offsale", 6: "unavailable", 7: "offsale", 8: "offsale", 9: "onsale" });
assert.equal(lines.find((l) => l.id === 4).price, 25000, "a Limited is priced at its lowest resale");
assert.equal(lines.find((l) => l.id === 9).group, "Emotes");
assert.deepEqual(C.buildLines([{ id: 6, name: "Gone", typeId: 8 }], rows, new Map()).map((l) => l.owned), [null], "no ownership answer = unknown, never owned");

// ── bundles for body parts ──
assert.deepEqual(C.bundleCandidates(lines), [7, 8]);
lines = C.attachBundles(lines, [
  { id: 192, name: "Korblox", row: { id: 192, name: "Korblox", price: 170 }, owned: false, assetIds: [7, 8, 77] },
  { id: 300, name: "Offsale pack", row: { id: 300, name: "Offsale pack", priceStatus: "Off Sale" }, owned: false, assetIds: [5] },
]);
const b = lines.find((l) => l.key === "Bundle:192");
assert.ok(b && b.status === "onsale" && b.price === 170 && b.covers === 2 && b.group === "Bundles");
assert.equal(lines.find((l) => l.id === 7).via, "Bundle:192");
assert.equal(lines.find((l) => l.id === 7).status, "inbundle");
assert.ok(!lines.some((l) => l.key === "Bundle:300"), "an off-sale bundle covers nothing");
assert.equal(lines.find((l) => l.id === 5).status, "offsale");
// a leg that is also sold alone comes with the bundle the arm needs: it must not be paid for twice; a bundle nobody needs changes nothing
{
  const two = C.buildLines([{ id: 21, name: "Leg", typeId: 30 }, { id: 22, name: "Arm", typeId: 28 }], new Map([[21, { id: 21, name: "Leg", price: 60 }], [22, { id: 22, name: "Arm", priceStatus: "Off Sale" }]]), new Map([[21, false], [22, false]]));
  const pack = (owned, assetIds) => [{ id: 400, name: "Pack", row: { id: 400, name: "Pack", price: 90 }, owned, assetIds }], pays = (l) => C.totals(l, 1000).missing.map((x) => x.key);
  assert.deepEqual(pays(C.attachBundles(two, pack(false, [21, 22]))), ["Bundle:400"]);
  assert.deepEqual(pays(C.attachBundles(two, pack(false, [21]))), ["Asset:21"]);
  assert.deepEqual(pays(C.attachBundles(two, pack(true, [21, 22]))), [], "yours: its parts come with it");
  assert.deepEqual(pays(C.attachBundles(two, pack(true, [21]))), [], "also when every part is sold alone"); // breaks if that shortcut skips a bundle you own
  const other = { ...pack(false, [21, 22])[0], id: 401 };
  assert.deepEqual(pays(C.attachBundles(two, [other, ...pack(true, [21, 22])])), [], "a second bundle isn't bought for parts you have");
  assert.equal(C.attachBundles(two, pack(true, [99])).length, 2, "a bundle that brings nothing gets no line");
}

// ── totals incl. Plus ──
const plus10 = (p) => ({ plus: Math.floor(p * 0.9), assumed: true });
let t = C.totals(lines, 1000, plus10);
assert.equal(t.items, 9); assert.equal(t.owned, 1);
assert.deepEqual(t.missing.map((l) => l.key), ["Asset:2", "Asset:3", "Asset:9", "Bundle:192"]);
assert.equal(t.missingRobux, 5 + 0 + 55 + 170);
assert.equal(t.plusRobux, 4 + 0 + 49 + 153, "Plus: floor 10% off per item, free stays free");
assert.equal(t.plusAssumed, true);
assert.equal(t.after, 1000 - 230);
assert.deepEqual(t.limiteds.map((l) => l.id), [4]);
assert.deepEqual(t.cantBuy.map((l) => l.id).sort(), [5, 6]);
t = C.totals(lines, null, null);
assert.equal(t.plusRobux, null); assert.equal(t.after, null);

// ── purchase plan ──
let plan = C.buyPlan(lines, new Set(), new Set());
assert.deepEqual(plan.map((l) => l.key), ["Asset:2", "Asset:3", "Asset:9", "Bundle:192"], "no Limited, no owned, no off-sale");
assert.ok(plan.every((l) => !l.resale));
plan = C.buyPlan(lines, new Set(["Asset:9"]), new Set(["Asset:4"]));
assert.deepEqual(plan.map((l) => l.key), ["Asset:2", "Asset:3", "Asset:4", "Bundle:192"], "excluded line gone, ticked Limited in");
assert.deepEqual(plan.find((l) => l.key === "Asset:4"), { key: "Asset:4", kind: "Asset", id: 4, name: "Valk", expected: 25000, resale: true });
assert.equal(C.planRobux(plan), 5 + 0 + 25000 + 170);
assert.deepEqual(C.buyPlan(lines, new Set(), new Set(["Asset:1", "Asset:5"])).map((l) => l.key).filter((k) => k === "Asset:1" || k === "Asset:5"), [], "opt-in only works on not-owned Limiteds");

// ── cap ──
const many = Array.from({ length: C.MAX_ITEMS + 1 }, (_, i) => ({ key: "Asset:" + i, kind: "Asset", id: i + 1, name: "x", expected: 1, resale: false }));
assert.equal(C.overCap(many, 0).length, 1, "one more than the most asks again");
assert.equal(C.overCap(many.slice(1), 0).length, 0);
{ const why = C.overCap([{ key: "a", expected: 1500 }], 1000); assert.equal(why.length, 1); assert.match(why[0], /R\$ 1,000/, "the reason names the limit"); }
assert.equal(C.overCap([{ key: "a", expected: 1000 }], 1000).length, 0, "exactly the cap is fine");

// ── ownedLook ──
const A = (id, t, name = "a" + id) => ({ id, name, assetType: { id: t, name: "T" + t } });
const target = { type: "R15", colors: { headColor3: "#FFFFFF" }, scales: { height: 1 }, assets: [A(1, 8), A(2, 11), A(7, 27), A(8, 29), A(51, 51)] };
const cur = { type: "R6", colors: null, scales: null, assets: [A(100, 8), A(127, 27), A(129, 29), A(151, 51), A(118, 18)] };
const ol = C.ownedLook(target, new Set([1, 8]), cur);
assert.deepEqual(ol.look.assets.map((a) => a.id), [1, 8, 127, 151], "owned target items + your current torso and idle anim (target's not owned); your hat/face are not kept");
assert.deepEqual(ol.left.map((a) => a.id), [2, 7, 51]);
assert.equal(ol.look.type, "R15"); assert.deepEqual(ol.look.colors, target.colors); assert.deepEqual(ol.look.scales, target.scales);

// ── emotes ──
assert.deepEqual(C.emotesOf({ emotes: [{ assetId: 9, assetName: "Dance", position: 1 }, { assetId: -1 }, null] }), [{ id: 9, name: "Dance", typeId: 61 }]);
assert.deepEqual(C.emotesOf({}), []);

});

const item = (id, typeId = 8) => ({ id, name: `Item ${id}`, typeId }), none = new Set();
test("a Limited without a resale listing has no price, whatever the shop once asked", () => {
  for (const row of [{ price: 7 }, { price: 7, lowestPrice: 7 }, { price: 7, priceStatus: "Off Sale", lowestResalePrice: 0 }]) {
    const [l] = C.buildLines([item(4)], new Map([[4, { id: 4, itemRestrictions: ["Limited"], ...row }]]), new Map([[4, false]]));
    assert.equal(l.status, "limited"); assert.equal(l.price, null);
    assert.deepEqual(C.buyPlan([l], none, new Set([l.key])), []);
  }
});
test("ownership unknown: never bought, not even a ticked Limited, and not counted as missing", () => {
  const lines = C.buildLines([item(1), item(2)], new Map([[1, { id: 1, price: 10 }], [2, { id: 2, itemRestrictions: ["Limited"], lowestResalePrice: 50 }]]), new Map([[1, null]]));
  assert.deepEqual(lines.map((l) => l.owned), [null, null]);
  assert.deepEqual(C.buyPlan(lines, none, new Set(["Asset:2"])), []);
  assert.equal(C.totals(lines, 100).missing.length, 0); assert.equal(C.totals(lines, 100).owned, 0);
});
test("prices that couldn't be read are unknown, not 'not available' and not free", () => {
  const [a, b] = C.buildLines([item(1), item(2)], null, new Map([[1, false], [2, true]]));
  assert.deepEqual([a.status, a.price, b.status], ["unknown", null, "owned"]);
  assert.deepEqual(C.buyPlan([a, b], none, none), []);
});
test("a line with an open payment is not offered again", () => {
  const [l] = C.buildLines([item(1)], new Map([[1, { id: 1, price: 10 }]]), new Map([[1, false]]));
  assert.equal(C.buyPlan([l], none, none).length, 1);
  assert.equal(C.buyPlan([{ ...l, locked: true }], none, none).length, 0);
  assert.equal(C.totals([{ ...l, locked: true }], 100).missingRobux, 0);
});
test("a bundle whose ownership is unknown takes the parts but can't be bought", () => {
  const lines = C.attachBundles(C.buildLines([item(7, 27)], new Map(), new Map([[7, false]])), [{ id: 9, name: "B", row: { id: 9, price: 5 }, owned: null, assetIds: [7] }]);
  assert.equal(lines[0].via, "Bundle:9"); assert.deepEqual(C.buyPlan(lines, none, none), []);
});
test("a bundle is not offered while all its missing parts may be yours already (break: Robux for a part you have)", () => {
  const at = (...own) => C.attachBundles(C.buildLines([item(7, 27), item(8, 28)], new Map(), new Map([[7, own[0]], [8, own[1]]])), [{ id: 9, name: "B", row: { id: 9, price: 5 }, owned: own[2], assetIds: [7, 8] }]);
  const dark = at(null, null, false), b = dark.at(-1);
  assert.deepEqual([b.key, b.owned, b.covers, dark[0].via], ["Bundle:9", null, 2, "Bundle:9"]);
  assert.deepEqual([C.buyPlan(dark, none, none), C.totals(dark, 100).missingRobux], [[], 0]);
  assert.deepEqual(C.buyPlan(at(null, false, false), none, none).map((l) => l.key), ["Bundle:9"], "one part is surely missing");
  assert.equal(at(null, null, true).at(-1).status, "owned");
});
test("a part that is sold alone never makes a bundle buyable (break: R$ 900 for a torso that costs R$ 50)", () => {
  const at = (torso, arm) => C.attachBundles(C.buildLines([item(7, 27), item(8, 28)], new Map([[7, { id: 7, price: 50 }]]), new Map([[7, torso], [8, arm]])), [{ id: 9, name: "B", row: { id: 9, price: 900 }, owned: false, assetIds: [7, 8] }]);
  const buys = (l) => C.buyPlan(l, none, none).map((x) => x.key), dark = at(false, null);
  assert.deepEqual(dark.map((l) => [l.key, l.owned, l.via]), [["Asset:7", false, "Bundle:9"], ["Asset:8", null, "Bundle:9"], ["Bundle:9", null, undefined]]);
  assert.deepEqual([buys(dark), C.totals(dark, 1000).missingRobux], [[], 0]);
  assert.deepEqual([buys(at(false, false)), buys(at(null, false)), buys(at(false, true))], [["Bundle:9"], ["Bundle:9"], ["Asset:7"]], "once the answer is there");
});
test("Roblox's answers", () => {
  const p = C.parsePrices({ data: [{ id: 1, itemType: "Asset", price: 5, name: "A\u202e" }, { id: 1, itemType: "Bundle", price: 9 }, { id: "x" }, { id: 2, price: -5, lowestResalePrice: "7" }] }, "Asset");
  assert.deepEqual([...p.keys()], [1, 2]); assert.equal(p.get(1).price, 5); assert.equal(p.get(1).name, "A");
  assert.equal(p.get(2).price, undefined); assert.equal(p.get(2).lowestResalePrice, undefined);
  assert.throws(() => C.parsePrices({ errors: [] }, "Asset"), "an error body is not an empty catalog");
  const sale = C.parsePrices({ data: [{ id: 4, itemRestrictions: ["Collectible"], lowestResalePrice: 9, collectibleItemId: "aa-4" }, { id: 5, price: 3, collectibleItemId: "aa-5" }] }, "Asset");
  assert.deepEqual(C.buildLines([item(4, 8), item(5, 8)], sale, new Map([[4, false], [5, false]])).map((l) => l.item), ["aa-4", undefined], "only a Limited is resold, under this id");
  assert.deepEqual(C.parseBundle({ data: [{ id: 5, bundleType: "UserOutfit", items: [] }, { id: 6, name: "Real", items: [{ id: 7, type: "Asset" }, { id: 8, type: "UserOutfit" }] }] }), { id: 6, name: "Real", assetIds: [7] });
  assert.equal(C.parseBundle({ data: [] }), null);
});
