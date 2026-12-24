// Port of test/unit/aved.test.mjs: the staged editor's rules, handle maths and lists. Assertions as they were; new ones at the end.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const at = (names) => load(null, { code: names.map((n) => `export * from "./features/avatar/${n}";`).join("\n") });
const E = await at(["look/draft", "look/gizmo", "look/recent"]), AE = await at(["look/steps"]), G = await at(["look/refine"]);
const { TAB_CSS } = await at(["staged/tabicons"]);
const A3 = { ...await at(["viewer/model.shared"]), ...await at(["viewer/obj"]) };

const bound = (p, r, s) => ({ position: { xPosition: p, yPosition: p, zPosition: p }, rotation: { xRotation: r, yRotation: r, zRotation: r }, scale: { xScale: s, yScale: s, zScale: s } });
const W = [[2, "T-Shirt", 1], [8, "Hat", 3], [11, "Shirt", 1], [12, "Pants", 1], [41, "Hair Accessory", 1], [42, "Face Accessory", 1], [43, "Neck Accessory", 1], [44, "Shoulder Accessory", 1], [45, "Front Accessory", 1], [46, "Back Accessory", 1], [47, "Waist Accessory", 1], [65, "Shirt Accessory", 1], [67, "Jacket Accessory", 1], [79, "Dynamic Head", 1]];
const RULES = { wearableAssetTypes: W.map(([id, name, maxNumber]) => ({ id, name, maxNumber })), accessoryRefinementTypes: [8, 42, 43, 44, 45, 46],
  accessoryRefinementLowerBounds: { Hat: bound(-0.25, -30, 0.8) }, accessoryRefinementUpperBounds: { Hat: bound(0.25, 30, 1.2) } };
const A = (id, t, extra = {}) => ({ id, name: "n" + id, assetType: { id: t, name: W.find((w) => w[0] === t)?.[1] ?? "T" + t }, ...extra });
const REF = (p = [0, 0, 0], r = [0, 0, 0], s = 1) => ({ position: { X: p[0], Y: p[1], Z: p[2] }, rotation: { X: r[0], Y: r[1], Z: r[2] }, scale: { X: s, Y: s, Z: s } });
const near = (a, b, eps = 1e-6, msg = "") => assert.ok(Math.abs(a - b) < eps, `${msg} ${a} vs ${b}`);
const nearV = (a, b, eps = 1e-6, msg = "") => a.forEach((x, i) => near(x, b[i], eps, msg + "[" + i + "]"));
const t = test;

// ── History ──
t("history: record / undo / redo / cap / clear", () => {
  const h = new E.History(3);
  assert.equal(h.canUndo, false);
  h.record("a"); h.record("b");
  assert.equal(h.undo("c"), "b"); assert.equal(h.canRedo, true);
  assert.equal(h.redo("b"), "c"); assert.equal(h.canRedo, false);
  h.record("x"); h.record("y"); h.record("z");
  const full = new E.History(3); for (const x of ["a", "b", "c", "d"]) full.record(x);
  assert.deepEqual([full.undo("e"), full.undo("d"), full.undo("c"), full.undo("b")], ["d", "c", "b", undefined], "room for 3: the oldest is dropped");
  h.undo("w"); h.record("v");
  assert.equal(h.canRedo, false, "a new edit clears redo");
  assert.equal(h.undo("q"), "v");
  h.clear(); assert.equal(h.canUndo || h.canRedo, false);
  assert.equal(h.undo("q"), undefined, "nothing to undo");
});

// ── draft: same look, staging, facial animation ──
const BASE = [A(1, 8), A(2, 11), A(3, 65, { meta: { order: 10, version: 1 } })];
t("sameLook ignores order, sees meta changes", () => {
  assert.ok(E.sameLook(BASE, [...BASE].reverse()));
  assert.ok(!E.sameLook(BASE, BASE.map((a) => (a.id === 3 ? { ...a, meta: { order: 11, version: 1 } } : a))));
  assert.ok(!E.sameLook(BASE, BASE.slice(1)));
});
t("stageToggle: hats stack, a worn one comes off, a shirt replaces, limit refuses", () => {
  const add = E.stageToggle(BASE, A(9, 8), RULES);
  assert.deepEqual(add.assets.map((a) => a.id).sort(), [1, 2, 3, 9]);
  assert.deepEqual(E.stageToggle(BASE, BASE[0], RULES).assets.map((a) => a.id), [2, 3]);
  const sh = E.stageToggle(BASE, A(8, 11), RULES);
  assert.deepEqual(sh.assets.map((a) => a.id).sort(), [1, 3, 8]); assert.deepEqual(sh.replaced.map((a) => a.id), [2]);
  const ten = [41, 42, 43, 44, 45, 46, 47, 8, 8, 8].map((ty, i) => A(100 + i, ty));
  assert.ok("error" in E.stageToggle(ten, A(200, 8), RULES), "11th accessory refused");
});
t("facial animation: staged as staticFacialAnimation on the dynamic head only", () => {
  const d = [A(1, 8), A(5, 79, { meta: { version: 1 } })];
  assert.equal(E.facialOn([A(1, 8)]), null);
  assert.equal(E.facialOn(d), true);
  const off = E.withFacial(d, false);
  assert.equal(off.find((a) => a.id === 5).meta.staticFacialAnimation, true); assert.equal(off[0], d[0], "other items untouched");
  assert.equal(E.facialOn(off), false);
  assert.equal(E.withFacial(off, true).find((a) => a.id === 5).meta.staticFacialAnimation, false);
});

