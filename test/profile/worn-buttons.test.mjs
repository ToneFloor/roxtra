// "Copy outfit" and "View outfits" stand in our Currently Wearing. Switching that off or on with the page open must move them, not lose them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, later, load } from "../kit.mjs";

const ui = `const el = () => document.createElement("div"); export const button = () => ({ el: el() }), mount = () => ({ box: el() }), enter = async () => {}, oops = () => {}, real = () => true;`;
const feature = (file) => load("", { code: `export { start } from "./${file}"; export { place, find } from "./core/dom";`, stub: { "ui": ui, "features/profile/page.shared": "export const enter = async () => {}, oops = () => {}, real = () => true;",
  "features/profile/copy/panel": "export const openCopy = 0;", "features/profile/public": "export const openCopy = 0;", "features/avatar/public": "export const outfitsPanel = 0;", "ui/window.shared": "export const openDialog = 0;" } });

test("the line in Roblox's \"...\" menu comes with a late menu too, and never into another one (break: a limit of 2 s, or no look at other presses)", async () => {
  const page = fakePage("https://www.roblox.com/users/42/profile"), { el } = page, life = new AbortController(), on = {}, m = await feature("features/profile/copyButton.feature.ts");
  const dots = el("button", { id: "user-profile-header-contextual-menu-button" }); page.body.append(dots);
  void m.start({ page: { id: 42 }, signal: life.signal, get: () => false, on: (at, type, run) => { on[type] = run; }, undo() {}, watch() {}, find: (sel, ms) => m.find(sel, ms / 10, life.signal) }); // ten times as fast
  const press = (target) => { on.pointerdown?.({ target }); on.click({ target }); };
  const lines = async () => { const menu = el("div", { role: "menu" }, el("div", {}, el("a", { role: "menuitem" }))); page.body.append(menu); await later(60); menu.remove(); return menu.querySelectorAll("[data-rx=co-item]").length; };
  press(dots); await later(500); assert.equal(await lines(), 1, "five seconds late");
  press(dots); press(page.body); assert.equal(await lines(), 0, "somebody pressed another button meanwhile");
  life.abort();
});

for (const [file, name] of [["features/profile/copyButton.feature.ts", "copy-outfit"], ["features/avatar/profile/viewOutfits.feature.ts", "view-outfits"]]) test(`${name} follows profile.wearing`, async () => {
  const page = fakePage("https://www.roblox.com/users/42/profile"), { el } = page, life = new AbortController(), seen = [];
  const roblox = el("div", { class: "profile-currently-wearing" }, el("h2")), acts = el("div", { class: "rx-wr-acts" }), ours = el("section", { id: "rx-wear" }, acts);
  roblox.append(ours); page.body.append(roblox);
  const m = await feature(file);
  let wearing = true;
  await m.start({ page: { id: 42 }, signal: life.signal, get: (id) => id === "profile.wearing" && wearing, on() {}, undo() {}, watch: (ids, run) => { if (ids.includes("profile.wearing")) seen.push(run); },
    find: (sel) => m.find(sel, 1000, life.signal), place: (b, at) => { const out = m.place(b, at); return async () => out(); } });
  const at = () => document.querySelectorAll(`[data-rx=${name}]`).map((b) => b.parentElement), turn = async (on) => { wearing = on; if (on) roblox.append(ours); else ours.remove(); for (const run of seen) run(); await later(30); };
  assert.deepEqual(at(), [acts]);
  await turn(false); assert.deepEqual(at(), [roblox], "by Roblox's heading");
  await turn(true); assert.deepEqual(at(), [acts], "and back, once");
  life.abort();
});

test("your own Currently Wearing is drawn again once a look was put on from this page (break: the old look and its price stay)", async () => {
  const page = fakePage("https://www.roblox.com/users/42/profile"), P = Object.getPrototypeOf(page.body), roblox = page.el("div", { class: "profile-currently-wearing" }), ends = [];
  P.replaceChildren = function (...list) { for (const k of this.children) k.remove(); this.kids = []; this.append(...list); }; P.scrollTo = () => {};
  page.body.append(roblox); globalThis.__worn = [1, "Old Hat"];
  const m = await load("", { code: `export { start } from "./features/profile/wearing.feature"; export { wornRuns } from "./features/profile/looks";`, stub: {
    "core/net": `export const viewer = () => 42, read = async (c, url, o) => o.parse(url.includes("avatar") ? { assets: [{ id: __worn[0], name: __worn[1], assetType: { id: 8, name: "Hat" } }] } : { data: o.body.items.map((i) => ({ id: i.id, price: i.id * 100 })) });`,
    "core/lookups": "export const thumb = async () => null;", "features/profile/page.shared": `export const WORN = ".profile-currently-wearing", HEADING = "", enter = async () => {}, pageCss = () => {};`,
    "features/profile/row.shared": `export const sideways = (el) => ({ el, look() {}, first() {} }), picture = () => document.createElement("img"), categories = 0, enterAll = 0;`,
  } });
  await m.start({ page: { id: 42 }, signal: new AbortController().signal, find: async (sel) => document.querySelector(sel), style() {}, place: (e) => roblox.append(e), get: () => true, watch() {}, again: (go) => go(), undo: (end) => ends.push(end) });
  const row = () => [".item-card-name", ".rx-wr-cost"].map((sel) => document.querySelectorAll(sel).map((e) => e.textContent).join());
  await later(10); assert.deepEqual(row(), ["Old Hat", "R$ 100"]);
  globalThis.__worn = [2, "New Hat"]; for (const run of m.wornRuns) run();
  await later(10); assert.deepEqual(row(), ["New Hat", "R$ 200"]);
  for (const end of ends) end(); assert.equal(m.wornRuns.size, 0);
});
