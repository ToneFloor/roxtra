// Visual system guard: (1) the brand red and the semantic tones pass the WCAG AA thresholds documented in docs/port/DESIGN.md on every
// Roblox surface of their theme, (2) no purple/blue/indigo accent (hex, rgb, hsl, Roblox blue tokens) or gradient is left in the files that
// carry ROXTRA's look, (3) every transition/animation duration comes from the shared motion tokens.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/theme.ts"], bundle: true, format: "esm", write: false });
const T = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// ── contrast maths (WCAG 2.x) ─────────────────────────────────────────────────
const rgb = (h) => { if (Array.isArray(h)) return h; h = h.replace("#", ""); if (h.length === 3) h = [...h].map((c) => c + c).join(""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (c) => { const [r, g, b] = (typeof c === "string" ? rgb(c) : c).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const tint = (fg, bg, a) => rgb(fg).map((v, i) => v * a + rgb(bg)[i] * (1 - a)); // fg at alpha a over bg

// the checker itself must be able to fail
assert.ok(Math.abs(ratio("#000000", "#ffffff") - 21) < 0.01);
assert.ok(ratio("#ff6b63", "#ffffff") < 3, "light-theme text with the dark-theme red must fail, proving the check discriminates");

const AA_TEXT = 4.5, AA_UI = 3;
const themes = {
  light: { brand: T.BRAND.light, on: T.BRAND.onLight, sem: { pos: T.SEMANTIC.pos.light, neg: T.SEMANTIC.neg.light, warn: T.SEMANTIC.warn.light }, surfaces: T.SURFACES.light },
  dark: { brand: T.BRAND.dark, on: T.BRAND.onDark, sem: { pos: T.SEMANTIC.pos.dark, neg: T.SEMANTIC.neg.dark, warn: T.SEMANTIC.warn.dark }, surfaces: T.SURFACES.dark },
};
// --rx-surface-3 is derived in theme.ts (7% of the emphasis text colour over surface-100); check text tones on it too
themes.light.surfaces = [...themes.light.surfaces, tint("#202227", "#f7f7f8", 0.07)];
themes.dark.surfaces = [...themes.dark.surfaces, tint("#f7f7f8", "#191a1f", 0.07)];
const numbers = [];
for (const [name, th] of Object.entries(themes)) {
  for (const s of th.surfaces) {
    const r = ratio(th.brand, s);
    assert.ok(r >= AA_TEXT, `${name}: brand ${th.brand} on ${s} = ${r.toFixed(2)} (< ${AA_TEXT})`); // text and UI both clear the stricter bar
    assert.ok(r >= AA_UI);
    numbers.push(`${name} brand on ${s}: ${r.toFixed(2)}`);
    for (const [k, c] of Object.entries(th.sem)) {
      const rs = ratio(c, s); assert.ok(rs >= AA_TEXT, `${name}: ${k} ${c} on ${s} = ${rs.toFixed(2)}`);
      for (const a of Array.isArray(s) ? [] : [0.1, 0.12]) { const rt = ratio(c, tint(c, s, a)); assert.ok(rt >= AA_TEXT, `${name}: ${k} text on its ${a * 100}% soft chip over ${s} = ${rt.toFixed(2)}`); }
    }
  }
  const rb = ratio(th.on, th.brand); assert.ok(rb >= AA_TEXT, `${name}: ${th.on} on brand ${th.brand} = ${rb.toFixed(2)}`);
  // text on solid semantic fills uses --rx-on-*: white in light, near-black in dark (both set in THEME_CSS)
  for (const [k, c] of Object.entries(th.sem)) { const rr = ratio(name === "light" ? "#ffffff" : "#121215", c); assert.ok(rr >= AA_TEXT, `${name}: on-${k} text = ${rr.toFixed(2)}`); }
}
// the toolbar PNG icon is a fixed asset (white R on the light red): R needs 4.5:1, the tile 3:1 against light pages; the in-page logo on dark pages uses the dark tone (checked above)
assert.ok(ratio("#ffffff", T.BRAND.light) >= AA_TEXT);
for (const s of T.SURFACES.light) assert.ok(ratio(T.BRAND.light, s) >= AA_UI, `icon red against ${s}`);
// brand and loss tones are different colours in both themes
for (const k of ["light", "dark"]) assert.notEqual(themes[k].brand.toLowerCase(), themes[k].sem.neg.toLowerCase());
console.log("   " + numbers.slice(0, 6).join(" | "));

// ── motion spec ───────────────────────────────────────────────────────────────
assert.deepEqual([T.MOTION.fast, T.MOTION.base, T.MOTION.slow], [120, 180, 240]);
assert.equal(T.MOTION.ease, "cubic-bezier(.2,0,0,1)");
for (const t of ["--rx-dur-1:120ms", "--rx-dur-2:180ms", "--rx-dur-3:240ms", "--rx-ease:cubic-bezier(.2,0,0,1)", "--rx-ease-out:cubic-bezier("]) assert.ok(T.THEME_CSS.includes(t), t);
assert.match(T.THEME_CSS, /prefers-reduced-motion:reduce\)\{body\{--rx-dur-1:0ms;--rx-dur-2:0ms;--rx-dur-3:0ms\}\}/);

// ── colour literals in the files that carry the look ─────────────────────────
const root = process.cwd();
const list = (dir, re) => fs.readdirSync(path.join(root, dir)).filter((f) => re.test(f)).map((f) => path.join(dir, f).replace(/\\/g, "/"));
const FILES = [...list("src/content", /\.ts$/), ...list("src/shared", /(Ui|View)\.ts$/), "src/shared/theme.ts", "src/shared/settingsUi.ts", "src/shared/settingsUiCss.ts", "src/options/options.css", "src/options/options.html", "src/options/playtime.html", "src/options/activity.html", "scripts/icons.mjs"];
// Allow-list (file -> why). Everything else must be neutral, brand red or a semantic tone.
const ALLOW = {
  "src/shared/avatarView.ts": "BrickColor/skin-tone palette: data that must match Roblox's real colours, not UI accent",
  "src/content/layout.ts": "the opt-in 'retro' header setting reproduces the 2016 Roblox navbar blue on purpose",
  "src/content/aved.ts": "the avatar editor's 3D transform gizmo uses the standard axis colours X red, Y green, Z blue (owner request 2026-12-19), only on the gizmo and its X/Y/Z badges; every surface uses theme tokens",
};
const hsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; const l = (mx + mn) / 2; const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)); return { h, s, l }; };
/** purple, violet, indigo or blue: hue 190..300 with any real colour in it (low saturation greys and near-black/white are neutral). */
const coolAccent = (c) => { const { h, s, l } = hsl(c); return h >= 190 && h <= 300 && s > 0.2 && l > 0.08 && l < 0.97; };
export function findCool(text) {
  const bad = [];
  for (const m of text.matchAll(/#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b/gi)) { let h = m[1]; if (h.length === 8) h = h.slice(0, 6); if (coolAccent(rgb(h))) bad.push(m[0]); }
  for (const m of text.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) if (coolAccent([+m[1], +m[2], +m[3]])) bad.push(m[0]);
  for (const m of text.matchAll(/hsla?\(\s*([\d.]+)(?:deg)?\s*[, ]\s*([\d.]+)%/g)) if (+m[1] >= 190 && +m[1] <= 300 && +m[2] > 20) bad.push(m[0]);
  for (const m of text.matchAll(/var\(--color-(selection-(?:start|end)|system-emphasis|action-emphasis-[a-z]+|content-link|extended-(?:blue|purple|magenta|turquoise)-\d+)/g)) bad.push(m[0]);
  for (const m of text.matchAll(/\b(?:linear|radial|conic)-gradient\(/g)) bad.push(m[0]);
  return bad;
}
// the detector can fail: the old accents are caught, neutrals and the semantic tones are not
for (const x of ["#7c5cff", "#335fff", "#8b5cf6", "#4a58e8", "hsl(250,80%,60%)", "var(--color-selection-start,#335fff)", "rgba(51,95,255,.1)", "linear-gradient(135deg,#222,#333)", "#5b6cff", "#0074bd"]) assert.ok(findCool(x).length > 0, `detector must flag ${x}`);
for (const x of ["#202227", "#f7f7f8", "#c8161d", "#ff6b63", "#1b7a3a", "#8a5a00", "#6a6f81", "#494d5a", "rgba(0,0,0,.5)", "var(--rx-brand)", "#121215", "#59606b"]) assert.deepEqual(findCool(x), [], `detector must not flag ${x}`);

// Only the Rolimon's graph uses blue. Check each foreground before removing it from the accent scan.
function checkGraphColors(text) {
  const lines = text.split("\n");
  const link = ".user-profile-header a.rx-stat";
  for (const [selector, theme, expected] of [
    [link, "light", "#145bcd"],
    [`body.dark-theme ${link}`, "dark", "#78b5ff"],
    [`@media(prefers-color-scheme:dark){body:not(.light-theme) ${link}`, "dark", "#78b5ff"],
  ]) {
    const i = lines.findIndex(line => line.startsWith(selector + "{"));
    const rule = lines[i]?.slice(selector.length + 1).split("}")[0];
    const color = rule?.split(";").find(d => d.startsWith("color:"))?.slice(6);
    assert.equal(color, expected, `Rolimon's graph foreground: ${selector}`);
    for (const bg of themes[theme].surfaces) {
      const r = ratio(color, bg);
      assert.ok(r >= AA_TEXT, `${selector}: ${color} on ${bg} = ${r.toFixed(2)}`);
    }
    lines[i] = lines[i].replace(`color:${color}`, "color:inherit");
  }
  return lines.join("\n");
}

for (const f of FILES) {
  if (ALLOW[f]) continue;
  const text = fs.readFileSync(path.join(root, f), "utf8");
  const bad = findCool(f === "src/content/profileextras.ts" ? checkGraphColors(text) : text);
  assert.deepEqual(bad, [], `${f}: purple/blue accent or gradient left: ${bad.slice(0, 5).join(" ")}`);
}
// the allow-listed files still may not use Roblox's blue tokens or gradients
for (const f of Object.keys(ALLOW)) { const t = fs.readFileSync(path.join(root, f), "utf8"); assert.deepEqual(findCool(t).filter((x) => x.startsWith("var(") || /gradient/.test(x)), [], `${f}: blue token or gradient`); }

// ── motion tokens used everywhere ────────────────────────────────────────────
for (const f of FILES.filter((x) => /\.(ts|css)$/.test(x) && !/theme\.ts$/.test(x) && !/global\.ts$/.test(x))) {
  const t = fs.readFileSync(path.join(root, f), "utf8");
  for (const m of t.matchAll(/\b(?:transition|animation)(?:-duration)?:([^;}`]*)/g)) {
    if (/infinite/.test(m[1])) { assert.match(m[1], /(spin|pulse)/, `${f}: only loading spinners/pulses may loop forever: ${m[0]}`); continue; }
    const v = m[1].replace(/var\([^)]*\)/g, "");
    const raw = [...v.matchAll(/(?<![\w.-])(\d*\.?\d+)(ms|s)\b/g)].filter((x) => parseFloat(x[1]) !== 0);
    assert.deepEqual(raw.map((x) => x[0]), [], `${f}: raw duration in "${m[0].slice(0, 60)}" (use --rx-dur-1/2/3)`);
    assert.ok(!/\bease(-in|-out|-in-out)?\b|cubic-bezier\(/.test(v), `${f}: raw easing in "${m[0].slice(0, 60)}" (use --rx-ease / --rx-ease-out)`);
  }
}
console.log("theme tests passed");
