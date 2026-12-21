// The old test/unit/themepack-svg.test.mjs, its checks unchanged, on the new code: SVG cleaning and @scope in real Chromium on an empty page,
// no network. Then the new ones: an icon survives saving, exporting and importing. Run: node --test next/test/look/svg.browser.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import { chromium } from "playwright";
import { SRC } from "../../build/plugins.mjs";

const code = (await esbuild.build({ entryPoints: [`${SRC}/features/look/pack/pack.shared.ts`], bundle: true, format: "iife", globalName: "TP", write: false })).outputFiles[0].text;
const browser = await chromium.launch({ channel: "chromium", headless: true });
const page = await browser.newPage();
await page.route("**/*", (r) => r.abort()); // nothing may leave the machine
await page.setContent("<!doctype html><title>t</title>");
await page.addScriptTag({ content: code });
const run = (svg) => page.evaluate((s) => { const u = TP.sanitizeSvg(s); return u ? new TextDecoder().decode(Uint8Array.from(atob(u.split(",")[1]), (c) => c.charCodeAt(0))) : null; }, svg);
const NS = "xmlns=\"http://www.w3.org/2000/svg\"";

test.after(() => browser.close());

test("clean icons survive", async () => {
  const out = await run(`<svg ${NS} viewBox="0 0 24 24"><title>Home</title><path d="M3 11 12 4l9 7" fill="none" stroke="currentColor" stroke-width="2"/></svg>`);
  assert.match(out, /<path d="M3 11 12 4l9 7" fill="none" stroke="currentColor" stroke-width="2"\/>/);
  assert.match(out, /viewBox="0 0 24 24"/);
  const grad = await run(`<svg ${NS} viewBox="0 0 2 2"><defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/></linearGradient></defs><rect width="2" height="2" fill="url(#g)"/><use href="#g"/></svg>`);
  assert.match(grad, /fill="url\(#g\)"/);
  assert.match(grad, /<use href="#g"\/>/);
  const noBox = await run(`<svg ${NS} width="16" height="16"><circle cx="8" cy="8" r="4"/></svg>`);
  assert.match(noBox, /viewBox="0 0 16 16"/, "a missing viewBox is added so the icon scales");
});

test("hostile SVG: scripts, handlers, foreign content and external references are removed", async () => {
  const cases = {
    script: `<svg ${NS}><script>alert(1)</script><path d="M0 0"/></svg>`,
    scriptHref: `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink"><script xlink:href="https://evil.example/x.js"/><path d="M0 0"/></svg>`,
    onload: `<svg ${NS} onload="alert(1)"><path d="M0 0" onclick="alert(2)" ONMOUSEOVER="alert(3)"/></svg>`,
    foreign: `<svg ${NS}><foreignObject><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://evil.example"/></foreignObject><path d="M0 0"/></svg>`,
    html: `<svg ${NS}><div xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/></div><path d="M0 0"/></svg>`,
    image: `<svg ${NS}><image href="https://evil.example/track.png"/><path d="M0 0"/></svg>`,
    useExternal: `<svg ${NS}><use href="https://evil.example/sprite.svg#a"/><path d="M0 0"/></svg>`,
    useXlink: `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="data:image/svg+xml,%3Csvg%3E"/><path d="M0 0"/></svg>`,
    anchor: `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink"><a xlink:href="javascript:alert(1)"><path d="M1 1"/></a><path d="M0 0"/></svg>`,
    entityJs: `<svg ${NS}><use href="javascript&#58;alert(1)"/><path d="M0 0"/></svg>`,
    styleEl: `<svg ${NS}><style>@import url(https://evil.example/x.css); path{fill:url(https://evil.example/p)}</style><path d="M0 0"/></svg>`,
    styleAttr: `<svg ${NS}><path d="M0 0" style="fill:url(https://evil.example/p)"/></svg>`,
    fillUrl: `<svg ${NS}><path d="M0 0" fill="url(https://evil.example/p#g)" mask="url( 'https://evil.example/m' )"/></svg>`,
    filterUrl: `<svg ${NS}><path d="M0 0" filter="url(https://evil.example/f)"/></svg>`,
    animate: `<svg ${NS}><a href="#x"><animate attributeName="href" to="javascript:alert(1)"/></a><set attributeName="onmouseover" to="alert(1)"/><path d="M0 0"/></svg>`,
    cdata: `<svg ${NS}><![CDATA[<script>alert(1)</script>]]><path d="M0 0"/></svg>`,
    pi: `<?xml-stylesheet href="https://evil.example/x.css"?><svg ${NS}><path d="M0 0"/></svg>`,
    escapedJs: `<svg ${NS}><path d="M0 0" fill="url(&#x6A;avascript:alert(1))"/></svg>`,
  };
  for (const [name, svg] of Object.entries(cases)) {
    const out = await run(svg);
    if (name === "pi") { assert.equal(out, null, "stylesheet processing instructions are refused"); continue; }
    assert.ok(out, name + ": the safe part (the path) is kept, so the sanitizer did not just refuse everything");
    assert.match(out, /<path d="M0 0"/, name);
    const low = out.toLowerCase();
    for (const bad of ["<script", "onload", "onclick", "onmouseover", "onerror", "foreignobject", "<iframe", "<div", "<img", "<image", "evil.example", "javascript", "<style", "@import", "<animate", "<set", "<a ", "data:", "cdata"]) {
      assert.ok(!low.includes(bad), `${name}: output still has ${bad}: ${out}`);
    }
    assert.match(out, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, name);
  }
});

