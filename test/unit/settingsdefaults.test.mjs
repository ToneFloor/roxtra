// The slim runtime defaults (settingsDefaults.ts, shipped in content scripts) must equal the full registry's defaults.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";
const bundle = async (f) => (await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false, minify: true })).outputFiles[0].text;
const load = async (f) => import("data:text/javascript;base64," + Buffer.from(await bundle(f)).toString("base64"));
const { OPTIONS } = await load("src/shared/settings.ts");
const { DEFAULTS } = await load("src/shared/settingsCore.ts");
const { ACCOUNT_ACTIONS, CHOICES, COLORS, RANGES } = await load("src/shared/settingsDefaults.ts");

const fromRegistry = Object.fromEntries(OPTIONS.map((o) => [o.id, o.default]));
assert.deepEqual(DEFAULTS, fromRegistry, "settingsDefaults.ts is stale: run `node scripts/gen-defaults.mjs` (build.mjs does it)");
assert.equal(Object.keys(DEFAULTS).length, OPTIONS.length, "duplicate option ids");
assert.deepEqual(ACCOUNT_ACTIONS, OPTIONS.filter(o => o.risk === "acts-on-account").map(o => o.id), "worker must reject every account action");
assert.deepEqual(CHOICES, Object.fromEntries(OPTIONS.filter(o => o.choices).map(o => [o.id, o.choices.map(c => c.value)])));
assert.deepEqual(COLORS, OPTIONS.filter(o => o.type === "color").map(o => o.id));
assert.deepEqual(RANGES, Object.fromEntries(OPTIONS.filter(o => o.type === "range").map(o => [o.id, [o.min, o.max]])));

// guard rail (PERF-AUDIT H): no content script may import the full registry
for (const f of fs.readdirSync("src/content", { recursive: true }).filter((f) => String(f).endsWith(".ts"))) { // pages/*.ts too
  const src = fs.readFileSync("src/content/" + f, "utf8");
  assert.ok(!/from "\.\.\/shared\/settings"/.test(src), f + " imports the full settings registry; use ../shared/settingsCore");
}
// and the runtime module stays small (labels/descriptions would push it far past this)
const core = await bundle("src/shared/settingsCore.ts");
// 2026-12-21 rovalra wave 2: 8000 -> 9200 (all six lanes merged: 8926 B), about 60 new site-wide settings (their defaults, choices and ranges)
assert.ok(core.length < 9200, "settingsCore bundle is " + core.length + " B");
console.log("settingsdefaults: ok (" + OPTIONS.length + " options, core " + core.length + " B)");
