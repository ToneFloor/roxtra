// One press, one question, one request. Enter in a text field does not ask the button if it is busy, so the tool has to know it itself.
// Breaks if: a second Enter or click while the first is on its way saves the outfit twice, asks twice, or publishes a look twice.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, later, load } from "../kit.mjs";

const page = fakePage("https://www.roblox.com/my/avatar"); page.body.constructor.prototype.replaceChildren = function (...k) { for (const x of [...this.kids]) x.remove?.(); this.kids = []; this.append(...k); };
const ui = globalThis.ui = { enter: {}, press: {}, menu: null, asked: 0, sent: 0, wait: null }, EL = `const el = () => document.createElement("div"); export `, AV = "features/avatar";
const { makeBar, makeStage, pane, looks } = await load(null, { code: `export { makeBar } from "./${AV}/staged/bar"; export { makeStage } from "./${AV}/staged/state"; export { pane } from "./${AV}/tools/pane-outfits"; export { screen as looks } from "./${AV}/editor/page/tools/looks";`, stub: {
  "ui": `${EL} const button = (o) => { ui.press[o.label] = o.onPress; return { el: el(), set() {} }; }, iconButton = button, mask = (x) => x, icon = el;`,
  "ui/forms.shared": `${EL} const textField = (o) => { const input = { value: "Red" }; ui.enter[o.label] = () => o.onSubmit(input.value); return { el: el(), input, set() {} }; }, searchField = () => ({ el: el() });`,
  "ui/float.shared": `export const openMenu = () => {}, openPopover = () => ({ close() {} });`, "ui/flow.shared": `${EL} const disclosure = el, emptyState = el, noMatch = el, skeleton = el;`, "ui/list.shared": `${EL} const list = () => ({ el: el(), items() {}, refresh() {} });`,
  "ui/window.shared": `export const confirm = async () => { ui.asked++; await ui.wait; return true; }, openDialog = () => {};`,
  [`${AV}/api/avatar.shared`]: `export const viewer = () => 5, checkOutfitName = () => null, MAX_OUTFIT_NAME = 25, createOutfitStep = (_, out) => { ui.outfit = out; }, preview = async (_, edit) => ({ out: edit(ui.worn) }), describeDiff = 0, diffLooks = 0, send = async (_, me, build) => { ui.sent++; await ui.wait; await build(); return { state: "done" }; };`,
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
test("staged editor: Save as outfit saves once, and what was on at the press", async () => { // breaks if the draft is read when Roblox has answered: the outfit gets an item tried on after the press
  const hat = (id) => ({ id, name: `n${id}`, assetType: { id: 8, name: "Hat" } }), worn = (...assets) => ({ type: "R15", assets, colors: null, scales: null });
  const s = makeStage(worn(hat(1)), { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 3 }], accessoryRefinementTypes: [] }, { say() {} });
  makeBar(ctx, s, {}, () => {}); ui.press["More ways to save"](); s.toggle(hat(2)); ui.worn = worn(hat(1), hat(7)); // 7: put on somewhere else
  let first = true; assert.deepEqual(await twice(() => { ui.enter["Name of the new outfit"](); if (first) s.toggle(hat(3)); first = false; }), [0, 1]);
  assert.deepEqual(ui.outfit.assets.map((a) => a.id).sort(), [1, 2, 7]);
});
test("avatar tools: save what you wear", async () => {
  pane(ctx, { outfits: { rows: [{ id: 1, name: "A" }], next: null, load: async () => {} }, keep: (_, make) => make(), look, say() {}, watch() {} }); assert.deepEqual(await twice(ui.enter["Save what you wear as"]), [1, 1]);
});
test("full editor: publish a look, take one down", async () => {
  looks({ me: 5, loaded: () => true, issues: () => [], store: { ready: true, doc: { look } }, say() {} }, ctx); await later(5);
  assert.deepEqual(await twice(ui.press["Publish this avatar"]), [1, 1]); await later(5); const down = ui.menu().find((x) => x.label === "Take down"); assert.deepEqual(await twice(down.onPress), [1, 1]);
});
