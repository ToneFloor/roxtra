// New checks for the risk score, the rules and reading Roblox's trade list. Each one names the break it catches.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const F = "./features/trades-money/trades/";
const { calculateItemRisk, assessTrade, levelOf, RISK_LEVELS } = await load("", { code: `export * from "${F}risk.ts";` });
const { evaluateTrade, normalizeRules, parseAutomation, batchToDecline } = await load("", { code: `export * from "${F}rules.ts";` });
const { matchRows } = await load("", { code: `export * from "${F}reading.ts";` });

const DAY = 86_400_000, NOW = Date.parse("2026-12-21T12:00:00Z");
const daily = (end, value) => Array.from({ length: 180 }, (_, i) => ({ date: new Date(end - i * DAY).toISOString(), value }));
const trade = (robux = 0) => ({ id: 1, offers: [{ user: { id: 10, name: "me" }, bundles: [], robux: 0, userAssets: [{ id: 1, assetId: 1, name: "A", recentAveragePrice: 1000 }] }, { user: { id: 20, name: "bob" }, bundles: [], robux, userAssets: [{ id: 2, assetId: 2, name: "B", recentAveragePrice: 500 }] }] });

test("sales data that stopped never reads as safe (breaks if old points count as a stable price)", () => {
  for (const [name, end] of [["frozen since 2025-01-31", Date.parse("2025-01-31T00:00:00Z")], ["last sale 31 days ago", NOW - 31 * DAY]]) {
    const r = calculateItemRisk(daily(end, 1000), { rap: 9000, bestPrice: 900 }, daily(end, 3), NOW);
    assert.equal(r.insufficient, true, name);
    const t = assessTrade(trade(), 10, new Map([[2, r]]));
    assert.equal(t.level, "Not enough sales data", name); assert.ok(!t.reasons.some((x) => /stable/.test(x)), name);
  }
  assert.equal(calculateItemRisk(daily(NOW, 1000), { rap: 9000, bestPrice: 900 }, daily(NOW, 3), NOW).insufficient, false, "the same prices, up to date, are judged");
});
test("a real warning is not hidden behind 'not enough data'", () => {
  const t = trade(); t.offers[0].userAssets[0].serialNumber = 3;
  assert.equal(assessTrade(t, 10, new Map()).level, RISK_LEVELS[2], "low serial given away");
});
test("rules about value stay silent while Rolimons values are missing (breaks if they fall back to RAP)", () => {
  const rules = normalizeRules({ maxLossPct: 10, minGainPct: 0, minRap: 900, maxLossRobux: 1 });
  const d = evaluateTrade(trade(), 10, rules, { waiting: true });
  assert.deepEqual([d.decline, d.waiting, batchToDecline([d])], [false, true, []]); assert.match(d.notes.join(), /wait for Rolimons/);
  assert.equal(evaluateTrade(trade(), 10, rules).decline, true, "RAP chosen on purpose: judged");
  assert.equal(evaluateTrade(trade(), 10, normalizeRules({ maxLossPct: 10, blockedUserIds: [20] }), { waiting: true }).decline, true, "a blocked user needs no value");
});
test("Robux nobody can read: no value rule fires, and no 'wants more Robux' either", () => {
  const t = trade(null), all = normalizeRules({ maxLossPct: 1, minGainPct: 50, minRap: 0, maxRobuxDemanded: 0 });
  assert.equal(evaluateTrade(t, 10, all).decline, false);
  t.offers[0].robux = null; assert.match(evaluateTrade(t, 10, all).notes.join(), /couldn't be read/);
});
test("saved rules of 0.8.0 come back the same", () => {
  const saved = { rules: { ...normalizeRules({ maxLossPct: 10, whitelist: "Bob,5", autoCancelOutbound: true }) }, audit: [{ at: "x", tradeId: 1, userId: 2, userName: "n", mode: "live", outcome: "declined", reasons: ["r"] }], evaluated: [1, 2] };
  assert.deepEqual(parseAutomation(structuredClone(saved)), saved);
  assert.deepEqual(parseAutomation({ audit: "x", evaluated: [1, "2", NaN] }).evaluated, [1]);
});
test("a chip lands on its own row (breaks if a name matches inside another word)", () => {
  assert.deepEqual([...matchRows(["Bobby 12/20/26", "Bob 12/19/26"], [{ id: 1, user: { name: "bob" } }, { id: 2, user: { name: "bobby" } }])], [[1, 1], [0, 2]]);
  assert.deepEqual([...matchRows(["Alice Completed", "Ted Completed"], [{ id: 7, user: { name: "ted" } }])], [[1, 7]]);
  assert.deepEqual([...matchRows(["Bob_2 Open"], [{ id: 1, user: { name: "bob" } }])], [], "no row is better than the wrong row");
  assert.deepEqual([...matchRows(["@Bob12/19/26"], [{ id: 1, user: { name: "bob" } }])], [], "glued text is unsure");
  const bob = (id) => ({ id, user: { name: "bob" } }), ann = { id: 9, user: { name: "ann" } };
  assert.deepEqual([...matchRows(["Bob Dec 1", "Ann Dec 1", "Bob Dec 2"], [bob(2), ann, bob(1)])], [[0, 2], [1, 9], [2, 1]], "same count: page order");
  assert.deepEqual([...matchRows(["Bob new", "Bob old", "Ann"], [bob(1), ann])], [[2, 9]], "a trade we have not read: neither Bob row gets the other's result");
  assert.deepEqual([...matchRows(["Bob"], [bob(2), bob(1)])], [], "Bob's newest may be gone from the page: nobody can say which one this is");
  assert.deepEqual([...matchRows(["Bob", "Ann"], [bob(2), ann, bob(1)])], [[0, 2], [1, 9]], "the page shows the first two of three: Bob's older trade is further down");
  assert.deepEqual([...matchRows(["Ann", "Bob"], [bob(2), ann, bob(1)])], [[0, 9]], "Bob's first is gone: his other row gets no chip of the wrong trade");
});

// ── the score's own numbers ──
const mix = (value, count = () => 3) => [Array.from({ length: 180 }, (_, i) => ({ date: new Date(NOW - i * DAY).toISOString(), value: value(i) })), Array.from({ length: 180 }, (_, i) => ({ date: new Date(NOW - i * DAY).toISOString(), value: count(i) }))];
const score = ([points, sold], ctx = {}) => calculateItemRisk(points, { rap: 1000, bestPrice: null, ...ctx }, sold, NOW), steady = mix(() => 1000);
test("where each level starts, from both sides (breaks if a border moves or belongs to the level below)", () => {
  for (const [i, border] of [0.15, 0.35, 0.55, 0.75].entries()) assert.deepEqual([levelOf(border - 0.0001), levelOf(border)], [RISK_LEVELS[i], RISK_LEVELS[i + 1]], String(border));
});
test("each sign alone is seen and named (breaks if one is dropped, or turns up in a steady market)", () => {
  const calm = score(steady); assert.deepEqual([calm.level, calm.reasons], ["Calm", [{ text: "Its price is steady.", type: "good" }]]);
  for (const [name, r, words, least] of [
    ["jump", score(mix((i) => (i < 14 ? 1500 : 1000)), { rap: 1500 }), /last sales are 50% above the usual/, 0.25],
    ["fall", score(mix((i) => (i < 14 ? 500 : 1000)), { rap: 500 }), /last sales are 50% below the usual/, 0.15],
    ["unrest", score(mix((i) => (i < 14 ? (i % 2 ? 820 : 1180) : 1000))), /moves far more than before/, 0.15],
    ["RAP above the sales", score(steady, { rap: 1500 }), /RAP is 50% above what people really pay/, 0.35],
    ["lowest resale", score(steady, { bestPrice: 600 }), /lowest resale is 40% below its RAP/, 0.1],
    ["slower", score(mix(() => 1000, (i) => (i < 14 ? (i ? 0 : 1) : 3))), /less often than before/, 0.15],
    ["faster", score(mix(() => 1000, (i) => (i < 14 ? 4 : 1))), /more often than before/, 0.1],
    ["a dear burst", score(mix((i) => (i < 3 ? 1600 : 1000), (i) => (i < 3 ? 60 : 1))), /Many copies sold at a high price/, 0.2],
  ]) { const bad = r.reasons.filter((x) => x.type === "bad"); assert.ok(bad.some((x) => words.test(x.text)), `${name}: ${JSON.stringify(r)}`); assert.ok(r.score >= least - 1e-9 && r.score < 0.75, `${name}: ${r.score}`); }
});
test("a wild price is no gentle rise (breaks if the good sign hides the unrest, and the trade reads as stable)", () => {
  const r = score(mix((i) => (i < 14 ? (i % 2 ? 820 : 1180) : 1000))); assert.ok(!r.reasons.some((x) => /gently/.test(x.text)), JSON.stringify(r)); assert.notEqual(r.level, "Calm");
  assert.ok(!assessTrade(trade(), 10, new Map([[2, r]])).reasons.some((x) => /stable prices/.test(x)));
});
test("a fair trade gets the best level and a clearly unfair one the worst (breaks if the weights can't tell them apart)", () => {
  const pushed = score(mix((i) => (i < 10 ? 3000 : 1000), (i) => (i < 5 ? 60 : 1)), { rap: 2600, bestPrice: 1100 }), dear = score(steady, { rap: 2000, bestPrice: 900 });
  assert.equal(pushed.level, "Extreme"); assert.equal(dear.level, "Extreme", "twice what anybody pays, and to be had for less than half");
  const of = (r) => assessTrade(trade(), 10, new Map([[2, r]])).level; assert.deepEqual([of(score(steady)), of(pushed), of(dear)], ["Calm", "Extreme", "Extreme"]);
});
