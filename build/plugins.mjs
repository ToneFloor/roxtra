// esbuild plugins shared by the build and the test kit: the generated tables (rx:...) and the links between separately loaded files.
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SRC = path.resolve(process.env.RX_SRC ?? path.join(ROOT, "src")); // RX_SRC: tests of the build itself
const slash = (p) => p.replace(/\\/g, "/");
export const rel = (p) => slash(path.relative(SRC, p));

/** The file a relative import names. Looked up here and remembered: asking esbuild is several trips between two programs, for each of a build's tens of thousands of imports. */
const files = new Map(), isFile = (f) => fs.statSync(f, { throwIfNoEntry: false })?.isFile();
export const forget = () => files.clear(); // before a build that comes after a change
async function lead(b, a, pluginData) {
  const at = path.join(a.resolveDir, a.path), file = files.get(at) ?? [at, at + ".ts", path.join(at, "index.ts")].find(isFile);
  if (!file) return b.resolve(a.path, { resolveDir: a.resolveDir, importer: a.importer, kind: a.kind, pluginData }); // it says best what is wrong
  files.set(at, file);
  return { path: file, errors: [] };
}

/** Bundle a module and import it here, in Node. Only what `names` needs is kept, so page code beside it never runs. */
export async function evaluate(contents, resolveDir = SRC, plugins = []) {
  const out = await esbuild.build({ stdin: { contents, resolveDir, loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "error", plugins: [pure, ...plugins] });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
}
/** Unused imports disappear even when their file does work at the top. */
const pure = { name: "pure", setup(b) {
  b.onResolve({ filter: /^\./ }, async (a) => {
    if (a.pluginData === pure) return;
    const r = await lead(b, a, pure);
    return r.errors.length ? r : { path: r.path, sideEffects: false };
  });
} };

/** `tables`: { "rx:settings": { OFF: [...], ... }, ... } or raw source text. */
export const tablesPlugin = (tables) => ({ name: "rx-tables", setup(b) {
  b.onResolve({ filter: /^rx:/ }, (a) => ({ path: a.path, namespace: "rx" }));
  b.onLoad({ filter: /.*/, namespace: "rx" }, (a) => {
    const t = tables[a.path];
    if (!t) return { errors: [{ text: `${a.path} is not available here` }] };
    return { contents: typeof t === "string" ? t : Object.entries(t).map(([k, v]) => `export const ${k} = ${JSON.stringify(v)};`).join("\n"), resolveDir: SRC };
  });
} });

/** Core files that load as their own file, for the features that use them. */
const CORE_FILES = ["net", "store", "lookups", "bulk", "format"];
/** Name of the shared file `file` is, or null. Shared: the core and its CORE_FILES, the UI kit, every area's public.ts and every *.shared.ts. */
export function sharedName(file) {
  const r = rel(file), core = /^core\/([a-z]+)\.ts$/.exec(r)?.[1];
  if (core) return core === "index" ? "core" : CORE_FILES.includes(core) ? core : null;
  if (r === "ui/index.ts") return "ui";
  const m = /^features\/([^/]+)\/(?:public|(?:.*\/)?([^/]+)\.shared)\.ts$/.exec(r) ?? /^(ui)\/(?:.*\/)?([^/]+)\.shared\.ts$/.exec(r);
  return m ? `${m[1]}/${m[2] ?? "public"}` : null;
}
const areaOf = (file) => /^features\/([^/]+)\//.exec(rel(file))?.[1];

/** Rules for every import, in every bundle: an area reaches another one only through its public.ts (plan decision 1). */
export const rulesPlugin = { name: "rx-rules", setup(b) {
  b.onResolve({ filter: /^\./ }, async (a) => {
    if (a.pluginData?.seen === "rules" || !a.importer) return;
    const from = areaOf(a.importer);
    if (!from) return;
    const r = await lead(b, a, { seen: "rules", link: true, worker: true }), to = r.errors.length ? null : areaOf(r.path);
    if (to && to !== from && rel(r.path) !== `features/${to}/public.ts`) return { errors: [{ text: `${from} may import only features/${to}/public.ts from ${to}, not ${rel(r.path)}` }] };
  });
} };

/** Names of code loaded on demand: `import("./editor")` in features/avatar/x.ts is "avatar/editor". */
export const partName = (file) => { const m = /^features\/([^/]+)\/(?:.*\/)?([^/]+)\.ts$/.exec(rel(file)); return m && `${m[1]}/${m[2]}`; };
/** Which shared file uses which, seen so far: a circle would wait for itself forever. */
const edges = new Map();
const reaches = (a, b, seen = new Set()) => a === b || [...edges.get(a) ?? []].some((n) => !seen.has(n) && (seen.add(n), reaches(n, b, seen)));

/** Imports of a shared file become lookups in the core's loader: `lookup("ui","button")`. `exportsOf` lists each shared file's exports.
 *  `import("./x")` becomes `import("rx-part:area/x")`, which the build turns into a load call; `onPart(name, file)` hears of each. */
export const linkPlugin = (exportsOf, lookup, self = null, onPart = null) => ({ name: "rx-link", setup(b) {
  b.onResolve({ filter: /^\./ }, async (a) => {
    if (a.pluginData?.link) return;
    const r = await lead(b, a, { ...a.pluginData, link: true });
    if (r.errors.length) return r;
    if (a.kind === "dynamic-import" && onPart) {
      const part = sharedName(r.path) ?? partName(r.path); // a shared file loaded this way is the same one everybody else has
      if (!part || part === "core") return { errors: [{ text: `import() is for files of an area, not ${rel(r.path)}` }] };
      onPart(part, r.path);
      return { path: "rx-part:" + part, external: true };
    }
    const name = sharedName(r.path);
    if (!name || name === self) {
      // the core is on the page already: a second copy of it would be a second observer and a second cache
      const inCore = rel(r.path);
      if (/^core\/(dom|runtime|loader|boot|on|lock|settings\/(store|registry|limits|keys))\.ts$/.test(inCore)) {
        const from = rel(a.importer);
        if (inCore === "core/lock.ts") return r;
        // core files may use each other's insides: they get the copy that is already running
        if (!from.startsWith("core/")) return { errors: [{ text: `Import "core"${inCore === "core/lock.ts" ? "/store" : ""}, not ${inCore}` }] };
        return { path: "core", namespace: "rx-link", sideEffects: false };
      }
      return r;
    }
    if (self) {
      edges.set(self, (edges.get(self) ?? new Set()).add(name));
      if (reaches(name, self)) return { errors: [{ text: `Circle: ${self} and ${name} import each other` }] };
    }
    return { path: name, namespace: "rx-link", sideEffects: false };
  });
  b.onLoad({ filter: /.*/, namespace: "rx-link" }, async (a) => {
    const names = await exportsOf(a.path);
    return { contents: names.map((n) => `export const ${n} = /* @__PURE__ */ ${lookup}(${JSON.stringify(a.path)}, ${JSON.stringify(n)});`).join("\n") || "export {};" };
  });
} });

/** Throws when code for pages ended up in a worker file. `inputs`: esbuild's list of what is in it. */
export function checkWorker(name, inputs) {
  const files = Object.entries(inputs).filter(([, v]) => v.bytesInOutput > 0).map(([f]) => rel(f)), page = files.filter((f) => /^(core\/(dom|runtime|loader|boot)\.ts$|ui\/)/.test(f));
  if (page.length) throw new Error(`${name}: the worker has no page, but it got ${page.join(", ")}, through one of ${files.filter((f) => f.startsWith("features/")).join(", ")}. Import "core/worker" there, and keep page code in a function the worker does not use.`);
}
/** Inside the worker the same imports mean the worker's versions. */
export const workerPlugin = (exportsOf, onPart, part = false) => ({ name: "rx-worker", setup(b) {
  b.onResolve({ filter: /^\./ }, async (a) => {
    if (a.pluginData?.worker) return;
    const r = await lead(b, a, { ...a.pluginData, worker: true });
    if (r.errors.length) return r;
    const file = rel(r.path);
    if (a.kind === "dynamic-import") {
      const name = partName(r.path);
      if (file.startsWith("ui/")) return { path: file, external: true }; // page code that a public.ts drags in: checkWorker refuses it when any is left
      if (!name) return { errors: [{ text: `import() is for files of an area, not ${file}` }] };
      onPart(name, r.path);
      return { path: "rx-part:" + name, external: true };
    }
    // an area's public.ts serves pages too: what the worker does not use of it must vanish, and checkWorker looks at what is left
    if (/^(core\/(dom|runtime|loader|boot|index)\.ts$|ui\/)/.test(file)) return { path: r.path, sideEffects: false };
    if (file === "core/net.ts") return part ? { path: "worker", namespace: "rx-worker", sideEffects: false } : { path: path.join(SRC, "core/worker/net.ts") };
    if (part && (file === "core/worker/index.ts" || file.startsWith("core/worker/"))) return { path: "worker", namespace: "rx-worker", sideEffects: false };
    return r;
  });
  b.onLoad({ filter: /.*/, namespace: "rx-worker" }, async () => ({ contents: (await exportsOf("worker")).map((n) => `export const ${n} = /* @__PURE__ */ $("worker", ${JSON.stringify(n)});`).join("\n") }));
} });
