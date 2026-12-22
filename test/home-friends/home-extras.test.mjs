// Ported from the Home half of test/unit/bars.test.mjs and three helpers of test/unit/btrextras.test.mjs, assertions unchanged.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const hp = await load("features/home-friends/home/row-model.ts");
const b = await load("", { code: "export * from \"./features/home-friends/home/row-model.ts\";export * from \"./features/home-friends/data/presence.ts\";" });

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
assert.equal(b.playingText(12345), "12K");
assert.equal(b.playingText(1234), "1.2K");
assert.equal(b.playingText(1000), "1K");
assert.equal(b.playingText(2_500_000), "2.5M");
assert.equal(b.playingText(7), "7");
assert.equal(b.presenceHref({ kind: "ingame", placeId: 5, rootPlaceId: 4 }), "https://www.roblox.com/games/4");
assert.equal(b.presenceHref({ kind: "ingame", placeId: 5, rootPlaceId: 0 }), "https://www.roblox.com/games/5");
assert.equal(b.presenceHref({ kind: "online", placeId: 5 }), null);
assert.equal(b.presenceHref(undefined), null);
console.log("home extras: ok");
