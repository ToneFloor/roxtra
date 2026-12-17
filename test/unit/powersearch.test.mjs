import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";
const load = async (file) => {
  const out = await esbuild.build({ entryPoints: [file], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
};
const P = await load("src/shared/powersearch.ts");
const S = await load("src/shared/settings.ts");
let n = 0;
const t = (name, fn) => { fn(); n++; };

// ── query parsing and prefix routing ──────────────────────────────────────────
t("empty", () => {
  const p = P.parseQuery("   ");
  assert.deepEqual(p.network, []);
  assert.equal(p.prefix, null);
  assert.ok(p.local.history && p.local.viewed && p.local.bookmarks && !p.local.pages);
});
t("plain text hits every source and the local ones", () => {
  const p = P.parseQuery("  Adopt   me ");
  assert.equal(p.text, "Adopt me");
  assert.deepEqual(p.network, ["users", "games", "items", "groups"]); // "Adopt me" has a space: not a username, so no exact lookup
  assert.ok(p.local.pages && p.local.history);
});
t("a username-shaped word adds the exact lookup, first", () => {
  assert.deepEqual(P.parseQuery("builderman").network, ["exact", "users", "games", "items", "groups"]);
  assert.equal(P.parseQuery("builderman").username, "builderman");
});
t("prefix routing", () => {
  assert.deepEqual(P.parseQuery("@builderman").network, ["exact", "users"]);
  assert.deepEqual(P.parseQuery("#adopt me").network, ["games"]);
  assert.deepEqual(P.parseQuery("$dominus").network, ["items"]);
  assert.deepEqual(P.parseQuery("&pinewood").network, ["groups"]);
  assert.deepEqual(P.parseQuery(">trades").network, []);
  assert.ok(P.parseQuery(">trades").local.pages);
  assert.ok(!P.parseQuery("@abc").local.pages, "@ searches only users");
  assert.ok(!P.parseQuery("$abc").local.pages && P.parseQuery("$abc").local.viewed, "$ looks at recently viewed items only");
  assert.ok(P.parseQuery("#abc").local.bookmarks);
  assert.equal(P.parseQuery("@name").text, "name");
  assert.equal(P.parseQuery("@ name").text, "name");
});
t("a prefix only counts at the very start", () => {
  const p = P.parseQuery("me @ home");
  assert.equal(p.prefix, null);
  assert.equal(p.text, "me @ home");
});
t("prefix alone searches nothing", () => {
  for (const q of ["@", "#", "$", "&"]) assert.deepEqual(P.parseQuery(q).network, [], q);
  assert.ok(P.parseQuery(">").local.pages);
});
t("one character never reaches the network", () => assert.deepEqual(P.parseQuery("a").network, []));
t("invalid usernames get no exact lookup (saves a request)", () => {
  for (const bad of ["ab", "has space", "_lead", "trail_", "two_un_derscores", "x".repeat(21), "bad-char", "emoji😀"]) assert.equal(P.isValidUsername(bad), false, bad);
  for (const good of ["abc", "A_b", "user_1", "x".repeat(20), "123"]) assert.equal(P.isValidUsername(good), true, good);
  assert.ok(!P.parseQuery("two words").network.includes("exact"));
});
t("a pasted number becomes an id chooser; short ones also search", () => {
  const p = P.parseQuery("156");
  assert.deepEqual(p.id.kinds, ["user", "game", "item", "bundle", "group"]);
  assert.ok(p.network.includes("users")); // could be a name
  const big = P.parseQuery("920587237");
  assert.equal(big.id.id, 920587237);
  assert.deepEqual(big.network, [], "an id this long is not worth searching");
  assert.deepEqual(P.parseQuery("#920587237").id.kinds, ["game"]);
  assert.deepEqual(P.parseQuery("$21070012").id.kinds, ["item", "bundle"]);
  assert.equal(P.parseQuery("0").id, null, "0 is not an id");
  assert.equal(P.parseQuery("12345678901234567890").id, null, "unsafe/too long");
  assert.equal(P.parseQuery("12abc").id, null);
});
t("a pasted roblox.com link opens that page and searches nothing", () => {
  const cases = [
    ["https://www.roblox.com/users/156/profile", "user", 156], ["roblox.com/games/920587237/Adopt-Me", "game", 920587237],
    ["https://www.roblox.com/catalog/21070012/Dominus", "item", 21070012], ["https://www.roblox.com/bundles/1/x", "bundle", 1],
    ["https://www.roblox.com/communities/159511/Pinewood", "group", 159511], ["https://www.roblox.com/groups/159511/x", "group", 159511],
    ["https://www.roblox.com/de/users/156/profile", "user", 156],
  ];
  for (const [url, kind, id] of cases) {
    const p = P.parseQuery(url);
    assert.deepEqual([p.id?.kinds[0], p.id?.id], [kind, id], url);
    assert.deepEqual(p.network, [], url);
  }
  for (const bad of ["https://evil.example/users/156/profile", "https://roblox.com.evil.example/users/1/x", "https://www.roblox.com/users/abc/profile", "https://www.roblox.com/home"])
    assert.equal(P.parseRobloxLink(bad), null, bad);
});
t("sources the user switched off are not asked", () => {
  const p = P.parseQuery("builderman");
  assert.deepEqual(P.enabledSources(p, { users: false, games: true, items: false, groups: true }), ["games", "groups"]);
  assert.deepEqual(P.enabledSources(p, { users: true, games: true, items: true, groups: true }).length, 5);
});

// ── match scores ──────────────────────────────────────────────────────────────
t("score ladder", () => {
  const s = (q, c, f) => P.matchScore(q, c, f);
  assert.equal(s("trades", "Trades"), 100);
  assert.ok(s("tra", "Trades") > s("rad", "Trades"));      // prefix beats substring
  assert.ok(s("sp", "Transactions (Spending)") > s("act", "Transactions (Spending)")); // word start beats substring
  assert.ok(s("my av", "My avatar") >= 60);                // every word starts a word
  assert.equal(s("zzz", "Trades"), 0);
  assert.equal(s("", "Trades"), 0);
  assert.equal(s("cafe", "Café Tycoon"), 85, "accents ignored");
  assert.equal(s("TRADES", "trades"), 100, "case ignored");
  assert.equal(s("trdes", "Trades", false), 0);
  assert.equal(s("trdes", "Trades", true), 15, "fuzzy only when asked");
  assert.equal(s("tr", "Trades", true), 85);
  assert.equal(s("ab", "xaxb", true), 0, "fuzzy needs 3+ characters");
});

// ── Roblox responses ──────────────────────────────────────────────────────────
const omniUsers = { searchResults: [{ contentGroupType: "User", contents: [
  { username: "builderman", displayName: "builderman", isPreviousUsernameMatch: false, hasVerifiedBadge: true, contentType: "User", contentId: 156 },
  { username: "Builderman10412", displayName: "buildermans", isPreviousUsernameMatch: false, hasVerifiedBadge: false, contentType: "User", contentId: 4757386756 },
  { username: "old", displayName: "old", isPreviousUsernameMatch: true, contentType: "User", contentId: 9 },
  { username: "", contentId: 5 }, { username: "x", contentId: -3 }, null,
] }] };
t("normalizeUsers", () => {
  const r = P.normalizeUsers(omniUsers, "builderman");
  assert.equal(r.length, 3, "rows without a name or a positive id are dropped");
  assert.deepEqual([r[0].key, r[0].title, r[0].sub, r[0].href, r[0].badge, r[0].score], ["user:156", "builderman", "@builderman", "/users/156/profile", "Verified", 100]);
  assert.equal(r[1].title, "buildermans"); assert.equal(r[1].sub, "@Builderman10412");
  assert.match(r[2].sub, /previously/);
  assert.deepEqual(r[0].thumb, { type: "headshot", id: 156 });
  assert.deepEqual(P.normalizeUsers(null, "x"), []); assert.deepEqual(P.normalizeUsers({ searchResults: "no" }, "x"), []);
});
t("normalizeExact: exact name scores 1000, a loose hit does not", () => {
  const raw = { data: [{ requestedUsername: "builderman", hasVerifiedBadge: true, id: 156, name: "builderman", displayName: "builderman" }] };
  const [r] = P.normalizeExact(raw, "BuilderMan");
  assert.equal(r.score, 1000); assert.equal(r.exact, true); assert.match(r.sub, /exact match/);
  assert.equal(P.normalizeExact(raw, "builder")[0].score, 100);
  assert.deepEqual(P.normalizeExact({ data: [] }, "nobody"), []);
  assert.deepEqual(P.normalizeExact({ data: [{ id: 0, name: "x" }] }, "x"), []);
});
const omniGames = { searchResults: [
  { contentGroupType: "Game", contents: [{ universeId: 383310974, name: "[DAY 14] Adopt Me!", playerCount: 273083, totalUpVotes: 9715868, totalDownVotes: 1519643, isSponsored: false, creatorName: "Uplift Games", rootPlaceId: 920587237, canonicalUrlPath: "/games/920587237/Adopt-Me", contentType: "Game" }] },
  { contentGroupType: "Game", contents: [{ universeId: 1, name: "An Ad", isSponsored: true, rootPlaceId: 2, contentType: "Game" }] },
  { contentGroupType: "Game", contents: [{ universeId: 3, name: "Bad path", rootPlaceId: 4, canonicalUrlPath: "https://evil.example/x", contentType: "Game" }] },
  { contentGroupType: "Game", contents: [{ universeId: 383310974, name: "dup", rootPlaceId: 920587237, contentType: "Game" }] },
] };
t("normalizeGames: ads dropped, link validated, duplicates merged", () => {
  const r = P.normalizeGames(omniGames, "adopt");
  assert.deepEqual(r.map((x) => x.id), [920587237, 4]);
  assert.equal(r[0].href, "/games/920587237/Adopt-Me");
  assert.match(r[0].sub, /273K playing · 86% liked · Uplift Games/);
  assert.equal(r[1].href, "/games/4/Bad-path", "a canonical path that is not a /games/ path is replaced");
  assert.deepEqual(r[0].thumb, { type: "game", id: 383310974 });
});
t("normalizeItems", () => {
  const raw = { data: [
    { id: 21070012, itemType: "Asset", name: "Dominus Empyreus", creatorName: "Roblox", creatorHasVerifiedBadge: true, price: 13337, lowestPrice: 618033988, lowestResalePrice: 618033988, itemRestrictions: ["LimitedUnique"], isOffSale: true },
    { id: 5, itemType: "Asset", name: "Free Cap", creatorName: "Bob", price: 0 },
    { id: 6, itemType: "Bundle", name: "Cool Bundle", creatorName: "Ann", lowestPrice: 1500 },
    { id: 7, itemType: "Asset", name: "Gone", creatorName: "Z", isOffSale: true },
    { id: 8, itemType: "Mystery", name: "Unknown type" }, { id: 9, name: "no type" },
  ] };
  const r = P.normalizeItems(raw, "dom");
  assert.deepEqual(r.map((x) => x.key), ["item:21070012", "item:5", "bundle:6", "item:7"]);
  assert.equal(r[0].sub, "Roblox · Limited · from R$ 618,033,988");
  assert.equal(r[1].sub, "Bob · Free"); assert.equal(r[2].sub, "Ann · R$ 1,500"); assert.equal(r[3].sub, "Z · Off sale");
  assert.equal(r[2].href, "/bundles/6/Cool-Bundle"); assert.equal(r[2].thumb.type, "bundle");
  assert.equal(r[0].href, "/catalog/21070012/Dominus-Empyreus");
});
t("normalizeGroups", () => {
  const r = P.normalizeGroups({ data: [{ id: 159511, name: "Pinewood Builders", memberCount: 3201856, hasVerifiedBadge: true }, { id: 0, name: "bad" }] }, "pine");
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].sub, r[0].href], ["3.2M members", "/communities/159511/Pinewood-Builders"]);
});
t("fmtCount", () => {
  assert.deepEqual([P.fmtCount(999), P.fmtCount(1500), P.fmtCount(273083), P.fmtCount(1e6), P.fmtCount(2.5e9), P.fmtCount(-1), P.fmtCount(NaN)], ["999", "1.5K", "273K", "1M", "2.5B", "0", "0"]);
});

