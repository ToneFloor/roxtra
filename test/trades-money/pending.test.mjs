// When pending Robux arrive. Each block states what would break if the sums were wrong.
import { fakeChrome } from "../kit.mjs";
import { old } from "./old.mjs";
import assert from "node:assert/strict";
const m = await old("unpending");
fakeChrome(); await m.settingsReady(); // the dates follow the "Date format" setting

const H = 3600000, D = 24 * H;
const NOW = Date.UTC(2026, 11, 15, 12);
const row = (ageMs, amount, pending, type = "Sale") => ({
  transactionType: type, created: new Date(NOW - ageMs).toISOString(), isPending: pending, currency: { amount, type: "Robux" },
});
const hist = (type, rows, o = {}) => ({ type, rows, complete: true, ...o });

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
// a hold range narrower than HOLD_BAND_MS counts as exact: low === high even though a row sits in between
{
  const rows = [row(72 * H, 1, false), row(72 * H - m.HOLD_BAND_MS / 2, 10, true), row(48 * H, 20, true), row(48 * H - m.HOLD_BAND_MS / 4, 5, true)];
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
assert.equal(m.estimate([], NOW).status, "none", "Roblox says this user never had any incoming Robux: that is an answer");
assert.equal(m.estimate([hist("Sale", [row(2 * D, 3, true)])], NOW).status, "insufficient", "pending but no released sale to learn the hold from");

// ── community payouts: 3 to 10 days whatever the sales say ──
{
  const e = m.estimate([hist("GroupPayout", [row(12 * D, 5, false, "GroupPayout"), row(5 * D, 1000, true, "GroupPayout")])], NOW);
  assert.equal(e.status, "ready"); assert.equal(e.low, 0, "5 days old: not at the 10 day cap yet"); assert.equal(e.high, 1000, "but past the 3 day floor");
  assert.equal(e.payoutHold, true); assert.equal(e.hold, null, "no sale hold when only payouts are pending");
  assert.deepEqual(e.payoutArrival, { earliestAt: NOW, latestAt: NOW + 5 * D });
  const d = m.describeEstimate(e, NOW, (ms, dateOnly) => `${dateOnly ? "D" : "T"}${(ms - NOW) / H}`);
  assert.equal(d.lines.length, 1, "same window as nextArrival: said once"); assert.match(d.lines[0], /\bD0\b.*\bD120\b/, "dates only because the window is >= 1 day");
  assert.match(d.notes, /\b3\b.*\b10\b/);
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
  const says = m.describeEstimate(e, NOW).headline; assert.match(says, /R\$ 150\b/); assert.notEqual(says, m.describeEstimate({ ...e, extrapolated: false }, NOW).headline, "a number worked out from a rate is not said like a counted one");
  const none = m.estimate([hist("Sale", [row(72 * H, 1, false)], { complete: false, truncated: true })], NOW, 500);
  assert.equal(none.status, "too-many", "unread pending exists but no rate can be derived");
  assert.equal(m.estimate([hist("Sale", [row(72 * H, 1, false)], { complete: false, truncated: true })], NOW, 0).status, "none");
  // the rate is capped by what is pending, and Roblox's older sum never makes that less than what was read
  const cap = m.estimate([hist("Sale", [row(72 * H, 1, false), row(1 * H, 900, true)], { complete: false, truncated: true })], NOW, 400);
  assert.deepEqual([cap.low, cap.high, cap.pendingTotal], [900, 900, 900], "rate (900/1h * 24h) is capped by the pending total");
  // truncated payouts: nothing is sure, the rest could arrive any time up to the cap
  const p = m.estimate([hist("GroupPayout", [row(4 * D, 100, true, "GroupPayout"), row(6 * D, 1, false, "GroupPayout")], { complete: false, truncated: true })], NOW, 600);
  assert.equal(p.status, "ready"); assert.equal(p.low, 0); assert.equal(p.high, 600); assert.equal(p.pendingTotal, 600);
}

{ // sold in one go: no distance between the rows, but nothing says that Robux come within minutes
  const next = (...rows) => (m.estimate([hist("Sale", [...rows, row(80 * H, 1, false)], { complete: false, truncated: true })], NOW, 300).nextArrival.latestAt - NOW) / H;
  assert.ok(next(row(48 * H, 50, true), row(48 * H, 60, true)) >= 12); assert.ok(next(...Array.from({ length: 100 }, (_, i) => row(48 * H - i * 1000, 1, true))) >= 12);
  assert.equal(next(row(48 * H, 50, true), row(24 * H, 60, true)), 24, "else the average distance");
  assert.ok(next(...Array.from({ length: 100 }, (_, i) => row(i * 60000, 1, true))) < 0.1, "a busy seller: any time now");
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
{ // payouts: a page without pending ones is not enough, a row past the longest hold (10 days) must be seen
  const net = mkPages({ "GroupPayout:": { data: [row(2 * D, 1, false, "GroupPayout")], nextPageCursor: "c1" }, "GroupPayout:c1": { data: [row(11 * D, 1, false, "GroupPayout")], nextPageCursor: "c2" } });
  const flags = Object.fromEntries(m.INCOMING.flatMap((t) => t.flags).map((f) => [f, f === "HasGroupPayout"]));
  await m.runEstimate("payouts", { getTypes: async () => flags, getPage: net.getPage, getPendingTotal: async () => 0, now: () => NOW, sleep: noSleep });
  assert.deepEqual(net.calls, ["GroupPayout:", "GroupPayout:c1"]);
}
{ // limited: it waits longer each time, never less than Roblox asked for, gives up after a few tries, and a closed window ends the wait
  const flags = Object.fromEntries(m.INCOMING.flatMap((t) => t.flags).map((f) => [f, f === "HasSale"]));
  const go = async (key, refuse, o = {}) => {
    let slept = 0; const at = [];
    const r = await m.runEstimate(key, { getTypes: async () => flags, getPendingTotal: async () => null, now: () => NOW, sleep: async (ms) => { slept += ms; o.onSleep?.(); },
      getPage: async () => { at.push(slept); if (at.length <= refuse) throw Object.assign(new Error("429"), { status: 429, retryAfter: o.retryAfter ?? null }); return { data: [], nextPageCursor: null }; }, cancel: o.cancel });
    return { r, at, gaps: at.slice(1).map((t, i) => t - at[i]) };
  };
  const two = await go("limited", 2); assert.equal(two.r.status, "none"); assert.ok(two.gaps.length === 2 && two.gaps[0] > 0 && two.gaps[1] > two.gaps[0], JSON.stringify(two.gaps));
  assert.ok((await go("asked", 1, { retryAfter: 90 })).gaps[0] >= 90_000, "not before the time Roblox named");
  const never = await go("never", Infinity); assert.equal(never.r.status, "failed"); assert.ok(never.at.length > 1 && never.at.length < 12, String(never.at.length));
  const ac = new AbortController(), closed = await go("closed", Infinity, { cancel: ac.signal, onSleep: () => ac.abort() }); assert.equal(closed.at.length, 1, "closed: no retry"); assert.equal(closed.r.status, "failed");
}
{ // request spacing: calls start at least the gap apart, in order
  let t = 1000; const starts = [];
  const gate = m.makeGate(300, () => t, async (ms) => { t += ms; });
  await Promise.all([1, 2, 3].map((i) => gate(async () => { starts.push([i, t]); })));
  assert.deepEqual(starts.map((s) => s[0]), [1, 2, 3]);
  assert.ok(starts[1][1] - starts[0][1] >= 300 && starts[2][1] - starts[1][1] >= 300, JSON.stringify(starts));
}

// ── wording ──
{
  const e = m.estimate([hist("Sale", [row(72 * H, 40, false), row(48 * H, 100, true), row(30 * H, 7, true)])], NOW);
  const d = m.describeEstimate(e, NOW, (ms, dateOnly) => `${dateOnly ? "D" : "T"}${(ms - NOW) / H}`);
  assert.match(d.headline, /R\$ 100\b.*R\$ 107\b/, "lowest first");
  assert.equal(d.pending, "R$ 107");
  assert.match(d.notes, /\b2\b.*\b3\b/, "how long sales stay pending");
  assert.equal(d.lines.length, 1); assert.match(d.lines[0], /\bD0\b.*\bD24\b/, "a window of a full day shows dates");
  const shortWin = m.describeEstimate({ ...e, nextArrival: { earliestAt: NOW, latestAt: NOW + 10 * H } }, NOW, (ms, dateOnly) => `${dateOnly ? "D" : "T"}${(ms - NOW) / H}`);
  assert.match(shortWin.lines[0], /\bT10\b/, "window shorter than a day shows times, not dates");
  const soon = m.describeEstimate({ ...e, nextArrival: { earliestAt: NOW, latestAt: NOW + 60000 } }, NOW, () => "@");
  assert.ok(soon.lines[0] && !soon.lines[0].includes("@"), "a minute away: no time is named");
  const narrow = m.describeEstimate({ ...e, nextArrival: { earliestAt: NOW + 2 * H - m.HOLD_BAND_MS / 4, latestAt: NOW + 2 * H }, hold: { minMs: 72 * H - m.HOLD_BAND_MS / 4, maxMs: 72 * H } }, NOW, (ms) => `@${(ms - NOW) / H}`);
  assert.equal(narrow.lines[0].split("@").length, 2, "one time, not two"); assert.match(narrow.notes, /\b3\b/);
}
console.log("pending OK");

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
  assert.equal(result.partial, true); assert.notEqual(m.describeEstimate(result, NOW).notes, m.describeEstimate({ ...result, partial: false, extrapolated: false }, NOW).notes, "it says that not everything was read");
}

// ── cut payouts, and both cut: nobody knows how the unread sum is shared ──
{
  const cut = { complete: false, truncated: true }, pay = (age, n) => row(age, n, true, "GroupPayout");
  const sure = m.estimate([hist("GroupPayout", [pay(9.5 * D, 100)], cut)], NOW, 600);
  assert.equal(sure.low, 600, "all unread payouts are older than one that is nearly 10 days old"); assert.equal(sure.high, 600);
  const both = m.estimate([hist("Sale", [row(48 * H, 300, true)], cut), hist("GroupPayout", [pay(4 * D, 100)], cut)], NOW, 1000);
  assert.equal(both.low, 150); assert.equal(both.high, 850, "100 read payout, 150 from the speed, 600 unread"); assert.equal(both.pendingTotal, 1000);
  const young = m.estimate([hist("Sale", [row(H, 10, true)], cut), hist("GroupPayout", [], cut)], NOW, 1000);
  assert.equal(young.low, 10, "never surer than what was read"); assert.equal(young.high, 1000, "never more than there is");
}
// ── one run per account: joined, stopped, aged ──
{
  const flags = Object.fromEntries(m.INCOMING.flatMap((t) => t.flags).map((f) => [f, f === "HasSale"]));
  let t = NOW, calls = 0, open; const says = [[], []];
  const deps = (i, o) => ({ getTypes: async () => flags, getPendingTotal: async () => null, now: () => t, sleep: noSleep, onProgress: (x) => says[i]?.push(x),
    getPage: () => { calls++; return new Promise((r) => { open = () => r({ data: [], nextPageCursor: null }); }); }, ...o });
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const a = m.runEstimate("one", deps(0)); await tick(); const b = m.runEstimate("one", deps(1));
  assert.equal(calls, 1, "the second view joins"); assert.ok(says[1].length, "and hears at once what is going on");
  open(); assert.equal((await a).status, "none"); assert.equal((await b).status, "none");
  t += 2 * H; void m.runEstimate("one", deps(1)); await tick(); assert.equal(calls, 2, "an old estimate is read again");
  const late = open, stopped = m.runEstimate("one", deps(1)); m.resetEstimate("one");
  const fresh = m.runEstimate("one", deps(1)); await tick(); assert.equal((await stopped).status, "failed"); late(); await tick();
  assert.equal(m.runEstimate("one", deps(1)), fresh, "the old run did not remove the newer one"); open(); assert.equal((await fresh).status, "none");
  const shut = new AbortController(), half = m.runEstimate("shut", deps(0, { cancel: shut.signal })); await tick(); shut.abort(); const n = calls;
  const next = m.runEstimate("shut", deps(1)); assert.equal((await half).status, "failed", "closed during a request: over at once"); await tick(); assert.equal(calls, n + 1, "the next window starts new");
  open(); assert.equal((await next).status, "none");
}
{ // the flags are optional: one try, and a slow no takes nothing from the time for the records
  let t = NOW, flags = 0, first; const calls = [];
  await m.runEstimate("noflags", { now: () => t, sleep: async (ms) => { t += ms; }, getPendingTotal: async () => null,
    getTypes: async () => { flags++; t += 119000; throw Object.assign(new Error("503"), { status: 503 }); },
    getPage: async (type, c) => { first ??= t; calls.push(type + c); t += 5000; return { data: [row(D, 5, true)], nextPageCursor: type === "Sale" && !c ? "x" : null }; } });
  assert.equal(flags, 1); assert.equal(first, NOW + 119000); assert.equal(calls[1], "Salex");
}
{ // past the time limit each kind that is left gets one try and no wait
  let t = NOW, slept = 0; const calls = [];
  const r = await m.runEstimate("slow", { getTypes: async () => null, getPendingTotal: async () => null, now: () => t, sleep: async () => { slept++; },
    getPage: async (type) => { calls.push(type); t += H; if (calls.length > 1) throw Object.assign(new Error("429"), { status: 429 }); return { data: [row(D, 5, true)], nextPageCursor: "x" }; } });
  assert.equal(calls.length, 18); assert.equal(new Set(calls).size, 18); assert.equal(slept, 0); assert.equal(r.status, "too-many", "a refused page is never read as nothing");
}
