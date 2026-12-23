// The results on Roblox's trade rows, after answers that were lost. The page itself is a stand-in: rows are given, not found.
// Breaks if: a list, its next page or a trade that failed for a moment stays without results until a press on a tab or a reload, or a clear no is asked again.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
import { v2 } from "./v2.mjs";

const stub = { ui: "export const enter = () => {}, pageCss = () => {}, tip = (e) => e;", "features/trades-money/trades/page.shared": `const w = () => globalThis.view; export const MARK = "data-rx-tn", ROW = "data-rx-trade", tabsIn = () => ({ els: [], open: "Inbound" }), appOf = () => document.body, openedTrade = () => null,
  rowsIn = (_app, names) => names.size ? w().rows.map((el) => ({ el, name: el })) : [], rowCount = (r) => r.length, rowText = (el) => el.getAttribute("title"), chipPlace = (r) => ({ el: r.el, end: true }), under = () => ({ at: document.body, where: "last" });` };
const me = { id: 10, name: "me", displayName: "me" }, item = (assetId, recentAveragePrice) => ({ id: assetId, assetId, name: "x", serialNumber: null, recentAveragePrice }), who = (id) => ({ id: 20 + id, name: `bob${id}`, displayName: `bob${id}` });
const deal = (id) => ({ id, status: "Open", created: "2026-12-01T00:00:00Z", offers: [{ user: me, userAssets: [item(1, 100)], robux: 0 }, { user: who(id), userAssets: [item(2, 200)], robux: 0 }] });

/** `lost(url)`: this answer doesn't come (`status`: or is a no). `pages`: the trades of each page of the list. */
async function open(t, { pages, lost, status = 503 }) {
  fakeChrome(); const page = fakePage("https://www.roblox.com/trades"), life = new AbortController();
  Object.defineProperty(Element.prototype, "dataset", { configurable: true, get() { return Object.fromEntries([...this.attrs].map(([k, v]) => [k.replace(/^data-/, ""), v])); } }); // enough to read a chip's
  const { start } = await load("features/trades-money/trades/native.feature.ts", { stub });
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() }); t.after(() => life.abort());
  globalThis.view = { rows: pages.flat().map((id) => page.el("li", { title: `bob${id}` })) }; page.body.append(...globalThis.view.rows);
  const asked = fakeRoblox((q) => { if (lost(q.url)) return { status };
    if (q.url.endsWith("/authenticated")) return { json: me };
    if (!/Inbound/.test(q.url)) return { json: v2(deal(Number(q.url.split("/").at(-1)))) };
    const n = Number(/cursor=(\d+)/.exec(q.url)?.[1] ?? 0); return { json: { data: pages[n].map((id) => ({ id, user: who(id), created: "2026-12-01T00:00:00Z", expiration: "2026-12-25T00:00:00Z", isActive: true, status: "Open" })), nextPageCursor: pages[n + 1] ? String(n + 1) : null } }; });
  const pass = async (ms) => { for (let i = 0; i < ms; i += 500) { t.mock.timers.tick(500); await new Promise(setImmediate); for (const r of globalThis.view.rows) page.scrollTo(r); await new Promise(setImmediate); } };
  const ctx = { signal: life.signal, page: { name: "trades" }, hit: null, get: (id) => id === "trades.fairBand" ? 5 : id === "trades.level" ? "advanced" : false, after: (ms, run) => { const id = setTimeout(run, ms); return () => clearTimeout(id); }, each() {}, on() {}, watch() {}, undo() {} };
  const started = start(ctx); await pass(1000); await started;
  return { page, pass, asked: (what) => asked.filter((q) => what.test(q.url)).length, chips: () => globalThis.view.rows.filter((r) => r.querySelector("[data-rx-tn=chip]")).length, known: () => globalThis.view.rows.filter((r) => r.getAttribute("data-rx-trade")).length };
}

test("a list that failed twice is asked for again when the user comes back to the tab", async (t) => {
  let up = false; const { page, pass, asked, chips } = await open(t, { pages: [[1]], lost: (url) => !up && /Inbound/.test(url) });
  await pass(100_000); const n = asked(/Inbound/); await pass(200_000); assert.equal(asked(/Inbound/), n, "it doesn't go on by itself"); assert.equal(chips(), 0);
  up = true; page.show(false); page.show(true); await pass(5000); assert.equal(chips(), 1);
});
test("so is one that fails again after that", async (t) => {
  let up = false; const { page, pass, chips } = await open(t, { pages: [[1]], lost: (url) => !up && /Inbound/.test(url) });
  await pass(100_000); page.show(false); page.show(true); await pass(100_000); up = true; page.show(false); page.show(true); await pass(5000); assert.equal(chips(), 1);
});
test("a next page that failed is asked for once more by itself", async (t) => {
  let up = false; const { pass, chips } = await open(t, { pages: [[1], [2]], lost: (url) => !up && /cursor=1/.test(url) });
  await pass(10_000); assert.equal(chips(), 1); up = true; await pass(40_000); assert.equal(chips(), 2);
});
// Breaks if a long list has results on its first 100 rows only, or if the reading never ends.
test("the list is read on while the page shows more rows than we have, up to 500 trades", async (t) => {
  const { pass, asked, known } = await open(t, { pages: Array.from({ length: 22 }, (_, p) => Array.from({ length: 25 }, (_, i) => p * 25 + i + 1)), lost: () => false });
  await pass(20_000); assert.deepEqual([asked(/Inbound/), known()], [20, 500]);
});
test("a trade that couldn't be read for a moment gets its result by itself", async (t) => {
  let up = false; const { pass, chips } = await open(t, { pages: [[1]], lost: (url) => !up && /trades\/1$/.test(url) });
  await pass(13_000); assert.equal(chips(), 0); up = true; await pass(20_000); assert.equal(chips(), 1);
});
test("a clear no about a trade is asked once", async (t) => {
  const { pass, asked } = await open(t, { pages: [[1]], lost: (url) => /trades\/1$/.test(url), status: 400 }); await pass(120_000); assert.equal(asked(/trades\/1$/), 1);
});
test("one that stays lost is asked for a few times, then when the user is back", async (t) => {
  let up = false; const { page, pass, asked, chips } = await open(t, { pages: [[1]], lost: (url) => !up && /trades\/1$/.test(url) });
  await pass(120_000); const n = asked(/trades\/1$/); await pass(300_000); assert.equal(asked(/trades\/1$/), n); assert.ok(n <= 9, `${n} requests`); // three tries, each of three requests
  up = true; page.show(false); page.show(true); await pass(5000); assert.equal(chips(), 1);
});
