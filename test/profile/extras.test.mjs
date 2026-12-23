// What the profile header, the About dialog and the community tiles read. The checks of 0.8.0's test/unit/profileextras.test.mjs and of a second one; `m` and `P` only give the new functions their old names. A line with "was:" changed: see profile.md.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, load } from "../kit.mjs";
const n = await load("", { code: `export * from "./features/profile/parse.shared"; export * from "./features/profile/flag"; export * from "./features/profile/span"; export * from "./features/profile/insights.shared"; export * from "./features/profile/aboutParse"; export { readNote, saveNote } from "./features/profile/note"; export { outfitIn } from "./features/profile/inventoryBox.shared";` });
const m = { ...n, normalizeNote: n.cleanNote, normalizeNotes: n.parseNotes, aggregateGames: (data) => n.parseGameStats({ data }), ownedCommunities: (data, uid) => n.parseOwned({ data }, uid), spanLabel: n.span };
const P = { parseSocialLinks: n.parseSocial, parseFollowsYou: n.parseFollows, parseVerification: n.parseVerified, roleNames: n.parseRoles, communityIdFromHref: n.communityId };

test("0.8.0's checks: insights, notes, creator stats, words", () => {
// ── insights ──
const resp = { userInsights: [
  { targetUser: "999", profileInsights: [{ insightCase: 4, friendshipAgeInsight: { friendsSinceDateTime: { seconds: 1 } } }] }, // someone else's
  { targetUser: "42", profileInsights: [
    { insightCase: 1, mutualFriendInsight: { mutualFriends: { 7: { username: "amy", displayName: "Amy" }, 8: { username: "bo" }, nope: { username: "x" }, 0: { username: "zero" } } } },
    { insightCase: 4, friendshipAgeInsight: { friendsSinceDateTime: { seconds: 1600000000 } } },
    { insightCase: 5, userAgeVerifiedInsight: { verifiedAgeBandLabel: "18+" } },
    { insightCase: 6, accountCreationDateInsight: { accountCreatedDateTime: { seconds: 1300000000 } } },
    { insightCase: 8, playedTogetherInsight: { havePlayedTogether: true, mostFrequentUniverseId: 555 } },
    "garbage", { insightCase: 99 },
  ] },
] };
const ins = m.parseInsights(resp, 42);
assert.deepEqual(ins.mutual, [{ id: 7, name: "Amy" }, { id: 8, name: "bo" }], "display name preferred, bad ids dropped");
assert.equal(ins.friendsSince, 1600000000_000, "uses the right user's entry, seconds -> ms");
assert.equal(ins.ageBand, "18+");
// accountCreated is gone: the joined date comes from the users answer, which is there for everybody
assert.equal(ins.playedTogether, 555); // was: { have, universeId }
assert.equal(m.parseInsights(resp, 12345).friendsSince, null, "unknown user -> empty");
for (const bad of [null, { userInsights: "x" }]) assert.throws(() => m.parseInsights(bad, 42)); // was: empty. Unreadable is not "no mutual friends"
assert.equal(m.parseInsights({ userInsights: [{ targetUser: 42, profileInsights: [{ insightCase: 4, friendshipAgeInsight: { friendsSinceDateTime: { seconds: 0 } } }] }] }, 42).friendsSince, null, "0 seconds is not a date; numeric targetUser matches");

// ── notes ──
assert.equal(m.normalizeNote("  hi\r\nthere  "), "hi\nthere");
assert.equal(m.normalizeNote("x".repeat(700)).length, 500); assert.equal(m.MAX_NOTE, 500);
assert.equal(m.normalizeNote(5), "");
const n1 = m.withNote({}, 1, "friend of bob");
const n2 = m.withNote(n1, 2, "other");
assert.deepEqual(n2, { 1: "friend of bob", 2: "other" });
assert.deepEqual(n1, { 1: "friend of bob" }, "input not mutated");
assert.deepEqual(m.withNote(n2, 1, "   "), { 2: "other" }, "empty note deletes only that user");
assert.deepEqual(m.normalizeNotes({ 5: "ok", abc: "bad key", 6: "", 7: 9 }), { 5: "ok" });
assert.deepEqual(m.normalizeNotes([1, 2]), {});

// ── creator stats ──
assert.deepEqual(m.aggregateGames([{ playing: 10, visits: 1000 }, { playing: "5", visits: 20 }, { playing: -3, visits: "x" }, {}]), { playing: 15, visits: 1020 });
assert.deepEqual(m.aggregateGames([]), { playing: 0, visits: 0 });
const mem = [
  { group: { id: 1, memberCount: 100, owner: { userId: 42 } }, role: { rank: 10 } },   // owner by owner.userId
  { group: { id: 2, memberCount: 50, owner: { userId: 9 } }, role: { rank: 255 } },    // owner by rank
  { group: { id: 3, memberCount: 7000, owner: { userId: 9 } }, role: { rank: 254 } },  // just a high rank: NOT owned
  { group: { id: 1, memberCount: 100, owner: { userId: 42 } }, role: { rank: 255 } },  // duplicate
  { group: { id: 4, memberCount: 5, owner: null }, role: { rank: 255 } },
];
assert.deepEqual(m.ownedCommunities(mem, 42), { count: 3, members: 155 });
assert.deepEqual(m.ownedCommunities([], 42), { count: 0, members: 0 });

// ── formatting ──
assert.equal(m.compact(0), "0"); assert.equal(m.compact(999), "999");
assert.equal(m.compact(1000), "1K"); assert.equal(m.compact(1234), "1.2K");
assert.equal(m.compact(999_999), "1M", "no '1000K'");
assert.equal(m.compact(5_600_000), "5.6M"); assert.equal(m.compact(2_000_000_000), "2B");
assert.equal(m.compact(999_999_999), "1B");
assert.equal(m.compact(1_249_999), "1.2M", "rounded once"); assert.equal(m.compact(12_349_999), "12.3M");
assert.equal(m.compact(-5), "0"); assert.equal(m.compact(NaN), "0");
const D = 86_400_000, now = 10_000 * D;
assert.equal(m.spanLabel(now - 12 * D, now), "12d");
assert.equal(m.spanLabel(now - 95 * D, now), "3m 5d");
assert.equal(m.spanLabel(now - (365 * 3 + 65) * D, now), "3y 2m");
assert.equal(m.spanLabel(now - 365 * D, now), "1y");
assert.equal(m.spanLabel(now, now), "today");
assert.equal(m.spanLabel(now + D, now), "", "future date -> blank, never negative");
});

