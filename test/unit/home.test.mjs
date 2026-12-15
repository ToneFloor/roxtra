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

{ // ── J10/J11 (own scope: short names) ──
// ── J10 subplace presence ──
const P = (o) => m.normalizePresence(raw(o));
assert.equal(m.subplaceId(P({ placeId: 11, rootPlaceId: 10 })), 11, "place differs from root: subplace");
assert.equal(m.subplaceId(P({ placeId: 10, rootPlaceId: 10 })), 0, "place equals root: not a subplace");
assert.equal(m.subplaceId(P({ placeId: 11, rootPlaceId: null })), 0, "root unknown: cannot tell, no lookup");
assert.equal(m.subplaceId(P({ placeId: null, rootPlaceId: 10 })), 0, "place hidden: no lookup");
assert.equal(m.subplaceId(P({ userPresenceType: 3, placeId: 11, rootPlaceId: 10 })), 0, "Studio is never a subplace");
assert.equal(m.subplaceId(P({ userPresenceType: 1, placeId: 11, rootPlaceId: 10 })), 0);
assert.equal(m.subplaceId(undefined), 0);
const pm = m.presenceMap([{ userPresences: [raw({ userId: 1, placeId: 11, rootPlaceId: 10 }), raw({ userId: 2, placeId: 11, rootPlaceId: 10 }), raw({ userId: 3, placeId: 7, rootPlaceId: 7 }), raw({ userId: 4, placeId: 5, rootPlaceId: 4 })] }]);
assert.deepEqual(m.subplaceIds(pm), [5, 11], "distinct, ascending");
assert.deepEqual(m.subplaceIds(m.presenceMap([{ userPresences: [raw({ userId: 3, placeId: 7, rootPlaceId: 7 })] }])), [], "nobody in a subplace: nothing to look up");
const names = m.parsePlaceNames([{ placeId: 11, name: " Nursery " }, { placeId: 5, name: "" }, { placeId: 0, name: "x" }, { name: "no id" }, null, "z"]);
assert.deepEqual([...names], [[11, "Nursery"]], "only rows with an id and a name");
assert.equal(m.parsePlaceNames({ nope: 1 }).size, 0);
assert.equal(m.subplaceLabel("Adopt Me!", "Nursery"), "Nursery");
assert.equal(m.subplaceLabel("Adopt Me!", " adopt me! "), "", "same name as the game adds nothing");
assert.equal(m.subplaceLabel("Adopt Me!", ""), "");
assert.equal(m.statusLine(P({ placeId: 11, rootPlaceId: 10 }), NOW, "Nursery").text, "Playing Adopt Me! \u00b7 Nursery");
assert.equal(m.statusLine(P({ placeId: 11, rootPlaceId: 10 }), NOW).text, "Playing Adopt Me!", "no name known: unchanged text");
assert.equal(m.statusLine(P({ placeId: 11, rootPlaceId: 10, lastLocation: "" }), NOW, "Nursery").text, "Playing Nursery");
assert.equal(m.statusLine(P({ userPresenceType: 3 }), NOW, "Nursery").text, "In Studio: Adopt Me!", "Studio ignores a subplace name");
// cache: 10 minutes, 1000 entries, unnamed places remembered
const c = new m.PlaceNames();
assert.deepEqual(c.missing([11, 5, 11, 0, -3], 1000), [11, 5], "unique, positive");
c.put([11, 5], new Map([[11, "Nursery"]]), 1000);
assert.equal(c.get(11, 1000 + m.PLACE_TTL - 1), "Nursery");
assert.equal(c.get(11, 1000 + m.PLACE_TTL), undefined, "stale at exactly 10 minutes");
assert.equal(c.get(5, 2000), "", "a place without a name is remembered, not asked again");
assert.deepEqual(c.missing([11, 5, 6], 2000), [6], "only the unknown id is requested");
assert.deepEqual(c.missing([11, 5], 1000 + m.PLACE_TTL + 1), [11, 5], "after the TTL both are requested again");
const big = new m.PlaceNames();
big.put(Array.from({ length: 1005 }, (_, i) => i + 1), new Map(), 1);
assert.equal(big.size, m.PLACE_MAX, "capped at 1000");
assert.equal(big.get(1, 2), undefined, "oldest entries are the ones dropped");
assert.equal(big.get(1005, 2), "");
const subs = m.subNamesByUser(pm, c, 2000);
assert.deepEqual([...subs], [[1, "Nursery"], [2, "Nursery"]], "friends in a named subplace only (place 5 has no name)");
const grp = m.groupPlaying([{ id: 1, name: "a", displayName: "A" }, { id: 2, name: "b", displayName: "B" }], pm, subs);
assert.equal(grp.length, 1);
assert.deepEqual(grp[0].friends.map((f) => f.sub), ["Nursery", "Nursery"]);
assert.deepEqual(m.groupPlaying([{ id: 1, name: "a", displayName: "A" }], pm)[0].friends[0].sub, "", "no names: empty label");

// ── J11 accurate Continue ──
const ls = (games) => ({ sorts: [{ sortId: "Other", games: [{ universeId: 9, rootPlaceId: 90 }] }, { sortId: "RecentlyVisited", topic: "Continue", games }] });
const rv = m.parseRecentlyVisited(ls([
  { universeId: 3, rootPlaceId: 30, name: "C" }, { universeId: 1, placeId: 10, name: "A" }, { universeId: 3, rootPlaceId: 31, name: "dup" },
  { universeId: 4, name: "no place" }, { rootPlaceId: 50, name: "no universe" }, null, "x"]));
assert.deepEqual(rv.map((g) => [g.universeId, g.placeId, g.name]), [[3, 30, "C"], [1, 10, "A"]], "order kept, duplicate and half-empty rows dropped, placeId falls back");
assert.equal(m.parseRecentlyVisited({ sorts: [{ sortId: "Other", games: [{ universeId: 1, rootPlaceId: 1 }] }] }), null, "no RecentlyVisited sort: leave the row alone");
assert.equal(m.parseRecentlyVisited(ls([])), null, "empty list: leave the row alone");
assert.equal(m.parseRecentlyVisited({ sorts: "x" }), null);
assert.equal(m.parseRecentlyVisited(null), null);
const G = (u, n = "g" + u) => ({ universeId: u, placeId: u * 10, name: n });
const rowG = [G(1), G(2), G(3), G(4)];
const same = (out, ids) => assert.deepEqual(out.map((g) => g.universeId), ids);
let out = m.mergeContinue(rowG, [G(3), G(1)], null, new Map());
same(out, [3, 1, 2, 4]); assert.equal(out[0], rowG[2], "the row's own entry is reused (identity)"); assert.equal(out[2], rowG[1]);
out = m.mergeContinue(rowG, [G(9), G(3)], null, new Map());
same(out, [9, 3, 1, 2]); assert.notEqual(out[0], rowG[0]); assert.equal(out.length, rowG.length, "never longer than the row: the last native tile is pushed out");
out = m.mergeContinue(rowG, [G(2), G(2), G(1)], null, new Map());
same(out, [2, 1, 3, 4], "duplicate in the recent list");
assert.equal(m.mergeContinue(rowG, null, null, new Map()), rowG, "no data: the same array");
assert.equal(m.mergeContinue(rowG, [], null, new Map()), rowG, "empty recent list = off");
assert.equal(m.sameContinue(rowG, m.mergeContinue(rowG, [G(1), G(2), G(3), G(4)], null, new Map())), true, "already in order: page untouched");
assert.equal(m.sameContinue(rowG, m.mergeContinue(rowG, [G(2)], null, new Map())), false);
const unk = [{ universeId: 0, placeId: 0, name: "?" }, G(1), { universeId: 0, placeId: 0, name: "??" }];
same(m.mergeContinue(unk, [G(1)], null, new Map()), [1, 0, 0], "tiles without a universe id are never matched or merged, they follow");
assert.equal(m.mergeContinue([], [G(5), G(6)], null, new Map()).length, 2, "empty row: cap is 30");
// private games, placed by last-played day
const day = new Map([[1, "2026-12-14"], [2, "2026-12-10"], [3, "2026-12-01"], [7, "2026-12-12"], [8, "2026-12-15"], [4, "2026-11-20"]]);
out = m.mergeContinue([G(1), G(2), G(3), G(4)], null, [G(8), G(7)], day);
same(out, [8, 1, 7, 2], "8 (15th) before 1 (14th); 7 (12th) before 2 (10th); cut to the row length");
out = m.mergeContinue([G(1), G(2)], null, [G(7)], new Map([[1, "2026-12-14"], [2, "2026-12-10"], [7, "2026-12-12"]]));
same(out, [1, 7], "7 goes between, 2 is pushed out");
out = m.mergeContinue([G(1), G(2), G(3)], null, [G(7)], new Map([[7, "2026-12-12"]]));
same(out, [1, 2, 3], "row entries with no known day are never jumped over; the private game is cut by the length");
out = m.mergeContinue([G(1), G(2)], null, [G(7)], new Map([[1, "2026-12-01"], [7, "2026-12-12"]]));
same(out, [7, 1], "private game with a newer day goes first");
out = m.mergeContinue([G(1), G(2)], null, [G(7)], new Map([[1, "2026-12-14"], [7, "2026-12-14"]]));
same(out, [1, 2], "same day: the Roblox entry stays ahead");
out = m.mergeContinue(rowG, [G(3), G(1)], [G(8)], day);
same(out, [8, 3, 1, 2], "with accurate on: recent list first, private by day inside it, then the row's rest");
out = m.mergeContinue([G(1), G(2)], [G(1), G(2)], [G(1)], day);
same(out, [1, 2], "a private game already in the list is not added twice");
// private universes
const pu = m.parsePrivateUniverses({ data: [
  { id: 7, name: "My Test", rootPlaceId: 70, privacyType: "Private" }, { id: 2, name: "Public", rootPlaceId: 20, privacyType: "Public" },
  { id: 8, name: "Other Test", rootPlaceId: 80, privacyType: "Private" }, { id: 8, name: "dup", rootPlaceId: 80, privacyType: "Private" },
  { id: 9, name: "", rootPlaceId: 90, privacyType: "Private" }, { id: 10, name: "no root", privacyType: "Private" }, { id: 11, name: "p", rootPlaceId: 5, privacyType: "private" }, null] }, [8, 7]);
assert.deepEqual(pu.map((g) => [g.universeId, g.placeId, g.name]), [[8, 80, "Other Test"], [7, 70, "My Test"]], "only exactly Private, valid rows, caller's order");
assert.deepEqual(m.parsePrivateUniverses({ errors: [] }), []);
assert.deepEqual(m.parsePrivateUniverses(undefined), []);
// local days
const dm = { "2026-12-15": { 7: 10, 0: 5, [-1]: 9 }, "2026-12-01": { 7: 5, 8: 30 }, "2026-11-14": { 8: 30 }, "2026-11-15": { 9: 0, 10: 4 }, "2026-12-16": { 55: 3 } };
const lp = m.lastPlayedDays(dm, "2026-12-15");
assert.deepEqual([...lp].sort((a, b) => a[0] - b[0]), [[7, "2026-12-15"], [8, "2026-12-01"], [10, "2026-11-15"]], "latest day per game, 30 day window (inclusive), no 0/-1 buckets, no zero minutes, no future days");
assert.equal(lp.has(9), false);
assert.deepEqual(m.privateCandidates(new Map([[1, "2026-12-01"], [2, "2026-12-14"], [3, "2026-12-14"], [4, "2026-12-15"]]), new Set([3]), 3), [4, 2, 1], "newest day first, excluded dropped, capped");
assert.deepEqual(m.privateCandidates(new Map(), new Set()), []);
// tile link parsing
assert.deepEqual(m.tileIds("https://www.roblox.com/games/111/Alpha?appliedFilters=x&placeId=111&universeId=1001&position=3"), { universeId: 1001, placeId: 111 });
assert.deepEqual(m.tileIds("/games/222/Beta"), { universeId: 0, placeId: 222 }, "path fallback for the place");
assert.deepEqual(m.tileIds("https://www.roblox.com/games/222/Beta?universeId=0"), { universeId: 0, placeId: 222 });
assert.deepEqual(m.tileIds("not a url ::"), { universeId: 0, placeId: 0 });
assert.deepEqual(m.tileIds(""), { universeId: 0, placeId: 0 });
}

console.log("home unit tests passed");
