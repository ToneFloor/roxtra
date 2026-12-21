// node next/build.mjs [chrome|firefox|all] [--watch]     builds into dist-next/ (or RX_OUT)
// How the pieces are loaded, and what an area puts where: docs/rewrite/CORE.md.
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { checkBudgets } from "./build/budget.mjs";
import { manifest } from "./build/manifest.mjs";
import { linkPlugin, NEXT, rel, sharedName, SRC, tablesPlugin } from "./build/plugins.mjs";
import { pageTables, scan, settingsTables } from "./build/tables.mjs";

const args = process.argv.slice(2), watch = args.includes("--watch");
const targets = ["chrome", "firefox"].filter((t) => args.includes(t));
if (!targets.length) targets.push("chrome", "firefox");
const ROOT = path.resolve(NEXT, ".."), root = path.resolve(process.env.RX_OUT ?? path.join(ROOT, "dist-next"));
const base = { bundle: true, target: "es2022", minify: !watch, legalComments: "none", write: false, metafile: true, logLevel: "error", loader: { ".html": "text", ".css": "text", ".svg": "text" } };

/** One self-contained ES module as a factory the core links: `export default $ => { ...; return { start } }`. */
function toFactory(code, name) {
  const m = /export\s*\{([^}]*)\};?\s*$/.exec(code);
  if (!m) throw new Error(`${name}: exports nothing`);
  const list = m[1].split(",").map((s) => s.trim()).filter(Boolean).map((s) => { const [a, b = a] = s.split(/\s+as\s+/); return `${b}:${a}`; });
  return `export default $=>{${code.slice(0, m.index)}return{${list.join(",")}}};\n`;
}