// ── local sources ─────────────────────────────────────────────────────────────
t("pages: user pages need the viewer, keyword hits rank below title hits", () => {
  const out = P.matchPages("inventory", null);
  assert.ok(!out.some((r) => r.key === "page:inventory"), "logged out: no /users/{id} pages");
  assert.equal(P.matchPages("inventory", 77).find((r) => r.key === "page:inventory").href, "/users/77/inventory");
  const av = P.matchPages("avatar", 1).sort((a, b) => b.score - a.score);
  assert.equal(av[0].key, "page:avatar", "title hit beats the keyword hit on Marketplace");
  assert.ok(av.some((r) => r.key === "page:catalog") && av[0].score > av.find((r) => r.key === "page:catalog").score);
  assert.equal(P.matchPages("zzzqqq", 1).length, 0);
  assert.equal(P.matchPages("", 1, true).length, P.PAGES.length, "the > prefix with nothing typed lists every page");
  assert.equal(P.matchPages("", null, true).length, P.PAGES.filter((p) => !p.user).length);
  assert.ok(P.matchPages("settings", 1).some((r) => r.key === "page:account" || r.key === "page:rx-options"));
  const rx = P.matchPages("roxtra", 1);
  assert.ok(rx.every((r) => r.run), "Roxtra pages run through the background, they are not links");
  assert.equal(P.matchPages("clear", 1)[0].kind, "command");
});
t("Creator dashboard link needs creator.enabled and a signed-in viewer (FND-07)", () => {
  const has = (out) => out.some((r) => r.key === "page:rx-creator");
  assert.ok(has(P.matchPages("creator", 1, false, true)), "enabled + logged in");
  assert.ok(!has(P.matchPages("creator", 1, false, false)), "disabled + logged in");
  assert.ok(!has(P.matchPages("creator", null, false, true)), "enabled + logged out");
  assert.ok(!has(P.matchPages("creator", null, false, false)), "disabled + logged out");
  assert.ok(has(P.matchPages("creator", 1)), "default argument keeps the link");
  assert.ok(!has(P.matchPages("", 1, true, false)) && has(P.matchPages("", 1, true, true)), "the > list follows the same rule");
  assert.equal(P.matchPages("", 1, true, false).length, P.PAGES.length - 1);
});
t("recently viewed + bookmarks read the real storage shapes", () => {
  // shape written by src/content/itemextras.ts: { [userId]: Recent[] } (we are handed the user's list)
  const recent = [{ id: 21070012, type: "Asset", name: "Dominus Empyreus", price: 5, at: 3 }, { id: 6, type: "Bundle", name: "Cool Bundle", price: null, at: 2 }, { junk: true }];
  const v = P.matchViewed(recent, "dom");
  assert.deepEqual(v.map((r) => r.key), ["item:21070012"]);
  assert.equal(P.matchViewed(recent, "").length, 2, "empty query lists them newest first");
  assert.equal(P.matchViewed(recent, "")[1].sub, "Off sale");
  assert.deepEqual(P.matchViewed("garbage", "x"), []);
  const bm = { version: 1, categories: [], bookmarks: { 10: { universeId: 10, rootPlaceId: 99, name: "Brookhaven RP", categoryIds: [], addedAt: 5 }, 11: { universeId: 11, rootPlaceId: 0, name: "bad", addedAt: 1 } } };
  const b = P.matchBookmarks(undefined, bm, "brook");
  assert.deepEqual([b.length, b[0].id, b[0].href, b[0].thumb.id], [1, 99, "/games/99/Brookhaven-RP", 10]);
  assert.deepEqual(P.matchBookmarks(undefined, undefined, "x"), []);
  // after the move: the built-in Bookmarks playlist is the source; a game removed from it must not come back from a leftover old key
  const pl = { version: 1, bookmarksMigrated: true, lists: [{ id: "bookmarks", name: "Bookmarks", createdAt: 1, items: [{ universeId: 10, rootPlaceId: 99, name: "Brookhaven RP", note: "", addedAt: 5 }] }, { id: "x", name: "Other", createdAt: 2, items: [{ universeId: 12, rootPlaceId: 77, name: "Brookline", note: "", addedAt: 6 }] }] };
  assert.deepEqual(P.matchBookmarks(pl, undefined, "brook").map((r) => r.id), [99], "only the Bookmarks list counts, not other playlists");
  assert.equal(P.matchBookmarks({ ...pl, lists: [{ ...pl.lists[0], items: [] }] }, bm, "brook").length, 0, "migrated + removed stays removed");
  assert.equal(P.matchBookmarks({ version: 1, lists: [] }, bm, "brook").length, 1, "not yet moved: the old key is still read");
});
t("storage keys match the features that write them", () => {
  assert.equal(P.RECENT_ITEMS_KEY, "roxtra.recentItems");
  assert.match(fs.readFileSync("src/content/itemextras.ts", "utf8"), new RegExp(`RECENT_KEY = "${P.RECENT_ITEMS_KEY.replace(".", "\\.")}"`));
  assert.equal(P.BOOKMARKS_KEY, "roxtra.gameBookmarks");
  assert.match(fs.readFileSync("src/shared/gameextras.ts", "utf8"), /BOOKMARKS_KEY = "roxtra\.gameBookmarks"/);
});
t("id chooser opens by id, in the right place", () => {
  const rows = P.idChoices({ id: 156, kinds: ["user", "game", "item", "bundle", "group"] });
  assert.deepEqual(rows.map((r) => r.href), ["/users/156/profile", "/games/156/", "/catalog/156/", "/bundles/156/", "/communities/156/"]);
  assert.ok(rows.every((r) => r.group === "id" && r.score >= 1000));
});

