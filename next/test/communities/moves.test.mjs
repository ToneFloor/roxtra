// Dropping and Alt+arrows in the Communities list. Breaks if a drop lands on the wrong side, a folder swallows itself, or another tab's change is lost.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const f = await load("features/communities/folders.ts"), m = await load("features/communities/moves.ts"), l = await load("features/communities/list.ts");

const org = f.clean({ v: 1, top: [1, "a", 2, 3, "b"], folders: [{ id: "a", name: "A", ids: [10, 11] }, { id: "b", name: "B", ids: [] }] });
const live = [1, 2, 3, 10, 11, 20]; // 20: nobody placed it yet
const rows = (o = org) => f.rowsOf(o, live);
const text = (o) => rows(o).map((r) => (r.kind === "folder" ? r.folder.id : r.folder ? `${r.folder}/${r.id}` : r.id)).join(" ");
const item = (id) => ({ kind: "item", id }), folder = (id) => ({ kind: "folder", id });
const after = (move) => text(move.apply(org));

test("start: every community once, unplaced ones last", () => assert.equal(text(org), "1 a a/10 a/11 2 3 b 20"));
test("a community on a row: above it, below it, into its folder", () => {
  assert.equal(after(m.dropOn(rows(), item(3), item(1), true)), "3 1 a a/10 a/11 2 b 20");
  assert.equal(after(m.dropOn(rows(), item(3), item(1), false)), "1 3 a a/10 a/11 2 b 20"); // below 1 is before the folder, not in it
  assert.equal(after(m.dropOn(rows(), item(3), item(10), false)), "1 a a/10 a/3 a/11 2 b 20");
  assert.equal(after(m.dropOn(rows(), item(3), item(11), false)), "1 a a/10 a/11 a/3 2 b 20"); // below the last one stays in the folder
  assert.equal(after(m.dropOn(rows(), item(10), item(20), false)), "1 a a/11 2 3 b 20 10");
});
test("into a folder, and to the end through the New folder row", () => {
  assert.equal(after(m.dropOn(rows(), item(1), folder("b"), false)), "a a/10 a/11 2 3 b b/1 20");
  assert.equal(after(m.dropOn(rows(), item(10), { kind: "add" }, true)), "1 a a/11 2 3 b 20 10");
});
test("a folder goes in front of a row or folder, never into itself", () => {
  assert.equal(after(m.dropOn(rows(), folder("b"), item(1), false)), "b 1 a a/10 a/11 2 3 20");
  assert.equal(after(m.dropOn(rows(), folder("b"), item(11), false)), "1 b a a/10 a/11 2 3 20");
  assert.equal(m.dropOn(rows(), folder("a"), item(10), true), null);
  assert.equal(m.dropOn(rows(), folder("a"), folder("a"), true), null);
  assert.equal(m.dropOn(rows(), item(2), item(2), true), null);
});
test("the keyboard moves one place within the level and stops at its ends", () => {
  assert.equal(after(m.step(rows(), item(2), true)), "1 2 a a/10 a/11 3 b 20");
  assert.equal(after(m.step(rows(), item(2), false)), "1 a a/10 a/11 3 2 b 20");
  assert.equal(after(m.step(rows(), item(11), true)), "1 a a/11 a/10 2 3 b 20");
  assert.equal(after(m.step(rows(), folder("a"), true)), "a a/10 a/11 1 2 3 b 20");
  for (const [who, up] of [[item(1), true], [item(20), false], [item(10), true], [item(11), false], [item(99), true]]) assert.equal(m.step(rows(), who, up), null);
});
test("pinned rows are no target and do not move", () => {
  const pinned = l.arrange(rows(), new Map(), { v: 1, pins: [2], sort: "default", ownedFirst: false, compact: false });
  assert.equal(m.dropOn(pinned, item(3), item(2), true), null);
  assert.equal(m.step(pinned, item(2), false), null);
});
test("a drop is applied to what is stored now: a folder another tab made stays", () => {
  const move = m.dropOn(rows(), item(3), item(1), true), other = f.addFolder(org, "New", "c");
  assert.ok(move.apply(other).folders.some((x) => x.id === "c"));
});

test("'Move to' while sorted: the communities nobody placed keep Roblox's order (break: the sorted rows saved as 'Your order')", () => {
  const o = f.clean({ v: 1, top: ["a"], folders: [{ id: "a", name: "A", ids: [] }] });
  assert.deepEqual(f.placeItem(o, 2, { folder: "a" }, [1, 2, 3, 4]).top, ["a", 1, 3, 4]);
});