test("parseSocialLinks: known platforms first, http(s) only, each URL once, label from target", () => {
  const links = P.parseSocialLinks({ components: { About: { socialLinks: {
    discord: { url: "https://discord.gg/abc", target: "My server" },
    youtube: { url: "https://www.youtube.com/@me", target: "" },
    evil: { url: "javascript:alert(1)", target: "x" },
    twitch: { url: "https://twitch.tv/me", target: "me" },
    dup: { url: "https://twitch.tv/me", target: "again" },
    creds: { url: "https://user:pw@example.com/", target: "c" },
    other: { url: "https://example.com/page", target: "" },
    bad: { url: "not a url" },
  } } } });
  assert.deepEqual(links.map((l) => new URL(l.url).hostname), ["www.youtube.com", "twitch.tv", "discord.gg", "example.com"]); // was: l.type, a field nobody showed
  assert.equal(links[0].label, "YouTube"); // empty target -> platform name
  assert.equal(links[1].label, "me");
  assert.equal(links[2].icon, "icon-regular-discord");
  assert.equal(links[3].label, "example.com"); // unknown platform -> host name, no icon
  assert.equal(links[3].icon, "");
});

test("parseSocialLinks: missing or odd shapes give no links", () => {
  for (const v of [null, {}, { components: {} }, { components: { About: {} } }, { components: { About: { socialLinks: [] } } }, "x"]) assert.deepEqual(P.parseSocialLinks(v), []);
  const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, { url: `https://example.com/${i}` }]));
  assert.equal(P.parseSocialLinks({ components: { About: { socialLinks: many } } }).length, 10);
});

