// Ported from test/unit/gameoverview.test.mjs, checks unchanged. Its private server test belongs to servers.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const all = await load("", { code: 'export * from "./features/games/logic/stats"; export * from "./features/games/logic/places"; export * from "./features/games/logic/badges"; export * from "./features/games/logic/manage";' });
const O = all, M = all;

test("parseGame reads the games API row", () => {
  const g = O.parseGame({ data: [{ id: 1, playing: 353979, visits: 45880536708, favoritedCount: 30026992, maxPlayers: 35, genre: "RPG", genre_l1: "Roleplay & Avatar Sim", genre_l2: "Pet Care",
    created: "2017-07-14T19:26:21.347Z", updated: "2026-12-18T21:06:27.651Z", creator: { id: 295182, name: "Uplift Games", type: "Group" } }] });
  assert.equal(g.playing, 353979); assert.equal(g.visits, 45880536708); assert.equal(g.favorites, 30026992); assert.equal(g.maxPlayers, 35);
  assert.equal(g.genre, "Roleplay & Avatar Sim · Pet Care");
  assert.equal(g.created, Date.parse("2017-07-14T19:26:21.347Z"));
  assert.deepEqual(g.creator, { id: 295182, type: "Group", name: "Uplift Games" });
  assert.equal(O.parseGame({ data: [] }), null);
  assert.equal(O.parseGame(null), null);
  const bare = O.parseGame({ data: [{ playing: -1, genre: "All", creator: { id: 5, type: "Weird" } }] });
  assert.equal(bare.playing, null); assert.equal(bare.genre, ""); assert.equal(bare.creator, null); assert.equal(bare.updated, null);
});

test("likeRatio rounds down and needs votes", () => {
  assert.deepEqual(O.likeRatio({ data: [{ upVotes: 9999, downVotes: 1 }] }), { up: 9999, down: 1, pct: 99.9 });
  assert.equal(O.likeRatio({ data: [{ upVotes: 0, downVotes: 0 }] }), null);
  assert.equal(O.likeRatio(null), null);
  assert.equal(O.likeRatio({ data: [{ upVotes: 1, downVotes: 2 }] }).pct, 33.3);
});

test("statText: Roblox's own text while it still says the number, then its style", () => {
  assert.equal(O.statText(123_456_789, "123M+"), "123M+");
  assert.equal(O.statText(9_250_000, "9.1M+"), "9.2M+");
  assert.equal(O.statText(1200, "1.200"), "1.200");
  assert.equal(O.statText(9_150_000, "9.1M+"), "9.1M+");
  assert.equal(O.statText(1234, "1,200"), "1,234");
  assert.equal(O.statText(12_400, "12K"), "12K"); assert.equal(O.statText(13_400, "12K"), "13.4K");
});

test("sparkline samples: one per half-minute, capped, never mutates", () => {
  const a = O.pushSample([], 0, 10);
  const b = O.pushSample(a, 10_000, 12); // under 30 s: replaces
  assert.deepEqual(b, [[0, 12]]);
  assert.deepEqual(a, [[0, 10]]);
  let s = [];
  for (let i = 0; i < 100; i++) s = O.pushSample(s, i * 60_000, i);
  assert.equal(s.length, O.MAX_SAMPLES);
  assert.equal(s[0][1], 100 - O.MAX_SAMPLES);
  assert.deepEqual(O.pushSample([["x", 1], [0, 5]], 60_000, 6), [[0, 5], [60_000, 6]], "garbage from sessionStorage is dropped");
});

test("sparkPath and sessionDelta", () => {
  assert.equal(O.sparkPath([[0, 1]], 40, 16), "");
  assert.equal(O.sparkPath([[0, 1], [60_000, 3]], 40, 16), "M2.0 14.0L38.0 2.0");
  assert.equal(O.sparkPath([[0, 5], [60_000, 5]], 40, 16), "M2.0 8.0L38.0 8.0", "flat series = middle line");
  assert.equal(O.sessionDelta([[0, 100], [1, 80], [2, 130]]), 30);
  assert.equal(O.sessionDelta([[0, 1]]), null);
});

