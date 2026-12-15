import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/home.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

const NOW = Date.UTC(2026, 11, 15, 12, 0, 0);
const ago = (ms) => new Date(NOW - ms).toISOString();
const MIN = 60_000, HOUR = 3600_000, DAY = 86400_000;

// ── last-online formatting ──
assert.equal(m.formatLastOnline(ago(10_000), NOW), "just now");
assert.equal(m.formatLastOnline(ago(59 * 1000), NOW), "just now");
assert.equal(m.formatLastOnline(ago(60 * 1000), NOW), "1m ago", "boundary: exactly a minute");
assert.equal(m.formatLastOnline(ago(59 * MIN), NOW), "59m ago");
assert.equal(m.formatLastOnline(ago(HOUR), NOW), "1h ago");
assert.equal(m.formatLastOnline(ago(23 * HOUR + 59 * MIN), NOW), "23h ago");
assert.equal(m.formatLastOnline(ago(DAY), NOW), "1d ago");
assert.equal(m.formatLastOnline(ago(13 * DAY), NOW), "13d ago");
assert.equal(m.formatLastOnline(ago(14 * DAY), NOW), "2w ago");
assert.equal(m.formatLastOnline(ago(59 * DAY), NOW), "8w ago");
assert.equal(m.formatLastOnline(ago(60 * DAY), NOW), "2mo ago");
assert.equal(m.formatLastOnline(ago(364 * DAY), NOW), "12mo ago");
assert.equal(m.formatLastOnline(ago(365 * DAY), NOW), "1y ago");
assert.equal(m.formatLastOnline(ago(800 * DAY), NOW), "2y ago");
// failing-case guards: bad data must never become a bogus "2026 years ago" or NaN text
assert.equal(m.formatLastOnline("0001-01-01T00:00:00Z", NOW), "", "Roblox 'never' (year 1) is unknown, not 2025y ago");
assert.equal(m.formatLastOnline("1970-01-01T00:00:00Z", NOW), "", "pre-Roblox date is unknown");
assert.equal(m.formatLastOnline("not a date", NOW), "");
assert.equal(m.formatLastOnline("", NOW), "");
assert.equal(m.formatLastOnline(null, NOW), "");
assert.equal(m.formatLastOnline(undefined, NOW), "");
assert.equal(m.formatLastOnline(12345, NOW), "", "non-string is unknown");
assert.equal(m.formatLastOnline(new Date(NOW + 5 * MIN).toISOString(), NOW), "just now", "a clock slightly ahead never gives a negative age");

// ── presence normalising ──
const raw = (o) => ({ userId: 5, userPresenceType: 2, lastLocation: " Adopt Me! ", placeId: 11, rootPlaceId: 10, universeId: 99, gameId: "8e1b3a4c-1111-4222-8333-944455556666", lastOnline: ago(MIN), ...o });
let p = m.normalizePresence(raw());
assert.deepEqual([p.kind, p.location, p.placeId, p.rootPlaceId, p.universeId], ["ingame", "Adopt Me!", 11, 10, 99]);
assert.equal(m.normalizePresence(raw({ userPresenceType: 3 })).kind, "studio");
assert.equal(m.normalizePresence(raw({ userPresenceType: 1, lastLocation: "Website" })).location, "", "Website is not a game name");
assert.equal(m.normalizePresence(raw({ userPresenceType: 0 })).kind, "offline");
assert.equal(m.normalizePresence(raw({ userPresenceType: 4 })).kind, "offline", "invisible shows as offline");
assert.equal(m.normalizePresence(raw({ userId: 0 })), null);
assert.equal(m.normalizePresence(raw({ userId: "x" })), null);
assert.equal(m.normalizePresence({ userId: 5 }), null, "no type = malformed");
assert.equal(m.normalizePresence(null), null);
assert.equal(m.normalizePresence(raw({ placeId: null, gameId: null })).placeId, 0, "hidden place becomes 0");
const pm = m.presenceMap([{ userPresences: [raw({ userId: 1 }), { junk: true }, raw({ userId: 2, userPresenceType: 0 })] }, null, { userPresences: "x" }, { userPresences: [raw({ userId: 3 })] }]);
assert.deepEqual([...pm.keys()], [1, 2, 3], "a malformed row or reply never hides the others");

