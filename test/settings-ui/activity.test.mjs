// The Activity page's lists. Breaks if: two quick removals undo each other, an item added elsewhere is lost,
// a list lands on another account, a mistyped price becomes "any drop", or an empty name replaces a known one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakeRoblox, load } from "../kit.mjs";
const m = await load("features/settings-ui/activity/model.ts");
const NOW = 1_800_000_000_000;

test("lists: junk goes, each entry once, limits hold", () => {
  const w = (chosen, pins, on) => m.watched(m.idsOf(chosen), m.idsOf(pins), on), many = Array.from({ length: 80 }, (_, i) => i + 1);
  assert.deepEqual(w([5, 6], [6, 7], true), [5, 6, 7], "chosen first, then pins, unique");
  assert.deepEqual(w([5], [7], false), [5], "pins ignored when the option is off");
  assert.deepEqual(w([0, -1, 1.5, "9", null, 3], "junk", true), [3], "only positive integer ids");
  assert.equal(w(many, many, true).length, 50, "capped at 50");
  assert.deepEqual(w(many.slice(0, 30), many.slice(30), true).slice(0, 30), many.slice(0, 30), "chosen are never pushed out by pins");
  const wl = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, type: "Asset", name: "n" + i, target: null, added: 1 }));
  assert.equal(m.itemsOf([{ id: 1, name: "a" }, { id: 1 }, { id: "z" }, null, ...wl]).length, 20, "clean: dedupes, drops junk, caps");
  assert.deepEqual(m.creatorsOf([null, { id: 4, type: "Group", name: 7 }, { id: 4, type: "Group" }, { id: -1 }, "x"]).map((c) => [c.id, c.type, c.name]), [[4, "Group", ""]]);
  assert.equal(m.creatorsOf(Array(25).fill(0).map((_, i) => ({ id: i + 1, type: "User" }))).length, 10);
  const alert = { t: NOW, id: 1, type: "Asset", name: "Cap", message: "now R$ 5" };
  assert.deepEqual(m.alertsOf([null, alert, { ...alert, t: NOW - 31 * 86400000 }, { ...alert, type: "Other" }], NOW), [alert]);
  assert.equal(m.alertsOf(Array(110).fill(alert), NOW).length, 100);
});
test("the log: newest first, found by name, username or game", () => {
  const row = (t, id, n, u, g) => ({ t, id, n, u, k: g ? "game" : "online", g: g ?? "", rp: g ? 9 : 0 });
  const log = m.logOf([row(1, 1, "Alice", "alice99"), row(3, 2, "Bob", "bob", "Adopt Me"), row(2, 3, "Cy", "cy", "Brookhaven"), null, { t: "x" }]);
  assert.deepEqual(m.searchLog(log, "").map((x) => x.id), [2, 3, 1], "newest first");
  assert.deepEqual(m.searchLog(log, "  ADOPT ").map((x) => x.id), [2], "game name, case-insensitive, trimmed");
  assert.deepEqual(m.searchLog(log, "alice99").map((x) => x.id), [1], "username");
  assert.deepEqual(m.searchLog(log, "zzz"), []);
});
test("creators: links, ids and refusals", () => {
  assert.deepEqual(m.parseCreator("123", "User"), { id: 123, type: "User" }); assert.deepEqual(m.parseCreator(" 55 ", "Group"), { id: 55, type: "Group" });
  assert.deepEqual(m.parseCreator("https://www.roblox.com/users/42/profile", "Group"), { id: 42, type: "User" }, "a user link wins over the fallback kind");
  assert.deepEqual(m.parseCreator("https://www.roblox.com/de/communities/7/Some-Name#!/about", "User"), { id: 7, type: "Group" });
  assert.deepEqual(m.parseCreator("roblox.com/groups/9/x", "User"), { id: 9, type: "Group" });
  for (const bad of ["", "0", "abc", "https://evil.example/users/5", "https://www.roblox.com.evil.example/users/5", "https://www.roblox.com/games/5", "-4", "12.5"]) assert.equal(m.parseCreator(bad, "User"), null, "rejected: " + bad);
  const one = m.addCreator([], { id: 5, type: "User", name: "", added: 1 });
  assert.throws(() => m.addCreator(one, { id: 5, type: "User", name: "", added: 2 }), /Already/);
  assert.equal(m.addCreator(one, { id: 5, type: "Group", name: "", added: 2 }).length, 2, "same id as a group is another creator");
  assert.throws(() => m.addCreator(Array.from({ length: 10 }, (_, i) => ({ id: i + 1, type: "User" })), { id: 99, type: "User" }), /At most 10/);
});
test("a target price is a number or nothing, never a guess", () => {
  assert.equal(m.targetOf(""), null); assert.equal(m.targetOf(" 1,250 "), 1250); assert.equal(m.targetOf("0"), 0); assert.equal(m.targetOf("1,250,000"), 1250000);
  for (const bad of ["-5", "abc", "12.5", "1e3", "5 robux", "12,5", "1,2,3"]) assert.throws(() => m.targetOf(bad), m.Refused, bad);
});
test("names: an empty answer never replaces a known name", () => {
  const have = { 7: { n: "Amy", u: "amy_b" } };
  assert.deepEqual(m.addNames(have, [{ id: 7, n: "", u: "" }]), have);
  assert.deepEqual(m.addNames(have, [{ id: 8, n: "", u: "dan" }])[8], { n: "dan", u: "dan" });
  const full = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [i + 1000, { n: "x", u: "x" }]));
  assert.deepEqual(m.addNames(full, [{ id: 7, n: "Amy", u: "amy" }])[7], { n: "Amy", u: "amy" }, "a full list never drops the name that was just added");
});

