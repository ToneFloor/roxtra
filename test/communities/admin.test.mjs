// Configure tools: roles, members, who a bulk action reaches, permissions, audit log, CSV. Ported unchanged from test/unit/groupadmin.test.mjs.
import assert from "node:assert/strict";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
const a = await load("features/communities/members.ts"), r = await load("features/communities/roles.ts"), l = await load("features/communities/audit.ts");
const m = { ...a, ...r, ...l, assignableRoles: a.assignable, parseLastOnline: a.parseOnline, flattenPerms: r.flatten, permMatrix: r.matrix, permCount: r.countOn, comparePair: r.pair, auditLabel: l.typeLabel, auditCounts: l.counts };

assert.equal(m.configSection("#!/members"), "members"); assert.equal(m.configSection("#!/revenue/summary"), "revenue"); assert.equal(m.configSection("#!/auditLog"), "audit");
assert.equal(m.configSection("#!/audit-log"), "audit"); assert.equal(m.configSection(""), ""); assert.equal(m.configSection("#!/Roles?x=1"), "roles");

// ── roles ──
const roles = m.parseRoles({ groupId: 1, roles: [{ id: 1, name: "Guest", rank: 0, memberCount: 0 }, { id: 2, name: "Member", rank: 1, memberCount: 900 },
  { id: 3, name: "Mod", rank: 100, memberCount: 5 }, { id: 4, name: "Admin", rank: 200, memberCount: 2 }, { id: 5, name: "Owner", rank: 255, memberCount: 1 }, { name: "bad" }] });
assert.deepEqual(roles.map((r) => r.id), [5, 4, 3, 2, 1], "highest rank first, junk dropped");
assert.equal(roles.find((r) => r.id === 2).members, 900);
assert.deepEqual(m.assignableRoles(roles, 200).map((r) => r.id), [3, 2], "below my rank, never Guest");
assert.deepEqual(m.assignableRoles(roles, 255).map((r) => r.id), [4, 3, 2], "never the owner role");

// ── me ──
const owner = m.parseMe({ isOwner: true, userRole: { role: { id: 5, rank: 255 } }, permissions: {} }, 10);
assert.equal(owner.owner, true); assert.equal(owner.changeRank, true); assert.equal(owner.remove, true); assert.equal(owner.viewAudit, true);
const mod = m.parseMe({ userRole: { role: { id: 3, rank: 100 } }, permissions: { groupMembershipPermissions: { changeRank: true, removeMembers: false }, groupManagementPermissions: { viewAuditLogs: false } } }, 11);
assert.equal(mod.owner, false); assert.equal(mod.changeRank, true); assert.equal(mod.remove, false); assert.equal(mod.viewAudit, false); assert.equal(mod.rank, 100);
assert.equal(m.parseMe(null, 1), null);

// ── members ──
const all = m.parseMembers({ data: [
  { user: { userId: 10, username: "boss", displayName: "Boss" }, role: { id: 5, name: "Owner", rank: 255 } },
  { user: { userId: 11, username: "mod1", displayName: "Moddy", hasVerifiedBadge: true }, role: { id: 3, name: "Mod", rank: 100 } },
  { user: { userId: 12, username: "alice", displayName: "Alice" }, role: { id: 2, name: "Member", rank: 1 } },
  { user: { userId: 13, username: "bob", displayName: "Bobby" }, role: { id: 2, name: "Member", rank: 1 } },
  { user: { username: "noid" }, role: { id: 2 } }] });
assert.equal(all.length, 4); assert.equal(all[1].verified, true);
const byRole = m.parseMembers({ data: [{ userId: 20, username: "carl", displayName: "Carl" }] }, roles.find((r) => r.id === 3));
assert.deepEqual([byRole[0].roleId, byRole[0].role, byRole[0].rank], [3, "Mod", 100], "per-role rows take the role from the caller");
assert.equal(m.mergeMembers(all, [all[0], ...byRole]).length, 5, "merge drops repeats");
assert.deepEqual(m.filterMembers(all, { roleId: 2 }).map((x) => x.userId), [12, 13]);
assert.deepEqual(m.filterMembers(all, { q: "BOB" }).map((x) => x.userId), [13]);
assert.deepEqual(m.filterMembers(all, { q: "12" }).map((x) => x.userId), [12], "by id");
const lo = m.parseLastOnline({ userPresences: [{ userId: 12, lastOnline: "2026-12-01T10:00:00Z" }, { userId: 13, lastOnline: "junk" }] });
assert.equal(lo.get(12), "2026-12-01T10:00:00.000Z"); assert.equal(lo.has(13), false);
const csv = m.membersCsv(all.slice(2, 3), lo).split("\r\n");
assert.equal(csv[0], "User ID,Username,Display name,Role,Rank,Role ID,Verified,Last online (UTC),Profile");
assert.equal(csv[1], "12,alice,Alice,Member,1,2,false,2026-12-01T10:00:00.000Z,https://www.roblox.com/users/12/profile");

