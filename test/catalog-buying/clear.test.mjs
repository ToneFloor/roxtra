// What one press would lose for good is asked for first: the saved searches, and the list in the UGC Tester.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, load } from "../kit.mjs";

const page = fakePage("https://www.roblox.com/charts"), T = globalThis.T = { buttons: {} }, El = globalThis.HTMLElement.prototype;
El.insertBefore = function (el, at) { this.put(at ? this.kids.indexOf(at) : this.kids.length, el); };
El.focus = El.select = () => {};
Object.defineProperty(El, "firstElementChild", { configurable: true, get() { return this.children[0] ?? null; } });
const KIT = {
  "ui": `import { h } from "./core/dom"; export { h }; export const button = (o) => (T.buttons[o.label] = o.onPress, { el: h("button"), set() {} }), iconButton = button, enter = async () => {}, exit = enter, glide = enter, icon = () => h("i"), mask = (el) => el, oops = () => {};`,
  "ui/toast.shared": "export const copy = async () => true, undoable = (_, undo) => (T.undo = undo, { close() {} });",
  "ui/flow.shared": `import { h } from "./core/dom"; export const emptyState = () => h("i"), failed = emptyState, noMatch = emptyState, segments = () => ({ el: h("i") }), reorder = async (_, run) => (run(), true);`,
  "ui/forms.shared": `import { h } from "./core/dom"; export const checkbox = () => ({ el: h("i") }), colorField = checkbox, textField = () => ({ el: h("i"), input: h("textarea"), set() {} });`,
  "ui/window.shared": `export const confirm = async (o) => { T.question = o.title; return T.yes(); }, openDialog = (o) => { const el = globalThis.document.createElement("dialog"); el.append(...[o.body].flat()); globalThis.document.body.append(el); T.title = o.title; return { el, root: { signal: o.signal }, close() {} }; };`,
  "core/lookups": "export const thumb = async () => null, id = (v) => Number.isSafeInteger(v) && v > 0 ? v : null;",
};
const ctx = { signal: new AbortController().signal, get: () => true, after: () => () => {} };

test("Clear recent searches: Cancel keeps them, Clear takes what was saved at the press, and a failure is not called cleared", async () => {
  const saved = []; T.change = async (c) => { saved.push(c); if (T.broken) throw new Error("disk full"); return []; };
  const { open } = await load("features/catalog-buying/search/window.ts", { stub: { ...KIT,
    "core/net": "export const viewer = () => 10;", "features/discover-chat/public": "export const bookmarkedGames = async () => [];", "features/foundation/public": "export const openPage = null;", "features/items/public": "export const readRecent = async () => [];",
    "features/catalog-buying/search/history": "export const readHistory = async () => [], historyResults = () => [], changeHistory = (_, c) => T.change(c);",
    "features/catalog-buying/search/sources": "export class Limited extends Error {} export class NeedLogin extends Error {} export const ask = async () => [], KEEP = 300_000;" } });
  open(ctx, "clear recent"); await page.calm();
  const press = async () => { page.body.querySelectorAll(".rx-ps-row").find((r) => /^Clear\b/.test(r.textContent)).dispatchEvent(new Event("click")); await page.calm(); }, said = () => page.body.querySelector(".rx-ps-status").textContent;
  T.yes = () => false; await press(); assert.match(T.question, /recent searches/i); assert.deepEqual(saved, []);
  let answered = 0; T.yes = async () => { await page.calm(20); answered = Date.now(); return true; };
  T.broken = true; await press(); await page.calm(); assert.match(said(), /^Couldn't/);
  T.broken = false; open(ctx, "clear recent"); await press(); await page.calm(); assert.match(said(), /cleared/i);
  assert.equal(saved.length, 2); assert.ok(saved[1].clear < answered, "a search in another tab while it asks stays");
});

test("the UGC Tester: Clear all asks, and the window is named like the button that opened it", async () => {
  const { openTester } = await load("features/catalog-buying/tester/panel.ts", { stub: { ...KIT, "core/net": "export const whoIs = () => new Promise(() => {});", "features/catalog-buying/tester/find": "export const find = async (_, refs) => refs.map((r) => [{ id: r.id, name: `Hat ${r.id}`, assetTypeId: 8, on: true }]);",
    "features/avatar/public": "export const ASSET_NAME = {}, previewable = () => true, loadViewer = null, Avatar3dError = Error, asAvatar3dError = null, lookToV2 = null, plainNote = null, renderBody = null, wornLook = null, buildItemAvatar = null, mannequinAvatar = null;" } });
  await openTester(ctx, [{ id: 5, kind: "asset" }, { id: 7, kind: "asset" }], page.el("button", {}, "Test on avatar")); await page.calm();
  assert.equal(T.title, "Test on avatar");
  const ids = () => page.body.querySelectorAll("li").map((l) => l.getAttribute("data-id")).join();
  T.yes = () => false; await T.buttons["Clear all"](); assert.equal(ids(), "5,7", "Cancel keeps the list");
  T.yes = () => true; await T.buttons["Clear all"](); assert.equal(ids(), "");
});

// Breaks if ids Roblox did not answer for vanish, or what was typed meanwhile is overwritten.
test("the UGC Tester: what got no answer goes back into the field, before what was typed meanwhile", async () => {
  const { openTester } = await load("features/catalog-buying/tester/panel.ts", { stub: { ...KIT, "core/net": "export const whoIs = () => new Promise(() => {});",
    "ui/forms.shared": `import { h } from "./core/dom"; export const checkbox = () => ({ el: h("i") }), colorField = checkbox, textField = () => { const input = T.input = h("textarea"); input.value = "typed"; return { el: h("i"), input, set(p) { if (p.value !== undefined) input.value = p.value; } }; };`,
    "features/catalog-buying/tester/find": "export const find = async () => [[{ id: 5, name: `Hat`, assetTypeId: 8, on: true }], null, [{ id: 21, name: `A`, assetTypeId: 8, on: true, from: 900 }, { id: 22, name: `B`, assetTypeId: 0, on: true, from: 900, lost: true }]];",
    "features/avatar/public": "export const ASSET_NAME = {}, previewable = () => true, loadViewer = null, Avatar3dError = Error, asAvatar3dError = null, lookToV2 = null, plainNote = null, renderBody = null, wornLook = null, buildItemAvatar = null, mannequinAvatar = null;" } });
  for (const d of page.body.querySelectorAll("dialog")) d.remove();
  await openTester(ctx, [{ id: 5, kind: "asset" }, { id: 8, kind: "bundle" }, { id: 900, kind: "bundle" }]);
  assert.equal(T.input.value, "https://www.roblox.com/bundles/8/\nhttps://www.roblox.com/bundles/900/\ntyped");
  assert.equal(page.body.querySelectorAll("li").map((l) => l.getAttribute("data-id")).join(), "5,21");
});
