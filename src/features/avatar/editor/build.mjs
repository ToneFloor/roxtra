// Build step of the full avatar editor: avatar/page/ (our own page, framed in /my/avatar).
// The page is one small start file; the 3D engine, its effects and every tool are files of their own that load when used.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rulesPlugin, SRC, tablesPlugin } from "../../../../build/plugins.mjs";
import { settingsTables } from "../../../../build/tables.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), PAGE = path.join(HERE, "page"), at = (a) => path.resolve(a.resolveDir, a.path);
/** The rest of the avatar area runs in our page as it is. Only two things are ours there: how a request leaves, and the table of allowed changes. */
export const framePlugin = { name: "editor-frame", setup(b) {
  b.onResolve({ filter: /\/net$/ }, (a) => at(a) === path.join(SRC, "core/net") ? { path: path.join(PAGE, "net.ts") } : undefined);
  b.onResolve({ filter: /\/look\/steps$/ }, (a) => a.importer === path.join(SRC, "features/avatar/api/change.ts") ? { path: path.join(PAGE, "door.ts") } : undefined);
  // The Trades door offers the inventory window and nothing here opens it. Without this line it would be a file of the editor all the same, and pull shared code into the first screen
  b.onResolve({ filter: /^\.\/inventory\/panel$/ }, () => ({ path: "never-here", external: true }));
  b.onLoad({ filter: /[\\/]core[\\/]netcore\.ts$/ }, (a) => ({ contents: `import { fetch } from ${JSON.stringify(path.join(PAGE, "wire.ts"))};\n${fs.readFileSync(a.path, "utf8")}`, loader: "ts" }));
} };
/** What the 3D engine needs beside the page's own scripts: its helper thread, and Google's mesh decoder (Apache-2.0), which loads with the first packed mesh.
 *  @returns {Promise<Map<string, Uint8Array>>} file name in avatar/page/ -> bytes */
export async function engineFiles({ esbuild, base }) {
  const r = await esbuild.build({ ...base, entryPoints: { "engine-build": path.join(HERE, "engine/worker.ts") }, format: "esm", outdir: path.join(HERE, "out"), write: false, external: ["./draco.js"] });
  const draco = createRequire(import.meta.url).resolve("three/examples/jsm/libs/draco/gltf/draco_decoder.js");
  return new Map([["engine-build.js", r.outputFiles[0].contents], ["draco.js", Buffer.concat([fs.readFileSync(draco), Buffer.from("\n// Changed by Roxtra: only this export line was added to Google's file.\nexport default DracoDecoderModule;\n")])]]);
}
/** @returns {Promise<Map<string, Uint8Array>>} file name in avatar/page/ -> bytes */
export async function bundle({ esbuild, base }) {
  const t = await settingsTables();
  const r = await esbuild.build({ ...base, entryPoints: { main: path.join(PAGE, "main.ts") }, format: "esm", splitting: true, outdir: path.join(HERE, "out"), chunkNames: "[name]-[hash]", write: false, metafile: true,
    logOverride: { "duplicate-object-key": "silent" }, plugins: [tablesPlugin({ "rx:settings": t["rx:settings"], "rx:limits": t["rx:limits"] }), framePlugin, rulesPlugin] });
  const files = new Map([...r.outputFiles.map((f) => [path.basename(f.path), f.contents]), ...await engineFiles({ esbuild, base })]);
  files.meta = r.metafile;
  return files;
}
export async function build({ out, esbuild, base }) {
  const page = path.join(out, "avatar/page"), files = await bundle({ esbuild, base });
  fs.mkdirSync(page, { recursive: true });
  for (const [name, data] of files) fs.writeFileSync(path.join(page, name), data);
  fs.copyFileSync(path.join(PAGE, "index.html"), path.join(page, "index.html"));
}
