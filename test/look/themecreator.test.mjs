// The rules of the theme creator without its page: which fields a part has, light and dark apart, sizes, undo, what changed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "../kit.mjs";

const C = await load("features/look/pack/model.ts");
const T = await load("features/look/pack/pack.shared.ts");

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
  assert.deepEqual(h.past.map((x) => x.label), ["topBar", "text", "link"].map((k) => C.stepLabel(k, C.partOf(k))));
  const u = C.undo(h);
  assert.equal(u.label, C.stepLabel("link", C.partOf("link")));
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

test("a colour written in other words is no change", () => {
  // Breaks if: a drag there and back leaves an undo step and a warning about unsaved changes
  for (const [own, ours] of [["#123", "#112233"], ["rgb(17,34,51)", "#112233"], ["rgba(27,37,75,.12)", C.withOpacity("rgba(27,37,75,0.5)", 12)]]) {
    const start = C.setColor(C.blankPack(), "dark", "accent", own), to = (c) => C.changes(start, C.setColor(start, "dark", "accent", c));
    assert.deepEqual([to(ours), to("#112234"), to(C.withOpacity(own, 13)), to(null)], [[], ["darkColors.accent"], ["darkColors.accent"], ["darkColors.accent"]], own);
  }
});

test("Roblox's own color picked for a field without one is no change, taking it out again is", () => {
  // Breaks if: a retyped code or a drag there and back turns Roblox's default into the theme's own color, or Reset does nothing on such a color
  const none = C.blankPack();
  for (const shade of ["light", "dark"]) for (const key of ["accent", "background", "text", "button"]) {
    const own = C.defaultColor(key, shade), typed = C.setColor(none, shade, key, C.withAlphaOf(C.solid(own), own)), other = C.setColor(none, shade, key, "#ff0000");
    const same = (was, is) => C.unseen(was, is, shade, key);
    assert.deepEqual([same(none, typed), same(none, other), same(other, typed), same(typed, none)], [true, false, false, false], `${shade} ${key}`);
  }
  assert.equal(C.unseen(none, C.setColor(none, "light", "scrollbar", "#969696"), "light", "scrollbar"), false, "nobody knows the browser's color");
  assert.equal(C.unseen(none, { ...none, name: "Mine" }, "light", "name"), false);
});

test("a saved theme is measured as the file it came from, and keeps an icon that grew over the limit for new ones", (t) => {
  // Node has no page: a stand-in that hands every SVG back as it came. The real cleaning runs in svg.browser.mjs.
  const root = (src = "") => ({ src, namespaceURI: "http://www.w3.org/2000/svg", localName: "svg", attributes: [], childNodes: [], getElementsByTagName: () => [], getElementsByTagNameNS: () => [], getAttribute: () => null, hasAttribute: () => true });
  let last = "";
  const fake = {
    DOMParser: class { parseFromString(src) { last = src; return { documentElement: root(src), getElementsByTagName: () => [] }; } },
    XMLSerializer: class { serializeToString() { return last; } }, document: { implementation: { createDocument: () => ({ documentElement: root() }) } },
  };
  Object.assign(globalThis, fake);
  t.after(() => { for (const k in fake) delete globalThis[k]; });
  const url = (letters) => `data:image/svg+xml;base64,${btoa(`<svg>${" ".repeat(letters)}</svg>`)}`, picture = { url: `data:image/png;base64,${"A".repeat(280_000)}` };
  const slots = Object.keys(T.ICON_SLOTS).slice(0, 25), [one, two, three] = Object.keys(T.IMAGE_SLOTS);
  const worn = { ...C.blankPack(), images: { [one]: picture, [two]: picture }, icons: Object.fromEntries(slots.map((k, i) => [k, { url: url(i ? 14_000 : 17_000), mono: i % 2 === 0 }])) };
  assert.ok(JSON.stringify(worn).length > T.LIMITS.pack && JSON.stringify(T.packFile(worn)).length < T.LIMITS.pack, "only the saved form is over the limit");
  const { pack, errors, warnings } = T.validatePack(C.setColor(worn, "light", "accent", "#123456"));
  assert.deepEqual([errors, warnings], [[], []]);
  assert.deepEqual([pack.icons, pack.images, pack.colors], [worn.icons, worn.images, { accent: "#123456" }]);
  // Breaks if: a pack can be put on that renew() then refuses, so no new safety rule reaches it
  const room = T.LIMITS.pack - JSON.stringify(T.packFile(worn)).length, filled = (n) => ({ ...worn, fonts: { body: "A".repeat(100) }, images: { ...worn.images, [three]: { url: `data:image/png;base64,${"A".repeat(n)}` } } });
  let n = room - 400; while (JSON.stringify(T.packFile(filled(n + 1))).length <= T.LIMITS.pack) n++;
  const file = T.validatePack(JSON.stringify(T.packFile(filled(n))));
  assert.deepEqual([file.errors, file.pack.icons], [[], worn.icons], "no icon is lost on the way"); assert.deepEqual(T.validatePack(file.pack).pack, file.pack, "just under the limit, as a file and saved");
  // Breaks if: "Save as a file" writes a file that the import refuses, only for its line breaks
  const saved = JSON.stringify(T.packFile(file.pack), null, 2);
  assert.ok(saved.length > T.LIMITS.pack); assert.deepEqual(T.validatePack(saved).errors, []);
  // still a check: too big as a file is refused, also when only cleaning makes it so, and what is no icon goes with a note
  assert.equal(T.validatePack({ ...worn, icons: Object.fromEntries(slots.map((k) => [k, "<svg/>"])) }, { svg: () => url(30_000) }).pack, null);
  assert.equal(T.validatePack({ ...worn, css: " ".repeat(200_000) }).pack, null);
  const bad = T.validatePack({ ...C.blankPack(), icons: { [slots[0]]: { url: url(40_000), mono: false } } });
  assert.deepEqual([bad.pack.icons, bad.warnings.length], [{}, 1]);
});
