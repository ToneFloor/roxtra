// Search suggestions and the banned-user lookup. Ported from test/unit/navsuggest.test.mjs with its assertions unchanged. The answer readers
// (Power Search's before) keep the checks of test/unit/powersearch.test.mjs, except that an answer that is no search answer is null, not empty.
import assert from "node:assert/strict";
import t from "node:test";
import { load } from "../kit.mjs";
const T = await load("features/discover-chat/search/text.ts");
const N = { ...T, ...await load("features/discover-chat/search/people.ts"), ...await load("features/discover-chat/search/rank.ts") };

const FRIENDS = N.parseFriends({ data: [
  { id: 11, name: "nodwick", displayName: "Noda" }, { id: 12, name: "builder_kid", displayName: "Nod Fan" },
  { id: 13, name: "someone", displayName: "Other" }, { id: 0, name: "bad" }, { id: 14 }, { id: 15, name: "xx_nodder", displayName: "X" },
] });

t("parseFriends drops rows without an id, keeps nameless rows (named later), display name falls back to the username", () => {
  assert.deepEqual(FRIENDS.map((f) => f.id), [11, 12, 13, 14, 15]);
  assert.equal(FRIENDS.find((f) => f.id === 14).name, "");
  assert.equal(N.parseFriends({ data: [{ id: 5, name: "abc" }] })[0].displayName, "abc");
  assert.deepEqual(N.parseFriends(null), []);
});

t("typing 'nod' finds the friend nodwick first (username prefix), with headshot and Friend mark", () => {
  const m = N.friendMatches(FRIENDS, "nod");
  assert.equal(m[0].id, 11);
  assert.equal(m[0].thumb.type, "headshot");
  assert.ok(m[0].friend && /Friend/.test(m[0].sub));
  assert.ok(m.some((x) => x.id === 12), "display name word prefix 'Nod Fan' matches");
  assert.ok(m.some((x) => x.id === 15), "substring from 3 letters matches");
  assert.ok(!m.some((x) => x.id === 13));
});
t("one letter finds nothing, two letters need a prefix (no loose substring)", () => {
  assert.deepEqual(N.friendMatches(FRIENDS, "n"), []);
  assert.deepEqual(N.friendMatches(FRIENDS, "od"), []);
  assert.equal(N.friendMatches(FRIENDS, "no")[0].id, 11);
  assert.equal(N.friendMatches(FRIENDS, "@nod")[0].id, 11, "@ is ignored");
});

t("friends API with empty names (live 2026-12-18): named from users rows, batches of 100, unresolved left out", () => {
  const raw = N.parseFriends({ data: [{ id: 11, name: "", displayName: "" }, { id: 12, name: "", displayName: "" }, { id: 13, name: "kept", displayName: "Kept" }, { id: 11, name: "" }] });
  assert.deepEqual(N.namelessFriends(raw), [11, 12]);
  const named = N.withNames(raw, [{ data: [{ id: 11, name: "nodwick", displayName: "Noda" }, { id: 99, name: "stranger" }] }, null]);
  assert.deepEqual(named.map((f) => [f.id, f.name, f.displayName]), [[11, "nodwick", "Noda"], [13, "kept", "Kept"]]);
  assert.equal(N.friendMatches(named, "nod")[0].id, 11, "the resolved friend matches by username prefix");
  assert.equal(N.friendMatches(named, "Noda")[0].id, 11, "and by display name");
  assert.deepEqual(N.chunks(Array.from({ length: 201 }, (_, i) => i + 1)).map((c) => c.length), [100, 100, 1]);
  assert.deepEqual(N.chunks([]), []);
});

t("lookupPlan: username, id, both for digits, nothing for junk", () => {
  assert.deepEqual(N.lookupPlan("Roblox"), { username: "Roblox", id: null });
  assert.deepEqual(N.lookupPlan("@builderman"), { username: "builderman", id: null });
  assert.deepEqual(N.lookupPlan("156"), { username: "156", id: 156 });
  assert.deepEqual(N.lookupPlan("a b"), { username: null, id: null });
  assert.deepEqual(N.lookupPlan("123456789012345678901"), { username: null, id: null });
});
t("keywordOf reads ?keyword=", () => {
  assert.equal(N.keywordOf("?keyword=Bob%20X&x=1"), "Bob X");
  assert.equal(N.keywordOf(""), "");
});

