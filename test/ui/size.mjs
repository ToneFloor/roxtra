// What each part of the kit weighs, linked the way the real build links it. Fails when a file with state ends up in two parts.
//   node test/ui/size.mjs
import * as esbuild from "esbuild"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import zlib from "node:zlib";
import { linkPlugin, SRC, tablesPlugin } from "../../build/plugins.mjs"; import { settingsTables } from "../../build/tables.mjs";

const later = { name: "later", setup(b) { b.onResolve({ filter: /\.shared$/ }, (a) => (a.kind === "dynamic-import" ? { path: a.path, external: true } : null)); } }; // fetched when it is needed, not linked
/** [{ name, code, needs, inputs }], core first, each after what it needs. */
export async function parts() {
  const ui = path.join(SRC, "ui"), tables = tablesPlugin(await settingsTables()), files = { core: path.join(SRC, "core/index.ts"), ui: path.join(ui, "index.ts") }, names = {};
  for (const f of fs.readdirSync(ui)) if (f.endsWith(".shared.ts")) files[`ui/${f.slice(0, -10)}`] = path.join(ui, f);
  const build = (n) => names[n] ??= esbuild.build({ bundle: true, minify: true, format: "esm", target: "es2022", write: false, metafile: true, logLevel: "error", entryPoints: [files[n]], outdir: "x", plugins: [tables, later, ...(n === "core" ? [] : [linkPlugin(async (k) => (await build(k)).exports, "$", n)])] })
    .then((r) => { const [m] = Object.values(r.metafile.outputs), used = Object.entries(m.inputs).filter(([, v]) => v.bytesInOutput); return { name: n, code: r.outputFiles[0].contents, exports: m.exports, needs: used.filter(([k]) => k.startsWith("rx-link:")).map(([k]) => k.slice(8)), inputs: used.filter(([k]) => !k.startsWith("rx-link:")).map(([k, v]) => [path.basename(k), v.bytesInOutput]) }; });
  const all = await Promise.all(Object.keys(files).map(build)), out = [];
  while (out.length < all.length) { const next = all.find((p) => !out.includes(p) && p.needs.every((k) => out.some((q) => q.name === k))); if (!next) throw new Error("Parts need each other in a circle"); out.push(next); }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const kb = (n) => (n / 1024).toFixed(1).padStart(5), list = (await parts()).slice(1), seen = new Map(), twice = [];
  let sum = 0, zip = 0;
  for (const p of list) {
    const z = zlib.gzipSync(p.code).length; sum += p.code.length; zip += z;
    for (const [f] of p.inputs) if (!["icons.ts", "pages.ts", "framed.ts"].includes(f)) { if (seen.has(f)) twice.push(`${f} is in ${seen.get(f)} and in ${p.name}`); seen.set(f, p.name); } // plain strings and questions, nothing they remember: a copy is fine. framed.ts is set only in the editor's own page, whose parts share one copy
    console.log(`${p.name.padEnd(10)} ${kb(p.code.length)} KB ${kb(z)} zipped   needs ${p.needs.filter((k) => k !== "core").join(", ") || "nothing"}   (${p.inputs.sort((a, b) => b[1] - a[1]).slice(0, 5).map(([f, n]) => `${f} ${kb(n).trim()}`).join(", ")})`);
  }
  console.log(`${"all".padEnd(10)} ${kb(sum)} KB ${kb(zip)} zipped`);
  if (twice.length) { console.log(`FAIL  ${twice.join("; ")}`); process.exit(1); }
}
