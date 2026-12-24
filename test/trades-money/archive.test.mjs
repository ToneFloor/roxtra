// Items a user hid, for every account, in one saved object. Each check names a way 0.8.0 lost them.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, load } from "../kit.mjs";
const A = await load("features/trades-money/inventory/archive.ts"), KEY = A.ARCHIVE;
const start = (v) => { const c = fakeChrome({ local: v === undefined ? {} : { [KEY]: v } }).storage.local; return c; };

test("hide and show again; other accounts stay; the last one out removes the key", async () => {
  const c = start({ 5: [50] });
  assert.deepEqual(await A.setArchived(1, [10], true), [10]); assert.deepEqual(c.data[KEY], { 1: [10], 5: [50] });
  assert.deepEqual(await A.setArchived(1, [10], false), []); assert.deepEqual(c.data[KEY], { 5: [50] });
  await A.setArchived(5, [50], false); assert.ok(!(KEY in c.data));
});
test("two tabs: a change is made on what is saved now, not on what this tab read", async () => {
  const c = start({ 1: [10] }); await A.readArchive(1);
  await c.set({ [KEY]: { 1: [10, 11], 2: [20] } }); // the other tab
  assert.deepEqual(await A.setArchived(1, [12], true), [10, 11, 12]); assert.deepEqual(c.data[KEY], { 1: [10, 11, 12], 2: [20] });
  await Promise.all([13, 14, 15].map((n) => A.setArchived(1, [n], true))); assert.deepEqual(c.data[KEY][1], [10, 11, 12, 13, 14, 15]);
});
test("hiding something another tab already hid does not show it again", async () => { const c = start({ 1: [10] }); assert.deepEqual(await A.setArchived(1, [10], true), [10]); assert.deepEqual(c.data[KEY], { 1: [10] }); });
test("a failed read rejects and saves nothing", async () => {
  const c = start({ 1: [10, 11] }), get = c.get; let wrote = 0; const set = c.set; c.set = (o) => { wrote++; return set.call(c, o); };
  c.get = async () => { throw new Error("broken"); };
  await assert.rejects(A.readArchive(1)); await assert.rejects(A.setArchived(1, [12], true));
  c.get = get; assert.equal(wrote, 0); assert.deepEqual(c.data[KEY], { 1: [10, 11] });
});
test("saved data of another shape is left alone", async () => {
  for (const bad of ["x", [1], { 1: "10" }, { 1: { a: 1 } }]) { const c = start(bad); await assert.rejects(A.setArchived(1, [12], true)); assert.deepEqual(c.data[KEY], bad); }
});
test("a full list refuses and drops nothing", async () => {
  const many = Array.from({ length: 5000 }, (_, i) => i + 1), c = start({ 1: many });
  await assert.rejects(A.setArchived(1, [9999], true), A.Full); assert.equal(c.data[KEY][1].length, 5000);
  assert.equal((await A.setArchived(1, [1], false)).length, 4999, "taking one out still works");
});
test("Unhide all and Undo: exactly the same items are hidden again, what was hidden since stays, other accounts notice nothing", async () => {
  const c = start({ 1: [10, 11, 12], 5: [50] }), before = await A.readArchive(1);
  await A.setArchived(1, before, false); assert.deepEqual(c.data[KEY], { 5: [50] });
  await A.setArchived(1, before, true); assert.deepEqual(c.data[KEY], { 1: [10, 11, 12], 5: [50] });
  await A.setArchived(1, before, false); await A.setArchived(1, [13], true); await A.setArchived(1, before, true);
  assert.deepEqual(c.data[KEY], { 1: [13, 10, 11, 12], 5: [50] });
});
