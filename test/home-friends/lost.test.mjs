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
async function friendsRow(t, { on, order = "", near = [1, 2], pins = [], api }) {
  const page = fakePage(), P = Object.getPrototypeOf(page.body), life = new AbortController();
  P.hasAttribute = function (k) { return this.getAttribute(k) !== null; };
  P.toggleAttribute = function (k, on) { if (on) this.setAttribute(k, ""); else this.removeAttribute(k); };
  P.after = function (e) { this.insertAdjacentElement("afterend", e); }; P.prepend = function (e) { this.insertAdjacentElement("afterbegin", e); };
  P.replaceChildren = function (...list) { for (const k of this.children) k.remove(); this.kids = []; this.append(...list); };
  Object.defineProperty(P, "firstElementChild", { get() { return this.children[0] ?? null; }, configurable: true });
  const friend = (id) => page.el("li", {}, page.el("div", { class: "tile" }, page.el("a", { id }), page.el("p", { class: "labels" }))), row = page.el("ul", { class: "row" }, friend(1), friend(2));
  page.body.append(row);
  globalThis.__api = api; globalThis.__pins = pins;
  const m = await load("", { code: 'export * from "./features/home-friends/home/row.feature"; export { again } from "./core/again";', stub: {
    "core/net": "export const whoIs = async () => 9;", "ui/toast.shared": "export const toast = () => {};", "ui/flow.shared": "export const reorder = (ul, move) => move(), tileButton = () => ({ el: Object.assign(document.createElement('i'), { classList: { add() {} } }), set() {} });",
    "ui": "export const enter = async () => {}, icon = () => {}, mask = (e) => e, tip = (e) => e, pageCss = () => {}, real = () => true;",
    "features/home-friends/home/dom": 'export const ROW = ".row", TILE = ".tile", LABELS = ".labels", LINK = "a", linkId = (a) => Number(a.id), wrapOf = (e) => e.parentElement, metaHeight = () => 16;',
    "features/home-friends/data/api.shared": "export const people = (c, ids) => globalThis.__api.people(ids), placeNames = 0, presences = (c, ids) => globalThis.__api.presences(ids), presencesNow = (c, ids) => globalThis.__api.presencesNow(ids);",
    "features/home-friends/data/store.shared": "export const onSaved = () => {}, readCats = async () => ({ defs: [], assign: {} }), readPins = async () => globalThis.__pins, setPin = 0, whyNot = 0;",
  } });
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const pass = async (ms) => { t.mock.timers.tick(ms); await new Promise(setImmediate); }, back = async () => { page.show(false); page.show(true); await pass(0); };
  // the browser says who is on screen a moment later, about everybody at once
  const looks = [], look = async () => { await pass(0); for (const run of looks.splice(0)) run(); await pass(0); }; let link;
  await m.start({
    signal: life.signal, get: (id) => id === "home.friendsOrder" ? order : on.includes(id), style: () => () => {}, undo() {}, watch() {}, on: (x, type, run) => x.addEventListener(type, run), after: (ms, run) => setTimeout(run, ms),
    near: (el, run) => { if (el === row || near.includes(Number(el.querySelector("a").id))) looks.push(run); return () => {}; }, again: (go) => m.again(life, "row", go),
    each: (sel, run) => { if (sel === "a") link = run; if (sel === "a" || sel === ".row") for (const e of document.querySelectorAll(sel)) run(e); },
  });
  await look();
  return { page, pass, back, life, come: async (id) => { const li = friend(id); row.append(li); link(li.querySelector("a")); await look(); }, tile: (id) => document.querySelectorAll(".tile").find((e) => e.querySelector("a").id === String(id)) };
}
test("friends row: a lost request goes out again; whom Roblox leaves out is asked for twice more, then never", async (t) => {
  const asked = []; let answer = () => { throw Object.assign(new Error("lost"), { status: 503 }); };
  const { pass, back, life } = await friendsRow(t, { on: ["home.usernames"], api: { people: async (ids) => { asked.push(ids); return answer(); } } });
  await pass(15_000); await pass(60_000);
  assert.deepEqual(asked, Array(3).fill([1, 2]), "lost three times");
  await pass(600_000); assert.equal(asked.length, 3, "quiet until the user comes back");
  answer = () => new Map([[1, { name: "ann" }]]);
  await back();
  assert.deepEqual(asked.slice(3), [[1, 2]]); assert.deepEqual(document.querySelectorAll(".rx-hm-user").map((e) => e.textContent), ["@ann"]);
  await pass(20_000); await pass(60_000);
  assert.deepEqual(asked.slice(4), [[2], [2]], "only the one Roblox left out");
  await pass(600_000); await back(); await pass(600_000);
  assert.equal(asked.length, 6, "then never");
  life.abort();
});
const all = (ids, kind) => new Map(ids.map((i) => [i, { kind, location: "" }])), playing = (page) => page.el("div", { class: "avatar-status" }, page.el("i", { class: "icon-game" }));
test("friends row: a pinned friend is asked about though a row of its own hides the tile; badges in a hidden tab wait for one question on the way back", async (t) => {
  // breaks when the pinned row can't hear that its friend started to play, or when every badge puts one more request in the line of a hidden tab
  const first = [], again = [];
  const { page, pass, life, tile } = await friendsRow(t, { on: ["home.status", "home.pins"], near: [2], pins: [1], api: { presences: async (ids) => { first.push(ids); return all(ids, "offline"); }, presencesNow: async (ids) => { again.push(ids); return all(ids, "ingame"); } } });
  assert.deepEqual(first.flat().sort(), [1, 2]);
  await pass(600); page.show(false);
  for (const id of [1, 2]) { tile(id).append(playing(page)); await pass(0); await pass(600); }
  assert.deepEqual(again, [], "hidden");
  page.show(true); await pass(600); assert.deepEqual(again, [[1, 2]], "one question for both");
  await pass(600); assert.equal(again.length, 1); life.abort();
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
  await pass(600);
  for (const id of [1, 2]) tile(id).append(playing(page));
  await pass(0); await pass(600); assert.deepEqual([again.length, lines()], [1, ["Offline", "Offline"]], "lost");
  lost = false; await pass(15_000);
  assert.deepEqual([again, lines()], [[[1, 2], [1, 2]], ["In a game", "In a game"]]);
  await pass(60_000); await pass(600); assert.equal(again.length, 2, "then quiet"); life.abort();
});
test("Continue: one address per visit, a new one for the next visit", async () => {
  const { recentUrl } = await load("features/home-friends/home/recent.shared.ts"), first = {}, second = {};
  assert.equal(recentUrl(first), recentUrl(first));
  assert.notEqual(recentUrl(first), recentUrl(second));
});