t("parseUsernameLookup: exact name only (any case), real Roblox shape", () => {
  const raw = { data: [{ requestedUsername: "BOB", hasVerifiedBadge: false, id: 77, name: "bob", displayName: "Bobby" }] };
  assert.deepEqual(N.parseUsernameLookup(raw, "BOB"), { id: 77, name: "bob", displayName: "Bobby", verified: false });
  assert.equal(N.parseUsernameLookup(raw, "bobx"), null);
  assert.equal(N.parseUsernameLookup({ data: [] }, "bob"), null);
  assert.equal(N.parseUsernameLookup({ data: [{ id: "7", name: "bob" }] }, "bob"), null, "string id rejected");
});
t("parseUserReply: only an explicit isBanned boolean for that id counts", () => {
  assert.equal(N.parseUserReply({ id: 6, name: "Shedletsky", displayName: "Shed", isBanned: true }, 6).banned, true);
  assert.equal(N.parseUserReply({ id: 6, name: "x", isBanned: false }, 6).banned, false);
  assert.equal(N.parseUserReply({ id: 6, name: "x" }, 6), null, "no isBanned");
  assert.equal(N.parseUserReply({ id: 7, name: "x", isBanned: true }, 6), null, "another id");
  assert.equal(N.parseUserReply(null, 6), null);
});
t("exactSug: banned accounts link to ROXTRA's banned profile and carry banned", () => {
  const a = { id: 6, name: "x", displayName: "X", verified: true };
  assert.equal(N.exactSug(a, true).href, "/banned-users/6/profile");
  assert.equal(N.exactSug(a, true).banned, true);
  assert.equal(N.exactSug(a, false).href, "/users/6/profile");
  assert.equal(N.exactSug(a, false).badge, "Verified");
});

const user = (id, score) => ({ key: `user:${id}`, kind: "user", group: "users", id, title: "u" + id, score });
const game = (id, score) => ({ key: `game:${id}`, kind: "game", group: "games", id, title: "g" + id, score });
t("buildSections: Friends first, then the exact username first in People, no repeats", () => {
  const friends = N.friendMatches(FRIENDS, "nod");
  const exact = N.exactSug({ id: 99, name: "nod", displayName: "Nod", verified: false }, true);
  const s = N.buildSections({ friends, exact, users: [user(11, 90), user(50, 30), user(99, 100), user(51, 90)], games: [game(1, 10), game(2, 90)], groups: [], items: [] });
  assert.deepEqual(s.map((x) => x.id), ["friends", "users", "games"]);
  assert.equal(s[0].items[0].id, 11);
  assert.deepEqual(s[1].items.map((x) => x.id), [99, 51, 50], "exact first, friend 11 and duplicate 99 dropped, then by score (cap 3)");
  assert.ok(s[1].items[0].banned);
  assert.deepEqual(s[2].items.map((x) => x.id), [2, 1]);
});
t("buildSections: a friend who is the exact match stays in Friends, marked exact, and is not repeated in People", () => {
  const friends = N.friendMatches(FRIENDS, "nodwick");
  const exact = N.exactSug({ id: 11, name: "nodwick", displayName: "Noda", verified: false }, false);
  const s = N.buildSections({ friends, exact, users: [user(11, 100)], games: [], groups: [], items: [] });
  assert.deepEqual(s.map((x) => x.id), ["friends"]);
  assert.ok(s[0].items[0].exact && /exact match/.test(s[0].items[0].sub));
});
t("buildSections: caps and empty", () => {
  const s = N.buildSections({ friends: [], exact: null, users: Array.from({ length: 9 }, (_, i) => user(i + 1, i)), games: [], groups: [], items: [] });
  assert.equal(s[0].items.length, N.NAV_CAPS.users);
  assert.deepEqual(N.buildSections({ friends: [], exact: null, users: [], games: [], groups: [], items: [] }), []);
});
t("stepSelection: down walks then hands back to Roblox (-1), up from none goes to the last row", () => {
  assert.equal(N.stepSelection(3, -1, 1), 0);
  assert.equal(N.stepSelection(3, 2, 1), -1);
  assert.equal(N.stepSelection(3, 0, -1), -1);
  assert.equal(N.stepSelection(0, -1, 1), -1);
});

