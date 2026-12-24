// The life of a feature on a page. Each test names what breaks for the user if it fails.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, load } from "../kit.mjs";

const CODE = `export { createRuntime, motion } from "./core/runtime"; export { settingsReady, setting } from "./core/settings/store";
export { readPage } from "./core/pages"; export * as dom from "./core/dom";`;
let page, chrome, core, loads, started, stopped;
const save = (patch) => chrome.storage.local.set({ "roxtra.settings": { ...chrome.storage.local.data["roxtra.settings"], ...patch } });

/** rows: { name: [on, pages, when, start(ctx)?, slot?] } */
async function boot(rows, { path = "/games/1818/Crossroads", stored = {} } = {}) {
  page = fakePage("https://www.roblox.com" + path); chrome = fakeChrome({ local: { "roxtra.settings": stored } });
  core = await load(null, { code: CODE }); loads = []; started = []; stopped = [];
  const all = Object.entries(rows).map(([name, [on, pages, when, , slot]]) => [name, on, pages, when, [], ...(slot ? [slot] : [])]);
  const rt = core.createRuntime({
    rowsFor: async (p) => all.filter((r) => r[2] !== "*" && r[2].includes(p)), page: () => core.readPage(location),
    bring: async (file) => { loads.push(file); return () => ({ start: (ctx) => { started.push(`${file} ${ctx.page.name}:${ctx.page.id}`); ctx.undo(() => stopped.push(file)); return rows[file][3]?.(ctx); } }); },
  });
  await core.settingsReady();
  rt.start(all.filter((r) => r[2] === "*" || r[2].includes(core.readPage(location).name)));
  await page.calm();
  return rt;
}

test("pages: language prefixes, /my, item against list, and lookalikes", async () => {
  core = await load(null, { code: CODE });
  const at = (u) => { const p = core.readPage(new URL(u, "https://www.roblox.com")); return `${p.name}:${p.id}:${p.path}`; };
  for (const [url, want] of [
    ["/games/1818/Classic", "game:1818:/games/1818/Classic"], ["/de/games/1818", "game:1818:/games/1818"], ["/pt-br/home", "home:null:/home"], ["/my/avatar", "avatar:null:/my/avatar"], ["/fr/my/avatar", "avatar:null:/my/avatar"],
    ["/catalog/123/x?a=/catalog", "item:123:/catalog/123/x"], ["/users/friends", "friends:null:/users/friends"], ["/users/7/friends", "friends:7:/users/7/friends"], ["/my/trades", "trades:null:/my/trades"], ["/catalog?Keyword=/catalog/1", "catalog:null:/catalog"], ["/catalog/", "catalog:null:/catalog/"], ["/users/156/profile", "profile:156:/users/156/profile"],
    ["/users/friends", "friends:null:/users/friends"], ["/users/1/friends", "friends:1:/users/1/friends"], ["/communities/7/a", "communities:7:/communities/7/a"], ["/upgrades/robux", "other:null:/upgrades/robux"], ["/", "other:null:/"],
    ["/plus", "plus:null:/plus"], ["/de/plus", "plus:null:/plus"], ["/Plus/", "plus:null:/Plus/"], ["/plus/manage", "plus:null:/plus/manage"], ["/plus-x", "other:null:/plus-x"], ["/x/plus", "other:null:/x/plus"],
    ["/users/1/trade", "tradeWith:1:/users/1/trade"], ["/fr/users/1/trade", "tradeWith:1:/users/1/trade"], ["/pt-br/users/1/trade/", "tradeWith:1:/users/1/trade/"], ["/users/1/trades", "other:1:/users/1/trades"], ["/users/1/trade-x", "other:1:/users/1/trade-x"], ["/users/1/profile/trade", "profile:1:/users/1/profile/trade"], ["/trades", "trades:null:/trades"],
    ["https://create.roblox.com/store/asset/5/x", "create:5:/store/asset/5/x"],
  ]) assert.equal(at(url), want, url);
});