test("rarityLabel follows Roblox's words", () => {
  assert.equal(O.rarityLabel(95), "Freebie");
  assert.equal(O.rarityLabel(85), "Cake Walk");
  assert.equal(O.rarityLabel(50), "Easy");
  assert.equal(O.rarityLabel(30), "Moderate");
  assert.equal(O.rarityLabel(25), "Challenging");
  assert.equal(O.rarityLabel(10), "Hard");
  assert.equal(O.rarityLabel(5), "Extreme");
  assert.equal(O.rarityLabel(1), "Insane");
  assert.equal(O.rarityLabel(0.4), "Impossible");
  // Breaks if: Roblox's fraction is shown as a percentage: 13% of the players as "0.1% (Impossible)"
  assert.equal(O.rarityText(0.13), "13.0% (Hard)");
});

test("canManage, creatorHub, creatorGames", () => {
  assert.equal(O.canManage({ data: [{ universeId: 7, canManage: true }] }, 7), true);
  assert.equal(O.canManage({ data: [{ universeId: 7, canManage: false }] }, 7), false);
  assert.equal(O.canManage({ data: [{ universeId: 8, canManage: true }] }, 7), false);
  assert.equal(O.canManage(null, 7), false);
  assert.match(O.creatorHub(7).analytics, /^https:\/\/create\.roblox\.com\/dashboard\/creations\/experiences\/7\//);
  const rows = { data: [{ id: 1, name: "This", rootPlace: { id: 11 }, placeVisits: 9 }, { id: 2, name: "Small", rootPlace: { id: 22 }, placeVisits: 5 },
    { id: 3, name: "Big", rootPlace: { id: 33 }, placeVisits: 500 }, { id: 4, name: "No place" }] };
  assert.deepEqual(O.creatorGames(rows, 1).map((g) => g.name), ["Big", "Small"]);
  assert.equal(O.creatorGames(rows, 1, 1).length, 1);
});

test("orderTabs keeps saved order, new tabs after, unknown ids dropped", () => {
  assert.deepEqual(M.orderTabs(["tab-about", "tab-store", "tab-game-instances"], []), ["tab-about", "tab-store", "tab-game-instances"]);
  assert.deepEqual(M.orderTabs(["tab-about", "tab-store", "tab-game-instances", "tab-rx-subplaces"], ["tab-game-instances", "gone", "tab-about", 5]),
    ["tab-game-instances", "tab-about", "tab-store", "tab-rx-subplaces"]);
});

test("hiddenBadges: earned in this experience's places, not listed", () => {
  const places = new Set([100, 101]);
  const mine = [
    { id: 1, name: "Listed", awarder: { id: 100, type: "Place" } },
    { id: 2, name: "Hidden", displayName: "Hidden badge", enabled: false, awarder: { id: 101, type: "Place" } },
    { id: 3, name: "Other game", awarder: { id: 999, type: "Place" } },
    { id: 4, name: "No awarder" },
    { id: 2, name: "Dup", awarder: { id: 101, type: "Place" } },
    { id: 5, name: "Still enabled", awarder: { id: 100 } },
  ];
  assert.deepEqual(M.hiddenBadges(mine, [{ id: 1 }], places), [{ id: 2, name: "Hidden badge", enabled: false }, { id: 5, name: "Still enabled", enabled: true }]);
  assert.deepEqual(M.hiddenBadges([], [], places), []);
  assert.deepEqual(M.hiddenBadges(mine, [{ id: "1" }, { id: "2" }, null, "x"], places).map((b) => b.id), [5], "listed ids that come as text count too");
  assert.deepEqual(M.hiddenBadges([null, "x", { id: "6", awarder: { id: "100" } }, { id: 7, awarder: { id: 100, type: "User" } }], [], places), [{ id: 6, name: "Badge 6", enabled: true }], "odd rows are passed over, and only a place gives badges");
});

test("songTime", () => {
  assert.equal(M.songTime(200), "3:20");
  assert.equal(M.songTime(60), "1:00");
  assert.equal(M.songTime(5), "0:05");
});
