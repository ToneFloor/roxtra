// Ported from the Home half of test/unit/bars.test.mjs and three helpers of test/unit/btrextras.test.mjs, assertions unchanged.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const hp = await load("features/home-friends/home/row-model.ts");
const b = await load("", { code: "export * from \"./features/home-friends/home/row-model.ts\";export * from \"./features/home-friends/data/presence.ts\";" });

const dev = hp.normalizeDevGames([
  { id: 5, name: "Old", rootPlace: { id: 50 }, placeVisits: 1200, updated: "2025-01-01T00:00:00Z" },
  { id: 6, name: " New ", rootPlace: { id: 60 }, placeVisits: 3, updated: "2026-12-01T00:00:00Z" },
  { id: 6, name: "Dup" }, { id: -1, name: "Bad" }, { id: 7, name: "" }, null,
]);
assert.deepEqual(dev.map((g) => [g.universeId, g.placeId, g.name]), [[6, 60, "New"], [5, 50, "Old"]], "newest first, bad and duplicate rows dropped");
assert.equal(hp.normalizeDevGames("nope").length, 0);
assert.equal(hp.compact(999), "999");
assert.equal(hp.compact(1200), "1.2K");
assert.equal(hp.compact(2_000_000), "2M");
assert.equal(hp.studioUrl(60, 6), "roblox-studio:1+launchmode:edit+task:EditPlace+placeId:60+universeId:6");
assert.equal(hp.studioUrl(60), "roblox-studio:1+launchmode:edit+task:EditPlace+placeId:60");
assert.equal(hp.studioUrl(0, 6), null, "no place: no button");
assert.equal(hp.studioUrl("60+task:x"), null, "only a number goes into the protocol link");
assert.equal(hp.friendRank("", "ingame"), 0, "Roblox's order: no rank");
assert.equal(hp.friendRank("bogus,order", "ingame"), 0, "unknown order: no rank");
assert.equal(hp.friendRank("studio,game,online,offline", "studio"), 1);
assert.equal(hp.friendRank("studio,game,online,offline", "ingame"), 2);
assert.equal(hp.friendRank("game,online,studio,offline", "online"), 2);
assert.equal(hp.friendRank("online,game,studio,offline", "offline"), 4);
assert.equal(hp.friendRank("online,game,studio,offline", undefined), 5, "no presence yet: after everyone");
for (const o of hp.FRIEND_ORDERS) assert.deepEqual(o.split(",").sort(), ["game", "offline", "online", "studio"], o);
assert.equal(hp.homeWidth(""), null);
assert.equal(hp.homeWidth("wide"), "1600px");
assert.equal(hp.homeWidth("fill"), "none");
assert.equal(hp.homeWidth("1;color:red"), null, "only the listed values reach the CSS");
assert.equal(hp.wheelIsVertical(0, 10), true);
assert.equal(hp.wheelIsVertical(10, 2), false);

assert.equal(b.universeFromHref("https://www.roblox.com/games/1/x?placeId=1&universeId=42&position=3"), 42);
assert.equal(b.universeFromHref("/games/1/x"), null);
assert.equal(b.playingText(12345), "12K playing");
assert.equal(b.playingText(1234), "1.2K playing");
assert.equal(b.playingText(1000), "1K playing");
assert.equal(b.playingText(2_500_000), "2.5M playing");
assert.equal(b.playingText(7), "7 playing");
assert.equal(b.presenceHref({ kind: "ingame", placeId: 5, rootPlaceId: 4 }), "https://www.roblox.com/games/4");
assert.equal(b.presenceHref({ kind: "ingame", placeId: 5, rootPlaceId: 0 }), "https://www.roblox.com/games/5");
assert.equal(b.presenceHref({ kind: "online", placeId: 5 }), null);
assert.equal(b.presenceHref(undefined), null);
console.log("home extras: ok");