test("parseFollowsYou reads isFollowed for that user only", () => {
  assert.equal(P.parseFollowsYou({ followings: [{ userId: 42, isFollowing: false, isFollowed: true }] }, 42), true);
  assert.equal(P.parseFollowsYou({ followings: [{ userId: 42, isFollowing: true, isFollowed: false }] }, 42), false);
  assert.equal(P.parseFollowsYou({ followings: [{ userId: 7, isFollowed: true }] }, 42), null);
  assert.throws(() => P.parseFollowsYou({}, 42)); // was: null. An answer without the list is unreadable, not "does not say"; both show nothing
  assert.equal(P.parseFollowsYou({ followings: [{ userId: 42 }] }, 42), null);
});

test("parseVerification", () => {
  assert.equal(P.parseVerification({ data: [{ userId: 42, isVerified: true }] }, 42), true);
  assert.equal(P.parseVerification({ data: [{ userId: 42, isVerified: false }] }, 42), false);
  assert.equal(P.parseVerification({ data: [{ userId: 9, isVerified: true }] }, 42), null);
  assert.equal(P.parseVerification({ data: [] }, 42), null);
  assert.throws(() => P.parseVerification(null, 42)); // was: null, see above
});

test("roleNames + communityIdFromHref", () => {
  const m = P.roleNames({ data: [
    { group: { id: 1 }, role: { name: " Owner " } }, { group: { id: 2 }, role: { name: "" } }, { group: { id: -3 }, role: { name: "x" } },
    { group: { id: 1 }, role: { name: "dup" } }, { role: { name: "no group" } },
  ] });
  assert.deepEqual([...m], [[1, "Owner"]]);
  assert.equal(P.communityIdFromHref("/communities/123/My-Group"), 123);
  assert.equal(P.communityIdFromHref("https://www.roblox.com/groups/55"), 55);
  assert.equal(P.communityIdFromHref("/de/communities/9?x=1"), 9);
  assert.equal(P.communityIdFromHref("/pt-br/communities/9#a"), 9);
  assert.equal(P.communityIdFromHref("https://evil.example/communities/9"), null);
  assert.equal(P.communityIdFromHref("/communities/abc"), null);
  assert.equal(P.communityIdFromHref(null), null);
});

