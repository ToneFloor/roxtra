// Everything here can change the account. Each test names the break it catches.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load, startWorker } from "../kit.mjs";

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
  const { privacyResult, runPrivacy, settingTitle } = await load("features/home-friends/home/privacy-model.ts");
  const plan = [{ key: "whoCanJoinMeInExperiences", from: "All", to: "Friends" }, { key: "whoCanSeeMyOnlineStatus", from: "AllUsers", to: "Friends" }];
  let n = 0;
  const half = await runPrivacy(plan, async () => { if (++n === 2) throw new Error("no"); });
  assert.deepEqual([half.done.length, half.stopped?.key], [1, "whoCanSeeMyOnlineStatus"]);
  const refused = privacyResult(half, { unclear: false, message: "Roblox said no." }), unknown = privacyResult(half, { unclear: true, message: "" });
  assert.equal(refused.good, false);
  const [join, online] = plan.map((c) => settingTitle(c.key)); assert.notEqual(join, online);
  assert.ok(refused.text.startsWith(`Changed: ${join}: Friends. Not changed: ${online}. Roblox said no.`), refused.text);
  assert.ok(unknown.text.includes(`may have been saved, Roblox did not answer: ${online}: Friends`), unknown.text);
  const all = privacyResult(await runPrivacy(plan, async () => {}), null);
  assert.equal(all.good, true); assert.doesNotMatch(all.text, /Not changed|may have/);
});

// Breaks if: closing the panel stops a change that got its yes, or keeps its answer back, or a closed panel's buttons are drawn for ever.
test("privacy: the panel closes right after the yes: the change is still sent and said, and nobody draws its buttons any more", async () => {
  fakePage(); const life = new AbortController(), shown = new AbortController(), made = [], drawn = [], sent = [], said = []; let items, yes;
  globalThis.__ui = { button: (o) => { const el = { isConnected: true }; made.push(o); return { el, set: () => drawn.push(el) }; }, menu: (o) => { items = o.items; }, confirm: () => new Promise((go) => { yes = go; }), toast: (o) => said.push(o.text), write: (l, body) => { l.signal.throwIfAborted(); sent.push(body); } };
  const { privacyButtons } = await load("features/home-friends/home/privacybuttons.shared.ts", { stub: {
    "core": "export const h = () => ({});", "core/net": `export const read = async () => ${JSON.stringify(all)}, write = async (life, url, o) => { globalThis.__ui.write(life, o.body); return { state: "done" }; };`, "ui": "export const button = (o) => globalThis.__ui.button(o);", "ui/icons": "export const iDown = '';",
    "ui/float.shared": "export const openMenu = (at, o) => globalThis.__ui.menu(o);", "ui/toast.shared": "export const toast = (o) => globalThis.__ui.toast(o);", "ui/window.shared": "export const confirm = () => globalThis.__ui.confirm();" } });
  const old = privacyButtons(life, 10, false, shown.signal); made[0].onPress(); await later(5); items.find((i) => i.label === "Friends").onPress(); await later(5);
  shown.abort(); drawn.length = 0; const [join] = privacyButtons(life, 10); yes(true); await later(5);
  assert.deepEqual(sent, [{ whoCanJoinMeInExperiences: "Friends" }]); assert.match(said.join(), /Friends/); assert.ok(drawn.includes(join) && !drawn.some((el) => old.includes(el)));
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
  for (const odd of [waiting("Friends"), waiting("RequestReceived")]) assert.deepEqual(await onProfile(cancel, odd), { sent: [], out: "answered" }, JSON.stringify(odd));
  for (const odd of [waiting(2), { data: [{ id: 43, status: "RequestSent" }] }, {}]) { const r = await onProfile(cancel, odd); assert.deepEqual([r.sent, r.out instanceof Error], [[], true], `no word about this user: not known, ${JSON.stringify(odd)}`); }
  const blind = await onProfile(cancel, "lost"); assert.deepEqual([blind.sent, blind.out instanceof Error], [[], true], "no answer: nothing is sent, and it is an error");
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

/** Asks to unfriend 42 on their profile, as account 10. The page still holds the profile of 99: its Unfriend button removes 99. */
async function unfriendOnProfile({ yes = true, who = 10, answer = () => ({ json: {} }), during, life = new AbortController() } = {}) {
  const page = fakePage("https://www.roblox.com/users/42/profile"), sent = [], said = [], asked = [];
  fakeChrome({ local: { "rx.us.mig.fr": { to: 10 }, "roxtra.friends.track@10": { snapshot: [{ id: 42, name: "them" }, { id: 99, name: "old" }], gone: [] } } });
  globalThis.performance.getEntriesByType ??= () => [];
  fakeRoblox((q) => {
    const user = Number(/users\/(\d+)\/unfriend$/.exec(q.url)?.[1]);
    if (user) { sent.push(user); return answer(); }
    return { json: q.method === "POST" ? { data: [{ id: 42, name: "them", displayName: "Them" }] } : { id: who, name: "me" } };
  });
  const native = page.el("button", {}, "Unfriend"); native.click = () => native.dispatchEvent(new Event("click"));
  native.addEventListener("click", () => sent.push(99));
  page.body.append(page.el("div", { class: "user-profile-header" }, native));
  await startWorker(); // it does the saving
  const { ask, settingsReady } = await load(null, { code: 'export { ask } from "./features/home-friends/profile/unfriend-ask"; export { settingsReady } from "./core";' });
  await settingsReady();
  await ask(life, 10, 42, { confirm: async (o) => { asked.push(o.body.textContent); during?.(page); return yes; }, toast: (o) => { said.push(o.text); return { close() { said.splice(said.indexOf(o.text), 1); } }; } });
  return { sent, asked: asked.join(), said: said.join(), left: globalThis.chrome.storage.local.data["roxtra.friends.track@10"].snapshot.map((f) => f.id) };
}
test("Unfriend on a profile: the id in the question is sent, whoever the page's button belongs to (break: pressing Roblox's button after Yes)", async () => {
  const r = await unfriendOnProfile();
  assert.deepEqual(r.sent, [42]); assert.match(r.asked, /them/i); assert.deepEqual(r.left, [99], "42 is never listed as gone"); assert.match(r.said, /^Unfriended Them/, "by name: another profile may be open by then");
});
test("Unfriend on a profile: nothing without a Yes, on another page or as another account (break: a check left out after the question)", async () => {
  assert.deepEqual((await unfriendOnProfile({ yes: false })).sent, []);
  const moved = await unfriendOnProfile({ during: (p) => p.go("/users/99/profile") });
  assert.deepEqual(moved.sent, []); assert.match(moved.said, /Nothing was changed/);
  const other = await unfriendOnProfile({ who: 11 });
  assert.deepEqual(other.sent, []); assert.match(other.said, /Another account/); assert.deepEqual(other.left, [42, 99]);
});
test("Unfriend on a profile: a refusal and a lost answer are told apart, and neither is sent twice (break: saying it worked)", async () => {
  const no = await unfriendOnProfile({ answer: () => ({ status: 400 }) });
  assert.deepEqual(no.sent, [42]); assert.match(no.said, /^Not unfriended/); assert.deepEqual(no.left, [42, 99]);
  const lost = await unfriendOnProfile({ answer: () => "lost" });
  assert.deepEqual(lost.sent, [42]); assert.match(lost.said, /may have worked/);
  const life = new AbortController(), left = await unfriendOnProfile({ life, answer: () => { life.abort(); return { status: 400 }; } });
  assert.deepEqual(left.sent, [42]); assert.match(left.said, /^Not unfriended/, "also when the page was left meanwhile");
});
