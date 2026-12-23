// New checks for money. Each one names the break it catches.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const F = "features/trades-money/";
const S = await load(F + "money/sum.ts"), N = await load("core/format.ts"), X = await load("", { code: `export * from "./${F}transactions/records.ts"; export * from "./${F}transactions/parse.ts";` });

const item = (assetId, rap) => ({ id: assetId, assetId, name: `I${assetId}`, recentAveragePrice: rap });
const trade = (mine, theirs, robuxMine = 0, robuxTheirs = 0) => ({ id: 1, offers: [{ user: { id: 10, name: "me" }, bundles: [], userAssets: mine, robux: robuxMine }, { user: { id: 20, name: "bob" }, bundles: [], userAssets: theirs, robux: robuxTheirs }] });

test("an amount of Robux nobody can read makes the trade unknown, not a win or a loss (breaks if it counts as 0)", () => {
  for (const bad of [null, NaN, -5, "1.2K"]) {
    assert.equal(S.summarize(trade([item(1, 1000)], [item(2, 5000)], 0, bad), 10).verdict, "unknown", String(bad));
    assert.equal(S.summarize(trade([item(1, 1000)], [item(2, 5000)], bad, 0), 10).verdict, "unknown", String(bad));
  }
  assert.equal(S.chipLabel(S.outcome(S.sideSum([{ rap: 5, worth: 5 }], null, false), S.sideSum([{ rap: 50, worth: 50 }], 0, true), "rap")), "Can't tell");
});
test("an amount with a price missing is Unknown or a least amount (breaks if it reads as R$ 0, or as the whole sum)", () => {
  const side = (...raps) => S.sideSum(raps.map((rap) => ({ rap, worth: rap ?? 0 })), 0, false), say = (s) => S.known(s.rap, s.unknownRap);
  assert.deepEqual([say(side(null)), say(side(900, null)), say(side(900)), say(side())], ["Unknown", "at least R$ 900", "R$ 900", "R$ 0"]);
});
test("card, chip and panel say the same about one trade, with and without a Rolimons row (breaks if one of them prices items its own way)", () => {
  const rows = new Map([[1, { value: 1500, defaultValue: 1500, rap: 1200, demand: 3, trend: 2, flags: [] }]]), t = trade([item(1, 1000)], [item(2, 2000)], 0, 300);
  const worthOf = (a) => S.itemInfo(rows.get(a.assetId), a.recentAveragePrice).worth;
  const sum = S.summarize(t, 10, 5, { basis: "value", worthOf });
  const side = (o, receiving) => S.sideSum(o.userAssets.map((a) => S.itemInfo(rows.get(a.assetId), a.recentAveragePrice)), o.robux, receiving);
  const card = S.outcome(side(t.offers[0], false), side(t.offers[1], true), "value");
  assert.deepEqual([sum.giveTotal, sum.getTotal, sum.verdict], [card.gave, card.got, card.verdict]);
  assert.deepEqual([card.gave, card.got], [1500, 2210], "item 2 is not on Rolimons: Roblox's own RAP counts");
});
test("the 30% fee: only on what I receive, always rounded down", () => {
  assert.deepEqual([0, 1, 3, 10, 99, 1_000_001].map(S.robuxAfterTax), [0, 0, 2, 7, 69, 700_000]);
  assert.deepEqual([1234, -50, 0, -0.2].map(N.robux), ["R$ 1,234", "-R$ 50", "R$ 0", "R$ 0"]);
  const s = S.summarize(trade([], [], 1000, 1000), 10);
  assert.deepEqual([s.giveTotal, s.getTotal], [1000, 700]);
  assert.equal(S.summarize(trade([], [], 1000, 1000), 10, 5, { afterTax: false }).getTotal, 1000, "the user counts without the fee");
});
test("one short number form: cut, never rounded up", () => {
  assert.deepEqual([0, 999, 1239, 12_995, 99_999, 999_950, 1_999_999, 2.5e9, -4560, -0.2].map((n) => N.short(n)), ["0", "999", "1.2K", "12.9K", "99.9K", "999.9K", "1.9M", "2.5B", "-4.5K", "0"]);
});
test("two currencies are never added up", () => {
  const row = (id, amount, type) => ({ idHash: id, transactionType: "DevEx", created: "2026-12-01T00:00:00Z", currency: { amount, type } });
  const t = X.grandTotals(X.normaliseAll([row("a", 350, "USD"), row("b", 100_000, "Robux")]));
  assert.deepEqual(t, { count: 2, spent: 100_000, earned: 0, net: -100_000, pending: 0, other: 1 });
});
test("a side is never guessed", () => {
  const t = trade([item(1, 1)], [item(2, 2)]);
  for (const me of [null, 0, 99]) assert.equal(S.summarize(t, me), null);
  t.offers[1].user.id = 10; assert.equal(S.summarize(t, 10), null, "me on both sides");
});