async function build() {
  const settings = await settingsTables(), pages = await pageTables(), found = await scan(settings, pages);
  const tables = { "rx:settings": settings["rx:settings"], "rx:limits": settings["rx:limits"] };
  const out = new Map(); // path in the extension -> bytes, the same for both browsers

  // ── shared files and features: each one its own file, linked by the core ──
  const sharedFiles = new Map([[path.join(SRC, "core/index.ts")], [path.join(SRC, "core/net.ts")], [path.join(SRC, "ui/index.ts")], ...found.shared.map((f) => [f])]
    .filter(([f]) => fs.existsSync(f)).map(([f]) => [sharedName(f), f]));
  const names = new Map();
  const exportsOf = (name) => {
    if (!names.has(name)) names.set(name, (async () => {
      const file = sharedFiles.get(name);
      if (!file) throw new Error(`No shared file ${name}`);
      const r = await esbuild.build({ ...base, entryPoints: [file], format: "esm", outdir: "x", plugins: [tablesPlugin(tables), ...(name === "core" ? [] : [linkPlugin(exportsOf, "$", name)])] });
      return Object.values(r.metafile.outputs)[0].exports.filter((n) => n !== "default");
    })());
    return names.get(name);
  };
  const parts = new Map(); // name -> { needs: direct shared files, bytes, inputs }
  const one = async (name, entry) => {
    const r = await esbuild.build({ ...base, stdin: { contents: entry, resolveDir: SRC, loader: "ts" }, format: "esm", outdir: "x", plugins: [tablesPlugin(tables), linkPlugin(exportsOf, "$", name)] });
    const [meta] = Object.values(r.metafile.outputs);
    const used = Object.entries(meta.inputs).filter(([, v]) => v.bytesInOutput > 0).map(([k]) => k);
    const code = toFactory(r.outputFiles[0].text, name), file = `f/${name.replace("/", "-")}.js`;
    if (out.has(file)) throw new Error(`${file} is written twice`);
    out.set(file, code);
    parts.set(name, { file, bytes: Buffer.byteLength(code), needs: used.filter((k) => k.startsWith("rx-link:")).map((k) => k.slice(8)).filter((n) => n !== "core"), inputs: used.filter((k) => !k.includes(":")) });
  };
  for (const f of found.features) await one(f.name, `export { start } from ${JSON.stringify("./" + rel(f.file))};`);
  const wanted = [...new Set([...parts.values()].flatMap((p) => p.needs))];
  for (let i = 0; i < wanted.length; i++) { // a shared file may need others
    await one(wanted[i], `export * from ${JSON.stringify("./" + rel(sharedFiles.get(wanted[i])))};`);
    for (const n of parts.get(wanted[i]).needs) if (!wanted.includes(n)) wanted.push(n);
  }
  const allNeeds = (name, seen = new Set()) => { for (const n of parts.get(name).needs) if (!seen.has(n)) { seen.add(n); allNeeds(n, seen); } return [...seen]; };

  // ── the core, the scripts that run first, the worker ──
  const row = (f) => [f.name, f.on, f.pages, f.when, allNeeds(f.name), ...(f.slot ? [f.slot] : [])];
  const EVERYWHERE = found.features.filter((f) => f.pages === "*").map(row), LISTED = [];
  for (const page of [...Object.keys(pages.PAGES), "other", "create"]) {
    const list = found.features.filter((f) => f.pages !== "*" && f.pages.includes(page)).map(row);
    if (!list.length) continue;
    LISTED.push(page);
    out.set(`f/page-${page}.js`, `export default()=>({ROWS:${JSON.stringify(list)}});\n`);
  }
  const bundle = async (file, options, plugins = []) => {
    const r = await esbuild.build({ ...base, format: "iife", outdir: "x", ...options, plugins: [tablesPlugin({ ...tables, "rx:features": { EVERYWHERE, LISTED, PATTERN: pages.all },
      "rx:worker": found.workers.map((w, i) => `import { worker as w${i} } from ${JSON.stringify("./" + rel(w))};`).join("\n") + `\nexport const MODULES = [${found.workers.map((_, i) => "w" + i)}];` }), ...plugins] });
    out.set(file, r.outputFiles[0].text);
  };
  await bundle("content/core.js", { entryPoints: [path.join(SRC, "core/boot.ts")] });
  const early = [];
  for (const e of found.early) {
    const file = `content/early-${e.name.replace("/", "-")}.js`, main = e.world === "MAIN";
    const re = e.pages === "*" ? null : pages.pattern(e.pages);
    await bundle(file, { stdin: { contents: `import { run } from ${JSON.stringify("./" + rel(e.file))};\n${re ? `if (new RegExp(${JSON.stringify(re)}, "i").test(location.pathname)) ` : ""}run();`, resolveDir: SRC, loader: "ts" } },
      [main ? { name: "no-core", setup(b) { b.onLoad({ filter: /[\\/]core[\\/]index\.ts$/ }, () => ({ errors: [{ text: "A script in Roblox's own world has no core: Roblox could use it too" }] })); } } : linkPlugin(exportsOf, "__rx")]);
    early.push({ ...e, out: file, bytes: Buffer.byteLength(out.get(file)) });
  }
  const workerEntry = path.join(SRC, "core/worker/main.ts");
  out.set("background.js", ""); // both browsers need the file, also before the worker exists
  if (fs.existsSync(workerEntry)) await bundle("background.js", { entryPoints: [workerEntry] });

  // ── extension pages: options/<name>.html with its .ts and .css beside it ──
  for (const p of found.pages) {
    const at = (end) => p.html.replace(/\.html$/, end);
    out.set(`options/${p.name}.html`, fs.readFileSync(p.html));
    if (fs.existsSync(at(".ts"))) await bundle(`options/${p.name}.js`, { entryPoints: [at(".ts")] });
    if (fs.existsSync(at(".css"))) out.set(`options/${p.name}.css`, (await esbuild.transform(fs.readFileSync(at(".css"), "utf8"), { loader: "css", minify: !watch })).code);
  }
  const theme = path.join(SRC, "ui/theme.css");
  if (fs.existsSync(theme)) out.set("content/theme.css", (await esbuild.transform(fs.readFileSync(theme, "utf8"), { loader: "css", minify: !watch })).code);

  const version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
  for (const target of targets) {
    const dir = path.join(root, target);
    if (fs.existsSync(dir + ".roxtra-updates")) throw new Error("Cannot overwrite an auto-updated install.");
    fs.rmSync(dir, { recursive: true, force: true });
    for (const d of [path.join(SRC, "core/public"), ...found.publics]) if (fs.existsSync(d)) fs.cpSync(d, dir, { recursive: true });
    for (const [file, data] of out) { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), data); }
    for (const hook of found.hooks) await (await import(new URL(`file://${hook.replace(/\\/g, "/")}`).href)).build({ out: dir, target, esbuild, watch, base });
    const has = (f) => fs.existsSync(path.join(dir, f));
    const m = manifest(target, { version, early, pages: pages.PAGES, has, shared: parts.size > 0 });
    // Chrome refuses the whole extension, without a word in the tests, when one of these is missing
    const listed = [m.action.default_popup, m.options_ui.page, ...Object.values(m.icons), ...m.content_scripts.flatMap((c) => [...c.js, ...(c.css ?? [])]), m.background.service_worker ?? m.background.scripts[0]];
    for (const f of listed) if (!has(f)) throw new Error(`The manifest lists ${f}, which nobody built`);
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(m, null, 2));
  }
  checkBudgets({ out, parts, features: found.features, early, pages: Object.keys(pages.PAGES), settings: settings.all, needs: allNeeds, strict: !watch, dir: path.join(root, targets[0]) });
  console.log(`built ${targets.join(", ")} in ${path.relative(process.cwd(), root) || root}`);
}

await build();
if (watch) {
  let timer = 0, again = Promise.resolve();
  fs.watch(SRC, { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(() => { again = again.then(build).catch((e) => console.error(String(e.message ?? e))); }, 100); });
  console.log("watching next/src");
}
