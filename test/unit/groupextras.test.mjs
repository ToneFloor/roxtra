import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/groupextras.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// URL shapes (Roblox now says communities; old groups URLs still work; locale prefix allowed)
assert.equal(m.groupIdFromPath("/communities/1200769/Official-Group-of-Roblox"), 1200769);
assert.equal(m.groupIdFromPath("/groups/3336691/x"), 3336691);
assert.equal(m.groupIdFromPath("/groups/3336691"), 3336691);
assert.equal(m.groupIdFromPath("/de/communities/55/a"), 55);
assert.equal(m.groupIdFromPath("/communities/configure"), null);
assert.equal(m.groupIdFromPath("/communities"), null);
assert.equal(m.groupIdFromPath("/groups/123abc"), null);
assert.equal(m.isGroupListPath("/communities"), true); assert.equal(m.isGroupListPath("/groups/"), true);
assert.equal(m.isGroupListPath("/communities/12/x"), false);

// dates
assert.equal(m.fmtDate("2014-10-31T20:56:54.03Z"), "Oct 31, 2014");
assert.equal(m.fmtDate("2020-01-01T00:00:00Z"), "Jan 1, 2020");
assert.equal(m.fmtDate("junk"), ""); assert.equal(m.fmtDate(undefined), "");

// visits: missing/garbage counts are 0
assert.equal(m.totalVisits([{ id: 1, name: "a", placeVisits: 5 }, { id: 2, name: "b" }, { id: 3, name: "c", placeVisits: 1200 }]), 1205);
assert.equal(m.totalVisits([]), 0);

// hidden = in "all" but not in "public"
const G = (id, name, v = 0, updated) => ({ id, name, placeVisits: v, updated });
const all = [G(1, "Pub", 10), G(2, "Secret", 500), G(3, "Alpha", 7), G(4, "Hidden2", 90)];
assert.deepEqual(m.hiddenOnly(all, [G(1, "Pub"), G(3, "Alpha")]).map((g) => g.id), [2, 4]);
assert.deepEqual(m.hiddenOnly(all, all), []);
assert.deepEqual(m.hiddenOnly(all, []).map((g) => g.id), [1, 2, 3, 4]);

// sorting
const st = new Map([[1, { up: 9, down: 1, playing: 3, updated: "2024-01-01" }], [2, { up: 50, down: 50, playing: 0, updated: "2026-01-01" }], [3, { up: 0, down: 0, playing: 40, updated: "2023-01-01" }], [4, { up: 4, down: 0, playing: 1, updated: "2025-01-01" }]]);
const ids = (s, d = true) => m.sortGames(all, st, s, d).map((g) => g.id);
assert.deepEqual(ids("visits"), [2, 4, 1, 3]);
assert.deepEqual(ids("name", false), [3, 4, 1, 2]);           // Alpha Hidden2 Pub Secret
assert.deepEqual(ids("updated"), [2, 4, 1, 3]);
assert.deepEqual(ids("ratio"), [4, 1, 2, 3]);                  // 100, 90, 50, 0 (no votes)
assert.deepEqual(ids("likes"), [2, 1, 4, 3]);
assert.deepEqual(ids("players"), [3, 1, 4, 2]);
const before = all.map((g) => g.id); m.sortGames(all, st, "name"); assert.deepEqual(all.map((g) => g.id), before, "sort must not mutate");
assert.equal(m.likeRatio({ up: 1, down: 2 }), 33); assert.equal(m.likeRatio(undefined), 0);

// viewer role / funds
assert.deepEqual(m.viewerRole({ userRole: { role: { name: "Admin", rank: 250 } } }), { name: "Admin", rank: 250 });
assert.equal(m.viewerRole({ userRole: { role: { name: "Guest", rank: 0 } } }), null);   // guest rank = not a member
assert.equal(m.viewerRole({ userRole: null }), null); assert.equal(m.viewerRole(null), null);
assert.equal(m.canSeeFunds({ permissions: { groupEconomyPermissions: { spendGroupFunds: true } } }), true);
assert.equal(m.canSeeFunds({ permissions: { groupEconomyPermissions: { viewGroupPayouts: true } } }), true);
assert.equal(m.canSeeFunds({ permissions: { groupEconomyPermissions: { spendGroupFunds: false, viewGroupPayouts: false } } }), false);
assert.equal(m.canSeeFunds({}), false); assert.equal(m.canSeeFunds(null), false);

