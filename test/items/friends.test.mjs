// Friends who own this: privacy, rate limits, and honest words. The cache checks are from test/unit/itemextras.test.mjs (0.8.0), unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakePage, load } from "../kit.mjs";
const m = await load("features/items/friends.ts");

assert.equal(m.friendsOwnText(0), "No friend owns this", "a finished check with no owners still answers");
assert.equal(m.friendsOwnText(1), "1 friend owns this");
assert.equal(m.friendsOwnText(1234), "1,234 friends own this");
assert.equal(m.ownerNames({ owners: [{ id: 1, name: "A" }, { id: 2, name: "B" }] }), "A, B.");
assert.equal(m.ownerNames({ owners: [1, 2, 3, 4, 5].map((i) => ({ id: i, name: "n" + i })) }), "n1, n2, n3 and 2 more.");
assert.equal(m.friendsNote({ owners: [], checked: 40, total: 40 }), "", "no names, all checked: nothing to add");
// changed: 0.8.0 said "Checked 100 of 143 friends (private inventories cannot be seen)", but the other 43 were never asked
assert.equal(m.friendsNote({ owners: [], checked: 100, total: 143 }), "Asked 100 of your 143 friends.");
assert.equal(m.friendsNote({ owners: [], checked: 97, total: 143 }), "Asked 100 of your 143 friends. 3 have a private inventory.");
assert.equal(m.friendsNote({ owners: [], checked: 39, total: 40 }), "1 has a private inventory.");
assert.equal(m.friendsNote({ owners: [], checked: 8, total: 143, stopped: true }), "Checked 8 of 143 friends. Roblox is limiting requests, so the rest were not checked.");
assert.equal(m.friendsNote({ owners: [], checked: 0, total: 0 }), "You have no friends to check.");
// 0.8.0 and the first version here said "No friend owns this" when nobody had answered
const seen = (checked, total, owners = []) => m.friendsHeadline({ owners, checked, total });
assert.deepEqual([seen(0, 20), seen(17, 20), seen(20, 20), seen(0, 0), seen(1, 20, [{ id: 1, name: "A" }])], ["Unknown", "None of the 17 checked", "No friend owns this", "No friends yet", "1 friend owns this"]);
const fo = { owners: [{ id: 1, name: "A" }], checked: 3, total: 4 };
const fraw = m.writeFriendsCache(null, 10, "Asset:1", fo, 1000);
assert.deepEqual(m.readFriendsCache(fraw, 10, "Asset:1", 2000), fo);
assert.equal(m.readFriendsCache(fraw, 11, "Asset:1", 2000), null, "another account never sees it");
assert.equal(m.readFriendsCache(fraw, 10, "Asset:2", 2000), null);
assert.equal(m.readFriendsCache(fraw, 10, "Asset:1", 1000 + 11 * 60_000), null, "expired after 10 minutes");
assert.equal(m.readFriendsCache("{bad", 10, "Asset:1", 0), null);
const f2 = m.writeFriendsCache(fraw, 10, "Asset:2", fo, 1000 + 9 * 60_000);
assert.equal(m.readFriendsCache(f2, 10, "Asset:1", 1000 + 11 * 60_000), null);
assert.deepEqual(m.readFriendsCache(f2, 10, "Asset:2", 1000 + 11 * 60_000), fo);
let big = null; for (let i = 0; i < 60; i++) big = m.writeFriendsCache(big, 10, "Asset:" + i, fo, 5);
assert.equal(Object.keys(JSON.parse(big).v).length, 40, "capped, oldest dropped");