t("match scores", () => {
  const s = N.matchScore;
  assert.equal(s("trades", "Trades"), 100);
  assert.ok(s("tra", "Trades") > s("rad", "Trades"));
  assert.ok(s("sp", "Transactions (Spending)") > s("act", "Transactions (Spending)"));
  assert.ok(s("me ad", "Adopt Me") > s("dopt me", "Adopt Me"));
  assert.equal(s("zzz", "Trades"), 0);
  assert.equal(s("", "Trades"), 0);
  assert.ok(s("cafe", "Café Tycoon") > 0); assert.equal(s("cafe", "Café Tycoon"), s("cafe", "Cafe Tycoon"), "accents ignored");
  assert.equal(s("TRADES", "trades"), 100, "case ignored");
  assert.equal(s("trdes", "Trades"), 0);
});
t("a pasted id or link is left to Roblox's search; short numbers and names are asked", () => {
  assert.deepEqual(N.readQuery("  bob   x "), { text: "bob x", username: null, ask: true });
  assert.deepEqual(N.readQuery("@Bob"), { text: "Bob", username: "Bob", ask: true });
  assert.deepEqual(N.readQuery("#Bob"), { text: "Bob", username: null, ask: true }, "# means an experience");
  assert.deepEqual([N.readQuery("920587237").ask, N.readQuery("https://www.roblox.com/users/156/profile").ask, N.readQuery("156").ask, N.readQuery("a").ask], [false, false, true, false]);
  assert.equal(N.readQuery("920587237").username, null);
});
const omniUsers = { searchResults: [{ contentGroupType: "User", contents: [
  { username: "builderman", displayName: "builderman", isPreviousUsernameMatch: false, hasVerifiedBadge: true, contentType: "User", contentId: 156 },
  { username: "Builderman10412", displayName: "buildermans", contentType: "User", contentId: 4757386756 },
  { username: "old", displayName: "old", isPreviousUsernameMatch: true, contentType: "User", contentId: 9 },
  { username: "", contentId: 5 }, { username: "x", contentId: -3 }, null,
] }] };
t("people answers", () => {
  const r = N.readSearch("users", omniUsers, "builderman");
  assert.equal(r.length, 3, "rows without a name or a positive id are dropped");
  assert.deepEqual([r[0].key, r[0].title, r[0].sub, r[0].href, r[0].badge, r[0].score], ["user:156", "builderman", "@builderman", "/users/156/profile", "Verified", 100]);
  assert.equal(r[1].title, "buildermans"); assert.equal(r[1].sub, "@Builderman10412");
  assert.match(r[2].sub, /previously/);
  for (const s of ["users", "games", "groups", "items"]) for (const bad of [null, "x", { searchResults: "no" }, { data: 1 }]) assert.equal(N.readSearch(s, bad, "x"), null);
});
t("experience answers: ads dropped, link checked, duplicates merged", () => {
  const g = (o) => ({ contentGroupType: "Game", contents: [{ contentType: "Game", ...o }] });
  const r = N.readSearch("games", { searchResults: [
    g({ universeId: 383310974, name: "[DAY 14] Adopt Me!", playerCount: 273083, totalUpVotes: 9715868, totalDownVotes: 1519643, creatorName: "Uplift Games", rootPlaceId: 920587237, canonicalUrlPath: "/games/920587237/Adopt-Me" }),
    g({ universeId: 1, name: "An Ad", isSponsored: true, rootPlaceId: 2 }), g({ universeId: 3, name: "Bad path", rootPlaceId: 4, canonicalUrlPath: "https://evil.example/x" }), g({ universeId: 383310974, name: "dup", rootPlaceId: 920587237 }),
  ] }, "adopt");
  assert.deepEqual(r.map((x) => x.id), [920587237, 4]);
  assert.equal(r[0].href, "/games/920587237/Adopt-Me");
  assert.match(r[0].sub, /273.1K playing · 86% liked · Uplift Games/);
  assert.equal(r[1].href, "/games/4/Bad-path");
  assert.deepEqual(r[0].thumb, { type: "game", id: 383310974 });
});
t("item and community answers", () => {
  const r = N.readSearch("items", { data: [
    { id: 21070012, itemType: "Asset", name: "Dominus Empyreus", creatorName: "Roblox", creatorHasVerifiedBadge: true, price: 13337, lowestPrice: 618033988, lowestResalePrice: 618033988, itemRestrictions: ["LimitedUnique"], isOffSale: true },
    { id: 10, itemType: "Asset", name: "Nobody sells it", creatorName: "Roblox", price: 7, lowestPrice: 0, lowestResalePrice: 0, itemRestrictions: ["Limited"], priceStatus: "No Resellers" },
    { id: 5, itemType: "Asset", name: "Free Cap", creatorName: "Bob", price: 0 }, { id: 6, itemType: "Bundle", name: "Cool Bundle", creatorName: "Ann", lowestPrice: 1500 },
    { id: 7, itemType: "Asset", name: "Gone", creatorName: "Z", isOffSale: true }, { id: 8, itemType: "Mystery", name: "Unknown type" }, { id: 9, name: "no type" },
  ] }, "dom");
  assert.deepEqual(r.map((x) => x.key), ["item:21070012", "item:10", "item:5", "bundle:6", "item:7"]);
  assert.deepEqual(r.map((x) => x.sub), ["Roblox · Limited · from R$ 618,033,988", "Roblox · Limited", "Bob · Free", "Ann · R$ 1,500", "Z · Off sale"]);
  assert.equal(r[3].href, "/bundles/6/Cool-Bundle"); assert.equal(r[0].href, "/catalog/21070012/Dominus-Empyreus");
  const g = N.readSearch("groups", { data: [{ id: 159511, name: "Pinewood Builders", memberCount: 3201856, hasVerifiedBadge: true }, { id: 0, name: "bad" }] }, "pine");
  assert.deepEqual([g.length, g[0].sub, g[0].href], [1, "3.2M members", "/communities/159511/Pinewood-Builders"]);
});
