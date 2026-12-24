// The public file of communities. Ported unchanged from test/unit/peekgroups.test.mjs, banned.test.mjs, groupadmin.test.mjs and creator.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const m = await load("features/communities/public.ts");

test("community links", () => {
  assert.equal(m.groupIdOf("https://www.roblox.com/communities/123/Some-Name"), 123);
  assert.equal(m.groupIdOf("/communities/45"), 45);
  assert.equal(m.groupIdOf("/groups/7/x#!/about"), 7);
  assert.equal(m.groupIdOf("/de/communities/8?x=1"), 8);
  for (const no of ["/communities/configure?id=5", "/communities", "/communities/abc", "/users/5/profile", "", null, "/communities/0"]) assert.equal(m.groupIdOf(no), null, String(no));
});

test("the hover card", () => {
  const info = { id: 9, name: "Builders", description: "  We build.  ", memberCount: 12345, hasVerifiedBadge: true, isLocked: false, publicEntryAllowed: false,
    owner: { userId: 1, username: "owner1", displayName: "Owner One", hasVerifiedBadge: false },
    shout: { body: " Hello ", poster: { userId: 1, username: "owner1", displayName: "Owner One" }, updated: "2024-01-02T00:00:00Z" } };
  const games = { data: [{ placeVisits: 100 }, { placeVisits: 50 }, { placeVisits: "x" }, null] };
  const c = m.groupModel(9, info, games, "2019-05-01T00:00:00Z");
  assert.equal(c.name, "Builders");
  assert.equal(c.description, "We build.");
  assert.equal(c.members, 12345);
  assert.equal(c.verified, true);
  assert.equal(c.publicEntry, false);
  assert.deepEqual(c.owner, { id: 1, name: "owner1", displayName: "Owner One", verified: false });
  assert.deepEqual(c.shout, { body: "Hello", poster: "Owner One", updated: "2024-01-02T00:00:00Z" });
  assert.equal(c.visits, 150);
  assert.equal(c.created, "2019-05-01T00:00:00Z");
  const bare = m.groupModel(9, { name: "X", owner: null, shout: null });
  assert.equal(bare.owner, null); assert.equal(bare.shout, null); assert.equal(bare.visits, null); assert.equal(bare.created, null); assert.equal(bare.members, null);
  assert.equal(m.groupModel(9, { name: "X", shout: { body: "   " } }).shout, null, "empty shout hidden");
  for (const bad of [null, {}, { name: "" }, "x"]) assert.equal(m.groupModel(1, bad), null);
});

test("profiles and banned players", () => {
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
  assert.equal(m.isBannedUser({ isBanned: true }), true);
  assert.equal(m.isBannedUser({ isBanned: false }), false);
  assert.equal(m.isBannedUser({ isBanned: "true" }), false);
  assert.equal(m.isBannedUser({}), false);
  assert.equal(m.isBannedUser(null), false);
});

test("the Configure page", () => {
  assert.equal(m.configureId("?id=123"), 123); assert.equal(m.configureId("?id=abc"), null); assert.equal(m.configureId(""), null); assert.equal(m.configureId("?id=-4"), null);
  for (const p of ["/communities/configure", "/de/groups/configure/"]) assert.equal(m.isConfigurePath(p), true, p);
  for (const p of ["/communities/5/x", "/communities", "/communities/configure/x"]) assert.equal(m.isConfigurePath(p), false, p);
});

test("revenue: pending apart, every other number a line", () => {
  const r = m.parseRevenue({ itemSaleRobux: 700, pendingRobux: 300, premiumPayouts: 50, adjustmentRobux: -20, zero: 0, note: "x", brandNewRobux: 5 });
  assert.equal(r.pending, 300);
  assert.equal(r.total, 735);
  assert.deepEqual(r.lines.map((l) => l.label), ["Sales of goods", "Daily engagement rewards", "Roblox adjustments", "Brand New"]);
  const order = m.parseRevenue({ tradeSystemRobux: 5, commissionRobux: -5, itemSaleRobux: 10, adjustmentRobux: -90 });
  assert.deepEqual([order.lines.map((l) => l.label), order.total], [["Roblox adjustments", "Sales of goods", "Commissions", "Trades"], -80]);
  assert.deepEqual(m.parseRevenue(null), { pending: null, lines: [], total: 0 });
  assert.equal(m.CREATOR_URL, "https://www.roblox.com/my/account?roxtra=creator");
});