test("a feature that is off, or for another page, is never loaded", async () => {
  await boot({ a: ["games.badges", ["game"], "now"], b: ["games.updatedAgo", ["game"], "now"], c: ["games.updatedAgo", ["home"], "now"], d: ["games.updatedAgo", "*", "idle"] }, { stored: { "games.badges": false } });
  assert.deepEqual(loads.sort(), ["b", "d"]);
});

test("switching live starts and stops it, with everything undone, and a quick double switch runs it once", async () => {
  let clicks = 0, ticks = 0, seen = 0;
  await boot({ a: ["games.badges", ["game"], "now", (ctx) => {
    ctx.on(document, "click", () => clicks++); ctx.every(5, () => ticks++); ctx.each(".card", () => { seen++; return () => stopped.push("card"); });
    ctx.place(page.el("div", { id: "ours" }), { at: "#host" }); ctx.style(".x{}");
  }] }, { stored: { "games.badges": false } });
  page.body.append(page.el("div", { id: "host" }), page.el("div", { class: "card" }));
  assert.deepEqual(loads, []);
  await save({ "games.badges": true }); await page.calm();
  page.body.dispatchEvent(new Event("click"));
  assert.deepEqual([started.length, clicks, seen, !!document.querySelector("#ours"), page.head.children.length], [1, 1, 1, true, 1]);
  for (const end = Date.now() + 5000; !ticks && Date.now() < end;) await page.calm(); // a busy computer
  assert.ok(ticks > 0);
  await save({ "games.badges": false }); await page.calm();
  const before = ticks;
  page.body.dispatchEvent(new Event("click")); page.body.append(page.el("div", { class: "card" })); await page.calm();
  assert.deepEqual([clicks, ticks, seen, document.querySelector("#ours"), page.head.children.length, stopped.sort().join()], [1, before, 1, null, 0, "a,card"]);
  assert.equal(page.stats.observers, 0, "nobody waits: the page is not watched");
  await save({ "games.badges": true }); await save({ "games.badges": false }); await save({ "games.badges": true }); await page.calm();
  assert.equal(started.length, 2);
  await save({ "games.badges": false }); // its timer would keep this file running for ever
});

test("waiting for an element: what comes is found at once, a class set later soon after, and a growing page is not searched in every frame", async () => {
  await boot({});
  const { signal } = new AbortController(), ask = document.querySelector.bind(document), hits = [], old = page.el("div");
  for (const sel of [".later", ".new"]) void core.dom.find(sel, 1e6, signal).then(() => hits.push(sel));
  let whole = 0; const from = Date.now();
  document.querySelector = (sel) => { if (sel === ".later") whole++; return ask(sel); };
  page.body.append(old);
  for (let i = 0; i < 8; i++) { page.body.append(page.el("p")); await page.calm(5); }
  assert.ok(whole <= 2 + (Date.now() - from) / 250, `${whole} whole searches`);
  old.attrs.set("class", "later"); page.body.append(page.el("p")); // nothing else changes after this
  for (const end = Date.now() + 5000; !hits.length && Date.now() < end;) await page.calm();
  assert.deepEqual(hits, [".later"]);
  page.body.append(page.el("div", { class: "new" })); await page.calm();
  assert.deepEqual(hits, [".later", ".new"]);
});

test("a start that got no answer runs again later, one that got a clear no does not", async (t) => {
  const real = globalThis.setTimeout; t.after(() => { globalThis.setTimeout = real; });
  globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 15_000 ? 5 : ms, ...a);
  let left = 1;
  await boot({ a: ["peek.enabled", "*", "now", () => { if (left--) throw Object.assign(new Error("no answer"), { status: 0 }); }], b: ["peek.enabled", "*", "now", () => { throw Object.assign(new Error("not found"), { status: 404 }); }] });
  await page.calm(60);
  assert.deepEqual([started.filter((s) => s[0] === "a").length, started.filter((s) => s[0] === "b").length, stopped.join()], [2, 1, "a"]);
});

