// Ported from test/unit/gameextras.test.mjs, checks unchanged. Its bookmark part belongs to discover-chat, its bot part to profile (shared/bots.ts).
//   node --test test/games/*.test.mjs
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load("", { code: 'export * from "./features/games/logic/places"; export * from "./features/games/logic/badges"; export { statTips } from "./features/games/logic/stats";' });

// ── ids ──
assert.equal(m.placeIdFromPath("/games/920587237/Adopt-Me"), 920587237);
assert.equal(m.placeIdFromPath("/games/start"), null);
assert.equal(m.badgeIdFromHref("https://www.roblox.com/badges/2124439922/Tiny-Isles"), 2124439922);
assert.equal(m.badgeIdFromHref("/users/1/profile"), null);

// ── subplaces ──
const places = m.normalizePlaces([
  { id: 3, name: "Bravo", isRootPlace: false, created: "2020-01-02T00:00:00Z", updated: "2024-01-01T00:00:00Z" },
  { id: 1, name: "Root", isRootPlace: true, created: "2019-01-01T00:00:00Z", updated: "2023-01-01T00:00:00Z" },
  { id: 2, name: "alpha", isRootPlace: false, created: "2021-01-01T00:00:00Z", updated: "2025-01-01T00:00:00Z" },
  { id: 2, name: "dupe" }, { id: -4, name: "bad" }, null, { name: "noid" },
]);
assert.deepEqual(places.map((p) => p.id), [3, 1, 2], "bad rows and duplicate ids dropped");
const ids = (l) => l.map((p) => p.id);
assert.deepEqual(ids(m.sortPlaces(places, "default", "desc")), [1, 3, 2], "main place first, API order kept");
assert.deepEqual(ids(m.sortPlaces(places, "default", "asc")), [1, 3, 2], "the default has one order only");
assert.deepEqual(ids(m.sortPlaces(places, "updated", "desc")), [2, 3, 1]);
assert.deepEqual(ids(m.sortPlaces(places, "updated", "asc")), [1, 3, 2]);
assert.deepEqual(ids(m.sortPlaces(places, "created", "desc")), [2, 3, 1]);
assert.deepEqual(ids(m.sortPlaces(places, "name", "asc")), [2, 3, 1], "alpha Bravo Root, case-insensitive-ish locale order");
const beforeP = ids(places); m.sortPlaces(places, "name", "desc"); assert.deepEqual(ids(places), beforeP, "sort must not mutate");
assert.deepEqual(ids(m.filterPlaces(places, "  BRA ")), [3]);
assert.deepEqual(ids(m.filterPlaces(places, "")), [3, 1, 2]);
assert.deepEqual(m.filterPlaces(places, "zzz"), []);

// ── badges ──
const badges = m.normalizeBadges([
  { id: 1, name: "Zed", displayName: "Zed", created: "2020-01-01T00:00:00Z", updated: "2022-01-01T00:00:00Z", statistics: { awardedCount: 50, pastDayAwardedCount: 1, winRatePercentage: 12.5 } },
  { id: 2, name: "Amy", created: "2021-01-01T00:00:00Z", updated: "2024-01-01T00:00:00Z", statistics: { awardedCount: 900, pastDayAwardedCount: 40, winRatePercentage: 0.4 } },
  { id: 3, name: "Bob", created: "2019-01-01T00:00:00Z", updated: "2023-01-01T00:00:00Z", statistics: { awardedCount: 5, pastDayAwardedCount: 0, winRatePercentage: 0 } },
  { id: 3, name: "dupe" }, { name: "noid" },
]);
assert.equal(badges.length, 3);
const bid = (l) => l.map((b) => b.id);
assert.deepEqual(bid(m.sortBadges(badges, "default")), [1, 2, 3]);
assert.deepEqual(bid(m.sortBadges(badges, "updated")), [2, 3, 1]);
assert.deepEqual(bid(m.sortBadges(badges, "newest")), [2, 1, 3]);
assert.deepEqual(bid(m.sortBadges(badges, "oldest")), [3, 1, 2]);
assert.deepEqual(bid(m.sortBadges(badges, "mostWon")), [2, 1, 3]);
assert.deepEqual(bid(m.sortBadges(badges, "leastWon")), [3, 1, 2]);
assert.deepEqual(bid(m.sortBadges(badges, "wonYesterday")), [2, 1, 3]);
assert.deepEqual(bid(m.sortBadges(badges, "rarest")), [3, 2, 1], "lowest win rate first");
assert.deepEqual(bid(m.sortBadges(badges, "easiest")), [1, 2, 3]);
const alike = m.normalizeBadges([[1, 9, 50], [2, 7, 80], [3, 9, 20]].map(([id, pastDayAwardedCount, awardedCount]) => ({ id, statistics: { awardedCount, pastDayAwardedCount, winRatePercentage: 0.001 } })));
assert.deepEqual(bid(m.sortBadges(alike, "rarest")), [2, 3, 1], "the same rounded rate: yesterday's wins decide, then all wins");
assert.deepEqual(bid(m.sortBadges(alike, "easiest")), [1, 3, 2]);
assert.deepEqual(bid(m.sortBadges(badges, "name")), [2, 3, 1]);
assert.deepEqual(bid(m.sortBadges(badges, "nonsense")), [1, 2, 3], "unknown sort = default");
assert.equal(m.BADGE_SORTS.length, 10);
const aw = m.parseAwardedDates({ data: [{ badgeId: 1, awardedDate: "2024-05-05T10:00:00Z" }, { badgeId: 2, awardedDate: "garbage" }, { badgeId: "x" }, { badgeId: 4, awardedDate: null }] });
assert.deepEqual([...aw.keys()], [1], "only valid ids with real dates are 'owned'");
assert.equal(m.parseAwardedDates({ data: [] }).size, 0, "empty list = owns none (a successful answer)");
assert.equal(m.parseAwardedDates({ errors: [] }), null, "wrong shape = unknown, NOT 'owns none'");
assert.equal(m.parseAwardedDates(null), null);

