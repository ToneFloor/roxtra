// The price on game cards. Breaks if a game that Roblox left out of its answer is remembered as free (a paid game then has no price for ten
// minutes, on every page), or if it is asked for without end.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakePage, load } from "../kit.mjs";

test("a left-out game is not free: asked again, three times at most", async () => {
  const page = fakePage(), T = globalThis.T = { asked: [], rows: { 1: { id: 1, price: 799 }, 3: { id: 3, price: null } } }, kept = {}, waits = [];
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } } });
  const m = await load("", { code: `export * from "./features/catalog-buying/cards/paid.feature"; export { each } from "./core/dom";`, stub: {
    "ui": "export const enter = async () => {}, pageCss = () => {};",
    "core/net": "export const viewer = () => 10, read = async (_, __, o) => o.parse([]);",
    "core/lookups": "export const experience = async (_, id) => { T.asked.push(id); return T.rows[id] ?? null; };" } });
  const cards = [1, 2, 3, 4].map((id) => page.el("a", { class: "game-card-link", id, href: `/games/${id}/x` }, page.el("div", { class: "game-card-thumb-container" })));
  page.body.append(...cards.map((a) => page.el("li", {}, a)));
  const tags = () => cards.map((a) => a.querySelector(".rx-paid")?.textContent ?? ""), next = async () => { for (const go of waits.splice(0)) go(); await page.calm(); };
  m.start({ signal: new AbortController().signal, each: (sel, run, o) => m.each(sel, run, o?.attrs), near: (_, run) => { run(); return () => {}; }, after: (_, go) => { waits.push(go); return () => {}; } });
  await page.calm(); await next();
  assert.deepEqual(tags(), ["R$ 799", "", "", ""]);
  assert.deepEqual(Object.keys(JSON.parse(kept["rx.paid.v2@10"])), ["1", "3"], "3 is free: remembered; 2 and 4 are not known");
  T.rows[2] = { id: 2, price: 25 };
  for (let i = 0; i < 9; i++) await next(); // each wait of 30 s, then the request
  assert.deepEqual(tags(), ["R$ 799", "R$ 25", "", ""]);
  assert.deepEqual(T.asked, [1, 2, 3, 4, 2, 4, 4]);
});
