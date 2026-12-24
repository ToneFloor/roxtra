// Ported from test/unit/tradeRules.test.mjs: same assertions, new code. Extra ones are in the other files of this folder.
import { old } from "./old.mjs";
import assert from "node:assert/strict";
const m = await old("tradeRules");

const me = { id: 10, name: "me" }, them = { id: 20, name: "them", displayName: "Them" };
const a = (rap, assetId = 1, name = "x") => ({ id: assetId, assetId, name, recentAveragePrice: rap });
const trade = (mine, theirs, id = 7) => ({ id, offers: [{ user: me, bundles: [], robux: 0, ...mine }, { user: them, bundles: [], robux: 0, ...theirs }] });
const R = (o) => ({ ...m.emptyRules(), ...o });
const ev = (t, rules, my = 10) => m.evaluateTrade(t, my, rules);

// no rules -> never declines
assert.equal(m.hasAnyRule(m.emptyRules()), false);
assert.equal(ev(trade({ userAssets: [a(1000)] }, { userAssets: [a(1)] }), m.emptyRules()).decline, false);

// min gain: -10% fails a +0 minimum, +5% passes
const lose10 = trade({ userAssets: [a(1000)] }, { userAssets: [a(900)] });
const gain5 = trade({ userAssets: [a(1000)] }, { userAssets: [a(1050)] });
let d = ev(lose10, R({ minGainPct: 0 }));
assert.equal(d.decline, true); assert.match(d.reasons[0], /-10(\.0+)?%.*\b0(\.0+)?%/); // names the result and the limit
assert.equal(ev(gain5, R({ minGainPct: 0 })).decline, false);
assert.equal(ev(gain5, R({ minGainPct: 10 })).decline, true);

// max loss: boundary is inclusive (exactly -10% with limit 10 is kept)
assert.equal(ev(lose10, R({ maxLossPct: 10 })).decline, false);
assert.equal(ev(lose10, R({ maxLossPct: 9 })).decline, true);

// a side without items couldn't be read (Roblox takes no such trade): no rule about value fires, and the Robux are not blamed
const gift = trade({ userAssets: [] }, { userAssets: [a(500)] });
assert.equal(ev(gift, R({ minGainPct: 50, maxLossPct: 0 })).decline, false);
d = ev(trade({ userAssets: [a(1000)] }, { userAssets: [], robux: 10 }), R({ minGainPct: 0, maxLossPct: 5, maxLossRobux: 1, minRap: 5000 }));
assert.deepEqual([d.decline, d.delta, d.notes.length], [false, null, 1]); assert.match(d.notes[0], /a side without items/);

// min RAP received
assert.equal(ev(gain5, R({ minRap: 2000 })).decline, true);
assert.equal(ev(gain5, R({ minRap: 1050 })).decline, false);
// Robux received is counted after the 30% tax: 1000 R$ is worth 700
const robuxIn = trade({ userAssets: [a(100)] }, { userAssets: [a(1)], robux: 1000 });
assert.equal(ev(robuxIn, R({ minRap: 701 })).decline, false);
assert.equal(ev(robuxIn, R({ minRap: 702 })).decline, true);

// blocked user ids
d = ev(gain5, R({ blockedUserIds: [20] })); assert.equal(d.decline, true); assert.match(d.reasons[0], /Them/);
assert.equal(ev(gain5, R({ blockedUserIds: [21] })).decline, false);
assert.equal(d.userId, 20); assert.equal(d.userName, "Them");

// protected asset ids: only items I would GIVE count (asset on their side is fine)
const asksMine = trade({ userAssets: [a(1000, 555, "Dominus")] }, { userAssets: [a(2000, 9)] });
assert.equal(ev(asksMine, R({ protectedAssetIds: [555] })).decline, true);
const offersMine = trade({ userAssets: [a(1000, 9)] }, { userAssets: [a(2000, 555)] });
assert.equal(ev(offersMine, R({ protectedAssetIds: [555] })).decline, false);

