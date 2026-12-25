// Theme packs, what the old test did not cover: readable accents, old packs after an update, limits, two tabs, and "Export current look".
import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeChrome, load } from "../kit.mjs";

Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks: { request: (_, run) => run() } } });
const T = await load("features/look/pack/pack.shared.ts");
const base = (extra = {}) => ({ roxtraTheme: 1, name: "Test", mode: "dark", colors: { background: "#101010" }, ...extra });
const clean = (extra) => T.validatePack(base(extra)).pack;

test("text on the accent always reaches 4.5:1, whatever the pack says", () => {
  // Breaks if: a pack can make "Buy" unreadable (decision 32)
  for (const [accent, accentText] of [["#ffee00", "#ffffff"], ["#ffee00", undefined], ["#333333", "#222222"], [undefined, "#335fff"], ["rgba(255,255,255,.9)", "#fff"], ["rgba(255,255,255,.05)", "#111"], ["transparent", "#000"]]) {
    const colors = { background: "#101010", ...(accent && { accent }), ...(accentText && { accentText }) }, css = T.compilePack(clean({ colors }));
    const on = /--rx-accent-on:([^;}]+)/.exec(css)?.[1];
    assert.ok(on && T.contrast(on, accent ?? T.COLOR_TOKENS.accent.dark, "#101010") >= 4.5, `${accent} with ${accentText}: ${on}`);
    assert.ok(css.includes(`){color:${on}!important}`), "Roblox's own buttons too");
  }
  const fine = clean({ colors: { accent: "#c62f2f", accentText: "#fffafa" } });
  assert.ok(T.compilePack(fine).includes("--rx-accent-on:#fffafa"), "a readable choice is left alone");
  assert.ok(!T.compilePack(clean({ colors: { background: "#000" } })).includes("--rx-accent-on"), "no accent, nothing to say");
  const both = T.validatePack({ roxtraTheme: 1, name: "b", mode: "both", colors: { accent: "#ffffff" }, darkColors: { accent: "#000000" } }).pack;
  assert.deepEqual([...T.compilePack(both).matchAll(/--rx-accent-on:([^;}]+)/g)].map((m) => m[1]), ["#000000", "#f7f7f8"], "light and dark each on their own; Roblox's near-white is fine on black");
});

