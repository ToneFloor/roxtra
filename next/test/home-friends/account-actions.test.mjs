// Everything here can change the account. Each test names the break it catches.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";

const bulk = await load("features/home-friends/friends/bulk-run.ts"), privacy = await load("features/home-friends/home/privacy-model.ts");
const sleep = async () => {}, refuse = (status) => { throw Object.assign(new Error("x"), { status }); };

test("no clear answer: said as unknown, sent once, the run goes on (break: a blind retry)", async () => {
  const sent = [];
  const r = await bulk.runBulkUnfriend([1, 2], async (id) => { sent.push(id); if (id === 1) throw new TypeError("Failed to fetch"); }, { sleep });
  assert.deepEqual(sent, [1, 2]);
  assert.deepEqual(r, { done: [2], failed: [], unknown: [1], skipped: [] });
});

test("another account signed in: the rest is skipped (break: going on with the wrong account)", async () => {
  const sent = [];
  const r = await bulk.runBulkUnfriend([1, 2, 3], async (id) => { if (id === 2) refuse(401); sent.push(id); }, { sleep });
  assert.deepEqual(sent, [1]); assert.deepEqual(r.skipped, [3]);
});

test("Stop is asked right before every request, also after the wait between people", async () => {
  const sent = []; let stop = false;
  const r = await bulk.runBulkUnfriend([1, 2], async (id) => { sent.push(id); }, { sleep: async () => { stop = true; }, stopped: () => stop });
  assert.deepEqual(sent, [1]); assert.deepEqual(r.skipped, [2]);
});

test("each removed person is saved at once, and a failed save does not count as a refused removal", async () => {
  const saved = [];
  await bulk.runBulkUnfriend([1, 2, 3], async (id) => { if (id === 2) refuse(500); }, { sleep, onDone: (id) => { saved.push(id); } });
  assert.deepEqual(saved, [1, 3]);
  await assert.rejects(bulk.runBulkUnfriend([1], async () => {}, { sleep, onDone: async () => { throw new Error("disk"); } }), /disk/);
});

test("the people come from Roblox's list, never from the ids alone; changing the picks later changes nothing", async () => {
  const picks = new Set([2, 99]), who = bulk.resolveSelection([{ id: 1, name: "a" }, { id: 2, name: "b" }], picks);
  picks.add(1);
  assert.deepEqual(who, [{ id: 2, name: "b" }]);
});

const all = [
  { key: "whoCanJoinMeInExperiences", current: "All", options: ["All", "Friends", "NoOne"].map((value) => ({ value, label: value })) },
  { key: "whoCanSeeMyOnlineStatus", current: "AllUsers", options: ["AllUsers", "Friends", "NoOne"].map((value) => ({ value, label: value })) },
];
test("privacy: a refusal between two changes stops there and says which one was made", async () => {
  const plan = privacy.planPrivacy("whoCanSeeMyOnlineStatus", "Friends", all), sent = [];
  assert.equal(plan.length, 2);
  const r = await privacy.runPrivacy(plan, async (c) => { if (sent.push(c.key) === 2) refuse(401); });
  assert.deepEqual(sent, ["whoCanJoinMeInExperiences", "whoCanSeeMyOnlineStatus"], "join is narrowed first");
  assert.deepEqual(r.done, [plan[0]]); assert.equal(r.stopped, plan[1]); assert.equal(r.error.status, 401);
});
test("privacy: the first refusal sends nothing more", async () => {
  let sent = 0;
  const r = await privacy.runPrivacy(privacy.planPrivacy("whoCanSeeMyOnlineStatus", "NoOne", all), async () => { sent++; refuse(403); });
  assert.equal(sent, 1); assert.deepEqual(r.done, []);
});
