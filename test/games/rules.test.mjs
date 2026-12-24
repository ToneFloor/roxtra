// The rules 0.8.0 got wrong or never tested. Each test names the break it must catch.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load("", { code: 'export * from "./features/games/logic/stats"; export * from "./features/games/logic/places"; export * from "./features/games/logic/badges"; export * from "./features/games/logic/items";' });

test("a page of badges is as long as its setting says", async () => { // breaks if: one of the two numbers changes alone
  const text = await load("", { code: 'export { default } from "./features/settings-ui/text/games";' });
  assert.match(JSON.stringify(text), new RegExp(`"title":"${m.PAGE_SIZE} badges per page"`));
});
test("badge total: never while one badge is unknown or the list is cut short", () => {
  const known = new Map([[1, null], [2, "2024-01-01T00:00:00Z"]]);
  assert.equal(m.isComplete(known, [1, 2], true), true);
  assert.equal(m.isComplete(known, [1, 2, 3], true), false, "3 is unknown");
  assert.equal(m.isComplete(known, [1, 2], false), false, "Roblox has more");
});

test("page storage: 0.8.0's values are read, junk from page scripts is not", () => {
  assert.equal(m.readSort("rarest"), "rarest");
  for (const bad of [null, "nope", "constructor", 5, {}]) assert.equal(m.readSort(bad), "default");
  assert.deepEqual(m.readOrder(["tab-about", 5, null]), ["tab-about"]);
  for (const bad of [null, {}, "x", 7]) { assert.deepEqual(m.readOrder(bad), []); assert.deepEqual(m.readSamples(bad), []); }
  assert.deepEqual(m.readSamples([[1, 2], ["a", 1], null, [3, 4]]), [[1, 2], [3, 4]]);
});

test("tabs: can go last, and saving keeps a tab that is not on this page", () => {
  assert.deepEqual(m.moveTab(["a", "b", "c"], "a", "c", "after"), ["b", "c", "a"]);
  assert.deepEqual(m.moveTab(["a", "b", "c"], "c", "a", "before"), ["c", "a", "b"]);
  assert.deepEqual(m.moveTab(["a", "b"], "a", "a", "after"), ["a", "b"]);
  assert.deepEqual(m.moveTab(["a", "b"], "a", "gone", "after"), ["a", "b"]);
  assert.deepEqual(m.keepAbsent(["b", "a"], ["a", "sub", "b"]), ["b", "a", "sub"], "sub still follows a");
  assert.deepEqual(m.keepAbsent(["a", "b"], ["sub", "a"]), ["sub", "a", "b"]);
  assert.deepEqual(m.keepAbsent(["a", "b"], null), ["a", "b"]);
});

const g = { playing: 353_979, favorites: 30_026_992, visits: 45_880_536_708, updated: new Date(2026, 11, 18, 15).getTime() };
const map = (rows) => Object.fromEntries(m.matchStats(rows.map(([label, value]) => ({ label, value })), g));
test("stats row: by English label, else by the value, else nothing", () => {
  assert.deepEqual(map([["Active", "1"], ["Favorites", "2"], ["Visits", "3"], ["Created", "7/14/2017"], ["Updated", "x"]]), { active: 0, favorites: 1, visits: 2, updated: 4 });
  assert.deepEqual(map([["Aktiv", "353.979"], ["Favoriten", "30M+"], ["Besuche", "45,8B+"], ["Erstellt", "14.7.2017"], ["Aktualisiert", "18.12.2026"], ["Servergröße", "35"]]), { visits: 2, favorites: 1, active: 0, updated: 4 });
  assert.deepEqual(map([["x", "12/18/2026"], ["y", "12/18/2026"]]), {}, "created and updated on one day: no guess");
  assert.deepEqual(map([["x", "354,000"], ["y", "353,000"]]), {}, "two rows fit: no guess");
});
test("same day in every order, not another day", () => {
  for (const t of ["12/18/2026", "18.12.2026", "2026/12/18", "18-12-26", "12/19/2026"]) assert.equal(m.sameDay(t, g.updated), true, t);
  for (const t of ["12/28/2026", "12/18/2025", "35", "1,234,567", "18 dec 2026"]) assert.equal(m.sameDay(t, g.updated), false, t);
});
test("statRange", () => {
  assert.deepEqual(m.statRange("9.1M+"), [9_100_000, 9_200_000]);
  assert.deepEqual(m.statRange("1 234"), [1234, 1235]);
  assert.equal(m.statRange("7/14/2017"), null); assert.equal(m.statRange("--"), null);
});

