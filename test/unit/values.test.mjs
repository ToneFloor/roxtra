// Rolimons-style value UI: pure logic in src/shared/values.ts (totals, sorting, best items, the trade bar, K/M numbers),
// the inventory grid's Value sort (src/shared/inventory.ts) and the W/L maths the trade card and list chips use.
import test from "node:test";
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (file) => {
  const out = await esbuild.build({ entryPoints: [file], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
};
const V = await load("src/shared/values.ts");
const Rl = await load("src/shared/rolimons.ts");
const T = await load("src/shared/tradeNative.ts");
const I = await load("src/shared/inventory.ts");

// [name, acronym, rap, value, default_value, demand, trend, projected, hyped, rare, limitedVersion]
const ROL = Rl.parseRolimonsRows({
  1: ["Dominus", "D", 9_000_000, 12_000_000, 12_000_000, 4, 2, -1, -1, 1, 1],
  2: ["Fedora", "", 15_000, -1, 15_500, 1, 0, -1, -1, -1, 1],
  3: ["Pumped", "", 50_000, 20_000, 20_000, 0, 1, 1, -1, -1, 1],
});
const page = V.parseCollectibles({ nextPageCursor: "c2", data: [
  { userAssetId: 11, serialNumber: 7, assetId: 1, name: "Dominus", recentAveragePrice: 9_100_000, assetStock: 26, isOnHold: false },
  { userAssetId: 12, serialNumber: null, assetId: 2, name: "Fedora", recentAveragePrice: 14_000 },
  { userAssetId: 13, assetId: 2, name: "Fedora", recentAveragePrice: 14_000, serialNumber: 3 },
  { userAssetId: 14, assetId: 3, name: "Pumped", recentAveragePrice: 52_000, isOnHold: true },
  { userAssetId: 15, assetId: 9, name: "Unknown", recentAveragePrice: 0 },
  { assetId: "bad" }, null,
] });

test("abbr: K/M/B, never rounds up into the next unit", () => {
  assert.deepEqual([0, 999, 1000, 1234, 12_345, 123_456, 999_999, 1_000_000, 1_234_567, 12_345_678, 2_500_000_000, -4_560].map(V.abbr),
    ["0", "999", "1K", "1.23K", "12.3K", "123K", "999K", "1M", "1.23M", "12.3M", "2.5B", "-4.56K"]);
  assert.equal(V.exact(1234567.4), "R$ 1,234,567");
});

test("parseCollectibles: rows, cursor, malformed rows skipped", () => {
  assert.equal(page.next, "c2");
  assert.equal(page.rows.length, 5);
  assert.deepEqual(page.rows[0], { assetId: 1, userAssetId: 11, name: "Dominus", serial: 7, rap: 9_100_000, stock: 26, held: false });
  assert.equal(page.rows[3].held, true);
  assert.equal(page.rows[4].rap, null);
  assert.equal(V.parseCollectibles({ data: [], nextPageCursor: null }).next, null);
  assert.equal(V.parseCollectibles({ errors: [] }), null);
});

test("valueRows + valueTotals: Value, else Rolimons RAP, else Roblox RAP; per copy", () => {
  const rows = V.valueRows(page.rows, ROL);
  assert.deepEqual(rows.map((r) => [r.value, r.source]), [[12_000_000, "value"], [15_500, "default"], [15_500, "default"], [20_000, "value"], [0, "none"]]);
  assert.deepEqual(rows[3].flags, ["Projected"]);
  assert.equal(rows[0].demand, "Amazing");
  const t = V.valueTotals(rows);
  assert.deepEqual(t, { count: 5, value: 12_000_000 + 31_000 + 20_000, rap: 9_100_000 + 28_000 + 52_000, valued: 2, unpriced: 1, projected: 1 });
  // no Rolimons at all: Value falls back to Roblox RAP
  const raw = V.valueTotals(V.valueRows(page.rows, new Map()));
  assert.equal(raw.value, raw.rap);
  assert.equal(raw.valued, 0);
});

test("sortValued: value / RAP / name, unpriced last, stable", () => {
  const rows = V.valueRows(page.rows, ROL);
  assert.deepEqual(V.sortValued(rows, "value").map((r) => r.userAssetId), [11, 14, 12, 13, 15]);
  assert.deepEqual(V.sortValued(rows, "value", "asc").map((r) => r.userAssetId), [12, 13, 14, 11, 15]);
  assert.deepEqual(V.sortValued(rows, "rap").map((r) => r.userAssetId), [11, 14, 12, 13, 15]);
  assert.deepEqual(V.sortValued(rows, "name").map((r) => r.name), ["Dominus", "Fedora", "Fedora", "Pumped", "Unknown"]);
  assert.notEqual(V.sortValued(rows, "value"), rows);
});

test("bestItems: distinct items by Value, copies counted, lowest serial kept, unpriced dropped", () => {
  const best = V.bestItems(V.valueRows(page.rows, ROL), 5);
  assert.deepEqual(best.map((b) => [b.row.assetId, b.copies]), [[1, 1], [3, 1], [2, 2]]);
  assert.equal(best[2].row.serial, 3);
  assert.equal(V.bestItems(V.valueRows(page.rows, ROL), 1).length, 1);
});

test("barSplit: shares of give/get, sums to 100, empty = 50/50", () => {
  assert.deepEqual(V.barSplit(900, 1200), { give: 42.9, get: 57.1 });
  assert.deepEqual(V.barSplit(0, 0), { give: 50, get: 50 });
  assert.deepEqual(V.barSplit(0, 10), { give: 0, get: 100 });
  const b = V.barSplit(1, 2); assert.equal(Math.round((b.give + b.get) * 10), 1000);
});

test("slim round trip (sessionStorage cache)", () => {
  for (const r of page.rows) assert.deepEqual(V.unslim(V.slim(r)), r);
});

test("W/L maths of the trade card and chips: Value basis, received Robux after fee or not", () => {
  const give = T.sideSum([T.itemInfo(ROL.get(2), 14_000)], 0, false);           // 15,500 value
  const getTaxed = T.sideSum([T.itemInfo(ROL.get(3), 52_000)], 1000, true);     // 20,000 + 700
  const getGross = T.sideSum([T.itemInfo(ROL.get(3), 52_000)], 1000, false);    // 20,000 + 1000
  const o = T.outcome(give, getTaxed, "value", 5);
  assert.equal(o.diff, 5_200); assert.equal(o.verdict, "win"); assert.equal(T.chipLabel(o), "W +34%");
  assert.equal(T.outcome(give, getGross, "value", 5).diff, 5_500);
  const r = T.outcome(give, getTaxed, "rap", 5);
  assert.equal(r.diff, 52_700 - 14_000);
  const loss = T.outcome(getTaxed, give, "value", 5);
  assert.equal(loss.verdict, "loss"); assert.equal(T.chipLabel(loss), "L -25%");
});

test("inventory grid: Value sort (valueDesc), rows without a value last", () => {
  const row = (k, value, order) => ({ key: k, assetId: order + 1, userAssetId: null, name: k, at: null, serial: null, stock: null, rap: null, price: null, offSale: false, limited: true, held: false, creator: "", value, order });
  const out = I.sortRows([row("a", 10, 0), row("b", null, 1), row("c", 30, 2), row("d", 0, 3), row("e", 20, 4)], "valueDesc").map((r) => r.key);
  assert.deepEqual(out, ["c", "e", "a", "b", "d"]);
  assert.ok(I.SORT_KEYS.includes("valueDesc"));
});
