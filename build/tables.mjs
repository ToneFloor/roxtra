// Reads what the areas wrote (settings, features, early scripts, worker parts, pages) and checks it.
import fs from "node:fs";
import path from "node:path";
import { evaluate, rel, sharedName, SRC, tablesPlugin } from "./plugins.mjs";

const walk = (dir) => !fs.existsSync(dir) ? [] : fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]).sort();
const FEATURES = path.join(SRC, "features");

/** ["a.x","a.y","b.z"] to "a:x,y b:z": a third smaller, on every page. */
export function packIds(ids) {
  const groups = new Map();
  for (const id of ids) {
    const m = /^([^.\s,:]+)\.([^\s,:]+)$/.exec(id);
    if (!m) throw new Error(`Setting ${id}: ids look like "area.name"`);
    groups.set(m[1], [...(groups.get(m[1]) ?? []), m[2]]);
  }
  return [...groups].map(([p, names]) => `${p}:${names}`).join(" ");
}

/** { "a.x": 1, "a.y": 2 } as { a: { x: 1, y: 2 } }. */
function byArea(settings) {
  const out = {};
  for (const s of settings) { const dot = s.id.indexOf("."); (out[s.id.slice(0, dot)] ??= {})[s.id.slice(dot + 1)] = s.default; }
  return out;
}
export async function settingsTables() {
  const { SETTINGS, GROUPS, codeOf } = await evaluate(`export { SETTINGS } from "./core/settings/registry"; export { codeOf } from "./core/settings/code"; export { GROUPS } from "./core/settings/types";`);
  const pick = (test, value) => Object.fromEntries(SETTINGS.filter(test).map((s) => [s.id, value(s)]));
  const seen = new Set();
  for (const s of SETTINGS) {
    if (seen.has(s.id)) throw new Error(`Setting ${s.id} is declared twice`);
    seen.add(s.id);
    if (!GROUPS.includes(s.group)) throw new Error(`Setting ${s.id}: unknown group ${s.group}`);
  }
  const codes = (value) => SETTINGS.filter((s) => s.default === value).map((s) => codeOf(s.id)), off = codes(false), both = codes(true).find((c) => off.includes(c));
  if (both) throw new Error(`Settings ${SETTINGS.filter((s) => codeOf(s.id) === both).map((s) => s.id).join(" and ")} share the code ${both}: change the 31 in core/settings/code.ts`);
  return {
    all: SETTINGS, codeOf,
    // VALUES by area, joined when it loads: every page carries this table, and its full ids were a third of it
    "rx:settings": `export const OFF = /* @__PURE__ */ new Set("${off.join("")}".match(/.../g));
      export const VALUES = /* @__PURE__ */ Object.fromEntries(Object.entries(${JSON.stringify(byArea(SETTINGS.filter((s) => typeof s.default !== "boolean")))}).flatMap(([a, o]) => Object.entries(o).map(([b, v]) => [a + "." + b, v])));`,
    "rx:limits": {
      CHOICES: pick((s) => s.choices, (s) => s.choices.map((c) => c.value)), RANGES: pick((s) => s.type === "range", (s) => [s.min, s.max]),
      COLORS: SETTINGS.filter((s) => s.type === "color").map((s) => s.id), ACCOUNT: SETTINGS.filter((s) => s.risk === "acts-on-account").map((s) => s.id),
      RISK: pick((s) => s.risk, (s) => s.risk), SAFETY: pick((s) => s.safety, (s) => s.safety),
      SWITCHES: packIds(SETTINGS.filter((s) => typeof s.default === "boolean").map((s) => s.id)),
    },
  };
}

