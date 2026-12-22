// Ported from test/unit/unpending.test.mjs: same assertions, new code. Extra ones are in the other files of this folder.
import { fakeChrome } from "../kit.mjs";
import { old } from "./old.mjs";
// Unpending Robux estimate (logic ported from RoGold c151:2074-2424). Each block states what would break if the logic were wrong.
import assert from "node:assert/strict";
const m = await old("unpending");
fakeChrome(); await m.settingsReady(); // the dates follow the "Date format" setting

const H = 3600000, D = 24 * H;
const NOW = Date.UTC(2026, 11, 15, 12);
const row = (ageMs, amount, pending, type = "Sale") => ({
  transactionType: type, created: new Date(NOW - ageMs).toISOString(), isPending: pending, currency: { amount, type: "Robux" },
});
const hist = (type, rows, o = {}) => ({ type, rows, complete: true, ...o });

// ── constants must be RoGold's ──
assert.equal(m.MAX_PAGES, 25); assert.equal(m.HOLD_CAP_MS, 10 * D); assert.equal(m.PAYOUT_MIN_HOLD_MS, 3 * D);
assert.equal(m.HOLD_BAND_MS, 2 * H); assert.equal(m.WINDOW_MS, D); assert.equal(m.READ_TIMEOUT_MS, 60000); assert.equal(m.MIN_GAP_MS, 650);
assert.deepEqual([0, 1, 2, 3, 4, 8].map((n) => m.backoffMs(n)), [35000, 56000, 89600, 143360, 180000, 180000], "35 s * 1.6^n, capped at 180 s");
assert.equal(m.backoffMs(0, 200), 200000, "Retry-After wins when longer");

// ── hold learnt from history: floor = oldest pending, cap = youngest released ──
{
  const rows = [row(72 * H, 40, false), row(48 * H, 100, true), row(30 * H, 7, true), row(10 * H, 50, true), row(5 * D, 9, false)];
  const e = m.estimate([hist("Sale", rows)], NOW);
  assert.equal(e.status, "ready");
  assert.equal(e.low, 100, "only the sale already at the 72 h cap clears for sure");
  assert.equal(e.high, 107, "the 30 h sale clears if the hold is as short as the oldest pending (48 h)");
  assert.equal(e.pendingTotal, 157); assert.equal(e.pendingCount, 3);
  assert.deepEqual(e.hold, { minMs: 48 * H, maxMs: 72 * H });
  assert.equal(e.extrapolated, false); assert.equal(e.payoutHold, false);
  assert.deepEqual(e.nextArrival, { earliestAt: NOW, latestAt: NOW + 24 * H }, "soonest window: starts now (never in the past), ends at the earliest latest-time");
  assert.equal(e.payoutArrival, null);
}
// a hold range narrower than 2 h counts as exact: low === high even though a row sits in between
{
  const rows = [row(72 * H, 1, false), row(71 * H, 10, true), row(48 * H, 20, true), row(47.5 * H, 5, true)];
  const e = m.estimate([hist("Sale", rows)], NOW);
  assert.equal(e.low, 30); assert.equal(e.high, 30, "band collapse: high must equal low (would be 35 without the rule)");
}
// negative amounts, non-Robux and null isPending never count
{
  const rows = [row(72 * H, 1, false), row(60 * H, -50, true), { ...row(60 * H, 50, true), currency: { amount: 50, type: "Tix" } }, row(60 * H, 8, null), row(60 * H, 6, true)];
  const e = m.estimate([hist("Sale", rows)], NOW);
  assert.equal(e.pendingTotal, 6, "only the positive Robux pending row"); assert.equal(e.pendingCount, 1);
}
// unusable states
assert.equal(m.estimate([hist("Sale", [row(5 * D, 3, false)])], NOW).status, "none", "complete history, nothing pending");
assert.equal(m.estimate([hist("Sale", [], { complete: false })], NOW).status, "insufficient", "nothing read and not complete");
assert.equal(m.estimate([hist("Sale", [row(2 * D, 3, true)])], NOW).status, "insufficient", "pending but no released sale to learn the hold from");

