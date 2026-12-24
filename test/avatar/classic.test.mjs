// The tools beside Roblox's own editor. Breaks if: Undo puts an item back on that was taken off elsewhere, an order is sent that the user never saw,
// a reset leaves unsent sliders, or the R6 / R15 mark asks at page load, misses Roblox's own switch, or lets a late answer win.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, later, load } from "../kit.mjs";

const AV = "features/avatar", EL = `const el = () => Object.assign(document.createElement("div"), { focus() {} }); export `, page = fakePage("https://www.roblox.com/my/avatar");
page.body.constructor.prototype.replaceChildren = function (...k) { for (const x of [...this.kids]) x.remove?.(); this.kids = []; this.append(...k); };
const item = (id, type = 8, meta) => ({ id, name: `n${id}`, assetType: { id: type, name: type === 8 ? "Hat" : "Shirt" }, ...(meta ? { meta: { version: 1, ...meta } } : {}) }), ids = (l) => l.assets.map((a) => a.id).sort((a, b) => a - b);
const outer = (l) => l.assets.filter((a) => a.assetType.id !== 8).sort((a, b) => b.meta.order - a.meta.order).map((a) => a.id);

async function panel() {
  const t = globalThis.t = { now: { type: "R15", assets: [item(1), item(2), item(3, 65, { order: 10 }), item(4, 65, { order: 11 }), item(5, 65, { order: 12 })], colors: null, scales: null }, press: {}, sliders: [], sent: 0, said: [], redraws: 0 };
  const { advanced } = await load(`${AV}/classic/advancedPanel.shared.ts`, { stub: {
    [`${AV}/api/avatar.shared`]: `export * from "./${AV}/look/plan"; export * from "./${AV}/look/diff"; export const onWorn = () => {}, wornNow = async () => t.now, getRules = async () => ({ accessoryRefinementTypes: [8] });`,
    [`${AV}/api/items.shared`]: "export const findPasted = 0;", [`${AV}/classic/page.shared`]: "export const onTouched = () => {}, redraw = () => { t.redraws++; };", [`${AV}/view.shared`]: "export const failed = 0;",
    [`${AV}/ask.shared`]: `export const askAndWear = 0, toneOf = () => "bad", wearNow = async (_, edit) => { await null; const look = edit(t.now); if (look.error) return { state: "refused", text: look.error, look: null }; t.sent++; t.now = look; return { state: "done", text: "", look }; };`,
    "ui": `${EL} const button = (o) => { t.press[o.label] = o.onPress; return { el: el(), set() {} }; }, iconButton = button;`, "ui/toast.shared": "export const toast = 0;", "ui/list.shared": "export const sortable = (_, o) => { t.move = o.onMove; };",
    "ui/flow.shared": `${EL} const collapse = async () => {}, emptyState = el, segments = () => ({ el: el() }), skeleton = el, swap = async (box, next) => { box.replaceChildren(next); };`,
    "ui/forms.shared": `${EL} const slider = (o) => { const s = { o, value: o.value }; t.sliders.push(s); return { el: el(), set(p) { Object.assign(s, p); } }; }, textField = () => ({ el: el() });` } });
  advanced({ signal: new AbortController().signal }, (text, tone, undo) => { t.said.push(text); if (text) { t.tone = tone; t.undo = undo; } }); await later(5);
  return t;
}
const drop = (t, id) => { t.now = { ...t.now, assets: t.now.assets.filter((a) => a.id !== id) }; };

test("Undo of an adjustment and of an order never puts an item back on; Undo of \"take off\" does, and keeps the rest", async () => {
  const t = await panel();
  t.press["Adjust n1"](); t.sliders[1].o.onInput(0.1); t.press["Apply"](); await later(5); assert.equal(t.now.assets.find((a) => a.id === 1).meta.position.Y, 0.1); assert.equal(t.tone, "good");
  drop(t, 1); t.undo(); await later(5); assert.deepEqual(ids(t.now), [2, 3, 4, 5]); assert.equal(t.tone, "bad");
  t.move(0, 2); await later(5); assert.deepEqual(outer(t.now), [4, 3, 5]);
  drop(t, 5); t.undo(); await later(5); assert.deepEqual(ids(t.now), [2, 3, 4]);
  t.press["Take off n4"](); await later(5); const { undo } = t; drop(t, 2); undo(); await later(5); assert.deepEqual(ids(t.now), [3, 4]); assert.deepEqual(outer(t.now), [4, 3]);
});
test("Undo of an order: back between its old neighbours", async () => {
  const t = await panel(); t.move(2, 0); await later(5); assert.deepEqual(outer(t.now), [3, 5, 4]); t.undo(); await later(5); assert.deepEqual(outer(t.now), [5, 4, 3]);
  t.move(0, 2); await later(5); assert.deepEqual(outer(t.now), [4, 3, 5]); t.undo(); await later(5); assert.deepEqual(outer(t.now), [5, 4, 3]);
});
test("the layers changed elsewhere: nothing is sent. One is only gone: the place is counted without it", async () => {
  const t = await panel();
  t.now = { ...t.now, assets: [...t.now.assets, item(6, 65, { order: 20 })] }; t.move(0, 2); await later(5); assert.equal(t.sent, 0); assert.equal(t.redraws, 0); assert.equal(t.tone, "bad");
  drop(t, 6); t.move(0, 1); await later(5); assert.equal(t.sent, 0, "the list showed four"); // shown was [6, 5, 4, 3]: 6 itself is gone
  drop(t, 4); t.move(0, 2); await later(5); assert.deepEqual(outer(t.now), [3, 5]);
});
test("Reset on an item that is at the default already: the unsent sliders go back", async () => {
  const t = await panel(); t.press["Adjust n1"](); const s = t.sliders[1]; s.value = 0.2; s.o.onInput(0.2); t.press["Reset"](); await later(5); assert.equal(s.value, 0);
});