// ── status text ──
assert.deepEqual(m.statusLine(m.normalizePresence(raw()), NOW), { kind: "ingame", text: "Playing Adopt Me!" });
assert.deepEqual(m.statusLine(m.normalizePresence(raw({ lastLocation: "" })), NOW), { kind: "ingame", text: "In a game" });
assert.deepEqual(m.statusLine(m.normalizePresence(raw({ userPresenceType: 3, lastLocation: "My Place" })), NOW), { kind: "studio", text: "In Studio: My Place" });
assert.deepEqual(m.statusLine(m.normalizePresence(raw({ userPresenceType: 1 })), NOW), { kind: "online", text: "Online" });
assert.deepEqual(m.statusLine(m.normalizePresence(raw({ userPresenceType: 0, lastOnline: ago(3 * HOUR) })), NOW), { kind: "offline", text: "Last online 3h ago" });
assert.deepEqual(m.statusLine(m.normalizePresence(raw({ userPresenceType: 0, lastOnline: "0001-01-01T00:00:00Z" })), NOW), { kind: "offline", text: "Offline" }, "unknown last-online falls back to plain Offline");
assert.deepEqual(m.statusLine(undefined, NOW), { kind: "unknown", text: "" });

// ── join link: only when Roblox exposes the server ──
const JOB = "8e1b3a4c-1111-4222-8333-944455556666";
assert.equal(m.joinLink(m.normalizePresence(raw())), `roblox://experiences/start?placeId=11&gameInstanceId=${JOB}`);
assert.equal(m.joinLink(m.normalizePresence(raw({ gameId: null }))), null, "no server id -> no join link");
assert.equal(m.joinLink(m.normalizePresence(raw({ gameId: "" }))), null);
assert.equal(m.joinLink(m.normalizePresence(raw({ placeId: null }))), null, "no place id -> no join link");
assert.equal(m.joinLink(m.normalizePresence(raw({ gameId: "x&placeId=1" }))), null, "a malformed server id never reaches the URL");
assert.equal(m.joinLink(m.normalizePresence(raw({ gameId: JOB + "&evil=1" }))), null);
assert.equal(m.joinLink(m.normalizePresence(raw({ userPresenceType: 3 }))), null, "Studio is not joinable");
assert.equal(m.joinLink(m.normalizePresence(raw({ userPresenceType: 1 }))), null);
assert.equal(m.joinLink(m.normalizePresence(raw({ gameId: JOB.toUpperCase() }))), `roblox://experiences/start?placeId=11&gameInstanceId=${JOB}`, "uppercase ids are lower-cased");

// ── who's playing what: grouping ──
const F = (id, name, dn) => ({ id, name, displayName: dn ?? name });
const friends = [F(1, "zed"), F(2, "amy", "Amy"), F(3, "bo"), F(4, "cy"), F(5, "dee"), F(6, "eve"), F(7, "fay"), F(8, "gus")];
const P = (userId, o) => [userId, m.normalizePresence(raw({ userId, ...o }))];
const presence = new Map([
  P(1, { universeId: 99, placeId: 11, rootPlaceId: 10, lastLocation: "Adopt Me!" }),
  P(2, { universeId: 99, placeId: 12, rootPlaceId: 10, lastLocation: "Adopt Me!", gameId: null }), // same game, hidden server
  P(3, { universeId: 55, placeId: 21, rootPlaceId: 20, lastLocation: "Blox" }),
  P(4, { userPresenceType: 3, universeId: 55, lastLocation: "Blox" }), // Studio: must NOT count as playing
  P(5, { userPresenceType: 1 }),
  P(6, { userPresenceType: 0 }),
  P(7, { universeId: 55, placeId: 22, rootPlaceId: 20, lastLocation: "Blox" }),
  // friend 8 has no presence row at all
]);
const g = m.groupPlaying(friends, presence);
assert.equal(g.length, 2, "two games");
assert.deepEqual(g.map((x) => [x.name, x.friends.length]), [["Adopt Me!", 2], ["Blox", 2]].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), "bigger group first, tie by name");
const adopt = g.find((x) => x.name === "Adopt Me!");
assert.deepEqual(adopt.friends.map((f) => f.id), [2, 1], "sorted by display name (Amy before zed)");
assert.equal(adopt.gameUrl, "/games/10", "links the root place");
assert.equal(adopt.friends.find((f) => f.id === 2).join, null, "friend with a hidden server gets no Join");
assert.ok(adopt.friends.find((f) => f.id === 1).join.startsWith("roblox://experiences/start?placeId=11&gameInstanceId="));
const blox = g.find((x) => x.name === "Blox");
assert.deepEqual(blox.friends.map((f) => f.id).sort(), [3, 7], "Studio friend 4 excluded");
assert.equal(g.reduce((a, x) => a + x.friends.length, 0), 4, "online, offline, studio and unknown friends are never listed as playing");
assert.deepEqual(m.groupPlaying(friends, new Map()), [], "no presence -> no groups");
// grouping falls back when Roblox hides the universe
const hidden = m.groupPlaying([F(1, "a"), F(2, "b")], new Map([P(1, { universeId: null, placeId: 7, rootPlaceId: 7 }), P(2, { universeId: null, placeId: 7, rootPlaceId: 7 })]));
assert.equal(hidden.length, 1, "same root place groups together without a universe id");
const noIds = m.groupPlaying([F(1, "a"), F(2, "b")], new Map([P(1, { universeId: null, placeId: null, rootPlaceId: null, gameId: null, lastLocation: "Mystery" }), P(2, { universeId: null, placeId: null, rootPlaceId: null, gameId: null, lastLocation: "mystery" })]));
assert.equal(noIds.length, 1, "falls back to the game name");
assert.equal(noIds[0].gameUrl, null, "no place id -> no link to invent");