// ── community payouts: 3 to 10 days whatever the sales say ──
{
  const e = m.estimate([hist("GroupPayout", [row(12 * D, 5, false, "GroupPayout"), row(5 * D, 1000, true, "GroupPayout")])], NOW);
  assert.equal(e.status, "ready"); assert.equal(e.low, 0, "5 days old: not at the 10 day cap yet"); assert.equal(e.high, 1000, "but past the 3 day floor");
  assert.equal(e.payoutHold, true); assert.equal(e.hold, null, "no sale hold when only payouts are pending");
  assert.deepEqual(e.payoutArrival, { earliestAt: NOW, latestAt: NOW + 5 * D });
  const d = m.describeEstimate(e, NOW, (ms, dateOnly) => `${dateOnly ? "D" : "T"}${(ms - NOW) / H}`);
  assert.deepEqual(d.lines, ["Estimated: Next community payout between D0 and D120"], "same window as nextArrival: one line, dates only because the window is >= 1 day");
  assert.match(d.notes, /between 3 and 10 days/);
}

// ── history too long to read: extrapolate from Roblox's Year pendingRobuxTotal ──
{
  const rows = [row(72 * H, 1, false), row(48 * H, 300, true)];
  const h = hist("Sale", rows, { complete: false, truncated: true });
  assert.equal(m.estimate([h], NOW).status, "too-many", "no total from Roblox: refuse to guess");
  const e = m.estimate([h], NOW, 1000);
  assert.equal(e.status, "ready"); assert.equal(e.extrapolated, true);
  assert.equal(e.low, 150, "300 Robux over 48 h = 150 per 24 h"); assert.equal(e.high, 150);
  assert.equal(e.pendingTotal, 1000, "Roblox's total covers the unread part"); assert.equal(e.pendingCount, 1);
  assert.match(m.describeEstimate(e, NOW).headline, /^About R\$ 150 clears/);
  const none = m.estimate([hist("Sale", [row(72 * H, 1, false)], { complete: false, truncated: true })], NOW, 500);
  assert.equal(none.status, "too-many", "unread pending exists but no rate can be derived");
  assert.equal(m.estimate([hist("Sale", [row(72 * H, 1, false)], { complete: false, truncated: true })], NOW, 0).status, "none");
  // rate is capped by what Roblox says is pending outside the other histories
  const cap = m.estimate([hist("Sale", [row(72 * H, 1, false), row(1 * H, 900, true)], { complete: false, truncated: true })], NOW, 400);
  assert.equal(cap.low, 400, "rate (900/1h * 24h) is capped by the pending total");
  // truncated payouts: nothing is sure, the rest could arrive any time up to the cap
  const p = m.estimate([hist("GroupPayout", [row(4 * D, 100, true, "GroupPayout"), row(6 * D, 1, false, "GroupPayout")], { complete: false, truncated: true })], NOW, 600);
  assert.equal(p.status, "ready"); assert.equal(p.low, 0); assert.equal(p.high, 600); assert.equal(p.pendingTotal, 600);
}

// ── transaction types from the flags ──
assert.equal(m.relevantTypes(null).length, 18, "no flags: every incoming type is read");
assert.equal(m.relevantTypes({ HasSale: true, HasPurchase: true }).length, 18, "flags that are absent are kept, not dropped");
{
  const all = Object.fromEntries(m.INCOMING.flatMap((t) => t.flags).map((f) => [f, false]));
  assert.deepEqual(m.relevantTypes({ ...all, HasSale: true }), ["Sale"]);
  assert.deepEqual(m.relevantTypes({ ...all, HasCreatorRewardsPayout: true }), ["EngagementPayout", "GroupEngagementPayout"], "alt flag keeps both engagement types");
  assert.deepEqual(m.relevantTypes(all), []);
}
assert.ok(m.INCOMING.some((t) => t.type === "GroupPayout") && !m.INCOMING.some((t) => ["Purchase", "AdSpend", "DevEx"].includes(t.type)), "only incoming types");

// ── early stop rule ──
assert.equal(m.stopReading("Sale", [row(0, 1, false)], NOW), true, "a page with no pending row: everything older is released");
assert.equal(m.stopReading("Sale", [row(0, 1, false), row(0, 1, true)], NOW), false);
assert.equal(m.stopReading("Sale", [], NOW), false);
assert.equal(m.stopReading("GroupPayout", [row(2 * D, 1, false)], NOW), false, "payouts keep reading until a row is older than 10 days");
assert.equal(m.stopReading("GroupPayout", [row(11 * D, 1, false)], NOW), true);

