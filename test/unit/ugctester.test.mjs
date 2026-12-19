// UGC Tester logic (src/shared/ugcTester.ts): ids out of pasted text and links, and the composed avatar definition.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/ugcTester.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// ── parseRefs ──
assert.deepEqual(m.parseRefs("123 456,789;123"), [{ id: 123, kind: "asset" }, { id: 456, kind: "asset" }, { id: 789, kind: "asset" }], "numbers, any separator, duplicates dropped");
assert.deepEqual(m.parseRefs(`https://www.roblox.com/catalog/1028606/Red-Baseball-Cap
https://www.roblox.com/de/catalog/5/x
https://www.roblox.com/bundles/192/Rthro
https://www.roblox.com/library/77/x
https://create.roblox.com/store/asset/88/Hat
https://create.roblox.com/dashboard/creations/store/99/configure
rbxassetid://111 https://www.roblox.com/item.aspx?id=222`).map((r) => r.kind[0] + r.id),
["a1028606", "a5", "b192", "a77", "a88", "a99", "a111", "a222"]);
assert.deepEqual(m.parseRefs("https://www.roblox.com/bundles/5 5"), [{ id: 5, kind: "bundle" }, { id: 5, kind: "asset" }], "bundle 5 and asset 5 are different things");
assert.deepEqual(m.parseRefs("hello -5 0 1.5 https://example.com/x"), [], "nothing that is not an id");
assert.equal(m.parseRefs(Array.from({ length: 50 }, (_, i) => i + 1).join(" ")).length, m.MAX_REFS);
assert.deepEqual(m.parseRefs(null), []);

// ── composeLook ──
const me = { playerAvatarType: "R15", scales: { height: 1 }, bodyColor3s: { headColor3: "FFCC99" },
  assets: [{ id: 1, assetType: { id: 11, name: "Shirt" } }, { id: 2, assetType: { id: 8, name: "Hat" } }] };
const frozen = JSON.stringify(me);
{
  const { avatar, skipped } = m.composeLook({ base: me, items: [
    { id: 10, name: "New shirt", assetTypeId: 11, on: true },
    { id: 11, name: "Hat 2", assetTypeId: 8, on: true },
    { id: 12, name: "Off", assetTypeId: 12, on: false },
    { id: 13, name: "Emote", assetTypeId: 61, on: true },
  ], rig: null, color: null });
  assert.deepEqual(avatar.assets.map((a) => a.id), [2, 10, 11], "shirt replaced, hat stacked, switched-off item left out");
  assert.deepEqual(skipped, [13], "an emote cannot be shown on a still model");
  assert.equal(avatar.playerAvatarType, "R15");
  assert.equal(JSON.stringify(me), frozen, "the base is never changed");
}
{
  const { avatar } = m.composeLook({ base: null, items: [{ id: 5, name: "Pants", assetTypeId: 12, on: true }], rig: "R6", color: "#a05f35" });
  assert.equal(avatar.playerAvatarType, "R6", "rig switch");
  assert.deepEqual(Object.values(avatar.bodyColor3s), Array(6).fill("A05F35"), "one colour on all six parts");
  assert.deepEqual(avatar.assets.map((a) => [a.id, a.assetType.id]), [[5, 12]], "mannequin + the item");
}
{
  // classic head and dynamic head replace each other; later items win
  const { avatar } = m.composeLook({ base: { ...me, assets: [{ id: 3, assetType: { id: 17, name: "Head" } }] }, items: [{ id: 30, name: "Dyn", assetTypeId: 79, on: true }], rig: null, color: "nope" });
  assert.deepEqual(avatar.assets.map((a) => a.id), [30]);
  assert.deepEqual(avatar.bodyColor3s, me.bodyColor3s, "a bad colour keeps the body colours");
}
assert.equal(m.layeredOnR6({ base: me, items: [{ id: 1, name: "", assetTypeId: 67, on: true }], rig: "R6", color: null }), true);
assert.equal(m.layeredOnR6({ base: me, items: [{ id: 1, name: "", assetTypeId: 67, on: true }], rig: null, color: null }), false);
assert.equal(m.hex6("#abcdef"), "ABCDEF"); assert.equal(m.hex6("abc"), null);
assert.match(m.whyNot(1), /Shirt, Pants or T-Shirt id/);
assert.match(m.whyNot(61), /emotes/i);
console.log("ugctester: ok");
