// Saved friend data: nothing gets lost. Each test names the bug of 0.8.0, or the break, it catches.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, load } from "../kit.mjs";

const ME = 10, PINS = "roxtra.friends.pins@10", CATS = "roxtra.tags.cats@10", TRACK = "roxtra.friends.track@10";
const store = () => load("features/home-friends/data/store.shared.ts");
const local = () => globalThis.chrome.storage.local.data;
const moved = { "rx.us.mig.fr": { to: ME }, "rx.us.mig.tg": { to: ME } };
const people = (...ids) => ids.map((id) => ({ id, name: `n${id}` }));

test("many edits at once are all kept (break: read, change, save without a lock)", async () => {
  fakeChrome({ local: { ...moved } });
  const s = await store();
  await Promise.all([s.saveTitle(ME, 1, "one"), s.saveTitle(ME, 2, "two"), s.setBest(ME, 3, true), s.newCategory(ME, "Duo", "#14908f"), s.newCategory(ME, "School", "#2e9e4f"), s.setPin(ME, 1, true), s.setPin(ME, 2, true), s.setPin(ME, 3, true)]);
  assert.deepEqual(local()[CATS].titles, { 1: "one", 2: "two" });
  assert.deepEqual(local()[CATS].assign, { 3: ["best"] });
  assert.deepEqual(local()[CATS].defs.map((d) => d.name).sort(), ["Duo", "School"]);
  assert.deepEqual(local()[PINS], [1, 2, 3]);
});

test("an edit keeps what another tab saved meanwhile (break: saving the whole state from memory)", async () => {
  fakeChrome({ local: { ...moved, [CATS]: { defs: [], assign: {} } } });
  const s = await store();
  await s.readCats(ME);
  await chrome.storage.local.set({ [CATS]: { defs: [{ id: "x", name: "Duo", color: "#14908f" }], assign: { 5: ["x"] } } });
  await s.saveTitle(ME, 9, "bro");
  assert.deepEqual(local()[CATS], { defs: [{ id: "x", name: "Duo", color: "#14908f" }], assign: { 5: ["x"] }, titles: { 9: "bro" } });
});

test("Undo brings a deleted category back in its place, on everybody who had it, and keeps what was saved since (break: only its name comes back)", async () => {
  fakeChrome({ local: { ...moved, [CATS]: { defs: ["Family", "Duo", "Trade"].map((name) => ({ id: name[0], name, color: "#14908f" })), assign: { 1: ["D"], 2: ["best", "F", "D"] } } } });
  const s = await store(), names = () => local()[CATS].defs.map((d) => d.name), undo = await s.removeCategory(ME, "D");
  assert.deepEqual([names(), local()[CATS].assign], [["Family", "Trade"], { 2: ["best", "F"] }]);
  await s.setInCategory(ME, 3, "T", true);
  await undo();
  assert.deepEqual([names(), local()[CATS].assign], [["Family", "Duo", "Trade"], { 1: ["D"], 2: ["best", "F", "D"], 3: ["T"] }]);
  const late = await s.removeCategory(ME, "D"); await s.newCategory(ME, "duo", "#14908f");
  await assert.rejects(late(), { message: "You already have a category with that name." });
  assert.deepEqual(names(), ["Family", "Trade", "duo"]);
});

test("a pin is set, not flipped, so a double press can't undo itself", async () => {
  fakeChrome({ local: { ...moved } });
  const s = await store();
  await Promise.all([s.setPin(ME, 7, true), s.setPin(ME, 7, true)]);
  assert.deepEqual(local()[PINS], [7]);
  await s.setPin(ME, 7, false);
  assert.deepEqual(local()[PINS], []);
});

test("saved data in a shape we don't know, or a failed read, is never replaced (break: loading it as empty)", async () => {
  for (const [key, odd, edit] of [[CATS, "v9:abc", (s) => s.saveTitle(ME, 1, "x")], [CATS, { defs: { a: 1 }, assign: {} }, (s) => s.setBest(ME, 1, true)], [PINS, { list: [1] }, (s) => s.setPin(ME, 1, true)], [TRACK, [1], (s) => s.forget(ME, [1])]]) {
    fakeChrome({ local: { ...moved, [key]: odd } });
    const s = await store(), e = await edit(s).then(() => null, (x) => x);
    assert.match(s.whyNot(e), /changed nothing/);
    assert.deepEqual(local()[key], odd);
  }
  fakeChrome({ local: { ...moved, [PINS]: [1, 2] } });
  const s = await store(), get = chrome.storage.local.get;
  await s.readPins(ME);
  chrome.storage.local.get = async () => { throw new Error("disk"); };
  await assert.rejects(s.setPin(ME, 3, true));
  chrome.storage.local.get = get;
  assert.deepEqual(local()[PINS], [1, 2]);
});

test("data from 0.8.0 is the same after an edit that changes nothing", async () => {
  const cats = { defs: [{ id: "c1", name: "Family", color: "#2e7d32" }], assign: { 101: ["c1", "best"] }, titles: { 101: "big sis" } }, pins = [103, 101], track = { snapshot: people(1, 2), gone: [{ id: 9, name: "amy", at: 5 }] };
  fakeChrome({ local: { ...moved, [CATS]: cats, [PINS]: pins, [TRACK]: track } });
  const s = await store();
  await s.setBest(ME, 101, true); await s.setPin(ME, 103, true); await s.forget(ME, []);
  assert.deepEqual([local()[CATS], local()[PINS], local()[TRACK]], [cats, pins, track]);
});

