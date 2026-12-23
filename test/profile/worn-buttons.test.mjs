// "Copy outfit" and "View outfits" stand in our Currently Wearing. Switching that off or on with the page open must move them, not lose them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, later, load } from "../kit.mjs";

for (const [file, name] of [["features/profile/copyButton.feature.ts", "copy-outfit"], ["features/avatar/profile/viewOutfits.feature.ts", "view-outfits"]]) test(`${name} follows profile.wearing`, async () => {
  const page = fakePage("https://www.roblox.com/users/42/profile"), { el } = page, life = new AbortController(), seen = [];
  const roblox = el("div", { class: "profile-currently-wearing" }, el("h2")), acts = el("div", { class: "rx-wr-acts" }), ours = el("section", { id: "rx-wear" }, acts);
  roblox.append(ours); page.body.append(roblox);
  const ui = `const el = () => document.createElement("div"); export const button = () => ({ el: el() }), mount = () => ({ box: el() }), enter = async () => {}, oops = () => {}, real = () => true;`;
  const m = await load("", { code: `export { start } from "./${file}"; export { place, find } from "./core/dom";`, stub: { "ui": ui, "features/profile/page.shared": "export const enter = async () => {}, oops = () => {}, real = () => true;",
    "features/profile/copy/panel": "export const openCopy = 0;", "features/profile/public": "export const openCopy = 0;", "features/avatar/public": "export const outfitsPanel = 0;", "ui/window.shared": "export const openDialog = 0;" } });
  let wearing = true;
  await m.start({ page: { id: 42 }, signal: life.signal, get: (id) => id === "profile.wearing" && wearing, on() {}, undo() {}, watch: (ids, run) => { if (ids.includes("profile.wearing")) seen.push(run); },
    find: (sel) => m.find(sel, 1000, life.signal), place: (b, at) => { const out = m.place(b, at); return async () => out(); } });
  const at = () => document.querySelectorAll(`[data-rx=${name}]`).map((b) => b.parentElement), turn = async (on) => { wearing = on; if (on) roblox.append(ours); else ours.remove(); for (const run of seen) run(); await later(30); };
  assert.deepEqual(at(), [acts]);
  await turn(false); assert.deepEqual(at(), [roblox], "by Roblox's heading");
  await turn(true); assert.deepEqual(at(), [acts], "and back, once");
  life.abort();
});
