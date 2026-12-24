// Ported from test/unit/completion.test.mjs: same assertions, new code. Extra ones are in the other files of this folder.
import { old } from "./old.mjs";
// Game completion (shared/completion.ts): parsing, grouping, obtainable rule, figures, sorts, cache.
import assert from "node:assert/strict";
const m = await old("completion");

const raw = (id, place, o = {}) => ({ id, name: "b" + id, displayName: "Badge " + id, enabled: o.enabled ?? true, iconImageId: 9,
  statistics: { awardedCount: o.awarded ?? 100, winRatePercentage: o.rate ?? 0.3 }, awarder: { id: place, type: "Place" } });

// parsing: bad rows dropped, order continues from `start`, cursor read
{
  const p = m.parseOwnedPage({ data: [raw(1, 10), { id: "x" }, raw(2, 0), raw(3, 20), null], nextPageCursor: "c2" }, 100);
  assert.deepEqual(p.rows.map((r) => [r.id, r.placeId, r.order]), [[1, 10, 100], [3, 20, 101]]);
  assert.equal(p.next, "c2");
  assert.equal(m.parseOwnedPage({ data: [], nextPageCursor: "" }, 0).next, null);
  assert.equal(m.parseOwnedPage(null, 0).rows.length, 0);
  assert.equal(m.parseBadge(raw(5, 1)).name, "Badge 5");
  assert.equal(m.parseUniversePage({ data: [raw(1, 1), {}] }).rows.length, 1);
  const pd = m.parsePlaceDetails([{ placeId: 10, universeId: 100, name: "A" }, { placeId: 11 }, "x"]);
  assert.deepEqual([...pd], [[10, { universeId: 100, name: "A" }]]);
  assert.equal(m.parsePlaceDetails({}).size, 0);
}

// obtainable: switched on, and won by more than a stray player
assert.equal(m.isObtainable({ enabled: true, awarded: 100 }), true);
assert.equal(m.isObtainable({ enabled: true, awarded: 1 }), false);
assert.equal(m.isObtainable({ enabled: false, awarded: 999 }), false);

// grouping + totals + figures
const owned = m.parseOwnedPage({ data: [raw(1, 10), raw(2, 20), raw(3, 10), raw(3, 10)] }, 0).rows;
const places = new Map([[10, { universeId: 100, name: "Alpha" }]]);
let games = m.groupGames(owned, places);
assert.equal(games.length, 2);
assert.deepEqual(games[0].owned, [1, 3], "duplicates counted once, newest first");
assert.equal(games[0].recent, 0);
assert.ok(games[1].name.trim(), "a game without a name gets some words");
assert.equal(games[1].universeId, null);
const all = [1, 3, 4, 5].map((id) => m.parseBadge(raw(id, 10, id === 5 ? { awarded: 1 } : {})));
const a = m.withTotals(games[0], all);
assert.deepEqual([a.total, a.obtainable, a.ownedObtainable], [4, 3, 2]);
assert.deepEqual(m.figure(a, "obtainable"), { owned: 2, total: 3, percent: (2 / 3) * 100 });
assert.deepEqual(m.figure(a, "all"), { owned: 2, total: 4, percent: 50 });
const unknown = m.withTotals(games[0], null);
assert.deepEqual(m.figure(unknown, "obtainable"), { owned: 2, total: null, percent: null });
// a game whose badges are all unobtainable falls back to every badge
const dead = m.withTotals(games[0], [m.parseBadge(raw(1, 10, { enabled: false }))]);
assert.deepEqual(m.figure(dead, "obtainable"), { owned: 1, total: 1, percent: 100 });

