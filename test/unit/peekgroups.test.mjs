// Community hover card (src/shared/peekGroup.ts): link matching and the card model.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/peekGroup.ts"], bundle: true, format: "esm", write: false, define: { chrome: "undefined" } });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// links
assert.equal(m.groupIdOf("https://www.roblox.com/communities/123/Some-Name"), 123);
assert.equal(m.groupIdOf("/communities/45"), 45);
assert.equal(m.groupIdOf("/groups/7/x#!/about"), 7);
assert.equal(m.groupIdOf("/de/communities/8?x=1"), 8);
for (const no of ["/communities/configure?id=5", "/communities", "/communities/abc", "/users/5/profile", "", null, "/communities/0"]) assert.equal(m.groupIdOf(no), null, String(no));

// the card model
const info = { id: 9, name: "Builders", description: "  We build.  ", memberCount: 12345, hasVerifiedBadge: true, isLocked: false, publicEntryAllowed: false,
  owner: { userId: 1, username: "owner1", displayName: "Owner One", hasVerifiedBadge: false },
  shout: { body: " Hello ", poster: { userId: 1, username: "owner1", displayName: "Owner One" }, updated: "2024-01-02T00:00:00Z" } };
const games = { data: [{ placeVisits: 100 }, { placeVisits: 50 }, { placeVisits: "x" }, null] };
const v2 = { data: [{ id: 9, created: "2019-05-01T00:00:00Z" }] };
const c = m.groupModel(9, info, games, v2);
assert.equal(c.name, "Builders");
assert.equal(c.description, "We build.");
assert.equal(c.members, 12345);
assert.equal(c.verified, true);
assert.equal(c.publicEntry, false);
assert.deepEqual(c.owner, { id: 1, name: "owner1", displayName: "Owner One", verified: false });
assert.deepEqual(c.shout, { body: "Hello", poster: "Owner One", updated: "2024-01-02T00:00:00Z" });
assert.equal(c.visits, 150);
assert.equal(c.created, "2019-05-01T00:00:00Z");
// optional parts missing / unusable answers
const bare = m.groupModel(9, { name: "X", owner: null, shout: null });
assert.equal(bare.owner, null); assert.equal(bare.shout, null); assert.equal(bare.visits, null); assert.equal(bare.created, null); assert.equal(bare.members, null);
assert.equal(m.groupModel(9, { name: "X", shout: { body: "   " } }).shout, null, "empty shout hidden");
for (const bad of [null, {}, { name: "" }, "x"]) assert.equal(m.groupModel(1, bad), null);
// counts
assert.equal(m.shortNum(999), "999"); assert.equal(m.shortNum(1234), "1.2K"); assert.equal(m.shortNum(2_590_000), "2.5M"); assert.equal(m.shortNum(3e9), "3B");
console.log("peekgroups.test.mjs ok");