const pass = (id, name, forSale = true) => ({ id, name, forSale });
test("store cards: by link, else by a name only one pass on sale has", () => { // breaks if: a product's card is taken for an old pass with its name, and hidden with it
  const passes = [pass(1, "Gold"), pass(2, "Gold"), pass(3, "VIP"), pass(4, "Pet"), pass(5, "Pet", false), pass(6, "Sword", false)];
  const found = [{ id: null, text: "Pet" }, { id: 2, text: "" }, { id: null, text: "gold" }, { id: null, text: " vip " }, { id: null, text: "VIP" }, { id: 99, text: "Pet" }, { id: null, text: "Sword" }];
  assert.deepEqual([...m.matchCards(found, passes)].sort(), [[2, 1], [3, 3], [4, 0]], "Gold is skipped: two passes have that name. Sword too: that pass is off sale");
});

test("the game's name must come from the row of that universe", () => {
  assert.equal(m.parseGameName({ data: [{ id: 8, name: "Other" }, { id: 7, name: " Mine " }] }, 7), "Mine");
  assert.equal(m.parseGameName({ data: [{ id: 8, name: "Other" }] }, 7), null);
});

test("a badge number Roblox leaves out is unknown, never 0, and sorts last", () => {
  const list = m.normalizeBadges([{ id: 1 }, { id: 2, statistics: { awardedCount: 5, winRatePercentage: 0 } }, { id: 3, statistics: { awardedCount: 9, winRatePercentage: 50 } }]);
  assert.deepEqual([list[0].awarded, list[0].winRate], [null, null]);
  for (const [sort, ids] of [["mostWon", [3, 2, 1]], ["leastWon", [2, 3, 1]], ["rarest", [2, 3, 1]], ["easiest", [3, 2, 1]]]) assert.deepEqual(m.sortBadges(list, sort).map((x) => x.id), ids, sort);
});

test("songs and avatar type: a broken answer is no empty list and no guess", () => {
  for (const bad of [null, {}, { songs: "x" }]) assert.throws(() => m.parseSongs(bad));
  assert.deepEqual(m.parseSongs({ songs: [] }), []);
  assert.deepEqual(m.parseSongs({ songs: [{ assetId: 5, title: "A", artist: "B", duration: 200, albumArtAssetId: 9 }, { assetId: 5, title: "again" }, { title: "no id" }, { assetId: 6, title: "C", duration: -1 }] }),
    [{ id: 5, title: "A", artist: "B", seconds: 200, art: 9 }, { id: 6, title: "C", artist: "", seconds: 0, art: null }]);
  assert.deepEqual(["MorphToR6", "MorphToR15", "PlayerChoice", 5].map((gameAvatarType) => m.parseStartType({ gameAvatarType })), ["R6", "R15", null, null]);
  assert.deepEqual([null, {}, { playerAvatarType: 5 }, { playerAvatarType: "" }, { playerAvatarType: "R15" }].map(m.parseAvatarType), [null, null, null, null, "R15"]);
  assert.equal(m.parseStartType("x"), null);
  assert.deepEqual(m.keepAbsent(["b", "a"], ["x", "a", "s", "t", "b", "a"]), ["x", "b", "a", "s", "t"], "several absent tabs keep their order");
});
