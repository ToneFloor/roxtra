// The small readers: unknown is never 0, and only Roblox's own pictures get through.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const p = await load("features/communities/parse.ts");

for (const x of ["", "  ", [], [5], true, false, null, undefined, {}, "x", -1, NaN, Infinity]) assert.equal(p.count(x), null, `not sent: ${JSON.stringify(x)}`);
assert.deepEqual([0, "0", "12", 2.5].map(p.count), [0, 0, 12, 2.5]);
for (const x of ["", " ", 0, -3, 1.5, "1.5", 2 ** 53, "9007199254740993", [7], true, null]) assert.equal(p.id(x), 0, `no id: ${JSON.stringify(x)}`);
assert.deepEqual([7, "7"].map(p.id), [7, 7]);
for (const x of ["", "junk", 5, null, []]) assert.equal(p.time(x), null);
assert.equal(p.time("1970-01-01T00:00:01Z"), 1000);

for (const x of ["https://tr.rbxcdn.com/a/b.png", "HTTPS://TR.RbxCdn.com/A?x=1", "https://a.b.rbxcdn.com"]) assert.equal(p.image(x), x);
for (const x of ["http://tr.rbxcdn.com/a", "https://rbxcdn.com/a", "https://evilrbxcdn.com/a", "https://tr.rbxcdn.com.evil.com/a", "https://tr.rbxcdn.com@evil.com/a", "https://me@tr.rbxcdn.com/a", "https://evil.com/tr.rbxcdn.com/",
  "https://evil.com\\.rbxcdn.com/", "https://tr.rbxcdn.com\\@evil.com/", "https://evil.com#.rbxcdn.com/", "https://tr.rbxcdn.com:443/a", " https://tr.rbxcdn.com/a", "//tr.rbxcdn.com/a", "javascript:alert(1)//.rbxcdn.com/", null, 5]) assert.equal(p.image(x), null, String(x));

assert.throws(() => p.listed({ data: null })); assert.throws(() => p.listed(null));
const empty = { data: [] }; assert.equal(p.listed(empty), empty);
assert.deepEqual(p.rows({ data: [null, 1, [], { a: 1 }] }), [{ a: 1 }]);
assert.ok(p.hasWords("Bee Swarm\nfan", " SWARM\tbe ")); assert.ok(p.hasWords("x", "  ")); assert.ok(!p.hasWords("Bee", "bee wasp"));
assert.deepEqual(["OldRoleSetName", "GetAUser", "APIKeyId", "UpdateRolesetRank", "DeleteRoleSets"].map(p.words), ["Old role name", "Get a user", "Api key id", "Update role rank", "Delete roles"]);
assert.deepEqual(["RoleSettings", "GroupIDs", "GroupIDsAllowed", "GetAServer"].map(p.words), ["Role settings", "Group ids", "Group ids allowed", "Get a server"], "only the whole word, and a plural stays whole");
