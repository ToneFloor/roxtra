// Ported from test/unit/rolimons.test.mjs: same assertions, new code. Extra ones are in the other files of this folder.
import { old } from "./old.mjs";
// Pure Rolimons logic: row parsing, labels, value-or-RAP choice, fetch policy, and its use in trade totals / risk.
import assert from "node:assert/strict";
const r = await old("rolimons");
const t = await old("trade");
const k = await old("tradeRisk");

// ── parsing: the real row shape (11 values) ──
const domino = ["Domino Crown", "DC", 5726071, 24000000, 24000000, 0, 2, -1, -1, 1, 1];
const unvalued = ["Red Baseball Cap", "", 1560, -1, 1560, -1, -1, -1, -1, -1, 1];
const proj = ["Golden Crown", "", 14932, 14000, 14000, 2, 2, 1, -1, -1, 2];
let d = r.parseRolimonsRow(1031429, domino);
assert.deepEqual([d.name, d.acronym, d.rap, d.value, d.defaultValue, d.demand, d.trend, d.projected, d.rare, d.version], ["Domino Crown", "DC", 5726071, 24000000, 24000000, 0, 2, false, true, 1]);
let u = r.parseRolimonsRow(1028606, unvalued);
assert.equal(u.value, null, "-1 means not valued, never a number");
assert.equal(u.demand, null); assert.equal(u.trend, null, "-1 = unassigned");
assert.equal(r.parseRolimonsRow(1081300, proj).projected, true);
assert.equal(r.parseRolimonsRow(1081300, proj).version, 2);
assert.equal(r.parseRolimonsRow(5, ["x", "", 1, 1]), null, "short row rejected");
assert.equal(r.parseRolimonsRow(5, ["x", "", "1", 1, 1, 1, 1, 1, 1, 1, 1]), null, "string RAP rejected");
assert.equal(r.parseRolimonsRow(0, unvalued), null);
assert.equal(r.parseRolimonsRow(5, [...unvalued.slice(0, 10)]).version, 1, "10-value row (older shape) still parses");
const map = r.parseRolimonsRows({ "1": domino, "2": ["bad"], "x": unvalued, "3": unvalued });
assert.deepEqual([...map.keys()], [1, 3], "malformed rows and non-numeric ids skipped");
assert.equal(r.isRolimonsTable({ success: true, item_count: 1, items: { 1: domino } }), true);
assert.equal(r.isRolimonsTable({ success: false, items: {} }), false);
assert.equal(r.isRolimonsTable({ success: true, items: [] }), false);
assert.equal(r.isRolimonsTable(null), false);

// ── labels ──
assert.deepEqual([0, 1, 2, 3, 4].map(r.demandLabel), ["Terrible", "Low", "Normal", "High", "Amazing"]);
assert.deepEqual([0, 1, 2, 3, 4].map(r.trendLabel), ["Lowering", "Unstable", "Stable", "Raising", "Fluctuating"]);
assert.equal(r.demandLabel(null), null); assert.equal(r.trendLabel(9), null);

// ── value-or-RAP: THE fallback cases (each breaks if the order is wrong) ──
const valued = r.parseRolimonsRow(1, domino), plain = r.parseRolimonsRow(2, unvalued);
assert.deepEqual(r.itemWorth(valued, 5000000), { amount: 24000000, source: "value" }, "valued: Rolimons Value, not RAP");
assert.deepEqual(r.itemWorth(plain, 1500), { amount: 1560, source: "default" }, "unvalued: default_value (Rolimons RAP), never -1 or 0");
assert.deepEqual(r.itemWorth(undefined, 800), { amount: 800, source: "rap" }, "not in the table: Roblox RAP from the trade");
assert.deepEqual(r.itemWorth(undefined, null), { amount: 0, source: "none" });
assert.deepEqual(r.itemWorth(undefined, 0), { amount: 0, source: "none" });
const zero = r.parseRolimonsRow(3, ["Z", "", 0, -1, 0, -1, -1, -1, -1, -1, 1]);
assert.deepEqual(r.itemWorth(zero, 700), { amount: 700, source: "rap" }, "Rolimons row with nothing priced falls through to Roblox RAP");
assert.equal(r.parseBasis("rap"), "rap"); assert.equal(r.parseBasis("value"), "value"); assert.equal(r.parseBasis(undefined), "value", "default is Value");

