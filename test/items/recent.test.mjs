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
test("Undo of a removal: back at its old place, and never twice", () => { // breaks when it lands on top, or beside a newer visit of the same item
  const list = [item(3, 30), item(1, 10)], back = (id, at) => m.applyChange(list, { do: "back", entry: item(id, at) }).map((e) => `${e.id} ${e.at}`);
  assert.deepEqual([back(2, 20), back(3, 5)], [["3 30", "2 20", "1 10"], ["3 30", "1 10"]]);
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

/** The list as it stands on the page, opened. `T`: what the user answers, what Roblox was asked, what it says. */
async function opened(local) {
  fakeChrome({ local: { [KEY]: { 10: local } } });
  await startWorker();
  const page = fakePage("https://www.roblox.com/catalog"), T = globalThis.T = { yes: false, asked: [], buttons: {}, open: null, answer: null, back: null, undo: null, said: [] }, tries = [];
  globalThis.HTMLElement.prototype.insertBefore = function (el, at) { this.put(at ? this.kids.indexOf(at) : this.kids.length, el); };
  const list = await load("", { code: `export * from "./features/items/recentList"; export { changeRecent } from "./features/items/recent";`, stub: {
    "ui": `import { h } from "./core/dom"; export const button = (o) => (T.buttons[o.label] = o.onPress, { el: h("i") }), iconButton = button, mask = (el) => el, tip = mask;`,
    "ui/flow.shared": `import { h } from "./core/dom"; export const disclosure = (o) => (T.open = (on = true) => o.onToggle(on), { el: h("div", null, o.body) }), emptyState = (o) => h("p", null, o.title), failed = emptyState, skeleton = () => h("i"), reorder = async (_, run) => run(), swap = async (box, next) => { box.textContent = ""; box.append(...[next].flat()); };`,
    "ui/window.shared": "export const confirm = () => new Promise((yes) => { T.answer = yes; });",
    "ui/toast.shared": "export const toast = (o) => { T.said.push(o.text); }, undoable = (text, undo) => { T.said.push(text); T.undo = undo; };",
    "core/lookups": "export const thumb = async () => null;",
    "core/net": `export const viewer = () => 10, read = async (_, __, o) => { T.asked.push(o.body.items.map((i) => i.id).join()); if (T.lost) throw new Error("no answer"); return o.parse({ data: o.body.items.map((i) => ({ ...i, price: 60 })) }); };` } });
  let later = () => {};
  const el = list.recentList({ signal: new AbortController().signal, name: "t", get: () => true, watch() {}, back(_ms, run) { T.back = run; }, again: (go) => { tries.push(go); return go().catch(() => {}); } }, 10, Promise.resolve(), (again) => { later = again; });
  page.body.append(el); T.open(); await page.calm();
  return { T, page, tries, saved: () => later(), change: list.changeRecent, lines: () => el.querySelectorAll(".small").map((x) => x.textContent.replace(/ · [^·]*$/, "")) };
}
test("Clear history asks first, and takes what was listed at the press", async () => { // breaks when one press forgets everything, or an item opened while it asks goes too
  try {
    const { T, page, change } = await opened([item(2), item(1)]), ids = () => saved()[10].map((e) => e.id);
    T.buttons["Clear history"](); await page.calm(); assert.deepEqual(ids(), [2, 1], "nothing goes before the answer");
    T.answer(false); await page.calm(); assert.deepEqual(ids(), [2, 1], "Cancel keeps the list");
    T.buttons["Clear history"](); await page.calm(); await change(10, view(3, Date.now() + 5)); T.answer(true); await page.calm(); assert.deepEqual(ids(), [3]);
  } finally { delete globalThis.document; }
});
test("today's prices are lost: the old ones say so, and Roblox is asked again, once for all", async () => { // breaks when a saved price looks like today's, or stays for good
  try {
    const { T, page, tries, saved: visit, change, lines } = await opened([item(1, 1, { price: 70 })]);
    assert.deepEqual(lines(), ["R$ 60 · down R$ 10"]);
    T.lost = true; await change(10, view(2, 2)); await change(10, { do: "price", item: { type: "Asset", id: 2 }, price: 60 }); visit(); await page.calm();
    assert.deepEqual(lines(), ["was R$ 60", "R$ 60 · down R$ 10"], "added after the first answer"); assert.equal(tries.length, 2);
    await change(10, view(3, 3)); visit(); await page.calm(); T.lost = false; T.asked.length = 0;
    await tries[1](); assert.deepEqual(T.asked, [], "a newer question took over"); await tries[2]();
    assert.deepEqual(T.asked, ["3,2,1"]); assert.deepEqual(lines().slice(1), ["R$ 60", "R$ 60 · down R$ 10"]);
  } finally { delete globalThis.document; }
});
test("items opened in other tabs are there when the list is opened again, and when you come back to it", async () => { // breaks when the list is read once
  try {
    const { T, page, change, lines } = await opened([item(1)]);
    T.open(false); await change(10, view(2, 2)); T.back(); await page.calm(); assert.equal(lines().length, 1, "closed: nothing is read");
    T.open(); await page.calm(); assert.equal(lines().length, 2);
    await change(10, view(3, 3)); T.back(); await page.calm(); assert.equal(lines().length, 3);
  } finally { delete globalThis.document; }
});