test("R6 / R15: no read at load; Roblox's own switch is followed; an answer from before a press does not count", async () => {
  const s = globalThis.s = { type: "R15", reads: 0, sent: 0, marks: null }, on = {}, timers = [], attrs = {}, tick = async () => { for (const go of timers.splice(0)) go(); await later(5); };
  const { start } = await load(`${AV}/classic/side.feature.ts`, { stub: {
    [`${AV}/api/avatar.shared`]: `export class UnreadableError extends Error {} export const MAX_OUTFIT_NAME = 100, onWorn = () => {}, outfitPage = 0, viewer = () => 5, wornNow = async () => { s.reads++; const l = { type: s.type, assets: [] }; await s.hold; return l; }, setType = async (_, __, to) => { s.sent++; s.type = to; return { state: "done" }; };`,
    [`${AV}/api/outfits.shared`]: "export const checkOutfitName = 0, replaceOutfit = 0, saveOutfit = 0;", [`${AV}/view.shared`]: `export const VIEW_CSS = "";`, [`${AV}/look/text`]: "export const assetIdsText = 0;",
    [`${AV}/classic/advancedPanel.shared`]: `${EL} const advanced = 0, ADVANCED_CSS = "", reporter = () => ({ el: el(), say() {} });`, [`${AV}/classic/page.shared`]: "export const onTouched = (_, run) => { s.touched = run; }, redraw = () => {}, staged = {}, studio = {}, under = () => {};",
    "ui": `${EL} const focused = 0, button = () => ({ el: el(), set() {} }), mount = () => ({ box: el() });`, "ui/toast.shared": "export const copy = 0;", "ui/float.shared": "export const select = 0;", "ui/forms.shared": "export const textField = 0;",
    "ui/flow.shared": `${EL} const collapse = 0, swap = 0, disclosure = () => ({ el: el() }), segments = (o) => { s.marks = o.value; s.pick = (v) => { s.marks = v; o.onChange(v); }; const e = el(), r = document.createElement("button"); r.setAttribute("role", "radio"); e.append(r); return { el: e, set(p) { s.marks = p.value; } }; };` } });
  void start({ signal: new AbortController().signal, get: () => true, watch() {}, again: (go) => go(), back(_, run) { s.back = run; }, after: (_, run) => { timers.push(run); return () => { const i = timers.indexOf(run); if (i >= 0) timers.splice(i, 1); }; },
    each(sel, run, o) { if (o) attrs.run = run; }, on(_, type, run) { on[type] = run; } });
  const sw = page.el("button", { role: "switch", "aria-checked": "false" }); page.body.append(page.el("div", { class: "avatar-type-toggle-scale" }, sw));
  attrs.run(sw); sw.setAttribute("aria-checked", "true"); attrs.run(sw); s.touched(); s.back(); await tick(); assert.equal(s.reads, 0, "Roblox filling in its own page is no reason to ask");
  on.pointerover({ isTrusted: true }); await later(5); assert.deepEqual([s.reads, s.marks], [1, "R15"]);
  on.click({ isTrusted: true, target: sw }); await tick(); assert.equal(s.marks, "R15", "not changed yet: Roblox asks first"); s.type = "R6"; on.click({ isTrusted: true, target: sw }); await tick(); assert.equal(s.marks, "R6");
  let free; s.hold = new Promise((go) => { free = go; }); s.back(); await later(2); s.pick("R15"); await later(5); free(); await later(5); assert.deepEqual([s.sent, s.marks], [1, "R15"], "the old answer said R6");
});