// ── history ───────────────────────────────────────────────────────────────────
t("history: newest first, one per query, capped at 50, short ones skipped", () => {
  let h = [];
  h = P.pushHistory(h, "Adopt Me", 1); h = P.pushHistory(h, "dominus", 2); h = P.pushHistory(h, "adopt  me", 3);
  assert.deepEqual(h.map((e) => e.q), ["adopt me", "dominus"], "case-insensitive duplicate moves to the front");
  assert.deepEqual(P.pushHistory(h, "a", 4), h, "one character is not worth keeping");
  let big = [];
  for (let i = 0; i < 80; i++) big = P.pushHistory(big, "query " + i, i);
  assert.equal(big.length, 50); assert.equal(big[0].q, "query 79"); assert.equal(big[49].q, "query 30");
  assert.deepEqual(P.removeHistory(h, "DOMINUS").map((e) => e.q), ["adopt me"]);
  assert.deepEqual(P.sanitizeHistory([{ q: "ok", at: 1 }, { q: "OK", at: 2 }, { q: "x", at: 3 }, { q: 5, at: 1 }, null, "str"]).map((e) => e.q), ["ok"]);
  assert.deepEqual(P.sanitizeHistory("nope"), []);
});
t("history suggestions never lead the list while typing", () => {
  const h = [{ q: "adopt me", at: 2 }, { q: "dominus", at: 1 }];
  assert.deepEqual(P.historyResults(h, "").map((r) => r.fill), ["adopt me", "dominus"]);
  const typed = P.historyResults(h, "adopt");
  assert.deepEqual(typed.map((r) => r.fill), ["adopt me"]);
  assert.ok(typed[0].score < 50);
  assert.deepEqual(P.historyResults(h, "adopt me"), [], "the exact query is already typed");
});

