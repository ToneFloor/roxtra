// Folders of the Communities list. Ported unchanged from test/unit/groupfolders.test.mjs; its save and load part is in store.test.mjs.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const f = await load("features/communities/folders.ts");
const m = { ...f, emptyOrg: () => f.NONE, layoutOf: f.rowsOf, normalizeOrg: f.clean };

// A community id can only be in one place, and the drawn list must show every community Roblox lists exactly once.
const allIds = (org) => [...org.top.filter((t) => typeof t === "number"), ...org.folders.flatMap((f) => f.ids)];
const noDupes = (org) => new Set(allIds(org)).size === allIds(org).length;
const drawn = (org, cur) => m.layoutOf(org, cur).filter((r) => r.kind === "item").map((r) => r.id);
const same = (a, b) => assert.deepEqual([...a].sort((x, y) => x - y), [...b].sort((x, y) => x - y));

const CUR = [11, 12, 13, 14, 15, 16];

// ── basics ──
let org = m.emptyOrg();
assert.deepEqual(drawn(org, CUR), CUR, "no saved order: Roblox's own order");
org = m.addFolder(org, "  Fun  ", "fa");
org = m.addFolder(org, "Work", "fb");
assert.deepEqual(org.folders.map((f) => f.name), ["Fun", "Work"], "name trimmed");
assert.equal(m.addFolder(org, "   ", "fc"), org, "blank name: no folder");
assert.equal(m.addFolder(org, "Dup id", "fa"), org, "same folder id twice: refused");
org = m.placeItem(org, 13, { folder: "fa" });
org = m.placeItem(org, 15, { folder: "fa" });
org = m.placeItem(org, 12, { folder: "fb" });
org = m.placeItem(org, 16, { folder: "fa", before: 13 });
assert.deepEqual(org.folders[0].ids, [16, 13, 15]);
assert.ok(noDupes(org));
same(drawn(org, CUR), CUR);
// a drag order on a list nobody has touched yet: "16 before 12" must land before 12, not at the end
assert.deepEqual(drawn(m.placeItem(m.emptyOrg(), 16, { folder: null, before: 12 }, CUR), CUR), [11, 16, 12, 13, 14, 15]);
assert.deepEqual(drawn(m.placeItem(m.emptyOrg(), 11, { folder: null, before: null }, CUR), CUR), [12, 13, 14, 15, 16, 11]);
// moving between folders and out again keeps one copy
org = m.placeItem(org, 13, { folder: "fb" });
org = m.placeItem(org, 15, { folder: null, before: 11 }, CUR);
assert.ok(noDupes(org)); same(drawn(org, CUR), CUR);
assert.equal(org.top.indexOf(15), org.top.indexOf(11) - 1, "dropped right before 11 at top level");
// before itself / unknown folder / unknown target
assert.equal(m.placeItem(org, 11, { folder: null, before: 11 }), org);
org = m.placeItem(org, 14, { folder: "nope", before: 99 });
assert.ok(org.top.includes(14) && noDupes(org));
// folder rows move too, and stay listed once
org = m.placeFolder(org, "fb", 15);
assert.equal(org.top.filter((t) => t === "fb").length, 1);
assert.ok(org.top.indexOf("fb") < org.top.indexOf(15));
// rename / close / delete: delete never removes a community
org = m.renameFolder(org, "fa", "Games");
assert.equal(org.folders.find((f) => f.id === "fa").name, "Games");
org = m.openFolder(org, "fa", false);
assert.equal(org.folders.find((f) => f.id === "fa").open, false);
const before = allIds(org);
org = m.removeFolder(org, "fa");
same(allIds(org), before);
assert.ok(!org.folders.some((f) => f.id === "fa") && !org.top.includes("fa") && noDupes(org));
same(drawn(org, CUR), CUR);

// ── a list that is shorter or longer than the saved one ──
let o2 = m.placeItem(m.addFolder(m.emptyOrg(), "A", "fa"), 11, { folder: "fa" });
assert.deepEqual(drawn(o2, [12, 13]), [12, 13], "11 not listed right now: not drawn");
assert.deepEqual(o2.folders[0].ids, [11], "...but still in its folder (a list still loading must not erase folders)");
assert.deepEqual(drawn(o2, [11, 12, 99]), [11, 12, 99], "new community 99 shows at the end");

