// What the framed editor loads, and when. Bundles the page as the build does (under a second). Prints the numbers.
// Breaks if: the first screen grows, the 3D engine, its effects, Draco or a tool or the code of Save gets into it, or a second copy of three.js comes in.
import assert from "node:assert/strict";
import test from "node:test";
import * as esbuild from "esbuild";
import { bundle } from "../../src/features/avatar/editor/build.mjs";

const OLD = 2_139_954 + 720_148; // 0.8.0: app.js and Draco, both before the avatar shows
const base = { bundle: true, target: "es2022", minify: true, legalComments: "none", write: false, metafile: true, logLevel: "error", loader: { ".html": "text", ".css": "text", ".svg": "text" }, define: { __RX_TEST__: "false" } };

test("sizes", async () => {
  const files = await bundle({ esbuild, base }), out = Object.fromEntries(Object.entries(files.meta.outputs).map(([k, v]) => [k.split("/").pop(), v])), kb = (n) => `${Math.round(n / 1000)} KB`;
  /** A file with everything it can't start without. */
  const whole = (name, seen = new Set()) => { if (!seen.has(name)) { seen.add(name); for (const i of out[name].imports) if (i.kind === "import-statement") whole(i.path.split("/").pop(), seen); } return seen; };
  const size = (names) => [...names].reduce((n, f) => n + out[f].bytes, 0), has = (names, re) => [...names].some((f) => Object.keys(out[f].inputs).some((i) => re.test(i)));
  const first = whole("main.js"), engineFile = Object.keys(out).find((f) => /page\/engine\.ts$/.test(out[f].entryPoint ?? "")), avatar = new Set([...first, ...whole(engineFile)]), all = [...files.values()].reduce((n, f) => n + f.length, 0);
  console.log(`first screen ${kb(size(first))}; before the avatar shows ${kb(size(avatar))} (0.8.0: ${kb(OLD)}); everything with all tools, effects and Draco ${kb(all)}`);
  for (const f of Object.keys(out).sort((a, b) => out[b].bytes - out[a].bytes).slice(0, 12)) console.log(`  ${f} ${kb(out[f].bytes)}`);
  const parts = new Map(); for (const f of first) for (const [i, { bytesInOutput: n }] of Object.entries(out[f].inputs)) parts.set(i, (parts.get(i) ?? 0) + n);
  console.log(`in the first screen: ${[...parts].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([i, n]) => `${i.replace(/^.*src\//, "")} ${n}`).join(", ")}`);
  assert.ok(!has(first, /roavatar-renderer|page\/engine\.ts|page\/tools\//), "the first screen has no engine and no tool in it");
  assert.ok(!has(first, /api\/change\.ts|editor\/steps\.ts|look\/steps\.ts|page\/add\.ts/), "nor the code that changes the avatar or puts an item on: that comes after the avatar, or with the press");
  assert.ok(size(first) < 160_000, `first screen: ${size(first)}`);
  assert.ok(size(avatar) < 1_300_000, `before the avatar: ${size(avatar)}`);
  assert.ok(files.has("draco.js") && files.has("worker.js"), "Draco and the engine's worker are files of their own");
  assert.ok(!has(Object.keys(out), /node_modules\/three\//), "three.js comes only from inside the engine, so there is one copy");
});
