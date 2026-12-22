// Dollars next to a Limited's value. Ported from PR #37. Breaks if: a missing value reads as $0, the rate changes, or "not a sale price" is lost.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";

const m = await load("features/trades-money/money/usd.ts");
test("dollars at the fixed rates", () => {
  assert.equal(m.usdText(6000, "buy"), "≈ $75.00");
  assert.equal(m.usdText(6000, "devex"), "≈ $22.80");
  assert.equal(m.usdText(1_000_000, "buy"), "≈ $12,500"); // no cents on big amounts
});
test("nothing for no value, and nothing while off", () => {
  for (const none of [0, null, undefined, -5, NaN]) assert.equal(m.usdText(none, "buy"), "");
  assert.equal(m.usdText(6000, "off"), "");
  assert.equal(m.usdText(6000, "nonsense") + m.usdTitle("nonsense"), "");
});
test("it says what it is", () => {
  assert.equal(m.usdTitle("buy"), "What this many Robux cost to buy at $0.0125 each. Not a sale price.");
  assert.match(m.usdTitle("devex"), /DevEx at \$0\.0038.*Not a sale price/);
});
