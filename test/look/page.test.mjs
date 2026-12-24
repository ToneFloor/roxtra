// The look area's page code on a fake page: what is stored, what Roblox draws, in which order. Each test names what breaks if it fails.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, later, load } from "../kit.mjs";

const CODE = `export * as page from "./features/look/page.feature"; export * as mode from "./features/look/streamer/mode.feature"; export * as first from "./features/look/first.early";
export { createRuntime } from "./core/runtime"; export { settingsReady } from "./core/settings/store"; export { readPage } from "./core/pages"; export { swapIn } from "./core/lock"; export * from "./features/look/public"; export { editLayout, undoLayout } from "./features/look/editor/store";`;
let m, page, chrome, css;
async function boot(features, local = {}, { path = "/home", body } = {}) {
  page = fakePage("https://www.roblox.com" + path);
  chrome = fakeChrome({ local });
  const box = new Map(); globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => void box.set(k, v), removeItem: (k) => void box.delete(k) };
  document.getElementById = (id) => document.querySelector("#" + id);
  document.hidden = false; globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
  document.body.classList = classes("rbx-body");
  // what the shared fake page leaves out
  const El = globalThis.HTMLElement.prototype; globalThis.HTMLStyleElement = globalThis.HTMLElement;
  for (const [k, where] of [["before", "beforebegin"], ["after", "afterend"]]) El[k] ??= function (el) { this.insertAdjacentElement(where, el); };
  Object.defineProperties(El, { id: { configurable: true, get() { return this.getAttribute("id") ?? ""; }, set(v) { this.setAttribute("id", v); } }, dataset: { configurable: true, get() { return {}; } },
    hasAttribute: { configurable: true, value(k) { return this.getAttribute(k) !== null; } }, firstElementChild: { configurable: true, get() { return this.children[0] ?? null; } }, className: { configurable: true, get() { return this.getAttribute("class") ?? ""; } } });
  body?.();
  m = await load(null, { code: CODE });
  const rows = features.map((n) => ["look/" + n, m[n].feature.on, "*", m[n].feature.when, []]);
  const rt = m.createRuntime({ rowsFor: async () => [], page: () => m.readPage(location), bring: async (f) => () => m[f.slice(5)] });
  chrome.runtime.sendMessage = async ({ type, data }) => { try { return { ok: true, value: type === "swap" ? await m.swapIn(data) : undefined }; } catch (e) { return { ok: false, error: e.message }; } }; // the worker's side
  await m.settingsReady(); rt.start(rows); await page.calm(40);
  css = (id) => document.querySelector("#" + id)?.textContent ?? "";
  return rt;
}
const set = (o) => chrome.storage.local.set(o);
const list = (order = [], hidden = [], links = []) => ({ order, hidden, links });
const layout = (p) => ({ v: 1, sidebar: list(), topbar: list(), home: list(), ...p });
const row = (href, text) => page.el("li", {}, page.el("a", { href, class: "link" }, page.el("span", {}, text)));

