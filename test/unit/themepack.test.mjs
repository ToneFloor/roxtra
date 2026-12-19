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

// ── security report 2026-12-19 ──
test("H1: CSS newline preprocessing (\\r\\n, \\r, \\f) cannot hide url(), @import, image-set() or rx- from the checks", () => {
  assert.equal(T.decodeCss("\\75\r\nrl("), "url(", "\\r\\n after a hex escape is ONE newline, swallowed whole, like the browser does");
  assert.equal(T.decodeCss("\\75\rrl("), "url(");
  assert.equal(T.decodeCss("\\75\frl("), "url(");
  assert.equal(T.decodeCss("\\000075\r\nrl("), "url(");
  const E = "https://attacker.example/p.png";
  const bad = [
    `body{background:\\75\r\nrl(${E})}`, // the report's input
    `body{background:\\75\rrl(${E})}`, `body{background:\\75\frl(${E})}`, `body{background:\\000075\r\nrl(${E})}`, `body{background:\\000075 rl(${E})}`,
    `body{background:\\55\r\nRL(${E})}`, `body{background:u\\72\r\nl(${E})}`, `body{background:\\75\r\n\\72\r\n\\6c\r\n(${E})}`,
    `body{background:/*x*/\\75\r\nrl(${E})}`, `body{background:\\75\r\nrl(/*x*/${E})}`, `body{background:\\75\r\nrl( '${E}' )}`, `/* \\75 */body{background:\\75\r\nrl(${E})}`,
    "body{background:u r l(" + E + ")}", "body{background:U\tR\nL (" + E + ")}", // second guard: spaced-out url( with a bad argument
    "@\\69\r\nmport 'x.css';", "a{background:\\69\r\nmage-set('" + E + "' 1x)}", "a{background:\\73\r\nrc('" + E + "')}", "a{background:image-set\r\n('" + E + "' 1x)}",
    "#\\72\r\nx-confirm{display:none}", ".\\72\fxs-row{display:none}",
  ];
  for (const css of bad) assert.ok(T.checkCss(css).length > 0, "must reject: " + JSON.stringify(css));
  assert.deepEqual(T.checkCss("body.rbx-body{background:\\75\r\nrl(https://tr.rbxcdn.com/a/b/Png)}"), [], "an escaped url() to rbxcdn is still fine");
  assert.ok(T.validatePack(base({ css: `body{background:\\75\r\nrl(${E})}` })).warnings.some((w) => w.includes("css was removed")));
});

test("pack css cannot target dialogs or confirm buttons, nor escape the scope it is wrapped in", () => {
  const bad = [
    "[role=dialog] button{display:none}", "[role=\"alertdialog\"] .btn{opacity:0}", "dialog button{visibility:hidden}", "[aria-modal=true] *{display:none}",
    ".modal-footer .btn-primary-md{opacity:0}", ".modal-dialog{display:none}", "#simplemodal-container{display:none}", "#confirm-btn{opacity:0}", ".btn-confirm{opacity:0}",
    "[role$=log] button{display:none}", "[ROLE^=dia] button{display:none}", "[aria-label=x]{display:none}", "\\64ialog button{display:none}", "body:has(.modal) *{opacity:0}",
    ".purchase-popup{display:none}", ".x{color:red}} .y{display:none}", ".x{color:red", "}.y{color:red}{", "@scope (body) { a{color:red} }",
    "a{content:\"x\"}} b{color:red}", "a{color:red\\}", // an escaped brace is not a brace, so this block never closes
  ];
  for (const css of bad) assert.ok(T.checkCss(css).length > 0, "must reject: " + JSON.stringify(css));
  for (const ok of ["body.rbx-body .game-card-name { font-weight: 700 }", "a{content:\"}\"} b{color:red}", "a{content:'{'}", "@media (max-width:600px){body.rbx-body h1{font-size:20px}}", "a{color:red/* } */}"])
    assert.deepEqual(T.checkCss(ok), [], ok);
  const { pack } = T.validatePack(base({ css: "body.rbx-body h1{letter-spacing:1px}" }));
  const css = T.compilePack(pack, true);
  const at = css.indexOf("@scope");
  assert.ok(at > 0, "the pack's own css is wrapped in @scope");
  const tail = css.slice(at);
  assert.match(tail, /^@scope \(html\) to \([^)]*\[role=dialog\][^{]*\)\s*\{\nbody\.rbx-body h1\{letter-spacing:1px\}\n\}$/);
  for (const lim of ["[role=alertdialog]", "dialog", "[aria-modal=true]", ".modal", "#simplemodal-container", "[id^=rx-]", "[class*=rx-]", ".rxs"]) assert.ok(tail.includes(lim), "scope limit " + lim);
});

test("prototype names (constructor, __proto__, toString) are unknown tokens, not a crash", () => {
  const evil = { constructor: "#ffffff", toString: "#000000", hasOwnProperty: "#111111", valueOf: "#222222", __proto__: "#333333" };
  const json = JSON.stringify({ ...base(), colors: { background: "#000000", ...evil }, darkColors: evil, sizes: { constructor: 4, toString: 4 }, fonts: { constructor: "Arial", __proto__: "Arial" },
    images: { constructor: { url: PNG }, toString: PNG, __proto__: PNG }, icons: { constructor: PNG, valueOf: "<svg/>", __proto__: PNG } }).replace("\"background\":\"#000000\"", "\"background\":\"#000000\",\"__proto__\":\"#333333\"");
  const r = T.validatePack(json, SVG_STUB);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(Object.keys(r.pack.colors), ["background"]);
  for (const k of ["sizes", "fonts", "images", "icons"]) assert.deepEqual(Object.keys(r.pack[k]), [], k);
  for (const w of ["colors.constructor", "colors.toString", "sizes.constructor", "fonts.constructor", "images.constructor", "images.toString", "icons.constructor", "icons.valueOf"]) assert.ok(r.warnings.some((x) => x.includes(w)), "warns about " + w);
  assert.doesNotThrow(() => T.compilePack(r.pack, true));
  // a stored pack that skipped validation must not crash Apply either
  assert.doesNotThrow(() => T.compilePack({ ...r.pack, colors: { constructor: "#fff" }, images: { constructor: { url: PNG } }, icons: { toString: { url: PNG, mono: false } } }, true));
  assert.equal(T.COLOR_TOKENS.constructor, undefined);
  assert.equal(T.ICON_SLOTS.toString, undefined);
});
