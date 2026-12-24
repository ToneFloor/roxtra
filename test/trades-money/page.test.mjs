// What is read from Roblox's trades page (its real shape: tradespage.mjs): the open tab, the rows, both sides with their Robux, and which trade is which row.
// Breaks if: "Total Value" or an item's price passes for Robux in the trade, a copy of an item is lost, a side is taken for the other, a slot that can't be read passes for an empty one,
// anything hangs on the site's language, or a row gets a trade that it only may be.
import test from "node:test"; import assert from "node:assert/strict"; import { fakePage, load } from "../kit.mjs";
import { DE, EN, maker, makingPage, nodePage } from "./tradespage.mjs";
const M = await load("", { code: `export * from "./features/trades-money/trades/page.shared"; export { sureMatches, wholeNumber } from "./features/trades-money/trades/reading";` });
const item = (assetId, recentAveragePrice = 1000) => ({ assetId, name: `Item ${assetId}`, recentAveragePrice });
const trade = (id, partner, mine, theirs) => ({ id, created: "2026-12-01T00:00:00Z", offers: [{ user: { id: 10, name: "me" }, robux: 0, userAssets: [], bundles: [], ...mine }, { user: { id: partner, name: `u${partner}` }, robux: 0, userAssets: [], bundles: [], ...theirs }] });
const ids = (list) => list.map((c) => c.id);

for (const [lang, words] of [["English", EN], ["German", DE]]) test(`tabs, rows and the opened trade: ${lang}`, () => {
  const world = { Inbound: [trade(1, 21, { userAssets: [item(5), item(5)], bundles: [item(7)] }, { userAssets: [item(6)], robux: 12_345 }), trade(2, 0), trade(3, 21)], Completed: [trade(4, 22)] }, R = nodePage(fakePage("https://www.roblox.com/trades"), world, { words });
  assert.deepEqual([M.tabsIn().open, M.tabsIn().els.length], ["Inbound", 4]);
  assert.deepEqual(M.rowsIn().map((r) => r.partner), [21, 21], "Roblox names no partner: no row of ours");
  const o = M.openedTrade(); assert.deepEqual([o.who, o.row, ids(o.give.cards), ids(o.give.bundles), o.give.robux, ids(o.get.cards), o.get.robux], [21, R.rows()[0], [5, 5], [7], 0, [6], 8641]); // 12,345 - 3,704
  assert.ok(o.give.cards[0].el.matches(".trade-item-card"));
  R.press(2); assert.deepEqual([M.tabsIn().open, M.openedTrade().who], ["Completed", 22]);
});
test("nothing is guessed: another number of tabs, a trade that is still read, one side only", () => {
  const R = nodePage(fakePage("https://www.roblox.com/trades"), { Inbound: [trade(1, 21)] }), [chip] = R.chips(), side = R.app.querySelectorAll(".trade-list-detail-offer")[1];
  side.remove(); assert.equal(M.openedTrade(), null); chip.remove(); assert.deepEqual([M.tabsIn().open, M.tabsIn().els], [null, []]);
  nodePage(fakePage("https://www.roblox.com/trades"), { Inbound: [trade(1, 21)] }, { wait: 1000 }); assert.deepEqual([M.rowsIn(), M.openedTrade()], [[], null]);
});
test("on a phone the opened trade is from the tab that was open", () => {
  const R = nodePage(fakePage("https://www.roblox.com/trades"), { Completed: [trade(1, 21)] }, { phone: true, open: "Completed" }); M.tabsIn(); R.open(R.rows()[0]); assert.deepEqual([M.tabsIn().open, M.openedTrade().row, M.openedTrade().who], ["Completed", null, 21]);
});
test("an offer that is being made: filled slots, their RAP, the Robux as typed", () => {
  const read = (give, get) => { const page = fakePage("https://www.roblox.com/users/42/trade"); page.body.append(maker(page.el)(makingPage(give, get))); const { give: a, get: b } = M.openedTrade(); return [a, b].map((s) => [s.cards.map((c) => [c.id, c.rap]), s.bundles.map((c) => [c.id, c.rap]), s.robux]); };
  assert.deepEqual(read({ userAssets: [item(5, 1100)], bundles: [item(7, 5000)] }, { userAssets: [item(6, 0), { name: "?" }], robux: "1000" }), [[[[5, 1100]], [[7, 5000]], 0], [[[6, null], [0, null]], [], 1000]]);
  assert.equal(read({ robux: "1.5k" }, {})[0][2], null);
});
test("the chip stands behind the date: at the end of its line, or right after it", () => {
  const R = nodePage(fakePage("https://www.roblox.com/trades"), { Inbound: [trade(1, 21)] }), [row] = R.rows(), date = row.querySelector(".trade-sent-date");
  let flex = null; globalThis.getComputedStyle = (e) => ({ display: e === flex ? "flex" : "block", flexDirection: "row", flexWrap: "nowrap" }); assert.deepEqual(M.chipPlace(row), { at: date, where: "afterend" }); flex = date.parentElement; assert.deepEqual(M.chipPlace(row), { at: flex, where: "beforeend" });
});
test("whole numbers as each language writes them; a short form is none", () => {
  for (const t of ["1,234", "1.234", "1 234", "1\u00a0234", "1\u202f234", "1’234", " 1234 "]) assert.equal(M.wholeNumber(t), 1234, JSON.stringify(t));
  assert.deepEqual(["12,34,567", "1.234.567", "500", "1.2K", "1.5", "10K+", "", undefined, "none"].map(M.wholeNumber), [1234567, 1234567, 500, null, null, null, null, null, null]);
});

// Rows and trades by their partner; a trade is "partner + number", newest first.
const match = (rows, trades) => Object.fromEntries([...M.sureMatches(rows.length, trades.length, (r, t) => rows[r] === trades[t][0])].map(([r, t]) => [r, trades[t]]));
test("which trade is which row: by partner and order, and only when nothing else is possible", () => {
  for (const [why, rows, trades, want] of [
    ["the same list", "baba", ["b2", "a2", "b1", "a1"], { 0: "b2", 1: "a2", 2: "b1", 3: "a1" }],
    ["the page shows the first two of three", "ba", ["b2", "a1", "b1"], { 0: "b2", 1: "a1" }],
    ["the page shows more than we have read", "bacdb", ["b2", "a1", "c1"], { 0: "b2", 1: "a1", 2: "c1" }],
    ["one more on the page: neither row of b", "bba", ["b1", "a1"], { 2: "a1" }],
    ["one more in our list: the row may be either", "b", ["b2", "b1"], {}],
    ["a new one of somebody else on top", "ba", ["c1", "b1", "a1"], { 0: "b1", 1: "a1" }],
    ["one is gone from the page", "ab", ["b2", "a1", "b1"], { 0: "a1", 1: "b1" }],
    ["one is gone from our list", "abc", ["a1", "c1"], { 0: "a1", 2: "c1" }],
    ["nobody we know", "xy", ["a1"], {}], ["nothing read", "ab", [], {}]]) assert.deepEqual(match([...rows], trades), want, why);
});
