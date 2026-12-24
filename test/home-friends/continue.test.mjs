// The Continue row: a short game counts, and switching off cleans up in the middle of a redraw.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, load } from "../kit.mjs";

async function row(t, lists) {
  const page = fakePage(), life = new AbortController(), P = Object.getPrototypeOf(page.body), asked = [], undo = [], on = new Set(["home.continueAccurate", "home.continueRefresh"]);
  P.hasAttribute = function (k) { return this.getAttribute(k) !== null; };
  P.toggleAttribute = function (k, yes) { if (yes) this.setAttribute(k, ""); else this.removeAttribute(k); };
  globalThis.getComputedStyle = () => ({ display: "flex" });
  const tile = (id) => page.el("div", { id: "collection-carousel-item" }, page.el("div", { class: "sdui-game-tile" }, page.el("a", { class: "sdui-game-tile-primary", href: `/games/${id}00/x?universeId=${id}` })));
  const box = page.el("div", { "data-rx-hs": "sort:continue" }, tile(1), tile(2), tile(3));
  page.body.append(box);
  globalThis.__read = async () => { asked.push(Date.now()); return { sorts: [{ sortId: "RecentlyVisited", games: lists[Math.min(asked.length, lists.length) - 1].map((id) => ({ universeId: id, rootPlaceId: id * 100 })) }] }; };
  const m = await load("", { code: 'export * from "./features/home-friends/home/continue.feature"; export { again, back } from "./core/again";', stub: {
    "core/net": "export const whoIs = async () => 9, read = async (c, url, o) => o.parse(await globalThis.__read(url));", "ui": "export const icon = 0, mask = 0, pageCss = () => {};",
    "ui/flow.shared": "export const reorder = async (el, change) => change();", "features/servers/public": "export const dayKey = 0;",
    "features/home-friends/data/api.shared": "export const gameIcon = 0;", "features/home-friends/home/playtime-store": "export const myDays = 0;",
  } });
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  const pass = async (ms = 0) => { t.mock.timers.tick(ms); for (let i = 0; i < 8; i++) await new Promise(setImmediate); };
  await m.start({ signal: life.signal, page: {}, get: (id) => on.has(id), watch() {}, undo: (run) => undo.push(run), each() {}, after: (ms, run) => { const x = setTimeout(run, ms); return () => clearTimeout(x); },
    back: (ms, run) => m.back(() => { run(); return true; }, life.signal, ms), again: (go) => m.again(life, "continue", go) });
  await pass();
  return { page, box, asked, on, pass, places: () => box.children.map((e) => e.style.order ?? "").join(), hidden: () => box.children.map((e) => e.hasAttribute("data-rx-cont-off")), end: () => { life.abort(); for (const run of undo) run(); } };
}
const MINUTE = 60_000;

test("Continue: back within a minute asks once when the minute is over, not while nobody looks, and not when it is off by then", async (t) => {
  const r = await row(t, [[3], [2], [1]]), short = async () => { r.page.leave(); await r.pass(10); r.page.come(); await r.pass(10); };
  assert.deepEqual([r.asked.length, r.places()], [1, "1,2,0"]);
  await short(); await short(); assert.equal(r.asked.length, 1, "too soon");
  await r.pass(MINUTE); assert.deepEqual([r.asked.length, r.places()], [2, "1,0,2"], "several returns, one question");
  await r.pass(MINUTE * 5); assert.equal(r.asked.length, 2, "then quiet");
  r.page.leave(); r.page.come(); await r.pass(); assert.equal(r.asked.length, 3, "a later return at once");
  await short(); r.page.leave(); await r.pass(MINUTE); assert.equal(r.asked.length, 3, "nobody looks");
  r.page.come(); await r.pass(); assert.equal(r.asked.length, 4, "the next return");
  await short(); r.on.delete("home.continueRefresh"); await r.pass(MINUTE); assert.equal(r.asked.length, 4, "off by then");
  r.end();
});
test("Continue: back within a minute, seen before the window has the focus, is served too, and once", async (t) => {
  // breaks when the end of the minute waits for the focus: getting it later is no return of its own, so nobody would ask any more
  const r = await row(t, [[3], [2]]);
  r.page.leave(); await r.pass(10); r.page.show(true); r.page.document.hasFocus = () => false;
  await r.pass(MINUTE); assert.deepEqual([r.asked.length, r.places()], [2, "1,0,2"]);
  r.page.document.hasFocus = () => true; dispatchEvent(new Event("focus")); await r.pass(MINUTE * 2); assert.equal(r.asked.length, 2, "the focus after it asks nothing more");
  r.end();
});
test("Continue: switched off while a tile has no link yet, every tile is as Roblox drew it", async (t) => {
  const r = await row(t, [[3, 1]]);
  assert.equal(r.places(), "1,2,0");
  r.box.children[1].querySelector("a").removeAttribute("href");
  r.end(); assert.deepEqual([r.places(), r.hidden()], [",,", [false, false, false]]);
});