// ── grouping and ranking ──────────────────────────────────────────────────────
const R = (group, key, title, score, extra = {}) => ({ key, kind: "page", group, title, score, ...extra });
t("exact username leads even against a perfect page match", () => {
  const exact = P.normalizeExact({ data: [{ id: 5, name: "trades", displayName: "trades" }] }, "trades");
  const groups = P.buildGroups([...exact, ...P.matchPages("trades", 1)]);
  assert.equal(groups[0].id, "users");
  assert.equal(groups[0].items[0].id, 5);
});
t("without an exact user the perfect page match leads", () => {
  const groups = P.buildGroups([...P.normalizeUsers({ searchResults: [{ contents: [{ username: "tradesfan", displayName: "tradesfan", contentId: 9, contentType: "User" }] }] }, "trades"), ...P.matchPages("trades", 1)]);
  assert.equal(groups[0].id, "pages");
});
t("equal matches: experiences before users", () => {
  const g = P.buildGroups([R("users", "u:1", "adopt", 85), R("games", "g:1", "adopt", 85)]);
  assert.deepEqual(g.map((x) => x.id), ["games", "users"]);
});
t("Roblox's own order is kept, except an exact title jumps to the top", () => {
  const g = P.buildGroups([R("games", "g:1", "Adopt Me Pets", 85), R("games", "g:2", "Adopt Me Roleplay", 85), R("games", "g:3", "adopt me", 100)]);
  assert.deepEqual(g[0].items.map((x) => x.key), ["g:3", "g:1", "g:2"]);
  const same = P.buildGroups([R("games", "g:1", "A", 40), R("games", "g:2", "B", 85), R("games", "g:3", "C", 65)]);
  assert.deepEqual(same[0].items.map((x) => x.key), ["g:1", "g:2", "g:3"], "a higher score alone must not reorder Roblox's relevance");
});
t("local groups sort by match score", () => {
  const g = P.buildGroups([R("pages", "p:1", "x", 40), R("pages", "p:2", "y", 85), R("pages", "p:3", "z", 65)]);
  assert.deepEqual(g[0].items.map((x) => x.key), ["p:2", "p:3", "p:1"]);
});
t("caps and duplicates", () => {
  const many = Array.from({ length: 20 }, (_, i) => R("users", "u:" + i, "n" + i, 50));
  assert.equal(P.buildGroups(many)[0].items.length, 6);
  assert.equal(P.buildGroups(many, null, { users: 12 })[0].items.length, 12);
  const dup = P.buildGroups([R("users", "u:1", "first", 1000), R("users", "u:1", "second", 50)]);
  assert.deepEqual(dup[0].items.map((x) => x.title), ["first"], "the exact lookup wins over the same user in the search list");
});
t("frozen order keeps groups still while navigating, new groups go last", () => {
  const items = [R("users", "u:1", "a", 1000), R("games", "g:1", "b", 85), R("items", "i:1", "c", 40)];
  assert.deepEqual(P.buildGroups(items).map((g) => g.id), ["users", "games", "items"]);
  assert.deepEqual(P.buildGroups(items, ["items", "games"]).map((g) => g.id), ["items", "games", "users"]);
});
t("the id chooser is always first", () => {
  const g = P.buildGroups([R("users", "u:1", "a", 1000), ...P.idChoices({ id: 5, kinds: ["user"] })]);
  assert.equal(g[0].id, "id");
});

