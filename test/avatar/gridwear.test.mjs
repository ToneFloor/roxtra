// Equip multiple accessories (Roblox's grid) + Advanced panel planning: look/plan.ts. No network.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const g = await load(null, { code: `export * from "./features/avatar/look/plan"; export * from "./features/avatar/look/refine";` });

// avatar-rules as served live 2026-12-19 (shape and values; trimmed to the types used here)
const W = [[2, "T-Shirt", 1], [8, "Hat", 3], [11, "Shirt", 1], [12, "Pants", 1], [27, "Torso", 1], [41, "Hair Accessory", 1], [42, "Face Accessory", 1], [43, "Neck Accessory", 1], [44, "Shoulder Accessory", 1], [45, "Front Accessory", 1], [46, "Back Accessory", 1], [47, "Waist Accessory", 1], [61, "Emote Animation", 0],
  [64, "T-Shirt Accessory", 1], [65, "Shirt Accessory", 1], [66, "Pants Accessory", 1], [67, "Jacket Accessory", 1], [68, "Sweater Accessory", 1], [69, "Shorts Accessory", 1], [70, "Left Shoe Accessory", 1], [71, "Right Shoe Accessory", 1], [72, "Dress Skirt Accessory", 1]];
const bound = (p, r, s) => ({ position: { xPosition: p, yPosition: p, zPosition: p }, rotation: { xRotation: r, yRotation: r, zRotation: r }, scale: { xScale: s, yScale: s, zScale: s } });
const RULES = { wearableAssetTypes: W.map(([id, name, maxNumber]) => ({ id, name, maxNumber })), accessoryRefinementTypes: [8, 42, 43, 44, 45, 46],
  accessoryRefinementLowerBounds: { Hat: bound(-0.25, -30, 0.8), FaceAccessory: bound(-0.25, -30, 0.8), BackAccessory: { ...bound(-0.25, -30, 0.8), rotation: { xRotation: -15, yRotation: -30, zRotation: -30 } } },
  accessoryRefinementUpperBounds: { Hat: bound(0.25, 30, 1.2), FaceAccessory: bound(0.25, 30, 1.2), BackAccessory: bound(0.25, 30, 1.2) } };
const A = (id, t, name = "n" + id, extra = {}) => ({ id, name, assetType: { id: t, name: W.find((w) => w[0] === t)?.[1] ?? "T" + t }, ...extra });

// ── limits from avatar-rules ──
assert.deepEqual(g.gridCaps(RULES), { accessories: 10, layered: 9 }, "Hat 3 + seven single accessory slots = 10; nine layered slots (capped at 10)");
assert.deepEqual(g.gridCaps(null), { accessories: 10, layered: 10 }, "no rules: the documented 10 / 10");
assert.deepEqual(g.gridCaps({ wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 5 }, { id: 41, name: "Hair", maxNumber: 2 }] }).accessories, 7, "follows the rules when Roblox changes them");
assert.equal(g.gridCaps({ wearableAssetTypes: W.map(([id, name]) => ({ id, name, maxNumber: 4 })) }).layered, 10, "layered never above MAX_LAYERED");
// the check can fail: a cap ignoring the rules would give 10 for the 7 above
assert.notEqual(g.gridCaps({ wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 1 }] }).accessories, 10);
assert.equal(g.isStackType(8), true); assert.equal(g.isStackType(41), true); assert.equal(g.isStackType(65), true); assert.equal(g.isStackType(11), false); assert.equal(g.isStackType(27), false);

// ── add / remove list ──
const worn = [A(1, 8, "Cap"), A(2, 11, "Old Shirt"), A(3, 41, "Hair A")];
let t = g.toggleItem(worn, A(9, 8, "Fedora"), RULES);
assert.equal(t.action, "add");
assert.deepEqual(t.assets.map((a) => a.id).sort(), [1, 2, 3, 9], "a second hat is ADDED, the first stays");
assert.match(g.toastText(t, A(9, 8, "Fedora"), RULES), /\b2 hats\b/);
t = g.toggleItem(worn, A(4, 41, "Hair B"), RULES);
assert.deepEqual(t.assets.map((a) => a.id).sort(), [1, 2, 3, 4], "a second hair accessory stacks too (Roblox's own rule says 1)");
assert.match(g.toastText(t, A(4, 41), RULES), /\b2 hair accessories\b/);
t = g.toggleItem(worn, A(1, 8, "Cap"), RULES);
assert.equal(t.action, "remove"); assert.deepEqual(t.assets.map((a) => a.id), [2, 3], "clicking a worn hat takes only it off");
assert.match(g.toastText(t, A(1, 8), RULES), /\b0 hats\b/);
t = g.toggleItem(worn, A(5, 11, "New Shirt"), RULES);
assert.deepEqual(t.assets.map((a) => a.id).sort(), [1, 3, 5], "a shirt still REPLACES the shirt");
assert.deepEqual(t.replaced.map((a) => a.id), [2]);
assert.match(g.toastText(t, A(5, 11), RULES), /\b1 shirt\b.*Old Shirt/);
assert.match(g.toggleItem(worn, A(6, 61), RULES).error, /n6/, "emotes (maxNumber 0) are never sent");
// over the limit: ten accessories worn, an eleventh is refused (nothing to send)
const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => A(100 + i, [8, 41, 42, 43, 44, 45, 46, 47, 8, 8][i - 1]));
const over = g.toggleItem(ten, A(200, 42, "Glasses"), RULES);
assert.match(over.error, /Glasses.*\b10\b/);
assert.equal(g.toggleItem(ten, A(101, 8), RULES).action, "remove", "at the limit you can still take one off");
// layered: gets meta.order, other layered keep theirs
t = g.toggleItem([A(1, 65, "Tee", { meta: { order: 10, version: 1 } })], A(2, 67, "Jacket"), RULES);
assert.equal(t.assets.find((a) => a.id === 2).meta.order, 12);

