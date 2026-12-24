// Pasted text into ids, a look's items into groups, and the faults in comparing and checking that nobody would notice.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const [{ parseRefs, cutText, MAX_REFS }, { groupAssets, isShowcaseAsset }, { diffLooks, whole, describeDiff }, { validateScales, scaleRule }] = await Promise.all(["refs", "groups", "diff", "body"].map((f) => load(`features/avatar/look/${f}.ts`)));
const A = (id, type, meta) => ({ id, name: `n${id}`, assetType: { id: type, name: "T" }, ...(meta ? { meta } : {}) });

test("every way to write an item", () => {
  const asset = ["12", "https://www.roblox.com/catalog/12/Red-Cap", "roblox.com/de/catalog/12", "https://www.roblox.com/library/12/x", "https://create.roblox.com/store/asset/12", "https://create.roblox.com/marketplace/asset/12/x",
    "https://create.roblox.com/creations/store/12/configure", "https://create.roblox.com/creations/catalog/12", "rbxassetid://12", "RBXASSETID://12", "https://assetdelivery.roblox.com/v1/asset/?id=12", "https://x.com/a?b=1&assetId=12", "HTTPS://WWW.ROBLOX.COM/CATALOG/12?a=7"];
  for (const t of asset) assert.deepEqual(parseRefs(t), [{ id: 12, kind: "asset" }], t);
  assert.deepEqual(parseRefs("https://www.roblox.com/de/bundles/12/Knight"), [{ id: 12, kind: "bundle" }]);
  assert.deepEqual(parseRefs("3, 1;2\n1\r\nroblox.com/bundles/1").map((r) => r.kind[0] + r.id), ["a3", "a1", "a2", "b1"], "in order, each once; an item and a bundle are two");
  for (const t of ["", " ,;", "hat", "0", "-5", "1.5", "12ab", "roblox.com/catalog/12ab", "roblox.com/users/12/profile", "x?grid=12"]) assert.deepEqual(parseRefs(t), [], t);
  assert.deepEqual(parseRefs("9007199254740993 9007199254740991").map((r) => r.id), [9007199254740991], "a rounded id would be another item");
  assert.equal(parseRefs(Array.from({ length: 999 }, (_, i) => i + 1).join(" ")).length, MAX_REFS);
  const some = (n) => Array.from({ length: n }, (_, i) => i + 1).join(" "); assert.equal(cutText(`${some(MAX_REFS)} 1`), "", "one twice is not one more"); assert.match(cutText(some(MAX_REFS + 1)), new RegExp(`\\b${MAX_REFS}\\b`));
});
test("no item is lost or listed twice", () => {
  const all = Array.from({ length: 120 }, (_, i) => A(i + 1, i)), groups = groupAssets(all), title = (type) => groups.find((g) => g.items.some((a) => a.assetType.id === type)).title;
  assert.deepEqual(groups.flatMap((g) => g.items.map((a) => a.id)).sort((a, b) => a - b), all.map((a) => a.id));
  assert.deepEqual(groups.map((g) => g.title), ["Accessories", "Clothing", "Layered clothing", "Head & face", "Body", "Animations & emotes", "Gear", "Other"]);
  for (const t of [17, 18, 76, 77, 79, 88, 89, 90]) assert.equal(title(t), "Head & face");
  assert.deepEqual(groupAssets([A(1, 8)]).map((g) => g.title), ["Accessories"], "no empty groups");
  assert.deepEqual([8, 11, 65, 18, 88, 19, 17, 27, 61, 999].map((t) => isShowcaseAsset(A(1, t))), [true, true, true, true, true, true, false, false, false, false]);
});
test("extras: defaults are no change, a real one is, and one taken away shows", () => {
  const L = (...assets) => ({ type: null, assets, colors: null, scales: null }), moved = { version: 1, position: { X: 0.1, Y: 0, Z: 0 } }, n = (a, b) => diffLooks(L(a), b).metaChanged.length;
  const plain = { version: 3, position: { Z: 0, X: 0, Y: 0 }, scale: { X: 1, Y: 1, Z: 1 }, order: 13, puffiness: 1, headShape: null, x: false };
  assert.equal(n(A(1, 41), L(A(1, 41, plain))), 0); assert.equal(n(A(1, 41), L(A(1, 41, { order: 12 }))), 1); assert.equal(n(A(1, 41), L(A(1, 41, { puffiness: 0 }))), 1); assert.equal(n(A(1, 79), L(A(1, 79, { headShape: "a" }))), 1);
  assert.equal(n(A(1, 8), L(A(1, 8, moved))), 1); assert.equal(n(A(1, 8, moved), L(A(1, 8))), 0, "does not say"); assert.equal(n(A(1, 8, moved), whole(L(A(1, 8)))), 1, "says: all defaults");
  const many = describeDiff(diffLooks(L(), L(...Array.from({ length: 40 }, (_, i) => A(i + 1, 8)))))[0]; for (let i = 1; i <= 40; i++) assert.match(many, new RegExp(`\\bn${i}\\b`), "every item is named");
});
test("sizes: a broken rule from Roblox does not let everything through", () => {
  const now = { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, ask = (input, rule) => validateScales(input, now, rule && { scales: { height: rule } });
  for (const r of [{}, { min: null, max: null, increment: 0.01 }, { min: 0.9 }]) { assert.equal(ask({ height: "5" }, r).ok, false); assert.equal(scaleRule("height", { scales: { height: r } }).max, 1.05); }
  assert.equal(ask({ height: "1.05" }, { min: 0.8999999761581421, max: 1.0499999523162842, increment: 0.009999999776482582 }).scales.height, 1.05, "a border as a rounded number");
  assert.equal(ask({ height: "1.054" }).scales.height, 1.05); assert.equal(ask({ height: "1.06" }).ok, false); assert.equal(ask({ height: "" }).ok, true); assert.equal(ask({ height: " " }).ok, false);
  const mixed = ask({ bodyType: "7", width: "0.8" }); assert.deepEqual([mixed.ok, mixed.scales.width, mixed.scales.bodyType], [false, 0.8, 0]); assert.match(mixed.errors[0], /^Body type.*7.*0.*1/);
});
