// One press, one question, one request. Enter in a text field does not ask the button if it is busy, so the tool has to know it itself.
// Breaks if: a second Enter or click while the first is on its way saves the outfit twice, asks twice, or publishes a look twice.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, later, load } from "../kit.mjs";

const page = fakePage("https://www.roblox.com/my/avatar"); page.body.constructor.prototype.replaceChildren = function (...k) { for (const x of [...this.kids]) x.remove?.(); this.kids = []; this.append(...k); };
const ui = globalThis.ui = { enter: {}, press: {}, menu: null, asked: 0, sent: 0, wait: null }, EL = `const el = () => document.createElement("div"); export `, AV = "features/avatar";
const { makeBar, pane, looks } = await load(null, { code: `export { makeBar } from "./${AV}/staged/bar"; export { pane } from "./${AV}/tools/pane-outfits"; export { screen as looks } from "./${AV}/editor/page/tools/looks";`, stub: {
  "ui": `${EL} const button = (o) => { ui.press[o.label] = o.onPress; return { el: el(), set() {} }; }, iconButton = button, mask = (x) => x, icon = el;`,
  "ui/forms.shared": `${EL} const textField = (o) => { const input = { value: "Red" }; ui.enter[o.label] = () => o.onSubmit(input.value); return { el: el(), input, set() {} }; }, searchField = () => ({ el: el() });`,
  "ui/float.shared": `export const openMenu = () => {}, openPopover = () => ({ close() {} });`, "ui/flow.shared": `${EL} const disclosure = el, emptyState = el, noMatch = el, skeleton = el;`, "ui/list.shared": `${EL} const list = () => ({ el: el(), items() {}, refresh() {} });`,
  "ui/window.shared": `export const confirm = async () => { ui.asked++; await ui.wait; return true; }, openDialog = () => {};`,
  [`${AV}/api/avatar.shared`]: `export const viewer = () => 5, checkOutfitName = () => null, createOutfitStep = 0, preview = 0, describeDiff = 0, diffLooks = 0, send = async () => { ui.sent++; await ui.wait; return { state: "done" }; };`,
  [`${AV}/api/outfits.shared`]: `export const checkOutfitName = () => null, replaceOutfit = 0, saveOutfit = async () => { ui.sent++; await ui.wait; return { ok: true, text: "" }; };`,
  [`${AV}/api/wearable.shared`]: `export const wearable = 0;`, [`${AV}/ask.shared`]: `export const askAndWear = 0, toneOf = 0;`, [`${AV}/classic/page.shared`]: `export const redraw = 0;`, [`${AV}/tools/desk`]: `${EL} const outfitsFoot = () => ({ el: el(), load: async () => {} });`, [`${AV}/view.shared`]: `${EL} const costBox = el, failed = el, picture = el, pricesOf = 0, waitText = 0;`,
  [`${AV}/net`]: `export const read = async () => ({ list: [{ id: "a1", name: "Mine", total: 1 }], next: null });`, [`${AV}/editor/page/add`]: `export const wearCard = 0;`, [`${AV}/editor/page/worn`]: `export const catalogLink = 0, openTab = 0;`, [`${AV}/editor/page/tools/contents`]: `export const contents = 0;`,
  [`${AV}/editor/page/cards`]: `${EL} const cardEl = (e, o) => { ui.menu = o.menu; return el(); }, cardPicture = el;`,
} });
const ctx = { signal: new AbortController().signal, get: () => true }, look = { assets: [] };
/** Twice while the first is on its way, then the answers come. */
async function twice(press) {
  let go; ui.asked = ui.sent = 0; ui.wait = new Promise((ok) => { go = ok; }); press(); press(); await later(5); press(); go(); await later(5); return [ui.asked, ui.sent];
}
test("staged editor: Save as outfit", async () => {
  makeBar(ctx, { watch() {}, dirty: () => false }, {}, () => {}); ui.press["More ways to save"](); assert.deepEqual(await twice(ui.enter["Name of the new outfit"]), [0, 1]);
});
test("avatar tools: save what you wear", async () => {
  pane(ctx, { outfits: { rows: [{ id: 1, name: "A" }], next: null, load: async () => {} }, keep: (_, make) => make(), look, say() {}, watch() {} }); assert.deepEqual(await twice(ui.enter["Save what you wear as"]), [1, 1]);
});
test("full editor: publish a look, take one down", async () => {
  looks({ me: 5, loaded: () => true, issues: () => [], store: { ready: true, doc: { look } }, say() {} }, ctx); await later(5);
  assert.deepEqual(await twice(ui.press["Publish this avatar"]), [1, 1]); await later(5); const down = ui.menu().find((x) => x.label === "Take down"); assert.deepEqual(await twice(down.onPress), [1, 1]);
});
