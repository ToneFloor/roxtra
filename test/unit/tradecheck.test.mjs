// Demand + trend verdict (src/shared/tradeCheck.ts). Run: node test/unit/tradecheck.test.mjs
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/tradeCheck.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const it = (name, worth, demand, trend, projected = false) => ({ name, worth, demand, trend, projected });
const o = (verdict) => ({ verdict, basis: "value", gave: 1, got: 1, diff: 0, pct: 0 });
const L = (v, g, r) => m.checkTrade(o(v), g, r)?.label;
const flat = it("Flat", 1000, 2, 2);
assert.equal(L("fair", [flat], [flat]), "Even");
assert.equal(L("win", [flat], [flat]), "Good trade");
assert.equal(L("loss", [flat], [flat]), "Bad trade");
assert.equal(L("unknown", [flat], [flat]), undefined);
// demand moves a fair trade one step, either way
assert.equal(L("fair", [flat], [it("A", 1000, 4, 2)]), "Leaning good");
assert.equal(L("fair", [it("A", 1000, 4, 2)], [flat]), "Leaning bad");
// a small value loss for better demand and a rising item is even, not good
assert.equal(L("loss", [flat], [it("A", 1000, 4, 3)]), "Even");
// a win on something falling with bad demand is no longer a win
assert.equal(L("win", [it("A", 1000, 4, 2)], [it("Bad", 1200, 0, 0)]), "Even");
// giving away a riser counts against, giving away a faller counts for
assert.equal(L("fair", [it("Up", 1000, 2, 3)], [flat]), "Leaning bad");
assert.equal(L("fair", [it("Dn", 1000, 2, 0)], [flat]), "Leaning good");
// projected items never end up good
const p = m.checkTrade(o("win"), [flat], [it("Fake", 9000, 4, 3, true)]);
assert.equal(p.label, "Leaning bad"); assert.match(p.notes[0].text, /Projected: Fake/);
// a cheap add with other demand does not swing it; unrated worth means no comparison
assert.equal(L("fair", [flat], [flat, it("Small", 20, 0, 0)]), "Even");
assert.equal(m.sideDemand([it("A", 1000, null, null), it("B", 100, 4, 2)]), null);
assert.equal(L("win", [flat], []), "Good trade"); // Robux only
console.log("tradecheck ok");
