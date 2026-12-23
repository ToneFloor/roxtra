// The staged editor's draft against the one writer: nothing is sent before Save, and Save never undoes something that changed elsewhere.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const { makeStage } = await load("features/avatar/staged/state.ts");
const W = [[8, "Hat", 3], [11, "Shirt", 1], [12, "Pants", 1], [65, "Shirt Accessory", 1]].map(([id, name, maxNumber]) => ({ id, name, maxNumber }));
const RULES = { wearableAssetTypes: W, accessoryRefinementTypes: [8] };
const A = (id, t = 8) => ({ id, name: "n" + id, assetType: { id: t, name: "T" + t } }), L = (...assets) => ({ type: "R15", assets, colors: null, scales: null });
const ids = (l) => l.map((a) => a.id).sort((a, b) => a - b);

/** `roblox.worn`: what is worn there right now. */
function setup(first = L(A(1), A(2, 11)), answer = null) {
  const roblox = { worn: first, sent: [], said: [], saved: 0 };
  const change = async (edit) => {
    const out = edit(roblox.worn);
    if ("error" in out) return { state: "refused", why: out.error };
    roblox.sent.push(out);
    const a = await answer?.(roblox, out);
    if (a) return a;
    roblox.worn = out;
    return { state: "done", look: out };
  };
  return { roblox, s: makeStage(first, RULES, { say: (text, tone) => roblox.said.push([text, tone]), saved: () => roblox.saved++, change }) };
}
test("a moved hat taken off and put on again: Save asks for it without its old place, or it would say \"Saved\" and send nothing", async () => {
  const { roblox, s } = setup(L({ ...A(1), meta: { version: 1, position: { X: 0.1, Y: 0, Z: 0 } } })); s.toggle(A(1)); s.toggle(A(1)); assert.equal(s.dirty(), true); await s.save(); assert.deepEqual(roblox.sent[0].assets[0].meta, {});
});
test("pressing, undo, redo and discard send nothing", () => {
  const { roblox, s } = setup();
  assert.equal(s.dirty(), false);
  s.toggle(A(3)); s.toggle(A(1)); assert.deepEqual(ids(s.draft), [2, 3]); assert.equal(s.dirty(), true);
  s.undo(); assert.deepEqual(ids(s.draft), [1, 2, 3]); s.redo(); assert.deepEqual(ids(s.draft), [2, 3]);
  const { era } = s; s.discard(); assert.deepEqual(ids(s.draft), [1, 2]); assert.equal(s.dirty(), false); assert.notEqual(s.era, era, "a card that is still looked up is not put on after it");
  s.undo(); assert.deepEqual(ids(s.draft), [2, 3], "Discard can be taken back");
  assert.equal(roblox.sent.length, 0);
});
test("nothing changed: Save sends nothing", async () => { const { roblox, s } = setup(); await s.save(); assert.equal(roblox.sent.length, 0); s.toggle(A(3)); s.toggle(A(3)); await s.save(); assert.equal(roblox.sent.length, 0); });
test("Save: one request, then the draft is what is worn", async () => {
  const { roblox, s } = setup(); s.toggle(A(3)); await s.save();
  assert.equal(roblox.sent.length, 1); assert.deepEqual(ids(roblox.worn.assets), [1, 2, 3]); assert.equal(s.dirty(), false); assert.equal(roblox.saved, 1);
});
test("a hat added in another tab stays on, one taken off there stays off (0.8.0 sent its whole old list)", async () => {
  const { roblox, s } = setup(); s.toggle(A(3));
  roblox.worn = L(A(2, 11), A(7)); await s.save();
  assert.deepEqual(ids(roblox.worn.assets), [2, 3, 7]);
});
test("no room any more: nothing is sent, and the draft is kept", async () => {
  const { roblox, s } = setup(L(A(1))); s.toggle(A(3));
  roblox.worn = L(...Array.from({ length: 10 }, (_, i) => A(20 + i))); await s.save();
  assert.equal(roblox.sent.length, 0); assert.match(roblox.said.at(-1)[0], /no room for n3/); assert.ok(s.dirty()); assert.equal(s.busy, false);
});
test("two presses on Save: one request", async () => { const { roblox, s } = setup(); s.toggle(A(3)); await Promise.all([s.save(), s.save()]); assert.equal(roblox.sent.length, 1); });
test("refused or no answer: said, not sent again, the draft is kept", async () => {
  for (const state of ["refused", "unknown"]) {
    const { roblox, s } = setup(undefined, () => ({ state, why: "because", look: null })); s.toggle(A(3)); await s.save();
    assert.equal(roblox.sent.length, 1); assert.deepEqual(roblox.said.at(-1), ["because", "bad"]); assert.deepEqual(ids(s.draft), [1, 2, 3]); assert.ok(s.dirty()); assert.equal(roblox.saved, 0);
  }
  const { roblox, s } = setup(); s.toggle(A(3)); const t = setup(undefined, () => { throw new Error("lock"); }); t.s.toggle(A(3)); await t.s.save(); assert.equal(t.s.busy, false); assert.ok(t.s.dirty()); assert.equal(roblox.sent.length, 0);
});
test("Roblox changed the avatar: the changes go on top, and undo can't bring the old list back", () => {
  const { s } = setup(); s.toggle(A(3)); s.take(L(A(5), A(2, 11)));
  assert.deepEqual(ids(s.draft), [2, 3, 5]); assert.equal(s.canUndo, false);
  const c = setup(); c.s.take(L(A(5))); assert.deepEqual(ids(c.s.draft), [5]); assert.equal(c.s.dirty(), false);
});
test("a whole drag is one undo step", () => {
  const { s } = setup(), at = (x) => ({ position: { X: x, Y: 0, Z: 0 }, rotation: { X: 0, Y: 0, Z: 0 }, scale: { X: 1, Y: 1, Z: 1 } });
  s.begin(); s.refine(1, at(0.05)); s.begin(); s.refine(1, at(0.1)); s.refine(1, at(9)); s.end();
  assert.equal(s.draft.find((a) => a.id === 1).meta.position.X, 0.25, "inside Roblox's limit");
  s.undo(); assert.equal(s.dirty(), false); assert.equal(s.canUndo, false);
});