// ── keyboard ──────────────────────────────────────────────────────────────────
t("key intents", () => {
  const k = (key, o = {}) => P.keyIntent({ key, ...o });
  assert.equal(k("ArrowDown"), "down"); assert.equal(k("ArrowUp"), "up");
  assert.equal(k("Tab"), "nextGroup"); assert.equal(k("Tab", { shiftKey: true }), "prevGroup");
  assert.equal(k("Enter"), "open"); assert.equal(k("Enter", { ctrlKey: true }), "newtab"); assert.equal(k("Enter", { metaKey: true }), "newtab");
  assert.equal(k("Escape"), "close");
  assert.equal(k("c", { altKey: true }), "copyId"); assert.equal(k("l", { altKey: true }), "copyLink");
  assert.equal(k("i", { altKey: true }), "inventory"); assert.equal(k("t", { altKey: true }), "trade");
  assert.equal(k("a"), null, "typing is never an intent");
  assert.equal(k("c"), null, "plain c must stay typeable");
  assert.equal(k("c", { ctrlKey: true }), null, "Ctrl+C stays copy-text");
  assert.equal(k("Enter", { isComposing: true }), null, "Enter that confirms an IME word does nothing");
  assert.equal(k("ArrowDown", { ctrlKey: true }), null);
});
t("selection movement wraps", () => {
  assert.equal(P.moveIndex(0, -1, 1), -1);
  assert.equal(P.moveIndex(3, -1, 1), 0); assert.equal(P.moveIndex(3, -1, -1), 2);
  assert.equal(P.moveIndex(3, 2, 1), 0); assert.equal(P.moveIndex(3, 0, -1), 2); assert.equal(P.moveIndex(3, 1, 1), 2);
});
t("Tab jumps between groups", () => {
  const g = (n) => ({ id: "users", label: "", items: Array.from({ length: n }, () => ({})) });
  const groups = [g(3), g(2), g(4)]; // starts 0, 3, 5
  assert.equal(P.groupJump(groups, 0, 1), 3); assert.equal(P.groupJump(groups, 2, 1), 3); assert.equal(P.groupJump(groups, 4, 1), 5);
  assert.equal(P.groupJump(groups, 7, 1), 0, "wraps to the first group");
  assert.equal(P.groupJump(groups, 4, -1), 3, "Shift+Tab inside a group goes to its start");
  assert.equal(P.groupJump(groups, 3, -1), 0); assert.equal(P.groupJump(groups, 0, -1), 5, "and wraps backwards");
  assert.equal(P.groupJump([], 0, 1), -1);
});
t("opening shortcut", () => {
  const c = P.parseCombo("ctrl+k");
  const e = (o) => ({ key: "k", ...o });
  assert.ok(P.matchesCombo(e({ ctrlKey: true }), c)); assert.ok(P.matchesCombo(e({ metaKey: true }), c), "Cmd on Mac");
  assert.ok(P.matchesCombo(e({ ctrlKey: true, key: "K" }), c));
  assert.ok(!P.matchesCombo(e({}), c), "plain k never opens it");
  assert.ok(!P.matchesCombo(e({ ctrlKey: true, shiftKey: true }), c), "Ctrl+Shift+K is something else");
  assert.ok(!P.matchesCombo(e({ ctrlKey: true, altKey: true }), c));
  assert.ok(!P.matchesCombo(e({ ctrlKey: true, isComposing: true }), c));
  assert.ok(!P.matchesCombo(e({ ctrlKey: true, key: "j" }), c));
  assert.ok(P.matchesCombo({ key: "/", ctrlKey: true }, P.parseCombo("ctrl+/")));
  assert.ok(P.matchesCombo({ key: "˚", code: "KeyK", altKey: true }, P.parseCombo("alt+k")), "Mac Alt+K types a symbol; the physical key counts");
  assert.ok(!P.matchesCombo({ key: "k", ctrlKey: true }, P.parseCombo("off")));
  assert.equal(P.parseCombo("off"), null); assert.equal(P.parseCombo("k"), null, "a bare key is refused: typing must stay free"); assert.equal(P.parseCombo("shift+k"), null);
  assert.equal(P.parseCombo(""), null);
});
t("settings registry agrees with the shortcut code", () => {
  const opt = S.OPTIONS.find((o) => o.id === "search.shortcut");
  assert.ok(opt && opt.group === "Search" && S.GROUPS.includes("Search"));
  for (const c of opt.choices) assert.ok(c.value === "off" || P.parseCombo(c.value), c.value);
  assert.equal(opt.default, "ctrl+k");
  assert.deepEqual(P.SHORTCUTS.map((s) => s.value), opt.choices.map((c) => c.value));
  for (const id of ["enabled", "button", "users", "games", "items", "groups", "local", "history"]) assert.ok(S.OPTIONS.some((o) => o.id === "search." + id && o.group === "Search"), id);
  assert.ok(S.OPTIONS.filter((o) => o.group === "Search").every((o) => !o.id.endsWith("dangerous")));
});

// ── quick actions: never account-changing ─────────────────────────────────────
t("quick actions", () => {
  const user = P.normalizeUsers(omniUsers, "builderman")[0];
  const ids = P.actionsFor(user).map((a) => a.id);
  assert.deepEqual(ids, ["open", "newtab", "copyId", "copyLink", "inventory", "trade"]);
  assert.equal(P.actionHref(user, "inventory"), "/users/156/inventory");
  assert.equal(P.actionHref(user, "trade"), "/users/156/trade");
  const game = P.normalizeGames(omniGames, "adopt")[0];
  assert.deepEqual(P.actionsFor(game).map((a) => a.id), ["open", "newtab", "copyId", "copyLink"]);
  assert.equal(P.actionHref(game, "inventory"), null, "inventory/trade belong to users only");
  const allowed = new Set(["open", "newtab", "copyId", "copyLink", "inventory", "trade"]);
  for (const r of [user, game, ...P.matchPages("", 1, true), ...P.idChoices({ id: 1, kinds: ["user", "group"] }), ...P.historyResults([{ q: "ab", at: 1 }], "")])
    for (const a of P.actionsFor(r)) assert.ok(allowed.has(a.id), a.id);
  assert.deepEqual(P.actionsFor(P.historyResults([{ q: "ab", at: 1 }], "")[0]).map((a) => a.id), ["open"]);
  assert.ok(!P.actionsFor(P.idChoices({ id: 1, kinds: ["user"] })[0]).some((a) => a.id === "copyId"));
  assert.equal(P.absoluteUrl("/users/1/profile"), "https://www.roblox.com/users/1/profile");
  assert.equal(P.absoluteUrl("https://create.roblox.com/x"), "https://create.roblox.com/x");
  assert.equal(P.seeAllHref("games", "adopt me"), "/discover?Keyword=adopt%20me");
  assert.equal(P.seeAllHref("pages", "x"), null); assert.equal(P.seeAllHref("users", " "), null);
});

// ── cache and pacing ──────────────────────────────────────────────────────────
t("TtlCache", () => {
  let now = 1000;
  const c = new P.TtlCache(100, 2, () => now);
  c.set("a", 1); c.set("b", 2);
  assert.equal(c.get("a"), 1);
  now += 99; assert.equal(c.get("a"), 1);
  now += 2; assert.equal(c.get("a"), undefined, "expired");
  c.set("x", 1); c.set("y", 2); c.set("z", 3);
  assert.equal(c.get("x"), undefined, "oldest evicted at the size cap"); assert.equal(c.size, 2);
});
t("Pacer: gaps between requests and a cool-down after 429", () => {
  let now = 0;
  const p = new P.Pacer({ items: 5000, users: 0 }, () => now);
  assert.equal(p.wait("items"), 0);
  p.started("items");
  now = 1000; assert.equal(p.wait("items"), 4000, "12 item searches a minute: the next waits");
  now = 5000; assert.equal(p.wait("items"), 0);
  p.started("users"); assert.equal(p.wait("users"), 0);
  assert.equal(p.blocked("games"), 0);
  p.limited("games", 5); assert.equal(p.blocked("games"), 5000);
  p.limited("games", 0); assert.equal(p.blocked("games"), 30000, "no Retry-After: assume 30 s");
  p.limited("games", 99999); assert.equal(p.blocked("games"), 300000, "capped at 5 minutes");
  now = 305000; assert.equal(p.blocked("games"), 0);
  assert.equal(p.blocked("items"), 0, "a cool-down on one source does not block another");
});

