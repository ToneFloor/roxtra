// Communities list tools. Ported unchanged from test/unit/grouplist.test.mjs.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const l = await load("features/communities/list.ts"), g = await load("features/communities/folders.ts"), n = await load("features/communities/format.ts");
const m = { ...l, parseMyGroups: l.parseMine, normalizePrefs: l.cleanPrefs, defaultPrefs: () => l.cleanPrefs(null), shortCount: n.compact };
const f = { ...g, layoutOf: g.rowsOf, emptyOrg: () => g.NONE };

const info = m.parseMyGroups({ data: [
  { group: { id: 1, name: "beta", memberCount: 50, owner: { userId: 10 } }, role: { name: "Owner", rank: 255 } },
  { group: { id: 2, name: "Alpha", memberCount: 5000 }, role: { name: "Member", rank: 1 } },
  { group: { id: 3, name: "gamma", memberCount: 10 }, role: { name: "Admin", rank: 200 } },
  { group: { id: 4, name: "Delta", memberCount: 900, owner: { userId: 10 } }, role: { name: "Boss", rank: 254 } },
  { group: { id: 2, name: "dup" }, role: {} }, { role: {} }] }, 10);
assert.equal(info.size, 4); assert.equal(info.get(1).owned, true); assert.equal(info.get(4).owned, true, "owner id counts even below rank 255"); assert.equal(info.get(2).role, "Member");

// prefs
const p0 = m.normalizePrefs({ pins: [3, 3, "x", -1, 2], sort: "bogus", ownedFirst: 1, compact: true });
assert.deepEqual(p0, { v: 1, pins: [3, 2], sort: "default", ownedFirst: false, compact: true });
assert.deepEqual(m.togglePin(p0, 3).pins, [2]); assert.deepEqual(m.togglePin(p0, 9).pins, [3, 2, 9]);
assert.equal(m.keepsOrder(m.defaultPrefs()), true); assert.equal(m.keepsOrder({ ...m.defaultPrefs(), pins: [1] }), false);
assert.equal(m.normalizePrefs({ pins: Array.from({ length: 80 }, (_, i) => i + 1) }).pins.length, m.MAX_PINS);

const ids = (rs) => rs.map((r) => (r.kind === "folder" ? "F:" + r.folder.id : (r.pinned ? "*" : "") + r.id));
const flat = f.layoutOf(f.emptyOrg(), [1, 2, 3, 4]);
assert.deepEqual(ids(m.arrange(flat, info, m.defaultPrefs())), ["1", "2", "3", "4"], "default keeps Roblox's order");
assert.deepEqual(ids(m.arrange(flat, info, { ...m.defaultPrefs(), sort: "name" })), ["2", "1", "4", "3"], "name, case-insensitive");
assert.deepEqual(ids(m.arrange(flat, info, { ...m.defaultPrefs(), sort: "members" })), ["2", "4", "1", "3"]);
assert.deepEqual(ids(m.arrange(flat, info, { ...m.defaultPrefs(), sort: "role" })), ["1", "4", "3", "2"]);
assert.deepEqual(ids(m.arrange(flat, info, { ...m.defaultPrefs(), ownedFirst: true })), ["1", "4", "2", "3"], "owned first, otherwise stable");
assert.deepEqual(ids(m.arrange(flat, info, { ...m.defaultPrefs(), sort: "name", pins: [3, 99] })), ["*3", "2", "1", "4"], "pins first, unknown pins ignored");

// with folders: sorting stays inside each run, folder rows keep their place, every community once
let org = f.addFolder(f.emptyOrg(), "Work", "fw");
org = f.placeItem(org, 3, { folder: "fw" }, [1, 2, 3, 4]);
org = f.placeItem(org, 1, { folder: "fw" }, [1, 2, 3, 4]);
const rows = f.layoutOf(org, [1, 2, 3, 4]);
const got = m.arrange(rows, info, { ...m.defaultPrefs(), sort: "name" });
assert.deepEqual(ids(got), ["F:fw", "1", "3", "2", "4"]);
const pinned = m.arrange(rows, info, { ...m.defaultPrefs(), pins: [1] });
assert.deepEqual(ids(pinned), ["*1", "F:fw", "3", "2", "4"], "a pinned community leaves its folder");
const once = pinned.flatMap((r) => (r.kind === "item" ? [r.id] : []));
assert.equal(new Set(once).size, once.length);

assert.equal(m.matches("Roblox Dev Club", "dev rob"), true); assert.equal(m.matches("Roblox", "qz"), false); assert.equal(m.matches("Any", ""), true);
assert.equal(m.shortCount(999), "999"); assert.equal(m.shortCount(1250), "1.3K"); assert.equal(m.shortCount(2_500_000), "2.5M"); assert.equal(m.shortCount(999_999), "1M");
assert.deepEqual(m.quickLinks(7).map((l) => l[0]), ["Configure", "Revenue", "Members", "Audit log"]);

// new: a count Roblox did not send is unknown, not 0
assert.equal(m.parseMine({ data: [{ group: { id: 8, name: "x" }, role: {} }] }, 1).get(8).members, null);
// dragging is only offered while "Your order" is what you see (old bug 16: a drop in a sorted list rewrote it)
assert.equal(m.canDrag(m.defaultPrefs()), true); assert.equal(m.canDrag({ ...m.defaultPrefs(), sort: "name" }), false); assert.equal(m.canDrag({ ...m.defaultPrefs(), ownedFirst: true }), false);
// prefs saved by 0.8.0 go through unchanged
const saved080 = { v: 1, pins: [5, 9], sort: "members", ownedFirst: true, compact: false };
assert.deepEqual(m.cleanPrefs(saved080), saved080);

// a full list of pins: the 51st is not taken and no other is dropped (plan, decision 21); unpinning still works
{ const full = m.normalizePrefs({ pins: Array.from({ length: m.MAX_PINS }, (_, i) => i + 1) }); assert.equal(m.togglePin(full, 999), full); assert.equal(m.togglePin(full, 1).pins.length, m.MAX_PINS - 1); }
