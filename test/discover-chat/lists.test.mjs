// Discover rules: cards, hidden list, block rules, playlists, import. Ported from test/unit/discover.test.mjs with its assertions unchanged:
// `m` gives the new functions their old names. Changed on purpose (area file, "Changed checks"): unreadable saved data throws instead of
// reading as empty (plan decision 16), and the events and calendar part went with the feature nobody could reach.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const H = await load("features/discover-chat/lists/hidden.ts"), P = await load("features/discover-chat/lists/playlists.ts"), C = await load("features/discover-chat/charts/rules.ts"), B = await load("features/discover-chat/lists/bookmarks.ts"), S = await load("features/discover-chat/lists/saved.ts");
const reason = (r) => !r ? null : r.keyword ? `keyword: ${r.keyword}` : `creator: ${r.creator.name || r.creator.id}`;
const m = {
  ...H, ...P, ...C,
  parseCount: C.readCount, universeIdFromCard: (id, href) => C.readLink(id, href).universeId, placeIdFromHref: (href) => C.readLink(null, href).placeId, idsFromHref: (href) => C.readLink(null, href),
  cardMatches: C.passes, isCardFiltering: C.isFiltering, emptyCardFilter: () => C.NO_FILTER,
  applyHiddenOp: H.changeHidden, normalizeHidden: H.readHidden, hiddenIds: (v) => new Set(Object.keys(H.readHidden(v).items).map(Number)), hasRules: (r) => !!r && r.keywords.length + r.creators.length > 0,
  blockReason: (r, c) => reason(H.blockedBy(r, c.name, c.creator)), gameMakers: C.readMakers,
  applyPlaylistOp: P.changePlaylists, normalizePlaylists: P.readPlaylists, playlistsWith: (s, u) => s.lists.filter((l) => l.items.some((i) => i.universeId === u)),
  parsePercent: C.readPercent, migrateBookmarks: (p, old, now) => { const s = B.mergeBookmarks(p, old, now); return { state: s ?? P.readPlaylists(p), changed: !!s }; }, bookmarkItems: S.savedGames,
  importPlaylists: (cur, text) => P.planImport(cur, P.readFile(text)),
};