// ── junk in storage ──
const junk = m.normalizeOrg({ top: [3, 3, "fa", "fa", "ghost", -1, 1.5, "x", null, 4], folders: [{ id: "fa", name: "A", ids: [4, 5, 5, "z", 3], open: false }, { id: "fa", name: "dup", ids: [9] }, { id: "bad id!", name: "x", ids: [8] }, { id: "fc", name: "", ids: [7] }, { id: "fd", name: "<b>D</b>", ids: [6] }] });
assert.ok(noDupes(junk));
assert.deepEqual(junk.top, [3, "fa", 4, "fd"], "dup, ghost, bad ids dropped; 4 stays at top (it came first); fd appended");
assert.deepEqual(junk.folders.map((f) => f.id), ["fa", "fd"]);
assert.deepEqual(junk.folders[0].ids, [5], "3 and 4 already placed at top level");
assert.equal(junk.folders[1].name, "b D /b", "markup characters removed");
assert.deepEqual(m.normalizeOrg("nonsense"), m.emptyOrg());
assert.deepEqual(m.normalizeOrg(null), m.emptyOrg());

// ── random moves never drop or duplicate an id ──
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
let r = m.emptyOrg();
for (let i = 0; i < 4; i++) r = m.addFolder(r, "F" + i, "f" + i);
const have = new Set(CUR);
for (let i = 0; i < 600; i++) {
  const id = CUR[Math.floor(rnd() * CUR.length)];
  const pick = rnd();
  if (pick < 0.6) {
    const folder = rnd() < 0.5 ? null : "f" + Math.floor(rnd() * 4);
    const bs = [null, ...CUR, "f0", "f1"]; r = m.placeItem(r, id, { folder, before: bs[Math.floor(rnd() * bs.length)] }, CUR);
  } else if (pick < 0.75) r = m.placeFolder(r, "f" + Math.floor(rnd() * 4), [null, ...CUR, "f2"][Math.floor(rnd() * 8)], CUR);
  else if (pick < 0.85) r = m.openFolder(r, "f" + Math.floor(rnd() * 4), rnd() < 0.5);
  else if (pick < 0.92) r = m.removeFolder(r, "f" + Math.floor(rnd() * 4));
  else r = m.addFolder(r, "N" + i, m.newFolderId(r, rnd));
  assert.ok(noDupes(r), "duplicate id after step " + i);
  for (const id2 of have) if (r.top.includes(id2) || r.folders.some((f) => f.ids.includes(id2))) have.add(id2);
  same(drawn(r, CUR), CUR); // every community still drawn once
  assert.equal(r.top.filter((t) => typeof t === "string").length, r.folders.length, "every folder listed once");
}
// once placed, an id stays placed through every move
const placedNow = new Set(allIds(r));
assert.ok(placedNow.size > 0);
const r2 = m.placeItem(m.addFolder(r, "Z", "fz"), 14, { folder: "fz" });
for (const id of placedNow) assert.ok(allIds(r2).includes(id), "id " + id + " dropped by a move");

// ── pending join requests ──
assert.deepEqual(m.parsePending({ data: [{ id: 5, name: " Cool " }, { group: { id: 6, name: "Nested" } }, { id: 5, name: "dup" }, { id: "x" }, null, { id: 7 }] }),
  [{ id: 5, name: "Cool" }, { id: 6, name: "Nested" }, { id: 7, name: "Community 7" }]);
assert.deepEqual(m.parsePending(undefined), []); assert.deepEqual(m.parsePending({ data: "no" }), []);

// ── new: undo of "delete folder" brings back the folder and its communities ──
{
  let o = m.addFolder(m.addFolder(m.emptyOrg(), "A", "fa"), "B", "fb");
  for (const id of [11, 12, 13]) o = m.placeItem(o, id, { folder: "fa" }, CUR);
  const gone = o.folders[0], back = m.restoreFolder(m.removeFolder(o, "fa"), gone);
  assert.deepEqual(back, { ...o, folders: [o.folders[1], o.folders[0]] });
}
// folders saved by 0.8.0 go through unchanged
const saved080 = { v: 1, top: [3, "fa", 9], folders: [{ id: "fa", name: "Work", ids: [4, 5], open: false }] };
assert.deepEqual(m.clean(saved080), saved080);
