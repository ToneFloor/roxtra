// node build.mjs [chrome|firefox|all] [--watch]     builds into dist/ (or RX_OUT)
// node build.mjs --sizes                            also lists the size of every file
// node build.mjs --test                             a build for tests, into dist-test/ (or RX_OUT): closed roots are open. Never ship it.
// How the pieces are loaded, and what an area puts where: docs/rewrite/CORE.md.
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { checkBudgets, isOnByDefault, wakers } from "./build/budget.mjs";
import { manifest } from "./build/manifest.mjs";
import { makePacks, packCode } from "./build/packs.mjs";
import { checkWorker, forget, linkPlugin, rel, ROOT, rulesPlugin, sharedName, SRC, tablesPlugin, workerPlugin } from "./build/plugins.mjs";
import { pageTables, scan, settingsTables } from "./build/tables.mjs";

const args = process.argv.slice(2), watch = args.includes("--watch"), sizes = args.includes("--sizes"), test = args.includes("--test");
const targets = ["chrome", "firefox"].filter((t) => args.includes(t));
if (!targets.length) targets.push("chrome", "firefox");
// an install that updates itself is never built over: scripts/update.py keeps its backups beside it
const live = fs.existsSync(path.join(ROOT, "dist/chrome.roxtra-updates")), root = path.resolve(process.env.RX_OUT ?? path.join(ROOT, test ? "dist-test" : live ? "dist-dev" : "dist"));
const version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
const F = `f${version}`; // where f/ goes: a new release beside a running one, whose open pages still fetch their own parts (scripts/update.py)
const base = { bundle: true, target: "es2022", minify: !watch, legalComments: "none", write: false, metafile: true, logLevel: "error", loader: { ".html": "text", ".css": "text", ".svg": "text" }, define: { __RX_TEST__: String(test), __RX_F__: JSON.stringify(F) } };
const testing = test ? { inject: [path.join(ROOT, "test/open-roots.ts")] } : {}; // for every script that draws

/** One self-contained ES module as a factory the core links: `export default(function($) { ...; return { start } })`. */
function toFactory(code, name) {
  const m = /export\s*\{([^}]*)\};?\s*$/.exec(code);
  if (!m) throw new Error(`${name}: exports nothing`);
  const list = m[1].split(",").map((s) => s.trim()).filter(Boolean).map((s) => { const [a, b = a] = s.split(/\s+as\s+/); return `${b}:${a}`; });
  // in brackets: the browser then compiles it at once. Without them it first skips over all of it and reads it again when the core calls it
  return `export default(function($){${code.slice(0, m.index)}return{${list.join(",")}}});\n`;
}

