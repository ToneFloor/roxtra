// The saved history: data the user would lose.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakePage, load, startWorker } from "../kit.mjs";

const KEY = "roxtra.recentItems";
// one lock per name, like a browser's, shared by all "tabs" of the test
let line = Promise.resolve();
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks: { request: (_, run) => (line = line.catch(() => {}).then(run)) } } });
const m = await load("features/items/recent.ts");
const item = (id, at = id, more = {}) => ({ id, type: "Asset", name: "n" + id, at, ...more });
const view = (id, at) => ({ do: "view", item: { type: "Asset", id }, name: "n" + id, at });
const saved = () => globalThis.chrome.storage.local.data[KEY];

test("two tabs: removing in one keeps what the other added", async () => { // breaks when a tab writes the list it read earlier (0.8.0 did)
  fakeChrome({ local: { [KEY]: { 10: [item(2), item(1)] } } });
  const open = await m.readRecent(10); // tab A shows the list
  await m.changeRecent(10, view(3, 3)); // tab B opens an item
  assert.deepEqual((await m.changeRecent(10, { do: "remove", item: open[1] })).map((e) => e.id), [3, 2]);
  assert.deepEqual(saved()[10].map((e) => e.id), [3, 2]);
});
test("ten tabs at the same moment lose nothing", async () => { // breaks without the core's update()
  fakeChrome();
  await Promise.all(Array.from({ length: 10 }, (_, i) => m.changeRecent(10, view(i + 1, i))));
  assert.equal(saved()[10].length, 10);
});
test("clear keeps what was opened after the press, and only empties one account", async () => {
  const other = [{ ...item(9), odd: true }], anon = "whatever it was";
  fakeChrome({ local: { [KEY]: { 10: [item(3, 300), item(1, 100)], 77: other, anon } } });
  await m.changeRecent(10, { do: "clear", until: 200 });
  assert.deepEqual(saved(), { 10: [item(3, 300, { price: undefined })], 77: other, anon });
});
test("clear also takes an item saved while the clock was ahead", () => { // breaks when only the time of the press counts
  const shown = [item(2, 9000), item(1, 100)], after = m.applyChange([item(3, 9500), ...shown], { do: "clear", until: m.clearUntil(shown, 500) });
  assert.deepEqual(after.map((e) => e.id), [3]); assert.equal(m.clearUntil([], 500), 500);
});
test("a damaged list is never written over", async () => { // breaks when "can't read" becomes an empty list
  for (const bad of ["text", [1], { 10: "text", 77: [item(1)] }]) {
    fakeChrome({ local: { [KEY]: bad } });
    await assert.rejects(m.changeRecent(10, view(1, 1)));
    assert.deepEqual(saved(), bad);
  }
});
test("a history from 0.8.0 reads back the same", async () => {
  const old = [{ id: 5, type: "Bundle", name: "Look", price: null, at: 5 }, { id: 5, type: "Asset", name: "Hat", price: 70, at: 4 }];
  fakeChrome({ local: { [KEY]: { 10: old } } });
  assert.deepEqual(await m.readRecent(10), old);
  assert.deepEqual(await m.readRecent(11), []);
});
test("a second visit keeps the price from the first, so the change can be shown", async () => {
  fakeChrome({ local: { [KEY]: { 10: [item(1, 1, { price: 70 })] } } });
  assert.equal((await m.changeRecent(10, view(1, 9)))[0].price, 70);
  assert.equal((await m.changeRecent(10, { do: "price", item: { type: "Asset", id: 1 }, price: null }))[0].price, null);
  assert.equal((await m.changeRecent(10, { do: "price", item: { type: "Bundle", id: 1 }, price: 5 }))[0].price, null, "bundle 1 is another item");
});
test("on roblox.com the worker does the writing", async () => { // breaks when the key may not be changed from a page
  fakeChrome({ local: { [KEY]: { 77: [item(1)] } } });
  await startWorker();
  fakePage("https://www.roblox.com/catalog/3/x");
  try {
    await Promise.all([m.changeRecent(10, view(3, 3)), m.changeRecent(10, view(4, 4))]);
    assert.deepEqual(saved()[10].map((e) => e.id).sort(), [3, 4]); assert.deepEqual(saved()[77], [item(1)]);
  } finally { delete globalThis.document; }
});
