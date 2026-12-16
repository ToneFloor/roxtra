import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/gameextras.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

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
assert.deepEqual(ids(m.sortPlaces(places, "default", "asc")), [2, 3, 1], "asc reverses default");
assert.deepEqual(ids(m.sortPlaces(places, "updated", "desc")), [2, 3, 1]);
assert.deepEqual(ids(m.sortPlaces(places, "updated", "asc")), [1, 3, 2]);
assert.deepEqual(ids(m.sortPlaces(places, "created", "desc")), [2, 3, 1]);
assert.deepEqual(ids(m.sortPlaces(places, "name", "asc")), [2, 3, 1], "alpha Bravo Root, case-insensitive-ish locale order");
const beforeP = ids(places); m.sortPlaces(places, "name", "desc"); assert.deepEqual(ids(places), beforeP, "sort must not mutate");
assert.deepEqual(ids(m.filterPlaces(places, "  BRA ")), [3]);
assert.deepEqual(ids(m.filterPlaces(places, "")), [3, 1, 2]);
assert.deepEqual(m.filterPlaces(places, "zzz"), []);

// ── bookmarks ──
let n = 0; const mk = () => "cat" + ++n;
let s = m.normalizeBookmarks(undefined);
assert.equal(s.categories.length, 1); assert.deepEqual(s.bookmarks, {});
s = m.applyBookmarkOp(s, { type: "save", universeId: 10, rootPlaceId: 100, name: "Game A" }, 1000, mk);
assert.deepEqual(s.bookmarks[10].categoryIds, ["uncategorized"]); assert.equal(s.bookmarks[10].addedAt, 1000);
s = m.applyBookmarkOp(s, { type: "save", universeId: 10, rootPlaceId: 100, newCategory: " Favs ", categoryIds: ["uncategorized"] }, 2000, mk);
assert.equal(s.categories.length, 2); assert.equal(s.categories[1].name, "Favs");
assert.deepEqual(s.bookmarks[10].categoryIds, ["uncategorized", "cat1"]);
assert.equal(s.bookmarks[10].addedAt, 1000, "re-saving keeps the original added time");
assert.equal(s.bookmarks[10].name, "Game A", "re-saving without a name keeps the old name");
s = m.applyBookmarkOp(s, { type: "save", universeId: 11, rootPlaceId: 101, name: "Game B", newCategory: "favs", categoryIds: [] }, 3000, mk);
assert.equal(s.categories.length, 2, "category name match is case-insensitive, no duplicate");
assert.deepEqual(s.bookmarks[11].categoryIds, ["cat1"]);
assert.deepEqual(m.listBookmarks(s, null).map((b) => b.universeId), [11, 10], "newest first");
assert.deepEqual(m.listBookmarks(s, "cat1").map((b) => b.universeId), [11, 10]);
assert.deepEqual(m.listBookmarks(s, "uncategorized").map((b) => b.universeId), [10]);
s = m.applyBookmarkOp(s, { type: "deleteCategory", categoryId: "cat1" }, 4000, mk);
assert.deepEqual(s.bookmarks[11].categoryIds, ["uncategorized"], "deleting a category moves orphans to Uncategorized");
assert.deepEqual(s.bookmarks[10].categoryIds, ["uncategorized"]);
assert.throws(() => m.applyBookmarkOp(s, { type: "deleteCategory", categoryId: "uncategorized" }), /Invalid category/);
assert.throws(() => m.applyBookmarkOp(s, { type: "deleteCategory", categoryId: "nope" }), /no longer exists/);
assert.throws(() => m.applyBookmarkOp(s, { type: "save", universeId: 0, rootPlaceId: 1 }), /Invalid universe/);
assert.throws(() => m.applyBookmarkOp(s, { type: "save", universeId: 5, rootPlaceId: 0 }), /Invalid root place/);
assert.throws(() => m.applyBookmarkOp(s, { type: "save", universeId: 5, rootPlaceId: 1, newCategory: "   " }), /1-60/);
assert.throws(() => m.applyBookmarkOp(s, { type: "explode" }), /Invalid bookmark operation/);
const before = JSON.stringify(s); m.applyBookmarkOp(s, { type: "remove", universeId: 10 }); assert.equal(JSON.stringify(s), before, "ops never mutate the input");
s = m.applyBookmarkOp(s, { type: "remove", universeId: 10 }); assert.deepEqual(Object.keys(s.bookmarks), ["11"]);
// junk in storage is repaired
const rep = m.normalizeBookmarks({ categories: [{ id: "x", name: "  X " }, { id: "x", name: "dup" }, { id: 5 }, { id: "uncategorized", name: "hack" }], bookmarks: { a: { universeId: 7, rootPlaceId: 70, categoryIds: ["x", "ghost"], name: "n" }, b: { universeId: "bad", rootPlaceId: 1 }, c: { universeId: 8, rootPlaceId: 80, categoryIds: ["ghost"] } } });
assert.deepEqual(rep.categories.map((c) => c.name), ["Uncategorized", "X"]);
assert.deepEqual(rep.bookmarks[7].categoryIds, ["x"]); assert.deepEqual(rep.bookmarks[8].categoryIds, ["uncategorized"]); assert.equal(rep.bookmarks[8].name, ""); assert.equal(Object.keys(rep.bookmarks).length, 2);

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
assert.deepEqual(bid(m.sortBadges(badges, "name")), [2, 3, 1]);
assert.deepEqual(bid(m.sortBadges(badges, "nonsense")), [1, 2, 3], "unknown sort = default");
assert.equal(m.BADGE_SORTS.length, 10);
const aw = m.parseAwardedDates({ data: [{ badgeId: 1, awardedDate: "2024-05-05T10:00:00Z" }, { badgeId: 2, awardedDate: "garbage" }, { badgeId: "x" }, { badgeId: 4, awardedDate: null }] });
assert.deepEqual([...aw.keys()], [1], "only valid ids with real dates are 'owned'");
assert.equal(m.parseAwardedDates({ data: [] }).size, 0, "empty list = owns none (a successful answer)");
assert.equal(m.parseAwardedDates({ errors: [] }), null, "wrong shape = unknown, NOT 'owns none'");
assert.equal(m.parseAwardedDates(null), null);

