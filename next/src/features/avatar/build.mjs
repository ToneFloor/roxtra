// Build step of the avatar area: the editor's 3D frame, avatar/page/. The renderer comes as one file of 2.7 MB (roavatar-renderer, GPL-3.0). We take
// out what nothing here uses and share its copy of three.js, so there is one. Another version of the package stops the build: look at it first.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), PACKAGE = path.resolve(HERE, "../../../../node_modules/roavatar-renderer"), MAIN = path.join(PACKAGE, "dist/index.js"), VERSION = "1.11.1";
/** What the frame takes from three.js: our name, and its name inside the renderer's file. */
const THREE = { ConeGeometry: "ConeGeometry", CylinderGeometry: "CylinderGeometry", Group: "Group", Mesh: "Mesh", MeshBasicMaterial: "MeshBasicMaterial", Quaternion: "Quaternion", Vector3: "Vector3$1" };

/** `code` without the parts we don't need, and the renderer's worker as text of its own (an extension page may not start one from a string). */
export function cutRenderer(code) {
  const once = (find, put) => { if (code.split(find).length !== 2) throw new Error(`roavatar-renderer: "${String(find).slice(0, 60)}" is not there exactly once. Was it updated?`); code = code.replace(find, () => put); };
  const worker = /\nvar jsContent = ("(?:[^"\\]|\\.)*");\n/.exec(code);
  if (!worker) throw new Error("roavatar-renderer: its worker was not found. Was it updated?");
  once(worker[0], '\nvar jsContent = "";\n');
  // the exporter for 3D files: 2,000 lines, and no tool offers it
  const from = code.indexOf("// node_modules/three/examples/jsm/exporters/GLTFExporter.js"), to = code.indexOf("\n// src/", from);
  if (from < 0 || to < 0) throw new Error("roavatar-renderer: the exporter was not found. Was it updated?");
  code = code.slice(0, from) + 'var GLTFExporter = class { parse() { throw new Error("No 3D export here"); } };' + code.slice(to);
  for (const name of Object.values(THREE)) if (!code.includes(`\nvar ${name} = class`)) throw new Error(`roavatar-renderer: three.js has no ${name} any more`);
  return { code: `${code}\nexport { ${Object.entries(THREE).map(([out, name]) => `${name} as three_${out}`).join(", ")} };\n`, worker: JSON.parse(worker[1].replace(/\t/g, "\\t")) };
}
const renderer = (code) => ({ name: "renderer", setup(b) {
  b.onResolve({ filter: /^roavatar-renderer$/ }, () => ({ path: MAIN }));
  b.onLoad({ filter: /roavatar-renderer[\\/]dist[\\/]index\.js$/ }, () => ({ contents: code, loader: "js" }));
  b.onResolve({ filter: /^three$/ }, () => ({ path: "three", namespace: "renderer-three" }));
  b.onLoad({ filter: /.*/, namespace: "renderer-three" }, () => ({ contents: `export { ${Object.keys(THREE).map((n) => `three_${n} as ${n}`).join(", ")} } from "roavatar-renderer";`, resolveDir: HERE }));
} });
/** The frame's script as text, and the worker's. */
export async function buildFrame({ esbuild, base }) {
  const { version } = JSON.parse(fs.readFileSync(path.join(PACKAGE, "package.json"), "utf8"));
  if (version !== VERSION) throw new Error(`roavatar-renderer is ${version}, avatar/build.mjs knows ${VERSION}`);
  const { code, worker } = cutRenderer(fs.readFileSync(MAIN, "utf8"));
  const r = await esbuild.build({ ...base, write: false, entryPoints: [path.join(HERE, "editor/frame/main.ts")], format: "esm", outdir: "x", plugins: [renderer(code)] });
  return { app: r.outputFiles[0].text, worker };
}
let made = null; // the same for Chrome and Firefox
export async function build({ out, esbuild, base, watch }) {
  const { app, worker } = await (watch ? buildFrame({ esbuild, base }) : made ??= buildFrame({ esbuild, base }));
  const page = path.join(out, "avatar/page");
  fs.mkdirSync(page, { recursive: true });
  fs.writeFileSync(path.join(page, "app.js"), app);
  fs.writeFileSync(path.join(page, "worker.js"), worker);
  fs.copyFileSync(path.join(HERE, "editor/frame/index.html"), path.join(page, "index.html"));
  fs.copyFileSync(path.join(PACKAGE, "dist/thirdparty/draco/javascript/draco_decoder.js"), path.join(page, "draco_decoder.js"));
}
