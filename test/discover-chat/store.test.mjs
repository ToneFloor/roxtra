// Saved lists: no edit is ever lost, no account sees another's data, nothing unreadable is written over. Includes every rule of test/unit/bookmarkmove.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, later } from "../kit.mjs";
import { loadFaked, net } from "./fake.mjs";

const H = "roxtra.hiddenGames", P = "roxtra.playlists", B = "roxtra.gameBookmarks", MARKS = { "rx.us.mig.dc": { to: 7, at: 1 }, "rx.us.mig.bm": { to: 7, at: 1 }, "rx.us.mig.nt": { to: 7, at: 1 } };
const legacy = { version: 1, categories: [], bookmarks: Object.fromEntries([10, 11, 12].map((u) => [u, { universeId: u, rootPlaceId: 900 + u, name: "Game " + u, categoryIds: [], addedAt: u }])) };
/** Storage as slow as a real one, so that changes without a lock would overlap. `data` is what is stored. */
function start(local = {}, marks = MARKS) {
  net.me = 7;
  const c = fakeChrome({ local: { ...marks, ...local } }), a = c.storage.local, log = { sets: 0, removes: 0 };
  for (const k of ["get", "set", "remove"]) { const f = a[k].bind(a); a[k] = async (x) => { if (k !== "get") log[k + "s"]++; const r = k === "get" ? await f(x) : undefined; await later(2); return k === "get" ? r : f(x); }; }
  return { data: a.data, log };
}
const two = () => Promise.all([loadFaked("lists/store.shared.ts", "lists/playlistStore.ts"), loadFaked("lists/store.shared.ts", "lists/playlistStore.ts")]); // two tabs
const marked = (d) => (d[`${P}@7`]?.lists.find((l) => l.id === "bookmarks")?.items ?? []).map((i) => i.universeId).sort((a, b) => a - b);

test("ten changes at once from two tabs: all ten are stored", async () => {
  const { data } = start(), [a, b] = await two();
  await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? a : b).changeHidden({ type: "hide", universeId: i + 1, name: "G" })));
  assert.deepEqual(Object.keys(data[`${H}@7`].items).map(Number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? a : b).changeLists({ type: "add", id: "bookmarks", item: { universeId: i + 1, rootPlaceId: 5 } })));
  assert.deepEqual(marked(data), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});
test("signed out: nothing is written, not under any key", async () => {
  const { data, log } = start(), [a] = await two();
  net.me = null;
  await assert.rejects(a.changeHidden({ type: "hide", universeId: 1 }), /Sign in/);
  await assert.rejects(a.changeLists({ type: "create", name: "x" }), /Sign in/);
  assert.deepEqual(await a.hiddenList(), { version: 1, items: {}, keywords: [], creators: [] });
  assert.equal((await a.playlists()).lists.length, 1);
  assert.deepEqual([log.sets, Object.keys(data).length], [0, 3]);
});
test("accounts are separate", async () => {
  const { data } = start(), [a] = await two();
  await a.changeHidden({ type: "hide", universeId: 1 });
  net.me = 8;
  assert.deepEqual((await a.hiddenList()).items, {});
  await a.changeHidden({ type: "hide", universeId: 2 });
  assert.deepEqual([Object.keys(data[`${H}@7`].items), Object.keys(data[`${H}@8`].items)], [["1"], ["2"]]);
});
test("something stored that can't be read stays byte for byte, and the change is refused", async () => {
  for (const junk of ["text", 5, null, { lists: "x", items: "y" }]) {
    const { data, log } = start({ [`${H}@7`]: junk, [`${P}@7`]: junk }), [a] = await two();
    await assert.rejects(a.changeHidden({ type: "hide", universeId: 1 }), /could not be read/);
    await assert.rejects(a.changeLists({ type: "create", name: "x" }), /could not be read/);
    await assert.rejects(a.hiddenList(), /could not be read/);
    assert.deepEqual([data[`${H}@7`], data[`${P}@7`], log.sets], [junk, junk, 0]);
  }
});
test("a refused change saves nothing, and a change that changes nothing wakes no tab", async () => {
  const { log } = start({ [`${P}@7`]: { version: 1, lists: [{ id: "x", name: "Mine", createdAt: 1, items: [] }] } }), [a] = await two();
  await assert.rejects(a.changeLists({ type: "create", name: "mine" }), /exists/);
  assert.equal(log.sets, 0);
  await a.changeHidden({ type: "hide", universeId: 1 });
  const before = log.sets;
  await a.changeHidden({ type: "hide", universeId: 1 });
  assert.equal(log.sets, before);
});
test("lists of 0.7 without an account go to the first account that signs in, once, and never over its own", async () => {
  const mine = { version: 1, items: { 1: { universeId: 1, name: "A", at: 1 } }, keywords: [], creators: [] };
  const { data } = start({ [H]: mine }, {}), [a, b] = await two();
  await Promise.all([a.hiddenList(), b.hiddenList()]);
  assert.deepEqual([Object.keys((await a.hiddenList()).items), H in data, data["rx.us.mig.dc"].to], [["1"], false, 7]);
  net.me = 8;
  assert.deepEqual((await (await two())[0].hiddenList()).items, {});
  const own = { ...mine, items: {} }, s = start({ [H]: mine, [`${H}@7`]: own }, {});
  assert.deepEqual((await (await two())[0].hiddenList()).items, {});
  assert.deepEqual(s.data[H], mine, "the leftover is kept, not deleted");
});

