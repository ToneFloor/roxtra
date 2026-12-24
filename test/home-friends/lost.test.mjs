// Lost answers and second visits on Home: what goes wrong here shows no error, only old or missing words.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";

const life = () => ({ signal: new AbortController().signal });
const api = async (answer) => { fakePage(); fakeChrome(); globalThis.performance.getEntriesByType ??= () => []; fakeRoblox(answer); return load("features/home-friends/data/api.shared.ts"); };

test("names: a clear no is an empty map, somebody Roblox left out is only missing", async () => {
  const no = await api(() => ({ status: 400, json: {} }));
  assert.equal((await no.people(life(), [1, 2])).size, 0);
  const some = await api(() => ({ json: { data: [{ id: 1, name: "ann", displayName: "Ann" }] } }));
  assert.deepEqual([...(await some.people(life(), [1, 2])).keys()], [1], "who is left out is only missing");
  assert.equal((await some.people(life(), [])).size, 0);
});
test("names: when every question is lost it rejects, so the caller can ask again", async () => {
  const { people } = await load("", { stub: { "core/lookups": "export const person = () => Promise.reject(Object.assign(new Error('lost'), { status: 503 })), presence = person, experience = person, thumb = person;" }, code: 'export * from "./features/home-friends/data/api.shared";' });
  await assert.rejects(people(life(), [1, 2]), /lost/);
});
/** The friends row with two friends. `on`: the settings, `near`: who is on screen, `api`: what it asks. `pass` lets time go by, `come` brings one more friend. */
async function friendsRow(t, { on, order = "", near = [1, 2], pins = [], heard, api }) {
  const page = fakePage(), P = Object.getPrototypeOf(page.body), life = new AbortController();
  P.hasAttribute = function (k) { return this.getAttribute(k) !== null; };
  P.toggleAttribute = function (k, on) { if (on) this.setAttribute(k, ""); else this.removeAttribute(k); };
  P.after = function (e) { this.insertAdjacentElement("afterend", e); }; P.prepend = function (e) { this.insertAdjacentElement("afterbegin", e); };
  P.replaceChildren = function (...list) { for (const k of this.children) k.remove(); this.kids = []; this.append(...list); };
  Object.defineProperty(P, "firstElementChild", { get() { return this.children[0] ?? null; }, configurable: true });
  const friend = (id) => page.el("li", {}, page.el("div", { class: "tile" }, page.el("a", { id }), page.el("p", { class: "labels" }))), row = page.el("ul", { class: "row" }, friend(1), friend(2));
  page.body.append(row);
  globalThis.__api = api; globalThis.__pins = pins; globalThis.__heard = heard;
  const m = await load("", { code: 'export * from "./features/home-friends/home/row.feature"; export { again } from "./core/again";', stub: {
    "core/net": "export const whoIs = async () => 9;", "ui/toast.shared": "export const toast = () => {};", "ui/flow.shared": "export const reorder = (ul, move) => move(), tileButton = () => ({ el: Object.assign(document.createElement('i'), { classList: { add() {} } }), set() {} });",
    "ui": "export const enter = async () => {}, icon = () => {}, mask = (e) => e, tip = (e) => e, pageCss = () => {}, real = () => true;",
    "features/home-friends/home/dom": 'export const ROW = ".row", TILE = ".tile", LABELS = ".labels", LINK = "a", linkId = (a) => Number(a.id), wrapOf = (e) => e.parentElement, metaHeight = () => 16;',
    "features/home-friends/data/api.shared": "export const people = (c, ids) => globalThis.__api.people(ids), placeNames = 0, presences = (c, ids) => globalThis.__api.presences(ids), presencesNow = (c, ids) => globalThis.__api.presencesNow(ids);",
    "features/home-friends/data/store.shared": "export const onSaved = (c, me, hear) => globalThis.__heard?.(hear), readCats = async () => ({ defs: [], assign: {} }), readPins = async () => globalThis.__pins, setPin = 0, whyNot = 0;",
  } });
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const pass = async (ms) => { t.mock.timers.tick(ms); await new Promise(setImmediate); }, back = async () => { page.show(false); page.show(true); await pass(0); };
  // the browser says who is on screen a moment later, about everybody at once
  const looks = [], look = async () => { await pass(0); for (const run of looks.splice(0)) run(); await pass(0); }; let link;
  await m.start({
    signal: life.signal, get: (id) => id === "home.friendsOrder" ? order : on.includes(id), style: () => () => {}, undo() {}, watch() {}, on: (x, type, run) => x.addEventListener(type, run), back: (_, run) => document.addEventListener("visibilitychange", () => { if (!document.hidden) run(); }), after: (ms, run) => setTimeout(run, ms),
    near: (el, run) => { if (el === row || near.includes(Number(el.querySelector("a").id))) looks.push(run); return () => {}; }, again: (go) => m.again(life, "row", go),
    each: (sel, run) => { if (sel === "a") link = run; if (sel === "a" || sel === ".row") for (const e of document.querySelectorAll(sel)) run(e); },
  });
  await look();
  return { page, pass, back, life, come: async (id) => { const li = friend(id); row.append(li); link(li.querySelector("a")); await look(); }, tile: (id) => document.querySelectorAll(".tile").find((e) => e.querySelector("a").id === String(id)) };
}
test("friends row: a lost request goes out again; whom Roblox leaves out is asked for a few times more, then never", async (t) => {
  const asked = []; let answer = () => { throw Object.assign(new Error("lost"), { status: 503 }); };
  const { pass, back, life } = await friendsRow(t, { on: ["home.usernames"], api: { people: async (ids) => { asked.push(ids); return answer(); } } });
  await pass(15_000); await pass(60_000);
  assert.deepEqual(asked, Array(3).fill([1, 2]), "lost three times");
  await pass(600_000); assert.equal(asked.length, 3, "quiet until the user comes back");
  answer = () => new Map([[1, { name: "ann" }]]);
  await back();
  assert.deepEqual(asked.slice(3), [[1, 2]]); assert.deepEqual(document.querySelectorAll(".rx-hm-user").map((e) => e.textContent), ["@ann"]);
  for (let i = 0; i < 20; i++) await pass(60_000);
  const more = asked.slice(4);
  assert.ok(more.length > 0 && more.length < 5 && more.every((ids) => ids.join() === "2"), `only the one Roblox left out, a few times: ${JSON.stringify(more)}`);
  await pass(600_000); await back(); await pass(600_000);
  assert.equal(asked.length, 4 + more.length, "then never");
  life.abort();
});
test("friends row: a question that waits while its setting is off is not sent; switched on again it is", async (t) => {
  // breaks when a lost question goes out for something the user has switched off meanwhile, or when those people are never asked about again
  const asked = [], on = ["home.usernames"]; let lost = true;
  const { pass, back, life } = await friendsRow(t, { on, api: { people: async (ids) => { asked.push(ids); if (lost) throw Object.assign(new Error("lost"), { status: 503 }); return new Map(ids.map((i) => [i, { name: "ann" }])); } } });
  on.length = 0; lost = false; await pass(15_000); await pass(60_000); await back();
  assert.equal(asked.length, 1, "off: quiet");
  on.push("home.usernames"); await back(); await pass(0);
  assert.deepEqual(asked, [[1, 2], [1, 2]]); assert.equal(document.querySelectorAll(".rx-hm-user").length, 2); life.abort();
});
/** Longer than any wait for more badges makes sense. */
const BADGES = 2_000;
const all = (ids, kind) => new Map(ids.map((i) => [i, { kind, location: "" }])), playing = (page) => page.el("div", { class: "avatar-status" }, page.el("i", { class: "icon-game" }));
test("friends row: a pinned friend is asked about though a row of its own hides the tile; badges in a hidden tab wait for one question on the way back", async (t) => {
  // breaks when the pinned row can't hear that its friend started to play, or when every badge puts one more request in the line of a hidden tab
  const first = [], again = [];
  const { page, pass, life, tile } = await friendsRow(t, { on: ["home.status", "home.pins"], near: [2], pins: [1], api: { presences: async (ids) => { first.push(ids); return all(ids, "offline"); }, presencesNow: async (ids) => { again.push(ids); return all(ids, "ingame"); } } });
  assert.deepEqual(first.flat().sort(), [1, 2]);
  await pass(BADGES); page.show(false);
  for (const id of [1, 2]) { tile(id).append(playing(page)); await pass(0); await pass(BADGES); }
  assert.deepEqual(again, [], "hidden");
  page.show(true); await pass(BADGES); assert.deepEqual(again, [[1, 2]], "one question for both");
  await pass(BADGES); assert.equal(again.length, 1); life.abort();
});
for (const order of ["", "game,studio,online,offline"]) test(`friends row: a pinned friend is asked for together with those on screen, one who comes later at once${order && ", also in an order by status"}`, async (t) => {
  // breaks when pinned friends are asked for before the browser said who is on screen: two requests for names and two for status on every visit
  const names = [], status = [];
  const { come, life } = await friendsRow(t, { on: ["home.usernames", "home.status", "home.pins"], order, near: [2], pins: [1, 3], api: { people: async (ids) => { names.push(ids); return new Map(); }, presences: async (ids) => { status.push(ids); return all(ids, "offline"); } } });
  assert.deepEqual([names, status], [[[1, 2]], [[1, 2]]], "one request each");
  await come(3);
  assert.deepEqual([names, status], [[[1, 2], [3]], [[1, 2], [3]]]); life.abort();
});
test("friends row: a lost answer about newer badges is asked for again, though no badge changes any more", async (t) => {
  // breaks when our line keeps saying "Offline" beside Roblox's green badge until somebody else's badge changes
  const again = [], lines = () => document.querySelectorAll(".rx-home-meta").map((e) => e.textContent); let lost = true;
  const { page, pass, life, tile } = await friendsRow(t, { on: ["home.status"], api: { presences: async (ids) => all(ids, "offline"), presencesNow: async (ids) => { again.push(ids); if (lost) throw Object.assign(new Error("lost"), { status: 503 }); return all(ids, "ingame"); } } });
  await pass(BADGES);
  for (const id of [1, 2]) tile(id).append(playing(page));
  await pass(0); await pass(BADGES); assert.deepEqual([again.length, lines()], [1, ["Offline", "Offline"]], "lost");
  lost = false; await pass(15_000);
  assert.deepEqual([again, lines()], [[[1, 2], [1, 2]], ["In a game", "In a game"]]);
  await pass(60_000); await pass(BADGES); assert.equal(again.length, 2, "then quiet"); life.abort();
});
test("friends row: while a lost answer about badges waits, another badge or the user coming back still asks, once for everybody", async (t) => {
  // breaks when one lost answer holds up everybody else's status for up to a minute, or when a busy Roblox is asked without a pause
  const asked = []; let lost = true;
  const { page, pass, back, life, tile } = await friendsRow(t, { on: ["home.status"], api: { presences: async (ids) => all(ids, "offline"), presencesNow: async (ids) => { asked.push(ids); if (lost) throw Object.assign(new Error("lost"), { status: 503 }); return all(ids, "ingame"); } } });
  await pass(BADGES); tile(1).append(playing(page)); await pass(0); await pass(BADGES); assert.deepEqual(asked, [[1]]);
  await pass(BADGES); await pass(BADGES); assert.equal(asked.length, 1, "no quick loop");
  tile(2).append(playing(page)); await pass(0); await pass(BADGES); assert.deepEqual(asked.slice(1), [[1, 2]], "a badge");
  await back(); await pass(BADGES); assert.deepEqual(asked.slice(2), [[1, 2]], "the user is back");
  for (let i = 0; i < 20; i++) await pass(15_000);
  assert.ok(asked.length > 3 && asked.length < 7, `a few times by itself, then quiet: ${asked.length}`);
  const n = asked.length; lost = false; await back(); await pass(BADGES); assert.deepEqual(asked.slice(n), [[1, 2]]);
  await pass(60_000); await pass(BADGES); assert.equal(asked.length, n + 1, "answered: quiet"); life.abort();
});
test("friends row: whom a good answer about badges leaves out is asked for again, a few times, and when the user comes back", async (t) => {
  // breaks when "Offline" stays beside Roblox's green badge for good, or when somebody Roblox never answers for is asked about without end
  const again = [], first = () => document.querySelectorAll(".rx-hm-status")[0].textContent; let known = [2];
  const { page, pass, back, life, tile } = await friendsRow(t, { on: ["home.status", "home.presenceLinks"], api: { presences: async (ids) => all(ids, "offline"), presencesNow: async (ids) => { again.push(ids); return new Map(ids.filter((i) => known.includes(i)).map((i) => [i, { kind: "ingame", location: "", placeId: 5, rootPlaceId: 5 }])); } } });
  for (const id of [1, 2]) tile(id).append(playing(page));
  await back(); await pass(BADGES); assert.deepEqual([again, first()], [[[1, 2]], "Offline"]);
  await pass(BADGES); assert.equal(again.length, 1, "no quick loop");
  await back(); await pass(BADGES); assert.deepEqual(again.slice(1), [[1]], "back: only the one left out");
  for (let i = 0; i < 30; i++) { await pass(60_000); await back(); await pass(BADGES); }
  assert.ok(again.length > 2 && again.length < 6 && again.slice(1).every((ids) => ids.join() === "1"), `a few times: ${JSON.stringify(again)}`);
  known = [1, 2]; tile(1).querySelector(".avatar-status").remove(); await back(); await pass(BADGES); tile(1).append(playing(page)); await back(); await pass(BADGES);
  assert.notEqual(first(), "Offline", "a new badge counts anew");
  assert.deepEqual(document.querySelectorAll(".rx-hm-glink").map((e) => e.getAttribute("data-href")), Array(2).fill("https://www.roblox.com/games/5"));
  life.abort();
});
test("friends row: whom an answer about newer badges leaves out keeps the state we knew", async (t) => {
  // breaks when somebody Roblox said nothing about is shown as offline
  const { page, pass, life, tile } = await friendsRow(t, { on: ["home.status"], api: { presences: async (ids) => all(ids, "ingame"), presencesNow: async () => all([2], "studio") } });
  const lines = () => [1, 2].map((id) => tile(id).querySelector(".rx-hm-status")?.textContent), was = lines();
  for (const id of [1, 2]) tile(id).append(page.el("div", { class: "avatar-status" }, page.el("i", { class: "icon-studio" })));
  await pass(0); await pass(BADGES); const now = lines();
  assert.equal(was[0], "In a game"); assert.equal(now[0], was[0], "left out"); assert.notEqual(now[1], was[1], "answered"); life.abort();
});
test("friends row: a pin saved in another tab while the row starts is kept, without an error", async (t) => {
  // breaks when a pass runs before `start` is through, or when the older read wins
  const { life, tile } = await friendsRow(t, { on: ["home.pins"], pins: [1], heard: (hear) => hear.pins([2]), api: {} });
  assert.deepEqual([1, 2].map((id) => Number(tile(id).parentElement.style.order || 0) < 0), [false, true]); life.abort();
});
test("Continue: one address per visit, a new one for the next visit", async () => {
  const { recentUrl } = await load("features/home-friends/home/recent.shared.ts"), first = {}, second = {};
  assert.equal(recentUrl(first), recentUrl(first));
  assert.notEqual(recentUrl(first), recentUrl(second));
});
test("greeting: the kept picture at once, the new one as soon as Roblox has it; an old file never covers it", async (t) => {
  // breaks when Home shows yesterday's avatar, when a slow or broken old file wins, or when a lost answer is not asked for again
  const page = fakePage(), life = new AbortController(), box = new Map(), files = [], P = Object.getPrototypeOf(page.body), make = document.createElement, at = (x) => `https://tr.rbxcdn.com/${x}`;
  P.replaceChildren = function (...list) { for (const k of this.children) k.remove(); this.kids = []; this.append(...list); };
  document.createElement = (tag) => { const e = make(tag); if (tag === "img") files.push(e); return e; };
  globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => void box.set(k, v), removeItem: (k) => void box.delete(k) };
  const kept = () => JSON.parse(box.get("rx.motd.head") ?? "null")?.url ?? null, src = (e) => e.src ?? e.getAttribute("src"), shown = () => slot.querySelectorAll("img").map(src), slot = page.el("div");
  const m = await load("", { code: 'export * from "./features/home-friends/home/greeting.feature"; export { keepHead } from "./features/home-friends/home/head"; export { again, back } from "./core/again";', stub: {
    "core/net": "export const whoIs = async () => 9;", "core/lookups": "export const thumb = () => globalThis.__face(), forgetPictures = () => globalThis.__forgot++;",
    "ui": "export const enter = async () => {}, mask = (e) => e, tip = mask, mount = (box) => ({ box });", "ui/flow.shared": "export const swap = async (box, el) => box.replaceChildren(el);",
    "features/look/public": "export const greetings = async () => ({ nextMessage: () => 'Hi', fillMessage: () => 'Hi', usesName: () => false });",
    "features/home-friends/home/dom": 'export const FRIENDS = ".friends";', "features/home-friends/data/api.shared": "export const people = async () => new Map();",
  } });
  let face = "a", asked = 0, off = false; globalThis.__forgot = 0;
  globalThis.__face = async () => { asked++; if (!face) throw Object.assign(new Error("lost"), { status: 503 }); return at(face); };
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  const pass = async (ms = 0) => { t.mock.timers.tick(ms); for (let i = 0; i < 5; i++) await new Promise(setImmediate); }, back = async () => { page.show(false); page.show(true); await pass(); };
  const came = async (x) => { files.findLast((e) => src(e) === at(x)).onload(); await pass(); };

  m.keepHead(9, at("a"));
  await m.start({ signal: life.signal, slot, watch() {}, back: (ms, run) => m.back(() => { run(); return true; }, life.signal, ms), get: (id) => id !== (off ? "home.greetingAvatar" : "home.greetingUsername"), again: (go) => m.again(life, "greeting", go) }); await pass();
  await came("a"); assert.deepEqual([shown(), asked], [[at("a")], 1], "the kept one, and Roblox is asked all the same");
  await pass(6000); face = null; await back(); assert.equal(asked, 2, "asked again on the way back, also a few seconds later: you changed your avatar in another tab");
  face = "b"; await pass(15_000); assert.deepEqual([asked, shown(), kept()], [3, [at("a")], at("b")], "lost once, asked again; the old one stays until the new file is there");
  await came("b"); assert.deepEqual(shown(), [at("b")]);
  await came("a"); files.find((e) => src(e) === at("a")).onerror(); assert.deepEqual([shown(), kept()], [[at("b")], at("b")], "the old file, late or gone, changes nothing");
  files.findLast((e) => src(e) === at("b")).onerror(); assert.equal(kept(), null, "its own file gone: forgotten");
  await pass(); await came("b"); assert.deepEqual([shown(), kept(), globalThis.__forgot], [[at("b")], at("b"), asked], "and asked for once more; never from an answer the page kept");
  const n = asked; off = true; await pass(61_000); await back(); assert.equal(asked, n, "without the picture nothing is asked");
  life.abort();
});
test("Continue: a lost list is asked for again by itself, and a row that is right already is not touched", async (t) => {
  // breaks when one lost answer leaves Roblox's order until a reload, also when the row was just being drawn anew, or when a visit measures and moves every tile twice
  const page = fakePage(), life = new AbortController(), P = Object.getPrototypeOf(page.body), met = [], asked = [];
  P.hasAttribute = function (k) { return this.getAttribute(k) !== null; };
  P.toggleAttribute = function (k, on) { if (on) this.setAttribute(k, ""); else this.removeAttribute(k); };
  let display = "flex", change; globalThis.getComputedStyle = () => ({ display }); globalThis.__moves = 0;
  const tile = (id) => page.el("div", { id: "collection-carousel-item" }, page.el("div", { class: "sdui-game-tile" }, page.el("a", { class: "sdui-game-tile-primary", href: `/games/${id}00/x?universeId=${id}` }))), row = page.el("div", { "data-rx-hs": "sort:continue" }, tile(1), tile(2), tile(3));
  for (const e of row.children) e.style.order = ""; // as a browser has it
  page.body.append(row);
  const m = await load("", { code: 'export * from "./features/home-friends/home/continue.feature"; export { again } from "./core/again";', stub: {
    "core/net": "export const whoIs = async () => 9, read = async (c, url, o) => o.parse(await globalThis.__list(o));", "ui": "export const icon = 0, mask = 0, pageCss = () => {};",
    "ui/flow.shared": "export const reorder = async (el, change) => { globalThis.__moves++; change(); };", "features/servers/public": "export const dayKey = 0;",
    "features/home-friends/data/api.shared": "export const gameIcon = 0;", "features/home-friends/home/playtime-store": "export const myDays = 0;",
  } });
  let list = "lost"; globalThis.__list = async (o) => { asked.push(o.maxAge); if (list === "lost") throw Object.assign(new Error("lost"), { status: 503 }); return { sorts: [{ sortId: "RecentlyVisited", games: list.map((id) => ({ universeId: id, rootPlaceId: id * 100 })) }] }; };
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  const pass = async (ms) => { t.mock.timers.tick(ms); for (let i = 0; i < 5; i++) await new Promise(setImmediate); }, places = () => row.children.map((e) => e.style.order).join();
  await m.start({ signal: life.signal, page: {}, get: (id) => id === "home.continueAccurate", find: async () => row, watch: (ids, run) => { change = run; }, on() {}, undo() {}, back() {}, again: (go) => m.again(life, "continue", go), each: (sel, run) => { for (const a of row.querySelectorAll("a")) { const redraw = run(a); if (redraw) met.push(redraw); } } });
  await pass(0); assert.deepEqual([asked.length, globalThis.__moves, places()], [1, 0, ",,"], "lost: Roblox's order, nothing is moved");
  list = []; await pass(15_000); assert.deepEqual([asked.length, asked[0] !== 0, asked[1], places()], [2, true, 0, ",,"], "an answer without the list is no answer; the first look may take a kept answer, the next one asks anew");
  list = [3, 1]; await pass(60_000); assert.deepEqual([asked.length, globalThis.__moves, places()], [3, 1, "1,2,0"], "there by itself");
  for (const redraw of met) redraw(); await pass(0); assert.equal(globalThis.__moves, 1, "Roblox draws a tile again: all in place, nothing is measured");
  row.children[0].style.order = ""; met[0](); await pass(0); assert.deepEqual([globalThis.__moves, places()], [2, "1,2,0"], "a new tile gets its place");
  await pass(600_000); assert.equal(asked.length, 3, "and then it is quiet");
  list = "lost"; change(); await pass(0); display = ""; await pass(15_000); assert.equal(asked.length, 4, "Roblox is drawing the row anew: nothing to ask for");
  display = "flex"; list = [2]; await pass(60_000); assert.deepEqual([asked.length, places()], [5, "1,0,2"], "the row is back: asked again");
  list = "lost"; change(); await pass(0); display = ""; change(); await pass(0);
  display = "flex"; list = [3]; await pass(15_000); assert.deepEqual([asked.length, places()], [7, "1,2,0"], "a newer look that found no row asks too, and it alone: the older one is over");
  await pass(600_000); assert.equal(asked.length, 7); life.abort();
});
test("player counts: a second tile of a game that is still being asked for gets its count too, a new tile looks at no older one, and coming back brings new numbers", async () => {
  // breaks when the numbers stay those of the first look, when the same game further down stays without a number, or when every new group of tiles goes through all older ones again
  const page = fakePage(), near = new Map(), asked = []; let answer, back, looks = 0, times = 100;
  const tile = (id) => page.el("div", { class: "sdui-game-tile" }, page.el("a", { href: `/games/${id}00/x?universeId=${id}` }), page.el("div", { class: "sdui-game-tile-footer" })), [one, same, other] = [7, 7, 8].map(tile);
  page.body.append(page.el("div", { class: "game-home-page-container" }, one, same, other));
  globalThis.__games = (ids) => { asked.push(ids); return new Promise((ok) => { answer = () => ok(new Map(ids.map((id) => [id, { playing: id * times }]))); }); };
  const m = await load("features/home-friends/home/counts.feature.ts", { stub: {
    "core/net": "export const whoIs = async () => 9; export class ApiError extends Error {}", "features/home-friends/data/api.shared": "export const games = (c, ids) => globalThis.__games(ids);",
    "ui": 'export const enter = async () => {}, icon = () => document.createElement("i"), pageCss = () => {};',
  } });
  const life = new AbortController(), come = async (el) => { near.get(el)(); for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r)); }, chips = () => [one, same, other].map((e) => e.querySelector(".rx-pc")?.textContent ?? null);
  await m.start({ signal: life.signal, undo() {}, back: (ms, run) => { back = run; }, after: (ms, run) => setTimeout(run), near: (el, run) => { near.set(el, run); return () => {}; }, each: (sel, run) => { for (const e of page.document.querySelectorAll(sel)) run(e); } });
  await come(one); const first = answer; await come(same); first(); await come(one); assert.deepEqual([asked, chips()], [[[7]], ["700", "700", null]]);
  const look = one.querySelectorAll; one.querySelectorAll = function (s) { looks++; return look.call(this, s); };
  await come(other); answer(); await new Promise((r) => setTimeout(r)); assert.deepEqual([looks, chips()], [0, ["700", "700", "800"]]);
  times = 10; back(); await come(one); assert.deepEqual([asked.slice(2), chips()], [[[7]], ["700", "700", "800"]], "the old ones stay until the answer"); answer(); await new Promise((r) => setTimeout(r)); assert.deepEqual(chips(), ["70", "70", "800"]);
});
