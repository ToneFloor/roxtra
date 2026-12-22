// Member check scores. Ported from test/unit/groupextras.test.mjs; only the shape of a member changed (flat instead of { user, role }).
// The picture half (dHash, clusters) is tested by its owner, profile.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const f = await load("features/communities/suspects.ts"), a = await load("features/communities/members.ts");
const m = { scoreMembers: f.suspects, baseRoleIds: a.entryRoles };

// base roles: lowest positive rank; ties are ALL kept (real group 2794513 has two rank-1 roles and joiners land in the second)
assert.deepEqual([...m.baseRoleIds([{ id: 9, rank: 0 }, { id: 5, rank: 1 }, { id: 7, rank: 20 }])], [5]);
assert.deepEqual([...m.baseRoleIds([{ id: 18873354, rank: 0 }, { id: 12884901889, rank: 1 }, { id: 18873353, rank: 1 }, { id: 25898038, rank: 2 }])].sort(), [12884901889, 18873353].sort());
assert.equal(m.baseRoleIds([{ id: 9, rank: 0 }]).size, 0);

// scoring (RoValra weights): name 2->20, 4->35, 10->50, 25->60; avatar 2->10, 3->15, 5->30, 10->40; cap 100
const mem = (id, dn) => ({ userId: id, username: "u" + id, displayName: dn, roleId: 1, role: "Member", rank: 1, verified: false });
const members = [mem(1, "Bot"), mem(2, "Bot"), mem(3, "Bot"), mem(4, "Bot"), mem(5, "Real"), mem(6, "Solo")];
let r = m.scoreMembers(members, []);
assert.deepEqual(r.map((x) => [x.userId, x.score]), [[1, 35], [2, 35], [3, 35], [4, 35]]); // 4 same name -> 35; singles unflagged
r = m.scoreMembers(members, [[1, 2, 5]]);
assert.equal(r.find((x) => x.userId === 1).score, 35 + 15);           // name 35 + 3-cluster 15
const five = m.scoreMembers(members, [[5, 6, 1, 2, 3]]);                   // 5-cluster -> 30; id 5 has unique name
assert.equal(five.find((x) => x.userId === 5).score, 30); assert.equal(five.find((x) => x.userId === 5).sameLook, 5);
assert.equal(five[0].score >= five[1].score, true);                        // sorted high to low
const many = Array.from({ length: 30 }, (_, i) => mem(i + 1, "Same"));
assert.equal(m.scoreMembers(many, [many.map((x) => x.userId)])[0].score, 100);   // 60 + 40 capped to 100
assert.equal(m.scoreMembers([mem(1, "A"), mem(2, "B")], [], 20).length, 0);
assert.equal(m.scoreMembers(members, [], 40).length, 0);                   // minScore filter

assert.equal(f.reason(m.scoreMembers(members, [[1, 2, 5]])[0]), "display name used by 4 members; avatar near-identical to 2 others");
