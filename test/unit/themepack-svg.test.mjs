// SVG icon sanitizer (src/shared/themePack.ts sanitizeSvg) against injection cases, with the browser's real DOMParser:
// headless Chromium on about:blank, no network. Every output is decoded and checked for anything executable or external.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
import { chromium } from "playwright";

const code = (await esbuild.build({ entryPoints: ["src/shared/themePack.ts"], bundle: true, format: "iife", globalName: "TP", write: false })).outputFiles[0].text;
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
