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

// scoring: what must hold for any table of points
const mem = (id, dn) => ({ userId: id, username: "u" + id, displayName: dn, roleId: 1, role: "Member", rank: 1, verified: false });
const members = [mem(1, "Bot"), mem(2, "Bot"), mem(3, "Bot"), mem(4, "Bot"), mem(5, "Real"), mem(6, "Solo")];
const scores = (r) => new Map(r.map((x) => [x.userId, x.score]));
let r = m.scoreMembers(members, [], 1);
assert.deepEqual(r.map((x) => x.userId), [1, 2, 3, 4]); assert.equal(new Set(r.map((x) => x.score)).size, 1); // same name: flagged alike; singles unflagged
const name = r[0].score, both = scores(m.scoreMembers(members, [[1, 2, 5]], 1));
assert.ok(name > 0 && both.get(1) > name && both.get(1) > both.get(5) && both.get(5) > 0, "name and look add up");
const five = m.scoreMembers(members, [[5, 6, 1, 2, 3]], 1);
assert.ok(scores(five).get(5) > both.get(5), "a bigger group scores more"); assert.equal(five.find((x) => x.userId === 5).sameLook, 5);
assert.deepEqual(five.map((x) => x.score), five.map((x) => x.score).sort((x, y) => y - x)); // sorted high to low
const many = Array.from({ length: 300 }, (_, i) => mem(i + 1, "Same")), top = m.scoreMembers(many, [many.map((x) => x.userId)])[0].score;
assert.equal(top, 100, "both signals at full weight make 100"); assert.equal(scores(m.scoreMembers(many, [], 1)).get(1), 50, "one signal is half of it"); assert.ok(scores(m.scoreMembers(many, [], 1)).get(1) > name);
assert.equal(m.scoreMembers([mem(1, "A"), mem(2, "B")], [], 1).length, 0);
assert.equal(m.scoreMembers(members, [], name + 1).length, 0); assert.equal(m.scoreMembers(members, [], name).length, 4); // the lowest score to show

assert.equal(f.reason(m.scoreMembers(members, [[1, 2, 5]])[0]), "display name used by 4 members; avatar near-identical to 2 others");

// Breaks if a chance pair fills the list, a small real group stays out of it, or one signal alone is told as bad.
const named = (n) => m.scoreMembers(Array.from({ length: n }, (_, i) => mem(i + 1, "Same")), []), looking = (n) => m.scoreMembers(Array.from({ length: n }, (_, i) => mem(i + 1, "N" + i)), [Array.from({ length: n }, (_, i) => i + 1)]);
for (const alone of [named, looking]) {
  assert.equal(alone(2).length, 0, "a pair is chance"); assert.equal(alone(3).length, 3, "three show");
  assert.ok(alone(7)[0].score < f.WARN && alone(8)[0].score >= f.WARN, "a warning from eight on");
  assert.ok(alone(30)[0].score < alone(32)[0].score && alone(500)[0].score === alone(32)[0].score && alone(500)[0].score < f.BAD, "one signal stops at 32 alike, below bad");
}
assert.equal(m.scoreMembers([mem(1, "A"), mem(2, "A")], [[1, 2]]).length, 2, "a pair alike in both shows");
assert.ok(m.scoreMembers(many.slice(0, 16), [many.slice(0, 16).map((x) => x.userId)])[0].score >= f.BAD, "sixteen alike in both are bad");
