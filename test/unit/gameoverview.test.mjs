// Game page overview strip, sparkline, badge rarity, tab order, hidden badges, songs (src/shared/gameOverview.ts, src/shared/gameMore.ts),
// and the private-server friendsAllowed field (src/shared/servers.ts).
import assert from "node:assert/strict";
import test from "node:test";
import * as esbuild from "esbuild";
const load = async (f) => {
  const out = await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
};
const O = await load("src/shared/gameOverview.ts");
const M = await load("src/shared/gameMore.ts");
const S = await load("src/shared/servers.ts");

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

test("compact and statText", () => {
  assert.equal(O.compact(950), "950");
  assert.equal(O.compact(12345), "12.3K");
  assert.equal(O.compact(999_999), "999K");
  assert.equal(O.compact(1_250_000_000), "1.2B");
  assert.equal(O.compact(45_880_536_708), "45.8B");
  assert.equal(O.statText(9_150_000, "9.1M+"), "9.1M+");
  assert.equal(O.statText(1234, "1,200", "en-US"), "1,234");
  assert.equal(O.statText(12_400, "12K"), "12.4K");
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
});

test("songTime", () => {
  assert.equal(M.songTime(237), "3:57");
  assert.equal(M.songTime(60), "1:00");
  assert.equal(M.songTime(5), "0:05");
});

test("private server details carry friendsAllowed", () => {
  assert.equal(S.normalizeVipDetails({ active: true, permissions: { friendsAllowed: true } }).friendsAllowed, true);
  assert.equal(S.normalizeVipDetails({ active: true, permissions: { friendsAllowed: false } }).friendsAllowed, false);
  assert.equal(S.normalizeVipDetails({ active: true }).friendsAllowed, null, "unknown stays unknown");
});
