// New: every look setting as CSS. In 0.8.0 only a browser script looked at a few of these.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load("", { code: `export * from "./features/look/appearance"; export * from "./ui/color"; export { feature } from "./features/look/style.feature"; export { defaultOf } from "./core/settings/store"; export { isOn } from "./core/runtime";` });
const get = (patch = {}) => (id) => id in patch ? patch[id] : m.defaultOf(id), css = (patch) => m.lookCss(get(patch));

// Breaks if: a page with default settings gets rules nobody asked for.
assert.equal(css(), "");
assert.equal(m.isOn(m.feature.on, get()), false, "and the file is not even loaded");
// Breaks if: a switch does nothing, or is missing from the list that loads the file or the one that watches it.
const samples = { "theme.amoled": true, "theme.accentOn": true, "theme.roundness": "sharp", "theme.font": "mono", "layout.width": 120, "perf.reduceMotion": true, "ui.smoothMotion": true, "perf.lighter": true,
  "retro.header": true, "retro.flat": true, "retro.compact": true, "ui.hideUpsells": true, "ui.hideChat": true, "ui.hideSidebarPromo": true, "bar.hidePlus": true, "hide.playInBrowser": true, "hide.ignoreAll": true,
  "hide.friendCount": true, "hide.messageCount": true, "hide.appButton": true, "hide.addFriends": true,
  "hide.plusAds": true, "retro.page2016": true, "theme.scrollbar": "theme", "theme.logo": "https://tr.rbxcdn.com/a.png", "theme.background": "https://tr.rbxcdn.com/a.png" };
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
// a share of each page's own width; a page that fills the window is never made narrower by "wider"
assert.match(css({ "layout.width": 140 }), /#game-detail-page.*max-width:1616px/); assert.ok(!css({ "layout.width": 140 }).includes("#catalog-react-container")); assert.match(css({ "layout.width": 80 }), /#catalog-react-container[^}]*max-width:80%/);
// Reduce wins over smooth; the user's own CSS is a sheet of its own (sheet.test.mjs)
assert.ok(!css({ "perf.reduceMotion": true, "ui.smoothMotion": true }).includes("rx-m-fade"));
assert.equal(css({ "adv.customCss": "a{color:red}" }), "");
// "Square" also squares menus and inputs; the milder shapes leave them alone
assert.ok(css({ "theme.roundness": "square" }).includes(".dropdown-menu") && !css({ "theme.roundness": "round" }).includes(".dropdown-menu"));
// Breaks if: our own buttons and fields keep their corners next to Roblox's new ones, or a worn pack's radius no longer reaches them.
for (const shape of ["square", "sharp", "round"]) assert.match(css({ "theme.roundness": shape }), /--rx-r2:var\(--rx-radius\)/, shape);
// Smoother animations: opacity and transforms only, weakest selectors, off for people who asked their system for less motion
const smooth = css({ "ui.smoothMotion": true });
assert.match(smooth, /^@media \(prefers-reduced-motion:no-preference\)/);
assert.ok(!/:has\(|height|width:|margin|top:/.test(smooth.replace(/max-width/g, "")));
// Breaks if: a picture setting loads from another server, or its text gets out of url("...").
const PNG = "data:image/png;base64,iVBORw0KGgo=";
for (const id of ["theme.logo", "theme.background"]) {
  assert.ok(css({ [id]: PNG }).includes(`url("${PNG}")`)); assert.ok(css({ [id]: " https://images.rbxcdn.com/x/y.png " }).includes('url("https://images.rbxcdn.com/x/y.png")'));
  for (const bad of ["https://example.com/a.png", "http://tr.rbxcdn.com/a.png", "https://rbxcdn.com.evil.com/a.png", "https://u:p@tr.rbxcdn.com/a", "https://www.roblox.com/logout", 'https://tr.rbxcdn.com/a")}*{display:none}', "javascript:alert(1)", "data:text/html;base64,AAAA", 'data:image/png;base64,AA");x'])
    assert.equal(css({ [id]: bad }), "", `${id}: ${bad}`);
}
// Breaks if: text over a picture gets hard to read. Roblox's own text colours (its style sheet, 2026-12-21), on the worst picture there is: all white under
// light text, all black under dark text, at every dimming.
const text = { dark: ["#121215", [255, 255, 255, 1], "#f7f7f8", "#d5d7dd", "#528bff", "#70a0ff"], light: ["#ffffff", [0, 0, 0, 1], "#202227", "#494d5a", "#1446ff"] };
for (let dim = 0; dim <= 90; dim += 5) {
  const rule = css({ "theme.background": PNG, "theme.backgroundDim": dim }), veils = [...rule.matchAll(/#fff\) (\d+)%/g)].map((x) => Number(x[1]) / 100);
  assert.equal(veils.length, 3); assert.equal(veils[0], dim / 100); assert.match(rule, /--color-content-muted:var\(--color-content-default\)/);
  for (const [mode, [page, worst, ...inks]] of Object.entries(text)) {
    const under = veils.slice(0, 2).reduce((c, a) => m.over([...m.hex(page).slice(0, 3), a], c), worst);
    for (const ink of inks) assert.ok(m.ratio(m.hex(ink), under) >= 4.5, `${mode} ${ink} at ${dim}%: ${m.ratio(m.hex(ink), under).toFixed(2)}`);
  }
}
assert.ok(m.ratio(m.hex("#5d6275"), m.hex("#e3e3e3")) >= 4.5, "small text on the 2016 grey");
// Breaks if: hiding the adverts takes a price, a button or the sidebar link (its own switch) with it.
assert.ok(!css({ "hide.plusAds": true }).includes("left-navigation")); assert.match(css({ "hide.plusAds": true }), /:not\(:has\(button,\[class\*=robux\],\.private-server-price\)\)/); assert.equal(m.lookCss(get({ "hide.plusAds": true }), true), "", "the Plus page keeps its own links"); assert.match(css({ "hide.plusAds": true }), /:not\(\.text-link\)/, "a link in a player's own words hides nothing");
assert.ok(!css({ "theme.background": PNG, "theme.backgroundBlur": 9, "perf.lighter": true }).includes("blur(9px)"), "lighter visuals: no blur");
// Breaks if: a stored number or colour writes its own rules, or leaves its range.
const bar = (o) => css({ "theme.scrollbar": "custom", ...o });
assert.match(bar({ "theme.scrollbarWidth": 999, "theme.scrollbarRadius": -5 }), /width:32px;height:32px.*border-radius:0px/);
assert.equal(bar({ "theme.scrollbarThumb": "red;}" }), ""); assert.equal(css({ "theme.scrollbar": "x" }), "");
assert.match(css({ "theme.background": PNG, "theme.backgroundBlur": "9px)}" }), /inset:-0px/);
// Breaks if: a font name breaks out of the CSS or asks Google for something else.
for (const [from, to] of [["Inter", "Inter"], [" Open Sans ", "Open Sans"], ["https://fonts.google.com/specimen/Open+Sans?x=1", "Open Sans"], ["@import url('https://fonts.googleapis.com/css2?family=Roboto+Mono:wght@400&display=swap');", "Roboto Mono"],
  ['Inter";}body{', null], ["a)b", null], ["", null], ["https://fonts.google.com/noto/specimen/Noto+Sans+JP", "Noto Sans JP"], ["https://evil.com/specimen", null], ["https://fonts.google.com/specimen/%22%7D", null], ["Inter&text=x", null], ["Inter\n", "Inter"], ["In\nter", null], ["x".repeat(65), null]]) assert.equal(m.googleFamily(from), to, from);
const google = { "theme.font": "google", "theme.googleFont": "Open Sans" };
assert.equal(m.fontCss(get(google)), '@import url("https://fonts.googleapis.com/css?family=Open+Sans:400,600,700&display=swap");'); assert.match(css(google), /font-family:"Open Sans","Builder Sans",sans-serif!important/);
for (const o of [{}, { "theme.font": "mono", "theme.googleFont": "Inter" }, { "theme.font": "google", "theme.googleFont": "a}b" }]) assert.equal(m.fontCss(get(o)), "");
assert.equal(css({ "theme.font": "google" }), "", "no name yet: Roblox's own font");
console.log("appearance: ok");
