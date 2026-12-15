import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/completion.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

const ub = (id, enabled = true, awardedCount = 100) => ({ id, enabled, awardedCount });
const game = (o) => ({ placeId: 1, universeId: 10, name: "g", ownedCount: 0, total: 0, owned: 0, attTotal: 0, attOwned: 0, ...o });

// ── obtainable rule: enabled AND awarded to MORE than 2 players ──
assert.equal(m.isObtainable(ub(1, true, 3)), true);
assert.equal(m.isObtainable(ub(1, true, 2)), false, "exactly 2 awards is not obtainable");
assert.equal(m.isObtainable(ub(1, false, 5000)), false, "disabled badge is never obtainable");

// ── per-game split ──
{
  const all = [ub(1), ub(2), ub(3, false, 900), ub(4, true, 1), ub(5)];
  const s = m.splitBadges(all, new Set([1, 3, 4, 99]));
  assert.deepEqual(s, { total: 5, owned: 3, attTotal: 3, attOwned: 1 }, "owned 1,3,4; obtainable are 1,2,5; id 99 is not in this game");
  // failing-case guard: a duplicate row or a foreign owned id must not inflate the numbers
  const d = m.splitBadges([ub(1), ub(1), ub(2)], new Set([1, 77]));
  assert.deepEqual(d, { total: 2, owned: 1, attTotal: 2, attOwned: 1 });
  assert.deepEqual(m.splitBadges([], new Set([1])), { total: 0, owned: 0, attTotal: 0, attOwned: 0 });
}

// ── game progress: both filters, null when nothing to count ──
{
  const g = game({ ownedCount: 4, total: 5, owned: 3, attTotal: 3, attOwned: 1 });
  const a = m.gameProgress(g, "attainable"); assert.equal(a.owned, 1); assert.equal(a.total, 3); assert.ok(Math.abs(a.percent - 33.333) < 0.01);
  const all = m.gameProgress(g, "all"); assert.equal(all.owned, 3); assert.equal(all.total, 5); assert.equal(all.percent, 60);
  assert.equal(m.gameProgress(game({ total: 2, attTotal: 0 }), "attainable").percent, null, "no obtainable badge: no percent (not 0, not NaN)");
  assert.equal(m.gameProgress(game({ total: null, attTotal: null, ownedCount: 3 }), "attainable").total, null, "unknown totals stay unknown");
  assert.equal(m.gameProgress(game({ truncated: true, ownedCount: 7, total: null, attTotal: null }), "all").percent, null);
  assert.equal(m.gameProgress(game({ total: 3, owned: 9 }), "all").percent, 100, "owned is clamped to the total");
}

// ── overall is badge-weighted, not a mean of percentages ──
{
  const big = game({ placeId: 1, ownedCount: 1, total: 100, owned: 1, attTotal: 100, attOwned: 1 });   // 1%
  const small = game({ placeId: 2, ownedCount: 2, total: 2, owned: 2, attTotal: 2, attOwned: 2 });     // 100%
  const o = m.overall([big, small], "attainable");
  assert.equal(o.owned, 3); assert.equal(o.total, 102);
  assert.ok(Math.abs(o.percent - 2.941) < 0.01, "3/102, a plain mean would say 50.5");
  assert.equal(o.complete, 1); assert.equal(o.counted, 2);
  const withUnknown = m.overall([big, game({ placeId: 3, total: null, attTotal: null })], "all");
  assert.equal(withUnknown.unknown, 1); assert.equal(withUnknown.counted, 1);
  assert.equal(m.overall([], "all").percent, null);
  const noneObt = m.overall([big, game({ placeId: 4, ownedCount: 1, total: 1, owned: 1, attTotal: 0, attOwned: 0 })], "attainable");
  assert.equal(noneObt.empty, 1); assert.equal(noneObt.unknown, 0, "a game with nothing obtainable is not 'unknown'"); assert.equal(noneObt.total, 100);
}