// ── the old bookmarks ──
test("old bookmarks move once: all there, old key gone, second run does nothing", async () => {
  const { data } = start({ [`${B}@7`]: legacy }), [a] = await two();
  assert.equal(await a.moveBookmarks(7), true);
  assert.deepEqual(marked(data), [10, 11, 12]);
  assert.equal(`${B}@7` in data, false);
  assert.equal(data[`${P}@7`].bookmarksMigrated, true);
  assert.equal(await a.moveBookmarks(7), false);
  assert.deepEqual(marked(data), [10, 11, 12]);
});
test("no old key: nothing is written, no empty Bookmarks list and no mark", async () => {
  const stored = { version: 1, lists: [{ id: "x", name: "Mine", createdAt: 1, items: [] }] }, { data, log } = start({ [`${P}@7`]: stored }), [a] = await two();
  assert.equal(await a.moveBookmarks(7), false);
  await a.playlists();
  assert.deepEqual([data[`${P}@7`], log.sets], [stored, 0]);
});
test("a list marked as moved is never merged again: a removed game stays removed", async () => {
  const { data } = start({ [`${P}@7`]: { version: 1, bookmarksMigrated: true, lists: [{ id: "bookmarks", name: "Bookmarks", createdAt: 0, items: [] }] }, [`${B}@7`]: legacy }), [a] = await two();
  assert.equal(await a.moveBookmarks(7), false);
  assert.deepEqual(marked(data), []);
});
test("two tabs moving at the same moment, one also adding a game: nothing is lost", async () => {
  for (let i = 0; i < 5; i++) {
    const { data } = start({ [`${B}@7`]: legacy }), [a, b] = await two();
    await Promise.all([a.moveBookmarks(7), later(i * 2).then(() => b.moveBookmarks(7)), later(i).then(() => b.changeLists({ type: "add", id: "bookmarks", item: { universeId: 50, rootPlaceId: 5 } }))]);
    assert.deepEqual(marked(data), [10, 11, 12, 50]);
    assert.equal(`${B}@7` in data, false);
  }
});
test("the old key is read together with the playlists, and stays when the new list can't be read", async () => {
  const { data } = start({ [`${P}@7`]: "junk", [`${B}@7`]: legacy }), [a] = await two();
  await assert.rejects(a.moveBookmarks(7), /could not be read/);
  assert.deepEqual([data[`${P}@7`], data[`${B}@7`]], ["junk", legacy]);
});
test("an import is worked out again on what is stored when it is saved", async () => {
  const { data } = start(), [a, b] = await two(), lists = [{ id: "z", name: "New", createdAt: 1, items: [] }];
  assert.equal((await a.previewImport(lists)).addedLists, 1);
  await b.changeLists({ type: "create", name: "Between" });
  await a.importLists(lists);
  assert.deepEqual(data[`${P}@7`].lists.map((l) => l.name), ["Between", "New"]);
});
test("followers hear changes of their account only", async () => {
  start(); const [a, b] = await two(), heard = [], stop = a.onHiddenList((s) => heard.push(Object.keys(s.items).length));
  await later(5); await b.changeHidden({ type: "hide", universeId: 1 });
  net.me = 8; await b.changeHidden({ type: "hide", universeId: 2 }); net.me = 7;
  stop(); await b.changeHidden({ type: "hide", universeId: 3 });
  assert.deepEqual(heard, [1]);
});