// max Robux demanded (from me); Robux they add does not count
const wantsRobux = trade({ userAssets: [a(1000)], robux: 500 }, { userAssets: [a(1000)] });
assert.equal(ev(wantsRobux, R({ maxRobuxDemanded: 499 })).decline, true);
assert.equal(ev(wantsRobux, R({ maxRobuxDemanded: 500 })).decline, false);
assert.equal(ev(trade({ userAssets: [a(1000)] }, { userAssets: [a(1000)], robux: 9999 }), R({ maxRobuxDemanded: 0 })).decline, false);

// several rules -> several reasons
d = ev(lose10, R({ minGainPct: 0, maxLossPct: 5, blockedUserIds: [20] }));
assert.equal(d.reasons.length, 3);

// missing RAP: value rules are skipped and noted, never decline; non-value rules still work
const unk = trade({ userAssets: [a(1000)] }, { userAssets: [a(null)] });
d = ev(unk, R({ minGainPct: 0, maxLossPct: 0, minRap: 5000 })); assert.equal(d.decline, false); assert.match(d.notes[0], /1 item without a price/);
assert.equal(ev(unk, R({ minGainPct: 0, blockedUserIds: [20] })).decline, true);

// safety: if we cannot find the viewer's side, nothing is evaluated
d = ev(lose10, R({ minGainPct: 0, blockedUserIds: [20] }), null); assert.equal(d.decline, false); assert.equal(d.notes.length, 1);
assert.equal(ev(lose10, R({ minGainPct: 0 }), 999).decline, false);
assert.equal(m.evaluateTrade({ id: 1, offers: [] }, 10, R({ minGainPct: 0 })).decline, false);
// viewer listed second still resolves correctly
const flipped = { id: 8, offers: [{ user: them, bundles: [], userAssets: [a(900)], robux: 0 }, { user: me, bundles: [], userAssets: [a(1000)], robux: 0 }] };
d = ev(flipped, R({ minGainPct: 0 })); assert.equal(d.decline, true); assert.equal(d.userId, 20);

// normalize / parse
assert.deepEqual(m.parseIdList("5, 6;6 0 -3 x 7.5 8"), [5, 6, 8]);
let n = m.normalizeRules({ minGainPct: "", maxLossPct: "abc", minRap: "-4", maxRobuxDemanded: "250", blockedUserIds: "1,2", protectedAssetIds: [3, "x"] });
assert.equal(n.minGainPct, null); assert.equal(n.maxLossPct, null); assert.equal(n.minRap, 0); assert.equal(n.maxRobuxDemanded, 250);
assert.deepEqual(n.blockedUserIds, [1, 2]); assert.deepEqual(n.protectedAssetIds, [3]);
assert.deepEqual(m.normalizeRules(null), m.emptyRules());
assert.equal(m.normalizeRules({ maxLossPct: 500 }).maxLossPct, 100);

// batch = exactly the flagged ids, once
const ds = [{ tradeId: 1, decline: true }, { tradeId: 2, decline: false }, { tradeId: 3, decline: true }, { tradeId: 1, decline: true }];
assert.deepEqual(m.batchToDecline(ds), [1, 3]);
assert.deepEqual(m.batchToDecline([]), []);

// audit log: newest first, capped, dry-run duplicates dropped
const ent = (id, reasons = ["r"], outcome = "would-decline", mode = "dry-run") => ({ at: "t", tradeId: id, userId: 1, userName: "u", mode, outcome, reasons });
let log = [];
const CAP = m.AUDIT_CAP, LAST = CAP + 50;
for (let i = 1; i <= LAST; i++) log = m.addAudit(log, [ent(i)]);
assert.equal(log.length, CAP); assert.equal(log[0].tradeId, LAST); assert.equal(log[CAP - 1].tradeId, 51);
log = m.addAudit(log, [ent(LAST)]); assert.equal(log.length, CAP); assert.equal(log[0].tradeId, LAST); assert.equal(log[1].tradeId, LAST - 1); // same reasons: not re-added
log = m.addAudit(log, [ent(LAST, ["other"])]); assert.equal(log[0].reasons[0], "other");                                          // new reasons: added
log = m.addAudit([], [ent(1, ["r"], "failed", "live"), ent(1, ["r"], "failed", "live")]); assert.equal(log.length, 2);            // real outcomes always logged
const dec = ev(lose10, R({ minGainPct: 0 }));
const ae = m.auditFor(dec, "dry-run", "would-decline", "T"); assert.equal(ae.tradeId, 7); assert.equal(ae.outcome, "would-decline"); assert.equal(ae.at, "T");