// ── bulk guard ──
const r3 = roles.find((r) => r.id === 3), r4 = roles.find((r) => r.id === 4), r5 = roles.find((r) => r.id === 5);
let p = m.planBulk([...all, all[2]], owner, { kind: "role", role: r3 });
assert.deepEqual(p.ok.map((x) => x.userId), [12, 13], "never myself, never someone already in the role, no duplicates");
assert.deepEqual(p.skipped.map((s) => [s.m.userId, s.why]), [[10, "you"], [11, "already in that role"]]);
assert.match(m.planBulk(all, owner, { kind: "role", role: r5 }).error, /below your own rank/, "nobody can hand out the owner role");
p = m.planBulk(all, { ...mod, userId: 11 }, { kind: "role", role: { id: 2, name: "Member", rank: 1, members: 0 } });
assert.deepEqual(p.ok.map((x) => x.userId), [], "a mod only reaches lower ranks, and they are already Members");
assert.match(m.planBulk(all, mod, { kind: "role", role: r4 }).error, /below your own rank/);
assert.match(m.planBulk(all, mod, { kind: "exile" }).error, /cannot remove/);
p = m.planBulk(all, owner, { kind: "exile" });
assert.deepEqual(p.ok.map((x) => x.userId), [11, 12, 13]);
assert.ok(!p.ok.some((x) => x.rank >= 255), "the owner can never be reached");
assert.match(m.planBulk(all, { ...owner, changeRank: false }, { kind: "role", role: r3 }).error, /cannot change ranks/);

// ── permissions ──
const pa = m.flattenPerms({ groupId: 1, role: { id: 3 }, permissions: { groupMembershipPermissions: { changeRank: true, removeMembers: false }, groupEconomyPermissions: { spendGroupFunds: false }, junk: 5 } });
const pb = m.flattenPerms({ permissions: { groupMembershipPermissions: { changeRank: true, removeMembers: true }, groupEconomyPermissions: { spendGroupFunds: false } } });
assert.deepEqual(Object.keys(pa).sort(), ["groupEconomyPermissions.spendGroupFunds", "groupMembershipPermissions.changeRank", "groupMembershipPermissions.removeMembers"]);
const mat = m.permMatrix([pa, pb, null]);
assert.equal(mat.length, 3);
const kick = mat.find((r) => r.key.endsWith("removeMembers"));
assert.deepEqual([kick.group, kick.label, kick.values], ["Members", "Kick members", [false, true, null]]);
assert.deepEqual(m.permMatrix([pa, pb], true).map((r) => r.label), ["Kick members"], "only the differences");
// absent key = unknown, never "No" (regression: a key only one role had exported as "no"); Only differences = confirmed only
const gap = m.permMatrix([{ "groupMembershipPermissions.banMembers": true, "groupMembershipPermissions.changeRank": true }, { "groupMembershipPermissions.changeRank": false }]);
assert.deepEqual(gap.map((r) => r.values), [[true, null], [true, false]]);
assert.equal(m.permsCsv([r3, r4], gap).split("\r\n")[1], "Members,Ban members,yes,");
assert.deepEqual(m.permMatrix([{ "a.b": true }, {}], true), [], "unknown vs known is not a confirmed difference");
assert.deepEqual(m.permMatrix([{ "a.b": true, "a.c": true }, { "a.c": false }], true).map((r) => r.key), ["a.c"], "real true/false difference kept");
// Compare / With: a pair only for two explicit, different picks, in picked order (not rank order)
const prs = [{ id: 9, name: "Owner", rank: 255 }, { id: 2, name: "Member", rank: 1 }];
assert.equal(m.comparePair(prs, "2", ""), null, "With not picked");
assert.equal(m.comparePair(prs, "all", "9"), null); assert.equal(m.comparePair(prs, "2", "2"), null); assert.equal(m.comparePair(prs, "2", "7"), null);
assert.deepEqual(m.comparePair(prs, "2", "9").map((r) => r.id), [2, 9]);
assert.equal(m.permCount(pb), 2); assert.equal(m.permCount(null), 0);
assert.equal(m.permsCsv([r3, r4], m.permMatrix([pa, pb], true)).split("\r\n")[1], "Members,Kick members,no,yes");

