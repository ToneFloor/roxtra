// Discovery Roulette, the pure half. The old file's date format checks belong to whoever owns dateFormat (the core).
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const R = await load("features/servers/roulette.model.ts");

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
assert.equal(sorts[0].games[2].name, "Experience 5", "blank name gets a stand-in");
assert.equal(sorts[1].name, "up", "blank display name falls back to the id");
assert.deepEqual(R.parseSorts(null), []); assert.deepEqual(R.parseSorts({ sorts: "x" }), []);
assert.deepEqual(R.mergeSorts(sorts, [{ id: "up", name: "dup", games: [] }, { id: "new", name: "N", games: [g(9)] }]).map((s) => s.id), ["top-trending", "up", "new"]);

// ── Top N choices: steps under the length, then the length ──
assert.deepEqual(R.topChoices(0), []);
assert.deepEqual(R.topChoices(7), [7]);
assert.deepEqual(R.topChoices(98), [10, 25, 50, 98]);
assert.deepEqual(R.topChoices(100), [10, 25, 50, 100]);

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

console.log("roulette.test.mjs ok");