test("a part that got no answer is asked again while its feature runs, a clear no is not", async (t) => {
  const real = globalThis.setTimeout; t.after(() => { globalThis.setTimeout = real; });
  globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 15_000 || ms === 60_000 ? 5 : ms, ...a);
  const n = { lost: 0, no: 0, gone: 0 }, fail = (key, status) => async () => { n[key]++; throw Object.assign(new Error(key), { name: "ApiError", status }); };
  await boot({ a: ["peek.enabled", "*", "now", (ctx) => { void ctx.again(fail("lost", 0)); void ctx.again(fail("no", 403)); }], b: ["games.badges", "*", "now", (ctx) => void ctx.again(async () => { await save({ "games.badges": false }); return fail("gone", 500)(); })] });
  await page.calm(60);
  assert.deepEqual(n, { lost: 3, no: 1, gone: 1 }, "a feature that stopped asks nothing");
});

// Fails if a part that Roblox did not answer for stays away until a reload.
test("what was given up comes back when the user returns to the tab", async (t) => {
  const real = globalThis.setTimeout, now = Date.now; t.after(() => { globalThis.setTimeout = real; Date.now = now; });
  globalThis.setTimeout = (f, ms, ...a) => real(f, ms > 10_000 ? 5 : ms, ...a);
  let up = false, parts = 0;
  const lost = () => { if (!up) throw Object.assign(new Error("no answer"), { status: 0 }); };
  await boot({ a: ["peek.enabled", "*", "now", lost], b: ["peek.enabled", "*", "now", (ctx) => void ctx.again(async () => { parts++; lost(); })] });
  await page.calm(80);
  assert.deepEqual([started.filter((s) => s[0] === "a").length, parts], [3, 3]);
  const back = async () => { page.leave(); page.come(); await page.calm(80); };
  await back(); assert.equal(parts, 3, "not at once");
  up = true; Date.now = () => now() + 61_000; await page.calm(80); // back early, and here since then
  assert.deepEqual([started.filter((s) => s[0] === "a").length, parts], [4, 4]);
  Date.now = () => now() + 200_000; await back(); assert.equal(parts, 4, "it worked: over");
});

// Fails if what changed elsewhere during the pause stays unseen until the next return.
test("a return before the pause is over counts when it is over, once", async () => {
  let n = 0;
  await boot({ a: ["peek.enabled", "*", "now", (ctx) => ctx.back(400, () => { n++; })] });
  page.leave(); page.come(); assert.equal(n, 0, "not at once"); await page.calm(600); assert.equal(n, 1);
  // one return is two events, the second one can come seconds later. Breaks if it plans another look: every return would ask Roblox twice
  const now = Date.now; Date.now = () => now() + 5000;
  page.leave(); page.show(true); assert.equal(n, 2); await page.calm(50); window.dispatchEvent(new Event("focus")); await page.calm(600); assert.equal(n, 2);
  page.leave(); page.come(); assert.equal(n, 3, "really away again"); Date.now = now;
});

test("a list of features that did not come is asked again, and its features then start", async () => { // breaks if: one lost file costs a page all its features until a reload
  page = fakePage("https://www.roblox.com/games/1818/Crossroads"); chrome = fakeChrome({ local: {} }); core = await load(null, { code: CODE }); started = [];
  let list = [];
  const rt = core.createRuntime({ rowsFor: async () => list, page: () => core.readPage(location), bring: async (file) => () => ({ start: () => { started.push(file); } }) });
  await core.settingsReady(); await rt.start(list); await page.calm(); assert.deepEqual(started, []);
  list = [["a", "games.badges", ["game"], "now", []]]; await rt.more(); await page.calm(); assert.deepEqual(started, ["a"]);
});

test("another setting of a running feature reaches it without a restart", async () => {
  const got = [];
  await boot({ a: ["peek.enabled", "*", "now", (ctx) => ctx.watch(["peek.delay"], () => got.push(ctx.get("peek.delay")))] });
  await save({ "peek.delay": 600 }); await save({ "peek.groups": false }); await page.calm();
  assert.deepEqual([got, started.length], [[600], 1]);
});

