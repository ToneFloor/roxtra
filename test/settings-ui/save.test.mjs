// Breaks if: a late save event undoes a newer click, a failed save keeps showing a value that is not stored, Undo survives a newer edit,
// or turning streamer mode off forgets the preset.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";
const { createSaves, resetPlan, undoOf } = await load("features/settings-ui/save.ts");
const tick = () => new Promise((r) => setTimeout(r));

/** Storage where each write waits until the test lets it through. */
function bench(first = { a: 1, b: 1 }) {
  let disk = { ...first };
  const gates = [], shown = [];
  const s = createSaves({ ...first }, {
    write: (patch, expected) => new Promise((ok, bad) => gates.push({ patch, expected, ok: () => { disk = { ...disk, ...patch }; s.arrived({ ...disk }); ok(); }, quiet: () => { disk = { ...disk, ...patch }; ok(); }, bad: () => bad(new Error("no")) })),
    read: async () => ({ ...disk }), show: (v, ids) => shown.push([{ ...v }, [...ids]]),
  });
  return { s, gates, shown, other(patch) { disk = { ...disk, ...patch }; s.arrived({ ...disk }); }, disk: () => disk };
}

test("two quick clicks: the first save's event does not bring the old value back", async () => {
  const { s, gates } = bench();
  const one = s.commit({ a: 2 }), two = s.commit({ a: 3 });
  assert.equal(s.values.a, 3);
  gates[0].ok(); await one;
  assert.equal(s.values.a, 3, "the second click still shows while it waits");
  gates[1].ok(); assert.equal(await two, true); assert.equal(s.values.a, 3);
});
test("another tab's edit of something else shows at once and survives ours", async () => {
  const { s, gates, other } = bench();
  const p = s.commit({ a: 2 });
  other({ b: 9 });
  assert.deepEqual({ ...s.values }, { a: 2, b: 9 });
  gates[0].ok(); await p;
  assert.deepEqual({ ...s.values }, { a: 2, b: 9 });
});
test("a failed save says so and shows what is stored", async () => {
  const { s, gates } = bench();
  const p = s.commit({ a: 2 });
  gates[0].bad();
  assert.equal(await p, false); assert.equal(s.values.a, 1); assert.equal(s.busy, false);
});
test("a late reply: someone changed it again after our save, before we heard of it", async () => {
  const { s, gates, other } = bench();
  const p = s.commit({ a: 2 });
  gates[0].quiet(); other({ a: 5 });
  await p; await tick();
  assert.equal(s.values.a, 5);
});
test("a save whose event never came is read back", async () => {
  const { s, gates } = bench();
  const p = s.commit({ a: 2 });
  gates[0].quiet(); assert.equal(await p, true);
  assert.equal(s.values.a, 2);
});
test("only what changed is drawn", async () => {
  const { s, gates, shown, other } = bench();
  const p = s.commit({ a: 2 }); gates[0].ok(); await p;
  assert.deepEqual(shown.map((x) => x[1]), [["a"]]);
  other({ a: 2 }); assert.equal(shown.length, 1);
});
test("Undo: carries what it expects, and ends with the first newer edit", async () => {
  const { s, gates, other } = bench();
  const u = undoOf({ a: 2 }, s.values);
  assert.deepEqual(u, { undo: { a: 1 }, expected: { a: 2 } });
  const p = s.commit(u.expected); let gone = 0;
  s.offer(u, () => gone++);
  gates[0].ok(); await p;
  assert.equal(gone, 0, "our own save does not end it");
  other({ b: 4 }); assert.equal(gone, 0, "nor does something else");
  other({ a: 7 }); assert.equal(gone, 1);
  other({ a: 8 }); assert.equal(gone, 1, "once");
  void s.commit(u.undo, u.expected); assert.deepEqual(gates[1].expected, { a: 2 });
});
test("streamer mode off remembers the preset, off again does not", async () => {
  const { s, gates } = bench({ "streamer.preset": "recording", "streamer.last": "streaming" });
  const p = s.commit({ "streamer.preset": "off" });
  assert.deepEqual(gates[0].patch, { "streamer.preset": "off", "streamer.last": "recording" });
  gates[0].ok(); await p;
  void s.commit({ "streamer.preset": "off" });
  assert.deepEqual(gates[1].patch, { "streamer.preset": "off" });
});
test("reset: only what differs from its default", () => {
  assert.deepEqual(resetPlan(["a", "b"], { a: 2, b: 1, c: 5 }, { a: 1, b: 1, c: 1 }), { undo: { a: 2 }, expected: { a: 1 } });
  assert.equal(resetPlan(["b"], { b: 1 }, { b: 1 }), null);
  assert.deepEqual(resetPlan(["x"], { x: "" }, { x: "text" }), { undo: { x: "" }, expected: { x: "text" } }, "an emptied text is a change");
});
