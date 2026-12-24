// Roulette, the pure half. The old file's date format checks belong to whoever owns dateFormat (the core).
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const R = await load("features/servers/charts/model.ts");

// ── parseSorts: only Games sorts with playable rows; sponsored, duplicate and broken rows dropped ──
const g = (u, extra = {}) => ({ universeId: u, rootPlaceId: u * 10, name: "G" + u, playerCount: u, totalUpVotes: 9, totalDownVotes: 1, isSponsored: false, ...extra });
const page = { sorts: [
  { contentType: "Filters", sortId: "filters_v5", filters: [] },
  { contentType: "Games", sortId: "top-trending", sortDisplayName: "Top Trending", games: [g(1), g(2), g(2), g(3, { isSponsored: true }), { universeId: 4 }, g(5, { name: "  " })] },
  { contentType: "Games", sortId: "empty", sortDisplayName: "Empty", games: [] },
  { contentType: "Games", sortId: "up", sortDisplayName: "", games: [g(7)] },
], nextSortsPageToken: "x" };
const sorts = R.parseSorts(page);
assert.deepEqual(sorts.map((s) => s.id), ["top-trending", "up"]);
assert.deepEqual(sorts[0].games.map((x) => x.universeId), [1, 2, 5], "sponsored, duplicate and id-less rows dropped");
assert.match(sorts[0].games[2].name, /5/, "blank name gets a stand-in with the id");
assert.equal(sorts[1].name, "up", "blank display name falls back to the id");
assert.deepEqual(R.parseSorts(null), []); assert.deepEqual(R.parseSorts({ sorts: "x" }), []);
assert.deepEqual(R.mergeSorts(sorts, [{ id: "up", name: "dup", games: [] }, { id: "new", name: "N", games: [g(9)] }]).map((s) => s.id), ["top-trending", "up", "new"]);

// ── Top N choices: steps under the length, then the length ──
assert.deepEqual(R.topChoices(0), []);
assert.deepEqual(R.topChoices(7), [7]);
for (const len of [11, 98, 100, 4321]) {
  const c = R.topChoices(len);
  assert.equal(c[0], 10, "the settings text promises a Top 10"); assert.equal(c.at(-1), len, "the last one is all");
  assert.ok(c.every((n, i) => !i || n > c[i - 1]), "rising, none twice");
}
assert.deepEqual(R.topChoices(10), [10]);

// ── pick: inside the top N, never the same game twice in a row when there is another ──
const s = { id: "s", name: "S", games: [1, 2, 3, 4, 5].map((u) => g(u)) };
assert.equal(R.pick(s, 2, () => 0.99).universeId, 2, "pool is the first N");
assert.equal(R.pick(s, 1, () => 0.5).universeId, 1);
assert.equal(R.pick(s, 1, () => 0.5, 1).universeId, 1, "one game: repeats are allowed");
for (let i = 0; i < 50; i++) assert.notEqual(R.pick(s, 5, Math.random, 3).universeId, 3, "no repeat of the last pick");
assert.equal(R.pick(undefined, 5), null); assert.equal(R.pick({ id: "e", name: "E", games: [] }, 5), null);
const hits = new Set(); for (let i = 0; i < 400; i++) hits.add(R.pick(s, 5).universeId);
assert.equal(hits.size, 5, "every game in the pool can come up");

// ── URL: page filters carried, junk dropped ──
assert.equal(R.sortsUrl("abc", "?device=computer&country=us"), "https://apis.roblox.com/explore-api/v1/get-sorts?sessionId=abc&device=computer&country=us");
assert.equal(R.sortsUrl("abc", "?device=<x>&country=united", "tok"), "https://apis.roblox.com/explore-api/v1/get-sorts?sessionId=abc&sortsPageToken=tok");
assert.equal(R.likePct(sorts[0].games[0]), 90); assert.equal(R.likePct({ universeId: 1, rootPlaceId: 1, name: "" }), null);

// a chart without an id: its name is the id, never its place in the answer (two pages would lose one); ids that lead nowhere are out
const bare = (name, games) => R.parseSorts({ sorts: [{ contentType: "Games", sortDisplayName: name, games }] });
assert.deepEqual(R.mergeSorts(bare("A", [g(1)]), bare("B", [g(2)])).map((x) => x.id), ["A", "B"]);
assert.deepEqual(bare("", [g(1)]), []); assert.deepEqual(bare("A", [g(-1), g(1.5), g(1, { rootPlaceId: 0 })]), []);

console.log("roulette.test.mjs ok");