// ── user id from a tile link ──
assert.equal(m.userIdFromHref("https://www.roblox.com/users/12345/profile"), 12345);
assert.equal(m.userIdFromHref("/users/9/profile?x=1"), 9);
assert.equal(m.userIdFromHref("/users/abc/profile"), null);
assert.equal(m.userIdFromHref("/catalog/12345"), null);
assert.equal(m.userIdFromHref("/users/0/profile"), null);

// ── pins ──
assert.deepEqual(m.normalizePins([3, "4", 3, -1, "x", 0, 5.5]), [3, 4], "dedupe, positive integers only");
assert.deepEqual(m.normalizePins(null), []);
assert.deepEqual(m.togglePinned([1, 2], 3), [1, 2, 3]);
assert.deepEqual(m.togglePinned([1, 2, 3], 2), [1, 3]);
assert.equal(m.pinOrder([10, 20], 10), -2);
assert.equal(m.pinOrder([10, 20], 20), -1);
assert.equal(m.pinOrder([10, 20], 99), 0);
assert.ok(m.pinOrder([10, 20], 10) < m.pinOrder([10, 20], 20) && m.pinOrder([10, 20], 20) < m.pinOrder([10, 20], 99), "pinned in pin order, then everyone else");

// ── privacy ──
const res = {
  whoCanJoinMeInExperiences: { currentValue: "Friends", options: ["All", "Followers", "Following", "Friends", "TrustedFriends", "NoOne"].map((v) => ({ option: { optionValue: v } })) },
  whoCanSeeMyOnlineStatus: { currentValue: "AllUsers", options: ["AllUsers", "FriendsFollowingAndFollowers", "FriendsAndFollowing", "Friends", "TrustedFriends", "NoOne"].map((v) => ({ option: { optionValue: v } })) },
};
const all = m.parsePrivacy(res);
assert.deepEqual(all.map((s) => [s.key, s.current, s.options.length]), [["whoCanJoinMeInExperiences", "Friends", 6], ["whoCanSeeMyOnlineStatus", "AllUsers", 6]]);
assert.deepEqual(m.parsePrivacy({}), [], "missing settings are left out");
assert.deepEqual(m.parsePrivacy({ whoCanJoinMeInExperiences: { currentValue: "Friends", options: [] } }), [], "no options -> not offered");
assert.deepEqual(m.parsePrivacy({ whoCanJoinMeInExperiences: { currentValue: "", options: [{ option: { optionValue: "All" } }] } }), []);
assert.deepEqual(m.parsePrivacy(null), []);
const join = all[0], online = all[1];
// join can't be wider than online
const onlineFriends = { ...online, current: "Friends" };
assert.deepEqual(m.selectable(join, onlineFriends).map((o) => o.value), ["Friends", "TrustedFriends", "NoOne"], "online=Friends: join All/Followers/Following hidden");
assert.deepEqual(m.selectable(join, { ...online, current: "FriendsAndFollowing" }).map((o) => o.value), ["Following", "Friends", "TrustedFriends", "NoOne"]);
assert.deepEqual(m.selectable(join, { ...online, current: "NoOne" }).map((o) => o.value), ["NoOne"]);
assert.equal(m.selectable(join, online).length, 6, "online=everyone: any join option");
assert.equal(m.selectable(online, join).length, 6, "online options are never limited by join");
assert.equal(m.selectable(join, undefined).length, 6);
// planning: exact, confirmable changes
assert.deepEqual(m.planPrivacy("whoCanJoinMeInExperiences", "NoOne", all), [{ key: "whoCanJoinMeInExperiences", from: "Friends", to: "NoOne" }]);
assert.deepEqual(m.planPrivacy("whoCanJoinMeInExperiences", "Friends", all), [], "no-op when unchanged");
assert.deepEqual(m.planPrivacy("whoCanJoinMeInExperiences", "Bogus", all), [], "an option Roblox did not offer is never sent");
assert.deepEqual(m.planPrivacy("nonsense", "NoOne", all), []);
assert.deepEqual(m.planPrivacy("whoCanSeeMyOnlineStatus", "FriendsAndFollowing", all), [{ key: "whoCanSeeMyOnlineStatus", from: "AllUsers", to: "FriendsAndFollowing" }], "join (Friends) is already narrower: no cascade");
const cascade = m.planPrivacy("whoCanSeeMyOnlineStatus", "NoOne", all);
assert.deepEqual(cascade, [
  { key: "whoCanJoinMeInExperiences", from: "Friends", to: "NoOne" },
  { key: "whoCanSeeMyOnlineStatus", from: "AllUsers", to: "NoOne" },
], "narrowing online below join narrows join too, join first");
assert.equal(cascade.length, 2, "both changes are listed, never silent");
const wideJoin = [{ ...join, current: "All" }, online];
assert.deepEqual(m.planPrivacy("whoCanSeeMyOnlineStatus", "Friends", wideJoin).map((c) => [c.key, c.to]), [["whoCanJoinMeInExperiences", "Friends"], ["whoCanSeeMyOnlineStatus", "Friends"]]);
assert.equal(m.privacyLabel("TrustedFriends"), "Trusted friends");
assert.equal(m.privacyLabel("SomethingNew"), "Something New", "unknown values still read fine");