// ── extra sources: ~ my experiences, / Creator Docs, ? DevForum (ported from RoGold's Power Search tabs) ──
const D = await load("src/shared/devforum.ts");
t("new prefixes route to exactly one extra source, text only", () => {
  assert.deepEqual(P.parseQuery("~obby").network, ["mygames"]);
  assert.deepEqual(P.parseQuery("/DataStore").network, ["docs"]);
  assert.deepEqual(P.parseQuery("?datastore limits").network, ["devforum"]);
  for (const q of ["~", "/", "?", "~a", "/ ", "? x"]) assert.deepEqual(P.parseQuery(q).network, [], `${q}: under 2 characters never reaches the network`);
  for (const q of ["~obby", "/DataStore", "?crash"]) {
    const p = P.parseQuery(q);
    assert.equal(p.username, null, q); assert.ok(!p.local.pages && !p.local.bookmarks && !p.local.history, "no local sources: " + q);
  }
  // a number or a link after these prefixes is just words, not an id chooser
  assert.equal(P.parseQuery("/12345").id, null); assert.deepEqual(P.parseQuery("/12345").network, ["docs"]);
  assert.equal(P.parseQuery("?https://www.roblox.com/games/920587237/x").id, null);
  // old prefixes and plain words are untouched
  assert.deepEqual(P.parseQuery("#adopt me").network, ["games"]);
  assert.ok(!P.parseQuery("adopt me").network.some((s) => ["mygames", "docs", "devforum"].includes(s)), "plain queries never touch the extra sources");
  assert.deepEqual(P.parseQuery("~obby").prefix, "~");
});
t("per-source switches cover the new sources", () => {
  const p = P.parseQuery("/x1");
  assert.deepEqual(P.enabledSources(p, { users: true, games: true, items: true, groups: true, mygames: true, docs: true, devforum: true }), ["docs"]);
  assert.deepEqual(P.enabledSources(p, { users: true, games: true, items: true, groups: true, mygames: true, docs: false, devforum: true }), []);
  assert.deepEqual(P.enabledSources(P.parseQuery("?x1"), { devforum: false }), []);
  assert.deepEqual(P.enabledSources(P.parseQuery("~x1"), { mygames: false }), []);
  assert.equal(S.OPTIONS.filter((o) => ["search.mygames", "search.docs", "search.devforum"].includes(o.id) && o.parent === "search.enabled" && o.default === true).length, 3);
});

const NOW = Date.parse("2026-12-15T12:00:00Z");
t("ago()", () => {
  assert.equal(P.ago("2026-12-15T11:59:50Z", NOW), "just now");
  assert.equal(P.ago("2026-12-15T11:30:00Z", NOW), "30 min ago");
  assert.equal(P.ago("2026-12-15T07:00:00Z", NOW), "5 h ago");
  assert.equal(P.ago("2026-12-12T12:00:00Z", NOW), "3 d ago");
  assert.equal(P.ago("2026-09-15T12:00:00Z", NOW), "3 mo ago");
  assert.equal(P.ago("2024-12-15T12:00:00Z", NOW), "2 y ago");
  assert.equal(P.ago("garbage", NOW), ""); assert.equal(P.ago("2027-01-01T00:00:00Z", NOW), "just now", "a future date never goes negative");
});

const uni = (o) => ({ id: 1, name: "Obby", rootPlaceId: 11, privacyType: "Public", creatorType: "User", creatorName: "me", isArchived: false, updated: "2026-12-12T12:00:00Z", ...o });
t("My experiences: request shape, merge, ranking, archived and broken rows dropped", () => {
  const u = P.myGamesUrl({ type: "User", id: 42 }, "obby tower");
  assert.ok(u.startsWith("https://apis.roblox.com/universes/v1/search?CreatorType=User&CreatorTargetId=42&PageSize=20&Search=obby%20tower&"), u);
  assert.ok(/IsArchived=false/.test(u) && /SortParam=GameCreated&SortOrder=Desc/.test(u));
  assert.ok(P.myGamesUrl({ type: "Group", id: 7 }, "x").includes("CreatorType=Group&CreatorTargetId=7"));
  assert.ok(!P.myGamesUrl({ type: "User", id: 1 }, "a&b=c#d").includes("a&b=c#d"), "the typed text is encoded, it cannot add parameters");
  const mine = { data: [uni({ id: 1, rootPlaceId: 11, name: "Obby Tower", updated: "2026-12-01T00:00:00Z" }), uni({ id: 2, rootPlaceId: 12, name: "Archived Obby", isArchived: true }), uni({ id: 3, rootPlaceId: 0, name: "No place" }), uni({ id: 4, rootPlaceId: 14, name: "obby", privacyType: "Private", updated: "2026-12-14T12:00:00Z" })] };
  const grp = { data: [uni({ id: 5, rootPlaceId: 15, name: "Team Obby", creatorType: "Group", creatorName: "The Team", updated: "2026-12-15T11:00:00Z" }), uni({ id: 1, rootPlaceId: 11, name: "Obby Tower" })] };
  const out = P.normalizeMyGames([mine, grp], "obby", NOW);
  assert.deepEqual(out.map((r) => r.id), [15, 14, 11], "newest first across creators, archived / no start place dropped, duplicates removed");
  assert.equal(out[0].sub, "The Team · updated 1 h ago"); assert.equal(out[1].sub, "Private · updated 1 d ago");
  assert.equal(out[2].sub, "updated 3 d ago", "(the newer copy of a duplicate wins) a user's own public experience shows no creator or privacy");
  assert.deepEqual(out[2].thumb, { type: "game", id: 1 }); assert.equal(out[2].group, "mygames");
  assert.equal(out[0].manage, "https://create.roblox.com/dashboard/creations/experiences/5/overview");
  assert.equal(out[1].href, "/games/14/obby");
  assert.deepEqual(P.actionsFor(out[0]).map((a) => a.id), ["open", "newtab", "copyId", "copyLink", "manage"]);
  assert.equal(P.actionHref(out[0], "manage"), out[0].manage); assert.equal(P.actionHref(P.normalizeGames({}, "x")[0] ?? { key: "k", kind: "game", group: "games", title: "t", score: 0 }, "manage"), null);
  // an exact title outranks newer partial matches once grouped
  const g = P.buildGroups(out);
  assert.equal(g[0].items[0].id, 14, "the exact title 'obby' leads even though a group experience is newer");
  assert.deepEqual(P.normalizeMyGames(null, "x"), []); assert.deepEqual(P.normalizeMyGames([{ errors: [] }, "x", null], "x"), []);
});
t("My experiences: only communities the viewer owns, at most three", () => {
  const g = (id, rank) => ({ group: { id, name: `G${id}` }, role: { rank } });
  const raw = { data: [g(1, 255), g(2, 254), g(3, 255), g(4, 1), g(5, 255), g(6, 255), g(7, 255)] };
  assert.deepEqual(P.ownedGroups(raw).map((x) => x.id), [1, 3, 5]);
  assert.deepEqual(P.ownedGroups(raw, 1).map((x) => x.id), [1]);
  assert.deepEqual(P.ownedGroups({ data: [{ group: { id: -1 }, role: { rank: 255 } }, { role: { rank: 255 } }] }), []);
  assert.deepEqual(P.ownedGroups(undefined), []);
});

