// Dependency-free PNG generator for the toolbar/extension icons, rendered from the hand-written ROXTRA mark in
// src/assets: a brand-red rounded tile, tilted 10 degrees, carrying six white bricks stacked as a pyramid (building
// blocks). The SVGs are only <rect>s (optionally transform="rotate(a cx cy)"), so the rasteriser reads x/y/width/height/
// rx/fill and paints them in order with 4x4 supersampling. 16 and 32 px use logo-16.svg: the same bricks on an upright
// tile with every edge on a 4-unit grid of the 64 viewBox, so the toolbar icon is pixel-exact (1 px gaps at 16 px).
// `node scripts/icons.mjs` also (re)writes src/assets/icons.svg and src/assets/empty-*.svg from src/shared/icons.ts.
import zlib from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};

/** The rects of an SVG made only of <rect> (viewBox size + paint order). */
export function parseRectSvg(svg) {
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!vb) throw new Error("logo.svg: no viewBox");
  const num = (a, k, d = 0) => { const m = new RegExp(`\\b${k}="([\\d.]+)"`).exec(a); return m ? Number(m[1]) : d; };
  const hex = (s) => { const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s ?? ""); if (!m) throw new Error("logo.svg: fill must be #hex, got " + s); let x = m[1]; if (x.length === 3) x = [...x].map((c) => c + c).join(""); return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)); };
  const rot = (a) => { const m = /\btransform="rotate\(([-\d.]+) ([\d.]+) ([\d.]+)\)"/.exec(a); return m ? { a: (Number(m[1]) * Math.PI) / 180, cx: Number(m[2]), cy: Number(m[3]) } : null; };
  const rects = [...svg.matchAll(/<rect\b([^>]*)\/?>/g)].map(([, a]) => ({ x: num(a, "x"), y: num(a, "y"), w: num(a, "width"), h: num(a, "height"), r: num(a, "rx"), rot: rot(a), fill: hex(/\bfill="([^"]+)"/.exec(a)?.[1]) }));
  if (!rects.length) throw new Error("logo.svg: no rects");
  return { w: Number(vb[1]), h: Number(vb[2]), rects };
}

const insideRect = (q, X, Y) => {
  if (q.rot) { // sample point into the rect's own frame (inverse rotation about cx, cy)
    const dx = X - q.rot.cx, dy = Y - q.rot.cy, c = Math.cos(-q.rot.a), s = Math.sin(-q.rot.a);
    X = q.rot.cx + dx * c - dy * s; Y = q.rot.cy + dx * s + dy * c;
  }
  if (X < q.x || X > q.x + q.w || Y < q.y || Y > q.y + q.h) return false;
  if (!q.r) return true;
  const dx = Math.max(q.x + q.r - X, 0, X - (q.x + q.w - q.r)), dy = Math.max(q.y + q.r - Y, 0, Y - (q.y + q.h - q.r));
  return dx * dx + dy * dy <= q.r * q.r;
};

/** RGBA pixels of the mark at `size` px. */
export function renderLogo(size, svg = fs.readFileSync(path.join(ROOT, "src/assets", size <= 32 ? "logo-16.svg" : "logo.svg"), "utf8")) {
  const { w, rects } = parseRectSvg(svg);
  const SS = 4, k = w / size;
  const px = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let a = 0, r = 0, g = 0, b = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const X = (x + (sx + 0.5) / SS) * k, Y = (y + (sy + 0.5) / SS) * k;
      let col = null;
      for (const q of rects) if (insideRect(q, X, Y)) col = q.fill; // painter's order: last rect wins
      if (!col) continue;
      a++; r += col[0]; g += col[1]; b += col[2];
    }
    const i = (y * size + x) * 4;
    if (a) { px[i] = Math.round(r / a); px[i + 1] = Math.round(g / a); px[i + 2] = Math.round(b / a); px[i + 3] = Math.round((a / (SS * SS)) * 255); }
  }
  return px;
}

export function encodePng(px, size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

export function makeIcon(size) { return encodePng(renderLogo(size), size); }

/** SVG text of the sprite and the empty-state pictures, from the icon module (bundled with esbuild). */
export async function assetFiles() {
  const esbuild = await import("esbuild");
  const out = await esbuild.build({ entryPoints: [path.join(ROOT, "src/shared/icons.ts")], bundle: true, format: "esm", write: false });
  const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
  const files = {};
  const sym = Object.entries(m.ICONS).map(([name, ds]) => `  <symbol id="${name}" viewBox="0 0 24 24"${name.endsWith("-filled") ? ' fill="currentColor"' : ""}>${ds.map((d) => `<path d="${d}"/>`).join("")}</symbol>`);
  files["icons.svg"] = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">\n  <!-- ROXTRA icon sprite, written by scripts/icons.mjs from src/shared/icons.ts (do not edit by hand). 24 px grid, 2 px stroke. -->\n${sym.join("\n")}\n</svg>\n`;
  for (const [name, art] of Object.entries(m.EMPTY)) {
    files[`empty-${name}.svg`] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" width="96" height="64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">\n  <!-- written by scripts/icons.mjs from src/shared/icons.ts -->\n  <g opacity=".55">${art.base.map((d) => `<path d="${d}"/>`).join("")}</g>\n  <g stroke="#c8161d">${art.accent.map((d) => `<path d="${d}"/>`).join("")}</g>\n</svg>\n`;
  }
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [name, text] of Object.entries(await assetFiles())) fs.writeFileSync(path.join(ROOT, "src/assets", name), text);
  console.log("wrote src/assets/icons.svg + empty-*.svg");
}