test("refused outright: DTDs and entities, non-SVG roots, broken XML, oversized input", async () => {
  for (const svg of [
    `<!DOCTYPE svg [<!ENTITY x "${"a".repeat(50)}">]><svg ${NS}><text>&x;</text></svg>`,
    `<html xmlns="http://www.w3.org/1999/xhtml"><body/></html>`,
    `<svg><path d="M0 0"/></svg>`, // no SVG namespace: not an SVG document
    `<svg ${NS}><path d="M0 0"></svg>`,
    `<svg ${NS}>${"<g/>".repeat(5000)}</svg>`,
    "", "   ", "not markup",
  ]) assert.equal(await run(svg), null, svg.slice(0, 60));
});

test("a whole pack with hostile icons compiles to CSS with nothing executable or external", async () => {
  const css = await page.evaluate((ns) => {
    const r = TP.validatePack({ roxtraTheme: 1, name: "x", mode: "dark", colors: { background: "#000" }, icons: {
      navHome: `<svg ${ns} onload="alert(1)"><script>alert(1)</script><path d="M0 0" fill="currentColor"/></svg>`,
      robux: `<svg ${ns}><image href="https://evil.example/a.png"/></svg>`,
      like: "javascript:alert(1)",
    } });
    return { css: TP.compilePack(r.pack, true), warnings: r.warnings, icons: Object.keys(r.pack.icons) };
  }, NS);
  assert.deepEqual(css.icons.sort(), ["navHome", "robux"]);
  assert.ok(css.warnings.some((w) => w.includes("icons.like")));
  for (const m of css.css.matchAll(/url\("([^"]+)"\)/g)) {
    assert.match(m[1], /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/);
    const svg = Buffer.from(m[1].split(",")[1], "base64").toString("utf8").toLowerCase();
    assert.ok(!/script|onload|evil|<image/.test(svg), svg);
  }
  assert.match(css.css, /\.icon-nav-home/);
  assert.match(css.css, /-webkit-mask:url\("data:image\/svg\+xml/, "currentColor icons are tinted masks");
});

// ── security report 2026-12-19: <use> expansion, node/depth caps, and the @scope wrapper around pack css ──
test("<use> cannot expand: uses whose target holds a use are dropped, uses are capped, deep or huge trees are refused", async () => {
  const fan = (id, ref) => `<g id="${id}">${`<use href="#${ref}"/>`.repeat(10)}</g>`;
  const bomb = `<svg ${NS}><defs><g id="a"><path d="M0 0"/></g>${fan("b", "a")}${fan("c", "b")}${fan("d", "c")}${fan("e", "d")}</defs><use href="#e"/><path d="M1 1"/></svg>`;
  const out = await run(bomb);
  assert.ok(out, "the icon is kept, only the expanding uses go");
  assert.equal((out.match(/<use href="#a"\/>/g) ?? []).length, 10, "a use of a plain shape stays");
  assert.ok(!/<use href="#[b-e]"\/>/.test(out), "uses of something that itself holds a use are dropped: " + out);
  // a use inside the thing it references (self / ancestor reference)
  const self = await run(`<svg ${NS}><g id="s"><path d="M0 0"/><use href="#s"/></g><symbol id="y"><use href="#y"/></symbol></svg>`);
  assert.ok(self && !/<use/.test(self), self);
  // a use pointing at another use, and at nothing
  const chain = await run(`<svg ${NS}><path id="p" d="M0 0"/><use id="u1" href="#p"/><use href="#u1"/><use href="#missing"/></svg>`);
  assert.equal((chain.match(/<use /g) ?? []).length, 1, chain);
  // cap on the number of uses
  const many = await run(`<svg ${NS}><path id="p" d="M0 0"/>${"<use href=\"#p\"/>".repeat(100)}</svg>`);
  assert.ok((many.match(/<use /g) ?? []).length <= 32, "at most 32 uses");
  // deep nesting and very many elements are refused outright
  assert.equal(await run(`<svg ${NS}>${"<g>".repeat(60)}<path d="M0 0"/>${"</g>".repeat(60)}</svg>`), null, "too deep");
  assert.equal(await run(`<svg ${NS}>${"<g/>".repeat(1500)}</svg>`), null, "too many elements");
  assert.ok(await run(`<svg ${NS}>${"<g>".repeat(10)}<path d="M0 0"/>${"</g>".repeat(10)}</svg>`), "normal nesting is fine");
});

test("pack css is scoped: it styles the page but not dialogs, modals or ROXTRA panels (real browser @scope)", async () => {
  const res = await page.evaluate(() => {
    const r = TP.validatePack({ roxtraTheme: 1, name: "x", mode: "dark", colors: { background: "#000" }, css: "body.rbx-body button{display:none} body.rbx-body span{color:rgb(1, 2, 3)}" });
    const css = TP.compilePack(r.pack, true);
    document.body.className = "rbx-body";
    document.body.innerHTML = `<button id="page">p</button><span id="ps">s</span>
      <div role="dialog"><button id="dlg">d</button></div><div role="alertdialog"><button id="adlg">a</button></div><dialog open><button id="nd">n</button></dialog>
      <div class="modal"><div class="modal-footer"><button id="modal">m</button></div></div><div id="rx-confirm"><button id="rxc">r</button></div>
      <div class="rx-co-box"><button id="rxbox">b</button><span id="rxspan">s</span></div><div aria-modal="true"><button id="am">am</button></div>`;
    const st = document.createElement("style"); st.textContent = css; document.head.append(st);
    const d = (id) => getComputedStyle(document.getElementById(id)).display;
    return { css, page: d("page"), span: getComputedStyle(document.getElementById("ps")).color, rxspan: getComputedStyle(document.getElementById("rxspan")).color,
      inside: ["dlg", "adlg", "nd", "modal", "rxc", "rxbox", "am"].map((id) => [id, d(id)]) };
  });
  assert.equal(res.page, "none", "the pack's css applies to the page");
  assert.equal(res.span, "rgb(1, 2, 3)");
  for (const [id, disp] of res.inside) assert.notEqual(disp, "none", `${id}: inside a dialog/modal/ROXTRA panel the pack's css does not apply`);
  assert.notEqual(res.rxspan, "rgb(1, 2, 3)");
});

// ── new ──
// Breaks if: an icon is lost or changed on the way through storage, a pack file, or 0.8.0's own export ({ url: "data:image/svg+xml..." }).
test("icons survive edit, export and import, and are cleaned every time", async () => {
  const r = await page.evaluate((ns) => {
    const first = TP.validatePack({ roxtraTheme: 1, name: "x", mode: "dark", icons: { navHome: `<svg ${ns} viewBox="0 0 24 24"><title>Häuschen</title><path d="M3 11 12 4l9 7" stroke="currentColor"/></svg>`, robux: { svg: `<svg ${ns} viewBox="0 0 2 2"><path d="M0 0" fill="#0f0"/></svg>`, mono: true } } }).pack;
    const file = TP.packFile(first), again = TP.validatePack(JSON.stringify(file)), stored = TP.validatePack(first);
    const evil = "data:image/svg+xml;base64," + btoa(`<svg ${ns} onload="alert(1)"><script>alert(1)</script><path d="M0 0"/></svg>`);
    const bad = TP.validatePack({ roxtraTheme: 1, name: "x", mode: "dark", icons: { navHome: evil }, images: { logo: evil } });
    return { first, file, again, stored, evil: atob(bad.pack.icons.navHome.url.split(",")[1]), pictures: Object.keys(bad.pack.images) };
  }, NS);
  assert.deepEqual(r.again.pack.icons, r.first.icons, "through a file");
  assert.deepEqual(r.stored.pack.icons, r.first.icons, "through storage");
  assert.deepEqual([r.again.warnings, r.stored.warnings], [[], []]);
  assert.match(r.file.icons.navHome.svg, /^<svg/, "0.8.0 can read the file too");
  assert.deepEqual([r.first.icons.navHome.mono, r.first.icons.robux.mono], [true, true]);
  assert.ok(!/script|onload/.test(r.evil), r.evil);
  assert.deepEqual(r.pictures, [], "an SVG is an icon, never a picture");
});
