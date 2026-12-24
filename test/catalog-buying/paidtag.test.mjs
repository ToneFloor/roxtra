// The price on game cards. Breaks if a game that Roblox left out of its answer is remembered as free (a paid game then has no price for ten
// minutes, on every page), or if it is asked for without end, or never again after its answers got lost. Or if the price stays after the game was bought in another tab, or goes with a lost answer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, load } from "../kit.mjs";

test("a left-out game is not free: asked again, three times at most; and a bought one loses its price", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const page = fakePage(), T = globalThis.T = { asked: [], rows: { 1: { id: 1, price: 799 }, 3: { id: 3, price: null } } }, kept = {}, waits = [];
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } } });
  const m = await load("", { code: `export * from "./features/catalog-buying/cards/paid.feature"; export { each } from "./core/dom";`, stub: {
    "ui": "export const enter = async () => {}, onScreen = (r) => !r.away, pageCss = () => {};",
    "core/net": "export const viewer = () => 10, read = async (_, __, o) => { if (T.lost) throw T.lost; return o.parse((T.mine ?? []).map((universeId) => ({ universeId, isPlayable: true }))); };",
    "core/lookups": "export const experience = async (_, id) => { T.asked.push(id); return T.rows[id] ?? null; };" } });
  const cards = [1, 2, 3, 4].map((id) => page.el("a", { class: "game-card-link", id, href: `/games/${id}/x` }, page.el("div", { class: "game-card-thumb-container" })));
  page.body.append(...cards.map((a) => page.el("li", {}, a)));
  const tags = () => cards.map((a) => a.querySelector(".rx-paid")?.textContent ?? ""), next = async () => { for (const go of waits.splice(0)) go(); await page.calm(); };
  m.start({ signal: new AbortController().signal, each: (sel, run, o) => m.each(sel, run, o?.attrs), near: (_, run) => { run(); return () => {}; }, after: (_, go) => { waits.push(go); return () => {}; }, back: (_, run) => { T.back = run; } });
  await page.calm(); await next();
  assert.deepEqual(tags(), ["R$ 799", "", "", ""]);
  assert.deepEqual(Object.keys(JSON.parse(kept["rx.paid.v2@10"])), ["1", "3"], "3 is free: remembered; 2 and 4 are not known");
  T.rows[2] = { id: 2, price: 25 };
  for (let i = 0; i < 9; i++) await next(); // each wait of 30 s, then the request
  assert.deepEqual(tags(), ["R$ 799", "R$ 25", "", ""]);
  assert.deepEqual(T.asked, [1, 2, 3, 4, 2, 4, 4]);
  for (const a of cards) a.getBoundingClientRect = () => ({ away: a === cards[3] });
  T.rows[4] = { id: 4, price: 60 }; T.back(); await next();
  assert.deepEqual([tags(), T.asked.slice(7)], [["R$ 799", "R$ 25", "", "R$ 60"], [4]], "the lost one, also off the screen; 3 is free, 1 and 2 were asked a moment ago");
  t.mock.timers.tick(61_000); T.mine = [1]; T.lost = new Error("500"); T.back(); await next();
  assert.deepEqual([tags(), T.asked.slice(8)], [["R$ 799", "R$ 25", "", "R$ 60"], [1, 2]], "a lost answer takes nothing away");
  T.lost = null; await next(); await next(); assert.deepEqual(tags(), ["", "R$ 25", "", "R$ 60"], "bought in another tab");
  t.mock.timers.tick(61_000); T.rows[2] = { id: 2, price: 40 }; T.back(); await next();
  assert.deepEqual([tags()[1], cards[1].querySelector(".rx-paid").title], ["R$ 40", "This game costs 40 Robux, paid once"], "another price: words and tooltip follow");
  const n = T.asked.length; t.mock.timers.tick(660_000); T.back(); await next(); assert.deepEqual(T.asked.slice(n), [2], "11 minutes later: what is free or yours is not asked about again");
});
