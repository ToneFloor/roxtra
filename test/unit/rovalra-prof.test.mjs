// Pure helpers of the RoValra profile/friends ports (src/shared/rvProfile.ts).
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const js = (await esbuild.build({ entryPoints: ["src/shared/rvProfile.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text;
const P = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

// username colour: RoValra/RoSeal's chat-colour sum, stable, "@" ignored, always one of the eight
assert.equal(P.usernameColor("@Roblox"), P.usernameColor("Roblox"));
assert.equal(P.usernameColor("Roblox"), "#da8541");
assert.equal(P.usernameColor("a"), "#01a2ff"); // 97 % 8 = 1
for (const n of ["x", "ab", "builderman", "zzzzzzzz"]) assert.match(P.usernameColor(n), /^#[0-9a-f]{6}$/);
assert.equal(P.usernameColor("@"), null);

assert.equal(P.originText(2), "Friended from an experience");
assert.equal(P.originText("QrCode"), "Friended from a QR code");
assert.equal(P.originText("3"), "Friended from a profile");
assert.equal(P.originText(99), null);
assert.equal(P.originText(undefined), null);
const origins = P.parseOrigins({ userInsights: [
  { targetUser: "7", profileInsights: [{ insightCase: 4 }, { insightCase: 2, friendRequestOriginInsight: { friendRequestOriginSource: 1 } }] },
  { targetUser: "8", profileInsights: [] }, null] });
assert.deepEqual([...origins], [[7, "Friended from player search"]]);
assert.equal(P.parseOrigins(null).size, 0);

// status line in the About text
assert.equal(P.statusFrom("hi\ns: building stuff\nbye"), "building stuff");
assert.equal(P.statusFrom("cats: 2"), "");
assert.equal(P.statusFrom(undefined), "");
assert.equal(P.statusFrom("s:" + "a".repeat(200)).length, 131);
assert.equal(P.withStatus("hello\ns:old\nworld\n", "new\nline"), "hello\nworld\ns:new line");
assert.equal(P.withStatus("hello\ns:old", ""), "hello");
assert.equal(P.withStatus("", "x"), "s:x");
assert.equal(P.withStatus("a".repeat(999), "too long"), null);

const created = P.parsePlaces({ data: [{ universeId: 1, placeId: 10, name: "A" }, { universeId: 2, placeId: 20, name: "B" }, { universeId: 2, placeId: 21 }, { placeId: 3 }] });
assert.equal(created.length, 3);
assert.deepEqual(P.hiddenPlaces(created, new Set([1])).map((p) => p.placeId), [20]);

const passes = P.parsePasses({ gamePasses: [{ id: 1, displayName: "VIP", price: 100, isForSale: true }, { id: 2, name: "Off", price: 5, isForSale: false }, { id: 3, name: "Cheap", price: 10, isForSale: true }, { id: 4, isForSale: true }] }, "G");
assert.deepEqual(P.sortPasses(passes, "asc").map((p) => p.name), ["Cheap", "VIP"]);
assert.deepEqual(P.sortPasses(passes, "desc").map((p) => p.name), ["VIP", "Cheap"]);

assert.deepEqual(P.sortOrder(["b", "c", "a"], "az"), [2, 3, 1]);
assert.deepEqual(P.sortOrder(["b", "c", "a"], "za"), [2, 1, 3]);
assert.deepEqual(P.sortOrder(["b", "c"], "default"), [0, 0]);
console.log("rovalra-prof.test ok");
