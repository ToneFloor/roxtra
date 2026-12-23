import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load("features/servers/playtime/model.ts");

const at = (y, mo, d, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime(); // local time on purpose
const empty = () => ({ month: {}, recent: [], games: {} });

// ── dates ──
assert.equal(m.dayKey(at(2026, 12, 15, 23, 59)), "2026-12-15", "local date, not UTC");
assert.equal(m.dayKey(at(2026, 1, 1, 0, 0)), "2026-01-01");
assert.equal(m.addDays("2026-12-31", 1), "2027-01-01");
assert.equal(m.addDays("2026-03-01", -1), "2026-02-28");
assert.equal(m.addDays("2024-03-01", -1), "2024-02-29", "leap year");
assert.equal(m.addDays("2026-03-08", 1), "2026-03-09", "DST changeover day does not shift the date");
assert.equal(m.daysBetween("2026-01-01", "2026-12-31"), 364);
assert.equal(m.weekday("2026-12-15"), 2, "Tuesday");
assert.equal(m.monthOf("2026-12-15"), "2026-12");
assert.deepEqual(m.monthKeysBack("2026-12-15", 50), ["rx.pt.m.2026-12", "rx.pt.m.2026-11", "rx.pt.m.2026-10"]);
assert.equal(m.monthKeysBack("2026-12-15").length, 14, "400 days back from mid-December reaches November of the previous year");
assert.equal(m.monthKeysBack("2026-12-15")[13], "rx.pt.m.2025-11");
assert.throws(() => m.addDays("nope", 1));

// ── export: the cache of names is shared by all accounts (break: B's file lists games only A played) ──
assert.deepEqual(m.namesIn({ days: { "2026-12-15": { 1: 5 } }, recent: [{ u: "2" }], games: { 3: {} } }, { 1: "day", 2: "recent", 3: "game", 4: "other account" }), { 1: "day", 2: "recent", 3: "game" });

// ── presence parsing ──
const pres = (o) => ({ userPresences: [{ userId: 7, userPresenceType: 2, placeId: 11, rootPlaceId: 10, universeId: 99, ...o }] });
assert.deepEqual(m.parsePresence(pres({}), 7), { inGame: true, u: "99", p: 11, rp: 10 });
assert.deepEqual(m.parsePresence(pres({ userPresenceType: 1 }), 7), { inGame: false }, "website only");
assert.deepEqual(m.parsePresence(pres({ userPresenceType: 3 }), 7), { inGame: false }, "Studio is not play");
assert.deepEqual(m.parsePresence(pres({ userPresenceType: 0 }), 7), { inGame: false });
assert.equal(m.parsePresence(pres({}), 8), null, "someone else's presence is never counted");
assert.equal(m.parsePresence({}, 7), null);
assert.equal(m.parsePresence(null, 7), null);
assert.equal(m.parsePresence({ userPresences: [{ userId: 7 }] }, 7), null, "no type = malformed");
assert.equal(m.parsePresence(pres({ universeId: null }), 7).u, "0", "missing universe becomes UNKNOWN, still counted");
assert.equal(m.parsePresence(pres({ rootPlaceId: null }), 7).rp, 11, "root falls back to place");
assert.equal(m.parsePresence(pres({ universeId: -5 }), 7).u, "0");

// ── addTick: bucketing ──
const T = { u: "99", p: 11, rp: 10 };
let s = m.addTick(empty(), T, at(2026, 12, 15, 10, 0));
assert.deepEqual(s.month["2026-12-15"], { 99: 1 });
assert.equal(s.recent.length, 1);
const frozen = JSON.stringify(s);
s = m.addTick(s, T, at(2026, 12, 15, 10, 1));
s = m.addTick(s, T, at(2026, 12, 15, 10, 2));
assert.equal(s.month["2026-12-15"][99], 3);
assert.equal(s.recent.length, 1, "consecutive minutes extend one session");
assert.equal(s.recent[0].n, 3);
assert.equal(s.recent[0].s, at(2026, 12, 15, 10, 0));
assert.equal(s.recent[0].e, at(2026, 12, 15, 10, 2));
// a gap of 20 minutes starts a new session but the same day bucket keeps adding
s = m.addTick(s, T, at(2026, 12, 15, 10, 22));
assert.equal(s.recent.length, 2, "gap splits the session");
assert.equal(s.month["2026-12-15"][99], 4);
// a different game splits too, and is counted separately
s = m.addTick(s, { u: "5", p: 6, rp: 6 }, at(2026, 12, 15, 10, 23));
assert.equal(s.recent.length, 3);
assert.deepEqual(s.month["2026-12-15"], { 99: 4, 5: 1 });
// same game, other place (subplace) is a new session but the same universe bucket
s = m.addTick(s, { u: "5", p: 77, rp: 6 }, at(2026, 12, 15, 10, 24));
assert.equal(s.recent.length, 4);
assert.equal(s.month["2026-12-15"][5], 2);
assert.deepEqual(s.games["5"].p, [6, 77]);
// midnight rolls into the next day bucket
s = m.addTick(s, { u: "5", p: 77, rp: 6 }, at(2026, 12, 16, 0, 1));
assert.equal(s.month["2026-12-16"][5], 1);
assert.equal(s.month["2026-12-15"][5], 2, "yesterday untouched");
// inputs are not mutated
const before = JSON.stringify(s); m.addTick(s, T, at(2026, 12, 16, 0, 2)); assert.equal(JSON.stringify(s), before, "copy-on-write");
assert.notEqual(frozen, JSON.stringify(s));
// unknown-universe games are counted but not indexed
s = m.addTick(empty(), { u: "0", p: 1, rp: 1 }, at(2026, 12, 15));
assert.equal(s.month["2026-12-15"]["0"], 1); assert.deepEqual(s.games, {});
// the per-day cap folds extras into OTHER, existing games keep counting
let capped = empty();
for (let i = 1; i <= m.MAX_PER_DAY + 5; i++) capped = m.addTick(capped, { u: String(i), p: i, rp: i }, at(2026, 12, 15, 1, 0) + i * 600_000);
const row = capped.month["2026-12-15"];
assert.equal(Object.keys(row).length, m.MAX_PER_DAY + 1, "cap + one OTHER bucket");
assert.equal(row[m.OTHER], 5);
capped = m.addTick(capped, { u: "1", p: 1, rp: 1 }, at(2026, 12, 15, 23, 0));
assert.equal(capped.month["2026-12-15"]["1"], 2, "known game still counted after the cap");

// ── pruning ──
const old = { u: "1", rp: 1, p: 1, s: at(2026, 12, 1), e: at(2026, 12, 1), n: 5 };
const fresh = { u: "1", rp: 1, p: 1, s: at(2026, 12, 14), e: at(2026, 12, 14), n: 5 };
assert.deepEqual(m.pruneRecent([old, fresh], at(2026, 12, 15)), [fresh], "sessions older than 7 days go");
assert.equal(m.pruneRecent([fresh], at(2026, 12, 15)).length, 1);
const many = Array.from({ length: m.MAX_RECENT + 50 }, (_, i) => ({ ...fresh, s: fresh.s + i, e: fresh.e + i }));
const kept = m.pruneRecent(many, at(2026, 12, 15));
assert.equal(kept.length, m.MAX_RECENT); assert.equal(kept[kept.length - 1].s, many[many.length - 1].s, "cap keeps the newest");
// recent never exceeds 7 days through addTick either
s = m.addTick({ month: {}, recent: [old], games: {} }, T, at(2026, 12, 15));
assert.equal(s.recent.length, 1);
const g = {}; for (let i = 0; i < m.MAX_GAMES + 10; i++) g[i + 1] = { rp: i, p: [], t: i };
const pg = m.pruneGames(g); assert.equal(Object.keys(pg).length, m.MAX_GAMES); assert.ok(pg[m.MAX_GAMES + 10] && !pg[1], "oldest games evicted");
const days = { "2025-11-10": { 1: 5 }, "2025-11-11": { 1: 5 }, "2026-12-15": { 1: 5 }, "2026-12-16": { 1: 9 }, bad: { 1: 1 } };
const pd = m.pruneDays(days, "2026-12-15");
assert.deepEqual(Object.keys(pd).sort(), ["2025-11-11", "2026-12-15"], "400-day window: 2025-11-11 is the oldest kept day (inclusive); future and malformed dropped");
const okDays = { "2026-12-15": { 1: 1 } }; assert.equal(m.pruneDays(okDays, "2026-12-15"), okDays, "unchanged input returned as is");
assert.deepEqual(m.expiredMonthKeys(["rx.pt.m.2025-10", "rx.pt.m.2025-11", "rx.pt.m.2026-12", "rx.pt.meta", "other"], "2026-12-15"), ["rx.pt.m.2025-10"]);

// ── aggregation ──
const D = { "2026-12-15": { 1: 60, 2: 30 }, "2026-12-14": { 1: 10 }, "2026-12-01": { 2: 100 }, "2026-06-01": { 3: 500 }, "2026-12-16": { 1: 999 } };
assert.equal(m.totalInWindow(D, "2026-12-15", 1), 90, "today only");
assert.equal(m.totalInWindow(D, "2026-12-15", 2), 100);
assert.equal(m.totalInWindow(D, "2026-12-15", 7), 100, "Dec 8..15");
assert.equal(m.totalInWindow(D, "2026-12-15", 30), 200);
assert.equal(m.totalInWindow(D, "2026-12-15", 365), 700, "future day (12-16) excluded");
assert.equal(m.totalInWindow(D, "2026-12-15", 30, "2"), 130);
assert.equal(m.totalInWindow(D, "2026-12-15", 30, "42"), 0);
assert.deepEqual(m.topGames(D, "2026-12-15", 30), [{ u: "2", minutes: 130 }, { u: "1", minutes: 70 }]);
assert.deepEqual(m.topGames(D, "2026-12-15", 365).map((x) => x.u), ["3", "2", "1"]);
assert.deepEqual(m.topGames(D, "2026-12-15", 365, 1), [{ u: "3", minutes: 500 }], "limit");
assert.deepEqual(m.topGames({ "2026-12-15": { 5: 10, 4: 10 } }, "2026-12-15", 7).map((x) => x.u), ["4", "5"], "ties are stable by id");
assert.equal(m.playedDays(D, "2026-12-15", 30), 3);
assert.deepEqual(m.dayTotals({ a: {}, "2026-12-15": { 1: 3, 2: -4 } }), { "2026-12-15": 3 }, "negatives and empty days ignored");
assert.deepEqual(m.mergeMonths({ "rx.pt.m.2026-12": { "2026-12-15": { 1: 2 } }, "rx.pt.m.2026-11": { "2026-11-02": { 1: 3 } }, "rx.pt.recent": [], "rx.pt.m.2026-10": "junk" }), { "2026-12-15": { 1: 2 }, "2026-11-02": { 1: 3 } });
const idx = { 7: { rp: 100, p: [101], t: 1 }, 8: { rp: 200, p: [], t: 1 } };
assert.equal(m.universeForPlace(idx, 100), "7"); assert.equal(m.universeForPlace(idx, 101), "7", "subplace"); assert.equal(m.universeForPlace(idx, 999), null); assert.equal(m.universeForPlace(idx, 0), null);

// ── heatmap ──
assert.deepEqual(m.heatScale([]), [1, 2, 3]);
const sc = m.heatScale([10, 20, 30, 40, 0, 0]);
assert.equal(m.heatLevel(0, sc), 0);
assert.equal(m.heatLevel(1, sc), 1, "any play is at least level 1");
assert.equal(m.heatLevel(40, sc), 4, "the busiest day is level 4");
assert.ok(m.heatLevel(10, sc) < m.heatLevel(30, sc), "levels increase with minutes");
assert.equal(m.heatLevel(NaN, sc), 0);
assert.equal(m.heatLevel(-5, sc), 0);
const grid = m.buildGrid("2026-12-15", { "2026-12-15": 90, "2026-12-14": 5 });
assert.equal(grid.cols.length, 53);
assert.ok(grid.cols.every((c) => c.length === 7));
assert.equal(grid.cols[0][0].day, m.addDays(m.addDays("2026-12-15", -2), -52 * 7), "first column starts on a Sunday 52 weeks before this week");
assert.equal(m.weekday(grid.cols[0][0].day), 0);
const lastCol = grid.cols[52];
assert.equal(lastCol[2].day, "2026-12-15", "today is Tuesday = index 2 of the last column");
assert.equal(lastCol[3], null, "days after today are empty");
assert.equal(lastCol[2].level, 4); assert.equal(lastCol[1].minutes, 5); assert.ok(lastCol[1].level >= 1 && lastCol[1].level < 4);
assert.equal(grid.cols[10][0].level, 0);
assert.ok(grid.monthLabels.length >= 12 && grid.monthLabels.length <= 14);
assert.equal(new Set(grid.cols.flat().filter(Boolean).map((c) => c.day)).size, grid.cols.flat().filter(Boolean).length, "no day appears twice");

// ── formatting ──
assert.equal(m.formatDuration(0), "0m"); assert.equal(m.formatDuration(59), "59m"); assert.equal(m.formatDuration(60), "1h");
assert.equal(m.formatDuration(750), "12h 30m"); assert.equal(m.formatDuration(-4), "0m");
assert.equal(m.formatHours(45), "45 min"); assert.equal(m.formatHours(90), "1.5 h"); assert.equal(m.formatHours(720), "12 h");
assert.equal(m.formatHours(60 * 130 + 20), "130 h");

// ── per-account keys ──
assert.deepEqual(m.monthKeysBack("2026-12-15", 50, 42), ["rx.pt.m.2026-12@42", "rx.pt.m.2026-11@42", "rx.pt.m.2026-10@42"], "scoped month keys carry the user id");
assert.deepEqual(m.monthKeysBack("2026-12-15", 50, null), [], "an unknown user gets no keys at all (never the unscoped ones)");
assert.deepEqual(m.playtimeKeys("2026-12-15", 42).slice(-2), ["rx.pt.recent@42", "rx.pt.games@42"]); assert.deepEqual(m.playtimeKeys("2026-12-15", null), []);
assert.ok(m.playtimeKeys("2026-12-15", 42).every((k) => k.endsWith("@42")), "every key of a view is that user's");
const shards = { "rx.pt.m.2026-12@42": { "2026-12-15": { 1: 2 } }, "rx.pt.m.2026-12@7": { "2026-12-15": { 9: 50 } }, "rx.pt.m.2026-11": { "2026-11-02": { 5: 5 } } };
assert.deepEqual(m.mergeMonths(shards, 42), { "2026-12-15": { 1: 2 } }, "only user 42's shard is merged: not user 7's, not the legacy unscoped one");
assert.deepEqual(m.mergeMonths(shards, 7), { "2026-12-15": { 9: 50 } });
assert.deepEqual(m.mergeMonths(shards, null), {}, "unknown user: nothing");
assert.equal(m.totalInWindow(m.mergeMonths(shards, 42), "2026-12-15", 7), 2, "failing-case guard: user 7's 50 minutes would make this 52 if scoping broke");
assert.deepEqual(m.expiredMonthKeys(["rx.pt.m.2025-10@42", "rx.pt.m.2025-10@7", "rx.pt.m.2025-10", "rx.pt.m.2026-12@42", "rx.pt.meta"], "2026-12-15"), ["rx.pt.m.2025-10@42", "rx.pt.m.2025-10@7", "rx.pt.m.2025-10"], "expiry sees through the user suffix");
const all = ["rx.pt.m.2026-12@42", "rx.pt.recent@42", "rx.pt.games@42", "rx.pt.m.2026-12@7", "rx.pt.recent@7", "rx.pt.meta", "rx.pt.names", "rx.pt.recent"];
assert.deepEqual(m.playtimeKeysOfUser(all, 42), ["rx.pt.m.2026-12@42", "rx.pt.recent@42", "rx.pt.games@42"], "delete-my-data touches only that account (not meta, names, another account or legacy keys)");
assert.deepEqual(m.playtimeKeysOfUser(all, undefined), []);

// ── Roblox's own 7-day screen time ──
{
  const resp = { universeWeeklyScreentimes: [{ universeId: 111, weeklyMinutes: 95 }, { universeId: 222, weeklyMinutes: 0 }, { universeId: 333, weeklyMinutes: "x" }] };
  assert.equal(m.weeklyMinutesFor(resp, 111), 95);
  assert.equal(m.weeklyMinutesFor(resp, "111"), 95, "universe ids from the page are strings");
  assert.equal(m.weeklyMinutesFor(resp, 222), 0, "an entry with 0 minutes is a real zero");
  assert.equal(m.weeklyMinutesFor(resp, 999), null, "a game outside Roblox's top list is unknown, not zero (the tracker is used instead)");
  assert.equal(m.weeklyMinutesFor(resp, 333), null, "a bad number is unknown");
  for (const bad of [null, undefined, {}, [], "x", { universeWeeklyScreentimes: {} }]) assert.equal(m.weeklyMinutesFor(bad, 111), null);
  assert.equal(m.weeklyMinutesFor(resp, 0), null); assert.equal(m.weeklyMinutesFor(resp, "abc"), null);
  assert.match(m.WEEKLY_SCREENTIME_URL, /^https:\/\/apis\.roblox\.com\/parental-controls-api\/v1\/parental-controls\/get-top-weekly-screentime-by-universe$/);
}

console.log("playtime.test.mjs: all assertions passed");