const doc = (o) => ({ title: "DataStore", displayedSummary: "A `Class.GlobalDataStore` that also supports versioning.\n", documentationContentType: "LuaApi", documentationSubType: "Class", documentationThirdType: "", resultTargetReference: "/reference/engine/classes/DataStore", tags: [], labels: ["Engine API"], ...o });
t("Creator Docs: request body and normalising", () => {
  const b = P.docsBody("data store");
  assert.equal(b.keyword, "data store"); assert.equal(b.pageSize, 10); assert.equal(b.isFuzzyMatch, false); assert.equal(b.locale, "en-US");
  assert.equal(P.docsBody("x".repeat(300)).keyword.length, 100);
  const raw = { results: [
    doc({}),
    doc({ title: "Open Cloud data stores", documentationContentType: "Article", documentationSubType: "Article", resultTargetReference: "/cloud/guides/data-stores", labels: ["Open Cloud API"], displayedSummary: "Explains how to use Open Cloud." }),
    doc({ title: "HiddenPage", tags: ["Hidden"] }),
    doc({ title: "No path", resultTargetReference: "" }),
    doc({ title: "Not a site path", resultTargetReference: "javascript:alert(1)" }),
    doc({ title: "Protocol relative", resultTargetReference: "//evil.example/x" }),
    doc({ title: "OldThing", tags: ["Deprecated"], resultTargetReference: "/reference/engine/classes/Old" }),
    doc({ title: "DataStore", resultTargetReference: "/reference/engine/classes/DataStore" }),
    doc({ title: "DataStore.Foo", documentationThirdType: "Property", resultTargetReference: "/reference/engine/classes/DataStore#Foo" }),
    { title: 5 }, null, "x",
  ] };
  const out = P.normalizeDocs(raw, "datastore");
  assert.deepEqual(out.map((r) => r.title), ["DataStore", "Open Cloud data stores", "OldThing", "DataStore.Foo"], "hidden, path-less, non-site-path and duplicate rows are dropped");
  assert.equal(out[0].href, "https://create.roblox.com/docs/reference/engine/classes/DataStore");
  assert.equal(out[0].sub, "Engine API · Class · A GlobalDataStore that also supports versioning.", "markdown cross-references become plain words");
  assert.equal(out[1].sub, "Open Cloud API · Explains how to use Open Cloud.");
  assert.ok(/Deprecated/.test(out[2].sub));
  assert.equal(out[3].sub.startsWith("Engine API · Class Property"), true);
  assert.ok(out.every((r) => r.href.startsWith("https://create.roblox.com/docs/") && r.group === "docs" && r.kind === "doc"));
  // ranking: an exact title is first even when Roblox lists it later
  const late = P.normalizeDocs({ results: [doc({ title: "DataStoreService", resultTargetReference: "/reference/engine/classes/DataStoreService" }), doc({})] }, "DataStore");
  assert.equal(P.buildGroups(late)[0].items[0].title, "DataStore");
  assert.deepEqual(P.normalizeDocs({}, "x"), []); assert.deepEqual(P.normalizeDocs(null, "x"), []);
  assert.equal(P.seeAllHref("docs", "x"), null, "no docs 'see all' page is claimed");
});
t("cleanSummary", () => {
  assert.equal(P.cleanSummary("See [the guide](https://x.test/a) and `Enum.Material.Plastic` or **bold** `Datatype.Vector3`.\nNext line"), "See the guide and Material.Plastic or bold Vector3. Next line");
  assert.equal(P.cleanSummary("a".repeat(500), 20).length, 20); assert.ok(P.cleanSummary("a".repeat(500), 20).endsWith("…"));
  assert.equal(P.cleanSummary(""), "");
});

