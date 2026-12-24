// 0.8.0's checks (test/unit/powersearch.test.mjs), unchanged, and the ones for saving the history.
// Not here, because the code is gone or somebody else's: TtlCache and Pacer (the core's request layer keeps answers, spaces requests and waits after a
// 429), the storage key texts and the DevForum route (discover-chat, items: their own tests), SHORTCUTS (the setting's choices are the only list).
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load, startWorker } from "../kit.mjs";

const area = "./features/catalog-buying";
const M = await load("", { code: ["combo", "query", "text", "results", "history", "list"].map((f) => `export * from "${area}/search/${f}";`).join("") + `
  export { default as OPTIONS } from "${area}/settings"; export { savedGames } from "./features/discover-chat/lists/saved"; export { sanitizeRecent } from "./features/items/recent"; export { readDevforum } from "./features/discover-chat/search/devforum";` });
const P = { ...M, matchViewed: (raw, q) => M.matchViewed(M.sanitizeRecent(raw), q), matchBookmarks: (now, old, q) => M.matchBookmarks(M.savedGames(now, old), q) }; // the readers belong to items and discover-chat
const S = { OPTIONS: M.OPTIONS, GROUPS: ["Search"] }, D = { trimDevforum: M.readDevforum };
const t = test;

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
  assert.ok(s("me ad", "Adopt Me") > s("dopt me", "Adopt Me")); // every word starts a word: better than somewhere inside
  assert.equal(s("zzz", "Trades"), 0);
  assert.equal(s("", "Trades"), 0);
  assert.ok(s("cafe", "Café Tycoon") > 0); assert.equal(s("cafe", "Café Tycoon"), s("cafe", "Cafe Tycoon"), "accents ignored");
  assert.equal(s("TRADES", "trades"), 100, "case ignored");
  assert.equal(s("trdes", "Trades", false), 0);
  assert.ok(s("trdes", "Trades", true) > 0 && s("trdes", "Trades", true) < s("rad", "Trades"), "fuzzy only when asked, and the weakest match");
  assert.equal(s("tr", "Trades", true), s("tr", "Trades"), "fuzzy changes no better match");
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
  assert.ok(r[2].sub.startsWith("@old") && r[2].sub !== "@old", "found by a former name: said so");
  assert.deepEqual(r[0].thumb, { type: "headshot", id: 156 });
  assert.deepEqual(P.normalizeUsers(null, "x"), []); assert.deepEqual(P.normalizeUsers({ searchResults: "no" }, "x"), []);
});
t("normalizeExact: exact name scores 1000, a loose hit does not", () => {
  const raw = { data: [{ requestedUsername: "builderman", hasVerifiedBadge: true, id: 156, name: "builderman", displayName: "builderman" }] };
  const [r] = P.normalizeExact(raw, "BuilderMan");
  assert.equal(r.score, 1000); assert.ok(r.sub.startsWith("@builderman") && r.sub !== "@builderman", "said to be the exact one");
  const [former] = P.normalizeExact(raw, "builder"); assert.equal(former.score, 100); assert.notEqual(former.sub, r.sub, "found by a former name is not called exact");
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
  assert.match(r[0].sub, /273\.1K playing.*86%.*Uplift Games/);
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
    { id: 10, itemType: "Asset", name: "Sold out", creatorName: "Y", price: 0, lowestResalePrice: 0, priceStatus: "No Resellers", itemRestrictions: ["Collectible"] },
  ] };
  const r = P.normalizeItems(raw, "dom");
  assert.deepEqual(r.map((x) => x.key), ["item:21070012", "item:5", "bundle:6", "item:7", "item:10"]);
  assert.match(r[0].sub, /^Roblox.*Limited.*R\$ 618,033,988$/);
  assert.match(r[1].sub, /^Bob.*Free$/); assert.match(r[2].sub, /^Ann.*R\$ 1,500$/); assert.match(r[3].sub, /^Z.*Off sale$/); assert.match(r[4].sub, /^Y.*Limited/); assert.doesNotMatch(r[4].sub, /R\$/, "nobody sells one: no price, not R$ 0");
  assert.equal(r[2].href, "/bundles/6/Cool-Bundle"); assert.equal(r[2].thumb.type, "bundle");
  assert.equal(r[0].href, "/catalog/21070012/Dominus-Empyreus"); assert.deepEqual(r.map((x) => x.badge), ["Verified", ...Array(4).fill(undefined)]);
});
t("normalizeGroups", () => {
  const r = P.normalizeGroups({ data: [{ id: 159511, name: "Pinewood Builders", memberCount: 3201856, hasVerifiedBadge: true }, { id: 0, name: "bad" }] }, "pine");
  assert.equal(r.length, 1);
  assert.deepEqual([r[0].sub, r[0].href], ["3.2M members", "/communities/159511/Pinewood-Builders"]);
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
t("pages: the words a player types find them, also title and extra words together", () => {
  for (const [text, id] of Object.entries({ "my inventory": "inventory", "my favorites": "favorites", "my communities": "communities", community: "communities", "avatar editor": "avatar", customize: "avatar", "roxtra playtime": "rx-playtime", create: "create", developer: "create", spending: "transactions", currency: "robux", shortcut: "rx-options" }))
    assert.equal(P.matchPages(text, 1)[0]?.key, `page:${id}`, text);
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
  assert.doesNotMatch(P.matchViewed(recent, "")[1].sub, /R\$|free|\d/i, "no price known: none said");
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
  assert.ok(typed[0].score > 0 && typed[0].score < P.matchScore("adopt", "We adopt"), "below any title with a word like it");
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
  const g = P.buildGroups([R("users", "u:1", "adopt", 90), R("games", "g:1", "adopt", 90)]);
  assert.deepEqual(g.map((x) => x.id), ["games", "users"]);
});
t("Roblox's own order is kept, except an exact title jumps to the top", () => {
  const g = P.buildGroups([R("games", "g:1", "Adopt Me Pets", 90), R("games", "g:2", "Adopt Me Roleplay", 90), R("games", "g:3", "adopt me", 100)]);
  assert.deepEqual(g[0].items.map((x) => x.key), ["g:3", "g:1", "g:2"]);
  const same = P.buildGroups([R("games", "g:1", "A", 30), R("games", "g:2", "B", 90), R("games", "g:3", "C", 70)]);
  assert.deepEqual(same[0].items.map((x) => x.key), ["g:1", "g:2", "g:3"], "a higher score alone must not reorder Roblox's relevance");
});
t("local groups sort by match score", () => {
  const g = P.buildGroups([R("pages", "p:1", "x", 30), R("pages", "p:2", "y", 90), R("pages", "p:3", "z", 70)]);
  assert.deepEqual(g[0].items.map((x) => x.key), ["p:2", "p:3", "p:1"]);
});
t("caps and duplicates", () => {
  const many = Array.from({ length: 20 }, (_, i) => R("users", "u:" + i, "n" + i, 50));
  const cap = P.buildGroups(many)[0].items.length; assert.ok(cap > 1 && cap < many.length, "a group is cut");
  assert.equal(P.buildGroups(many, null, { users: 12 })[0].items.length, 12);
  const dup = P.buildGroups([R("users", "u:1", "first", 1000), R("users", "u:1", "second", 50)]);
  assert.deepEqual(dup[0].items.map((x) => x.title), ["first"], "the exact lookup wins over the same user in the search list");
});
t("frozen order keeps groups still while navigating, new groups go last", () => {
  const items = [R("users", "u:1", "a", 1000), R("games", "g:1", "b", 90), R("items", "i:1", "c", 30)];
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

// ── extra sources: ~ my experiences, / Creator Docs, ? DevForum ──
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

const uni = (o) => ({ id: 1, name: "Obby", rootPlaceId: 11, privacyType: "Public", creatorType: "User", creatorName: "me", isArchived: false, updated: "2026-12-12T12:00:00Z", ...o });
t("My experiences: request shape, merge, ranking, archived and broken rows dropped", () => {
  const u = P.myGamesUrl({ type: "User", id: 42 }, "obby tower");
  assert.ok(u.startsWith("https://apis.roblox.com/universes/v1/search?CreatorType=User&CreatorTargetId=42&") && /&PageSize=\d+&/.test(u) && /&Search=obby%20tower&/.test(u), u);
  assert.ok(/IsArchived=false/.test(u) && /SortParam=GameCreated&SortOrder=Desc/.test(u));
  assert.ok(P.myGamesUrl({ type: "Group", id: 7 }, "x").includes("CreatorType=Group&CreatorTargetId=7"));
  assert.ok(!P.myGamesUrl({ type: "User", id: 1 }, "a&b=c#d").includes("a&b=c#d"), "the typed text is encoded, it cannot add parameters");
  const mine = { data: [uni({ id: 1, rootPlaceId: 11, name: "Obby Tower", updated: "2026-12-01T00:00:00Z" }), uni({ id: 2, rootPlaceId: 12, name: "Archived Obby", isArchived: true }), uni({ id: 3, rootPlaceId: 0, name: "No place" }), uni({ id: 4, rootPlaceId: 14, name: "obby", privacyType: "Private", updated: "2026-12-14T12:00:00Z" })] };
  const grp = { data: [uni({ id: 5, rootPlaceId: 15, name: "Team Obby", creatorType: "Group", creatorName: "The Team", updated: "2026-12-15T11:00:00Z" }), uni({ id: 1, rootPlaceId: 11, name: "Obby Tower" })] };
  const out = P.normalizeMyGames([mine, grp], "obby", NOW);
  assert.deepEqual(out.map((r) => r.id), [15, 14, 11], "newest first across creators, archived / no start place dropped, duplicates removed");
  assert.match(out[0].sub, /^The Team.*1h ago$/); assert.match(out[1].sub, /^Private.*1d ago$/);
  assert.ok(/3d ago$/.test(out[2].sub) && !/Public|\bme\b/.test(out[2].sub), "(the newer copy of a duplicate wins) a user's own public experience shows no creator or privacy");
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
  assert.equal(b.keyword, "data store"); assert.ok(b.pageSize > 0); assert.equal(b.isFuzzyMatch, false); assert.equal(b.locale, "en-US");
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
  assert.match(out[0].sub, /^Engine API.*Class.*A GlobalDataStore that also supports versioning\.$/, "markdown cross-references become plain words");
  assert.match(out[1].sub, /^Open Cloud API.*Explains how to use Open Cloud\.$/);
  assert.ok(/Deprecated/.test(out[2].sub));
  assert.match(out[3].sub, /^Engine API.*Class Property/);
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

const topic = (o) => ({ id: 100, title: "DataStore limits", slug: "datastore-limits", category_id: 7, reply_count: 3, last_posted_at: "2026-12-14T12:00:00Z", has_accepted_answer: false, ...o });
t("DevForum: normalising and ranking", () => {
  const reply = D.trimDevforum({
    topics: [topic({ id: 1, title: "Datastore throttling explained", slug: "datastore-throttling", has_accepted_answer: true, reply_count: 1 }), topic({ id: 2, title: "DataStore", slug: "datastore", category_id: 9, reply_count: 0, last_posted_at: "2026-12-15T11:30:00Z" }), topic({ id: 3, title: "Weird <slug>", slug: "../../x?y" })],
    posts: [{ topic_id: 1, blurb: "Use `Class.DataStoreService` with **care**." }, { topic_id: 2, blurb: "" }],
    categories: [{ id: 7, name: "Help and Feedback" }, { id: 9, name: "Bug Reports" }],
  });
  const out = P.normalizeDevforum(reply, "datastore", NOW);
  assert.equal(out.length, 3); assert.ok(out.every((r) => r.group === "devforum" && r.kind === "post" && r.key.startsWith("post:")));
  assert.equal(out[0].href, "https://devforum.roblox.com/t/datastore-throttling/1");
  assert.match(out[0].sub, /^Help and Feedback.*Solved.*1 reply\b.*1d ago.*Use DataStoreService with care\.$/);
  assert.match(out[1].sub, /^Bug Reports.*30m ago$/); assert.doesNotMatch(out[1].sub, /repl/, "no replies: not said");
  const echo = P.normalizeDevforum({ topics: [topic({ id: 8, title: "My Tool", slug: "my-tool", category_id: 0, reply_count: 0, last_posted_at: "2026-12-15T11:59:59Z" })], posts: [{ topic_id: 8, blurb: "My Tool is a plugin that does things" }] }, "tool", NOW);
  assert.ok(/^just now.*is a plugin that does things$/.test(echo[0].sub) && !echo[0].sub.includes("My Tool"), "a snippet that starts with the title again does not repeat it");
  assert.equal(out[2].href, "https://devforum.roblox.com/t/topic/3", "an unexpected slug can never change the link's path");
  assert.equal(P.buildGroups(out)[0].items[0].title, "DataStore", "the exact title is lifted above Discourse's order");
  assert.equal(P.seeAllHref("devforum", "data store"), "https://devforum.roblox.com/search?q=data%20store");
  assert.equal(P.absoluteUrl(out[0].href), out[0].href, "an absolute link is not prefixed with www.roblox.com");
  assert.deepEqual(P.normalizeDevforum(null, "x"), []); assert.deepEqual(P.normalizeDevforum({ topics: [{ id: "1", title: "x" }] }, "x"), []);
  assert.deepEqual(P.actionsFor(out[0]).map((a) => a.id), ["open", "newtab", "copyLink"], "a forum post has no id to copy and no Creator Hub page");
});

// ── saving the history ──
const uid = 10, KEY = "roxtra.searchHistory@10", stored = async () => (await chrome.storage.local.get(KEY))[KEY]?.map((e) => e.q);
test("history: a save merges with what is stored; two tabs and a quick Enter lose nothing", async () => { // breaks if a save writes the list the window has in memory
  const many = Array.from({ length: 20 }, (_, i) => ({ q: `old ${i}`, at: 100 - i }));
  fakeChrome({ local: { [KEY]: many } }); await startWorker();
  const tab2 = await load("features/catalog-buying/search/history.ts");
  await Promise.all([M.changeHistory(uid, { add: "first" }), tab2.changeHistory(uid, { add: "second" })]);
  assert.equal((await stored()).length, 22); assert.deepEqual((await stored()).slice(0, 2).sort(), ["first", "second"]);
  await M.changeHistory(uid, { remove: "OLD 3" }); assert.equal((await stored()).length, 21);
  assert.equal(await chrome.storage.local.get("roxtra.searchHistory").then((r) => Object.keys(r).length), 0, "nothing without an account");
});
test("history: clear takes what was there when it was pressed, a list that can't be read is left alone", async () => {
  fakeChrome({ local: { [KEY]: [{ q: "later", at: 200 }, { q: "before", at: 50 }], "roxtra.searchHistory@11": [{ q: "other", at: 1 }] } }); await startWorker();
  assert.deepEqual((await M.changeHistory(uid, { clear: 100 })).map((e) => e.q), ["later"]);
  assert.equal((await chrome.storage.local.get("roxtra.searchHistory@11"))["roxtra.searchHistory@11"].length, 1, "another account's stays");
  await chrome.storage.local.set({ [KEY]: { broken: true } });
  await assert.rejects(M.changeHistory(uid, { add: "xx" })); assert.deepEqual((await chrome.storage.local.get(KEY))[KEY], { broken: true });
});
test("a search without an answer, or with a fault at Roblox, is asked once more; a 429 and a search that was left are not", async () => { // breaks if one lost answer ends in "Some results did not load"
  fakeChrome(); fakePage("https://www.roblox.com/charts");
  const go = async (text, answer, stop = new AbortController()) => {
    const { ask } = await load("features/catalog-buying/search/sources.ts"), asked = fakeRoblox((q) => answer(asked.length, stop, q));
    const out = await ask({ signal: stop.signal }, "games", P.parseQuery(text)).then((l) => l.map((x) => x.title), (e) => e.constructor.name);
    return [out, asked.length];
  };
  const good = { json: { searchResults: [{ contents: [{ contentType: "Game", rootPlaceId: 11, universeId: 99, name: "Adopt Me!" }] }] } };
  assert.deepEqual(await go("#adopt me", (n) => n === 1 ? "lost" : good), [["Adopt Me!"], 2]);
  assert.deepEqual(await go("#adopt me", () => "lost"), ["ApiError", 2], "once more, not for ever");
  assert.deepEqual(await go("#adopt me", () => ({ status: 500 })), ["ApiError", 2]);
  assert.deepEqual(await go("#adopt me", () => ({ status: 400 })), ["ApiError", 1], "a refusal is an answer");
  assert.deepEqual(await go("#adopt me", () => ({ status: 429 })), ["Limited", 1]);
  assert.equal((await go("#adopt me", (n, stop) => { stop.abort(); return "lost"; }))[1], 1, "typed on");
});
