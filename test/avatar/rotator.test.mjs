// One turn of the outfit rotator: who wears, for whom, and that nothing is sent twice. No network, no clock: every tool is a stand-in.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const { takeTurn } = await load("features/avatar/timed/turn.shared.ts");
const T0 = 10_000_000, MIN = 60_000;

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
test("an outfit that fails or does not answer is not tried again: the one after it is next", async () => {
  let sent = 0;
  for (const wear of [async () => { sent++; return false; }, async () => { sent++; throw new Error("no answer"); }]) {
    const { w, tools } = setup({ outfit: async () => ({ name: "x", wear }) }); sent = 0;
    assert.equal(await takeTurn(5, tools), false);
    assert.equal(sent, 1); assert.equal(w.s.lastResult, "failed"); assert.equal(w.s.lastOutfitId, 12); assert.equal(w.s.lastOutfitName, null); assert.equal(w.s.lastRotatedAt, T0);
    assert.equal(await takeTurn(5, tools), false); assert.equal(sent, 1);
  }
  const { w, tools } = setup({ outfit: async () => { throw new Error("deleted"); } });
  assert.equal(await takeTurn(5, tools), false); assert.equal(w.s.lastResult, "failed"); assert.equal(w.s.lastOutfitId, 12);
});
test("a claim left by a closed tab runs out", async () => {
  const { w, tools } = setup(); w.s.claim = "dead";
  assert.equal(await takeTurn(5, tools), true); assert.deepEqual(w.worn, [12]);
});