/** A path glob as a regular expression source. */
const toRegex = (g) => g.replace(/[.+^${}()|[\]\\?]/g, "\\$&").replace(/\*/g, ".*").replace(/#/g, "\\d");
export async function pageTables() {
  const { PAGES } = await evaluate(`export { PAGES } from "./core/pages";`);
  /** Whole path, language allowed in front, one named group per page. */
  const pattern = (names) => `^(?:/[a-z]{2}(?:-[a-z]{2})?)?(?:${names.map((n) => `(?<${n}>${PAGES[n].map(toRegex).join("|")})`).join("|")})$`;
  return { PAGES, pattern };
}

export async function scan(settings, pages) {
  // the UI kit's parts load like any other shared file
  const files = [...walk(FEATURES), ...walk(path.join(SRC, "ui")).filter((f) => f.endsWith(".shared.ts"))], ids = new Set(settings.all.map((s) => s.id)), names = [...Object.keys(pages.PAGES), "other", "create"];
  const nameOf = (file, end) => { const [area, ...rest] = path.relative(FEATURES, file).split(path.sep); return `${area}/${path.basename(rest.at(-1), end)}`; };
  const metas = async (end, key) => {
    const list = files.filter((f) => f.endsWith(end));
    if (!list.length) return [];
    const got = await evaluate(list.map((f, i) => `export { ${key} as m${i} } from ${JSON.stringify("./" + rel(f))};`).join("\n"), SRC, [tablesPlugin({ "rx:settings": settings["rx:settings"] })]);
    return list.map((file, i) => ({ file, name: nameOf(file, end), ...got["m" + i] }));
  };
  const bad = (f, why) => { throw new Error(`${rel(f.file)}: ${why}`); };
  const checkPages = (f) => { if (f.pages !== "*" && (!Array.isArray(f.pages) || !f.pages.length || f.pages.some((p) => !names.includes(p)))) bad(f, `pages must be "*" or some of: ${names.join(", ")}`); };
  const checkOn = (f, on) => {
    if (typeof on === "string") { if (!ids.has(on)) bad(f, `unknown setting ${on}`); }
    else if (on?.all || on?.any) (on.all ?? on.any).forEach((x) => checkOn(f, x));
    else if (!ids.has(on?.id) || on.not === undefined) bad(f, "on must be a setting id, { id, not }, { all: [...] } or { any: [...] }");
  };
  const features = await metas(".feature.ts", "feature"), seen = new Set();
  for (const f of features) {
    if (seen.has(f.name)) bad(f, `the name ${f.name} is used twice`);
    seen.add(f.name);
    checkPages(f);
    if (f.on !== "always") checkOn(f, f.on);
    const w = f.when, key = typeof w === "object" && w ? Object.keys(w)[0] : null;
    if (!(["now", "dom", "idle"].includes(w) || (["appears", "near", "hover", "message"].includes(key) && typeof w[key] === "string"))) bad(f, "unknown when");
    if (f.slot && !(typeof f.slot.at === "string" && ["before", "after", "first", "last"].includes(f.slot.where) && (f.slot.height > 0 || typeof f.slot.height === "string"))) bad(f, "slot needs at, where and height");
  }
  const early = await metas(".early.ts", "early");
  for (const e of early) {
    checkPages(e);
    if (e.pages !== "*" && e.pages.some((p) => !pages.PAGES[p])) bad(e, `an early script cannot run on "other" or "create"`);
  }
  const area = (f) => path.relative(FEATURES, f).split(path.sep)[0];
  return {
    features, early,
    shared: files.filter((f) => sharedName(f)),
    workers: files.filter((f) => path.basename(f) === "worker.ts" && path.dirname(path.dirname(f)) === FEATURES),
    pages: files.filter((f) => /[\\/]pages[\\/][^\\/]+\.html$/.test(f)).map((html) => ({ html, name: path.basename(html, ".html"), area: area(html) })),
    publics: [...new Set(files.map(area))].map((a) => path.join(FEATURES, a, "public")).filter((d) => fs.existsSync(d)),
    limits: Object.assign({}, ...files.filter((f) => path.basename(f) === "budgets.json" && path.dirname(path.dirname(f)) === FEATURES).map((f) => JSON.parse(fs.readFileSync(f, "utf8")))),
    hooks: files.filter((f) => path.basename(f) === "build.mjs" && path.dirname(path.dirname(f)) === FEATURES),
  };
}