// ── the asking ──
const never = new AbortController().signal, item = { type: "Asset", id: 5 };
const people = (n) => ({ data: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: "n" + (i + 1), displayName: "" })) });
/** `answer(friend)`: true, false, or a status that fails. */
function world(friends, answer) {
  const kept = {}, asked = [];
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } } });
  const ask = async (url, o) => {
    if (url.startsWith("https://friends.")) return o.parse(friends);
    const id = Number(/users\/(\d+)\//.exec(url)[1]); asked.push(id);
    const a = answer(id);
    if (typeof a === "number") throw { status: a };
    return o.parse(a);
  };
  return { kept, asked, ask };
}
const own = (ask, uid, it, name = async () => null) => m.friendsOwn(ask, uid, it, never, name);
test("a rate limit stops the asking and is not kept", async () => { // breaks when the loop goes on after a 429, or the half answer is cached
  const w = world(people(143), (id) => (id === 10 ? 429 : id === 3));
  const r = await own(w.ask, 10, item);
  assert.equal(w.asked.length, 16, "the second eight were on their way, the third never left");
  assert.equal(r.stopped, true); assert.deepEqual(r.owners, [{ id: 3, name: "n3" }]); assert.deepEqual(w.kept, {});
});
test("no friends is an answer, not a failure", async () => { // 0.8.0 said "Could not check"
  assert.equal((await own(world({ data: [] }, () => true).ask, 10, item)).total, 0);
  await assert.rejects(own(world({ errors: [] }, () => true).ask, 10, item), "an answer we can't read is one");
});
test("100 at most; private ones are counted apart; the answer is kept", async () => {
  const w = world(people(143), (id) => (id <= 3 ? 403 : id === 9)), r = await own(w.ask, 10, item);
  assert.equal(w.asked.length, 100);
  assert.equal(m.friendsNote(r), "Asked 100 of your 143 friends. 3 have a private inventory.");
  assert.deepEqual(m.cachedFriends(10, item), r); assert.equal(m.cachedFriends(11, item), null);
});
test("friends who did not answer are not called private, and nobody answering is a failure", async () => { // breaks when an error counts as "does not own it"
  const w = world(people(8), (id) => (id === 1 ? 500 : false)), r = await own(w.ask, 10, item);
  assert.equal(m.friendsNote(r), "1 did not answer."); assert.deepEqual(w.kept, {});
  await assert.rejects(own(world(people(8), () => 500).ask, 10, item));
  await assert.rejects(own(world(people(8), () => "no").ask, 10, item), "text is not a no");
});
test("names Roblox left out of the list are looked up, for the three we show", async () => {
  const bare = { data: people(8).data.map((f) => ({ id: f.id, name: "" })) };
  const ids = [], w = world(bare, () => true);
  assert.equal(m.ownerNames(await own(w.ask, 10, item, async (id) => { ids.push(id); return "real" + id; })), "real1, real2, real3 and 5 more."); assert.deepEqual(ids, [1, 2, 3]);
  const broken = world(bare, () => true); // breaks when a list with missing names is kept for ten minutes
  assert.equal(m.ownerNames(await own(broken.ask, 10, item, async (id) => { if (id === 2) throw new Error("no answer"); return id === 1 ? "real1" : null; })), "real1, a friend, a friend and 5 more."); assert.deepEqual(broken.kept, {});
});
test("leaving the page stops it", async () => {
  const stop = new AbortController(), w = world(people(100), () => { stop.abort(); return false; });
  await assert.rejects(m.friendsOwn(w.ask, 10, item, stop.signal, async () => null), { name: "AbortError" }); assert.equal(w.asked.length, 8);
});
test("streamer mode covers the names and every number of friends", async () => { // breaks when the headline, the names or the note is drawn without the "friends" mask
  globalThis.HTMLButtonElement = class {}; fakeChrome(); fakePage("https://www.roblox.com/catalog/5/x");
  const { cells } = await load("features/items/cells.ts"), pals = [1, 2, 3, 4].map((id) => ({ id, name: `Pal${id}` })), open = [];
  world({}, () => true).kept["rx.itm.friends"] = m.writeFriendsCache(null, 10, "Asset:5", { owners: pals, checked: 97, total: 350 }, Date.now());
  const card = cells({ ctx: { get: (id) => id === "items.friendsOwn", undo() {} }, item, d: {}, me: 10, signal: never }, () => {});
  (function read(el) { for (const k of el.childNodes) if (k.nodeType === 3) open.push(k.data); else if (k.getAttribute("data-rx-private") !== "friends") read(k); })(card);
  assert.match(card.textContent, /4 friends own this.*Pal1.*Asked 100 of your 350 friends/); assert.deepEqual(open, ["Who owns this"]);
});