test("in-page navigation: page features restart after Roblox drew, features for every page stay, tabs only report the address", async () => {
  const urls = [];
  await boot({ a: ["games.badges", ["game"], "now", (ctx) => { ctx.url((u) => urls.push(u.hash)); void ctx.find(".never").then((x) => urls.push(x)); }], all: ["games.badges", "*", "now"], h: ["games.badges", ["home"], "now"] });
  page.go("/games/1818/Crossroads#!/store"); await page.calm();
  assert.deepEqual([urls, started.length], [["#!/store"], 2]);
  const old = page.el("i"); page.body.append(old); await page.calm();
  page.go("/games/99/Other"); old.remove();
  assert.deepEqual([stopped, started.length], [["a"], 2], "stopped at once, and not started on the old page's elements");
  await new Promise((r) => setTimeout(r, 60)); assert.equal(started.length, 2, "something that goes away is not the new page");
  page.body.append(page.el("main")); await page.calm();
  assert.deepEqual(started.slice(2), ["a game:99"]);
  page.go("/home"); page.body.append(page.el("main")); await page.calm();
  assert.deepEqual([started.at(-1), stopped], ["h home:null", ["a", "a"]]);
  assert.deepEqual(urls.filter((u) => u === null), [null, null], "a wait ends with null when its feature stops");
});

test("moments: near, hover and appears load nothing before; appears waits until the tab is shown", async () => {
  let hovered = null;
  await boot({ n: ["games.badges", ["game"], { near: "#n" }, (ctx) => assert.equal(ctx.hit.id, "n")], h: ["games.badges", ["game"], { hover: ".link" }, (ctx) => { hovered = ctx.hit; }], p: ["games.badges", ["game"], { appears: "#p" }] });
  assert.deepEqual(loads, []);
  const n = page.el("div", { id: "n" }), link = page.el("a", { class: "link" }, page.el("span"));
  page.body.append(n, link); await page.calm();
  assert.deepEqual(loads, []);
  page.scrollTo(n); await page.calm(); assert.deepEqual(loads, ["n"]);
  const next = page.el("a", { class: "link" }); page.body.append(next);
  link.children[0].dispatchEvent(new Event("pointerover")); next.dispatchEvent(new Event("pointerover")); await page.calm(); assert.deepEqual(started.at(-1), "h game:1818");
  assert.equal(hovered, next, "the pointer went on while the file loaded: the last one counts");
  page.show(false); page.body.append(page.el("i", { id: "p" })); await page.calm(); assert.equal(loads.length, 2);
  page.show(true); await page.calm(); assert.deepEqual(loads, ["n", "h", "p"]);
});

test("near: any card will do, also after Roblox replaced the first one before anybody scrolled to it", async () => {
  await boot({ n: ["games.badges", ["game"], { near: ".card" }, (ctx) => assert.equal(ctx.hit.id, "later")] });
  const [first, later] = ["first", "later"].map((id) => page.el("div", { id, class: "card" }));
  page.body.append(first); await page.calm(); assert.deepEqual(loads, []);
  first.remove(); page.body.append(later); await page.calm(); assert.deepEqual(loads, [], "not near the screen yet");
  page.scrollTo(later); await page.calm(); assert.deepEqual(loads, ["n"]);
  page.scrollTo(later); await page.calm(); assert.deepEqual(loads, ["n"], "once");
});

test("reserved space is there before the feature, is filled by it, survives a redraw, and goes when there is nothing to show", async () => {
  const slot = { at: "#head", where: "after", height: 48 };
  let go; const gate = new Promise((r) => { go = r; });
  await boot({ a: ["games.badges", ["game"], "now", async (ctx) => { await gate; ctx.slot.append(page.el("b")); }, slot], empty: ["games.updatedAgo", ["game"], "now", async () => { await gate; }, slot] });
  const main = page.el("main", {}, page.el("div", { id: "head" }));
  page.body.append(main); await page.calm();
  const box = document.querySelector("[data-rx-slot=a]");
  assert.equal(box.style.minHeight, "48px");
  assert.equal(main.children.length, 3);
  go(); await page.calm();
  assert.deepEqual([box.children.length, document.querySelector("[data-rx-slot=empty]")], [1, null]);
  main.remove(); page.body.append(page.el("main", {}, page.el("div", { id: "head" }))); await page.calm();
  assert.equal(document.querySelector("[data-rx-slot=a]"), box, "Roblox redrew: our box is back");
  await save({ "games.badges": false }); await page.calm();
  assert.equal(document.querySelector("[data-rx-slot=a]"), null);
});