test("cards, hidden list, playlists (ported)", () => {
// ── counts and ratings ──
assert.equal(m.parseCount("79.7K"), 79700);
assert.equal(m.parseCount("1.2M"), 1200000);
assert.equal(m.parseCount("950"), 950);
assert.equal(m.parseCount("1,234"), 1234);
assert.equal(m.parseCount("904.1K"), 904100);
assert.equal(m.parseCount("89%"), null);
assert.equal(m.parseCount(""), null);
assert.equal(m.parseCount(null), null);
// like ratio rounds DOWN (Roblox: 99.6% shows 99%); 0 votes = unknown
assert.equal(m.likePercent(1907329, 226300), 89);
assert.equal(m.likePercent(996, 4), 99); // would be 100 if rounded
assert.equal(m.likePercent(57, 43), 57);   // 0.57 * 100 is 56.99999999999999 with float maths
assert.equal(m.likePercent(1, 0), 100);
assert.equal(m.likePercent(0, 0), null);
assert.equal(m.likeExact(1907329, 226300), "89.3%");
assert.equal(m.likeExact(999, 1), "99.9%");
assert.equal(m.likeExact(0, 0), null);
assert.equal(m.universeIdFromCard("5569032992", ""), 5569032992);
assert.equal(m.universeIdFromCard("", "https://www.roblox.com/games/1/x?a=b&universeId=77&c=d"), 77);
assert.equal(m.universeIdFromCard("abc", "/games/1/x"), null);
assert.equal(m.placeIdFromHref("https://www.roblox.com/games/16116270224/Dandys-World?x=1"), 16116270224);

// ── chart card sort / filter ──
const rows = [
  { key: 1, name: "banana", players: 500, ratio: 80, index: 0 },
  { key: 2, name: "Apple", players: 9000, ratio: 95, index: 1 },
  { key: 3, name: "cherry", players: null, ratio: null, index: 2 },
  { key: 4, name: "date", players: 500, ratio: 95, index: 3 },
];
assert.deepEqual(m.orderCards(rows, "default", "desc"), [1, 2, 3, 4]);
assert.deepEqual(m.orderCards(rows, "players", "desc"), [2, 1, 4, 3]); // tie 500: original order; unknown last
assert.deepEqual(m.orderCards(rows, "players", "asc"), [1, 4, 2, 3]);  // unknown STILL last when ascending
assert.deepEqual(m.orderCards(rows, "rating", "desc"), [2, 4, 1, 3]);
assert.deepEqual(m.orderCards(rows, "name", "asc"), [2, 1, 3, 4]);      // case-insensitive: Apple < banana
assert.deepEqual(m.orderCards(rows, "name", "desc"), [4, 3, 1, 2]);
assert.deepEqual(rows.map((r) => r.key), [1, 2, 3, 4], "input is not mutated");
const f = { q: "", minPlayers: 600, minRating: 0 };
assert.deepEqual(rows.filter((r) => m.cardMatches(r, f)).map((r) => r.key), [2]); // unknown players fails a players minimum
assert.deepEqual(rows.filter((r) => m.cardMatches(r, { q: "AN", minPlayers: 0, minRating: 0 })).map((r) => r.key), [1]);
assert.deepEqual(rows.filter((r) => m.cardMatches(r, { q: "", minPlayers: 0, minRating: 90 })).map((r) => r.key), [2, 4]);
assert.equal(m.isCardFiltering(m.emptyCardFilter()), false);
assert.equal(m.isCardFiltering({ q: " ", minPlayers: 0, minRating: 1 }), true);

// ── hidden list ──
let hid = m.applyHiddenOp(undefined, { type: "hide", universeId: 5, name: "Five" }, 100);
hid = m.applyHiddenOp(hid, { type: "hide", universeId: 6 }, 200);
assert.deepEqual([...m.hiddenIds(hid)].sort(), [5, 6]);
hid = m.applyHiddenOp(hid, { type: "hide", universeId: 5, name: "Renamed" }, 999);
assert.equal(hid.items[5].at, 100, "hiding again keeps the first time");
assert.equal(hid.items[5].name, "Renamed");
hid = m.applyHiddenOp(hid, { type: "unhide", universeId: 5 });
assert.deepEqual([...m.hiddenIds(hid)], [6]);
assert.throws(() => m.applyHiddenOp(hid, { type: "hide", universeId: -3 }));
assert.deepEqual([...m.hiddenIds(m.applyHiddenOp(hid, { type: "clear" }))], []);
assert.throws(() => m.hiddenIds("garbage"), /couldn't be read/);

// ── playlists ──
let pl = m.applyPlaylistOp(undefined, { type: "create", name: "  Chill  ", id: "a" }, 1);
assert.equal(pl.lists[0].name, "Chill");
pl = m.applyPlaylistOp(pl, { type: "create", name: "Horror", id: "b" }, 2);
assert.throws(() => m.applyPlaylistOp(pl, { type: "create", name: "chill" }), /exists/);
assert.throws(() => m.applyPlaylistOp(pl, { type: "create", name: "   " }));
const item = (u) => ({ universeId: u, rootPlaceId: u * 10, name: "G" + u });
for (const u of [1, 2, 3]) pl = m.applyPlaylistOp(pl, { type: "add", id: "a", item: item(u) }, 5);
pl = m.applyPlaylistOp(pl, { type: "add", id: "a", item: item(2) }); // duplicate: no change
assert.deepEqual(pl.lists[0].items.map((i) => i.universeId), [1, 2, 3]);
assert.throws(() => m.applyPlaylistOp(pl, { type: "add", id: "a", item: { universeId: 0, rootPlaceId: 5 } }));
assert.throws(() => m.applyPlaylistOp(pl, { type: "add", id: "zzz", item: item(9) }), /no longer/);
pl = m.applyPlaylistOp(pl, { type: "move", id: "a", universeId: 3, to: 0 });
assert.deepEqual(pl.lists[0].items.map((i) => i.universeId), [3, 1, 2]);
pl = m.applyPlaylistOp(pl, { type: "move", id: "a", universeId: 3, to: 99 });
assert.deepEqual(pl.lists[0].items.map((i) => i.universeId), [1, 2, 3], "target index is clamped");
pl = m.applyPlaylistOp(pl, { type: "note", id: "a", universeId: 2, note: "x".repeat(500) });
assert.equal(pl.lists[0].items[1].note.length, m.MAX_NOTE);
pl = m.applyPlaylistOp(pl, { type: "remove", id: "a", universeId: 1 });
assert.deepEqual(pl.lists[0].items.map((i) => i.universeId), [2, 3]);
assert.deepEqual(m.playlistsWith(pl, 2).map((l) => l.id), ["a"]);
pl = m.applyPlaylistOp(pl, { type: "rename", id: "b", name: "Scary" });
assert.throws(() => m.applyPlaylistOp(pl, { type: "rename", id: "b", name: "chill" }), /exists/);
// normalising garbage
const dirty = m.normalizePlaylists({ lists: [{ id: "x", name: "ok", items: [{ universeId: 1, rootPlaceId: 2 }, { universeId: 1, rootPlaceId: 3 }, { universeId: "a" }, null] }, { name: "" }, null, { id: "x", name: "dupe id", items: [] }] });
assert.equal(dirty.lists.length, 2);
assert.equal(dirty.lists[0].items.length, 1);
assert.notEqual(dirty.lists[1].id, "x", "a repeated list id is replaced");
assert.throws(() => m.normalizePlaylists("nope"), /couldn't be read/);
// export / import round trip + merge rules
const exported = m.exportPlaylists(pl, Date.UTC(2026, 11, 15));
const parsed = JSON.parse(exported);
assert.equal(parsed.kind, "playlists");
assert.equal(parsed.exportedAt, "2026-12-15T00:00:00.000Z");
let imp = m.importPlaylists(undefined, exported);
assert.deepEqual(imp.state.lists.map((l) => [l.name, l.items.length]), [["Chill", 2], ["Scary", 0]]);
assert.equal(imp.addedLists, 2); assert.equal(imp.addedItems, 2);
assert.equal(imp.state.lists[0].items[0].note.length, m.MAX_NOTE, "notes survive the round trip");
// merging into existing state: same name -> append new items only, existing note wins
let cur = m.applyPlaylistOp(undefined, { type: "create", name: "CHILL", id: "mine" });
cur = m.applyPlaylistOp(cur, { type: "add", id: "mine", item: item(2) });
cur = m.applyPlaylistOp(cur, { type: "note", id: "mine", universeId: 2, note: "keep me" });
imp = m.importPlaylists(cur, exported);
const chill = imp.state.lists.find((l) => l.id === "mine");
assert.deepEqual(chill.items.map((i) => i.universeId), [2, 3]);
assert.equal(chill.items[0].note, "keep me");
assert.equal(imp.addedLists, 1); assert.equal(imp.addedItems, 1);
assert.throws(() => m.importPlaylists(cur, "{not json"), /not a JSON/);
assert.throws(() => m.importPlaylists(cur, JSON.stringify({ lists: [] })), /No playlists/);
assert.throws(() => m.importPlaylists(cur, "42"), /No playlists/);

});

test("block rules, card links, old bookmarks (ported)", () => {
// ── logged-in (SDUI) card links ──
const sdui = "https://www.roblox.com/games/16116270224/Dandys-World?appliedFilters=x&placeId=16116270224&universeId=5569032992&position=0&sortPos=1&isAd=false";
assert.deepEqual(m.idsFromHref(sdui), { universeId: 5569032992, placeId: 16116270224 });
assert.deepEqual(m.idsFromHref("https://www.roblox.com/games/77/Name?universeId=5"), { universeId: 5, placeId: 77 }, "placeId falls back to the path");
assert.deepEqual(m.idsFromHref("/games/77/Name"), { universeId: null, placeId: 77 });
assert.deepEqual(m.idsFromHref("https://www.roblox.com/games/77/Name?placeId=88&universeId=abc"), { universeId: null, placeId: 88 }, "query wins, bad universe rejected");
assert.deepEqual(m.idsFromHref(null), { universeId: null, placeId: null });
assert.equal(m.parsePercent("93%"), 93);
assert.equal(m.parsePercent(" 7 %"), 7);
assert.equal(m.parsePercent("12.3K"), null);
assert.equal(m.parsePercent(""), null);

// ── old bookmarks -> built-in "Bookmarks" playlist (DATA MOVE: a game lost or doubled here is the break these tests catch) ──
{
  const legacyGame = (u, extra = {}) => ({ universeId: u, rootPlaceId: u * 10, name: `G${u}`, categoryIds: ["uncategorized"], addedAt: u, ...extra });
  const bigMap = {};
  for (let u = 1; u <= 250; u++) bigMap[u] = legacyGame(u); // more than the 200 a normal playlist holds: none may be dropped
  bigMap[3] = legacyGame(3, { categoryIds: ["c1"] });
  bigMap[4] = legacyGame(4, { categoryIds: ["c1", "c2"] });
  const legacy = { version: 1, categories: [{ id: "uncategorized", name: "Uncategorized" }, { id: "c1", name: "Obby" }, { id: "c2", name: "Empty-ish" }, { id: "c3", name: "Nobody" }], bookmarks: bigMap };
  const mine = { version: 1, lists: [{ id: "x", name: "Obby", createdAt: 1, items: [{ universeId: 3, rootPlaceId: 30, name: "G3", note: "my note", addedAt: 1 }, { universeId: 999, rootPlaceId: 1, name: "other", note: "", addedAt: 1 }] }] };

  const r = m.migrateBookmarks(mine, legacy, 5000);
  const main = r.state.lists[0];
  assert.equal(main.id, "bookmarks"); assert.equal(main.name, "Bookmarks");
  assert.equal(r.changed, true); assert.equal(r.state.bookmarksMigrated, true);
  const ids = main.items.map((i) => i.universeId);
  assert.equal(ids.length, 250, "every old bookmark is in Bookmarks (250 > the 200 cap of a normal playlist)");
  assert.equal(new Set(ids).size, 250, "and none twice");
  assert.deepEqual(ids.slice(0, 3), [1, 2, 3], "oldest first, so the saved order is kept");
  assert.equal(main.items.find((i) => i.universeId === 7).name, "G7");
  const obby = r.state.lists.find((l) => l.name === "Obby");
  assert.equal(r.state.lists.filter((l) => l.name === "Obby").length, 1, "a category with the name of an existing playlist joins it, no second playlist");
  assert.deepEqual(obby.items.map((i) => i.universeId).sort((a, b) => a - b), [3, 4, 999], "the existing playlist keeps its game, gains the category's, and game 3 is not doubled");
  assert.equal(obby.items.find((i) => i.universeId === 3).note, "my note", "an existing entry and its note win");
  assert.equal(r.state.lists.find((l) => l.name === "Empty-ish").items.length, 1, "a category becomes a playlist");
  assert.ok(!r.state.lists.some((l) => l.name === "Nobody" || l.name === "Uncategorized"), "no playlist for an empty or the default category");

  // run again (a second tab, a retry after a failed read-back): same data, no write needed
  const again = m.migrateBookmarks(r.state, legacy, 9000);
  assert.equal(again.changed, false);
  assert.deepEqual(again.state, r.state);
  // the stored copy survives a trip through JSON and normalisation (what chrome.storage does)
  const stored = JSON.parse(JSON.stringify(r.state));
  assert.equal(m.normalizePlaylists(stored).lists[0].items.length, 250);
  assert.equal(m.normalizePlaylists(stored).bookmarksMigrated, true);
  // a game removed from Bookmarks after the move must not come back from the old key (it is still passed in by a reader that has not seen the removal yet)
  const idsOf = (pl, old) => new Set(m.bookmarkItems(pl, old).map((i) => i.universeId));
  const removed = m.applyPlaylistOp(stored, { type: "remove", id: "bookmarks", universeId: 7 });
  assert.ok(!idsOf(removed, legacy).has(7), "removed stays removed");
  assert.equal(idsOf(removed, legacy).size, 249);
  // and before the move is written, readers (Power Search, Surprise me) already see old + new once each
  assert.equal(idsOf(mine, legacy).size, 250);
  assert.deepEqual(m.bookmarkItems(undefined, legacy).slice(0, 2).map((i) => i.universeId), [250, 249], "newest first for Power Search");

  // nothing saved at all: nothing to move, so nothing to write
  assert.equal(m.migrateBookmarks(undefined, undefined, 1).changed, false);
  // garbage stays where it is: no move is ever planned from it
  assert.throws(() => m.migrateBookmarks("junk", 42), /couldn't be read/);
  assert.throws(() => m.migrateBookmarks(undefined, 42), /couldn't be read/);
  // a user list already named "Bookmarks" is adopted (its games stay), not duplicated
  const adopted = m.migrateBookmarks({ lists: [{ id: "u1", name: "bookmarks", items: [{ universeId: 5, rootPlaceId: 50 }] }] }, { bookmarks: { 6: legacyGame(6) } });
  assert.deepEqual([adopted.state.lists.length, adopted.state.lists[0].id, adopted.state.lists[0].items.map((i) => i.universeId).sort()], [1, "bookmarks", [5, 6]]);

  // the built-in list: first use creates it, it cannot be renamed or deleted, and it does not use up the 50-list limit
  const first = m.applyPlaylistOp(undefined, { type: "add", id: "bookmarks", item: { universeId: 9, rootPlaceId: 90, name: "Nine" } }, 3);
  assert.deepEqual([first.lists[0].id, first.lists[0].items.length], ["bookmarks", 1]);
  assert.throws(() => m.applyPlaylistOp(first, { type: "delete", id: "bookmarks" }), /can't be deleted/);
  assert.throws(() => m.applyPlaylistOp(first, { type: "rename", id: "bookmarks", name: "Mine" }), /can't be renamed/);
  let full = first;
  for (let i = 0; i < 50; i++) full = m.applyPlaylistOp(full, { type: "create", name: `L${i}` });
  assert.equal(full.lists.length, 51, "50 own lists plus the built-in one");
  assert.equal(m.normalizePlaylists(full).lists.length, 51, "normalising keeps all of them");
  assert.throws(() => m.applyPlaylistOp(full, { type: "create", name: "one more" }), /At most 50/);
  assert.equal(m.exportPlaylists(first).includes('"bookmarks"'), true);
}

// ── block rules: keywords and creators on the hide list (key roxtra.hiddenGames) ──
{
  let st = m.applyHiddenOp(undefined, { type: "hide", universeId: 5, name: "Five" }, 100);
  st = m.applyHiddenOp(st, { type: "blockKeyword", keyword: "  Obby  Tower " });
  st = m.applyHiddenOp(st, { type: "blockKeyword", keyword: "obby tower" });
  assert.deepEqual(st.keywords, ["obby tower"], "keywords are lower-cased, trimmed and kept once");
  assert.throws(() => m.applyHiddenOp(st, { type: "blockKeyword", keyword: "a" }), /at least 2/);
  st = m.applyHiddenOp(st, { type: "blockCreator", text: "https://www.roblox.com/users/156/profile" });
  st = m.applyHiddenOp(st, { type: "blockCreator", text: "https://www.roblox.com/communities/1200769/Roblox#!/about" });
  st = m.applyHiddenOp(st, { type: "blockCreator", text: "@BadDev" });
  st = m.applyHiddenOp(st, { type: "blockCreator", text: "baddev" });
  assert.deepEqual(st.creators, [{ id: 156, type: "User", name: "" }, { id: 1200769, type: "Group", name: "" }, { id: null, type: null, name: "BadDev" }], "a link gives an id, a name is kept; the same name twice (any case) once");
  for (const bad of ["", "ab", "https://evil.example/users/1/profile", "https://www.roblox.com/users/0/profile", "www.roblox.com/games/1", "roblox.com", "x".repeat(80)]) assert.throws(() => m.applyHiddenOp(st, { type: "blockCreator", text: bad }), /Paste a profile/, bad);
  // DATA: "Unhide all" must not delete the rules, and everything survives storage (fails if clear or normalize drops keywords/creators)
  const cleared = m.applyHiddenOp(st, { type: "clear" });
  assert.deepEqual([[...m.hiddenIds(cleared)], cleared.keywords, cleared.creators.length], [[], ["obby tower"], 3]);
  const stored = m.normalizeHidden(JSON.parse(JSON.stringify(st)));
  assert.deepEqual([stored.keywords, stored.creators, Object.keys(stored.items)], [st.keywords, st.creators, ["5"]]);
  assert.deepEqual(m.normalizeHidden({ items: { 7: { universeId: 7, name: "x", at: 1 } } }).keywords, [], "an old stored value with no rules still loads");
  assert.deepEqual(m.normalizeHidden({ keywords: ["ok", "x", 5, "ok"], creators: [{ id: 0, name: "ab" }, { id: 9, type: "Group" }, null] }).creators, [{ id: 9, type: "Group", name: "" }], "junk dropped");
  st = m.applyHiddenOp(st, { type: "unblockKeyword", keyword: "OBBY TOWER" }); assert.deepEqual(st.keywords, []);
  st = m.applyHiddenOp(st, { type: "unblockCreator", key: m.creatorKey({ id: 156, type: "User", name: "" }) }); assert.equal(st.creators.length, 2);
  assert.throws(() => m.applyHiddenOp(st, { type: "nonsense" }), /Invalid hide/);

  const rules = { keywords: ["obby"], creators: [{ id: 156, type: "User", name: "" }, { id: null, type: null, name: "BadDev" }] };
  assert.equal(m.blockReason(rules, { name: "Mega OBBY Tower" }), "keyword: obby", "keyword matches anywhere, any case");
  assert.equal(m.blockReason(rules, { name: "Tycoon", creator: { id: 156, type: "User", name: "Roblox" } }), "creator: 156", "a link rule matches by id");
  assert.equal(m.blockReason(rules, { name: "Tycoon", creator: { id: 156, type: "Group", name: "Other" } }), null, "same id but a community, not the user: no match");
  assert.equal(m.blockReason(rules, { name: "Tycoon", creator: { id: 7, type: "User", name: "baddev" } }), "creator: BadDev", "a name rule matches the exact name in any case");
  assert.equal(m.blockReason(rules, { name: "Tycoon", creator: { id: 7, type: "User", name: "baddev2" } }), null, "not a substring match for creators");
  assert.equal(m.blockReason(rules, { name: "Tycoon" }), null, "creator unknown yet: only keywords can match");
  assert.equal(m.blockReason({ keywords: [], creators: [] }, { name: "Obby" }), null);
  assert.equal(m.hasRules(rules), true); assert.equal(m.hasRules(m.normalizeHidden()), false); assert.equal(m.hasRules(null), false);

  const gm = m.gameMakers({ data: [{ id: 1, creator: { id: 156, type: "User", name: "Roblox" } }, { id: 2, creator: { id: 9, type: "Group", name: "G" } }, { id: 3 }, { id: 4, creator: { id: 0 } }, null] });
  assert.deepEqual([...gm.entries()], [[1, { id: 156, type: "User", name: "Roblox" }], [2, { id: 9, type: "Group", name: "G" }]]);
}
});

test("an old bookmark's date saved as text is that date, garbage is none (breaks if it becomes 0: the date goes for good with the old key)", () => {
  const dates = ["1700000000000", 1600000000000, "soon", "", "0x10", "1e3", "-5", true, [5], null], old = { bookmarks: Object.fromEntries(dates.map((addedAt, i) => [i, { universeId: i + 1, rootPlaceId: 1, name: "G", addedAt }])) };
  assert.deepEqual(B.mergeBookmarks(undefined, old, 1).lists[0].items.map((i) => [i.universeId, i.addedAt]), [...[3, 4, 5, 6, 7, 8, 9, 10].map((id) => [id, 0]), [2, 1600000000000], [1, 1700000000000]]);
});

// ── new: what 0.8.0 lost ──
const items = (from, n) => Array.from({ length: n }, (_, i) => ({ universeId: from + i, rootPlaceId: from + i, name: "G" + (from + i), note: "", addedAt: 1 }));
test("import past the limits: everything left out is named, nothing already saved is touched", () => {
  const lists = Array.from({ length: 60 }, (_, i) => ({ id: "l" + i, name: "L" + i, createdAt: 1, items: items(1, i ? 1 : 250) }));
  const mine = P.changePlaylists(undefined, { type: "create", name: "Mine", id: "mine" });
  const before = structuredClone(mine), r = P.planImport(mine, P.readFile(JSON.stringify({ lists })));
  assert.deepEqual([r.addedLists, r.left.lists.length, r.left.games], [49, 11, [{ list: "L0", count: 50 }]], "0.8.0 said nothing about the 11 lists and 50 games");
  assert.equal(r.addedLists + r.left.lists.length, 60);
  assert.match(P.leftOut(r.left), /^11 playlists \(L49, L50, .*and 6 more\) and 50 games for “L0” won't fit\.$/);
  assert.equal(P.leftOut({ lists: [], games: [] }), "");
  assert.deepEqual(mine, before);
});
test("our own biggest export can be imported again", () => {
  const note = "n".repeat(300), big = { version: 1, lists: [{ id: "bookmarks", name: "Bookmarks", createdAt: 1, items: items(1, 2000).map((i) => ({ ...i, name: "x".repeat(120), note })) }, ...Array.from({ length: 50 }, (_, l) => ({ id: "l" + l, name: "L" + l, createdAt: 1, items: items(1, 200).map((i) => ({ ...i, name: "x".repeat(120), note })) }))] };
  const file = P.exportPlaylists(big);
  assert.deepEqual(P.planImport(undefined, P.readFile(file)).state.lists, big.lists);
  assert.throws(() => P.readFile(" ".repeat(P.MAX_FILE + 1)), /too big/);
});
test("a full list refuses and drops nothing", () => {
  let s = { version: 1, lists: [{ id: "a", name: "A", createdAt: 1, items: items(1, 200) }] };
  assert.throws(() => P.changePlaylists(s, { type: "add", id: "a", item: { universeId: 999, rootPlaceId: 9 } }), /full/);
  let hidden = { version: 1, items: Object.fromEntries(items(1, 2000).map((i) => [i.universeId, { universeId: i.universeId, name: i.name, at: 1 }])), keywords: [], creators: [] };
  assert.throws(() => H.changeHidden(hidden, { type: "hide", universeId: 9999 }), /full/);
  assert.equal(Object.keys(H.changeHidden(hidden, { type: "hide", universeId: 5, name: "again" }).items).length, 2000);
  assert.equal(P.readPlaylists({ lists: [{ id: "a", name: "A", items: items(1, 300) }] }).lists[0].items.length, 300, "a list that is already too long is not cut");
});
test("undo", () => {
  let h = H.changeHidden(undefined, { type: "hide", universeId: 1, name: "One" }, 10);
  h = H.changeHidden(h, { type: "hide", universeId: 2, name: "Two" }, 20);
  const gone = Object.values(h.items);
  let after = H.changeHidden(H.changeHidden(h, { type: "clear" }), { type: "hide", universeId: 3, name: "Three" }, 30);
  after = H.changeHidden(after, { type: "restore", items: gone });
  assert.deepEqual(Object.values(after.items).map((g) => [g.universeId, g.at]), [[1, 10], [2, 20], [3, 30]], "Unhide all, undone: the old list is back and what was hidden since stays");
  let p = { version: 1, lists: [{ id: "a", name: "A", createdAt: 1, items: items(1, 3) }, { id: "b", name: "B", createdAt: 1, items: [] }] };
  const list = p.lists[0], item = list.items[1];
  const less = P.changePlaylists(p, { type: "remove", id: "a", universeId: 2 });
  assert.deepEqual(P.changePlaylists(less, { type: "putBack", id: "a", item, to: 1 }), p);
  assert.deepEqual(P.changePlaylists(P.changePlaylists(p, { type: "delete", id: "a" }), { type: "putListBack", list, to: 0 }), p);
});
test("a rating that is still on its way does not hide the card, also when Roblox's own number is too low (break: a hidden card never asks for its votes)", () => {
  const card = { key: 1, name: "a", players: 5, ratio: null, index: 0 }, f = { q: "", minPlayers: 0, minRating: 80 };
  assert.deepEqual([C.passes(card, f, true), C.passes(card, f), C.passes({ ...card, ratio: 79 }, f, true), C.passes({ ...card, ratio: 79 }, f)], [true, false, true, false]);
});
test("data written by 0.8.0 reads back the same", () => {
  const pl = { version: 1, lists: [{ id: "bookmarks", name: "Bookmarks", createdAt: 0, items: items(1, 3) }, { id: "p1", name: "Chill", createdAt: 5, items: [{ ...items(7, 1)[0], note: "hi" }] }], bookmarksMigrated: true };
  assert.deepEqual(P.readPlaylists(structuredClone(pl)), pl);
  const hid = { version: 1, items: { 5: { universeId: 5, name: "Five", at: 9 } }, keywords: ["obby"], creators: [{ id: 1, type: "User", name: "" }, { id: null, type: null, name: "Dev" }] };
  assert.deepEqual(H.readHidden(structuredClone(hid)), hid);
});

test("50 playlists already: an old bookmark category still becomes a playlist, because its only copy is deleted afterwards", () => {
  const lists = Array.from({ length: 50 }, (_, i) => ({ id: `p${i}`, name: `L${i}`, createdAt: 1, items: [] })), old = { categories: [{ id: "c", name: "Obby" }], bookmarks: { 5: { universeId: 5, rootPlaceId: 50, name: "G", categoryIds: ["c"], addedAt: 1 } } };
  const s = B.mergeBookmarks({ version: 1, lists }, old, 1);
  assert.deepEqual(s.lists.find((l) => l.name === "Obby")?.items.map((i) => i.universeId), [5]);
});
// Breaks if moved categories follow the age of their games instead of the order they were saved in.
test("old categories become playlists in their saved order", () => {
  const game = (universeId, category) => ({ universeId, rootPlaceId: universeId * 10, name: `G${universeId}`, categoryIds: [category], addedAt: universeId });
  const s = B.mergeBookmarks(undefined, { version: 1, categories: [{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }], bookmarks: { 1: game(1, "b"), 2: game(2, "a") } }, 1);
  assert.deepEqual(s.lists.map((l) => [l.name, l.items.map((i) => i.universeId)]), [["Bookmarks", [1, 2]], ["Alpha", [2]], ["Beta", [1]]]);
});

test("blocking by name: slashes alone make no web address", () => {
  const add = (text) => H.changeHidden({}, { type: "blockCreator", text }).creators;
  for (const name of ["// Void //", "//Void", "www. Dev"]) assert.deepEqual(add(name), [{ id: null, type: null, name }]);
  for (const link of ["https://example.com/x", "//example.com/x", "http://example.com", "www.example.com", "example.com/x", "//www.roblox.com/charts", "roblox.com", "https://www.roblox.com/charts"]) assert.throws(() => add(link), /exact name/, link);
});