// ── whitelist, Robux loss threshold, either/both, projected skip, directions, judged-once, audit ──
// whitelist parser: digits = id, else lower-cased name, "@" ignored, junk dropped
assert.deepEqual(m.parseWhitelist(" Bob, 123 ,@Alice,,bob, 0"), { ids: [123], names: ["bob", "alice"] });
assert.deepEqual(m.parseWhitelist(""), { ids: [], names: [] });
n = m.normalizeRules({ whitelist: "20, Them" }); assert.deepEqual(n.whitelistIds, [20]); assert.deepEqual(n.whitelistNames, ["them"]);
n = m.normalizeRules(JSON.parse(JSON.stringify(n))); assert.deepEqual(n.whitelistIds, [20]); assert.deepEqual(n.whitelistNames, ["them"]); // stored form round-trips
// a whitelisted partner is never judged, even with a rule that would fire; a different id/name still is
d = ev(lose10, R({ minGainPct: 0, whitelistIds: [20] })); assert.equal(d.decline, false); assert.equal(d.whitelisted, true); assert.match(d.notes[0], /whitelist/);
d = ev(lose10, R({ minGainPct: 0, whitelistNames: ["them"] })); assert.equal(d.decline, false); assert.equal(d.whitelisted, true);
// a partner whose name didn't come may be on it: not flagged, and not logged as judged. Without names on it the trade is judged
const noName = { ...lose10, offers: [lose10.offers[0], { ...lose10.offers[1], user: { id: 20, name: "" } }] };
d = ev(noName, R({ minGainPct: 0, whitelistNames: ["them"] })); assert.deepEqual([d.decline, d.waiting], [false, true]); assert.equal(ev(noName, R({ minGainPct: 0 })).decline, true);
assert.equal(ev(lose10, R({ minGainPct: 0, whitelistIds: [21], whitelistNames: ["someone"] })).decline, true);

// Robux loss threshold (a loss of that much or more; 0 = off)
const lose100 = trade({ userAssets: [a(1000)] }, { userAssets: [a(900)] });
assert.equal(ev(lose100, R({ maxLossRobux: 100 })).decline, true);   // inclusive
assert.equal(ev(lose100, R({ maxLossRobux: 101 })).decline, false);
assert.match(ev(lose100, R({ maxLossRobux: 50 })).reasons[0], /R\$ 100.*R\$ 50/); // the loss and the limit
assert.equal(ev(gain5, R({ maxLossRobux: 1 })).decline, false);       // a gain never trips a loss threshold
assert.equal(ev(gift, R({ maxLossRobux: 1 })).decline, false);
assert.equal(m.normalizeRules({ maxLossRobux: 0 }).maxLossRobux, null);  // 0 = off, never "flag every fair trade"
assert.equal(m.hasAnyRule(R({ maxLossRobux: 5 })), true);
// either / both with percent (-10%) and Robux (-100)
const both = (pctLim, robLim, mode) => ev(lose100, R({ maxLossPct: pctLim, maxLossRobux: robLim, lossMode: mode }));
assert.equal(both(9, 500, "either").decline, true);    // percent crossed only
assert.equal(both(50, 100, "either").decline, true);   // Robux crossed only
assert.equal(both(50, 500, "either").decline, false);  // neither
assert.equal(both(9, 500, "both").decline, false);     // only one crossed: both mode holds back
assert.equal(both(50, 100, "both").decline, false);
assert.equal(both(9, 100, "both").decline, true);      // both crossed
assert.equal(both(9, 100, "both").reasons.length, 2);
assert.equal(both(9, null, "both").decline, true);     // "both" with one threshold set = that threshold
assert.equal(both(null, null, "both").decline, false);
assert.equal(m.normalizeRules({ lossMode: "bogus" }).lossMode, "either");

