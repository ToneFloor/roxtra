// ROXTRA art guard: (1) the generated sprite and empty-state SVGs match src/shared/icons.ts, (2) the hand-written logo SVG,
// the LOGO data used in the pages and the copies inlined in the extension pages are the same mark, (3) the 16 px toolbar
// icon is pixel-exact (only the tile's anti-aliased corners may hold blended pixels), (4) icon data is in the line style.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";
import { assetFiles, parseRectSvg, renderLogo } from "../../scripts/icons.mjs";
const out = await esbuild.build({ entryPoints: ["src/shared/icons.ts"], bundle: true, format: "esm", write: false });
const I = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// (1) generated assets are current
for (const [name, text] of Object.entries(await assetFiles())) assert.equal(fs.readFileSync(`src/assets/${name}`, "utf8"), text, `src/assets/${name} is stale: run node scripts/icons.mjs`);

// (2) one mark everywhere
const logo = parseRectSvg(fs.readFileSync("src/assets/logo.svg", "utf8"));
const key = (rs) => rs.map((q) => [q.x, q.y, q.w, q.h, q.r, q.rot ? Math.round((q.rot.a * 180) / Math.PI) : 0].join(",")).join("|");
const fromData = [{ x: I.LOGO.tile.x, y: I.LOGO.tile.y, w: I.LOGO.tile.w, h: I.LOGO.tile.h, r: I.LOGO.tile.r, rot: { a: (I.LOGO.tile.rotate * Math.PI) / 180 } },
  ...I.LOGO.bricks.map(([x, y]) => ({ x, y, w: I.LOGO.brick, h: I.LOGO.brick, r: 0 }))];
assert.equal(key(fromData), key(logo.rects), "icons.ts LOGO must equal src/assets/logo.svg");
assert.notEqual(key(fromData.slice(1)), key(logo.rects), "the comparison must be able to fail");
for (const page of ["options", "accounts", "activity", "playtime"]) {
  const html = fs.readFileSync(`src/options/${page}.html`, "utf8");
  const m = /<svg class="logo"[\s\S]*?<\/svg>/.exec(html);
  assert.ok(m, `${page}.html has the inline mark`);
  const withFill = m[0].replace(/<rect /g, '<rect fill="#000000" ').replace('class="logo"', 'viewBox="0 0 64 64"');
  assert.equal(key(parseRectSvg(withFill.replace(/viewBox="0 0 64 64"[^>]*viewBox="0 0 64 64"/, 'viewBox="0 0 64 64"')).rects), key(logo.rects), `${page}.html mark matches logo.svg`);
  assert.ok(!/>R<\/div>/.test(html), `${page}.html: the old letter logo is gone`);
}
const word = parseRectSvg(fs.readFileSync("src/assets/logo-wordmark.svg", "utf8"));
assert.equal(key(word.rects), key(logo.rects), "wordmark uses the same mark");

// (3) pixel-exact 16 px icon: every pixel is fully transparent, brand red or white, except the 4 corner regions of the tile
const RED = [200, 22, 29];
const crisp = (px, size, corner) => {
  const bad = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, rgba = [...px.subarray(i, i + 4)];
    const inCorner = (x < corner || x >= size - corner) && (y < corner || y >= size - corner);
    if (inCorner) continue;
    const ok = rgba[3] === 255 && (rgba.slice(0, 3).join() === RED.join() || rgba.slice(0, 3).join() === "255,255,255");
    if (!ok) bad.push(`${x},${y}:${rgba}`);
  }
  return bad;
};
assert.deepEqual(crisp(renderLogo(16), 16, 4), [], "16 px icon must be pixel-exact");
assert.deepEqual(crisp(renderLogo(32), 32, 8), [], "32 px icon must be pixel-exact");
assert.ok(crisp(renderLogo(48), 48, 12).length > 0, "the tilted 48 px mark is anti-aliased, so the crispness check can fail");
const p16 = renderLogo(16); const whites = [...Array(256).keys()].filter((k) => p16[k * 4] === 255 && p16[k * 4 + 1] === 255).length;
assert.equal(whites, 6 * 9, "six 3x3 px bricks at 16 px");

// (4) line style: every icon is path data on the 24 grid; group icons cover every settings group
for (const [name, ds] of Object.entries(I.ICONS)) {
  assert.ok(ds.length > 0, name);
  for (const d of ds) { assert.match(d, /^M[\d.\s-]/, `${name}: path data`); for (const v of d.match(/-?\d*\.?\d+/g)) assert.ok(Math.abs(Number(v)) <= 24, `${name}: coordinate ${v} off the 24 grid`); }
}
const { GROUPS } = await import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: ["src/shared/settings.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
for (const g of [...GROUPS, "About"]) assert.ok(I.GROUP_ICON[g] in I.ICONS, `settings group ${g} has an icon`);
for (const [name, art] of Object.entries(I.EMPTY)) assert.ok(art.base.length && art.accent.length, `${name}: monochrome base + one accent`);
console.log("icons: ok");
