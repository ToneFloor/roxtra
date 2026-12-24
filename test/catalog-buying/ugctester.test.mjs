// Ids out of pasted text and links, the avatar that is shown, and what the lookups give back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const m = await load("features/catalog-buying/tester/look.ts");

test("pasted ids, and the avatar that is shown", () => {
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
assert.equal(m.parseRefs(Array.from({ length: m.MAX_REFS + 20 }, (_, i) => i + 1).join(" ")).length, m.MAX_REFS);
assert.deepEqual(m.parseRefs(null), []);

// ── composeLook ──
const me = { playerAvatarType: "R15", scales: { height: 1 }, bodyColor3s: { headColor3: "11AA55" },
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
  const { avatar } = m.composeLook({ base: null, items: [{ id: 5, name: "Pants", assetTypeId: 12, on: true }], rig: "R6", color: "#12ab9f" });
  assert.equal(avatar.playerAvatarType, "R6", "rig switch");
  assert.deepEqual(Object.values(avatar.bodyColor3s), Array(6).fill("12AB9F"), "one colour on all six parts");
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
// a picture, something that moves and an unknown kind each have their own reason
assert.ok(m.whyNot(1) && m.whyNot(61) && m.whyNot(0)); assert.equal(new Set([1, 61, 0].map(m.whyNot)).size, 3); assert.equal(m.whyNot(13), m.whyNot(1));
for (const t of [48, 56, 78]) assert.equal(m.whyNot(t), m.whyNot(61));
});

test("a bundle that is also sold as single parts, unknown ids and at most 10 lone lookups", async () => {
  const { fakePage, fakeRoblox } = await import("../kit.mjs"); fakePage();
  const asked = fakeRoblox((q) => q.url.includes("/items/details") ? { json: { data: q.body.items.filter((i) => i.id < 100).map((i) => ({ id: i.id, itemType: "Asset", name: `A${i.id}`, assetType: 8 })) } }
    : q.url.includes("/bundles/900/") ? { json: { items: [{ id: 1, type: "Asset" }, { id: 2, type: "Asset" }] } } : q.url.includes("economy") ? { json: { Name: "Decal", AssetTypeId: 13 } } : { status: 404 });
  const F = await load("features/catalog-buying/tester/find.ts"), life = { signal: new AbortController().signal };
  const got = await F.find(life, [{ id: 5, kind: "asset" }, { id: 900, kind: "bundle" }, { id: 901, kind: "bundle" }, ...Array.from({ length: 12 }, (_, i) => ({ id: 200 + i, kind: "asset" }))]);
  assert.deepEqual(got[0], [{ id: 5, name: "A5", assetTypeId: 8, on: true }]);
  assert.deepEqual(got[1].map((p) => [p.id, p.from]), [[1, 900], [2, 900]]); assert.deepEqual(got[2], [], "a bundle nobody knows");
  assert.ok(asked.filter((q) => q.url.includes("/items/details")).length <= 2, "ids go together, not one request each");
  assert.equal(asked.filter((q) => q.url.includes("economy")).length, 10);
  assert.ok(got.slice(3).every(([p]) => p.assetTypeId === 13 || p.assetTypeId === 0));
});
// Breaks if the window says "not found" about something Roblox gave no answer for.
test("no answer is not the same as not found", async () => {
  const { fakePage, fakeRoblox } = await import("../kit.mjs"); fakePage(); fakeRoblox(() => ({ status: 503 }));
  const F = await load("features/catalog-buying/tester/find.ts"), got = await F.find({ signal: new AbortController().signal }, [{ id: 5, kind: "asset" }, { id: 900, kind: "bundle" }]);
  assert.equal(got[0][0].lost, true); assert.equal(got[1], null);
});

// Breaks if a long paste loses what is over the limit without a word, or a number too long for JavaScript becomes another item.
test("ids over the limit are kept apart, and none is rounded", async () => {
  const { takeRefs, MAX_REFS } = await load("features/catalog-buying/tester/refs.ts"), { refs, rest } = takeRefs(Array.from({ length: MAX_REFS + 2 }, (_, i) => i + 1).join(" "));
  assert.equal(refs.length, MAX_REFS); assert.deepEqual(rest.map((r) => r.id), [MAX_REFS + 1, MAX_REFS + 2]);
  assert.deepEqual(takeRefs("9007199254740993 /bundles/9007199254740993").refs, []);
});