t("DevForum: the route accepts one query shape and builds one URL", () => {
  assert.equal(D.devforumUrl("data store"), "https://devforum.roblox.com/search.json?q=data%20store");
  assert.equal(D.devforumUrl("  a&b=c #bug-reports "), "https://devforum.roblox.com/search.json?q=a%26b%3Dc%20%23bug-reports");
  for (const ok of ["ab", "data store limits", "datastore #bug-reports", "x".repeat(100)]) assert.ok(D.devforumQueryOk(ok), ok);
  for (const bad of ["", " ", "a", "  a ", "x".repeat(101), "a\nb", "a\u0000b", 5, null, undefined, { q: "ab" }, ["ab"]]) assert.ok(!D.devforumQueryOk(bad), String(bad));
  assert.ok(D.devforumUrl("anything").startsWith(D.DEVFORUM_HOST + "/search.json?q="));
  assert.ok(!/[?&]q=[^&]*[&#]/.test(D.devforumUrl("a&b#c")), "typed characters cannot add parameters or a fragment");
});
const topic = (o) => ({ id: 100, title: "DataStore limits", slug: "datastore-limits", category_id: 7, reply_count: 3, last_posted_at: "2026-12-14T12:00:00Z", has_accepted_answer: false, ...o });
t("DevForum: trimming the Discourse answer", () => {
  const raw = { topics: [...Array.from({ length: 30 }, (_, i) => topic({ id: 100 + i, title: `T${i}`, extra: "x".repeat(5000) })), { id: 0, title: "bad" }, { id: 5 }], posts: [{ topic_id: 100, blurb: "first", x: 1 }, { topic_id: 100, blurb: "second post of the same topic" }, { topic_id: 999, blurb: "not a listed topic" }, { topic_id: 101, blurb: "b".repeat(1000) }],
    categories: [{ id: 7, name: "Help and Feedback" }, { id: 8, name: "Unused" }], users: [{ id: 1 }], tags: ["a"] };
  const t2 = D.trimDevforum(raw);
  assert.equal(t2.topics.length, D.DEVFORUM_MAX_TOPICS); assert.deepEqual(Object.keys(t2.topics[0]).sort(), ["category_id", "has_accepted_answer", "id", "last_posted_at", "reply_count", "slug", "title"]);
  assert.deepEqual(t2.posts.map((p) => p.topic_id), [100, 101]); assert.equal(t2.posts[0].blurb, "first"); assert.equal(t2.posts[1].blurb.length, 240);
  assert.deepEqual(t2.categories, [{ id: 7, name: "Help and Feedback" }]);
  assert.deepEqual(Object.keys(t2).sort(), ["categories", "posts", "topics"], "users, tags and the rest are not forwarded");
  // the real search answer has an empty category list: names come from categories.json (sub-categories included)
  const names = D.categoryNames({ category_list: { categories: [{ id: 7, name: "Help and Feedback", subcategory_list: [{ id: 74, name: "Resources" }, { id: 0, name: "bad" }] }, { id: 9, name: "Bug Reports" }, { id: "x", name: "bad" }] } });
  assert.deepEqual(names, [{ id: 7, name: "Help and Feedback" }, { id: 74, name: "Resources" }, { id: 9, name: "Bug Reports" }]);
  assert.deepEqual(D.categoryNames({}), []); assert.deepEqual(D.categoryNames(null), []);
  const viaNames = D.trimDevforum({ topics: [topic({ id: 1, category_id: 74 })], posts: [], categories: [] }, names);
  assert.deepEqual(viaNames.categories, [{ id: 74, name: "Resources" }], "only the categories the topics use, from categories.json");
  assert.equal(P.normalizeDevforum(viaNames, "x", NOW)[0].sub.split(" · ")[0], "Resources");
  assert.equal(D.trimDevforum({ topics: [topic({ id: 1, category_id: 7 })], categories: [{ id: 7, name: "From search" }] }, names).categories[0].name, "From search", "the search answer's own name wins, one entry per id");
  assert.equal(P.normalizeDevforum({ topics: [topic({ id: 5, slug: "carry-%E2%80%94-simple" })] }, "x")[0].href, "https://devforum.roblox.com/t/carry-%E2%80%94-simple/5", "percent-encoded slugs (real DevForum titles with dashes) are kept");
  assert.deepEqual(D.trimDevforum(null), { topics: [], posts: [], categories: [] }); assert.deepEqual(D.trimDevforum({ topics: "x" }).topics, []);
});
t("DevForum: normalising and ranking", () => {
  const reply = D.trimDevforum({
    topics: [topic({ id: 1, title: "Datastore throttling explained", slug: "datastore-throttling", has_accepted_answer: true, reply_count: 1 }), topic({ id: 2, title: "DataStore", slug: "datastore", category_id: 9, reply_count: 0, last_posted_at: "2026-12-15T11:30:00Z" }), topic({ id: 3, title: "Weird <slug>", slug: "../../x?y" })],
    posts: [{ topic_id: 1, blurb: "Use `Class.DataStoreService` with **care**." }, { topic_id: 2, blurb: "" }],
    categories: [{ id: 7, name: "Help and Feedback" }, { id: 9, name: "Bug Reports" }],
  });
  const out = P.normalizeDevforum(reply, "datastore", NOW);
  assert.equal(out.length, 3); assert.ok(out.every((r) => r.group === "devforum" && r.kind === "post" && r.key.startsWith("post:")));
  assert.equal(out[0].href, "https://devforum.roblox.com/t/datastore-throttling/1");
  assert.equal(out[0].sub, "Help and Feedback · Solved · 1 reply · 1 d ago — Use DataStoreService with care.");
  assert.equal(out[1].sub, "Bug Reports · 30 min ago");
  const echo = P.normalizeDevforum({ topics: [topic({ id: 8, title: "My Tool", slug: "my-tool", category_id: 0, reply_count: 0, last_posted_at: "2026-12-15T11:59:59Z" })], posts: [{ topic_id: 8, blurb: "My Tool is a plugin that does things" }] }, "tool", NOW);
  assert.equal(echo[0].sub, "just now — is a plugin that does things", "a snippet that starts with the title again does not repeat it");
  assert.equal(out[2].href, "https://devforum.roblox.com/t/topic/3", "an unexpected slug can never change the link's path");
  assert.equal(P.buildGroups(out)[0].items[0].title, "DataStore", "the exact title is lifted above Discourse's order");
  assert.equal(P.seeAllHref("devforum", "data store"), "https://devforum.roblox.com/search?q=data%20store");
  assert.equal(P.absoluteUrl(out[0].href), out[0].href, "an absolute link is not prefixed with www.roblox.com");
  assert.deepEqual(P.normalizeDevforum(null, "x"), []); assert.deepEqual(P.normalizeDevforum({ topics: [{ id: "1", title: "x" }] }, "x"), []);
  assert.deepEqual(P.actionsFor(out[0]).map((a) => a.id), ["open", "newtab", "copyLink"], "a forum post has no id to copy and no Creator Hub page");
});

console.log(`powersearch: ${n} test groups passed`);