// ── bot detector ──
assert.equal(m.aHash(new Array(64).fill(100)), "0".repeat(64), "flat image: nothing is brighter than the mean");
const half = [...new Array(32).fill(0), ...new Array(32).fill(255)];
assert.equal(m.aHash(half), "0".repeat(32) + "1".repeat(32));
assert.equal(m.hashDistance("0000", "0110"), 2); assert.equal(m.hashDistance("01", "0111"), 2, "length difference counts");
const rnd = (seed) => { let x = seed; return () => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296; };
const randomHash = (r) => Array.from({ length: 64 }, () => (r() > 0.5 ? "1" : "0")).join("");
const r = rnd(7);
const organic = Array.from({ length: 100 }, () => randomHash(r));
const sc0 = m.scoreBots(organic);
assert.equal(sc0.level, "none"); assert.equal(sc0.bots, 0, "random avatars: nothing flagged");
// 20 identical headshots placed in windows (4 per window of 10) -> flagged, each counted
const bot = randomHash(r);
const mixed = organic.map((h, i) => (i % 5 < 2 ? bot : h));            // 40 of 100 are the same avatar
const sc1 = m.scoreBots(mixed);
assert.equal(sc1.sampled, 100); assert.equal(sc1.bots, 40, "identical avatars each counted once (a Set would collapse them to 1)");
assert.equal(sc1.level, "lots");
// near-duplicates (3 bits off) also count; 6 bits off do not
const flip = (h, k) => h.split("").map((c, i) => (i < k ? (c === "1" ? "0" : "1") : c)).join("");
const near = organic.map((h, i) => (i === 0 ? bot : i === 1 ? flip(bot, 3) : h));
assert.equal(m.scoreBots(near).bots, 2);
const far = organic.map((h, i) => (i === 0 ? bot : i === 1 ? flip(bot, 6) : h));
assert.equal(m.scoreBots(far).bots, 0, "6 bits apart is a different avatar");
// two copies in DIFFERENT windows are not a pair
const split = organic.map((h, i) => (i === 0 || i === 50 ? bot : h));
assert.equal(m.scoreBots(split).bots, 0, "same avatar far apart is not flagged");
// 'some' band: 12 of 100
const some = organic.map((h, i) => (i % 10 < 2 && i < 60 ? bot : h));   // 12
assert.equal(m.scoreBots(some).bots, 12); assert.equal(m.scoreBots(some).level, "some");
// small sample = no verdict; nulls skipped
assert.equal(m.scoreBots(organic.slice(0, 30)).level, "unknown");
assert.equal(m.scoreBots([...organic.slice(0, 50), ...new Array(40).fill(null)]).level, "unknown", "null (failed) images do not count toward the sample");
assert.equal(m.scoreBots([...mixed.slice(0, 80), null, null]).sampled, 80);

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
  assert.equal(m.badgeProgress(known, [77], true), null, "nothing known: no line");
  assert.equal(m.badgeProgress(new Map(), [], true), null);
}

// ── avatar type note ──
assert.equal(m.avatarTypeNote("R6", "R15"), "This game uses R6, so your R15 avatar will change while you play.");
assert.equal(m.avatarTypeNote("R15", "R6"), "This game uses R15, so your R6 avatar will change while you play.");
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
