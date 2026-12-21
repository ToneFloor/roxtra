// New: every look setting as CSS. In 0.8.0 only a browser script looked at a few of these.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load("", { code: `export * from "./features/look/appearance"; export * from "./features/look/color"; export { feature } from "./features/look/style.feature"; export { defaultOf } from "./core/settings/store"; export { isOn } from "./core/runtime";` });
const get = (patch = {}) => (id) => id in patch ? patch[id] : m.defaultOf(id), css = (patch) => m.lookCss(get(patch));

// Breaks if: a page with default settings gets rules nobody asked for.
assert.equal(css(), "");
assert.equal(m.isOn(m.feature.on, get()), false, "and the file is not even loaded");
// Breaks if: a switch does nothing, or is missing from the list that loads the file or the one that watches it.
const samples = { "theme.amoled": true, "theme.accentOn": true, "theme.roundness": "sharp", "theme.font": "mono", "layout.width": 120, "perf.reduceMotion": true, "ui.smoothMotion": true, "perf.lighter": true,
  "retro.header": true, "retro.flat": true, "retro.compact": true, "ui.hideUpsells": true, "ui.hideChat": true, "ui.hideSidebarPromo": true, "bar.hidePlus": true, "hide.playInBrowser": true, "hide.ignoreAll": true,
  "hide.friendCount": true, "hide.messageCount": true, "hide.appButton": true, "hide.addFriends": true, "adv.customCss": "a{color:red}" };
const seen = new Set();
for (const [id, value] of Object.entries(samples)) {
  const text = css({ [id]: value });
  assert.ok(text.length > 5, `${id}: no CSS`);
  assert.ok(!seen.has(text), `${id}: same CSS as another switch`); seen.add(text);
  assert.equal(text.split("{").length, text.split("}").length, `${id}: braces`);
  assert.equal(m.isOn(m.feature.on, get({ [id]: value })), true, `${id}: the file is not loaded`);
  assert.ok(m.LOOK_IDS.includes(id), `${id}: not watched`);
}
// Breaks if: text on a light accent is white and nobody can read it (0.8.0: 1.20 to 1 on yellow).
for (const c of ["#ffee00", "#7c5cff", "#ffffff", "#000000", "#777777", "#767676", "#00ff00", "#c0392b"]) {
  const on = m.onColor(c), r = m.ratio(m.hex(c), m.hex(on));
  assert.ok(r >= 4.5, `${on} on ${c} is ${r.toFixed(2)}`);
  assert.ok(css({ "theme.accentOn": true, "theme.accent": c }).includes(`--rx-accent-on:${on}`));
}
for (let i = 0; i < 4096; i++) { const c = "#" + i.toString(16).padStart(3, "0"); assert.ok(m.ratio(m.hex(c), m.hex(m.onColor(c))) >= 4.5, c); }
// Breaks if: a stored value can write its own rules.
assert.equal(css({ "theme.accentOn": true, "theme.accent": "red}body{display:none" }), "");
assert.equal(css({ "theme.font": "x}*{display:none", "theme.roundness": "9px}*{}" }), "");
assert.equal(css({ "layout.width": 1e9 }), "");
// Reduce wins over smooth; the user's own CSS comes last
assert.ok(!css({ "perf.reduceMotion": true, "ui.smoothMotion": true }).includes("rx-m-fade"));
assert.ok(css({ ...samples }).endsWith("a{color:red}"));
// "Square" also squares menus and inputs; the milder shapes leave them alone
assert.ok(css({ "theme.roundness": "square" }).includes(".dropdown-menu") && !css({ "theme.roundness": "round" }).includes(".dropdown-menu"));
// Smoother animations: opacity and transforms only, weakest selectors, off for people who asked their system for less motion
const smooth = css({ "ui.smoothMotion": true });
assert.match(smooth, /^@media \(prefers-reduced-motion:no-preference\)/);
assert.ok(!/:has\(|height|width:|margin|top:/.test(smooth.replace(/max-width/g, "")));
console.log("appearance: ok");