// ── wear by id ──
const many = g.addMany(worn, [A(1, 8, "Cap"), A(7, 8, "Top Hat"), A(8, 42, "Glasses")], RULES);
assert.deepEqual(many.added.map((a) => a.id), [7, 8]);
assert.equal(many.errors.length, 1); assert.match(many.errors[0], /Cap/);
assert.deepEqual(many.assets.map((a) => a.id).sort((a, b) => a - b), [1, 2, 3, 7, 8]);

// ── layered order ──
const lay = [A(1, 65, "Tee", { meta: { order: 10 } }), A(2, 67, "Jacket", { meta: { order: 12 } }), A(3, 8, "Cap")];
const moved = g.moveLayer(lay, 1, "out");
assert.ok(moved.find((a) => a.id === 1).meta.order > moved.find((a) => a.id === 2).meta.order, "tee now over the jacket");
assert.equal(moved.find((a) => a.id === 1).meta.puffiness, 1, "full layered meta (order, puffiness, version) is sent");
assert.equal(g.moveLayer(lay, 2, "out"), null, "outermost cannot go further out");
const placed = g.placeLayer(lay, [1, 2], 2, 0);
assert.ok(placed.find((a) => a.id === 2).meta.order < placed.find((a) => a.id === 1).meta.order, "drag jacket to the inside");
assert.equal(g.placeLayer(lay, [1, 2], 2, 1), null);

// breaks when pulling equal layers apart takes the order of the hair or the makeup: that list is saved to the account
const tied = [A(1, 68, "Sweater", { meta: { order: 12 } }), A(2, 67, "Jacket", { meta: { order: 12 } }), A(3, 41, "Hair", { meta: { order: 13 } }), A(4, 88, "Blush", { meta: { order: 11 } })];
const free = g.moveLayer(tied, 1, "out"), at = (id) => free.find((a) => a.id === id).meta.order;
assert.deepEqual([at(2), at(1), at(3), at(4)], [10, 12, 13, 11], "the two layers part, under the hair, beside the makeup"); assert.equal(tied[0].meta.order, 12, "the list that came in is not changed");

// breaks when putting on a layer moves one that did not have to, or lies anywhere but inside those with its number: that list is saved to the account
const on = g.toggleItem([A(1, 65, "Shirt", { meta: { order: 10 } }), A(2, 67, "Jacket", { meta: { order: 12 } }), A(3, 41, "Hair", { meta: { order: 13 } }), A(5, 8, "Cap")], A(4, 65, "New"), { wearableAssetTypes: W.map(([id, name]) => ({ id, name, maxNumber: 4 })) });
assert.deepEqual(on.assets.map((a) => [a.id, a.meta?.order]), [[4, 10], [1, 11], [2, 12], [3, 13], [5, undefined]]);

// breaks when a list goes out with hair or a layer without an order: Roblox refuses the whole list, so nothing could be taken off
const bare = [A(1, 8, "Cap"), A(2, 41, "Hair"), A(3, 67, "Jacket")], orders = (l) => l.map((a) => a.meta?.order), look = { type: "R15", assets: bare, colors: null, scales: null };
assert.deepEqual(orders(g.toggleItem(bare, bare[0], RULES).assets), [13, 12], "one press"); assert.deepEqual(orders(g.planWear(look, { id: 1, name: "Cap", assetTypeId: 8 }, false, RULES).assets), [13, 12], "item page");
assert.deepEqual(orders(g.buildPlan(bare, [A(9, 61)], new Set([1]), RULES).assets), [13, 12], "every addition refused"); assert.deepEqual(orders(g.moveLayer([...bare, A(4, 68, "Sweater")], 3, "in")), [undefined, 13, 11, 12], "a layer moved");

// ── accessory adjust (position / rotation / scale) ──
assert.equal(g.canRefine(RULES, 8), true); assert.equal(g.canRefine(RULES, 41), false, "hair is not in accessoryRefinementTypes");
const b = g.refineBounds(RULES, "Back Accessory");
assert.deepEqual(b.rotation.X, [-15, 30], "bounds keyed by the type name without spaces, per axis");
assert.deepEqual(g.refineBounds(RULES, "Neck Accessory").scale.Y, [0.8, 1.2], "missing bounds: the range Roblox publishes for nearly every type");
const adj = g.withRefine(worn, 1, { position: { X: 1, Y: -0.1, Z: 0 }, rotation: { X: 90, Y: 0, Z: -5 }, scale: { X: 2, Y: 1.1, Z: NaN } }, RULES);
assert.deepEqual(adj.assets[0].meta, { version: 1, position: { X: 0.25, Y: -0.1, Z: 0 }, rotation: { X: 30, Y: 0, Z: -5 }, scale: { X: 1.2, Y: 1.1, Z: 1 } }, "clamped to the bounds, NaN -> default");
assert.deepEqual(adj.assets.slice(1), worn.slice(1), "other items untouched");
const stuck = g.withRefine(worn, 3, g.REFINE_DEFAULT, RULES).error, gone = g.withRefine(worn, 99, g.REFINE_DEFAULT, RULES).error;
assert.ok(stuck && gone && stuck !== gone, "a type that can't be moved and an item that is gone: two different reasons");
assert.deepEqual(g.refineOf(A(1, 8, "x", { meta: { position: { X: 0.1, Y: 0, Z: 0 } } })).scale, { X: 1, Y: 1, Z: 1 });
console.log("gridwear: ok");
