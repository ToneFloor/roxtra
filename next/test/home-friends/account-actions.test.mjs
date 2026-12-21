// Everything here can change the account. Each test names the break it catches.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load } from "../kit.mjs";

const bulk = await load("features/home-friends/friends/bulk-run.ts"), privacy = await load("features/home-friends/home/privacy-model.ts");
const refuse = (status) => { throw Object.assign(new Error("x"), { status }); };
/** Removes `users` as account 10 while Roblox answers `answer(user)`. `who`: the account Roblox says is signed in. */
async function remove(users, answer = () => ({ json: {} }), { who = () => 10, life = new AbortController(), step } = {}) {
  fakePage(); fakeChrome(); globalThis.performance.getEntriesByType ??= () => [];
  const sent = [], gone = [];
  fakeRoblox((q) => { const user = Number(/users\/(\d+)\/unfriend$/.exec(q.url)?.[1]); if (!user) return { json: { id: who(sent), name: "me" } }; sent.push(user); return answer(user, life); });
  const { removeFriends } = await load("features/home-friends/friends/unfriend.ts");
  const all = await removeFriends(life, 10, users, { gap: 1, gone: (id) => gone.push(id), step });
  return { sent, gone, states: all.map((r) => [r.item, r.outcome.state]) };
}

test("each person once, in order, and saved at once (break: a person sent twice, or saved without Roblox's yes)", async () => {
  const at = [], r = await remove([5, 6, 5, 7], (id) => (id === 6 ? { status: 500 } : { json: {} }), { step: (d, n) => at.push(`${d}/${n}`) });
  assert.deepEqual(r.sent, [5, 6, 7]); assert.deepEqual(r.gone, [5, 7]); assert.deepEqual(at, ["1/3", "2/3", "3/3"]);
});
test("no clear answer: said as unknown, sent once, not saved as removed, the run goes on (break: a blind retry)", async () => {
  const r = await remove([1, 2], (id) => (id === 1 ? "lost" : { json: {} }));
  assert.deepEqual(r.sent, [1, 2]); assert.deepEqual(r.states, [[1, "unknown"], [2, "done"]]); assert.deepEqual(r.gone, [2]);
});
test("another account signed in: nothing more is sent (break: going on with the wrong account)", async () => {
  assert.deepEqual((await remove([1, 2, 3], undefined, { who: () => 11 })).sent, []);
  const r = await remove([1, 2, 3], undefined, { who: (sent) => (sent.length ? 11 : 10) });
  assert.deepEqual(r.sent, [1]); assert.deepEqual(r.states, [[1, "done"], [2, "refused"]]);
});
test("Stop: nothing is sent after it (break: Stop only checked at the start)", async () => {
  const r = await remove([1, 2, 3], (id, life) => { if (id === 2) setTimeout(() => life.abort()); return { json: {} }; });
  assert.ok(!r.sent.includes(3), `sent ${r.sent}`); assert.deepEqual(r.gone[0], 1);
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

// Breaks if: a half finished privacy change is reported as "nothing changed", or a request without an answer as a refusal.
test("privacy: the message says what changed, what did not, and what nobody knows", async () => {
  const { privacyResult, runPrivacy } = await load("features/home-friends/home/privacy-model.ts");
  const plan = [{ key: "whoCanJoinMeInExperiences", from: "All", to: "Friends" }, { key: "whoCanSeeMyOnlineStatus", from: "AllUsers", to: "Friends" }];
  let n = 0;
  const half = await runPrivacy(plan, async () => { if (++n === 2) throw new Error("no"); });
  assert.deepEqual([half.done.length, half.stopped?.key], [1, "whoCanSeeMyOnlineStatus"]);
  const refused = privacyResult(half, { unclear: false, message: "Roblox said no." }), unknown = privacyResult(half, { unclear: true, message: "" });
  assert.equal(refused.good, false);
  assert.match(refused.text, /^Changed: Who can join me in experiences: Friends\. Not changed: Who can see my online status\. Roblox said no\./);
  assert.match(unknown.text, /may have been saved, Roblox did not answer: Who can see my online status: Friends/);
  const all = privacyResult(await runPrivacy(plan, async () => {}), null);
  assert.equal(all.good, true); assert.doesNotMatch(all.text, /Not changed|may have/);
});

// Breaks if: core's "refused" or "unknown" answer counts as done, or an unknown one is called a refusal.
test("only a certain answer counts as done", async () => {
  const { must, NotDone } = await load("features/home-friends/data/outcome.ts");
  assert.equal(must({ state: "done", value: 5 }), 5);
  assert.throws(() => must({ state: "refused", why: "account", status: 0, retryAfter: null }), (e) => e instanceof NotDone && !e.unclear && /Another account/.test(e.message));
  assert.throws(() => must({ state: "unknown", status: 504 }), (e) => e.unclear && /may have worked/.test(e.message));
});

/** Runs `go` from friend-actions.ts as account 10 on person 42. `status`: what Roblox says right now. Gives what was sent. */
async function onProfile(go, status, { who = 10, answer = () => ({ json: {} }) } = {}) {
  fakePage(); fakeChrome(); globalThis.performance.getEntriesByType ??= () => [];
  const sent = [];
  fakeRoblox((q) => {
    if (q.method === "POST") { sent.push(q.url.replace("https://friends.roblox.com/v1", "")); return answer(); }
    if (/statuses\?|trusted-friends\/42\/status/.test(q.url)) return status === "lost" ? "lost" : { json: status };
    return { json: { id: who, name: "me" } };
  });
  const m = await load("features/home-friends/profile/friend-actions.ts");
  return { sent, out: await go(m, new AbortController()).catch((e) => e) };
}
const waiting = (status) => ({ data: [{ id: 42, status }] });
test("cancel a request: sent only while it is still waiting, so a new friend is never removed (break: trusting the page)", async () => {
  const cancel = (m, life) => m.cancelRequest(life, 10, 42);
  assert.deepEqual(await onProfile(cancel, waiting("RequestSent")), { sent: ["/users/42/unfriend"], out: "sent" });
  for (const odd of [waiting("Friends"), waiting("RequestReceived"), waiting(2), { data: [{ id: 43, status: "RequestSent" }] }, {}, "lost"]) assert.deepEqual(await onProfile(cancel, odd), { sent: [], out: "answered" }, JSON.stringify(odd));
  const other = await onProfile(cancel, waiting("RequestSent"), { who: 11 });
  assert.deepEqual(other.sent, []); assert.match(other.out.message, /Another account/);
  const lost = await onProfile(cancel, waiting("RequestSent"), { answer: () => "lost" });
  assert.equal(lost.sent.length, 1, "never sent twice"); assert.equal(lost.out.unclear, true);
});
test("trusted friend: only what the live status allows is sent, as the account that pressed (break: sending from an old screen)", async () => {
  const send = (a) => (m, life) => m.sendTrust(life, 10, 42, a);
  assert.deepEqual(await onProfile(send("add"), { status: "Friends" }), { sent: ["/users/42/send-trusted-friend-request"], out: "sent" });
  assert.deepEqual(await onProfile(send("remove"), { status: "TrustedFriends" }), { sent: ["/users/42/remove-trusted-friend"], out: "sent" });
  for (const [a, st] of [["add", "TrustedFriends"], ["accept", "Friends"], ["remove", "NotFriends"], ["decline", "Odd"]]) assert.deepEqual(await onProfile(send(a), { status: st }), { sent: [], out: "changed" }, `${a} while ${st}`);
  assert.deepEqual((await onProfile(send("add"), "lost")).sent, []);
  assert.deepEqual((await onProfile(send("add"), { status: "Friends" }, { who: 11 })).sent, []);
});
