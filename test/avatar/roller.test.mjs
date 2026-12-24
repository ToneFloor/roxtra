// The outfit roller. Breaks if: an item you wear already is sent as a bare copy (your adjustments are gone), a roll while the question is open changes what is sent, or a kind that was never rolled is taken off.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, later, load } from "../kit.mjs";

fakePage("https://www.roblox.com/my/avatar");
const all = globalThis.all = { asks: [], buttons: [] }, AV = "features/avatar", el = `document.createElement("div")`;
test("what is sent is what was shown at the press, put on what is worn then", async () => {
  const { pane } = await load(`${AV}/tools/pane-roller.ts`, { stub: {
    "ui": `export const button = (o) => { all.buttons.push(o); return { el: Object.assign(${el}, { dataset: {} }), set() {} }; }, iconButton = button;`, "ui/flow.shared": "export const emptyState = 0;",
    [`${AV}/ask.shared`]: "export const askAndWear = async (_, o) => { all.asks.push(o); return { state: 'cancelled', text: '' }; }, toneOf = 0;", [`${AV}/classic/page.shared`]: "export const redraw = 0;",
    [`${AV}/view.shared`]: `export const picture = () => ${el};`, [`${AV}/tools/preview`]: "export const preview = () => null;",
    [`${AV}/tools/desk`]: "export const asItem = (i) => ({ id: i.id, name: i.name, assetType: { id: i.typeId, name: i.typeName } });",
  } });
  for (const [k, f] of [["before", function (x) { this.insertAdjacentElement("beforebegin", x); }], ["replaceWith", function (x) { this.before(x); this.remove(); }]]) HTMLElement.prototype[k] ??= f;
  Object.defineProperty(HTMLElement.prototype, "parentNode", { configurable: true, get() { return this.parentElement; } }); Object.defineProperty(HTMLElement.prototype, "dataset", { configurable: true, writable: true, value: {} });
  const own = (id, typeId) => ({ id, name: `Item ${id}`, typeId, typeName: `Kind ${typeId}` }), hat = (id, meta) => ({ id, name: `Item ${id}`, assetType: { id: 8, name: "Hat" }, ...(meta ? { meta } : {}) });
  const kept = new Map([[8, { item: hat(1), held: true }]]), press = (label) => all.buttons.find((b) => b.label.startsWith(label)).onPress();
  pane({ signal: new AbortController().signal }, { items: [own(1, 8), own(2, 8), own(5, 42)], keep: () => kept, watch() {}, look: null, say() {} });
  press("Review and wear"); press("Roll everything"); assert.deepEqual([kept.get(8).item.id, kept.get(42).item.id], [1, 5]); kept.set(8, { item: hat(2), held: false }); await later();
  const cur = { type: "R15", colors: null, scales: null, assets: [hat(1, { version: 1, scale: { X: 2 } }), hat(3), { id: 7, name: "Face", assetType: { id: 42, name: "Face" } }] };
  assert.deepEqual(all.asks[0].edit(cur), { ...cur, assets: [cur.assets[2], cur.assets[0]] });
});
