// What each page costs at its start, against 0.8.0. Counted: the core, the theme sheet, early scripts, and every file that loads by itself
// with default settings (now, dom, idle, appears) with the shared files those need. Not counted: near, hover and message features.
import fs from "node:fs";
import path from "node:path";
import { evaluate, ROOT } from "./plugins.mjs";

export const { isOnByDefault } = await evaluate(`
  export function isOnByDefault(on, d) {
    if (on === "always") return true;
    if (typeof on === "string") { const v = d[on]; return typeof v === "string" ? v !== "" && v !== "off" && v !== "default" : !!v; }
    if (on.all) return on.all.every((x) => isOnByDefault(x, d));
    if (on.any) return on.any.some((x) => isOnByDefault(x, d));
    return d[on.id] !== on.not;
  }`);

/** The settings of which one must leave its default before `on` can be true. Only for an `on` that is false with default settings. */
export function wakers(on, defaults) {
  if (typeof on === "string") return [on];
  if (on.all) return wakers(on.all.find((x) => !isOnByDefault(x, defaults)), defaults); // all of them must come true, so this one too
  if (on.any) return on.any.flatMap((x) => wakers(x, defaults));
  return [on.id];
}

/** The features that start by themselves on `page` with default settings, those of every page too. `page` "all": only those. `when` "near": the ones that wait for the screen. */
export function selfStarters(features, settings, page, when = "alone") {
  const defaults = Object.fromEntries(settings.map((s) => [s.id, s.default]));
  return features.filter((f) => (f.pages === "*" || f.pages.includes(page)) && (when === "near" ? typeof f.when === "object" && "near" in f.when : typeof f.when === "string" || "appears" in f.when) && isOnByDefault(f.on, defaults));
}

export function pageCosts({ out, parts, features, early, pages, settings, needs, packs }) {
  const size = (f) => out.has(f) ? Buffer.byteLength(out.get(f)) : 0;
  const costs = {};
  for (const page of [...pages, "other"]) {
    const here = (f) => f.pages === "*" || f.pages.includes(page);
    const run = selfStarters(features, settings, page), inPacks = [...packs.all.files, ...(packs[page]?.files ?? [])];
    const files = new Set(run.flatMap((f) => [f.name, ...needs(f.name)]));
    const list = [["core.js", size("content/core.js")], ["theme.css", size("content/theme.css")], ["feature list", size("f/page-all.js") + size(`f/page-${page}.js`)], ...early.filter(here).map((e) => [e.name + " (early)", e.bytes]), ...[...files].map((n) => [n, parts.get(n).bytes])];
    const loose = inPacks.reduce((n, f) => n + (parts.get(f)?.bytes ?? size(`f/${f}.js`)), 0);
    list.push(["packing", size("f/pack-all.js") + size(`f/pack-${page}.js`) - loose]); // what the packs weigh more than their files
    costs[page] = { bytes: list.reduce((n, [, b]) => n + b, 0), files: list.filter(([, b]) => b) };
  }
  return costs;
}

export function checkBudgets(b) {
  const { old, core, theme, early: earlyMax, worker, part } = JSON.parse(fs.readFileSync(path.join(ROOT, "build/budgets.json"), "utf8"));
  const costs = pageCosts(b), over = [], kb = (n) => (n / 1024).toFixed(1).padStart(6);
  const limit = (what, bytes, max) => { if (bytes > max) over.push(`${what}: ${bytes} bytes, limit ${max}`); };
  limit("content/core.js", Buffer.byteLength(b.out.get("content/core.js")), core);
  limit("content/theme.css", Buffer.byteLength(b.out.get("content/theme.css") ?? ""), theme);
  for (const e of b.early) limit(`early script ${e.name}`, e.bytes, b.limits[e.name] ?? earlyMax);
  limit("background.js", Buffer.byteLength(b.out.get("background.js")), worker);
  for (const [name, p] of b.parts) limit(name, p.bytes, b.limits[name] ?? part);
  console.log("page start      new KB  limit   0.8.0");
  for (const [page, c] of Object.entries(costs)) {
    const max = Math.floor((old[page] ?? old.other) / 2);
    console.log(`${page.padEnd(14)} ${kb(c.bytes)} ${kb(max)} ${kb(old[page] ?? old.other)}`);
    if (c.bytes > max) over.push(`${page} page: ${c.bytes} bytes at start, limit ${max} (half of 0.8.0). Biggest: ${c.files.sort((x, y) => y[1] - x[1]).slice(0, 6).map(([n, v]) => `${n} ${v}`).join(", ")}`);
  }
  if (b.sizes) for (const [file, code] of [...b.out].filter(([f]) => /\.js$/.test(f)).sort((x, y) => Buffer.byteLength(y[1]) - Buffer.byteLength(x[1]))) console.log(`${kb(Buffer.byteLength(code))} KB  ${file}`);
  // the same code inside several files: worth its own file when the extra copies weigh something
  const copies = new Map();
  for (const [name, p] of b.parts) for (const [file, bytes] of p.inputs) if (!/\.(feature|shared)\.ts$|(^|\/)src\/core\//.test(file)) copies.set(file, [...(copies.get(file) ?? []), { name, bytes }]);
  const extra = (users) => users.reduce((n, u) => n + u.bytes, 0) - Math.max(...users.map((u) => u.bytes));
  for (const [file, users] of [...copies].sort((x, y) => extra(y[1]) - extra(x[1]))) if (extra(users) > 2048) console.log(`note: ${file} is in ${users.map((u) => u.name).join(", ")}: ${kb(extra(users)).trim()} KB of copies. Name it *.shared.ts to load it once.`);
  if (b.out.size > 950) over.push(`${b.out.size} files: update.py from before 1.1.0 refuses a release of more than 1,000`);
  if (over.length && b.strict) throw new Error("Over budget:\n  " + over.join("\n  "));
  for (const o of over) console.warn("over budget: " + o);
  fs.mkdirSync(b.dir, { recursive: true });
}