// ── playtime summary ──
const days = { "2026-12-15": { 100: 30, 200: 20, "-1": 5 }, "2026-12-10": { 100: 60 }, "2026-11-20": { 300: 120 }, "2025-01-01": { 100: 1 } };
const sum = m.playtimeSummary(days, "2026-12-15");
assert.equal(sum.today, 55);
assert.equal(sum.week, 115, "7 days = Dec 9..15");
assert.equal(sum.month, 115 + 120);
assert.deepEqual(sum.top.map((t) => t.u), ["300", "100", "200"].sort((a, b) => ({ 300: 120, 100: 90, 200: 20 }[b] - { 300: 120, 100: 90, 200: 20 }[a])), "top games by minutes, folded OTHER bucket excluded");
assert.ok(!sum.top.some((t) => t.u === "-1"));
assert.equal(m.playtimeSummary({}, "2026-12-15"), null, "no data -> strip hidden");
assert.equal(m.playtimeSummary({ "2026-12-15": {} }, "2026-12-15"), null);
assert.equal(m.playtimeSummary({ "2020-01-01": { 1: 50 } }, "2026-12-15"), null, "data older than the window -> hidden");
assert.equal(m.playtimeSummary(days, "2026-12-15", 1).top.length, 1);

// ── developer games ──
const dev = m.normalizeDevGames([
  { id: 1, name: " Old ", rootPlace: { id: 11 }, placeVisits: 1500, updated: "2024-01-01T00:00:00Z" },
  { id: 2, name: "New", rootPlace: { id: 22 }, placeVisits: 2_500_000, updated: "2026-06-01T00:00:00Z" },
  { id: 2, name: "Dupe", rootPlace: { id: 22 }, updated: "2026-07-01T00:00:00Z" },
  { id: 0, name: "Bad id" }, { id: 3, name: "" }, null, "x",
]);
assert.deepEqual(dev.map((d) => d.name), ["New", "Old"], "newest update first, duplicates and bad rows dropped");
assert.equal(dev[1].placeId, 11);
assert.deepEqual(m.normalizeDevGames("nope"), []);
assert.equal(m.compact(999), "999");
assert.equal(m.compact(1500), "1.5K");
assert.equal(m.compact(1000), "1K");
assert.equal(m.compact(2_500_000), "2.5M");
assert.equal(m.compact(999_999), "999.9K", "never rounds up to 1000K");
assert.equal(m.compact(3_000_000_000), "3B");
assert.deepEqual(m.chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);

console.log("home unit tests passed");
