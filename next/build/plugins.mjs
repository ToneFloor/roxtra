// esbuild plugins shared by the build and the test kit: the generated tables (rx:...) and the links between separately loaded files.
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const NEXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SRC = path.join(NEXT, "src");
const slash = (p) => p.replace(/\\/g, "/");
export const rel = (p) => slash(path.relative(SRC, p));

/** Bundle a module and import it here, in Node. Only what `names` needs is kept, so page code beside it never runs. */
export async function evaluate(contents, resolveDir = SRC, plugins = []) {
  const out = await esbuild.build({ stdin: { contents, resolveDir, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "error", plugins: [pure, ...plugins] });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
}
/** Unused imports disappear even when their file does work at the top. */
const pure = { name: "pure", setup(b) {
  b.onResolve({ filter: /^\./ }, async (a) => {
    if (a.pluginData === pure) return;
    const r = await b.resolve(a.path, { resolveDir: a.resolveDir, importer: a.importer, kind: a.kind, pluginData: pure });
    return r.errors.length ? r : { path: r.path, sideEffects: false };
  });
} };

/** `tables`: { "rx:settings": { ON: [...], ... }, ... } or raw source text. */
export const tablesPlugin = (tables) => ({ name: "rx-tables", setup(b) {
  b.onResolve({ filter: /^rx:/ }, (a) => ({ path: a.path, namespace: "rx" }));
  b.onLoad({ filter: /.*/, namespace: "rx" }, (a) => {
    const t = tables[a.path];
    if (!t) return { errors: [{ text: `${a.path} is not available here` }] };
    return { contents: typeof t === "string" ? t : Object.entries(t).map(([k, v]) => `export const ${k} = ${JSON.stringify(v)};`).join("\n"), resolveDir: SRC };
  });
} });

/** Name of the shared file `file` is, or null. Shared: the core, the request layer, the UI kit and every *.shared.ts. */
export function sharedName(file) {
  const r = rel(file);
  if (r === "core/index.ts") return "core";
  if (r === "core/net.ts") return "net";
  if (r === "ui/index.ts") return "ui";
  const m = /^(?:features\/)?([^/]+)\/(?:.*\/)?([^/]+)\.shared\.ts$/.exec(r);
  return m ? `${m[1]}/${m[2]}` : null;
}

/** Imports of a shared file become lookups in the core's loader: `lookup("ui","button")`. `exportsOf` lists each shared file's exports. */
export const linkPlugin = (exportsOf, lookup, self = null) => ({ name: "rx-link", setup(b) {
  b.onResolve({ filter: /^\./ }, async (a) => {
    if (a.pluginData === "rx-link") return;
    const r = await b.resolve(a.path, { resolveDir: a.resolveDir, importer: a.importer, kind: a.kind, pluginData: "rx-link" });
    if (r.errors.length) return r;
    const name = sharedName(r.path);
    if (!name || name === self) {
      // the core is on the page already: a second copy of it would be a second observer and a second cache
      const inCore = rel(r.path);
      if (/^core\/(dom|runtime|loader|boot|settings\/(store|registry|limits))\.ts$/.test(inCore)) return { errors: [{ text: `Import "core" (index.ts), not ${inCore}` }] };
      return r;
    }
    return { path: name, namespace: "rx-link", sideEffects: false };
  });
  b.onLoad({ filter: /.*/, namespace: "rx-link" }, async (a) => {
    const names = await exportsOf(a.path);
    return { contents: names.map((n) => `export const ${n} = /* @__PURE__ */ ${lookup}(${JSON.stringify(a.path)}, ${JSON.stringify(n)});`).join("\n") || "export {};" };
  });
} });
