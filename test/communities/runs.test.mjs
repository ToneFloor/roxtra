// Leaving communities and changing members: everything here changes the account. Each test names the break it catches.
// Ported from test/unit/groupextras.test.mjs (leaveCandidates, resolveLeave).
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";
const v = await load("features/communities/leaving.ts"), l = await load("features/communities/list.ts"), o = await load("features/communities/outcome.ts"), mem = await load("features/communities/members.ts");

const rows = { data: [{ group: { id: 10, name: "zeta" }, role: { rank: 1, name: "Member" } }, { group: { id: 11, name: "Mine" }, role: { rank: 255, name: "Owner" } }, { group: { id: 12, name: "alpha" }, role: { rank: 50, name: "Mod" } }, { group: { id: 13, name: "Also mine", owner: { userId: 7 } }, role: { rank: 254, name: "Holder" } }] };
const cand = v.leaveCandidates(l.parseMine(rows, 7).values());
test("owned communities are never offered, and can't slip in", () => {
  assert.deepEqual(cand.map((c) => c.id), [12, 10]);
  assert.deepEqual(v.resolveLeave([10, 11, 99], cand).map((c) => c.id), [10]); assert.deepEqual(v.resolveLeave([], cand), []);
  const picked = new Set([10]), who = v.resolveLeave(picked, cand); picked.add(12);
  assert.deepEqual(who.map((c) => c.id), [10], "ticking after the confirm changes nothing");
});
test("the tool is on the bare list only", () => {
  assert.equal(v.isListPath("/communities"), true); assert.equal(v.isListPath("/groups/"), true); assert.equal(v.isListPath("/de/communities"), true);
  assert.equal(v.isListPath("/communities/12/x"), true); assert.equal(v.isListPath("/communities/12"), true);
  assert.equal(v.isListPath("/communities/configure"), false); assert.equal(v.isListPath("/communities/create"), false); assert.equal(v.isListPath("/communities/12/x/y"), false);
});

const ME = 7;
/** Runs one of the two with Roblox answering `answer(request, how many were sent)`. `who`: who Roblox says is signed in. */
async function run(kind, list, answer = () => ({ json: {} }), { who = () => ME, life = new AbortController(), here = () => true, action = { kind: "exile" }, onResult } = {}) {
  fakePage(); fakeChrome(); globalThis.performance.getEntriesByType ??= () => [];
  const sent = [];
  fakeRoblox((q) => { if (q.url.endsWith("/users/authenticated")) return { json: { id: who(sent), name: "me" } }; sent.push(`${q.method} ${q.url.replace(/^.*\/groups\//, "")}${q.body ? " " + JSON.stringify(q.body) : ""}`); return answer(q, sent.length, life); });
  const r = await load("features/communities/runs.ts"), opt = { gap: 1, onResult };
  const got = await (kind === "leave" ? r.leaveAll(life, ME, list, opt) : r.changeMembers(life, { gid: 5, me: ME, here }, action, list, opt));
  return { sent, got, t: o.tally(list, got) };
}
const three = [1, 2, 3].map((id) => ({ id, name: `c${id}`, role: "" })), people = [21, 22, 23].map((userId) => ({ userId, username: `u${userId}`, displayName: "", roleId: 2, role: "Member", rank: 1, verified: false }));

test("leave: your own membership of each one, once, in order", async () => {
  const r = await run("leave", three);
  assert.deepEqual(r.sent, ["DELETE 1/users/7", "DELETE 2/users/7", "DELETE 3/users/7"]); assert.equal(r.t.done.length, 3);
});
test("exile and role change send the confirmed members and nothing else", async () => {
  assert.deepEqual((await run("members", people)).sent, ["DELETE 5/users/21", "DELETE 5/users/22", "DELETE 5/users/23"]);
  assert.deepEqual((await run("members", people.slice(0, 1), undefined, { action: { kind: "role", role: { id: 9, name: "Mod", rank: 50, members: 1 } } })).sent, ['PATCH 5/users/21 {"roleId":9}']);
});
test("no clear answer: sent once, said as unknown, the run goes on (break: a blind retry, or calling it failed)", async () => {
  for (const kind of ["leave", "members"]) {
    const list = kind === "leave" ? three : people, r = await run(kind, list, (_, n) => (n === 1 ? "lost" : { json: {} }));
    assert.equal(r.sent.length, 3); assert.equal(new Set(r.sent).size, 3); assert.deepEqual(r.t.unknown, [list[0]]);
    assert.match(o.afterRun("Left", 3, r.t, (x) => x.name ?? x.username), /^Left 2 of 3\. 1 may or may not have worked, check them on Roblox: (c1|u21)\.$/);
  }
});
test("a refusal is not a success and not repeated", async () => {
  const r = await run("leave", three, (_, n) => (n === 2 ? { status: 403 } : { json: {} }));
  assert.equal(r.sent.length, 3); assert.deepEqual(r.t.refused, [{ item: three[1], why: "Roblox said no (403)" }]); assert.equal(r.t.done.length, 2);
});
test("another account signed in: nothing is sent, also when it changes half way (break: checking only at the start)", async () => {
  for (const kind of ["leave", "members"]) {
    const list = kind === "leave" ? three : people;
    assert.deepEqual((await run(kind, list, undefined, { who: () => 8 })).sent, []);
    const r = await run(kind, list, undefined, { who: (sent) => (sent.length ? 8 : ME) });
    assert.equal(r.sent.length, 1); assert.equal(r.t.done.length, 1); assert.equal(r.t.left.length, 1); assert.equal(r.t.refused[0].why, "another account is logged in");
  }
});
test("another community on screen, or Stop out of sight: the run ends before the next request", async () => {
  let ok = true;
  const r = await run("members", people, undefined, { here: () => ok, onResult: () => { ok = false; } });
  assert.deepEqual(r.sent, ["DELETE 5/users/21"]); assert.deepEqual(r.t.left, people.slice(1));
  assert.deepEqual((await run("members", people, undefined, { here: () => false })).sent, []);
});
test("Stop: nothing is sent after it, and what was done is still told", async () => {
  const life = new AbortController(), r = await run("leave", three, undefined, { life, onResult: (_, n) => { if (n === 1) life.abort(); } });
  assert.equal(r.sent.length, 1); assert.equal(o.afterRun("Left", 3, r.t, (x) => x.name), "Left 1 of 3. 2 not done.");
});

test("a member whose rank is not known is never touched (break: unknown read as rank 0, so below everybody)", () => {
  const me = { userId: ME, rank: 200, owner: false, changeRank: true, remove: true, viewAudit: false, money: false };
  const odd = mem.parseMembers({ data: [{ user: { userId: 30, username: "x" } }, { user: { userId: 31, username: "y" }, role: { id: 2, name: "Member", rank: 1 } }] });
  const p = mem.planBulk(odd, me, { kind: "exile" });
  assert.deepEqual(p.ok.map((m) => m.userId), [31]); assert.equal(p.skipped[0].m.userId, 30); assert.ok(p.skipped[0].why);
});

test("no rank and no owner in the answer: maybe yours, so not offered (break: unknown read as 'not the owner')", () => {
  const all = l.parseMine({ data: [{ group: { id: 20, name: "a" }, role: { name: "Owner" } }, { group: { id: 21, name: "b", owner: { userId: 99 } }, role: {} }, { group: { id: 22, name: "c", owner: null }, role: { rank: 1 } }] }, 7);
  assert.equal(all.get(20).owned, null); assert.deepEqual(v.leaveCandidates(all.values()).map((c) => c.id), [21, 22]);
});
