// Avatars kept on this computer, and the recovery copy. Breaks if: something stored that is not a list is written over, an import changes or doubles what is
// there, the limit is passed, or one of two avatars with the same id is mixed up with the other.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage } from "../kit.mjs";
import { loadPage } from "./frame.mjs";

fakePage("https://www.roblox.com/my/avatar");
const m = await loadPage(`export { readList, merge, sameAvatar, MAX, KEY } from "./features/avatar/editor/page/tools/device";`);
const J = (date, name = "A", over = {}) => ({ name, id: 1, date, buffer: "PHJvYmxveA==", bg: 0, ...over });

test("the key and the limit are those of 0.8.0", () => { assert.equal(m.KEY, "localOutfits"); assert.equal(m.MAX, 1000); });
test("nothing stored is an empty list; anything else that is no list is left alone", () => { assert.deepEqual(m.readList(undefined), []); assert.deepEqual(m.readList([1]), [1]); for (const v of [{}, "[]", 5, false]) assert.equal(m.readList(v), null); });
test("import adds what is new, keeps what is there, also what we can't read", () => {
  const odd = { old: true }, have = [J(1), odd], r = m.merge(have, [J(1, "A", { buffer: "other" }), J(2), { name: "x" }, null, J(2)]);
  assert.deepEqual([r.added, r.known, r.bad, r.full], [1, 2, 2, 0]); assert.equal(r.list[0], have[0]); assert.equal(r.list[1], odd); assert.equal(r.list.length, 3); assert.equal(have.length, 2);
});
test("import drops fields and pictures that are not ours", () => { const [j] = m.merge([], [J(1, "A", { image: "https://evil.example/x.png", onload: "x" })]).list; assert.equal("image" in j, false); assert.equal("onload" in j, false); assert.throws(() => m.merge([], { a: 1 })); });
test("the limit holds", () => { const r = m.merge(Array.from({ length: 999 }, (_, i) => J(i + 1)), [J(5000), J(5001)]); assert.deepEqual([r.added, r.full, r.list.length], [1, 1, 1000]); });
test("id, name, time, contents and background all have to fit", () => { assert.ok(!m.sameAvatar(J(1), J(1, "A", { id: 2 }))); assert.ok(!m.sameAvatar(J(1), J(1, "A", { bg: 3 }))); assert.ok(m.sameAvatar(J(1), J(1))); assert.ok(!m.sameAvatar(J(1), J(2))); assert.ok(!m.sameAvatar(J(1), J(1, "B"))); assert.ok(!m.sameAvatar(J(1), J(1, "A", { buffer: "x" }))); assert.ok(!m.sameAvatar(J(1), null)); });
