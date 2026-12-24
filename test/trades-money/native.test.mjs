// Ported from test/unit/tradenative.test.mjs: same assertions, new code. Extra ones are in the other files of this folder.
import { old } from "./old.mjs";
// Values on Roblox's trade page and Completed history: pure logic in src/shared/tradeNative.ts.
import assert from "node:assert/strict";
const T = await old("tradeNative");
const Rl = await old("rolimons");
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { e.message = `${name}: ${e.message}`; throw e; } };

// Real Rolimons row shape: [name, acronym, rap, value, default_value, demand, trend, projected, hyped, rare, limitedVersion]
const ROL = Rl.parseRolimonsRows({
  1: ["Valued", "V", 1100, 1500, 1500, 3, 2, -1, -1, 1, 1],   // value 1500, rare, demand High, trend Stable
  2: ["Unvalued", "", 900, -1, 900, -1, -1, -1, -1, -1, 1],  // no value: worth = its RAP 900
  3: ["Proj", "", 2000, 1000, 1000, 1, 0, 1, -1, -1, 1],     // projected
});

t("card line helpers: short amounts, tooltip, nameless users", () => {
  assert.deepEqual([0, 6000, 99_999, 100_000, 1_250_000, 23_400_000].map(T.brief), ["R$ 0", "R$ 6,000", "R$ 99,999", "R$ 100K", "R$ 1.2M" /* changed: 1.25M, now the one short form of the whole extension */, "R$ 23.4M"]);
  assert.match(T.itemTitle(T.itemInfo(ROL.get(1))), /^Rolimons Value: R\$ 1,500\nRAP: R\$ 1,100\nDemand: High\nTrend: Stable\nFlags: Rare\n/);
  assert.deepEqual(T.namelessUsers([{ user: { id: 5, name: "", displayName: "" } }, { user: { id: 6, name: "x", displayName: "X" } }, { user: { id: 5, name: "" } }]), [5]);
});

t("itemInfo: value, RAP, labels and flags", () => {
  const a = T.itemInfo(ROL.get(1));
  assert.deepEqual([a.value, a.rap, a.worth, a.demand, a.trend, a.flags], [1500, 1100, 1500, "High", "Stable", ["Rare"]]);
  const b = T.itemInfo(ROL.get(2));
  assert.deepEqual([b.value, b.rap, b.worth, b.demand], [null, 900, 900, null]);
  assert.deepEqual(T.itemInfo(ROL.get(3)).flags, ["Projected"]);
  const c = T.itemInfo(undefined, 500);
  assert.deepEqual([c.value, c.rap, c.worth], [null, 500, 500], "not on Rolimons: Roblox RAP");
  assert.deepEqual([T.itemInfo(undefined).worth, T.itemInfo(undefined).rap], [0, null]);
  assert.equal(T.itemInfo(ROL.get(1), 1234).rap, 1234, "Roblox's RAP wins over Rolimons' copy");
});

t("sideSum + outcome: W/L in Robux and %, received Robux after the 30% fee", () => {
  const gave = T.sideSum([T.itemInfo(ROL.get(2))], 0, false);                    // value 900, rap 900
  const got = T.sideSum([T.itemInfo(ROL.get(1))], 100, true);                    // value 1500 + 70 net, rap 1100 + 70
  assert.equal(got.robuxNet, 70);
  const v = T.outcome(gave, got, "value", 5);
  assert.deepEqual([v.gave, v.got, v.diff, Math.round(v.pct), v.verdict], [900, 1570, 670, 74, "win"]);
  const r = T.outcome(gave, got, "rap", 5);
  assert.deepEqual([r.diff, r.verdict], [270, "win"]);
  const l = T.outcome(got, gave, "value", 5);
  assert.equal(l.verdict, "loss");
  assert.equal(T.signed(l.diff, l.pct), "-R$ 670 (-43%)");
  const fair = T.outcome(T.sideSum([T.itemInfo(undefined, 1000)], 0, false), T.sideSum([T.itemInfo(undefined, 1030)], 0, true), "rap", 5);
  assert.equal(fair.verdict, "fair");
  const unk = T.outcome(T.sideSum([T.itemInfo(undefined)], 0, false), got, "value", 5);
  assert.equal(unk.verdict, "unknown");
  assert.equal(T.chipLabel(unk), "Can't tell");
  assert.equal(T.chipLabel(v), "W +74%");
  assert.equal(T.chipLabel(l), "L -43%");
  assert.equal(T.chipLabel(fair), "Fair");
  const gift = T.outcome(T.sideSum([], 0, false), T.sideSum([T.itemInfo(undefined, 50)], 0, true), "rap", 5);
  assert.deepEqual([gift.pct, gift.verdict, T.chipLabel(gift)], [null, "unknown", "Can't tell"]); // changed: Roblox takes no trade with an empty side, so one we see is one we can't read
});

t("history: net over time, best and worst, unknown trades counted but not summed", () => {
  const h = T.history([
    { id: 1, at: "2026-11-03T00:00:00Z", diff: -300, partner: "c" },
    { id: 2, at: "2026-11-01T00:00:00Z", diff: 500, partner: "a" },
    { id: 3, at: "2026-11-02T00:00:00Z", diff: null, partner: "b" },
    { id: 4, at: "2026-11-04T00:00:00Z", diff: 20, partner: "d" },
  ]);
  assert.deepEqual([h.count, h.counted, h.net, h.wins, h.losses, h.best.id, h.worst.id], [4, 3, 220, 2, 1, 2, 1]);
  assert.deepEqual(h.series.map((p) => p.cum), [500, 200, 220]);
  const sp = T.sparkPath(h.series, 100, 20);
  assert.ok(sp.d.startsWith("M0 0") && sp.d.includes("L100 "), sp.d);
  assert.equal(sp.zero, 20, "all above zero: zero line at the bottom");
  assert.equal(T.sparkPath(h.series.slice(0, 1), 100, 20).d, "");
  assert.equal(T.history([]).best, null);
});
console.log(`tradenative.test: ${n} passed`);