test("defaults: ads hidden, long lists drawn late; both switches work live", async () => {
  await boot(["page"]);
  assert.match(css("roxtra-page"), /\.ads-container.*display:none!important.*content-visibility:auto.*#navbar-stream/s);
  assert.ok(!/\.section[\s,{:)]/.test(css("roxtra-page")), "never the plain .section");
  assert.deepEqual(css("roxtra-page").match(/[^{}]+(?=\{[^}]*content-visibility)/g), ["[data-testid=home-page-game-grid]~[data-testid=home-page-game-grid]"], "never Home's first grid: it pushes the page down");
  assert.ok(css("roxtra-page").includes("#container-main{min-height:100vh}"), "the footer starts below the window's edge");
  await set({ "roxtra.settings": { "ui.hideAds": false } }); await page.calm();
  assert.ok(!css("roxtra-page").includes("ads-container"));
  await set({ "roxtra.settings": { "ui.hideAds": false, "perf.skipOffscreen": false, "ui.siteFixes": false } }); await page.calm();
  assert.equal(css("roxtra-page"), "");
});

test("a theme pack saved by 0.8.0 is worn, switches Roblox's mode, and taking it off gives the mode back without a reload", async () => {
  await boot(["page"], { "roxtra.themeCss": { css: "body{--x:1}", mode: "light", name: "Paper" } }, { body: () => { document.body.classList = classes("rbx-body dark-theme"); } });
  assert.equal(css("roxtra-pack"), "body{--x:1}");
  assert.equal(document.body.classList.text(), "rbx-body light-theme");
  await set({ "roxtra.themeCss": { css: "body{--x:2}", mode: "", name: "Both" } }); await page.calm();
  assert.deepEqual([css("roxtra-pack"), document.body.classList.text()], ["body{--x:2}", "rbx-body dark-theme"]);
  await set({ "roxtra.themeCss": { css: "x", mode: "light", name: "Paper" } }); await chrome.storage.local.remove("roxtra.themeCss"); await page.calm();
  assert.deepEqual([css("roxtra-pack"), document.body.classList.text()], ["", "rbx-body dark-theme"]);
});

test("nothing flashes: the page file itself does the first switch of the mode, before the file for a worn pack is there. That one, or the one of a saved menu, doesn't load: asked for again a moment later", async (t) => {
  const real = globalThis.setTimeout, waits = []; let broken = true;
  globalThis.setTimeout = (f, ms, ...a) => ms >= 15_000 ? waits.push(f) : real(f, ms, ...a); t.after(() => { globalThis.setTimeout = real; }); // "a moment" is 15 seconds
  await boot(["page"], { "roxtra.themeCss": { css: "x", mode: "dark", name: "Midnight" }, "roxtra.layout": layout({ sidebar: list(["/home"], ["/trades"]) }) }, { body: () => {
    document.body.classList = classes("rbx-body light-theme");
    const all = document.querySelectorAll; document.querySelectorAll = function (sel) { if (broken && /^#roxtra-pack,|left-nav/.test(sel)) throw new Error("not loaded"); return all.call(this, sel); };
  } });
  assert.deepEqual([document.body.classList.text(), css("roxtra-pack"), css("roxtra-layout-sidebar"), waits.length], ["rbx-body dark-theme", "", "", 2]);
  broken = false; for (const go of waits) go(); await page.calm(40);
  assert.equal(css("roxtra-pack"), "x"); assert.match(css("roxtra-layout-sidebar"), /trades/);
});

test("a page that writes its own mode class later is switched again; its newest choice comes back when the pack goes; no endless fight", async () => {
  const roblox = (text) => { document.body.classList = classes(text); document.body.setAttribute("class", text); }, now = () => document.body.classList.text();
  await boot(["page"], { "roxtra.themeCss": { css: "x", mode: "dark", name: "Midnight" } }, { body: () => { document.body.classList = classes("rbx-body"); } });
  roblox("rbx-body color-mode-light light-theme"); await page.calm();
  assert.equal(now(), "rbx-body color-mode-light dark-theme", "the class came after the page did");
  roblox("theme-default light-theme"); await page.calm();
  assert.equal(now(), "theme-default dark-theme", "written again");
  await set({ "roxtra.themeCss": { css: "x", mode: "light", name: "Paper" } }); await page.calm(); assert.equal(now(), "theme-default light-theme");
  roblox("theme-default dark-theme"); await page.calm(); assert.equal(now(), "theme-default light-theme");
  await chrome.storage.local.remove("roxtra.themeCss"); await page.calm();
  assert.equal(now(), "theme-default dark-theme", "Roblox's newest choice, not the first one");
  roblox("theme-default light-theme"); await page.calm(); assert.equal(now(), "theme-default light-theme", "no pack: hands off");
  await set({ "roxtra.themeCss": { css: "x", mode: "dark", name: "Midnight" } }); await page.calm();
  for (let i = 0; i < 40; i++) { roblox("light-theme"); await page.calm(); }
  assert.equal(now(), "light-theme", "it gives up");
});

test("a theme pack is there before the page file, which then takes the same element over; no pack leaves nothing behind", async () => {
  const styles = () => [...document.querySelectorAll("style")].filter((e) => e.id === "roxtra-pack").map((e) => e.textContent);
  const run = async (local, broken) => { await boot([], local); const get = chrome.storage.local.get; if (broken) chrome.storage.local.get = async () => { throw new Error("no"); }; m.first.run(); await later(5); chrome.storage.local.get = get; return styles(); };
  const worn = { css: "body{--x:1}", mode: "", name: "Paper" };
  assert.deepEqual(await run({}), []); assert.deepEqual(await run({ "roxtra.themeCss": worn }, true), []); assert.deepEqual(await run({ "roxtra.themeCss": worn }), ["body{--x:1}"]);
  const start = async (local) => { await boot(["page"], local, { body: () => { const el = document.createElement("style"); el.id = "roxtra-pack"; el.textContent = "early"; document.documentElement.append(el); } }); return styles(); };
  assert.deepEqual(await start({ "roxtra.themeCss": worn }), ["body{--x:1}"], "one element, not two");
  assert.deepEqual(await start({}), [], "taken off a moment ago");
  // the same CSS: the very element stays, so its pictures are not decoded again. Not when it stands behind the user's own CSS
  let early; const again = async (custom) => { await boot(["page"], { "roxtra.themeCss": worn }, { body: () => { const put = (id, text) => { const el = document.createElement("style"); el.id = id; el.textContent = text; document.documentElement.append(el); return el; }; if (custom) put("roxtra-custom", "own"); early = put("roxtra-pack", worn.css); } }); return document.querySelector("#roxtra-pack") === early; };
  assert.equal(await again(false), true); assert.equal(await again(true), false);
  assert.deepEqual([...document.querySelectorAll("#roxtra-pack,#roxtra-custom")].map((e) => e.id), ["roxtra-pack", "roxtra-custom"]);
});
function classes(text) { let l = text.split(" "); return { get value() { return l.join(" "); }, contains: (c) => l.includes(c), replace: (a, b) => { const had = l.includes(a); l = l.map((x) => x === a ? b : x); return had; }, text: () => l.join(" ") }; }

const menu = (...rows) => page.el("div", { id: "left-navigation-container" }, page.el("div", { class: "left-nav" }, page.el("nav", {}, page.el("ul", {}, ...rows))));
// the fake page has no ">" and no ":is" selectors: the two lists are found by a plain path here
const plain = () => { const p = Object.getPrototypeOf(document); for (const k of ["matches", "querySelectorAll", "querySelector"]) { const old = p[k]; if (old.plain) continue; p[k] = function (sel) { return old.call(this, sel.replace(/:scope>/g, "").replace(/:is\((#left-navigation-container),main\)/g, "$1").replace(/li:not\(\[data-rx-custom\]\)/g, "li").replace(/>/g, " ")); }; p[k].plain = true; } };

test("no saved layout: the menu code never starts. One is saved: rows get keys, also rows Roblox draws later, and links stay", async () => {
  let ul;
  await boot(["page"], {}, { body: () => { plain(); const n = menu(row("/users/profile", "Me"), row("https://www.roblox.com/home", "Home"), row("https://www.roblox.com/plus", "Plus")); ul = n.children[0].children[0].children[0]; document.body.append(n); } });
  assert.equal(ul.children[1].getAttribute("data-rx-key"), null, "untouched");
  await set({ "roxtra.layout": layout({ sidebar: list(["/plus#2", "/home", "/trades"], ["/trades"], [{ key: "custom:1", label: "Hub", url: "/hub" }]) }) }); await page.calm(40);
  assert.deepEqual(ul.children.map((l) => l.getAttribute("data-rx-key")), ["", "/home", "/plus", "custom:1"]);
  assert.match(css("roxtra-layout-sidebar"), /\[data-rx-key="\/trades"\]\{display:none!important\}/, "the rule is there before the row is");
  ul.append(row("/trades", "Trade"), row("/plus", "Get Plus")); await page.calm(40);
  assert.deepEqual(ul.children.map((l) => l.getAttribute("data-rx-key")), ["", "/home", "/plus", "custom:1", "/trades", "/plus#2"], "late rows obey");
  // Roblox throws the list away and draws a new one
  const nav = ul.parentElement; ul.remove(); ul = page.el("ul", {}, row("/users/profile", "Me"), row("/home", "Home")); nav.append(ul); await page.calm(40);
  assert.deepEqual(ul.children.map((l) => l.getAttribute("data-rx-key")), ["", "/home", "custom:1"], "our link is back");
  await chrome.storage.local.remove("roxtra.layout"); await page.calm(40);
  assert.deepEqual([ul.children.length, css("roxtra-layout-sidebar")], [2, ""], "Roblox's own menu again");
});

test("editing: two edits at once both stay, a failed read writes nothing, a failed write puts the page back", async () => {
  const raw = layout({ sidebar: list(["/a", "/b"]), home: list(["friends"]) });
  await boot(["page"], { "roxtra.layout": raw });
  document.querySelector = () => null; document.querySelectorAll = () => [];
  let chain = Promise.resolve();
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks: { request: (_, f) => { const p = chain.then(f); chain = p.catch(() => {}); return p; } } } });
  await Promise.all([m.editLayout((c) => ({ sidebar: { ...c.sidebar, hidden: [...c.sidebar.hidden, "/a"] } })), m.editLayout((c) => ({ sidebar: { ...c.sidebar, hidden: [...c.sidebar.hidden, "/b"] } }))]);
  assert.deepEqual(chrome.storage.local.data["roxtra.layout"].sidebar.hidden, ["/a", "/b"]);
  assert.deepEqual(chrome.storage.local.data["roxtra.layout"].home.order, ["friends"], "the other lists are not touched");
  const seen = []; await m.watchLayout({ undo() {}, signal: new AbortController().signal }, (r) => seen.push(r.sidebar.order.join()));
  const { get, set: put } = chrome.storage.local;
  chrome.storage.local.set = async () => { throw new Error("full"); };
  await assert.rejects(m.editLayout(() => ({ sidebar: list(["/b"]) })), /full/);
  assert.deepEqual(seen, ["/a,/b", "/b", "/a,/b"], "shown at once, then back");
  let wrote = false; chrome.storage.local.set = async () => { wrote = true; }; chrome.storage.local.get = async () => { throw new Error("no"); };
  await assert.rejects(m.editLayout(() => ({ sidebar: list() })), /no/);
  assert.equal(wrote, false);
  chrome.storage.local.get = get; chrome.storage.local.set = put;
  await assert.rejects(m.editLayout(() => ({ sidebar: list(Array.from({ length: 201 }, (_, i) => "/" + i)) })), /more rows/, "refused, not cut short");
});

test("undo of a layout edit: only its own lists, and only while nobody changed them since (break: newer edits are gone without a word)", async () => {
  await boot(["page"], { "roxtra.layout": layout({ sidebar: list(["/a", "/b"]), home: list(["friends"]) }) });
  document.querySelector = () => null; document.querySelectorAll = () => [];
  const kept = () => { const { sidebar, home } = chrome.storage.local.data["roxtra.layout"]; return [sidebar.order, sidebar.hidden, home.order].map(String); }, turned = () => m.editLayout((c) => ({ sidebar: { ...c.sidebar, order: ["/b", "/a"] } }));
  const one = await turned(); await m.editLayout(() => ({ home: list(["sort:continue"]) }));
  assert.equal(await m.undoLayout(one), true); assert.deepEqual(kept(), ["/a,/b", "", "sort:continue"], "Home was changed since, and stays");
  const two = await turned(); await m.editLayout((c) => ({ sidebar: { ...c.sidebar, hidden: ["/a"] } }));
  assert.equal(await m.undoLayout(two), false); assert.deepEqual(kept(), ["/b,/a", "/a", "sort:continue"], "the newer edit stays");
  // two links removed one after the other, then a new one that takes over an old key: the undo of the first brings only that one back, in its place
  const link = (n, label) => ({ key: `custom:${n}`, label, url: `/${label}` }), bar = () => { const { order, links } = chrome.storage.local.data["roxtra.layout"].sidebar; return order.map((k) => links.find((l) => l.key === k)?.label ?? k).join(); };
  const drop = (label) => m.editLayout(({ sidebar: s }) => { const { key } = s.links.find((l) => l.label === label), not = (k) => k !== key; return { sidebar: { order: s.order.filter(not), hidden: s.hidden.filter(not), links: s.links.filter((l) => l.key !== key) } }; });
  await m.editLayout(() => ({ sidebar: { order: ["custom:1", "/a", "custom:2"], hidden: [], links: [link(1, "A"), link(2, "B")] } }));
  const a = await drop("A"), b = await drop("B"); await m.editLayout(({ sidebar: s }) => ({ sidebar: { ...s, order: [...s.order, "custom:1"], links: [link(1, "C")] } }));
  assert.equal(await m.undoLayout(a), true); assert.equal(bar(), "A,/a,C"); assert.equal(await m.undoLayout(b), true); assert.equal(bar(), "A,/a,C,B");
});

test("streamer mode: masks first, a copy for the next page, gone when off; a read that fails keeps the masks", async () => {
  await boot(["mode"], { "roxtra.settings": { "streamer.preset": "streaming" } });
  assert.match(css("roxtra-streamer"), /--rx-mask-robux/);
  const copy = localStorage.getItem("rx.streamer.css"); assert.equal(copy, css("roxtra-streamer"));
  await set({ "roxtra.settings": {} }); await page.calm();
  assert.deepEqual([document.querySelector("#roxtra-streamer"), localStorage.getItem("rx.streamer.css")], [null, null]);
  // the next page, before anything is read
  const early = async (local, broken) => { await boot([], local); localStorage.setItem("rx.streamer.css", copy); if (broken) chrome.storage.local.get = async () => { throw new Error("no"); }; m.first.run(); assert.equal(css("roxtra-streamer"), copy, "at once"); await later(5); return css("roxtra-streamer") === copy; };
  assert.equal(await early({ "roxtra.settings": { "streamer.preset": "recording" } }), true);
  assert.equal(await early({ "roxtra.settings": {} }), false, "switched off in the popup meanwhile");
  assert.equal(await early({}, true), true, "can't read: stay masked");
  // switched on from the toolbar while no Roblox page was open: the extension's own copy
  const first = async (preset, before) => { await boot([], { "roxtra.settings": { "streamer.preset": preset }, "rx.streamer.css": "kept" }); if (before) localStorage.setItem("rx.streamer.css", before); m.first.run(); await later(5); return css("roxtra-streamer"); };
  assert.deepEqual([await first("streaming"), await first("streaming", "fewer masks"), await first("off")], ["kept", "kept", ""]);
});