test("two notes saved at the same moment are both kept, and nobody else's is lost", async () => {
  const d = fakeChrome({ local: { "roxtra.profile.notes@5": { 1: "old" }, "rx.us.mig.pn": { to: 5, at: 1 } } }).storage.local.data;
  await Promise.all([n.saveNote(5, 2, "two", ""), n.saveNote(5, 3, "three", "")]);
  assert.deepEqual(d["roxtra.profile.notes@5"], { 1: "old", 2: "two", 3: "three" });
  await n.saveNote(5, 2, "  ", "two"); assert.deepEqual(d["roxtra.profile.notes@5"], { 1: "old", 3: "three" });
  assert.equal(await n.readNote(5, 3), "three"); assert.equal(await n.readNote(6, 3), "", "another account sees nothing");
});
test("saving one note leaves the others exactly as stored, also what this version can't read", async () => {
  const others = { 2: { text: "newer form" }, 3: "x".repeat(600) }, d = fakeChrome({ local: { "roxtra.profile.notes@5": { ...others, 4: "mine" }, "rx.us.mig.pn": { to: 5, at: 1 } } }).storage.local.data;
  await n.saveNote(5, 9, "new", ""); await n.saveNote(5, 4, "", "mine");
  assert.deepEqual(d["roxtra.profile.notes@5"], { ...others, 9: "new" });
});
test("a note another tab stored since the box was opened is never written over (breaks if a save doesn't look, or looks before its turn)", async () => {
  const key = "roxtra.profile.notes@5", d = fakeChrome({ local: { [key]: { 7: "X", 8: "other" }, "rx.us.mig.pn": { to: 5, at: 1 } } }).storage.local.data, N = await load("features/profile/note.ts"), newer = (note) => (e) => e instanceof N.Newer && e.note === note;
  const both = await Promise.allSettled([N.saveNote(5, 7, "B", "X"), N.saveNote(5, 7, "A", "X")]); assert.deepEqual([both.map((r) => r.status), d[key]], [["fulfilled", "rejected"], { 7: "B", 8: "other" }], "two at the same moment"); assert.ok(newer("B")(both[1].reason));
  await assert.rejects(N.saveNote(5, 7, "", "X"), newer("B"), "nor removed"); assert.equal(d[key][7], "B");
  await N.saveNote(5, 7, " B ", "X"); assert.equal(d[key][7], "B", "the same text is no conflict");
  await N.saveNote(5, 7, "A", "B"); assert.equal(d[key][7], "A", "typed over the newer one");
  await N.saveNote(5, 7, "", "A"); await assert.rejects(N.saveNote(5, 7, "C", "A"), newer("")); assert.deepEqual(d[key], { 8: "other" }, "removed elsewhere is a change too");
});
test("texts that could not be saved: none is replaced silently, and none goes back into the box once something newer was there", async () => {
  const store = async (words) => { await chrome.storage.local.set({ "roxtra.profile.notes@5": words ? { 7: words } : {} }); };
  const fresh = async () => { fakeChrome(); return load("features/profile/note.ts"); }, words = (k) => [k.draft, k.offers.map((o) => o.typed)];
  let N = await fresh();
  N.keep(5, 7, "A", "X"); assert.deepEqual(words(N.keptFor(5, 8, "X")), [undefined, []], "another player"); assert.deepEqual(words(N.keptFor(6, 7, "X")), [undefined, []], "another account");
  assert.deepEqual(words(N.keptFor(5, 7, "X")), ["A", []], "nothing changed: back in the box"); assert.deepEqual(words(N.keptFor(5, 7, "X")), [undefined, []], "the box has it now");
  // A fails, B is stored elsewhere, C fails too
  N.keep(5, 7, "A", "X"); assert.deepEqual(words(N.keptFor(5, 7, "B")), [undefined, ["A"]]);
  N.keep(5, 7, "C", "B"); const both = N.keptFor(5, 7, "B"); assert.deepEqual(words(both), [undefined, ["A", "C"]], "oldest first");
  N.drop(both.offers[0]); assert.deepEqual(words(N.keptFor(5, 7, "B")), [undefined, ["C"]], "taking one leaves the other an offer");
  // B was seen here, then the note is X again
  N = await fresh(); N.keep(5, 7, "A", "X"); N.keptFor(5, 7, "B"); assert.deepEqual(words(N.keptFor(5, 7, "X")), [undefined, ["A"]]);
  // B came and went in another tab, never seen here
  N = await fresh(); N.keep(5, 7, "A", "X"); await store("B"); await store("X"); assert.deepEqual(words(N.keptFor(5, 7, "X")), [undefined, ["A"]]);
  // somebody else's note changed
  N = await fresh(); N.keep(5, 7, "A", "X"); await chrome.storage.local.set({ "roxtra.profile.notes@5": { 7: "X", 8: "new" } }); assert.deepEqual(words(N.keptFor(5, 7, "X")), ["A", []]);
  // removing it failed: always asked, an empty box would say nothing
  N = await fresh(); N.keep(5, 7, "", "X"); assert.deepEqual(words(N.keptFor(5, 7, "X")), [undefined, [""]]);
});
test("a note that can't be saved says so, and what is stored stays", async () => {
  const c = fakeChrome({ local: { "roxtra.profile.notes@5": "broken", "rx.us.mig.pn": { to: 5, at: 1 } } });
  await assert.rejects(n.saveNote(5, 2, "two", "")); assert.equal(c.storage.local.data["roxtra.profile.notes@5"], "broken");
  c.storage.local.data["roxtra.profile.notes@5"] = { 1: "old" }; c.storage.local.set = async () => { throw new Error("full"); };
  await assert.rejects(n.saveNote(5, 2, "two", ""));
});
test("links to outfits", () => {
  assert.deepEqual([n.outfitIn("#rx-outfits"), n.outfitIn("#rx-outfit-12"), n.outfitIn("#rx-outfit-x"), n.outfitIn("")], [{ outfit: null }, { outfit: 12 }, null, null]);
});