test("a full list refuses with a sentence and drops nothing", async () => {
  const titles = Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [i + 1, "t"]));
  const defs = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, name: `N${i}`, color: "#59606b" }));
  fakeChrome({ local: { ...moved, [CATS]: { defs, assign: {}, titles } } });
  const s = await store();
  assert.match(s.whyNot(await s.saveTitle(ME, 5000, "x").catch((e) => e)), /3000 titles/);
  assert.match(s.whyNot(await s.newCategory(ME, "More", "#59606b").catch((e) => e)), /30 categories/);
  assert.equal(Object.keys(local()[CATS].titles).length, 3000);
  await s.saveTitle(ME, 5, "changed");
  assert.equal(local()[CATS].titles[5], "changed", "an existing title can still change");
});

test("other accounts are untouched, and nothing is saved without an account", async () => {
  fakeChrome({ local: { ...moved, "roxtra.friends.pins@77": [9] } });
  const s = await store();
  await s.setPin(ME, 1, true);
  await assert.rejects(s.setPin(0, 1, true), s.Refused);
  assert.deepEqual(local()["roxtra.friends.pins@77"], [9]);
  assert.deepEqual(Object.keys(local()).filter((k) => k.startsWith("roxtra.friends.pins")).sort(), ["roxtra.friends.pins@10", "roxtra.friends.pins@77"]);
});

test("an empty name from Roblox never replaces a known one", async () => {
  fakeChrome({ local: { ...moved } });
  const s = await store();
  await s.trackVisit(ME, [{ id: 1, name: "amy" }, { id: 2, name: "bo" }], 1);
  await s.trackVisit(ME, [{ id: 1, name: "" }, { id: 2, name: "" }], 2);
  assert.deepEqual(local()[TRACK].snapshot, [{ id: 1, name: "amy" }, { id: 2, name: "bo" }]);
  const t = await s.trackVisit(ME, [{ id: 2, name: "" }], 3);
  assert.deepEqual(t.gone, [{ id: 1, name: "amy", at: 3 }], "the notice still knows the name");
});

test("half an answer reports nobody; a real loss is reported", async () => {
  fakeChrome({ local: { ...moved } });
  const s = await store(), all = people(...Array.from({ length: 40 }, (_, i) => i + 1));
  await s.trackVisit(ME, all, 1);
  assert.deepEqual((await s.trackVisit(ME, all.slice(0, 20), 2)).gone, [], "20 of 40 missing at once: wait");
  assert.equal(local()[TRACK].snapshot.length, 40, "and the list we know stays");
  assert.deepEqual((await s.trackVisit(ME, all, 3)).gone, [], "all back: it was half an answer");
  assert.equal("held" in local()[TRACK], false);
  await s.trackVisit(ME, all.slice(0, 20), 4);
  assert.equal((await s.trackVisit(ME, all.slice(0, 20), 5)).gone.length, 20, "the next visit agrees: they are gone");
  assert.deepEqual((await s.trackVisit(ME, all.slice(0, 19), 6)).gone.map((g) => g.id).includes(20), true, "one person: reported at once");
  assert.deepEqual((await s.trackVisit(ME, [], 7)).snapshot.length, 19, "an empty answer changes nothing");
});

test("people you removed yourself are never reported", async () => {
  fakeChrome({ local: { ...moved } });
  const s = await store();
  await s.trackVisit(ME, people(1, 2, 3), 1);
  await s.forget(ME, [2]);
  assert.deepEqual((await s.trackVisit(ME, people(1, 3), 2)).gone, []);
});

test("changes from any tab arrive until the feature stops", async () => {
  fakeChrome({ local: { ...moved } });
  const s = await store(), undo = [], got = [];
  s.onSaved({ undo: (f) => undo.push(f) }, ME, { pins: (p) => got.push(p), cats: (c) => got.push(c.titles) });
  await s.setPin(ME, 4, true); await s.saveTitle(ME, 4, "x"); await s.setPin(77, 5, true);
  assert.deepEqual(got, [[4], { 4: "x" }]);
  undo.forEach((f) => f());
  await s.setPin(ME, 6, true);
  assert.equal(got.length, 2, "nothing after the stop"); // core keeps its one listener per page
});

test("an import says what it left out, and leaves unreadable data alone", async () => {
  const m = await load("features/home-friends/data/friendData.ts");
  const defs = (n, p) => Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, name: `${p} ${i}`, color: "#59606b" }));
  const r = m.mergeFriendData({ [CATS]: { defs: defs(29, "a"), assign: {} } }, { v: 1, accounts: { 10: { cats: { defs: defs(3, "b"), assign: {} } } } });
  assert.equal(r.set[CATS].defs.length, 30);
  assert.deepEqual(r.left, ['category "b 1"', 'category "b 2"']);
  const odd = m.mergeFriendData({ [CATS]: "v9", [PINS]: [1] }, { v: 1, accounts: { 10: { pins: [2], cats: { defs: defs(1, "b"), assign: {} } } } });
  assert.deepEqual(Object.keys(odd.set), [PINS]); assert.equal(odd.left.length, 1);
});

test("a broken view in the tab gives the normal view (break: 0.8.0 lost the whole Friends page)", async () => {
  const { readView } = await load("features/home-friends/friends/plan.ts"), none = { defs: [], assign: {} };
  for (const raw of [null, "{}", "[]", "5", "x{", '{"key":5,"sort":{}}', '{"key":"cat:gone","sort":"zzz"}', '{"key":"__proto__"}']) assert.deepEqual(readView(raw, none), { key: "all", sort: "pinned" }, String(raw));
  assert.deepEqual(readView('{"key":"best","sort":"name"}', none), { key: "best", sort: "name" });
});
