import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/profileextras.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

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
assert.equal(ins.accountCreated, 1300000000_000);
assert.deepEqual(ins.playedTogether, { have: true, universeId: 555 });
assert.equal(m.parseInsights(resp, 12345).friendsSince, null, "unknown user -> empty");
assert.deepEqual(m.parseInsights(null, 42), m.EMPTY_INSIGHTS);
assert.deepEqual(m.parseInsights({ userInsights: "x" }, 42).mutual, []);
assert.equal(m.parseInsights({ userInsights: [{ targetUser: 42, profileInsights: [{ insightCase: 4, friendshipAgeInsight: { friendsSinceDateTime: { seconds: 0 } } }] }] }, 42).friendsSince, null, "0 seconds is not a date; numeric targetUser matches");
assert.deepEqual(m.insightsBody([1, 2], "tc_info_boost"), { userIds: ["1", "2"], rankingStrategy: "tc_info_boost" });

// ── notes ──
assert.equal(m.normalizeNote("  hi\r\nthere  "), "hi\nthere");
assert.equal(m.normalizeNote("x".repeat(400)).length, m.MAX_NOTE);
assert.equal(m.normalizeNote(5), "");
const n1 = m.withNote({}, 1, "friend of bob");
const n2 = m.withNote(n1, 2, "other");
assert.deepEqual(n2, { 1: "friend of bob", 2: "other" });
assert.deepEqual(n1, { 1: "friend of bob" }, "input not mutated");
assert.deepEqual(m.withNote(n2, 1, "   "), { 2: "other" }, "empty note deletes only that user");
assert.deepEqual(m.normalizeNotes({ 5: "ok", abc: "bad key", 6: "", 7: 9 }), { 5: "ok" });
assert.deepEqual(m.normalizeNotes([1, 2]), {});

// ── social links ──
const sl = m.parseSocialLinks({ components: { About: { socialLinks: {
  youtube: { url: "https://youtube.com/@a", target: "@a" },
  discord: { url: "javascript:alert(1)", target: "evil" },
  twitch: { url: "not a url", target: "t" },
  x: { url: "https://x.com/a", target: "" },
  twitter: { url: "https://x.com/a", target: "dup" },
  facebook: { target: "nourl" },
  other: { url: "https://example.com", target: "unknown type" },
} } } });
assert.deepEqual(sl.map((l) => l.type), ["x", "youtube"], "order fixed, js:/invalid/dup/unknown dropped");
assert.equal(sl[0].text, "X", "falls back to the label when no target text");
assert.equal(sl[1].text, "@a");
assert.deepEqual(m.parseSocialLinks({ components: {} }), []);
assert.deepEqual(m.parseSocialLinks(undefined), []);

// ── creator stats ──
assert.deepEqual(m.aggregateGames([{ playing: 10, visits: 1000 }, { playing: "5", visits: 20 }, { playing: -3, visits: "x" }, {}]), { count: 4, playing: 15, visits: 1020 });
assert.deepEqual(m.aggregateGames([]), { count: 0, playing: 0, visits: 0 });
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
assert.equal(m.compact(-5), "0"); assert.equal(m.compact(NaN), "0");
const D = 86_400_000, now = 10_000 * D;
assert.equal(m.spanLabel(now - 12 * D, now), "12d");
assert.equal(m.spanLabel(now - 95 * D, now), "3m 5d");
assert.equal(m.spanLabel(now - (365 * 3 + 65) * D, now), "3y 2m");
assert.equal(m.spanLabel(now - 365 * D, now), "1y");
assert.equal(m.spanLabel(now, now), "today");
assert.equal(m.spanLabel(now + D, now), "", "future date -> blank, never negative");
console.log("profileextras: ok");
