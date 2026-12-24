// One turn of the outfit rotator: who wears, for whom, and that nothing is sent twice. No network, no clock: every tool is a stand-in.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, later, load } from "../kit.mjs";
const { takeTurn, lastTurn, ROTATOR_CLAIM_STALE_MS: STALE } = await load(null, { code: `export * from "./features/avatar/timed/turn.shared"; export * from "./features/avatar/look/rotate";` });
const T0 = 10_000_000, MIN = 60_000;
/** The page is gone: what it waited for never comes. */
const gone = () => new Promise(() => {});

function setup(over = {}) {
  const w = { s: { enabled: true, userId: 5, outfitIds: [11, 12], intervalMinutes: 5, lastRotatedAt: T0 - 6 * MIN, lastOutfitId: 11, lastOutfitName: "a", lastResult: "worn", claim: null }, worn: [], me: 5, n: 0 };
  const tools = {
    read: async (uid) => { assert.equal(uid, 5); return structuredClone(w.s); },
    change: async (uid, f) => { assert.equal(uid, 5); const p = f(structuredClone(w.s)); if (p) w.s = { ...w.s, ...p }; return structuredClone(w.s); },
    who: async () => w.me, outfit: async (id) => ({ name: "o" + id, wear: async () => { w.worn.push(id); return true; } }),
    sleep: async () => {}, now: () => T0, claim: () => `c${++w.n}`, ...over,
  };
  return { w, tools };
}
test("due: the next outfit, once", async () => {
  const { w, tools } = setup();
  assert.equal(await takeTurn(5, tools), true);
  assert.deepEqual(w.worn, [12]); assert.equal(w.s.lastOutfitId, 12); assert.equal(w.s.lastResult, "worn"); assert.equal(w.s.lastRotatedAt, T0); assert.equal(w.s.claim, null);
  assert.equal(await takeTurn(5, tools), false, "not due again"); assert.equal(w.worn.length, 1);
});
test("three tabs wake together: one wears", async () => {
  const { w, tools } = setup({ sleep: () => new Promise((r) => setTimeout(r, 5)) });
  const r = await Promise.all([takeTurn(5, tools), takeTurn(5, tools), takeTurn(5, tools)]);
  assert.deepEqual(r.filter(Boolean).length, 1); assert.deepEqual(w.worn, [12]);
});
test("not started, too few outfits, not due: nothing is even claimed", async () => {
  for (const p of [{ enabled: false }, { outfitIds: [11] }, { lastRotatedAt: T0 - MIN }, { userId: 0 }]) {
    const { w, tools } = setup(); Object.assign(w.s, p); const before = structuredClone(w.s);
    assert.equal(await takeTurn(5, tools), false); assert.deepEqual(w.s, before); assert.deepEqual(w.worn, []);
  }
});
test("another account is signed in: switched off, nothing worn", async () => {
  const { w, tools } = setup(); w.me = 6;
  assert.equal(await takeTurn(5, tools), false); assert.deepEqual(w.worn, []); assert.equal(w.s.enabled, false); assert.equal(w.s.claim, null);
});
test("Roblox can't say who is signed in: skipped, still on, due again", async () => {
  for (const who of [async () => null, async () => { throw new Error("offline"); }]) {
    const { w, tools } = setup({ who }); const was = w.s.lastRotatedAt;
    assert.equal(await takeTurn(5, tools), false); assert.deepEqual(w.worn, []); assert.equal(w.s.enabled, true); assert.equal(w.s.lastRotatedAt, was); assert.equal(w.s.claim, null);
  }
});
test("Stop during the wait or while the outfit is read: nothing is worn, and it stays off", async () => {
  for (const at of ["sleep", "outfit"]) {
    const { w, tools } = setup(), stop = () => { w.s = { ...w.s, enabled: false, claim: null }; }, old = tools[at];
    tools[at] = async (x) => { stop(); return old(x); };
    assert.equal(await takeTurn(5, tools), false, at); assert.deepEqual(w.worn, [], at); assert.equal(w.s.enabled, false, at);
  }
});
test("other outfits picked while it reads: nothing is worn", async () => {
  const { w, tools } = setup(), old = tools.outfit;
  tools.outfit = async (id) => { w.s = { ...w.s, outfitIds: [21, 22] }; return old(id); };
  assert.equal(await takeTurn(5, tools), false); assert.deepEqual(w.worn, []); assert.equal(w.s.claim, null);
});
const busy = () => { throw Object.assign(new Error("busy"), { status: 503 }); };
test("the page goes away before anything was sent: once its claim is old the same turn is taken again", async () => { // breaks if taking the turn moves lastRotatedAt: then a whole interval is lost, up to a day
  for (const at of ["sleep", "outfit"]) {
    const { w, tools } = setup(); void takeTurn(5, { ...tools, [at]: gone }); await later();
    assert.equal(await takeTurn(5, { ...tools, now: () => T0 + STALE - 1 }), false, `${at}: it may still be at it`); assert.deepEqual(w.worn, [], at);
    assert.equal(await takeTurn(5, { ...tools, now: () => T0 + STALE }), true, at); assert.deepEqual(w.worn, [12], at);
  }
});
test("the page goes away half way through an outfit: that is what is said, and nobody sends it again", async () => { // breaks if it is saved only after the last request
  const { w, tools } = setup(), half = { ...tools, outfit: async (id) => ({ name: `o${id}`, wear: async (still) => { if (await still()) w.worn.push(id); return gone(); } }) };
  void takeTurn(5, half); await later();
  assert.deepEqual(w.worn, [12]); assert.match(lastTurn(w.s), /o12/); assert.notEqual(lastTurn(w.s), lastTurn({ ...w.s, lastResult: "worn" }), "not said as if all of it is on");
  for (const ms of [STALE - 1, STALE, 4 * MIN]) assert.equal(await takeTurn(5, { ...tools, now: () => T0 + ms }), false);
  assert.equal(await takeTurn(5, { ...tools, now: () => T0 + 5 * MIN }), true); assert.deepEqual(w.worn, [12, 11], "an interval later the one after it"); assert.match(lastTurn(w.s), /o11/); assert.equal(w.s.lastResult, "worn");
});
test("a turn so slow that another tab took it over sends nothing", async () => { // breaks if only the saved outfit is compared, not the claim
  const { w, tools } = setup(); let go; const wait = new Promise((r) => { go = r; });
  const slow = takeTurn(5, { ...tools, outfit: async () => ({ name: "x", wear: async (still) => { await wait; if (!await still()) return false; w.worn.push("twice"); return true; } }) });
  await later(); assert.equal(await takeTurn(5, { ...tools, now: () => T0 + STALE }), true);
  go(); assert.equal(await slow, false); assert.deepEqual(w.worn, [12]); assert.match(lastTurn(w.s), /o12/); assert.equal(w.s.lastResult, "worn");
});
test("nothing was sent yet (no answer for the outfit, switched off, another change still runs): the same outfit is due again, not skipped", async () => {
  for (const [name, outfit] of [["the outfit", async () => busy()], ["switched off", async () => { throw new DOMException("Stopped", "AbortError"); }], ["the turn", async () => ({ name: "x", wear: async () => { throw new Error("another change"); } })], ["what is worn", async () => ({ name: "x", wear: async () => false })]]) {
    const { w, tools } = setup(), good = tools.outfit, was = w.s.lastRotatedAt; tools.outfit = outfit;
    assert.equal(await takeTurn(5, tools), false, name); assert.deepEqual([w.s.lastRotatedAt, w.s.lastOutfitId, w.s.lastResult], [was, 11, "worn"], name);
    tools.outfit = good; assert.equal(await takeTurn(5, tools), true, name); assert.deepEqual(w.worn, [12], name); assert.equal(w.s.claim, null, name);
  }
});
test("switched off or stopped on purpose right before the first request: not counted as a lost answer", async () => { // breaks if leaving leaves a count in the claim: a few of them and a good outfit is passed over
  const off = async () => { throw new DOMException("Stopped", "AbortError"); };
  for (const change of [null, { outfitIds: [21, 22] }]) {
    const { w, tools } = setup(); tools.outfit = async () => ({ name: "x", wear: change ? async (still) => { w.s = { ...w.s, ...change }; return await still(); } : off });
    assert.equal(await takeTurn(5, tools), false); assert.deepEqual([w.s.claim, w.s.lastOutfitId, w.s.lastResult, w.s.enabled], [null, 11, "worn", true]);
  }
});
test("an outfit that never answers does not hold up the others: after a few times the one after it is next", async () => {
  const { w, tools } = setup({ outfit: async () => busy() }); let n = 0;
  while (w.s.lastResult !== "failed" && n < 10) { n++; assert.equal(await takeTurn(5, tools), false); }
  assert.ok(n > 1, "one lost answer is not enough"); assert.deepEqual([w.s.lastOutfitId, w.s.lastOutfitName, w.s.lastRotatedAt, w.s.claim], [12, null, T0, null]);
});
test("an outfit that fails or does not answer is not tried again: the one after it is next", async () => {
  let sent = 0;
  for (const wear of [async (still) => { await still(); sent++; return false; }, async (still) => { await still(); sent++; throw new Error("no answer"); }]) {
    const { w, tools } = setup({ outfit: async () => ({ name: "x", wear }) }); sent = 0;
    assert.equal(await takeTurn(5, tools), false);
    assert.equal(sent, 1); assert.equal(w.s.lastResult, "failed"); assert.equal(w.s.lastOutfitId, 12); assert.equal(w.s.lastOutfitName, null); assert.equal(w.s.lastRotatedAt, T0);
    assert.equal(await takeTurn(5, tools), false); assert.equal(sent, 1);
  }
  const { w, tools } = setup({ outfit: async () => { throw Object.assign(new Error("deleted"), { status: 404 }); } });
  assert.equal(await takeTurn(5, tools), false); assert.equal(w.s.lastResult, "failed"); assert.equal(w.s.lastOutfitId, 12);
});
test("a hidden tab leaves the turn to the others, and goes on when it is shown", async () => {
  const page = fakePage(), { w, tools } = setup(), timers = [], rot = globalThis.rot = { ...tools, claims: 0, change: (...a) => (rot.claims++, tools.change(...a)) }, EL = `const el = () => document.createElement("div"); export `;
  const { start } = await load("features/avatar/timed/rotator.feature.ts", { stub: {
    "ui": `${EL} const button = () => ({ el: el() }), mount = () => ({ box: el() });`, "ui/toast.shared": "export const dock = () => () => {};", "core/net": "export const freshViewer = rot.who, sleep = rot.sleep;", "features/avatar/net": "export const viewer = () => 5;",
    "features/avatar/timed/store.shared": "export const readRotator = rot.read, changeRotator = rot.change, watchRotator = () => {};", "features/avatar/api/avatar.shared": "export const change = async (_c, _u, _l, { still }) => { await still(); return { state: 'partly', unseen: true }; };", "features/avatar/api/wearable.shared": "export const wearable = async () => ({ name: 'o', look: {} });" } });
  document.hidden = true; await start({ signal: new AbortController().signal, undo() {}, on: (t, type, run) => t.addEventListener(type, run), after: (_ms, run) => { timers.push(run); return () => {}; } });
  await later(5); timers.pop()(); await later(10); assert.equal(rot.claims, 0); assert.equal(w.s.lastOutfitId, 11);
  document.visibilityState = "visible"; page.show(true); await later(5); timers.pop()(); await later(20); assert.equal(w.s.lastOutfitId, 12);
  assert.match(lastTurn(w.s), /could not be confirmed/, "the last answer was lost and the avatar can't be read: nobody knows that only part of it is on");
});
test("a claim without a time, from an older version, stops nobody", async () => {
  const { w, tools } = setup(); w.s.claim = "dead";
  assert.equal(await takeTurn(5, tools), true); assert.deepEqual(w.worn, [12]);
});