// ── save payload ──
t("savePlan: adjusted accessories are clamped again; the step is ONE whitelisted set-wearing-assets with the meta", () => {
  const draft = [A(1, 8, { meta: { version: 1, position: { X: 0.9, Y: 0.1, Z: -2 }, rotation: { X: 0, Y: 45, Z: 0 }, scale: { X: 3, Y: 3, Z: 3 } } }), A(2, 11), A(3, 65, { meta: { order: 10, version: 1 } })];
  const out = E.savePlan(draft, RULES);
  assert.deepEqual(out[0].meta, { version: 1, position: { X: 0.25, Y: 0.1, Z: -0.25 }, rotation: { X: 0, Y: 30, Z: 0 }, scale: { X: 1.2, Y: 1.2, Z: 1.2 } });
  assert.equal(out[1], draft[1]); assert.equal(out[2], draft[2], "layered meta untouched");
  const step = AE.wearStep(out, "Save avatar");
  assert.equal(AE.assertAllowedStep(step), step);
  assert.equal(step.url, "https://avatar.roblox.com/v2/avatar/set-wearing-assets"); assert.equal(step.method, "POST");
  assert.deepEqual(step.body.assets.find((a) => a.id === 1).meta, out[0].meta);
  assert.deepEqual(step.body.assets.find((a) => a.id === 3).meta, { version: 1, order: 10 });
  // a non-refinable type keeps whatever meta it had (never gains a refinement)
  const shirt = [A(2, 11, { meta: { version: 1, position: { X: 1, Y: 0, Z: 0 } } })];
  assert.equal(E.savePlan(shirt, RULES)[0], shirt[0]);
});

// ── rebase ──
t("rebase: staged adds / removes / meta survive a change Roblox made", () => {
  const oldBase = [A(1, 8), A(2, 11), A(4, 12)];
  const draft = [A(1, 8, { meta: { version: 1, position: { X: 0.1, Y: 0, Z: 0 }, rotation: { X: 0, Y: 0, Z: 0 }, scale: { X: 1, Y: 1, Z: 1 } } }), A(4, 12), A(9, 8)]; // shirt 2 taken off, hat 9 added, hat 1 moved
  const fresh = [A(1, 8), A(2, 11), A(6, 12)]; // Roblox swapped the pants
  const r = E.rebase(oldBase, draft, fresh, RULES);
  assert.deepEqual(r.map((a) => a.id).sort((x, y) => x - y), [1, 6, 9]);
  assert.equal(r.find((a) => a.id === 1).meta.position.X, 0.1);
});

