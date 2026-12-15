import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/banned.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// route parsing
assert.equal(m.profileUserId("/users/83410246/profile"), 83410246);
assert.equal(m.profileUserId("/en/users/5/profile/"), 5);
assert.equal(m.profileUserId("/users/friends"), 0);
assert.equal(m.profileUserId("/users/abc/profile"), 0);
assert.equal(m.profileUserId("/banned-users/5/profile"), 0, "own route must not parse as a normal profile");
assert.equal(m.bannedPathUserId("/banned-users/83410246/profile"), 83410246);
assert.equal(m.bannedPathUserId("/pt-br/banned-users/7/profile"), 7);
assert.equal(m.bannedPathUserId("/users/7/profile"), 0);
assert.equal(m.bannedPathUserId("/banned-users/7/profile/extra"), 0);
assert.equal(m.bannedProfilePath(9), "/banned-users/9/profile");

// freshness window: stale, future-dated, malformed and missing records never redirect
assert.equal(m.freshVisit({ uid: 5, t: 1000 }, 1000 + 19_999), 5);
assert.equal(m.freshVisit({ uid: 5, t: 1000 }, 1000 + 20_001), 0);
assert.equal(m.freshVisit({ uid: 5, t: 5000 }, 1000), 0);
assert.equal(m.freshVisit({ uid: 0, t: 1000 }, 1000), 0);
assert.equal(m.freshVisit(null, 1000), 0);
assert.equal(m.freshVisit({ uid: NaN, t: 1000 }, 1000), 0);

// banned decision is strict
assert.equal(m.isBannedUser({ isBanned: true }), true);
assert.equal(m.isBannedUser({ isBanned: false }), false);
assert.equal(m.isBannedUser({ isBanned: "true" }), false);
assert.equal(m.isBannedUser({}), false);
assert.equal(m.isBannedUser(null), false);

// joined date is UTC-stable (a late-evening UTC timestamp must not roll to the next day)
assert.equal(m.joinedLabel("2015-04-22T22:38:02.363Z"), "Joined Apr 22, 2015");
assert.equal(m.joinedLabel("2015-01-01T00:00:00Z"), "Joined Jan 1, 2015");
assert.equal(m.joinedLabel("nope"), "");
assert.equal(m.joinedLabel(undefined), "");

// compact counts
assert.equal(m.compactCount(801), "801");
assert.equal(m.compactCount(1500), "1.5K");
assert.equal(m.compactCount(250_000), "250K");
assert.equal(m.compactCount(2_340_000), "2.3M");
assert.equal(m.compactCount(-4), "0");

// game cards: drop unlinkable entries, sort by visits, default name
const cards = m.gameCards([
  { id: 1, name: "small", rootPlace: { id: 11 }, placeVisits: 5 },
  { id: 2, name: " big ", rootPlace: { id: 22 }, placeVisits: 900 },
  { id: 3, name: "no root", rootPlace: null, placeVisits: 99999 },
  { id: 4, name: "", rootPlace: { id: 44 } },
]);
assert.deepEqual(cards.map((c) => c.universeId), [2, 1, 4]);
assert.equal(cards[0].name, "big");
assert.equal(cards[2].name, "Untitled game");
assert.equal(cards[2].visits, 0);
assert.deepEqual(m.gameCards(undefined), []);
console.log("banned unit tests passed");