// projected skip: loss hit + received projected item = not declined, noted; other rules unaffected
const proj = (id) => id === 900;
const lossProj = trade({ userAssets: [a(1000, 1)] }, { userAssets: [a(900, 900, "Shiny")] });
d = m.evaluateTrade(lossProj, 10, R({ maxLossRobux: 50 }), { projected: proj });
assert.equal(d.decline, false); assert.equal(d.skippedProjected, true); assert.match(d.notes.join(" "), /projected/i); assert.match(d.notes.join(" "), /Shiny/);
d = m.evaluateTrade(lossProj, 10, R({ maxLossRobux: 50, skipProjected: false }), { projected: proj }); assert.equal(d.decline, true);       // switch off = decline
d = m.evaluateTrade(lossProj, 10, R({ maxLossRobux: 50 }), { projected: () => false }); assert.equal(d.decline, true);                       // not projected = decline
d = m.evaluateTrade(lossProj, 10, R({ maxLossRobux: 50 })); assert.equal(d.decline, true); assert.match(d.notes.join(" "), /projected/i); // no Rolimons data: act, but say so
d = m.evaluateTrade(lossProj, 10, R({ maxLossRobux: 50, blockedUserIds: [20] }), { projected: proj }); assert.equal(d.decline, true); assert.equal(d.reasons.length, 1); // blocked user still declines
d = m.evaluateTrade(trade({ userAssets: [a(1000, 900)] }, { userAssets: [a(900, 5)] }), 10, R({ maxLossRobux: 50 }), { projected: proj }); assert.equal(d.decline, true); // the projected item is one I GIVE: only received items count
assert.equal(m.evaluateTrade(lossProj, 10, R({ minGainPct: 0 }), { projected: proj }).decline, true); // min-gain is not a loss threshold: not skipped

// Rolimons value basis feeds the same rules
const price = { valueOf: (x) => (x.assetId === 900 ? 1500 : x.recentAveragePrice ?? 0), basis: "value" };
d = m.evaluateTrade(lossProj, 10, R({ maxLossRobux: 50 }), { price }); assert.equal(d.decline, false); assert.equal(d.delta, 500);       // Value says +500: no loss
d = m.evaluateTrade(trade({ userAssets: [a(1000, 1)] }, { userAssets: [a(900, 901)] }), 10, R({ maxLossRobux: 50 }), { price }); assert.equal(d.decline, true); // 901 has no Rolimons row -> RAP 900
assert.equal(d.giveValue, 1000); assert.equal(d.receiveValue, 900); assert.equal(d.delta, -100); assert.equal(Math.round(d.percent), -10);
const noVal = { valueOf: () => 0, basis: "value" };
d = m.evaluateTrade(lose100, 10, R({ maxLossRobux: 50 }), { price: noVal }); assert.equal(d.decline, false); assert.match(d.notes[0], /2 items without a price/); assert.deepEqual([d.giveValue, d.delta, d.percent], [null, null, null]); // breaks if the question or the log shows a number nobody knows

// directions: outgoing trades only when switched on, incoming can be switched off
assert.equal(m.evaluateTrade(lose100, 10, R({ minGainPct: 0 }), { direction: "outbound" }).decline, false);           // autoCancelOutbound default OFF
d = m.evaluateTrade(lose100, 10, R({ minGainPct: 0, autoCancelOutbound: true }), { direction: "outbound" }); assert.equal(d.decline, true); assert.equal(d.direction, "outbound");
assert.equal(ev(lose100, R({ minGainPct: 0, autoDeclineInbound: false })).decline, false);
assert.equal(ev(lose100, R({ minGainPct: 0, autoDeclineInbound: false })).notes.length, 1);
assert.equal(m.emptyRules().autoDeclineInbound, true); assert.equal(m.emptyRules().autoCancelOutbound, false); assert.equal(m.emptyRules().skipProjected, true);
assert.deepEqual(m.batchToDecline([{ tradeId: 1, decline: true, direction: "inbound" }, { tradeId: 2, decline: true, direction: "outbound" }], "outbound"), [2]);
assert.deepEqual(m.batchToDecline([{ tradeId: 1, decline: true }, { tradeId: 2, decline: true, direction: "outbound" }], "inbound"), [1]);   // old decisions count as inbound
assert.equal(m.wouldOutcome("outbound"), "would-cancel"); assert.equal(m.doneOutcome("outbound"), "cancelled"); assert.equal(m.doneOutcome("inbound"), "declined");
assert.equal(m.isOpenTrade("Open"), true); assert.equal(m.isOpenTrade("Pending"), true); assert.equal(m.isOpenTrade(2), true);
assert.equal(m.isOpenTrade("Completed"), false); assert.equal(m.isOpenTrade(undefined), false);