// ── one value: snap, gizmo, scale ──
t("applyGizmo: move / rotate / scale from the drag-start value, snapped and clamped", () => {
  const b = G.refineBounds(RULES, "Hat");
  const s0 = REF([0.1, 0, 0], [0, 10, 0], 1);
  assert.equal(E.applyGizmo(s0, "move", "X", 0.031, false, b).position.X, 0.131);
  assert.equal(E.applyGizmo(s0, "move", "X", 0.031, true, b).position.X, E.snapTo(0.131, E.SNAP.position), "snapped");
  assert.equal(E.applyGizmo(s0, "move", "Y", 5, false, b).position.Y, 0.25, "clamped to the bound");
  assert.equal(E.applyGizmo(s0, "rotate", "Y", 7, true, b).rotation.Y, E.snapTo(17, E.SNAP.rotation), "snapped");
  assert.equal(E.applyGizmo(s0, "rotate", "Y", -100, false, b).rotation.Y, -30);
  const sc = E.applyGizmo(s0, "scale", "X", 1.13, false, b).scale;
  assert.deepEqual(sc, { X: 1.13, Y: 1.13, Z: 1.13 }, "uniform");
  assert.deepEqual(E.applyGizmo(s0, "scale", "Z", 1.13, true, b).scale, REF([], [], E.snapTo(1.13, E.SNAP.scale)).scale);
  assert.deepEqual(E.applyGizmo(s0, "scale", "X", 9, false, b).scale.X, 1.2);
  assert.equal(E.snapTo(0.1234, 0.05), 0.1); assert.equal(E.snapTo(-7.4, 5), -5);
  assert.deepEqual(E.withScale(REF(), 0.1, b).scale, { X: 0.8, Y: 0.8, Z: 0.8 });
  assert.ok(E.isDefault(REF(), "scale") && !E.isDefault(REF([0, 0.001, 0]), "position")); assert.ok(E.isDefault(REF([0.0004, 0, -0.0004]), "position"), "Roblox gets the default");
  const odd = { ...REF([0.0137, 0, 0], [0, 10.3, 0]), scale: { X: 0.9, Y: 1, Z: 1.13 } };
  for (const [mode, axis, amount] of [["move", "X", 1e-9], ["rotate", "Y", -1e-9], ["scale", "X", 1 + 1e-9]]) assert.deepEqual(E.applyGizmo(odd, mode, axis, amount, true, b), odd, `${mode}: back where it began, also with snapping`);
  // breaks when the smallest change is thrown away, or rounding counts as one: what was changed elsewhere would be lost
  assert.equal(G.mergeRefine(REF(), REF([0.001, 0, 0]), REF()).position.X, 0.001); assert.equal(G.mergeRefine(REF([0.1234, 0, 0]), REF([0.123, 0, 0]), REF([0.2, 0, 0])).position.X, 0.2);
});

// ── preview matrices ──
const B0 = E.basisFrom([0, 100, 0], [0, 103, 14]); // camera in front (+Z): the avatar faces +Z
t("basis: avatar facing the camera; right = -X world, up = +Y, back = -Z", () => {
  nearV(B0.r, [-1, 0, 0]); nearV(B0.u, [0, 1, 0]); nearV(B0.b, [0, 0, -1]);
  const B1 = E.basisFrom([0, 0, 0], [10, 0, 0]); // camera on +X
  nearV(B1.b, [-1, 0, 0]); nearV(B1.r, [0, 0, 1]);
  nearV(E.basisFrom([0, 0, 0], null).b, [0, 0, -1], 1e-9, "default faces +Z");
});
t("deltaMatrix from an untouched item: position moves along the frame, rotation / scale around the centre; the way back undoes it", () => {
  const c = [1, 105, 0];
  const m = E.deltaMatrix(c, B0, REF(), REF([0.2, 0.1, 0.05]));
  nearV(E.apply(m, c), [1 - 0.2, 105.1, -0.05], 1e-9, "centre moved along the avatar's own directions");
  const rot = E.deltaMatrix(c, B0, REF(), REF([0, 0, 0], [0, 90, 0]));
  nearV(E.apply(rot, c), c, 1e-9, "the centre stays put under rotation");
  const p = E.apply(rot, [2, 105, 0]); // 1 stud to the avatar's LEFT (world +X) turns 90° about up
  nearV(p, [1, 105, -1], 1e-9, "a quarter turn about up: from its left to its back");
  const sc = E.deltaMatrix(c, B0, REF(), REF([0, 0, 0], [0, 0, 0], 1.2));
  nearV(E.apply(sc, [2, 105, 0]), [2.2, 105, 0], 1e-9, "scale about the centre");
  const r = REF([0.1, -0.2, 0.05], [12, -20, 7], 1.1), to = E.deltaMatrix(c, B0, REF(), r), back = E.deltaMatrix(E.apply(to, c), B0, r, REF());
  for (const q of [c, [2, 104, 0.5], [-3, 90, 7]]) nearV(E.apply(back, E.apply(to, q)), q, 1e-9, "there and back");
});
t("deltaMatrix: identity when nothing changed; moves from the shown value to the wanted one", () => {
  const shown = REF([0.1, 0, 0]), center = [1 - 0.1, 105, 0];
  E.deltaMatrix(center, B0, shown, shown).forEach((v, i) => near(v, E.IDENT[i], 1e-9));
  const d = E.deltaMatrix(center, B0, shown, REF([0.2, 0, 0]));
  nearV(E.apply(d, center), [1 - 0.2, 105, 0], 1e-9, "centre goes to the new spot");
  const s = E.deltaMatrix(center, B0, REF([0.1, 0, 0], [0, 0, 0], 1.2), REF([0.1, 0, 0], [0, 0, 0], 0.8));
  nearV(E.apply(s, [center[0] + 1.2, 105, 0]), [center[0] + 0.8, 105, 0], 1e-9, "scale 1.2 -> 0.8 around the centre");
  const uneven = (z) => ({ ...REF([0, 0, 0], [0, 0, z]), scale: { X: 1, Y: 1.2, Z: 1 } }), m = E.deltaMatrix(center, B0, uneven(0), uneven(30));
  near(m[0] * m[4] + m[1] * m[5] + m[2] * m[6], 0, 1e-9, "turning an item with three sizes does not skew it: Roblox draws it with one");
});

