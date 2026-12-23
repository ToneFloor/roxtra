// Ported from test/unit/itemvalue.test.mjs: same assertions, new code. Extra ones are in the other files of this folder.
import { old } from "./old.mjs";
// Limited value card maths (src/shared/itemValue.ts): chart series merge + RAP estimate, ranges, value vs RAP, resellers, K/M figures.
import assert from "node:assert/strict";
const m = await old("itemValue");

const d = (n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString();

// ── mergeSeries: one row per day, oldest first, prices and volumes joined, duplicates merged ──
{
  const prices = [{ date: d(2), value: 200 }, { date: d(0), value: 100 }, { date: d(1), value: 0 }, { date: "bad", value: 5 }, { date: d(2), value: 210 }];
  const vols = [{ date: d(0), value: 1 }, { date: d(1), value: 3 }, { date: d(2), value: 2 }, { date: d(2), value: 1 }, { date: d(-1), value: 4 }];
  const rows = m.mergeSeries(prices, vols);
  assert.deepEqual(rows.map((r) => r.day), ["2025-12-31", "2026-01-01", "2026-01-02", "2026-01-03"], "sorted, bad dates dropped");
  assert.deepEqual(rows.map((r) => r.price), [null, 100, null, 210], "0 = no sale; the last duplicate price wins");
  assert.deepEqual(rows.map((r) => r.volume), [4, 1, 3, 3], "volumes of one day add up");
  // RAP: starts at the first price; a volume-only day keeps it; 3 sales at 210 = three 10% steps from 100
  assert.equal(rows[1].rap, 100);
  assert.equal(rows[2].rap, 100, "a day without a price keeps the estimate");
  assert.equal(rows[3].rap, Math.round(210 + (100 - 210) * 0.9 ** 3));
  assert.equal(rows[0].rap, 100, "a volume-only day before the first price borrows the first estimate");
}
{
  // a day with a price but no recorded volume counts as one sale (one step)
  const rows = m.mergeSeries([{ date: d(0), value: 1000 }, { date: d(1), value: 2000 }], []);
  assert.deepEqual(rows.map((r) => r.rap), [1000, 1100]);
  assert.deepEqual(m.mergeSeries([], []), []);
}

// ── ranges / lastDays / yRange ──
{
  const long = Array.from({ length: 365 }, (_, i) => ({ date: d(i), value: 100 + i }));
  const rows = m.mergeSeries(long, long.map(({ date }) => ({ date, value: 1 })));
  assert.equal(m.spanDays(rows), 365);
  assert.deepEqual(m.ranges(rows).map((r) => r.label), ["30D", "90D", "180D", "All"]);
  assert.deepEqual(m.ranges(rows.slice(-150)).map((r) => r.label), ["30D", "90D", "180D"], "no All when the data is 180 days or less");
  assert.equal(m.lastDays(rows, 30).length, 30);
  assert.equal(m.lastDays(rows, 30)[0].day, rows[335].day, "counted back from the last day");
  assert.equal(m.lastDays(rows, 0).length, 365, "0 = everything");
  // a gap in the data does not widen a window
  const gappy = m.mergeSeries([{ date: d(0), value: 1 }, { date: d(100), value: 2 }, { date: d(110), value: 3 }], []);
  assert.deepEqual(m.lastDays(gappy, 30).map((r) => r.price), [2, 3]);
  const y = m.yRange(m.mergeSeries([{ date: d(0), value: 100 }, { date: d(1), value: 200 }], []), [300, null, -1]);
  assert.ok(y.lo < 100 && y.lo >= 0 && y.hi > 300, JSON.stringify(y));
  assert.deepEqual(m.yRange([], []), { lo: 0, hi: 1 });
  const flat = m.yRange(m.mergeSeries([{ date: d(0), value: 50 }], []));
  assert.ok(flat.hi > flat.lo, "one value still has height");
}

// ── value math ──
{
  const f = m.valueFacts(300000, 276000, 285000);
  assert.equal(f.valueVsRap.abs, 24000); assert.equal(f.valueVsRap.pct.toFixed(2), "8.70");
  assert.equal(f.bestVsWorth.abs, -15000); assert.equal(f.bestVsWorth.pct, -5); assert.equal(f.worthBasis, "value");
  const n = m.valueFacts(null, 1000, 900);
  assert.equal(n.valueVsRap, null, "not valued: no value vs RAP");
  assert.equal(n.worthBasis, "rap"); assert.equal(n.bestVsWorth.pct, -10, "best price is then compared with RAP");
  assert.deepEqual(m.valueFacts(null, 0, null), { valueVsRap: null, bestVsWorth: null, worthBasis: null });
  assert.equal(m.diff(0, 5), null); assert.equal(m.diff(5, null), null);
}

// ── resellers ──
{
  assert.deepEqual(m.resellerSummary({ data: [{ price: 300 }, { price: 120 }, { price: "x" }, { price: -1 }, null], nextPageCursor: "abc" }), { count: 2, more: true, best: 120 });
  assert.deepEqual(m.resellerSummary({ data: [] }), { count: 0, more: false, best: null });
  assert.equal(m.resellerSummary({ errors: [] }), null);
  assert.equal(m.resellerSummary(null), null);
  assert.equal(m.resellerText({ count: 100, more: true, best: 1 }), "100+ resellers");
  assert.equal(m.resellerText({ count: 1, more: false, best: 1 }), "1 reseller");
  assert.equal(m.resellerText({ count: 0, more: false, best: null }), "No resellers");
  assert.ok(m.isCollectibleId("0e2a1c7d-6f2b-4e1a-9d5c-1b2c3d4e5f60"));
  assert.ok(!m.isCollectibleId("../../x") && !m.isCollectibleId(5));
}

// ── figures: K/M with exact values elsewhere, signs ──
{
  const cases = [[0, "0"], [950, "950"], [999, "999"], [1000, "1K"], [1234, "1.2K"], [12500, "12.5K"], [125000, "125K"], [999949, "999.9K"], [999999, "999.9K"] /* changed: cut, never rounded up, one digit behind the point */, [1250000, "1.2M"], [24000000, "24M"], [1.5e9, "1.5B"], [-24000, "-24K"]];
  for (const [n, s] of cases) assert.equal(m.short(n), s, `short(${n})`);
  assert.equal(m.robux(1234567.4), "R$ 1,234,567");
  assert.equal(m.pct(8.695), "+8.7%"); assert.equal(m.pct(-5), "-5.0%"); assert.equal(m.pct(0), "0.0%");
  assert.equal(m.signedShort(24000), "+R$ 24K"); assert.equal(m.signedShort(-1500), "-R$ 1.5K" /* changed: one minus sign everywhere */);
  assert.deepEqual([null, 0, 2, 4, 9].map(m.demandBars), [0, 1, 3, 5, 5]);
}
console.log("itemvalue: ok");

// ── yRange ignores a lone outlier sale (owner 2026-12-19: one "R$ 1" day stretched the axis to 0) ──
{
  const d2 = (i) => new Date(Date.UTC(2026, 6, 1) + i * 86_400_000).toISOString();
  const pts = Array.from({ length: 60 }, (_, i) => ({ date: d2(i), value: 1000 + (i % 7) * 10 }));
  pts[30] = { date: d2(30), value: 1 };
  const y = m.yRange(m.mergeSeries(pts, []));
  assert.ok(y.lo > 500 && y.hi < 1200, JSON.stringify(y));
}