// judged-once memory: add, no duplicates (same array back), oldest dropped at the cap
let ids = [];
ids = m.markEvaluated(ids, 5); const same = m.markEvaluated(ids, 5); assert.equal(same, ids); assert.deepEqual(ids, [5]);
ids = m.markEvaluated([1, 2, 3], 4, 3); assert.deepEqual(ids, [2, 3, 4]);
const MOST = m.EVALUATED_CAP; let big = []; for (let i = 1; i <= MOST + 100; i++) big = m.markEvaluated(big, i); assert.equal(big.length, MOST); assert.equal(big[0], 101); assert.equal(big[MOST - 1], MOST + 100);

// audit details: direction, totals, error, skipped-projected, dedupe of each once-kind, outbound wording
d = m.evaluateTrade(lose100, 10, R({ minGainPct: 0, autoCancelOutbound: true }), { direction: "outbound" });
let ae2 = m.auditFor(d, "live", "failed", "T", "Roblox answered 500");
assert.equal(ae2.direction, "outbound"); assert.equal(ae2.error, "Roblox answered 500"); assert.equal(ae2.delta, -100); assert.equal(ae2.giveValue, 1000); assert.equal(ae2.receiveValue, 900);
assert.equal(m.auditFor(d, "dry-run", "would-cancel", "T").error, undefined);
const sk = m.skippedAudit(m.evaluateTrade(lossProj, 10, R({ maxLossRobux: 50 }), { projected: proj }), "T");
assert.equal(sk.outcome, "skipped-projected"); assert.equal(sk.reasons.length, 1); assert.match(sk.reasons[0], /projected/i);
log = m.addAudit([], [sk]); log = m.addAudit(log, [sk]); assert.equal(log.length, 1);                                  // skipped-projected logged once
log = m.addAudit([], [{ ...ent(9), outcome: "would-cancel" }]); log = m.addAudit(log, [{ ...ent(9), outcome: "would-cancel" }]); assert.equal(log.length, 1);
log = m.addAudit(log, [{ ...ent(9), outcome: "cancelled", mode: "live" }, { ...ent(9), outcome: "cancelled", mode: "live" }]); assert.equal(log.length, 3); // real outcomes always logged

// live backoff: base pace doubles per rate-limit hit, honours Retry-After, never exceeds the cap
const PACE = m.DECLINE_PACE_MS, MAX = m.DECLINE_BACKOFF_CAP_MS;
assert.equal(m.backoffMs(0), PACE); assert.equal(m.backoffMs(1), Math.min(MAX, PACE * 2)); assert.equal(m.backoffMs(2), Math.min(MAX, PACE * 4));
const asks = Math.ceil(PACE * 2 / 1000) + 1; assert.equal(m.backoffMs(1, asks), Math.min(MAX, asks * 1000)); assert.equal(m.backoffMs(1, 60), m.DECLINE_BACKOFF_CAP_MS); assert.equal(m.backoffMs(30), m.DECLINE_BACKOFF_CAP_MS);

console.log("tradeRules.test ok");

const missingRap = m.evaluateTrade(unk, 10, R({ minRap: 1 }), { price: { valueOf: () => 500, basis: "value" } });
assert.equal(missingRap.decline, false, "a known Value is not a zero RAP");
assert.ok(missingRap.notes.length);