// ── gizmo screen math ──
t("gizmo: axis drag, ring orientation and sweep, scale ratio", () => {
  near(E.axisDelta([50, 0], [25, 40]), 0.5, 1e-12, "half of a 50 px/stud axis");
  near(E.axisDelta([0, -40], [3, -20]), 0.5, 1e-12);
  assert.equal(E.axisDelta([0, 0], [10, 10]), 0, "axis pointing at the camera: no move"); near(E.axisDelta([0, 5], [0, 12]), 0.5, 1e-12, "axis almost at the camera: moves, but no leap (break: a handle that does nothing)");
  const cw = [[0, 0], [10, 0], [10, 10], [0, 10]]; // clockwise on screen (y down)
  assert.equal(E.ringSign(cw), 1); assert.equal(E.ringSign([...cw].reverse()), -1);
  near(E.sweep([0, 0], [10, 0], [0, 10]), 90, 1e-9, "clockwise on screen = +90");
  near(E.sweep([0, 0], [10, 0], [0, -10]), -90, 1e-9);
  near(E.scaleRatio([0, 0], [20, 0], [30, 0]), 1.5);
  assert.ok(E.scaleRatio([0, 0], [1, 0], [40, 0]) < 40 && Number.isFinite(E.scaleRatio([0, 0], [0, 0], [40, 0])), "a start next to the centre does not make it leap");
  assert.equal(E.scaleRatio([0, 0], [2, 0], [2, 0]), 1, "not moved: same size, also next to the centre");
  assert.equal(E.axisDelta([0.01, 0], [1, 0]), 0, "axis almost at the camera: no leap");
  const [a1, a2] = E.ringPlane(B0, "Y"), ax = E.axisDir(B0, "Y");
  nearV([a1[1] * a2[2] - a1[2] * a2[1], a1[2] * a2[0] - a1[0] * a2[2], a1[0] * a2[1] - a1[1] * a2[0]], ax, 1e-9, "a1 × a2 = axis");
});

// ── 3D parts ──
t("mapParts: Handle groups in number order to rigid accessories, else rigid + layered, else nothing", () => {
  const assets = [A(1, 8), A(2, 11), A(3, 65), A(4, 42)];
  assert.deepEqual([...E.mapParts(["Head1", "Handle2", "Torso1", "Handle1"], assets)], [[1, "Handle1"], [4, "Handle2"]]);
  assert.deepEqual([...E.mapParts(["Handle", "Handle2", "Handle3"], assets)], [[1, "Handle"], [3, "Handle2"], [4, "Handle3"]]);
  assert.equal(E.mapParts(["Handle1"], assets).size, 0, "count mismatch: no guess");
});
t("renderAssets: the model keeps the SAVED adjustment (no new model per slider move)", () => {
  const base = [A(1, 8, { meta: { version: 1, position: { X: 0.1, Y: 0, Z: 0 }, rotation: { X: 0, Y: 0, Z: 0 }, scale: { X: 1, Y: 1, Z: 1 } } })];
  const draft = [A(1, 8, { meta: { version: 1, position: { X: 0.2, Y: 0, Z: 0 }, rotation: { X: 0, Y: 5, Z: 0 }, scale: { X: 1.1, Y: 1.1, Z: 1.1 } } }), A(2, 8, { meta: { version: 1, position: { X: 0.3, Y: 0, Z: 0 } } }), A(3, 65, { meta: { order: 4 } })];
  const r = E.renderAssets(draft, base);
  assert.deepEqual(r[0].meta, base[0].meta);
  assert.deepEqual(r[1].meta, { version: 1 }, "new item: no adjustment until saved");
  assert.equal(r[2], draft[2], "layer order is part of the model");
  const k = (d) => A3.definitionKey(A3.renderBody({ playerAvatarType: "R15", assets: E.renderAssets(d, base) }));
  assert.equal(k(draft), k(draft.map((a) => (a.id === 1 ? { ...a, meta: { ...a.meta, position: { X: -0.2, Y: 0, Z: 0 } } } : a))), "slider move: same model");
  assert.notEqual(k(draft), k(draft.slice(0, 2)), "take off: new model");
});
t("parseObj byGroup: one batch per group and material, named; default parse unchanged", () => {
  const obj = "v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\ng Head1\nusemtl skin\nf 1 2 3\ng Handle1\nusemtl skin\nf 1 2 4\nusemtl hat\nf 2 3 4\n";
  const plain = A3.parseObj(obj), grouped = A3.parseObj(obj, undefined, true);
  assert.deepEqual(plain.batches.map((b) => [b.material, b.count, b.group]), [["skin", 6, undefined], ["hat", 3, undefined]]);
  assert.deepEqual(grouped.batches.map((b) => [b.group, b.material, b.count]), [["Head1", "skin", 3], ["Handle1", "skin", 3], ["Handle1", "hat", 3]]);
});

