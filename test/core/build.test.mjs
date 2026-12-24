// The build's own rules, on a copy of src with small extra areas. What breaks: code that is off gets loaded, an area reaches into another,
// a release that tests can look into, or a part that is never found.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { after, test } from "node:test";
import { copyCore, load } from "../kit.mjs";
import { isOnByDefault, wakers } from "../../build/budget.mjs";
import { packMatches } from "../../build/packs.mjs";
import { pageTables } from "../../build/tables.mjs";

const F = `f${JSON.parse(fs.readFileSync("package.json", "utf8")).version}`; // where the build puts f/
const root = fs.mkdtempSync(path.join(os.tmpdir(), "rx-build-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
/** files: { "features/zz/a.feature.ts": code }. Gives { ok, text, read(file), has(file) }. */
async function build(files, ...args) {
  const dir = path.join(root, String(n++)), src = path.join(dir, "src"), out = path.join(dir, "out");
  copyCore(src);
  for (const [f, code] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(src, f)), { recursive: true }); fs.writeFileSync(path.join(src, f), code); }
  return new Promise((done) => execFile(process.execPath, ["build.mjs", ...args], { env: { ...process.env, RX_SRC: src, RX_OUT: out } }, (e, so, se) =>
    done({ ok: !e, text: so + se, read: (f) => fs.readFileSync(path.join(out, f), "utf8"), has: (f) => fs.existsSync(path.join(out, f)) })));
}
const feature = (body, imports = "") => `import type { Feature, Start } from "../../core";\n${imports}\nexport const feature: Feature = { on: "games.badges", pages: ["game"], when: "idle" };\nexport const start: Start = async (ctx) => { ${body} };`;

const good = build({
  "features/zz/a.feature.ts": feature(`ctx.on(document, "click", async () => { const m = await import("./big"); m.open(shared()); }); hello(); void read; void setting("games.badges");`, `import { shared } from "./s.shared";\nimport { hello } from "../yy/public";\nimport { read } from "../../core/net";\nimport { setting } from "../../core";`),
  "features/zz/s.shared.ts": `export const shared = () => "SHARED_CODE";`,
  "features/zz/big.ts": `import { shared } from "./s.shared"; import { number } from "../../core/format"; export const open = (x: string) => document.title = x + "BIG_CODE" + shared() + number(1);`,
  "features/yy/public.ts": `export const hello = () => console.log("HELLO_CODE"); export const other = () => import("./later"); export const plain = "PLAIN";`,
  "features/yy/later.ts": `import { mount, button } from "../../ui"; export const later = () => [mount, button, "LATER_CODE", import("../zz/public")];`, // a circle through import() is fine
  "features/zz/public.ts": `import { hello } from "../yy/public"; export const zz = () => hello();`,
  "features/zz/worker.ts": `import { answer, message, read, type WorkerModule } from "../../core/worker"; import { rule } from "./rule"; import { plain } from "../yy/public";\nexport const worker: WorkerModule = { on: [answer(message("zz", { from: "any", input: () => undefined }), async () => (await import("./heavy")).run(rule + plain))] }; void read;`,
  "features/zz/heavy.ts": `import { read, updateFor } from "../../core/worker"; import { person } from "../../core/lookups"; export const run = async (x: string) => ["HEAVY_CODE", x, read, updateFor, person, (await import("./heavier")).more];`,
  "features/zz/heavier.ts": `export const more = "HEAVIER_CODE";`, "features/zz/rule.ts": `export const rule = "RULE";`,
}, "--test");