// ── audit log ──
const audit = m.parseAudit({ data: [
  { actor: { user: { userId: 10, username: "boss" }, role: { name: "Owner" } }, actionType: "ChangeRank", description: { TargetName: "alice", OldRoleSetName: "Member", NewRoleSetName: "Mod" }, created: "2026-12-10T10:00:00Z" },
  { actor: { user: { userId: 11, username: "mod1" }, role: { name: "Mod" } }, actionType: "RemoveMember", description: { TargetName: "spammer" }, created: "2026-12-12T10:00:00Z" },
  { actor: {}, actionType: "X", created: "bad" }] });
assert.equal(audit.length, 2);
assert.equal(audit[0].text, "Target Name: alice; Old Role Set Name: Member; New Role Set Name: Mod");
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
assert.deepEqual(m.filterAudit(audit, { q: "spammer" }).map((r) => r.actor), ["mod1"]);
assert.deepEqual(m.filterAudit(audit, { type: "ChangeRank" }).map((r) => r.actor), ["boss"]);
assert.deepEqual(m.filterAudit(audit, { from: "2026-12-11", dayOf: utcDay }).map((r) => r.actor), ["mod1"]);
assert.deepEqual(m.filterAudit(audit, { q: "change rank" }).map((r) => r.actor), ["boss"], "matches the readable action name");
assert.equal(m.auditLabel("UpdateRoleSetPermissions"), "Update Role Permissions");
assert.deepEqual(m.auditCounts([...audit, audit[0]]), [{ type: "ChangeRank", count: 2 }, { type: "RemoveMember", count: 1 }]);
assert.equal(m.auditCsv(audit.slice(1)).split("\r\n")[1], "2026-12-12T10:00:00.000Z,11,mod1,Mod,RemoveMember,Target Name: spammer");
assert.equal(m.describe({ A: null, B: "", C: { x: 1 } }), 'C: {"x":1}');

// new: at most 500 in one run
const crowd = Array.from({ length: 501 }, (_, i) => ({ userId: 1000 + i, username: "u" + i, displayName: "U", roleId: 2, role: "Member", rank: 1, verified: false }));
assert.match(m.planBulk(crowd, owner, { kind: "exile" }).error, /at most 500/);
assert.equal(m.planBulk(crowd.slice(1), owner, { kind: "exile" }).ok.length, 500);
// the report for agents keeps its format
const snap = m.snapshot(5, 10, r3, r4, new Map([[3, pa]]), 0);
assert.deepEqual(snap, { kind: "roxtra.roleCompare", version: 1, takenAt: "1970-01-01T00:00:00.000Z", groupId: 5, viewerId: 10, from: 3, to: 4, roles: [{ id: 3, name: "Mod", rank: 100, permissions: pa }, { id: 4, name: "Admin", rank: 200, permissions: null }] });

// before roles are trusted or shared: only another account, or nobody, is called a change (break: no answer from Roblox said as "account changed")
fakePage("https://www.roblox.com/communities/configure?id=5"); fakeChrome(); globalThis.performance.getEntriesByType ??= () => [];
const { stale } = await load("features/communities/config-tabs.ts");
const says = (answer, gid = 5) => { fakeRoblox(() => answer); return stale({ life: new AbortController(), gid, me: 10 }); };
assert.equal(await says({ json: { id: 10 } }), "");
for (const x of [{ json: { id: 11 } }, { status: 401 }]) assert.match(await says(x), /account or page changed/);
assert.match(await says({ json: { id: 10 } }, 6), /account or page changed/, "another community on screen");
for (const x of ["lost", { status: 500 }, { json: {} }]) assert.match(await says(x), /^Roblox couldn't say who is logged in/);