// ── orchestration with a fake network ──
const noSleep = async () => {};
const mkPages = (pages) => { const calls = []; return { calls, getPage: async (type, cursor) => { calls.push(`${type}:${cursor}`); const p = pages[`${type}:${cursor}`]; if (p instanceof Error) throw p; return p ?? { data: [], nextPageCursor: null }; } }; };
{
  const net = mkPages({
    "Sale:": { data: [row(1 * D, 10, true), row(2 * D, 20, true)], nextPageCursor: "c1" },
    "Sale:c1": { data: [row(4 * D, 30, false), row(5 * D, 30, false)], nextPageCursor: "c2" },   // no pending: stop here
    "Sale:c2": { data: [row(9 * D, 99, true)], nextPageCursor: null },                           // must never be asked for
  });
  let totals = 0;
  const flags = Object.fromEntries(m.INCOMING.flatMap((t) => t.flags).map((f) => [f, false])); flags.HasSale = true;
  const r = await m.runEstimate("t1", { getTypes: async () => flags, getPage: net.getPage, getPendingTotal: async () => { totals++; return 1; }, now: () => NOW, sleep: noSleep });
  assert.deepEqual(net.calls, ["Sale:", "Sale:c1"], "stops after the first page without pending rows; only the flagged type is read");
  assert.equal(r.status, "ready"); assert.equal(r.pendingTotal, 30); assert.equal(totals, 0, "Year totals only when a history was truncated");
  assert.equal(r.low, 0); assert.equal(r.high, 30, "hold learnt from the 4 day old released sale: 2-day sale may clear within a day only if hold is as short as the oldest pending");
  // same key again: cached, no new requests
  await m.runEstimate("t1", { getTypes: async () => flags, getPage: net.getPage, getPendingTotal: async () => 0, now: () => NOW, sleep: noSleep });
  assert.equal(net.calls.length, 2, "a finished estimate is cached per user");
}
{ // truncation at maxPages, then the Year total is used
  const net = { calls: 0, getPage: async (t, c) => { net.calls++; return { data: [row(net.calls * H, 10, true)], nextPageCursor: "n" + net.calls }; } };
  const flags = Object.fromEntries(m.INCOMING.flatMap((t) => t.flags).map((f) => [f, false])); flags.HasSale = true;
  let totals = 0;
  const r = await m.runEstimate("t2", { getTypes: async () => flags, getPage: net.getPage, getPendingTotal: async () => { totals++; return 500; }, now: () => NOW, sleep: noSleep, maxPages: 4 });
  assert.equal(net.calls, 4, "never more than maxPages"); assert.equal(totals, 1); assert.equal(r.status, "ready"); assert.equal(r.extrapolated, true);
}
{ // first request failing = failed, not retried for 401, and a later retry works
  let fail = true; const calls = [];
  const d = { getTypes: async () => null, now: () => NOW, sleep: noSleep, getPendingTotal: async () => null,
    getPage: async (t, c) => { calls.push(t); if (fail) throw Object.assign(new Error("x"), { status: 401 }); return { data: [], nextPageCursor: null }; } };
  assert.equal((await m.runEstimate("t3", d)).status, "failed"); assert.equal(calls.length, 1, "401 is not retried");
  fail = false; const r = await m.runEstimate("t3", d);
  assert.notEqual(r.status, "failed", "a failed run is not cached");
}
{ // 429 backoff: waits 35 s then 56 s, then succeeds
  const waits = []; let n = 0;
  const v = await m.fetchWithBackoff(async () => { if (n++ < 2) throw Object.assign(new Error("429"), { status: 429, retryAfter: 0 }); return "ok"; }, undefined, async (ms) => { waits.push(ms); });
  assert.equal(v, "ok"); assert.deepEqual(waits, [35000, 56000]);
  let k = 0; const w2 = [];
  assert.equal(await m.fetchWithBackoff(async () => { k++; throw Object.assign(new Error("429"), { status: 429 }); }, undefined, async (ms) => { w2.push(ms); }), null);
  assert.equal(k, 9, "1 try + 8 retries"); assert.equal(w2.length, 8);
  const ac = new AbortController(); ac.abort();
  let kk = 0; assert.equal(await m.fetchWithBackoff(async () => { kk++; throw Object.assign(new Error("x"), { status: 500 }); }, ac.signal, noSleep), null); assert.equal(kk, 1, "cancelled: no retry");
}
{ // request spacing: calls start >= 650 ms apart, in order
  let t = 1000; const starts = [];
  const gate = m.makeGate(650, () => t, async (ms) => { t += ms; });
  await Promise.all([1, 2, 3].map((i) => gate(async () => { starts.push([i, t]); })));
  assert.deepEqual(starts.map((s) => s[0]), [1, 2, 3]);
  assert.ok(starts[1][1] - starts[0][1] >= 650 && starts[2][1] - starts[1][1] >= 650, JSON.stringify(starts));
}