// ── age text ──
assert.deepEqual(r.creditParts(10_000_000, 10_000_000 - 3 * 60_000, false), ["Values from ", "Rolimons", ", updated 3m ago"]);
assert.match(r.creditParts(10_000_000, 10_000_000 - 3 * 60_000, true)[2], /couldn't be reached/);

// ── fetch policy ──
const T = 1_700_000_000_000, M = 60_000;
let m = r.emptyRolMeta();
assert.equal(r.planRolFetch(m, T), "fetch", "never fetched: fetch");
m = r.rolMetaAfter(m, T, r.classifyRolStatus(200, 'W/"a"'));
assert.deepEqual([m.etag, m.fetchedAt, m.failed], ['W/"a"', T, false]);
assert.equal(r.planRolFetch(m, T + 9 * M + 59_000), "serve", "inside 10 minutes: no fetch");
assert.equal(r.planRolFetch(m, T + 10 * M), "fetch", "after 10 minutes: fetch");
m = r.rolMetaAfter(m, T + 10 * M, r.classifyRolStatus(304));
assert.deepEqual([m.etag, m.fetchedAt, m.lastAttempt, m.failed], ['W/"a"', T + 10 * M, T + 10 * M, false], "304 keeps the ETag and refreshes 'confirmed'");
assert.equal(r.planRolFetch(m, T + 12 * M), "serve");
m = r.rolMetaAfter(m, T + 20 * M, r.classifyRolStatus(500));
assert.deepEqual([m.failed, m.backoffUntil, m.fetchedAt], [true, 0, T + 10 * M], "5xx: failed flag, old copy stays, no long back-off");
assert.deepEqual([r.planRolFetch(m, T + 20 * M + 59_000), r.planRolFetch(m, T + 21 * M)], ["serve", "fetch"], "after an error: once more a minute later");
{ let e = m; const waits = []; for (let i = 0; i < 6; i++) { let s = 60; while (r.planRolFetch(e, e.lastAttempt + s * 1000) === "serve") s += 60; waits.push(s / 60); e = r.rolMetaAfter(e, e.lastAttempt + s * 1000, r.classifyRolStatus(500)); } assert.deepEqual(waits, [1, 2, 4, 8, 10, 10], "errors in a row: slower, never slower than the usual 10 minutes"); }
for (const code of [429, 403]) {
  const b = r.rolMetaAfter(m, T + 40 * M, r.classifyRolStatus(code));
  assert.equal(b.backoffUntil, T + 70 * M, `${code}: 30 minute back-off`);
  assert.equal(r.planRolFetch(b, T + 69 * M), "serve"); assert.equal(r.planRolFetch(b, T + 70 * M), "fetch");
}
assert.equal(r.rolMetaAfter(m, T, r.classifyRolStatus(429, null, 3600)).backoffUntil, T + 3600_000, "a longer Retry-After wins");
assert.equal(r.planRolFetch({ ...r.emptyRolMeta(), lastAttempt: T + 5 * M }, T), "fetch", "clock moved backwards: one attempt allowed");

// ── trade totals: Value vs RAP ──
const me = { id: 10, name: "me" }, them = { id: 20, name: "them" };
const a = (assetId, rap, extra = {}) => ({ id: assetId, assetId, name: "Item " + assetId, recentAveragePrice: rap, ...extra });
const trade = (mine, theirs, robux = 0) => ({ id: 1, offers: [{ user: me, bundles: [], userAssets: mine, robux: 0 }, { user: them, bundles: [], userAssets: theirs, robux }] });
const table = r.parseRolimonsRows({ 1: ["Mine", "", 1000, 1500, 1500, 2, 2, -1, -1, -1, 1], 2: ["Theirs", "", 900, -1, 900, 2, 2, -1, -1, -1, 1], 6: ["Proj", "", 900, 1000, 1000, 1, 0, 1, -1, -1, 1] });
const valueOf = (x) => r.itemWorth(table.get(x.assetId), x.recentAveragePrice).amount;
// give asset 1 (RAP 1000 / Value 1500); get asset 2 (RAP 800 / default 900) + 300 Robux (210 after tax)
const tr = trade([a(1, 1000)], [a(2, 800)], 300);
let s = t.summarize(tr, 10, 5);
assert.equal(s.basis, "rap"); assert.equal(s.giveValueTotal, null, "no valueOf: RAP only, exactly as before");
assert.equal(s.verdict, "fair"); assert.equal(s.giveTotal, 1000); assert.equal(s.getTotal, 1010);
s = t.summarize(tr, 10, 5, { valueOf, basis: "value" });
assert.deepEqual([s.giveRapTotal, s.getRapTotal, s.giveValueTotal, s.getValueTotal], [1000, 1010, 1500, 1110], "both totals exact (Robux taxed in both)");
assert.deepEqual([s.basis, s.giveTotal, s.getTotal, s.diff, s.verdict], ["value", 1500, 1110, -390, "loss"], "verdict flips to loss on Value (fair on RAP)");
s = t.summarize(tr, 10, 5, { valueOf, basis: "rap" });
assert.deepEqual([s.basis, s.verdict, s.giveValueTotal], ["rap", "fair", 1500], "basis=rap: verdict on RAP, Value still shown");
// item missing from Rolimons falls back to its Roblox RAP on the Value basis
s = t.summarize(trade([a(77, 400)], [a(2, 800)]), 10, 5, { valueOf, basis: "value" });
assert.deepEqual([s.giveTotal, s.getTotal], [400, 900], "unlisted item counts at its RAP");
// nothing priced at all -> unknown on both bases
s = t.summarize(trade([a(77, null)], [a(78, null)]), 10, 5, { valueOf, basis: "value" });
assert.equal(s.verdict, "unknown");
// my side is found by id even when listed second (Value basis)
s = t.summarize({ id: 2, offers: [{ user: them, bundles: [], userAssets: [a(2, 800)], robux: 0 }, { user: me, bundles: [], userAssets: [a(1, 1000)], robux: 0 }] }, 10, 5, { valueOf });
assert.deepEqual([s.giveValueTotal, s.getValueTotal], [1500, 900]);

// ── risk: projected received item ──
const none = new Map();
const L = k.RISK_LEVELS, flat = new Map([[6, { level: L[0], score: 0, reasons: [], insufficient: false, metrics: {} }]]);
const tr3 = trade([a(5, 500)], [a(6, 900)]);
let risk = k.assessTrade(tr3, 10, flat);
assert.equal(risk.level, L[0]);
risk = k.assessTrade(tr3, 10, flat, { projected: (id) => table.get(id)?.projected === true });
assert.equal(risk.level, L[4]); assert.equal(risk.score, 1);
assert.match(risk.reasons[0], /Item 6 is flagged as projected on Rolimons/);
assert.ok(!risk.reasons.some((x) => /stable prices/.test(x)), "no 'stable' line next to a projected warning");
// a projected item I GIVE does not raise the risk of what I receive
risk = k.assessTrade(trade([a(6, 900)], [a(5, 500)]), 10, new Map([[5, flat.get(6)]]), { projected: (id) => id === 6 });
assert.equal(risk.level, L[0], "only received items count");
// a projected item with no sales history still counts
risk = k.assessTrade(tr3, 10, none, { projected: (id) => id === 6 });
assert.equal(risk.level, L[4]);
// small projected share is weighted by RAP like every other item
risk = k.assessTrade(trade([a(5, 500)], [a(6, 100), a(9, 9900)]), 10, new Map([[6, flat.get(6)], [9, { ...flat.get(6) }]]), { projected: (id) => id === 6 });
assert.equal(risk.level, L[0], "R$ 100 of R$ 10,000 barely moves the score (0.01)");
assert.match(risk.reasons[0], /Item 6 is flagged as projected/, "but it is still listed");
// ── one player (recorded response in test/fixtures/rolimons-player.json) ──
import fs from "node:fs";
const rec = JSON.parse(fs.readFileSync("test/fixtures/rolimons-player.json", "utf8"));
assert.deepEqual(r.parseRolimonsPlayer(rec), { value: 1356466797, rap: 432413636 });
assert.equal(r.parseRolimonsPlayer({ ...rec, privacy_enabled: true }), null, "private inventory: nothing to show");
assert.equal(r.parseRolimonsPlayer({ ...rec, terminated: true }), null);
assert.equal(r.parseRolimonsPlayer({ ...rec, success: false }), null);
assert.equal(r.parseRolimonsPlayer({ ...rec, value: 0, rap: 0 }), null, "no limiteds: hidden");
assert.deepEqual(r.parseRolimonsPlayer({ success: true, value: "5", rap: 7 }), { value: 0, rap: 7 }, "a string value is not trusted");
assert.equal(r.parseRolimonsPlayer(null), null);
assert.equal(r.rolimonsPlayerLink(42), "https://www.rolimons.com/player/42");
console.log("rolimons.test ok");
