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
test("friends row: a lost request goes out again; whom Roblox leaves out is asked for twice more, then never", async (t) => {
  const page = fakePage(), P = Object.getPrototypeOf(page.body), asked = [], life = new AbortController();
  P.hasAttribute = function (k) { return this.getAttribute(k) !== null; };
  P.toggleAttribute = function (k, on) { if (on) this.setAttribute(k, ""); else this.removeAttribute(k); };
  P.after = function (e) { this.insertAdjacentElement("afterend", e); }; P.prepend = function (e) { this.insertAdjacentElement("afterbegin", e); };
  page.body.append(page.el("ul", { class: "row" }, ...[1, 2].map((id) => page.el("li", {}, page.el("div", { class: "tile" }, page.el("a", { id }), page.el("p", { class: "labels" }))))));
  let answer = () => { throw Object.assign(new Error("lost"), { status: 503 }); };
  globalThis.__ask = async (ids) => { asked.push(ids); return answer(); };
  const m = await load("", { code: 'export * from "./features/home-friends/home/row.feature"; export { again } from "./core/again";', stub: {
    "core/net": "export const whoIs = async () => 9;", "ui/toast.shared": "export const toast = () => {};", "ui/flow.shared": "export const reorder = (ul, move) => move(), tileButton = () => {};",
    "ui": "export const enter = async () => {}, icon = () => {}, mask = (e) => e, tip = (e) => e, pageCss = () => {}, real = () => true;",
    "features/home-friends/home/dom": 'export const ROW = ".row", TILE = ".tile", LABELS = ".labels", LINK = "a", linkId = (a) => Number(a.id), wrapOf = (e) => e.parentElement, metaHeight = () => 16;',
    "features/home-friends/data/api.shared": "export const people = (c, ids) => globalThis.__ask(ids), placeNames = 0, presences = 0, presencesNow = 0;",
    "features/home-friends/data/store.shared": "export const onSaved = () => {}, readCats = async () => ({ defs: [], assign: {} }), readPins = async () => [], setPin = 0, whyNot = 0;",
  } });
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const pass = async (ms) => { t.mock.timers.tick(ms); await new Promise(setImmediate); }, back = async () => { page.show(false); page.show(true); await pass(0); };
  await m.start({
    signal: life.signal, get: (id) => id === "home.usernames", style: () => () => {}, undo() {}, watch() {}, on: (x, type, run) => x.addEventListener(type, run), after: (ms, run) => setTimeout(run, ms),
    near: (el, run) => { run(); return () => {}; }, each: (sel, run) => { if (sel === "a") for (const a of document.querySelectorAll(sel)) run(a); }, again: (go) => m.again(life, "row", go),
  });
  await pass(0); await pass(15_000); await pass(60_000);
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
test("Continue: one address per visit, a new one for the next visit", async () => {
  const { recentUrl } = await load("features/home-friends/home/recent.shared.ts"), first = {}, second = {};
  assert.equal(recentUrl(first), recentUrl(first));
  assert.notEqual(recentUrl(first), recentUrl(second));
});
