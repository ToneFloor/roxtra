// Build step of the full avatar editor: avatar/page/ (our own page, framed in /my/avatar) and avatar/assets/ (the engine's files).
// The page is one small start file; the 3D engine, its effects and every tool are files of their own that load when used.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NEXT, rulesPlugin, SRC, tablesPlugin } from "../../../../build/plugins.mjs";
import { settingsTables } from "../../../../build/tables.mjs";
import { cutPlugin, readRenderer } from "./cut.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), PAGE = path.join(HERE, "page"), at = (a) => path.resolve(a.resolveDir, a.path);
/** The rest of the avatar area runs in our page as it is. Only two things are ours there: how a request leaves, and the table of allowed changes. */
export const framePlugin = { name: "editor-frame", setup(b) {
  b.onResolve({ filter: /\/net$/ }, (a) => at(a) === path.join(SRC, "core/net") ? { path: path.join(PAGE, "net.ts") } : undefined);
  b.onResolve({ filter: /\/look\/steps$/ }, (a) => a.importer === path.join(SRC, "features/avatar/api/change.ts") ? { path: path.join(PAGE, "door.ts") } : undefined);
  b.onLoad({ filter: /[\\/]core[\\/]netcore\.ts$/ }, (a) => ({ contents: `import { fetch } from ${JSON.stringify(path.join(PAGE, "wire.ts"))};\n${fs.readFileSync(a.path, "utf8")}`, loader: "ts" }));
} };
/** @returns {Promise<Map<string, Uint8Array>>} file name in avatar/page/ -> bytes */
export async function bundle({ esbuild, base }) {
  const t = await settingsTables(), engine = readRenderer(path.resolve(NEXT, ".."));
  const r = await esbuild.build({ ...base, entryPoints: { main: path.join(PAGE, "main.ts") }, format: "esm", splitting: true, outdir: path.join(HERE, "out"), chunkNames: "[name]-[hash]", write: false, metafile: true,
    logOverride: { "duplicate-object-key": "silent" }, plugins: [cutPlugin(engine), tablesPlugin({ "rx:settings": t["rx:settings"], "rx:limits": t["rx:limits"] }), framePlugin, rulesPlugin] });
  const files = new Map(r.outputFiles.map((f) => [path.basename(f.path), f.contents]));
  files.set("worker.js", Buffer.from((await esbuild.transform(engine.worker, { minify: base.minify, legalComments: "none" })).code));
  files.set("draco.js", fs.readFileSync(path.join(engine.dir, "dist/thirdparty/draco/javascript/draco_decoder.js")));
  files.meta = r.metafile;
  return files;
}
export async function build({ out, esbuild, base }) {
  const page = path.join(out, "avatar/page"), files = await bundle({ esbuild, base });
  fs.mkdirSync(page, { recursive: true });
  for (const [name, data] of files) fs.writeFileSync(path.join(page, name), data);
  fs.copyFileSync(path.join(PAGE, "index.html"), path.join(page, "index.html"));
  fs.cpSync(path.join(HERE, "assets"), path.join(out, "avatar/assets"), { recursive: true });
}
