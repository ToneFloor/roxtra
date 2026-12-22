// The looks (look.*). Breaks if: a colour can't be read on one of the five looks, a colour is drawn over a worn pack or the user's own highlight, or
// switching the look off leaves a sheet, a mark or the wrong light or dark behind.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, load } from "../kit.mjs";

const { ACCENTS, LOOKS, lookColours, lookPage, lookShape } = await load("features/look/looks/looks.ts"), { hex, ratio } = await load("features/look/color.ts");
const on = (a, b) => ratio(hex(a), hex(b));

test("text, accents and marks read on every surface of every look", () => {
  assert.deepEqual([Object.keys(LOOKS).length, Object.keys(ACCENTS).length], [5, 5]);
  for (const [style, l] of Object.entries(LOOKS)) for (const back of [...l.surface, l.bar ?? l.surface[0]]) {
    for (const [name, c] of [["text", l.text], ["small text", l.muted], ...Object.entries(ACCENTS).map(([k, a]) => [k, a[l.light ? "light" : "dark"]])]) assert.ok(on(c, back) >= 4.5, `${name} on ${style} ${back}: ${on(c, back).toFixed(2)}`);
  }
  for (const [name, a] of Object.entries(ACCENTS)) assert.ok(on(a.on, a.fill) >= 4.5, `words on a ${name} button`);
});

test("a look nobody knows draws nothing; without an accent it names none", () => {
  assert.equal(lookColours("x", "red"), ""); assert.equal(lookColours("off", "red"), "");
  assert.doesNotMatch(lookColours("stage", ""), /--rx-accent|btn-primary/); assert.match(lookColours("stage", "gold"), /--rx-accent:#eab830/);
  assert.match(lookShape("stage", false), /icon-filled-verified\]\.content-system-emphasis\{color:#335fff/, "the verified badge stays blue");
  assert.doesNotMatch(lookShape("stage", false), /left-nav-reserved-width/); assert.match(lookShape("stage", true), /left-nav-reserved-width/);
  for (const p of ["game", "trades", "profile", "friends", "inventory"]) assert.doesNotMatch(lookPage(p, false), /undefined/);
});

test("chosen, changed, under a pack, and off: nothing stays behind", async () => {
  const page = fakePage("https://www.roblox.com/home"), KEY = "roxtra.settings", chrome = fakeChrome({ local: { [KEY]: { "look.style": "daylight" } } });
  document.getElementById = (id) => document.querySelector("#" + id); document.hidden = false; globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
  let words = "rbx-body dark-theme"; // Roblox's own mode
  document.body.classList = { get value() { return words; }, contains: (c) => words.split(" ").includes(c), replace(a, b) { if (!this.contains(a)) return false; words = words.replace(a, b); return true; }, toggle() {}, add() {}, remove() {} };
  const El = globalThis.HTMLElement.prototype; globalThis.HTMLStyleElement = globalThis.HTMLElement;
  for (const [k, where] of [["before", "beforebegin"], ["after", "afterend"]]) El[k] ??= function (el) { this.insertAdjacentElement(where, el); };
  Object.defineProperty(El, "id", { configurable: true, get() { return this.getAttribute("id") ?? ""; }, set(v) { this.setAttribute("id", v); } });
  const m = await load(null, { code: `export * as page from "./features/look/page.feature"; export * as look from "./features/look/looks/look.feature"; export { createRuntime } from "./core/runtime"; export { settingsReady } from "./core/settings/store"; export { readPage } from "./core/pages";` });
  const rt = m.createRuntime({ rowsFor: async () => [], page: () => m.readPage(location), load: async (f) => m[f] });
  await m.settingsReady(); rt.start(["page", "look"].map((n) => [n, m[n].feature.on, "*", "now", []])); await page.calm(60);
  const css = () => document.querySelector("#roxtra-look")?.textContent ?? "", save = async (o) => { await chrome.storage.local.set(o); await page.calm(60); };
  assert.match(css(), /--color-surface-0:#ffffff/); assert.equal(words, "rbx-body light-theme");
  await save({ [KEY]: { "look.style": "ember", "theme.accentOn": true } });
  assert.match(css(), /#1d0c0d/); assert.doesNotMatch(css(), /--rx-accent:/, "the user's own highlight wins"); assert.equal(words, "rbx-body dark-theme");
  await save({ "roxtra.themeCss": { css: "body{--x:1}", mode: "light", name: "Paper" } });
  assert.doesNotMatch(css(), /--color-surface-0:#/, "the pack's colours"); assert.match(css(), /--rx-radius:20px/, "the look's shape"); assert.equal(words, "rbx-body light-theme", "the pack's mode");
  await chrome.storage.local.remove("roxtra.themeCss"); await page.calm(60);
  assert.match(css(), /#1d0c0d/); assert.equal(words, "rbx-body dark-theme");
  await save({ [KEY]: { "look.style": "block" } }); assert.equal(words, "rbx-body light-theme");
  await save({ [KEY]: { "look.style": "off" } });
  assert.equal(document.querySelector("#roxtra-look"), null); assert.equal(words, "rbx-body dark-theme", "Roblox's own mode again");
});