async function build() {
  forget();
  const settings = await settingsTables(), pages = await pageTables(), found = await scan(settings, pages);
  const tables = { "rx:settings": settings["rx:settings"], "rx:limits": settings["rx:limits"] };
  const out = new Map(); // path in the extension -> bytes, the same for both browsers

  // ── shared files and features: each one its own file, linked by the core ──
  const inCore = fs.readdirSync(path.join(SRC, "core")).map((f) => path.join(SRC, "core", f)).filter((f) => sharedName(f));
  const sharedFiles = new Map([...inCore, path.join(SRC, "ui/index.ts"), ...found.shared].filter((f) => fs.existsSync(f)).map((f) => [sharedName(f), f]));
  sharedFiles.set("worker", path.join(SRC, "core/worker/index.ts"));
  const names = new Map();
  const exportsOf = (name) => {
    if (!names.has(name)) names.set(name, (async () => {
      const file = sharedFiles.get(name);
      if (!file) throw new Error(`No shared file ${name}`);
      const r = await esbuild.build({ ...base, entryPoints: [file], format: "esm", outdir: "x", plugins: [tablesPlugin(tables), rulesPlugin, ...(name === "core" || name === "worker" ? [] : [linkPlugin(exportsOf, "$", name, () => {})])] });
      return Object.values(r.metafile.outputs)[0].exports.filter((n) => n !== "default");
    })());
    return names.get(name);
  };
  // an area's public.ts may be imported from anywhere, so importing it must do nothing
  await Promise.all(found.shared.filter((f) => path.basename(f) === "public.ts").map(async (f) => {
    const r = await esbuild.build({ ...base, stdin: { contents: `import ${JSON.stringify("./" + rel(f))};`, resolveDir: SRC, loader: "ts" }, format: "esm", outdir: "x", plugins: [tablesPlugin(tables), rulesPlugin, linkPlugin(exportsOf, "$", sharedName(f), () => {})] });
    const left = r.outputFiles[0]?.text.trim();
    if (left) throw new Error(`${rel(f)} runs code when it is imported: ${left.slice(0, 120)}. Move it into a function, or mark a call without effects with /* @__PURE__ */`);
  }));
  // one name is one file in f/: a second one would silently take the first one's place
  const named = new Map();
  for (const [name, file] of [...found.shared.map((f) => [sharedName(f), f]), ...found.features.map((f) => [f.name, f.file])]) {
    if (named.has(name)) throw new Error(`Two files are called ${name}: ${rel(file)} and ${rel(named.get(name))}`);
    named.set(name, file);
  }
  const parts = new Map(); // name -> { needs: direct shared files, bytes, inputs }
  const lazy = new Map(), hear = (list) => (name, file) => { // import("./x"): loaded when it is asked for
    const had = list.get(name) ?? (list === lazy ? named.get(name) : undefined);
    if (had && had !== file) throw new Error(`Two files are called ${name}: ${rel(file)} and ${rel(had)}`);
    list.set(name, file);
  };
  const one = async (name, entry) => {
    const r = await esbuild.build({ ...base, stdin: { contents: entry, resolveDir: SRC, loader: "ts" }, format: "esm", outdir: "x", plugins: [tablesPlugin(tables), rulesPlugin, linkPlugin(exportsOf, "$", name, hear(lazy))] });
    const [meta] = Object.values(r.metafile.outputs);
    const used = Object.entries(meta.inputs).filter(([, v]) => v.bytesInOutput > 0).map(([k]) => k);
    const code = toFactory(r.outputFiles[0].text, name), file = `f/${name.replace("/", "-")}.js`;
    return () => {
      if (out.has(file)) throw new Error(`${file} is written twice`);
      out.set(file, code);
      parts.set(name, { file, bytes: Buffer.byteLength(code), needs: used.filter((k) => k.startsWith("rx-link:")).map((k) => k.slice(8)).filter((n) => n !== "core"), inputs: new Map(used.filter((k) => !k.includes(":")).map((k) => [k, meta.inputs[k].bytesInOutput])) });
    };
  };
  /** Eight at a time, kept in the order of the list: the result never depends on which one is ready first. */
  const make = async (list) => {
    const made = []; let next = 0;
    await Promise.all(Array.from({ length: 8 }, async () => { while (next < list.length) { const i = next++; made[i] = await one(...list[i]); } }));
    for (const keep of made) keep();
  };
  await make(found.features.map((f) => [f.name, `export { start } from ${JSON.stringify("./" + rel(f.file))};`]));
  for (;;) { // a shared file or a part may need others
    const more = [...new Set([...parts.values()].flatMap((p) => p.needs).concat(...lazy.keys()))].filter((name) => !parts.has(name)).sort();
    if (!more.length) break;
    await make(more.map((name) => [name, `export * from ${JSON.stringify("./" + rel(sharedFiles.get(name) ?? lazy.get(name)))};`]));
  }
  const allNeeds = (name, seen = new Set()) => { for (const n of parts.get(name).needs) if (!seen.has(n)) { seen.add(n); allNeeds(n, seen); } return [...seen]; };

  for (const p of parts.values()) out.set(p.file, out.get(p.file).replace(/import\("rx-part:([^"]+)"\)/g, (_, n) => `__rx.load(${JSON.stringify(n)},${JSON.stringify(allNeeds(n))})`));

  // ── the core, the scripts that run first, the worker ──
  /** A list as code, each string that repeats written once: rows name the same files, pages and settings again and again. */
  const short = (value) => {
    const seen = new Map(), code = (v, text) => Array.isArray(v) ? `[${v.map((x) => code(x, text))}]` : v && typeof v === "object" ? `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}:${code(x, text)}`)}}` : typeof v === "string" ? text(v) : JSON.stringify(v);
    code(value, (s) => { seen.set(s, (seen.get(s) ?? 0) + 1); return ""; });
    const often = [...seen].filter(([s, n]) => (n - 1) * (s.length + 2) > 3 * n + 4).sort((a, b) => b[1] - a[1]).map(([s]) => s), as = new Map(often.map((s, i) => [s, "$" + i.toString(36)]));
    return `((${[...as.values()]})=>${code(value, (s) => as.get(s) ?? JSON.stringify(s))})(${often.map((s) => JSON.stringify(s))})`;
  };
  const row = (page) => (f) => [f.name, f.on, page === "all" ? "*" : [page], f.when, allNeeds(f.name), ...(f.slot ? [f.slot] : [])];
  // a feature that is off until the user changes something is in a second list, f/later-<page>.js. LATER: the settings that make a page fetch it
  const LISTED = [], second = {}, defaults = Object.fromEntries(settings.all.map((s) => [s.id, s.default])), isOff = (f) => !isOnByDefault(f.on, defaults);
  const PLACES = ["all", ...Object.keys(pages.PAGES), "other", "create"];
  for (const page of PLACES) {
    const list = found.features.filter((f) => page === "all" ? f.pages === "*" : f.pages !== "*" && f.pages.includes(page)), later = list.filter(isOff);
    if (!list.length) continue;
    LISTED.push(page);
    const wake = later.length ? `LATER:${JSON.stringify([...new Set(later.flatMap((f) => wakers(f.on, defaults)).map(settings.codeOf))].join(""))},` : "";
    out.set(`f/page-${page}.js`, `export default()=>({${wake}ROWS:${short(list.filter((f) => !isOff(f)).map(row(page)))}});\n`);
    if (!later.length) continue;
    second[page] = later;
    out.set(`f/later-${page}.js`, `export default()=>({ROWS:${short(later.map(row(page)))}});\n`);
  }
  const packs = makePacks({ features: found.features, settings: settings.all, listed: LISTED, later: second, needs: allNeeds });
  for (const [name, { files }] of Object.entries(packs)) out.set(`f/pack-${name}.js`, packCode(name, files, packs[name + "-near"]?.starts ?? [], (f) => out.get(`f/${f.replace("/", "-")}.js`)));
  const bundle = async (file, { extra = {}, ...options }, plugins = []) => {
    const r = await esbuild.build({ ...base, format: "iife", outdir: "x", ...options, plugins: [tablesPlugin({ ...tables, "rx:features": `export const BARE = ${JSON.stringify(PLACES.filter((p) => !LISTED.includes(p)))};`,
      ...extra }), rulesPlugin, ...plugins] });
    out.set(file, r.outputFiles[0].text);
    return Object.values(r.metafile.outputs)[0].inputs;
  };
  await bundle("content/core.js", { ...testing, entryPoints: [path.join(SRC, "core/boot.ts")] });
  const early = [];
  for (const e of found.early) {
    const file = `content/early-${e.name.replace("/", "-")}.js`, main = e.world === "MAIN";
    const re = e.pages === "*" ? null : pages.pattern(e.pages);
    await bundle(file, { stdin: { contents: `import { run } from ${JSON.stringify("./" + rel(e.file))};\n${re ? `if (new RegExp(${JSON.stringify(re)}, "i").test(location.pathname)) ` : ""}run();`, resolveDir: SRC, loader: "ts" } },
      [main ? { name: "no-core", setup(b) { b.onLoad({ filter: /[\\/]core[\\/]index\.ts$/ }, () => ({ errors: [{ text: "A script in Roblox's own world has no core: Roblox could use it too" }] })); } } : linkPlugin(exportsOf, "__rx")]);
    early.push({ ...e, out: file, bytes: Buffer.byteLength(out.get(file)) });
  }
  // ── the worker, and its parts: w/<area>-<name>.js, each putting one factory where core/worker/parts.ts finds it ──
  // every import() is heard, also in a public.ts function the worker drops: only what is left in the code is a part
  const heard = new Map(), workerParts = new Map(), left = (code) => { for (const [name, file] of heard) if (code.includes(`"rx-part:${name}"`)) workerParts.set(name, file); return code; }, partCall = (code) => code.replace(/import\("rx-part:([^"]+)"\)/g, (_, n) => `__rxPart(${JSON.stringify(n)})`);
  const MODULES = found.workers.map((w, i) => `import { worker as w${i} } from ${JSON.stringify("./" + rel(w))};`).join("\n") + `\nexport const MODULES = [${found.workers.map((_, i) => "w" + i)}];\n`;
  const background = async () => checkWorker("background.js", await bundle("background.js", { entryPoints: [path.join(SRC, "core/worker/main.ts")], extra: { "rx:worker": MODULES + `export const PARTS = ${JSON.stringify([...workerParts.keys()].sort())};` } }, [workerPlugin(exportsOf, hear(heard))]));
  await background(); left(out.get("background.js"));
  for (let more = workerParts.size > 0; more;) {
    more = false;
    for (const [name, file] of [...workerParts]) if (!parts.has("worker " + name)) {
      more = true;
      const r = await esbuild.build({ ...base, stdin: { contents: `export * from ${JSON.stringify("./" + rel(file))};`, resolveDir: SRC, loader: "ts" }, format: "esm", outdir: "x", plugins: [tablesPlugin(tables), rulesPlugin, workerPlugin(exportsOf, hear(heard), true)] });
      checkWorker(name, Object.values(r.metafile.outputs)[0].inputs);
      const code = `__rxPut(${JSON.stringify(name)},${partCall(toFactory(left(r.outputFiles[0].text), name)).replace(/^export default ?/, "").replace(/;\n$/, "")});\n`, at = `w/${name.replace("/", "-")}.js`;
      out.set(at, code);
      parts.set("worker " + name, { file: at, bytes: Buffer.byteLength(code), needs: [], inputs: new Map() });
    }
  }
  if (workerParts.size) await background(); // again, now that every part is known
  out.set("background.js", partCall(out.get("background.js")));

  // ── extension pages: options/<name>.html with its .ts and .css beside it ──
  for (const p of found.pages) {
    const at = (end) => p.html.replace(/\.html$/, end);
    out.set(`options/${p.name}.html`, fs.readFileSync(p.html));
    if (fs.existsSync(at(".ts"))) await bundle(`options/${p.name}.js`, { ...testing, entryPoints: [at(".ts")] });
    if (fs.existsSync(at(".css"))) out.set(`options/${p.name}.css`, (await esbuild.transform(fs.readFileSync(at(".css"), "utf8"), { loader: "css", minify: !watch })).code);
  }
  const theme = path.join(SRC, "ui/theme.css");
  if (fs.existsSync(theme)) out.set("content/theme.css", (await esbuild.transform(fs.readFileSync(theme, "utf8"), { loader: "css", minify: !watch })).code);

  if (!test) for (const [file, code] of out) if (/rx-test-build|__rxPing/.test(code)) throw new Error(`${file}: test code in a release build`);

  for (const target of targets) {
    const dir = path.join(root, target);
    if (fs.existsSync(dir + ".roxtra-updates")) throw new Error("Cannot overwrite an auto-updated install.");
    fs.rmSync(dir, { recursive: true, force: true });
    for (const d of [path.join(SRC, "core/public"), ...found.publics]) if (fs.existsSync(d)) fs.cpSync(d, dir, { recursive: true });
    for (const [file, data] of out) { const to = path.join(dir, file.replace(/^f\//, F + "/")); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, data); }
    for (const hook of found.hooks) await (await import(new URL(`file://${hook.replace(/\\/g, "/")}`).href)).build({ out: dir, f: F, target, esbuild, watch, base });
    const has = (f) => fs.existsSync(path.join(dir, f));
    const all = (d) => has(d) ? fs.readdirSync(path.join(dir, d)).sort().map((f) => `${d}/${f}`) : []; // by name: update.py looks for each file the manifest lists, and refuses "clips/*"
    const m = manifest(target, { version, f: F, early, pages: pages.PAGES, has, shared: all(F), clips: all("clips"), packs: Object.keys(packs), workerParts: [...out.keys()].filter((f) => f.startsWith("w/")).sort() });
    // Chrome or update.py refuses the whole extension, without a word in the tests, when one of these is missing
    const listed = [m.action.default_popup, m.options_ui.page, ...Object.values(m.icons), ...m.content_scripts.flatMap((c) => [...c.js, ...(c.css ?? [])]), m.background.service_worker ?? m.background.scripts[0], ...m.web_accessible_resources.flatMap((w) => w.resources)];
    for (const f of listed) if (!has(f)) throw new Error(`The manifest lists ${f}, which nobody built`);
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(m, null, 2));
  }
  checkBudgets({ out, parts, limits: found.limits, sizes, features: found.features, early, pages: Object.keys(pages.PAGES), settings: settings.all, needs: allNeeds, packs, strict: !watch && !test, dir: path.join(root, targets[0]) });
  console.log(`built ${targets.join(", ")} in ${path.relative(process.cwd(), root) || root}`);
}

await build();
if (watch) {
  let timer = 0, again = Promise.resolve();
  fs.watch(SRC, { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(() => { again = again.then(build).catch((e) => console.error(String(e.message ?? e))); }, 100); });
  console.log("watching src");
}
