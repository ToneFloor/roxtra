// Theme packs (src/shared/themePack.ts): format checks, the CSS / URL / colour sanitizers (injection cases), the compiler,
// the built-in packs, and that docs/THEMING.md + docs/theme-pack.schema.json name every token and slot.
// SVG icon sanitizing needs a real DOMParser: test/unit/themepack-svg.test.mjs runs it in headless Chromium.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";

const load = async (entry) => {
  const out = await esbuild.build({ entryPoints: [entry], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
};
const T = await load("src/shared/themePack.ts");
const { BUILTIN_PACKS } = await load("src/shared/themePacks.ts");
const SVG_STUB = { svg: (s) => (s.includes("<svg") ? "data:image/svg+xml;base64,PHN2Zy8+" : null) }; // node has no DOMParser
const base = (extra = {}) => ({ roxtraTheme: 1, name: "Test", author: "me", version: "1.0", mode: "dark", colors: { background: "#101010", textStrong: "#f0f0f0" }, ...extra });
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test("colours: only plain colour syntax passes", () => {
  for (const ok of ["#fff", "#ffff", "#a1b2c3", "#a1b2c3d4", "rgb(1,2,3)", "rgba(1, 2, 3, .5)", "rgb(1 2 3 / 50%)", "hsl(120, 50%, 40%)", "hsla(120deg 50% 40% / .4)", "transparent", " #ABCDEF "]) assert.ok(T.cleanColor(ok), ok);
  for (const bad of ["red", "#ggg", "#12345", "var(--x)", "rgb(1,2,3);background:url(https://e.com)", "url(x)", "expression(alert(1))", "#fff;}body{display:none", "rgb(1,2,3) !important", "calc(1px)", "", null, 5, {}, "currentColor", "rgb(1,2,3))"]) assert.equal(T.cleanColor(bad), null, String(bad));
  assert.ok(Math.abs(T.contrast("#000", "#fff") - 21) < 0.01);
  assert.ok(T.contrast("rgba(0,0,0,.5)", "#ffffff") < 4.5, "alpha is laid over the background");
});

test("image URLs: raster data: (capped) or https *.rbxcdn.com only", () => {
  assert.equal(T.cleanImageUrl(PNG), PNG);
  for (const ok of ["https://tr.rbxcdn.com/abc/420/420/Image/Png", "https://images.rbxcdn.com/5b162443d27ff099.gif", "data:image/jpeg;base64,/9j/4AAQ", "data:image/webp;base64,UklGR", "data:image/gif;base64,R0lGOD"]) assert.ok(T.cleanImageUrl(ok), ok);
  for (const bad of [
    "http://tr.rbxcdn.com/a.png", "https://rbxcdn.com.evil.com/a.png", "https://evilrbxcdn.com/a.png", "https://tr.rbxcdn.com@evil.com/a.png", "https://user:pw@tr.rbxcdn.com/a.png",
    "https://tr.rbxcdn.com:8443/a.png", "https://tr.rbxcdn.com/a.png\")", "https://tr.rbxcdn.com/a b.png", "https://tr.rbxcdn.com/a'.png", "https://tr.rbxcdn.com/a\\.png", "https://tr.rbxcdn.com/a(1).png",
    "https://www.roblox.com/a.png", "javascript:alert(1)", "data:image/svg+xml;base64,PHN2Zz4=", "data:text/html;base64,PGgxPg==", "data:image/png,rawbytes", "data:image/png;base64,AAAA\")}body{x:y",
    "//tr.rbxcdn.com/a.png", "/relative.png", "https://tr.rbxcdn.com", "data:image/png;base64," + "A".repeat(T.LIMITS.dataImage), "", null, 42,
  ]) assert.equal(T.cleanImageUrl(bad), null, String(bad).slice(0, 80));
});

test("pack css: rejects imports, foreign url(), script-ish features and escapes that hide them", () => {
  assert.deepEqual(T.checkCss("body.rbx-body h1{letter-spacing:.02em} .x{background:url(" + PNG + ")} .y{background:url('https://tr.rbxcdn.com/a/b/Png')}"), []);
  const bad = [
    "@import url(https://evil.com/x.css);", "@import 'x.css';", "@IMPORT 'x.css';", "@\\69mport 'x.css';", "@\\000069mport 'x.css';",
    "a{background:url(https://evil.com/p.png)}", "a{background:URL(https://evil.com/p.png)}", "a{background:u\\72l(https://evil.com/p.png)}", "a{background:\\75\\72\\6c(https://evil.com/p.png)}",
    "a{background:url( 'https://evil.com/p.png' )}", "a{background:url(\"//evil.com/p.png\")}", "a{background:url(data:image/svg+xml;base64,PHN2Zz4=)}", "a{background:url(data:text/css,x)}",
    "a{background:url(https://tr.rbxcdn.com.evil.com/p.png)}", "a{background:url(https://tr.rbxcdn.com@evil.com/p.png)}",
    "a{width:expression(alert(1))}", "a{width:EXPRESSION(alert(1))}", "a{-moz-binding:url(x.xml#xss)}", "a{behavior:url(x.htc)}", "a{behavior :url(x.htc)}",
    "a{background:image-set('https://evil.com/a.png' 1x)}", "a{background:-webkit-image-set(url(https://evil.com/a.png) 1x)}", "a{background:image('https://evil.com/a.png')}",
    "a{background:cross-fade(url(a),url(b))}", "a{background:element(#x)}", "a{background:src('https://evil.com/a.png')}",
    "a{background:url(javascript:alert(1))}", "a{content:'javascript:alert(1)'}",
    "a{content:'/*'} b{background:url(https://evil.com/leak)} c{content:'*/'}", // a "/*" in a string is not a comment
    "#rx-confirm{display:none}", ".rx-trade-ok{opacity:0}", "[id^=\"rx-\"]{display:none}", ".rxs-row{display:none}", "#roxtra-pack{}", "#\\72 x-confirm{display:none}",
    "x".repeat(T.LIMITS.css + 1),
  ];
  for (const css of bad) assert.ok(T.checkCss(css).length > 0, "must reject: " + css.slice(0, 80));
  assert.deepEqual(T.checkCss("body.rbx-body{--rxt-radius:4px;color:var(--rx-text)}"), [], "reading ROXTRA tokens is fine");
});

test("validatePack: structure, caps, unknown fields, bad values dropped with warnings", () => {
  assert.ok(T.validatePack("not json").errors.length);
  assert.ok(T.validatePack("[]").errors.length);
  assert.ok(T.validatePack({ ...base(), roxtraTheme: 2 }).errors.length);
  assert.ok(T.validatePack({ ...base(), mode: "sepia" }).errors.length);
  assert.ok(T.validatePack({ ...base(), name: "" }).errors.length);
  assert.ok(T.validatePack(JSON.stringify({ ...base(), description: "x".repeat(T.LIMITS.pack) })).errors[0].includes("larger"));
  const r = T.validatePack({ ...base(), evil: 1, colors: { background: "#000", textStrong: "red", nope: "#fff", text: "#eee;}*{display:none" },
    sizes: { radius: 999, pageWidth: 1200, foo: 1 }, fonts: { body: "Arial", heading: "x;}body{display:none" },
    images: { pageBackground: { url: "https://evil.com/a.png" }, homeBanner: { url: PNG, height: 9999, fit: "cover" }, nope: PNG },
    icons: { navHome: "<svg xmlns='http://www.w3.org/2000/svg'/>", robux: "https://evil.com/r.png", bogus: "<svg/>" },
    css: "@import 'x';", name: "<b>Hi</b>\u0000 there" }, SVG_STUB);
  assert.deepEqual(r.errors, []);
  const p = r.pack;
  assert.equal(p.name, "bHi/b there");
  assert.deepEqual(p.colors, { background: "#000" });
  assert.deepEqual(p.sizes, { pageWidth: 1200 });
  assert.deepEqual(p.fonts, { body: "Arial" });
  for (const bad of ["\"Arial", "Arial', serif", "url(x)", "a\\b", "a;b", "a{b}"]) assert.equal(T.validatePack(base({ fonts: { body: bad } })).pack.fonts.body, undefined, bad);
  assert.equal(T.validatePack(base({ fonts: { body: "\"Trebuchet MS\", 'Segoe UI', sans-serif" } })).pack.fonts.body, "\"Trebuchet MS\", 'Segoe UI', sans-serif");
  assert.deepEqual(Object.keys(p.images), ["homeBanner"]);
  assert.equal(p.images.homeBanner.height, undefined);
  assert.deepEqual(Object.keys(p.icons), ["navHome"]);
  assert.equal(p.css, undefined);
  for (const w of ["evil", "textStrong", "nope", "text", "radius", "foo", "heading", "pageBackground", "height", "robux", "bogus", "css was removed"]) assert.ok(r.warnings.some((x) => x.includes(w)), "warns about " + w);
});

test("compilePack: tokens reach Roblox variables, ROXTRA tokens and elements; nothing unsafe gets through", () => {
  const { pack } = T.validatePack(base({ colors: { background: "#101010", textStrong: "#f0f0f0", accent: "#c62f2f", topBar: "#000000", scrollbar: "#333333" },
    sizes: { radius: 4 }, fonts: { body: "Verdana, sans-serif" }, images: { pageBackground: { url: PNG, dim: 0.6 } }, icons: { navHome: "<svg fill='currentColor'/>", robux: PNG }, css: "h1{letter-spacing:1px}" }), SVG_STUB);
  const css = T.compilePack(pack);
  for (const s of ["--color-surface-0:#101010", "--rx-surface-0:#101010", "--color-content-emphasis:#f0f0f0", "--rx-accent:#c62f2f", "--color-action-emphasis-background:#c62f2f",
    "body.rbx-body{color-scheme:dark}", "body.rbx-body,body.rbx-body :is(.light-theme,.dark-theme){", "#header.rbx-header", "scrollbar-color:#333333 transparent", "--rx-radius:4px",
    "font-family:Verdana, sans-serif!important", "background-attachment:fixed", "60%", ".icon-nav-home", "mask:url(\"data:image/svg+xml", "background:var(--rxt-icon,currentColor)", ".icon-robux-16x16", "background:url(\"data:image/png"]) assert.ok(css.includes(s), "compiled css has " + s);
  assert.ok(!css.includes("letter-spacing:1px"), "the pack's own css needs the user's consent");
  assert.ok(T.compilePack(pack, true).includes("letter-spacing:1px"));
  // both modes: light palette under .light-theme, dark under .dark-theme
  const both = T.validatePack({ ...base(), mode: "both", colors: { background: "#fafafa" }, darkColors: { background: "#0a0a0a" } }).pack;
  const bc = T.compilePack(both);
  assert.match(bc, /body\.rbx-body\.light-theme,body\.rbx-body\.light-theme :is\(\.light-theme,\.dark-theme\)\{[^}]*--color-surface-0:#fafafa/);
  assert.match(bc, /body\.rbx-body\.dark-theme,body\.rbx-body\.dark-theme :is\(\.light-theme,\.dark-theme\)\{[^}]*--color-surface-0:#0a0a0a/);
  assert.equal(T.storedCss(both, false).mode, "");
  assert.equal(T.storedCss(pack, false).mode, "dark");
  // a hostile name cannot end the comment
  const evil = T.validatePack(base({ name: "x */ body{display:none} /*" })).pack;
  assert.ok(!T.compilePack(evil).split("\n")[0].includes("*/ body"), "name is cleaned inside the comment");
  // contrast warnings
  assert.ok(T.validatePack(base({ colors: { background: "#ffffff", textStrong: "#eeeeee" } })).warnings.some((w) => w.includes("below the 4.5:1")));
});

test("built-in packs: clean, readable, not blue or purple", () => {
  const hsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; const l = (mx + mn) / 2; return { h, s: d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), l }; };
  assert.ok(BUILTIN_PACKS.length >= 4);
  const ids = new Set();
  for (const b of BUILTIN_PACKS) {
    assert.ok(!ids.has(b.id)); ids.add(b.id);
    const r = T.validatePack(b.pack, SVG_STUB);
    assert.deepEqual(r.errors, [], b.id);
    assert.deepEqual(r.warnings, [], b.id + " has no warnings (incl. contrast)");
    for (const k of ["background", "surface", "topBar", "sidebar", "accent", "card", "modal"]) {
      const c = r.pack.colors[k]; if (!c) continue;
      const { h, s, l } = hsl(T.parseColor(c));
      assert.ok(!(h >= 190 && h <= 300 && s > 0.2 && l > 0.08 && l < 0.97), `${b.id}: ${k} ${c} is blue/purple`);
    }
    for (const fg of ["text", "textStrong", "textMuted"]) for (const bg of ["background", "surface", "card", "modal"]) {
      if (!r.pack.colors[bg]) continue;
      const c = T.contrast(r.pack.colors[fg], r.pack.colors[bg], r.pack.colors.background);
      assert.ok(c >= 4.5, `${b.id}: ${fg} on ${bg} = ${c.toFixed(2)}`);
    }
    assert.ok(T.compilePack(r.pack, true).length > 500);
  }
});

test("docs name every token and slot, and the JSON schema matches the code", () => {
  const doc = fs.readFileSync("docs/THEMING.md", "utf8");
  const schema = JSON.parse(fs.readFileSync("docs/theme-pack.schema.json", "utf8"));
  const names = [...Object.keys(T.COLOR_TOKENS), ...Object.keys(T.SIZE_TOKENS), ...Object.keys(T.FONT_TOKENS), ...Object.keys(T.IMAGE_SLOTS), ...Object.keys(T.ICON_SLOTS)];
  for (const n of names) assert.ok(doc.includes("`" + n + "`"), "THEMING.md documents " + n);
  const P = schema.properties;
  assert.deepEqual(Object.keys(P.colors.properties).sort(), Object.keys(T.COLOR_TOKENS).sort());
  assert.deepEqual(Object.keys(P.sizes.properties).sort(), Object.keys(T.SIZE_TOKENS).sort());
  assert.deepEqual(Object.keys(P.fonts.properties).sort(), Object.keys(T.FONT_TOKENS).sort());
  assert.deepEqual(Object.keys(P.images.properties).sort(), Object.keys(T.IMAGE_SLOTS).sort());
  assert.deepEqual(Object.keys(P.icons.properties).sort(), Object.keys(T.ICON_SLOTS).sort());
  // the worked example in the doc is a valid pack with no warnings
  const ex = doc.match(/<!-- example-start -->\s*```json\s*([\s\S]*?)```/);
  assert.ok(ex, "THEMING.md has the worked example");
  const r = T.validatePack(ex[1], SVG_STUB);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
});