test("each piece of code is in its own file, once, and is loaded with what it needs", async () => {
  const b = await good;
  assert.ok(b.ok, b.text);
  const files = ["chrome/content/core.js", ...["zz-a", "zz-s", "zz-big", "yy-public", "yy-later"].map((f) => `chrome/${F}/${f}.js`), "chrome/background.js", "chrome/w/zz-heavy.js", "chrome/w/zz-heavier.js"];
  for (const [mark, at] of [["SHARED_CODE", 2], ["BIG_CODE", 3], ["HELLO_CODE", 4], ["LATER_CODE", 5], ["HEAVY_CODE", 7], ["HEAVIER_CODE", 8]]) assert.deepEqual(files.filter((f) => b.read(f).includes(mark)), [files[at]], mark);
  assert.ok(b.read(files[1]).includes(`__rx.load("zz/big",["zz/s","format"])`) || b.read(files[1]).includes(`__rx.load("zz/big",["format","zz/s"])`), b.read(files[1]));
  assert.match(b.read(`chrome/${F}/yy-later.js`), /__rx\.load\("zz\/public",\["yy\/public"\]\)/);
  const row = (0, eval)(/ROWS:(.*)\}\);/.exec(b.read(`chrome/${F}/page-game.js`))[1]).find((r) => r[0] === "zz/a");
  assert.deepEqual(row[4].sort(), ["net", "yy/public", "zz/s"]);
  assert.ok(files.every((f) => !b.read(f).includes("rx-part:")));
  assert.ok(b.read(files[6]).includes("PLAIN") && !b.has("chrome/w/yy-later.js"), "page code loaded by a public.ts function the worker does not use stays out of it");
  assert.ok(b.read(files[6]).includes(`__rxPart("zz/heavy")`) && b.read(files[7]).includes(`__rxPart("zz/heavier")`) && b.read(files[7]).startsWith(`__rxPut("zz/heavy",`));
  assert.match(b.read(files[6]), /\["zz\/heavier","zz\/heavy"\]/);
  for (const f of [...files.filter((f) => /core\.js|background|\/w\//.test(f)), `chrome/${F}/pack-all.js`, `chrome/${F}/pack-game.js`]) new vm.Script(b.read(f), { filename: f }); // a browser says nothing about a worker part it can't read
  assert.equal(b.read(files[7]).includes("x-csrf-token"), false, "a part uses the worker's request layer, not a second one");
  assert.deepEqual(JSON.parse(b.read("firefox/manifest.json")).background.scripts, ["background.js", "w/zz-heavier.js", "w/zz-heavy.js"]);
  assert.equal(JSON.parse(b.read("chrome/manifest.json")).web_accessible_resources.some((r) => r.resources.some((x) => x.startsWith("w/"))), false, "web pages can't see worker files");
});

test("a test build is marked, a release build has none of it", async () => {
  const [t, r, bad] = await Promise.all([good, build({}, "chrome"), build({ "features/zz/a.feature.ts": feature(`console.log("rx-test-build");`) }, "chrome")]);
  assert.match(t.read("chrome/content/core.js"), /rx-test-build/); assert.match(t.read("chrome/background.js"), /__rxPing/);
  assert.ok(r.ok, r.text);
  for (const f of ["chrome/content/core.js", "chrome/background.js"]) assert.doesNotMatch(r.read(f), /rx-test-build|__rxPing/);
  assert.ok(!bad.ok && /test code in a release/.test(bad.text));
});

test("a public.ts with page code in it is fine for the worker as long as that part is not used; an area sets its own limits", async () => {
  const b = await build({ "features/zz/worker.ts": `import { rule } from "../yy/public"; export const worker = { top() { console.log(rule); } };`,
    "features/yy/public.ts": `import { h } from "../../core"; import { button } from "../../ui"; export const rule = "RULE"; export const draw = () => [h("p"), button];`,
    "features/zz/a.early.ts": `export const early = { pages: ["game"], world: "MAIN" }; export function run() { console.log(${JSON.stringify("y".repeat(3000))}); }`, "features/zz/budgets.json": `{ "zz/a": 4000 }` }, "chrome", "--sizes");
  assert.ok(b.ok, b.text);
  assert.ok(b.read("chrome/background.js").includes("RULE") && !b.read("chrome/background.js").includes("attachShadow"));
  assert.match(b.text, /KB  content\/early-zz-a\.js/);
});

test("what the build refuses, with words that say what to do", async () => {
  const a = "features/zz/a.feature.ts", cases = [
    [{ [a]: feature("x();", `import { x } from "../yy/inside";`), "features/yy/inside.ts": "export const x = () => {};" }, /may import only features\/yy\/public\.ts/],
    [{ [a]: feature("x();", `import { x } from "../yy/in.shared";`), "features/yy/in.shared.ts": "export const x = () => {};" }, /may import only features\/yy\/public\.ts/],
    [{ "features/zz/worker.ts": `import { x } from "../yy/inside"; export const worker = { top() { x(); } };`, "features/yy/inside.ts": "export const x = () => {};" }, /may import only features\/yy\/public\.ts/],
    [{ [a]: feature("await import(\"../yy/inside\");"), "features/yy/inside.ts": "export const x = 1;" }, /may import only features\/yy\/public\.ts/],
    [{ [a]: feature("x();", `import { x } from "../yy/public";`), "features/yy/public.ts": `import { y } from "../xx/public"; export const x = () => y;`, "features/xx/public.ts": `import { x } from "../yy/public"; export const y = () => x;` }, /Circle/],
    [{ [a]: feature("void setting;", `import { setting } from "../../core/settings/store";`) }, /Import "core"/],
    [{ "features/zz/worker.ts": `import { h } from "../../core"; export const worker = { top() { h("p"); } };` }, /worker has no page.*core\/dom\.ts.*features\/zz\/worker\.ts/s],
    [{ "features/zz/worker.ts": `import { draw } from "../yy/public"; export const worker = { top() { draw(); } };`, "features/yy/public.ts": `import { h } from "../../core"; export const draw = () => h("p");` }, /worker has no page/],
    [{ "features/zz/a.early.ts": `export const early = { pages: ["game"], world: "MAIN" }; export function run() { console.log(${JSON.stringify("y".repeat(3000))}); }` }, /early script zz\/a: \d+ bytes, limit 2048/],
    [{ [a]: feature("x();", `import { x } from "../yy/public";`), "features/yy/public.ts": `console.log("runs"); export const x = () => {};` }, /runs code when it is imported/],
    [{ [a]: feature(`console.log(${JSON.stringify("x".repeat(100_000))});`) }, /Over budget/],
  ];
  const all = await Promise.all(cases.map(([files]) => build(files, "chrome")));
  for (const [i, b] of all.entries()) { assert.ok(!b.ok, `case ${i} was accepted`); assert.match(b.text, cases[i][1]); }
});

test("packs: what starts by itself with default settings, each file once a page, and the browser puts them where they belong", async () => {
  const one = (pages, when, on = '"always"', imports = "", body = "") => `import type { Feature, Start } from "../../core"; import { both } from "../yy/public"; ${imports}
export const feature: Feature = { on: ${on}, pages: ${pages}, when: ${when} }; export const start: Start = () => { both(); ${body} };`;
  const b = await build({
    "features/yy/public.ts": `export const both = () => console.log("BOTH_CODE");`, "features/zz/own.shared.ts": `export const own = () => console.log("OWN_CODE");`,
    "features/zz/all.feature.ts": one('"*"', '"now"'), "features/zz/game.feature.ts": one('["game", "item"]', '{ appears: "#x" }', undefined, `import { own } from "./own.shared";`, "own();"),
    "features/zz/near.feature.ts": one('["game"]', '{ near: "#x" }', undefined, `import { late } from "./late.shared"; import { own } from "./own.shared";`, "own(); late();"), "features/zz/late.shared.ts": `export const late = () => console.log("LATE_CODE");`,
    "features/zz/hover.feature.ts": one('["game"]', '{ hover: "#x" }'), "features/zz/off.feature.ts": one('["game"]', '"now"', '{ id: "games.badges", not: true }'),
  }, "--test");
  assert.ok(b.ok, b.text);
  const pack = (name) => { let got; new Function("__rx", b.read(`chrome/${F}/pack-${name}.js`))({ pack: (n, files, near = []) => { got = [n, Object.keys(files), near]; } }); return got; };
  assert.deepEqual(pack("all"), ["all", ["page-all", "yy/public", "zz/all"], []]);
  assert.deepEqual(pack("game"), ["game", ["page-game", "zz/own", "zz/game"], ["zz/near"]]);
  const list = (name) => new Function(b.read(`chrome/${F}/${name}.js`).replace("export default", "return"))()();
  const names = (f) => list(f).ROWS.map((r) => r[0]).filter((n) => n.startsWith("zz/")); // foundation's own feature is in every build
  assert.deepEqual([names("page-game"), names("later-game")], [["zz/game", "zz/hover", "zz/near"], ["zz/off"]]);
  assert.ok(pack("later-game")[1].includes("later-game") && pack("later-game")[1].includes("zz/off"), "a theme comes in one fetch with its list");
  assert.ok(list("page-game").LATER.match(/.../g).includes((await load("core/settings/code.ts")).codeOf("games.badges")));
  assert.deepEqual([...list("page-game").ROWS, ...list("later-game").ROWS].filter((r) => String(r[2]) !== "game"), [], "a list names its own page only");
  assert.deepEqual([b.has(`chrome/${F}/later-all.js`), list("page-all").LATER], [false, undefined]);
  assert.deepEqual(pack("game-near"), ["game-near", ["zz/late", "zz/near"], []], "fetched by the first feature whose place is near");
  for (const f of ["yy-public", "zz-all", "zz-own", "zz-game", "zz-hover", "zz-off", "page-game"]) assert.ok(b.has(`chrome/${F}/${f}.js`), `${f} is there on its own too`);
  for (const t of ["chrome", "firefox"]) {
    const scripts = JSON.parse(b.read(`${t}/manifest.json`)).content_scripts, at = (f) => scripts.findIndex((c) => c.js.includes(f));
    assert.deepEqual(scripts[0].js, ["content/core.js", `${F}/pack-all.js`]);
    assert.ok(at(`${F}/pack-game.js`) > 0 && scripts[at(`${F}/pack-game.js`)].run_at === "document_start" && scripts[at(`${F}/pack-game.js`)].matches.includes("https://www.roblox.com/games/*"));
  }
});

// Breaks if a feature can be on while its page never fetched the list it is in: tried with every mix of values.
test("the settings that fetch the second list: no `on` can come true without one of them", () => {
  const defaults = { t: true, u: true, f: false, g: false, c: "off", n: 100 }, other = { t: false, u: false, f: true, g: true, c: "x", n: 5 }, ids = Object.keys(defaults);
  const leaf = [...ids, { id: "t", not: true }, { id: "f", not: false }, { id: "c", not: "off" }, { id: "n", not: 100 }];
  const pairs = leaf.flatMap((a) => leaf.flatMap((b) => [{ all: [a, b] }, { any: [a, b] }])), every = [...leaf, ...pairs, ...pairs.flatMap((p) => ["f", "t"].flatMap((x) => [{ all: [x, p] }, { any: [x, p] }]))];
  let tried = 0;
  for (const on of every) if (!isOnByDefault(on, defaults)) {
    const wake = wakers(on, defaults);
    for (let mix = 0; mix < 2 ** ids.length; mix++) {
      const now = Object.fromEntries(ids.map((id, i) => [id, (mix >> i) & 1 ? other[id] : defaults[id]]));
      if (isOnByDefault(on, now)) { tried++; assert.ok(wake.some((id) => now[id] !== defaults[id]), JSON.stringify({ on, now, wake })); }
    }
  }
  assert.ok(tried > 1000);
  assert.deepEqual([wakers({ all: ["t", "f"] }, defaults), wakers({ any: ["f", "g"] }, defaults), wakers({ id: "c", not: "off" }, defaults)], [["f"], ["f", "g"], ["c"]]);
});

test("a page's pack comes to its own addresses, in every language, and the list of items is not an item", async () => {
  const { PAGES } = await pageTables();
  const packsAt = (url) => Object.keys(PAGES).filter((p) => packMatches(PAGES[p]).some((m) => new RegExp("^" + m.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test("https://www.roblox.com" + url)));
  for (const [url, want] of [["/games/1818/x", "game"], ["/de/games/1818/x", "game"], ["/catalog?Category=1", "catalog"], ["/catalog", "catalog"], ["/pt-br/catalog?a=1", "catalog"], ["/catalog/123/x", "item"], ["/users/1/profile", "profile"],
    ["/users/1/friends", "friends"], ["/users/friends#!/x", "friends"], ["/users/1/inventory/", "inventory"], ["/home", "home"], ["/communities/7/x", "communities"], ["/charts?x=1", "charts"], ["/my/avatar", "avatar"], ["/bundles/5/x", "bundle"]]) assert.deepEqual(packsAt(url), [want], url);
});
