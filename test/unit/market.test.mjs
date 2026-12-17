import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/market.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const day = (i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString();
const prices = Array.from({ length: 60 }, (_, i) => ({ value: i < 30 ? 100 : 150, date: day(i) }));
const vols = Array.from({ length: 60 }, (_, i) => ({ value: 2, date: day(i) }));
const w = m.windowStats(prices, vols, 30);
assert.deepEqual([w.low, w.high, w.avg, w.volume, w.volPerDay], [150, 150, 150, 60, 2]);
const all = m.windowStats(prices, vols, 365);
assert.deepEqual([all.low, all.high, all.avg, all.days], [100, 150, 125, 365]);
assert.equal(m.windowStats([], [], 30), null);
assert.equal(Math.round(m.trendPct(prices, 14)), 0);           // flat inside the last 28 days
assert.equal(Math.round(m.trendPct(prices, 30)), 50);  // clean 100→150 step
assert.equal(m.trendPct(prices.slice(0, 10), 14), null);
assert.equal(m.premiumPct(90, 100), -10);
assert.equal(m.premiumPct(0, 100), null);
assert.equal(m.fmtPct(-10), "-10.0%"); assert.equal(m.fmtPct(5), "+5.0%");
// Trading gaps must not pull older sales into a window measured in calendar days.
const sparse = prices.filter((_, i) => i % 2 === 1);
assert.deepEqual(m.windowStats(sparse, vols, 30), w);
assert.equal(m.trendPct(sparse), 0);
console.log("market unit tests: PASS");