test("a page that arrives in pieces: what we put last ends up last, in our order, and later additions of Roblox stay behind it", async () => { // breaks if Details stands above the game's title on a slow connection
  let ctx; await boot({ a: ["games.badges", ["game"], "now", (c) => { ctx = c; }] });
  const box = page.el("section", {}), add = (id) => page.el("div", { id }), ids = () => [...box.children].map((e) => e.id).join(); page.body.append(box);
  Object.defineProperty(document, "readyState", { value: "loading", configurable: true });
  ctx.place(add("one"), { at: "section", where: "last" }); box.append(add("title")); ctx.place(add("two"), { at: "section", where: "last" }); await page.calm();
  assert.equal(ids(), "title,one,two");
  box.append(add("creator")); Object.defineProperty(document, "readyState", { value: "complete", configurable: true }); await page.calm();
  assert.equal(ids(), "title,creator,one,two");
  box.append(add("late")); await page.calm(); assert.equal(ids(), "title,creator,one,two,late");
});

// Breaks if the pause counts from the feature's start: on a slow computer ours then stands alone at the top and jumps away; or if a part that Roblox never draws keeps ours hidden for good.
test("unseen while Roblox draws: the rule stays until some time after the page has loaded", async () => {
  await boot({}); const { unseen } = await load("core/loaded.ts"), timers = []; let loaded, text;
  const ctx = { style: (t) => { text = t; return (t2) => { text = t2; }; }, after: (ms, run) => { timers.push([ms, run]); }, on: (at, type, run) => { assert.equal(at === window && type, "load"); loaded = run; } };
  Object.defineProperty(document, "readyState", { value: "interactive", configurable: true }); unseen(ctx, "#a>#b", 3000);
  let took = 900, late = 0; const { getEntriesByType: entries, now } = performance; performance.getEntriesByType = () => [{ loadEventStart: took }]; performance.now = () => took + late;
  assert.deepEqual([text, timers.map(([ms]) => ms)], ["#a>#b{visibility:hidden}", [30_000]]); loaded(); await null; assert.deepEqual([text, timers[1][0]], ["#a>#b{visibility:hidden}", 3000]);
  timers[0][1](); await null; assert.equal(timers.length, 2, "one clock"); timers[1][1](); assert.equal(text, "");
  timers.length = 0; took = 0; late = 30_000; unseen(ctx, "#a>#b", 3000); timers.pop()[1](); await null; assert.equal(timers.pop()[0], 3000, "a load that never ends");
  Object.defineProperty(document, "readyState", { value: "complete", configurable: true });
  for (const [ms, since, wait] of [[900, 0, 3000], [3000, 0, 3000], [6000, 0, 9000], [40_000, 0, 23_000], [6000, 4000, 5000], [40_000, 60_000, 3000]]) {
    took = ms; late = since; const show = unseen(ctx, "#a>#b", 3000); await null; assert.equal(timers.pop()[0], wait, `loaded in ${ms} ms, started ${since} ms later`); show(); assert.equal(text, "", "ended sooner");
  }
  Object.assign(performance, { getEntriesByType: entries, now });
});

test("an element taken away with the exit animation shows again when it is placed again", async () => {
  let ctx; const one = page.el("div", { id: "again" }), at = { at: "body", where: "last" };
  await boot({ a: ["games.badges", ["game"], "now", (c) => { ctx = c; }] });
  core.motion.leave = async (el) => { el.hidden = true; };
  await ctx.place(one, at)(); assert.equal(one.isConnected, false);
  ctx.place(one, at); assert.deepEqual([one.isConnected, one.hidden, one.inert], [true, false, false]);
});

