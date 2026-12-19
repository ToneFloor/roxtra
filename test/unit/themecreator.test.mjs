// Theme creator model (src/shared/themeCreator.ts): preview parts -> pack fields, colour/size edits per light/dark palette,
// mode switches, undo history, change list, and that every edit still passes validatePack().
import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const load = async (entry) => {
  const out = await esbuild.build({ entryPoints: [entry], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
};
const C = await load("src/shared/themeCreator.ts");
const T = await load("src/shared/themePack.ts");

test("every preview part maps only to real pack fields, and every colour token is reachable", () => {
  const seen = new Set();
  for (const [id, p] of Object.entries(C.PARTS)) {
    assert.ok(p.label && p.colors.length, id);
    for (const k of p.colors) { assert.ok(T.COLOR_TOKENS[k], `${id}: ${k}`); seen.add(k); }
    for (const k of p.sizes ?? []) assert.ok(T.SIZE_TOKENS[k], `${id}: size ${k}`);
  }
  for (const k of Object.keys(T.COLOR_TOKENS)) assert.ok(seen.has(k), `colour ${k} has no part`);
  for (const [fg, bg] of Object.entries(C.TEXT_ON)) assert.ok(T.COLOR_TOKENS[fg] && T.COLOR_TOKENS[bg], fg);
  assert.equal(C.partOf("topBarText"), "topBar");
  assert.equal(C.partOf("nope"), null);
});

test("setColor writes the light palette, or darkColors for a both-mode pack in dark", () => {
  const p = C.blankPack();
  const a = C.setColor(p, "light", "topBar", "#112233");
  assert.equal(a.colors.topBar, "#112233");
  assert.equal(p.colors.topBar, undefined, "original untouched");
  const b = C.setColor(a, "dark", "topBar", "#000");
  assert.equal(b.darkColors.topBar, "#000");
  assert.equal(b.colors.topBar, "#112233");
  assert.equal(C.colorOf(b, "dark", "topBar"), "#000");
  assert.equal(C.colorOf(b, "dark", "text"), T.COLOR_TOKENS.text.dark, "unset = Roblox default");
  assert.equal(C.isSet(b, "light", "text"), false);
  // a dark-only pack always edits colors
  const d = C.setColor({ ...C.blankPack(), mode: "dark", darkColors: undefined }, "light", "accent", "#c8161d");
  assert.equal(d.colors.accent, "#c8161d");
  // clearing and rejecting
  assert.equal(C.setColor(b, "light", "topBar", "").colors.topBar, undefined);
  assert.equal(C.setColor(b, "light", "topBar", "red;}*{x"), null);
  assert.equal(C.setColor(b, "light", "notAToken", "#fff"), null);
  assert.equal(C.defaultColor("scrollbar", "light"), "", "browser-decided tokens have no default");
});

test("sizes clamp to the token range; mode switches keep the right palette", () => {
  const p = C.blankPack();
  assert.equal(C.setSize(p, "radius", 99).sizes.radius, 32);
  assert.equal(C.setSize(p, "radius", -3).sizes.radius, 0);
  assert.equal(C.setSize(C.setSize(p, "radius", 5), "radius", null).sizes.radius, undefined);
  assert.equal(C.setSize(p, "nope", 1), null);
  const both = C.setColor(C.setColor(p, "light", "background", "#fff"), "dark", "background", "#111");
  const dark = C.setMode(both, "dark");
  assert.deepEqual([dark.mode, dark.colors.background, dark.darkColors], ["dark", "#111", undefined]);
  const light = C.setMode(both, "light");
  assert.deepEqual([light.mode, light.colors.background, light.darkColors], ["light", "#fff", undefined]);
  const back = C.setMode(dark, "both");
  assert.equal(back.darkColors.background, "#111");
  assert.equal(C.previewModeFor(dark, "light"), "dark");
});

test("colour input helpers keep alpha", () => {
  assert.equal(C.toHex("#abc"), "#aabbcc");
  assert.equal(C.toHex("rgba(27,37,75,.12)"), "#1b254b");
  assert.equal(C.toHex("transparent"), "");
  assert.equal(C.withAlphaOf("#ff0000", "rgba(27,37,75,.12)"), "rgba(255,0,0,0.12)");
  assert.equal(C.withAlphaOf("#ff0000", "#000000"), "#ff0000");
});

test("history merges repeated steps, caps, and undoes in order", () => {
  let h = C.newHistory(3);
  let p = C.blankPack();
  const steps = ["background", "background", "topBar", "text", "link"];
  for (const k of steps) { h = C.record(h, p, C.stepLabel(k, C.partOf(k))); p = C.setColor(p, "light", k, "#123456"); }
  assert.equal(h.past.length, 3, "capped");
  assert.deepEqual(h.past.map((x) => x.label), ["Changed Top bar: topBar", "Changed Body text: text", "Changed Link: link"]);
  const u = C.undo(h);
  assert.equal(u.label, "Changed Link: link");
  assert.equal(u.pack.colors.link, undefined);
  assert.equal(u.pack.colors.text, "#123456");
  assert.equal(C.undo(C.newHistory()), null);
  // the same field in light then dark is two steps (undoing the dark edit keeps the light one)
  let h2 = C.newHistory(), q = C.blankPack();
  h2 = C.record(h2, q, C.stepLabel("topBar", "topBar", "light")); q = C.setColor(q, "light", "topBar", "#2a6b3c");
  h2 = C.record(h2, q, C.stepLabel("topBar", "topBar", "dark")); q = C.setColor(q, "dark", "topBar", "#101010");
  const back = C.undo(h2).pack;
  assert.deepEqual([back.colors.topBar, back.darkColors.topBar], ["#2a6b3c", undefined]);
});

test("changes() lists what differs; an edited pack still validates and compiles", () => {
  const a = C.blankPack();
  let b = C.setColor(a, "light", "accent", "#c8161d");
  b = C.setColor(b, "dark", "accent", "#ff6b63");
  b = C.setSize(b, "radius", 4);
  b.name = "Mine";
  assert.deepEqual(C.changes(a, b).sort(), ["colors.accent", "darkColors.accent", "name", "sizes.radius"]);
  assert.deepEqual(C.changes(a, C.clonePack(a)), []);
  const r = T.validatePack(b);
  assert.ok(r.pack, r.errors.join());
  const css = T.compilePack(r.pack);
  assert.ok(css.includes("#c8161d") && css.includes("#ff6b63") && css.includes("--rxt-radius:4px"));
});
