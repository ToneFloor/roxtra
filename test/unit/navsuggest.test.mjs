// Top-bar search suggestions and banned users in People search: pure logic in src/shared/navSuggest.ts.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (file) => {
  const out = await esbuild.build({ entryPoints: [file], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
};
const N = await load("src/shared/navSuggest.ts");
const D = await load("src/shared/settingsDefaults.ts");
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { e.message = `${name}: ${e.message}`; throw e; } };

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
  const s = N.buildSections({ friends, exact, users: [user(11, 85), user(50, 40), user(99, 100), user(51, 85)], games: [game(1, 10), game(2, 90)], groups: [], items: [] });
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
t("settings: both search settings and the other new ones default on", () => {
  for (const k of ["search.navSuggest", "search.bannedUsers", "trades.native", "profile.viewOutfits"]) assert.equal(D.DEFAULTS?.[k] ?? D.default?.[k] ?? Object.values(D).find((v) => v && typeof v === "object" && k in v)?.[k], true, k);
});
console.log(`navsuggest.test: ${n} passed`);