test("switching off lets the UI animate out, pressing it meanwhile is impossible, and a page change does not wait", async () => {
  const left = [], gone = Promise.withResolvers();
  await boot({ a: ["games.badges", ["game"], "now", (ctx) => { ctx.place(page.el("div", { id: "ours" }), { at: "body", where: "last" }); }] });
  core.motion.leave = async (el) => { left.push(el.inert); await gone.promise; };
  await save({ "games.badges": false }); await page.calm(10);
  assert.ok(document.querySelector("#ours")?.inert, "still leaving");
  gone.resolve(); await page.calm(); assert.equal(document.querySelector("#ours"), null);
  await save({ "games.badges": true }); await page.calm();
  page.go("/home"); assert.equal(document.querySelector("#ours"), null);
  assert.deepEqual(left, [true]);
});

test("one broken feature does not stop the others, and work after its stop changes nothing", async () => {
  const warn = console.warn, said = []; console.warn = (...a) => said.push(a[0]);
  let late;
  try {
    await boot({ bad: ["games.badges", ["game"], "now", () => { throw new Error("x"); }], ok: ["games.updatedAgo", ["game"], "now", (ctx) => { late = ctx; }] });
    assert.deepEqual([started.length, said], [2, ["[ROXTRA] bad"]]);
    page.go("/home");
    late.place(page.el("div", { id: "zombie" }), { at: "body", where: "last" }); late.on(document, "click", () => said.push("zombie")); late.style("x{}"); late.each("body", () => { said.push("zombie"); });
    document.body.dispatchEvent(new Event("click")); await page.calm();
    assert.deepEqual([said.length, document.querySelector("#zombie"), page.head.children.length, await late.find("body")], [1, null, 0, null]);
  } finally { console.warn = warn; }
});

test("each: attrs re-runs for a recycled card, once per change", async () => {
  const log = [];
  await boot({ a: ["games.badges", ["game"], "now", (ctx) => ctx.each("a", (el) => { log.push("+" + el.getAttribute("href")); return () => log.push("-"); }, { attrs: ["href"] })] });
  const a = page.el("a", { href: "1" }); page.body.append(a); await page.calm();
  a.setAttribute("href", "2"); a.setAttribute("title", "t"); await page.calm();
  a.remove(); await page.calm();
  assert.deepEqual(log, ["+1", "-", "+2", "-"]);
});

// Breaks if an element is missed because it is deep inside what was added, or if every listener searches every element that is of no interest to anybody.
test("each: listeners share one question per added element, and still hear of everything that is theirs", async () => {
  const log = [], listen = (name, sel) => ["games.badges", ["game"], "now", (ctx) => ctx.each(sel, () => { log.push(name); })];
  await boot({ a: listen("a", "a"), b: listen("b", "b"), c: listen("c", "b, i") });
  const dull = page.el("p", {}), deep = page.el("div", {}), inner = page.el("section", {});
  let asked = 0; const search = dull.querySelectorAll.bind(dull); dull.querySelectorAll = (s) => { asked++; return search(s); };
  inner.append(page.el("b", {}), page.el("i", {})); deep.append(inner);
  page.body.append(dull, deep); await page.calm();
  assert.deepEqual([log.sort(), asked], [["b", "c", "c"], 1]);
});

test("conditions: switch, choice, not, all, any", async () => {
  const { isOn } = await load("core/on.ts"), get = (id) => ({ t: true, f: false, off: "off", def: "default", empty: "", "10": "10", n: 100 })[id];
  assert.deepEqual(["t", "f", "off", "def", "empty", "10", { id: "n", not: 100 }, { id: "n", not: 5 }, { all: ["t", "f"] }, { any: ["f", "10"] }, "always"].map((x) => isOn(x, get)), [true, false, false, false, false, true, false, true, false, true, true]);
});