// sorting
const g = (name, owned, total, recent) => ({ placeId: owned * 10 + recent, universeId: 1, name, owned: Array.from({ length: owned }, (_, i) => i), ownedObtainable: owned, total, obtainable: total, recent });
const list = [g("b", 2, 4, 5), g("a", 5, null, 1), g("c", 3, 3, 9), g("d", 1, 10, 0)];
assert.deepEqual(m.sortGames(list, "completion", "obtainable").map((x) => x.name), ["c", "b", "d", "a"]);
assert.deepEqual(m.sortGames(list, "badges", "all").map((x) => x.name), ["a", "c", "b", "d"]);
assert.deepEqual(m.sortGames(list, "name", "all").map((x) => x.name), ["a", "b", "c", "d"]);
assert.deepEqual(m.sortGames(list, "recent", "all").map((x) => x.name), ["d", "a", "b", "c"]);
assert.equal(list[0].name, "b", "sortGames returns a copy");
const sb = m.sortBadges([
  { id: 1, owned: false, rate: 0.5 }, { id: 2, owned: true, awardedAt: "2024-01-01" }, { id: 3, owned: false, rate: 0.01 }, { id: 4, owned: true, awardedAt: "2025-01-01" },
]);
assert.deepEqual(sb.map((b) => b.id), [4, 2, 3, 1]);
const mixed = [{ id: 1, owned: true, rate: 0 }, { id: 2, owned: true, rate: 0, awardedAt: "?" }, { id: 3, owned: true, rate: 0, awardedAt: "2024-01-01" }];
assert.deepEqual([m.sortBadges(mixed), mixed].map((x) => x.map((b) => b.id)), [[3, 1, 2], [1, 2, 3]], "undated ones last, the input stays");

// overall
const o = m.overall(list, "obtainable");
assert.deepEqual([o.games, o.badges, o.complete], [4, 11, 1]);
assert.equal(o.percent, (2 + 3 + 1) / (4 + 3 + 10) * 100);

// the bar never goes back and is never full before the end
const bar = [["badges", 0], ["badges", 100], ["badges", 5000], ["badges", 1e6], ["places"], ["totals", 0, 10], ["totals", 5, 10], ["totals", 10, 10]].map((x) => m.progress(...x));
assert.ok(bar[0] >= 0 && bar.at(-1) <= 100 && bar.every((n, i) => !i || n >= bar[i - 1]), String(bar));
assert.ok(Number.isFinite(m.progress("totals", 0, 0)));

// cache: wrong user, malformed, expired or future scans are ignored
const now = 1e12;
const c = { t: now - 1000, uid: 7, badges: 1, games: [] };
assert.equal(m.readCache(c, 7, now), c);
assert.equal(m.readCache(c, 8, now), null);
assert.equal(m.readCache({ ...c, games: "x" }, 7, now), null);
assert.equal(m.readCache({ ...c, t: now - m.CACHE_MS - 1 }, 7, now), null);
assert.equal(m.readCache({ ...c, t: now + 3_600_000 }, 7, now), null);
assert.equal(m.readCache(null, 7, now), null);
assert.deepEqual(m.evict({ a: 1, b: 3, c: 2 }, 2), ["a"]);
assert.deepEqual(m.evict({ a: 1 }, 2), []);
assert.deepEqual(m.evict({ a: 1, b: 3, c: 2 }, 4), [], "room left: nothing goes");
// today's version saved results that ended at 15,000 badges: the window must still say that they were cut off
assert.ok(m.MAX_OWNED <= 15_000);
// one damaged game: not usable, or the window would stay empty for a week
const fine = { placeId: 1, universeId: null, name: "", owned: [1], ownedObtainable: 0, total: null, obtainable: null, recent: 0 }, saved = (g) => m.readCache({ ...c, games: [fine, g] }, 7, now);
assert.ok(saved(fine));
for (const bad of [null, {}, { ...fine, owned: null }, { ...fine, owned: ["1"] }, { ...fine, total: "4" }, { ...fine, name: 5 }, { ...fine, recent: undefined }]) assert.equal(saved(bad), null, JSON.stringify(bad));
// two places of one game are one row, so its total counts once; places without a known game stay apart
const two = m.groupGames(m.parseOwnedPage({ data: [raw(1, 20), raw(2, 10), raw(3, 30), raw(4, 40)] }, 0).rows, new Map([[10, { universeId: 100, name: "Alpha" }], [20, { universeId: 100, name: "" }]]));
assert.deepEqual(two.map((x) => [x.placeId, x.owned]), [[20, [1, 2]], [30, [3]], [40, [4]]]);
assert.equal(two[0].name, "Alpha");
console.log("completion: ok");
