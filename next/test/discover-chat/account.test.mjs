// Account actions and the watch lists, with Roblox replaced: whose account a change is for, what counts as done, and that no watch list is lost.
import assert from "node:assert/strict";
import t from "node:test";
import { fakeChrome, later } from "../kit.mjs";
import { loadFaked, net } from "./fake.mjs";

const ITEMS = "rx.nt.items@7", MARK = { "rx.us.mig.nt": { to: 7, at: 1 }, "rx.us.mig.fr": { to: 7, at: 1 } };
const start = (local = {}) => fakeChrome({ local: { ...MARK, ...local } }).storage.local.data;

t("what write() says becomes: done, refused (nothing happened) or unknown (it may have)", async () => {
  const { done, mayHaveWorked } = await loadFaked("net.ts"), fail = (o) => done(Promise.resolve(o)).then(() => assert.fail("must reject"), (e) => e);
  assert.equal(await done(Promise.resolve({ state: "done", value: 5 })), 5);
  assert.equal(mayHaveWorked(await fail({ state: "unknown", status: 0 })), true);
  for (const why of ["account", "rate", "challenge", "answer", "unchecked", "cancelled"]) { const e = await fail({ state: "refused", why, status: 0, retryAfter: null }); assert.equal(mayHaveWorked(e), false); assert.ok(e.message.length > 5); }
});
t("another account signed in half way: chat and messages stop, and only what Roblox took counts", async () => {
  const { done, mayHaveWorked } = await loadFaked("net.ts"), { markAll, markedText } = await loadFaked("chat/model.ts"), M = await loadFaked("messages/model.ts");
  let n = 0;
  const send = () => done(Promise.resolve(++n > 1 ? { state: "refused", why: "account", status: 0, retryAfter: null } : { state: "done", value: {} })), ids = Array.from({ length: 60 }, (_, i) => i + 1);
  const chat = await markAll(ids.map(String), { send, stop: () => false, pause: async () => {}, mayHaveWorked });
  assert.deepEqual([chat.done, chat.end, n, markedText(chat, true)], [20, "refused", 2, "20 of 60 marked"]);
  n = 0;
  const mail = await M.runAction("archive", ids, send, mayHaveWorked);
  assert.deepEqual([mail.done.length, mail.failed, mail.end, n], [20, 40, "partly", 2]);
});

t("watch lists: two tabs at once keep both changes, a full list refuses, the target is checked", async () => {
  const data = start(), [a, b] = await Promise.all([loadFaked("notify/activity.ts"), loadFaked("notify/activity.ts")]);
  await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b).changeActivity(7, { type: "watch", id: i + 1, item: "Asset", name: `I${i}` })));
  assert.equal(data[ITEMS].length, 20);
  await assert.rejects(a.changeActivity(7, { type: "watch", id: 99, item: "Asset", name: "x" }), /20 items already/);
  await a.changeActivity(7, { type: "watch", id: 3, item: "Asset", name: "again" }); assert.equal(data[ITEMS].length, 20, "twice the same: no error, no double");
  for (const target of [-1, 1.5, NaN, "5"]) await assert.rejects(a.changeActivity(7, { type: "target", id: 3, item: "Asset", target }), /whole number/);
  await a.changeActivity(7, { type: "target", id: 3, item: "Asset", target: 50 });
  assert.deepEqual([data[ITEMS].find((w) => w.id === 3).target, data[ITEMS].filter((w) => w.target !== null).length], [50, 1]);
  await Promise.all([a.changeActivity(7, { type: "unwatch", id: 3, item: "Asset" }), b.changeActivity(7, { type: "unwatch", id: 4, item: "Asset" })]);
  assert.equal(data[ITEMS].length, 18);
});
t("a list that can't be read stays as it is; the other account is never touched", async () => {
  const data = start({ [ITEMS]: "junk", "rx.nt.creators@8": [{ id: 1, type: "User", name: "a", added: 1 }] }), a = await loadFaked("notify/activity.ts");
  await assert.rejects(a.changeActivity(7, { type: "watch", id: 1, item: "Asset", name: "x" }), /could not be read/);
  await assert.rejects(a.readActivity(7), /could not be read/);
  assert.equal(data[ITEMS], "junk");
  await assert.rejects(a.changeActivity(0, { type: "clearLog" }));
  assert.equal(data["rx.nt.creators@8"].length, 1);
});
t("a watched friend brings a real name; clearing the log and the alerts leaves the lists", async () => {
  const data = start({ "rx.nt.log@7": [{ t: 1, id: 1, n: "A", u: "a", k: "game", g: "", rp: 0 }], "rx.nt.alerts@7": [] }), a = await loadFaked("notify/activity.ts");
  await a.changeActivity(7, { type: "friend", id: 5, name: "ann", displayName: "Ann" });
  assert.deepEqual([data["rx.nt.friends@7"], data["rx.nt.names"][5].n], [[5], "Ann"]);
  await a.changeActivity(7, { type: "clearLog" }); await a.changeActivity(7, { type: "clearAlerts" });
  assert.deepEqual(["rx.nt.log@7" in data, "rx.nt.alerts@7" in data, data["rx.nt.friends@7"]], [false, false, [5]]);
});

t("exact username: banned is yes, no or not known, and a broken answer is an error", async () => {
  const { findAccount } = await loadFaked("search/exact.ts"), life = { signal: new AbortController().signal };
  let banned = { isBanned: true };
  net.answer = (url) => url.endsWith("/usernames/users") ? { data: [{ id: 66, name: "BannedGuy", displayName: "Banned" }] } : { id: 66, name: "BannedGuy", ...banned };
  assert.equal((await findAccount(life, "bannedguy")).banned, true);
  banned = {}; assert.equal((await findAccount(life, "bannedguy")).banned, null);
  net.answer = () => ({ data: [] }); assert.equal(await findAccount(life, "nobody"), null);
  net.answer = () => ({ errors: [] }); await assert.rejects(findAccount(life, "nobody"));
});
await later();
