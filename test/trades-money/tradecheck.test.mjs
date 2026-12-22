// The second result of a trade, "with demand and trend". Ported from PR #37, assertions unchanged.
// Breaks if: a projected item can end up good, a missing price gives a verdict, or demand and trend move the result by more than one step each.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";

const m = await load("features/trades-money/trades/check.ts");
const it = (name, worth, demand, trend, projected = false) => ({ name, worth, demand, trend, projected });
const o = (verdict) => ({ verdict, basis: "value", gave: 1, got: 1, diff: 0, pct: 0 });
const L = (v, g, r) => m.checkTrade(o(v), g, r)?.label;
const flat = it("Flat", 1000, 2, 2);

test("the value result alone", () => {
  assert.equal(L("fair", [flat], [flat]), "Even");
  assert.equal(L("win", [flat], [flat]), "Good trade");
  assert.equal(L("loss", [flat], [flat]), "Bad trade");
  assert.equal(L("unknown", [flat], [flat]), undefined);
  assert.equal(L("win", [flat], []), "Good trade"); // Robux only
});
test("demand moves it one step, either way", () => {
  assert.equal(L("fair", [flat], [it("A", 1000, 4, 2)]), "Leaning good");
  assert.equal(L("fair", [it("A", 1000, 4, 2)], [flat]), "Leaning bad");
  assert.equal(L("loss", [flat], [it("A", 1000, 4, 3)]), "Even"); // a small loss for better demand and a rising item: even, not good
  assert.equal(L("win", [it("A", 1000, 4, 2)], [it("Bad", 1200, 0, 0)]), "Even"); // a win on something falling with bad demand is no win
  assert.equal(L("fair", [flat], [flat, it("Small", 20, 0, 0)]), "Even"); // a cheap add does not swing it
  assert.equal(m.sideDemand([it("A", 1000, null, null), it("B", 100, 4, 2)]), null);
});
test("giving away a riser counts against, a faller counts for", () => {
  assert.equal(L("fair", [it("Up", 1000, 2, 3)], [flat]), "Leaning bad");
  assert.equal(L("fair", [it("Dn", 1000, 2, 0)], [flat]), "Leaning good");
});
test("projected items never end up good, and that is the first reason", () => {
  const p = m.checkTrade(o("win"), [flat], [it("Fake", 9000, 4, 3, true)]);
  assert.equal(p.label, "Leaning bad"); assert.match(p.notes[0].text, /Projected: Fake/);
});
test("every step has its reason", () => {
  assert.deepEqual(m.checkTrade(o("fair"), [it("Up", 1000, 4, 3)], [it("Dn", 1000, 1, 0), it("Wild", 100, 1, 4)]).notes.map((n) => [n.tone, n.text]), [
    ["bad", "You get worse demand (Amazing to Low), so it is harder to trade on."], ["bad", "Going down: Dn."], ["bad", "You give away something that is going up: Up."], ["info", "Price moves around: Wild."]]);
});
