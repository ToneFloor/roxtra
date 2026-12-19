// Equip multiple accessories: correcting the list Roblox's own editor sends (src/shared/gridMerge.ts). No network.
import test from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/gridMerge.ts"], bundle: true, format: "esm", write: false });
const g = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

const T = { 1: 8, 2: 8, 3: 8, 4: 47, 10: 11, 11: 11, 20: 67, 21: 67, 30: 42 }; // hats 1-3, waist 4, shirts 10/11, jackets 20/21, face 30
const typeOf = (id) => T[id];
const A = (id, extra = {}) => ({ id, assetType: { id: T[id] ?? 1, name: "t" }, ...extra });
const ids = (l) => l && l.map((a) => a.id).sort((a, b) => a - b).join();

test("a second hat: Roblox swaps hat 1 out, the fix keeps it", () => {
  const truth = [A(1), A(10)];
  assert.equal(ids(g.merge(truth, [1, 10], [A(2), A(10)], typeOf)), "1,2,10");
});
test("a third hat from a stale editor (it still thinks only hat 2 is worn)", () => {
  const truth = [A(1), A(2), A(10)];
  assert.equal(ids(g.merge(truth, [2, 10], [A(3), A(10)], typeOf)), "1,2,3,10");
});
test("Roblox's later own change (a shirt) does not drop the extra hats", () => {
  const truth = [A(1), A(2), A(3), A(10)];
  assert.equal(ids(g.merge(truth, [3, 10], [A(3), A(11)], typeOf)), "1,2,3,11", "shirt replaced, hats kept");
});
test("taking off: a hat the editor knows about", () => {
  const truth = [A(1), A(2), A(3), A(10)];
  assert.equal(ids(g.merge(truth, [3, 10], [A(10)], typeOf)), "1,2,10");
});
test("taking off: a worn extra the editor thinks is off (it 'adds' it) comes off", () => {
  const truth = [A(1), A(2), A(3), A(10)];
  assert.equal(ids(g.merge(truth, [3, 10], [A(1), A(10)], typeOf)), "2,3,10");
});
test("several added (outfit / bundle): untouched", () => {
  assert.equal(g.merge([A(1), A(2)], [2], [A(3), A(11), A(30)], typeOf), null);
});
test("nothing to change: null (Roblox's body is sent as is)", () => {
  const req = [A(1), A(10)];
  assert.equal(g.merge([A(1), A(10)], [1, 10], req, typeOf), null);
});
test("totals respected: at the accessory cap Roblox's own swap is honoured", () => {
  const truth = [A(1), A(2), A(4), A(10)];
  assert.equal(ids(g.merge(truth, [2, 10], [A(3), A(10)], typeOf, [3, 10])), "1,3,4,10", "hat 2 swapped out, hat 1 and waist kept");
});
test("layered: the other jacket stays and the new one goes on top", () => {
  const truth = [A(20, { meta: { order: 10, version: 1 } })];
  const r = g.merge(truth, [20], [A(21, { meta: { order: 10, version: 1 } })], typeOf);
  assert.equal(ids(r), "20,21");
  assert.equal(r.find((a) => a.id === 21).meta.order, 11);
  assert.equal(r.find((a) => a.id === 20).meta.order, 10, "kept meta");
  const r2 = g.merge([A(20, { meta: { order: 12 } }), A(30)], [20, 30], [A(30), A(21, { meta: { order: 3 } })], typeOf);
  assert.equal(r2.find((a) => a.id === 21).meta.order, 13, "a lower number from the stale list still goes outermost");
});
test("layered cap", () => {
  const truth = [A(20, { meta: { order: 1 } })];
  assert.equal(g.merge(truth, [20], [A(21, { meta: { order: 1 } })], typeOf, [10, 1]), null, "over the layered total: Roblox's swap (its own body) goes");
});
test("re-added entries take the request's shape (keys) and keep meta", () => {
  const truth = [{ id: 1, name: "x", assetType: { id: 8, name: "Hat" }, currentVersionId: 5, meta: { position: { X: 1 } } }];
  const r = g.merge(truth, [1], [{ id: 2, meta: undefined }], typeOf);
  assert.deepEqual(r.find((a) => a.id === 1), { id: 1, meta: { position: { X: 1 } } });
});
test("caps from avatar-rules", () => {
  assert.deepEqual(g.caps(null), [10, 10]);
  assert.deepEqual(g.caps({ wearableAssetTypes: [{ id: 8, maxNumber: 3 }, { id: 41, maxNumber: 1 }, { id: 65, maxNumber: 1 }] }), [4, 1]);
});
test("live 2026-12-19: 4 hats worn, add a 5th, take the 5th off -> the other 4 stay", () => {
  const H = { 1: 8, 2: 8, 3: 8, 5: 8, 9: 8, 4: 47 }, ty = (id) => H[id];
  const B = (id) => ({ id, assetType: { id: H[id] } });
  let truth = [B(1), B(2), B(3), B(5), B(4)];
  // Roblox's editor keeps 3 hats: it sends the cone plus two of the old hats
  const add = [{ id: 9 }, { id: 1 }, { id: 2 }, { id: 4 }];
  const m1 = g.merge(truth, [1, 2, 3, 5, 4], add, ty);
  assert.equal(ids(m1), "1,2,3,4,5,9", "all five hats + waist");
  truth = m1; const rv = add.map((a) => a.id); // what Roblox's editor now believes
  const off = [{ id: 1 }, { id: 2 }, { id: 4 }]; // its list minus the cone
  assert.equal(ids(g.merge(truth, rv, off, ty)), "1,2,3,4,5", "only the cone came off");
  // and a later stale write adding another accessory (a 2nd waist item): it stacks, the 4 hats and the first waist item stay
  H[6] = 47;
  assert.equal(ids(g.merge(g.merge(truth, rv, off, ty), [1, 2, 4], [{ id: 1 }, { id: 2 }, { id: 6 }], ty)), "1,2,3,4,5,6");
});
test("live 2026-12-19: 7 hats worn, take-off click on one, Roblox sends its own capped 3-hat list -> only that hat comes off", () => {
  const H = { 11: 8, 12: 8, 13: 8, 14: 8, 15: 8, 16: 8, 17: 8, 4: 47, 10: 11 }, ty = (id) => H[id];
  const truth = [11, 12, 13, 14, 15, 16, 17, 4, 10].map((id) => ({ id, assetType: { id: H[id] } }));
  const rv = truth.map((a) => a.id);
  const req = [{ id: 13 }, { id: 16 }, { id: 17 }, { id: 4 }, { id: 10 }]; // still has the clicked 16, four other hats gone
  assert.equal(ids(g.merge(truth, rv, req, ty, [10, 10], 16)), "4,10,11,12,13,14,15,17", "clicked hat off, the six others stay");
  assert.equal(ids(g.merge(truth, rv, req, ty)), "4,10,11,12,13,14,15,16,17", "no click known: at most one accessory may go, so none do");
  assert.equal(ids(g.merge(truth.filter((a) => a.id !== 16), rv.filter((id) => id !== 16), [{ id: 16 }, { id: 11 }, { id: 4 }, { id: 10 }], ty, [10, 10], 16)), "4,10,11,12,13,14,15,16,17", "click on an unworn hat: added, nothing dropped");
});