// ── friends who played ──
const fp = m.normalizeFriendsPlayed({ data: [
  { friendUserId: 5, lastPlayedTimestamp: "2026-01-01T00:00:00Z" }, { FriendUserId: 6, LastPlayedTimestamp: "2026-03-01T00:00:00Z" },
  { friendUserId: 7 }, { friendUserId: 5, lastPlayedTimestamp: "2027-01-01T00:00:00Z" }, { friendUserId: "x" }, { friendUserId: 8, lastPlayedTimestamp: "nope" },
] });
assert.deepEqual(fp.map((f) => f.id), [6, 5, 7, 8], "newest first, no-date rows last by id, duplicates dropped (first wins)");
assert.equal(fp[3].lastPlayed, null);
assert.deepEqual(m.normalizeFriendsPlayed(null), []); assert.deepEqual(m.normalizeFriendsPlayed({ data: "x" }), []);


// ── badge progress line ("You have 12 of 40") ──
{
  const known = new Map([[1, "2023-01-01T00:00:00Z"], [2, null], [3, "2024-02-02T00:00:00Z"], [9, null]]);
  assert.equal(m.badgeProgress(known, [1, 2, 3], true), "You have 2 of 3 badges", "complete list: have of total");
  assert.equal(m.badgeProgress(known, [1, 2, 3], false), "You have 2 of the 3 badges shown", "more to load: never claims a total it does not know");
  assert.equal(m.badgeProgress(known, [1, 1, 2, 3, 3], true), "You have 2 of 3 badges", "a badge in two lists (original + sorted) counts once");
  assert.equal(m.badgeProgress(known, [1, 2, 77], true), "You have 1 of 2 badges", "a badge whose ownership is not known yet is left out, not counted as missing");
  assert.equal(m.badgeProgress(known, [1], true), "You have 1 of 1 badge");
  assert.equal(m.badgeProgress(known, [77], true), null, "nothing known: no line");
  assert.equal(m.badgeProgress(new Map(), [], true), null);
}

// ── avatar type note ──
const note = m.avatarTypeNote("R6", "R15"), other = m.avatarTypeNote("R15", "R6"); // the words are free, both types must be named
for (const text of [note, other]) { assert.match(text, /\bR6\b/); assert.match(text, /\bR15\b/); }
assert.notEqual(note, other, "says which one is the game's");
assert.equal(m.avatarTypeNote("R6", "R6"), null, "same type: nothing to say");
assert.equal(m.avatarTypeNote("PlayerChoice", "R15"), null, "player choice: nothing to say");
assert.equal(m.avatarTypeNote(null, "R15"), null); assert.equal(m.avatarTypeNote("R6", null), null); assert.equal(m.avatarTypeNote("MorphToR6", "R15"), null, "only the parsed R6/R15 values count");

// ── exact stat tooltips ──
{
  const t = m.statTips({ data: [{ playing: 1234, visits: 12345678901, favoritedCount: 4500 }] }, { data: [{ upVotes: 9996, downVotes: 4 }] });
  assert.deepEqual(t, { active: "1,234 playing now", favorites: "4,500 favorites", visits: "12,345,678,901 visits", up: "9,996 likes", down: "4 dislikes", votes: "9,996 likes · 4 dislikes · 99.9% liked" }, "99.96% is shown as 99.9%, never rounded up to 100");
  assert.deepEqual(m.statTips(null, undefined), { active: null, favorites: null, visits: null, up: null, down: null, votes: null }, "no answer: no tooltips");
  assert.equal(m.statTips({ data: [{ visits: "x", favoritedCount: -1 }] }, { data: [{ upVotes: 0, downVotes: 0 }] }).visits, null, "bad numbers are skipped");
  assert.equal(m.statTips({}, { data: [{ upVotes: 0, downVotes: 0 }] }).votes, "0 likes · 0 dislikes", "no votes yet: no percentage");
}

console.log("gameextras: all assertions passed");