// ── wording ──
{
  const e = m.estimate([hist("Sale", [row(72 * H, 40, false), row(48 * H, 100, true), row(30 * H, 7, true)])], NOW);
  const d = m.describeEstimate(e, NOW, (ms, dateOnly) => `${dateOnly ? "D" : "T"}${(ms - NOW) / H}`);
  assert.equal(d.headline, "R$ 100 to R$ 107 may clear in the next 24 hours");
  assert.equal(d.pending, "R$ 107");
  assert.equal(d.notes, "Estimated from your sales history: sales stay pending for between 2 and 3 days.");
  assert.deepEqual(d.lines, ["Estimated: Next Robux between D0 and D24"], "a window of a full day shows dates");
  const shortWin = m.describeEstimate({ ...e, nextArrival: { earliestAt: NOW, latestAt: NOW + 10 * H } }, NOW, (ms, dateOnly) => `${dateOnly ? "D" : "T"}${(ms - NOW) / H}`);
  assert.deepEqual(shortWin.lines, ["Estimated: Next Robux between T0 and T10"], "window shorter than a day shows times, not dates");
  const soon = m.describeEstimate({ ...e, nextArrival: { earliestAt: NOW, latestAt: NOW + 4 * 60000 } }, NOW);
  assert.equal(soon.lines[0], "Estimated: Next Robux any time now");
  const narrow = m.describeEstimate({ ...e, nextArrival: { earliestAt: NOW + H, latestAt: NOW + 2 * H }, hold: { minMs: 70 * H, maxMs: 72 * H } }, NOW, (ms) => `@${(ms - NOW) / H}`);
  assert.equal(narrow.lines[0], "Estimated: Next Robux around @2"); assert.match(narrow.notes, /about 3 days/);
}
console.log("unpending OK");

{
  const flags = Object.fromEntries(m.INCOMING.flatMap(t => t.flags).map(f => [f, f === "HasSale"]));
  const sale = row(2 * D, 40, true);
  const net = mkPages({
    "Sale:": { data: [{ ...sale, idHash: "h" }, { ...sale, id: 17 }, sale], nextPageCursor: "p2" },
    "Sale:p2": { data: [{ ...sale, idHash: "h" }, { ...sale, id: 17 }, { ...sale, id: 18 }, sale, row(4 * D, 1, false)] },
  });
  const deps = { getTypes: async () => flags, getPendingTotal: async () => 200, now: () => NOW, sleep: noSleep };
  const result = await m.runEstimate("overlap", { ...deps, getPage: net.getPage });
  assert.equal(result.pendingTotal, 200, "two stable duplicates excluded, anonymous rows and distinct ids kept");
  assert.equal(result.pendingCount, 5);
}
for (const cycle of [["a"], ["a", "b", "c"]]) {
  let calls = 0;
  const result = await m.runEstimate("cycle-" + cycle.length, {
    getTypes: async () => Object.fromEntries(m.INCOMING.flatMap(t => t.flags).map(f => [f, f === "HasSale"])),
    getPage: async () => ({ data: [row(D, 40, true)], nextPageCursor: cycle[calls++ % cycle.length] }),
    getPendingTotal: async () => 400, now: () => NOW, sleep: noSleep, maxPages: 9,
  });
  assert.equal(calls, cycle.length + 1, "stop before requesting a seen cursor again");
  assert.equal(result.pendingTotal, 400);
  assert.match(m.describeEstimate(result, NOW).notes, /estimated|partial|incomplete/i);
}
