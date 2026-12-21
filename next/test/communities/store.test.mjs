// This area's saved lists. What breaks: folders wiped after a failed read, two tabs erasing each other's change, one account seeing another's list.
// The round trip is ported from test/unit/groupfolders.test.mjs.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, load, startWorker } from "../kit.mjs";
const f = await load("features/communities/folders.ts"), l = await load("features/communities/list.ts");
const tab = () => load("features/communities/saved.ts"); // its own copy, like another tab
let chrome, data;
beforeEach(async () => { fakePage(); chrome = fakeChrome(); data = chrome.storage.local.data; await startWorker("export const worker = {};"); });
const KEY = "rx.groups.org";
const mine = f.clean({ v: 1, top: [5, "fa", 7], folders: [{ id: "fa", name: "Friends", ids: [11, 12], open: false }] });

test("save then load returns the same folders and ids; another account never sees them", async () => {
  const s = await tab();
  await s.change(10, KEY, f.clean, () => mine);
  assert.deepEqual(f.clean(await s.load(10, KEY)), mine);
  assert.deepEqual(Object.keys(data), ["rx.groups.org@10"]); assert.deepEqual(JSON.parse(JSON.stringify(data["rx.groups.org@10"])), JSON.parse(JSON.stringify(mine)), "the stored shape is 0.8.0's");
  assert.equal(await s.load(20, KEY), undefined);
  await s.change(20, KEY, f.clean, (o) => f.addFolder(o, "Other", "fb"));
  assert.deepEqual(f.clean(await s.load(10, KEY)), mine, "changing one account leaves the other alone");
});

test("two tabs change at the same moment: both changes are there (break: writing the whole list from memory)", async () => {
  const [a, b] = [await tab(), await tab()];
  data["rx.groups.org@10"] = structuredClone(mine);
  await Promise.all([a.change(10, KEY, f.clean, (o) => f.renameFolder(o, "fa", "New name")), b.change(10, KEY, f.clean, (o) => f.addFolder(o, "Second", "fb"))]);
  const now = f.clean(await a.load(10, KEY));
  assert.deepEqual(now.folders.map((x) => x.name).sort(), ["New name", "Second"]); assert.deepEqual(now.folders.find((x) => x.id === "fa").ids, [11, 12]);
  await Promise.all([a.change(10, l.PREFS_KEY, l.cleanPrefs, (p) => l.togglePin(p, 1)), b.change(10, l.PREFS_KEY, l.cleanPrefs, (p) => l.togglePin(p, 2))]);
  assert.deepEqual([...l.cleanPrefs(await a.load(10, l.PREFS_KEY)).pins].sort(), [1, 2]);
});

test("a read that fails writes nothing (break: 'could not read' taken for 'no folders')", async () => {
  data["rx.groups.org@10"] = structuredClone(mine);
  const s = await tab(), get = chrome.storage.local.get, set = chrome.storage.local.set;
  let writes = 0;
  chrome.storage.local.set = (...a) => { writes++; return set.apply(chrome.storage.local, a); };
  chrome.storage.local.get = async () => { throw new Error("broken"); };
  await assert.rejects(s.change(10, KEY, f.clean, (o) => f.addFolder(o, "x", "fx")));
  chrome.storage.local.get = get;
  assert.equal(writes, 0); assert.deepEqual(f.clean(data["rx.groups.org@10"]), mine);
});

test("stored data of another shape is left as it is, and the user is told", async () => {
  const s = await tab();
  for (const odd of ["text", 5, [1, 2], true]) {
    data["rx.groups.org@10"] = odd;
    await assert.rejects(s.change(10, KEY, f.clean, (o) => f.addFolder(o, "x", "fx")), (e) => { assert.match(s.sorrySaved(e), /can't be read, so nothing was changed/); return true; });
    assert.deepEqual(data["rx.groups.org@10"], odd);
  }
});

test("an edit that changes nothing does not write", async () => {
  data["rx.groups.org@10"] = structuredClone(mine);
  const s = await tab();
  chrome.storage.local.set = async () => { throw new Error("wrote"); };
  assert.deepEqual(await s.change(10, KEY, f.clean, () => null), mine); assert.deepEqual(await s.change(10, KEY, f.clean, (o) => o), mine);
});

test("a newer version or another kind of part is left as it is (break: the next folder edit saves over it)", async () => {
  const s = await tab(), y = await load("features/communities/layout.ts"), add = (o) => f.addFolder(o, "x", "fx");
  for (const odd of [{ v: 2, top: [], folders: [] }, { v: 1, top: [5], folders: { fa: { name: "Friends" } } }, { v: 1, top: "5", folders: [] }]) {
    data["rx.groups.org@10"] = structuredClone(odd);
    await assert.rejects(s.change(10, KEY, f.clean, add), { name: "Unreadable" }); assert.deepEqual(data["rx.groups.org@10"], odd);
  }
  assert.throws(() => s.opened({ v: 1, pins: { 5: true } }, l.cleanPrefs), { name: "Unreadable" }); assert.throws(() => s.opened({ v: 1, global: {}, per: [1] }, y.clean), { name: "Unreadable" });
  assert.deepEqual(s.opened({ pins: [5] }, l.cleanPrefs).pins, [5], "a missing part is fine"); assert.deepEqual(s.opened(undefined, f.clean), f.clean(null));
});