// ── sort ──
{
  const a = game({ placeId: 1, name: "B", ownedCount: 1, total: 4, owned: 4, attTotal: 4, attOwned: 4 });  // 100%
  const b = game({ placeId: 2, name: "A", ownedCount: 9, total: 10, owned: 5, attTotal: 10, attOwned: 5 }); // 50%
  const c = game({ placeId: 3, name: "C", ownedCount: 5, total: null, attTotal: null });                    // unknown
  assert.deepEqual(m.sortGames([c, b, a], "completion", "attainable").map((g) => g.placeId), [1, 2, 3], "unknown goes last");
  assert.deepEqual(m.sortGames([a, b, c], "badges", "all").map((g) => g.placeId), [2, 3, 1]);
  assert.deepEqual(m.sortGames([a, b, c], "name", "all").map((g) => g.name), ["A", "B", "C"]);
}
assert.equal(m.fmtPct(null), "n/a"); assert.equal(m.fmtPct(33.333), "33.3%"); assert.equal(m.fmtPct(100), "100%"); assert.equal(m.fmtPct(0), "0%");

// ── cache ──
{
  const e = (ts) => ({ ts, games: [], badgesFetched: 0, capped: false });
  let map = {};
  for (let i = 1; i <= 25; i++) map = m.putCache(map, i, e(i * 1000));
  assert.equal(Object.keys(map).length, 20); assert.ok(!map["1"] && map["25"], "oldest users are dropped");
  const before = JSON.stringify(map); m.putCache(map, 99, e(1)); assert.equal(JSON.stringify(map), before, "input untouched");
  const now = 10 * 86_400_000;
  assert.equal(m.cacheUsable(e(now - 6 * 86_400_000), now), true);
  assert.equal(m.cacheUsable(e(now - 8 * 86_400_000), now), false, "older than 7 days is not served");
  assert.equal(m.cacheUsable(undefined, now), false);
  assert.equal(m.cacheStale(e(now - 2 * 86_400_000), now), true); assert.equal(m.cacheStale(e(now - 1000), now), false);
  const n = m.normalizeCache({ 5: { ts: 1, games: [{ placeId: 3, name: "x", ownedCount: 2, total: 4, owned: 1, attTotal: 3, attOwned: 1, universeId: 9 }, { placeId: -1 }, "junk"], badgesFetched: 2 }, bad: { ts: 1, games: [] }, 6: { ts: "no", games: [] }, 7: 5 });
  assert.deepEqual(Object.keys(n), ["5"]); assert.equal(n["5"].games.length, 1); assert.equal(m.normalizeCache("x") && Object.keys(m.normalizeCache([1])).length, 0);
}