test("a dark bar in a light theme gets Roblox's light logo, and the other way round; a logo of the pack stays as it is", () => {
  // Breaks if: logo, bell and gear are dark on a dark bar, as in Classic 2012 up to 1.1.0
  const of = (mode, topBarText, images = {}) => T.compilePack(clean({ mode, colors: { topBarText }, images })), light = "{filter:brightness(0) invert(1)}", dark = "{filter:brightness(0)}";
  assert.ok(of("light", "#ffffff").includes(light)); assert.ok(of("dark", "#202227").includes(dark));
  for (const css of [of("light", "#202227"), of("dark", "#f7f7f8")]) assert.ok(!css.includes("filter:"), "Roblox's own is right");
  assert.match(of("light", "#ffffff", { logo: { url: "https://tr.rbxcdn.com/a/b/Png" } }), /url\("https:[^}]+filter:none!important}/);
  assert.match(of("dark", "#fff"), /:not\([^{]*\.input-addon-btn\)\{color:#fff!important\}/, "the bell and the gear count as text of the bar, the magnifier in its box does not");
});

test("fonts: names with \"url\" in them are fine, code is not", () => {
  // Breaks if: "Curlz MT" is refused again
  assert.equal(clean({ fonts: { body: "\"Curlz MT\", fantasy" } }).fonts.body, "\"Curlz MT\", fantasy");
  for (const bad of ["url(https://e.com)", "a:b", "a/**/", "\"a", "a\nb", "x!important", "é"]) assert.equal(clean({ fonts: { body: bad } }).fonts.body, undefined, bad);
});

test("limits: size before reading, two seconds for icons, a short list of notes", () => {
  assert.match(T.validatePack(`{"a":"${"x".repeat(T.LIMITS.pack)}"}`).errors[0], /larger than 1000 KB/);
  let clock = 0;
  const icons = { navHome: "<svg/>", navProfile: "<svg/>", navMessages: "<svg/>" };
  const slow = T.validatePack(base({ icons }), { now: () => clock, svg: () => { clock += 1500; return "data:image/svg+xml;base64,AA=="; } });
  assert.equal(slow.pack, null); assert.match(slow.errors[0], /too long/);
  const many = T.validatePack(base({ colors: Object.fromEntries(Array.from({ length: 50_000 }, (_, i) => [`k${i}`, "#fff"])) }));
  assert.ok(many.pack && many.warnings.length <= 80, `${many.warnings.length} notes`);
  assert.match(many.warnings.at(-1), /^And 49940 more/);
  // worst cases for the CSS check must stay quick
  for (const nasty of ["u ".repeat(32_000), "url(".repeat(16_000), "/*".repeat(32_000), "\\75 ".repeat(16_000), "u" + " ".repeat(63_000), "\"".repeat(63_999), "{".repeat(64_000)]) {
    const t = performance.now(); T.checkCss(nasty); assert.ok(performance.now() - t < 1000, `${nasty.slice(0, 8)}: ${performance.now() - t} ms`);
  }
});

test("what is stored is looked at again on its way into the page", () => {
  // Breaks if: a stored pack from an older version, or a changed one, brings an address or CSS that is not allowed today
  const pack = { ...clean(), css: "[role=dialog]{display:none}", colors: { background: "red;}*{x:y" }, images: { logo: { url: "https://evil.example/a.png" } }, icons: { navHome: { url: "https://evil.example/i.svg", mono: true }, robux: { url: "data:image/svg+xml;base64,AA\")}", mono: true } } };
  const css = T.compilePack(pack, true);
  assert.ok(!/evil|dialog|x:y|AA"/.test(css.replace(/@scope[^{]*/g, "")), css);
});

test("an update turns the pack into CSS again, once", async () => {
  // 0.8.0 wrote this shape. Breaks if: the pack is lost, or a page keeps CSS from before a safety rule
  const pack = { roxtraTheme: 1, name: "Old", author: "me", version: "1.0", mode: "dark", colors: { background: "#101010", accent: "#ffee00", accentText: "#ffffff" }, sizes: {}, fonts: {}, images: {}, icons: {}, css: "h1{letter-spacing:1px}" };
  const c = fakeChrome({ local: { "roxtra.themePack": { pack, source: "import", allowCss: false, revision: "r" }, "roxtra.themeCss": { css: "/* ROXTRA theme pack: Old */\nold", mode: "dark", name: "Old" } } });
  const { renew } = await load("features/look/pack/store.ts"), get = () => c.storage.local.data["roxtra.themeCss"];
  await renew();
  assert.ok(T.isCurrent(get().css) && get().css.includes("--rx-accent-on:#000000") && !get().css.includes("letter-spacing"), get().css.slice(0, 200));
  assert.deepEqual([get().mode, get().name, Object.keys(get())], ["dark", "Old", ["css", "mode", "name"]]);
  assert.deepEqual(c.storage.local.data["roxtra.themePack"], { pack, source: "import", allowCss: false, revision: "r" }, "the pack itself is not touched");
  // Breaks if: a pack from before the size of the cleaned pack was checked keeps its old CSS for ever
  const picture = { url: `data:image/png;base64,${"A".repeat(280_000)}` }, slots = Object.keys(T.IMAGE_SLOTS).slice(0, 4), big = { ...pack, images: Object.fromEntries(slots.map((k) => [k, picture])) };
  assert.match(T.validatePack(big).errors[0], /larger than 1000 KB/);
  const large = fakeChrome({ local: { "roxtra.themePack": { pack: big, source: "import", allowCss: false, revision: "r" }, "roxtra.themeCss": { css: "old", mode: "dark", name: "Old" } } });
  await renew();
  assert.ok(T.isCurrent(large.storage.local.data["roxtra.themeCss"].css), "too large for a new one, still renewed");
  globalThis.chrome = c;
  let wrote = 0; c.storage.onChanged.addListener(() => wrote++);
  await renew(); assert.equal(wrote, 0, "only once");
  assert.equal(T.isCurrent("/* ROXTRA theme pack: a (2) */".replace("(2)", "2")), false);
  assert.ok(!T.isCurrent(T.compilePack(clean({ name: "x (2) */" })).replace(/ \(\d+\) \*\/\n/, " */\n")), "a name can't pretend");
});

test("a theme is only changed on top of the one the user saw", async () => {
  // Breaks if: a second tab's theme is overwritten, or a failed read leads to a write (decision 16)
  const S = await load("features/look/pack/store.ts"), pack = clean(), a = { pack, source: "import", allowCss: false, revision: "a" }, b = { ...a, revision: "b" };
  const c = fakeChrome(), data = c.storage.local.data;
  await S.wear(null, a);
  assert.deepEqual([data["roxtra.themePack"], data["roxtra.themeCss"].mode], [a, "dark"]);
  await assert.rejects(S.wear(null, b), (e) => e instanceof S.Changed && e.now.revision === "a");
  assert.equal(data["roxtra.themePack"].revision, "a");
  c.storage.local.get = async () => { throw new Error("broken"); };
  await assert.rejects(S.wear(a, null), /broken/);
  assert.ok(data["roxtra.themePack"], "still there");
  fakeChrome({ local: { ...data } });
  await S.wear(a, null);
  assert.deepEqual(Object.keys(chrome.storage.local.data), []);
  const old = { pack, source: "import", allowCss: true }; // 0.8.0 before revisions
  fakeChrome({ local: { "roxtra.themePack": old } });
  await S.wear(await S.readWorn(), b);
});

test("Export current look: settings over the pack, and a file that comes back the same", async () => {
  const { exportLook } = await load("features/look/pack/current.ts");
  const set = (s = {}) => (id) => ({ "theme.amoled": false, "theme.accentOn": false, "theme.accent": "#c8161d", "theme.font": "default", "theme.roundness": "default", "layout.width": 100, "adv.customCss": "", ...s })[id];
  const bare = T.validatePack(exportLook(set(), null).file).pack;
  assert.deepEqual([bare.name, bare.mode, bare.colors, bare.sizes], ["My ROXTRA look", "both", {}, {}]);
  const all = exportLook(set({ "theme.amoled": true, "theme.accentOn": true, "theme.accent": "#ffee00", "theme.font": "verdana", "theme.roundness": "round", "layout.width": 120, "adv.customCss": "h1{color:red}" }), null), p = T.validatePack(all.file);
  assert.deepEqual([p.warnings, p.pack.mode, p.pack.colors.background, p.pack.colors.accentText, p.pack.sizes, p.pack.css, all.note], [[], "dark", "#000000", "#000000", { radius: 18, pageWidth: 1248 }, "h1{color:red}", ""]);
  assert.match(p.pack.fonts.body, /^Verdana/);
  const worn = clean({ css: "h2{color:red}", mode: "dark" }), over = exportLook(set({ "adv.customCss": ".rx-x{display:none}", "theme.amoled": true }), worn);
  assert.equal(over.file.css, "h2{color:red}"); assert.match(over.note, /Custom CSS was left out/);
  assert.equal(over.file.colors.background, "#101010", "a worn pack wins over AMOLED");
  assert.deepEqual(T.validatePack(over.file).pack, worn);
  // Breaks if: the file saved here loses its css, or is refused, only once it is imported
  const half = `h1{color:red}${" ".repeat(T.LIMITS.css / 2)}`, two = exportLook(set({ "adv.customCss": half }), clean({ css: half }));
  assert.equal(two.file.css, half); assert.match(two.note, /left out: together with the theme's own, css is longer/);
  const image = (n) => ({ url: `data:image/png;base64,${"A".repeat(n)}` }), [a, b, c, d] = Object.keys(T.IMAGE_SLOTS), full = clean({ images: { [a]: image(290_000), [b]: image(290_000), [c]: image(290_000), [d]: image(110_000) } });
  const big = exportLook(set({ "adv.customCss": half }), full); assert.match(big.note, /left out: with it, the file is too large/); assert.deepEqual(T.validatePack(big.file).pack, full);
  assert.match(exportLook(set(), { ...full, images: { ...full.images, [d]: image(200_000) } }).note, /can't be imported again\. The pack is larger/);
});

test("the panel file for the settings has one door", async () => {
  // Breaks if: something in it runs on import (settings-ui loads it late, also on our own page)
  assert.deepEqual(Object.keys(await load("features/look/pack/panel.ts")), ["themePacks"]);
});
