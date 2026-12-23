// The Wear / Take off plan of an item page: the assertions of 0.8.0's test/unit/itemblock.test.mjs, unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const w = await load("features/avatar/look/plan.ts");
test("wear and take off", () => {
  const hat = (id, n = "Hat") => ({ id, name: n, assetType: { id: 8, name: "Hat" } });
  const rules = { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 10 }, { id: 11, name: "Shirt", maxNumber: 1 }, { id: 2, name: "TShirt", maxNumber: 0 }] };
  const cur = { type: "R15", assets: [hat(1, "Old hat")], colors: null, scales: null };
  const t = { id: 2, name: "New hat", assetTypeId: 8 };
  const put = w.planWear(cur, t, true, rules);
  assert.deepEqual(put.assets.map((x) => x.id).sort(), [1, 2]);
  assert.ok(put.lines.some((l) => /Put on \(1\): New hat/.test(l)), put.lines.join("|"));
  const off = w.planWear(cur, { id: 1, name: "Old hat", assetTypeId: 8 }, false, rules);
  assert.deepEqual(off.assets, []);
  assert.ok(off.lines.some((l) => /Take off \(1\): Old hat/.test(l)));
  assert.match(w.planWear(cur, { id: 1, name: "Old hat", assetTypeId: 8 }, true, rules).error, /^Old hat is already on\.$/, "wearing it twice sends nothing");
  assert.match(w.planWear(cur, t, false, rules).error, /^New hat is not on\.$/, "taking off what is not worn sends nothing");
  assert.ok(w.planWear(cur, { id: 3, name: "Tee", assetTypeId: 2 }, true, rules).error, "types Roblox's API will not wear are refused before any request");
  const full = { ...cur, assets: Array.from({ length: 10 }, (_, i) => hat(100 + i)) };
  assert.match(w.planWear(full, t, true, rules).error, /limit/, "the accessory limit is explained, nothing is sent");
  const shirt = { ...cur, assets: [{ id: 9, name: "Old shirt", assetType: { id: 11, name: "Shirt" } }] };
  const sw = w.planWear(shirt, { id: 10, name: "New shirt", assetTypeId: 11 }, true, rules);
  assert.deepEqual(sw.assets.map((x) => x.id), [10], "a shirt replaces the shirt you wear");
  assert.equal(w.isWorn(cur, 1), true); assert.equal(w.isWorn(cur, 5), false);
});