// ── Currently Wearing + lists ──
t("groupWorn: clothing / accessories / body / animations", () => {
  const g = E.groupWorn([A(1, 8), A(2, 11), A(3, 65), A(5, 79), A(6, 51), A(7, 18)]);
  assert.deepEqual(g.map((x) => [x.key, x.items.map((a) => a.id)]), [["clothing", [2, 3]], ["accessories", [1]], ["body", [5, 7]], ["animations", [6]]]);
});
t("recent lists: parse, skip outfits and junk, urls, filter", () => {
  const r = E.parseRecent({ data: [{ id: 1, name: "Cap", type: "Asset", assetType: { id: 8, name: "Hat" } }, { id: 2, name: "Fit", type: "Outfit" }, { id: "x" }, { id: 3, name: "Tee", assetType: { id: 2, name: "T-Shirt" } }] });
  assert.deepEqual(r.map((i) => [i.id, i.typeId]), [[1, 8], [3, 2]]);
  assert.deepEqual(E.parseRecent(null), []);
  const a = E.parseAdded({ avatarInventoryItems: [{ itemId: 7, itemName: "Hair", itemCategory: { itemType: 1, itemSubType: 41 } }, { itemId: 8, itemName: "Bundle", itemCategory: { itemType: 2, itemSubType: 1 } }], nextPageToken: "abc" }, (t2) => (t2 === 41 ? "Hair Accessory" : "?"));
  assert.deepEqual(a, { items: [{ id: 7, name: "Hair", typeId: 41, typeName: "Hair Accessory" }], next: "abc" });
  const kinds = [...new URL(E.addedUrl()).searchParams].filter(([k]) => k.endsWith("ItemSubType")).map(([, v]) => Number(v));
  assert.equal(kinds.length, 38); assert.deepEqual(kinds.filter((t) => [56, 57, 58].includes(t)), [], "one of these, and Roblox refuses the whole list");
  const u = new URL(E.addedUrl("tok", [8, 11]));
  assert.equal(u.host, "avatar.roblox.com"); assert.equal(u.searchParams.get("sortOption"), "recentAdded"); assert.equal(u.searchParams.get("itemCategories[1].ItemSubType"), "11"); assert.equal(u.searchParams.get("pageToken"), "tok");
  const items = [{ id: 1, name: "Red Cap", typeId: 8 }, { id: 2, name: "Blue Shirt", typeId: 11 }, { id: 3, name: "Idle", typeId: 51 }];
  assert.deepEqual(E.filterQuick(items, "cap", "all").map((i) => i.id), [1]);
  assert.deepEqual(E.filterQuick(items, "", "clothing").map((i) => i.id), [2]);
  assert.deepEqual(E.filterQuick(items, "3", "animations").map((i) => i.id), [3], "search by id");
});
t("tab icons by Roblox's tab label", () => {
  const names = ["Recent", "Avatars", "Body", "Makeup", "Clothing", "Special", "Accessories", "Animations", "Emotes", "Backgrounds"].map(E.tabIcon);
  assert.equal(new Set(names).size, 10, "one picture each"); for (const n of names) assert.ok(n && TAB_CSS.includes(`[data-rx-ico="${n}"]`), `no picture for ${n}`);
  for (const same of ["Outfits", "Characters", "Creations"]) assert.equal(E.tabIcon(same), names[1]);
  assert.equal(E.tabIcon("  make up "), names[3]); assert.equal(E.tabIcon("ROXTRA"), null);
});