// ── saving ──
const item = (id, target = null) => ({ id, type: "Asset", name: `Item ${id}`, target, added: 1 });
async function store(local) { const c = fakeChrome({ local }); globalThis.location = new URL("chrome-extension://roxtra-test/options/activity.html"); return { s: await load(null, { code: `export * from "./features/settings-ui/activity/store"; export { Refused } from "./features/settings-ui/activity/model";` }), data: c.storage.local.data }; }
const ids = (l) => l.map((x) => x.id ?? x);

test("two removals at once both stick, and an item added elsewhere in between stays", async () => {
  const { s, data } = await store({ "rx.nt.items@1": [item(1), item(2), item(3)], "rx.nt.items@2": [item(9)] });
  const both = Promise.all([s.dropItem(1, item(1)), s.dropItem(1, item(2))]);
  await both;
  assert.deepEqual(ids(data["rx.nt.items@1"]), [3]);
  await globalThis.chrome.storage.local.set({ "rx.nt.items@1": [item(3), item(4)] }); // the item page
  await s.setTarget(1, item(3), 50);
  assert.deepEqual(data["rx.nt.items@1"].map((x) => [x.id, x.target]), [[3, 50], [4, null]]);
  assert.deepEqual(ids(data["rx.nt.items@2"]), [9], "the other account is untouched");
});
test("Undo puts it back where it was, once, and only when there is room", async () => {
  const { s, data } = await store({ "rx.nt.creators@1": [1, 2, 3].map((id) => ({ id, type: "User", name: "", added: 1 })) });
  const back = await s.dropCreator(1, { id: 2, type: "User" });
  await back(); await back();
  assert.deepEqual(ids(data["rx.nt.creators@1"]), [1, 2, 3]);
  const again = await s.dropCreator(1, { id: 2, type: "User" });
  await globalThis.chrome.storage.local.set({ "rx.nt.creators@1": Array.from({ length: 10 }, (_, i) => ({ id: i + 10, type: "User", name: "", added: 1 })) });
  await assert.rejects(again(), s.Refused);
  assert.equal(data["rx.nt.creators@1"].length, 10);
});
test("friends: the limit counts pins, and a full list refuses without writing", async () => {
  const pins = Array.from({ length: 49 }, (_, i) => i + 100), { s, data } = await store({ "roxtra.friends.pins@1": pins, "rx.nt.names": { 7: { n: "Amy", u: "amy" } } });
  await s.watchFriend(1, () => true, { id: 7, n: "", u: "" });
  assert.deepEqual(data["rx.nt.friends@1"], [7]); assert.equal(data["rx.nt.names"][7].n, "Amy");
  await assert.rejects(s.watchFriend(1, () => true, { id: 8, n: "B", u: "b" }), /At most 50/);
  assert.deepEqual(data["rx.nt.friends@1"], [7]);
  await s.watchFriend(1, () => false, { id: 8, n: "B", u: "b" });
  assert.deepEqual(data["rx.nt.friends@1"], [7, 8], "pins don't count when they are not watched");
});
test("a failed save rejects and leaves everything; a late name only fills an entry that is still there", async () => {
  const { s, data } = await store({ "rx.nt.creators@1": [] }), c = { id: 5, type: "Group", name: "", added: 1 };
  await s.watchCreator(1, c);
  await s.nameCreator(1, c, "Studio"); assert.equal(data["rx.nt.creators@1"][0].name, "Studio");
  await s.dropCreator(1, c); await s.nameCreator(1, c, "Studio");
  assert.deepEqual(data["rx.nt.creators@1"], []);
  globalThis.chrome.storage.local.set = async () => { throw new Error("full"); };
  await assert.rejects(s.watchCreator(1, c));
});
test("a stored value that is no list is never replaced", async () => {
  const { s, data } = await store({ "rx.nt.items@1": { odd: true }, "rx.nt.friends@1": "x" });
  await assert.rejects(s.dropItem(1, item(1)), /Nothing was changed/);
  await assert.rejects(s.watchFriend(1, () => false, { id: 7, n: "A", u: "a" }), /Nothing was changed/);
  assert.deepEqual([data["rx.nt.items@1"], data["rx.nt.friends@1"]], [{ odd: true }, "x"]);
});
test("whose data: every account with keys of that kind plus the signed-in one; names asked once and kept", async () => {
  const c = fakeChrome({ local: { "rx.nt.log@43": [], "rx.pt.days@44": {}, "rx.us.names": { 43: { n: "Old", u: "old" } } } });
  globalThis.document = { querySelector: () => null, hidden: false, addEventListener() {} };
  const asked = fakeRoblox((q) => /authenticated/.test(q.url) ? { json: { id: 42, name: "milo", displayName: "Milo" } } : { json: { data: q.body.userIds.map((id) => ({ id, name: "milo", displayName: "Milo" })) } });
  const { accountsWithData } = await load("features/settings-ui/people.ts"), got = await accountsWithData({ signal: new AbortController().signal }, "rx.nt.");
  assert.deepEqual(got.ids, [42, 43]); assert.equal(got.signedIn, 42);
  assert.deepEqual([got.names[42], got.names[43].n], [undefined, "Old"], "nothing waits for a name");
  assert.deepEqual((await got.later)[42], { n: "Milo", u: "milo" });
  assert.deepEqual(asked.filter((q) => q.body).map((q) => q.body.userIds), [[42]]);
  assert.deepEqual(Object.keys(c.storage.local.data["rx.us.names"]), ["42", "43"]);
  delete globalThis.document;
});