// ── walker with fake Roblox ──
const noSleep = { sleeps: [], sleep(ms) { this.sleeps.push(ms); return Promise.resolve(); } };
function fake(over = {}) {
  const calls = { user: 0, details: 0, uni: 0, place: 0 };
  // user owns 1 badge in place 100 (universe 1000, 3 badges: ids 11,12,13 where 13 is unobtainable) and badges 21,22 in place 200 (universe 2000: 21,22,23)
  const userPages = [
    { data: [{ id: 11, enabled: true, awardedCount: 50, placeId: 100, placeName: "Alpha" }, { id: 21, enabled: true, awardedCount: 50, placeId: 200, placeName: "Beta" }], nextPageCursor: "c2" },
    { data: [{ id: 22, enabled: true, awardedCount: 50, placeId: 200, placeName: "Beta" }], nextPageCursor: null },
  ];
  const uni = { 1000: [ub(11), ub(12), ub(13, true, 1)], 2000: [ub(21), ub(22), ub(23)] };
  const deps = {
    sleep: (ms) => noSleep.sleep(ms),
    userBadgesPage: async (c) => { calls.user++; return userPages[c ? 1 : 0]; },
    placeDetails: async (ids) => { calls.details++; return new Map(ids.map((id) => [id, { universeId: id * 10, name: id === 100 ? "Alpha Real" : "Beta Real" }])); },
    placeUniverse: async (id) => { calls.place++; return id * 10; },
    universeBadgesPage: async (u) => { calls.uni++; return { data: uni[u] ?? [], nextPageCursor: null }; },
    ...over,
  };
  return { deps, calls };
}
{
  const { deps, calls } = fake(); const prog = [];
  const r = await m.walkCompletion(deps, (p) => prog.push(p.phase));
  assert.equal(r.aborted, false); assert.equal(r.badgesFetched, 3);
  const beta = r.games.find((g) => g.placeId === 200), alpha = r.games.find((g) => g.placeId === 100);
  assert.equal(r.games[0].placeId, 200, "most owned badges first");
  assert.deepEqual([beta.name, beta.total, beta.owned, beta.attTotal, beta.attOwned], ["Beta Real", 3, 2, 3, 2]);
  assert.deepEqual([alpha.total, alpha.owned, alpha.attTotal, alpha.attOwned], [3, 1, 2, 1], "badge 13 (1 award) is not obtainable");
  assert.equal(m.gameProgress(alpha, "attainable").percent, 50); assert.equal(m.gameProgress(beta, "all").percent > 66, true);
  assert.deepEqual([calls.user, calls.details, calls.uni, calls.place], [2, 1, 2, 0], "one batch lookup, one badge-list call per game");
  assert.deepEqual([...new Set(prog)], ["badges", "places", "totals", "done"]);
}
{ // batch lookup refused -> per-place fallback
  const { deps, calls } = fake({ placeDetails: async () => { throw Object.assign(new Error("x"), { status: 401 }); } });
  const r = await m.walkCompletion(deps);
  assert.equal(calls.place, 2); assert.equal(r.games.find((g) => g.placeId === 100).universeId, 1000);
  assert.equal(r.games.find((g) => g.placeId === 100).name, "Alpha", "name falls back to the badge's own game name");
}
{ // 429: waits Retry-After then continues; counted as one logical request
  noSleep.sleeps.length = 0; let n = 0;
  const { deps } = fake({ universeBadgesPage: async (u) => { if (n++ === 0) throw Object.assign(new Error("429"), { status: 429, retryAfter: 7 }); return { data: [ub(u === 1000 ? 11 : 21)], nextPageCursor: null }; } });
  const r = await m.walkCompletion(deps);
  assert.ok(noSleep.sleeps.includes(7000), "honours Retry-After");
  assert.equal(r.games.every((g) => g.total === 1), true);
}
{ // permanent 429: gives up on the game after the retry budget, run still finishes, game total stays unknown
  const { deps } = fake({ universeBadgesPage: async (u) => { if (u === 1000) throw Object.assign(new Error("429"), { status: 429 }); return { data: [ub(21)], nextPageCursor: null }; } });
  const r = await m.walkCompletion(deps);
  assert.equal(r.games.find((g) => g.placeId === 100).total, null); assert.equal(r.unresolved, 1);
  assert.equal(r.games.find((g) => g.placeId === 200).total, 1);
}
{ // 403 on the user's own list: one request, Refused, nothing else touched
  const { deps, calls } = fake({ userBadgesPage: async () => { calls0.n++; throw Object.assign(new Error("403"), { status: 403 }); } });
  var calls0 = { n: 0 };
  await assert.rejects(() => m.walkCompletion(deps), (e) => e.name === "Refused" && e.status === 403);
  assert.equal(calls0.n, 1, "no retries on a refusal"); assert.equal(calls.details + calls.uni, 0);
}
{ // abort: stops requesting, returns what it had, nothing marked done
  const ac = new AbortController(); let n = 0;
  const { deps } = fake({ universeBadgesPage: async (u) => { n++; ac.abort(); return { data: [ub(11)], nextPageCursor: null }; } });
  const r = await m.walkCompletion(deps, undefined, ac.signal);
  assert.equal(r.aborted, true); assert.equal(n, 1, "no request after the abort");
}
{ // a game with more badges than the page cap is truncated, not given a wrong percent
  const { deps } = fake({ universeBadgesPage: async () => ({ data: [ub(11)], nextPageCursor: "more" }) });
  const r = await m.walkCompletion(deps);
  assert.equal(r.games.every((g) => g.truncated && g.total === null), true);
  assert.equal(m.gameProgress(r.games[0], "attainable").percent, null);
}
{ // user list cap
  const big = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, enabled: true, awardedCount: 9, placeId: 5, placeName: "P" }));
  let pages = 0;
  const { deps } = fake({ userBadgesPage: async () => { pages++; return { data: big, nextPageCursor: "next" }; }, universeBadgesPage: async () => ({ data: [], nextPageCursor: null }) });
  const r = await m.walkCompletion(deps);
  assert.equal(pages, 150, "stops at 15000 badges"); assert.equal(r.capped, true);
}
console.log("completion.test ok");