// base roles: lowest positive rank; ties are ALL kept (real group 2794513 has two rank-1 roles and joiners land in the second)
assert.deepEqual([...m.baseRoleIds([{ id: 9, rank: 0 }, { id: 5, rank: 1 }, { id: 7, rank: 20 }])], [5]);
assert.deepEqual([...m.baseRoleIds([{ id: 18873354, rank: 0 }, { id: 12884901889, rank: 1 }, { id: 18873353, rank: 1 }, { id: 25898038, rank: 2 }])].sort(), [12884901889, 18873353].sort());
assert.equal(m.baseRoleIds([{ id: 9, rank: 0 }]).size, 0);

// dHash + hamming + clusters
const flat = new Array(72).fill(100), ramp = Array.from({ length: 72 }, (_, i) => (i % 9) * 10), down = ramp.map((v) => 90 - v);
assert.equal(m.dHash(flat), "0".repeat(64));
assert.equal(m.dHash(ramp), "1".repeat(64));
assert.equal(m.dHash(down), "0".repeat(64));
assert.equal(m.hamming("1010", "1001"), 2);
const h0 = "1".repeat(64), near = "0".repeat(3) + "1".repeat(61), far = "0".repeat(64);
assert.deepEqual(m.similarClusters([{ id: 1, hash: h0 }, { id: 2, hash: near }, { id: 3, hash: far }, { id: 4, hash: null }]), [[1, 2]]);
assert.deepEqual(m.similarClusters([{ id: 1, hash: h0 }, { id: 3, hash: far }]), []);          // 64 bits apart: not similar
assert.deepEqual(m.similarClusters([{ id: 1, hash: h0 }, { id: 2, hash: "0".repeat(6) + "1".repeat(58) }]), []); // 6 bits apart > 5

// scoring (RoValra weights): name 2->20, 4->35, 10->50, 25->60; avatar 2->10, 3->15, 5->30, 10->40; cap 100
const mem = (id, dn) => ({ user: { userId: id, username: "u" + id, displayName: dn }, role: { id: 1, name: "Member", rank: 1 } });
const members = [mem(1, "Bot"), mem(2, "Bot"), mem(3, "Bot"), mem(4, "Bot"), mem(5, "Real"), mem(6, "Solo")];
let r = m.scoreMembers(members, []);
assert.deepEqual(r.map((x) => [x.user.userId, x.score]), [[1, 35], [2, 35], [3, 35], [4, 35]]); // 4 same name -> 35; singles unflagged
r = m.scoreMembers(members, [[1, 2, 5]]);
assert.equal(r.find((x) => x.user.userId === 1).score, 35 + 15);           // name 35 + 3-cluster 15
const five = m.scoreMembers(members, [[5, 6, 1, 2, 3]]);                   // 5-cluster -> 30; id 5 has unique name
assert.equal(five.find((x) => x.user.userId === 5).score, 30); assert.equal(five.find((x) => x.user.userId === 5).avatarGroup, 5);
assert.equal(five[0].score >= five[1].score, true);                        // sorted high to low
const many = Array.from({ length: 30 }, (_, i) => mem(i + 1, "Same"));
assert.equal(m.scoreMembers(many, [many.map((x) => x.user.userId)])[0].score, 100);   // 60 + 40 capped to 100
assert.equal(m.scoreMembers([mem(1, "A"), mem(2, "B")], [], 20).length, 0);
assert.equal(m.scoreMembers(members, [], 40).length, 0);                   // minScore filter

// bulk leave candidates: owned groups (rank 255) are never offered, and can never sneak in through resolveLeave
const rows = [
  { group: { id: 10, name: "zeta" }, role: { rank: 1, name: "Member" } },
  { group: { id: 11, name: "Mine" }, role: { rank: 255, name: "Owner" } },
  { group: { id: 12, name: "alpha" }, role: { rank: 50, name: "Mod" } },
];
const cand = m.leaveCandidates(rows);
assert.deepEqual(cand.map((c) => c.id), [12, 10]);
assert.deepEqual(m.resolveLeave([10, 11, 99], cand).map((c) => c.id), [10]);   // 11 owned, 99 unknown -> dropped
assert.deepEqual(m.resolveLeave([], cand), []);
console.log("groupextras: all asserts passed");
