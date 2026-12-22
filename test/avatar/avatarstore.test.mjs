// Port of test/unit/avatarstore.test.mjs: the rotator's list and the outfits per game are per account. Assertions as they were; new ones at the end.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";

const d = {}, listeners = [];
const area = {
  async get(k) { const keys = k == null ? Object.keys(d) : typeof k === "string" ? [k] : k; return structuredClone(Object.fromEntries(keys.filter((x) => x in d).map((x) => [x, d[x]]))); },
  async set(o) { Object.assign(d, structuredClone(o)); for (const f of [...listeners]) f(Object.fromEntries(Object.keys(o).map((k) => [k, { newValue: o[k] }])), "local"); },
  async remove(k) { for (const x of [].concat(k)) delete d[x]; },
};
globalThis.chrome = { runtime: { id: "x", sendMessage: async () => ({}) }, storage: { local: area, onChanged: { addListener: (f) => listeners.push(f), removeListener: (f) => listeners.splice(listeners.indexOf(f), 1) } } };
/** A fresh page as `uid` (null: signed out): its own copy of the code. */
const tab = async (uid) => {
  const S = await load(null, { code: `export * from "./features/avatar/timed/store.shared"; export const page = ${Math.random()};` });
  return { readRotator: () => S.readRotator(uid), readGameOutfits: () => S.readGames(uid), updateRotator: (p) => S.changeRotator(uid, () => p), change: (f) => S.changeRotator(uid, f), writeGameOutfits: (f) => S.changeGames(uid, f),
    watchRotator: (run) => { const c = new AbortController(); S.watchRotator({ signal: c.signal }, uid, run); return () => c.abort(); } };
};
const R = { enabled: true, userId: 5, outfitIds: [11, 12, 13], intervalMinutes: 30, lastRotatedAt: 1000 };

test("outfits belong to one account", async () => {
  d["roxtra.outfitRotator"] = { ...R }; d["roxtra.gameOutfits"] = { 777: { default: 11 } };
  const B0 = await tab(6), seenByB = await B0.readRotator();
  assert.deepEqual(seenByB.outfitIds, [], "B (opened first) does not get A's outfit list");
  assert.equal(seenByB.enabled, false);
  assert.deepEqual(await B0.readGameOutfits(), {}, "B does not get A's per-game outfits");
  assert.ok(!("roxtra.outfitRotator" in d) && !("roxtra.gameOutfits" in d), "no unscoped leftovers readable by anyone");
  assert.deepEqual(d["roxtra.outfitRotator@5"].outfitIds, [11, 12, 13], "the legacy rotator moved to its owner (the account that pressed Start)");
  assert.deepEqual(d["roxtra.gameOutfits@5"], { 777: { default: 11 } }, "the legacy per-game map moved with it");
  const A0 = await tab(5);
  assert.deepEqual((await A0.readRotator()).outfitIds, [11, 12, 13], "A still has everything");
  assert.equal((await A0.readRotator()).enabled, true);
  assert.equal((await A0.readGameOutfits())["777"].default, 11);

  const B1 = await tab(6);
  await B1.updateRotator({ outfitIds: [21, 22], intervalMinutes: 60 });
  await B1.writeGameOutfits((cur) => ({ ...cur, 888: { default: 21 } }));
  assert.deepEqual((await B1.readRotator()).outfitIds, [21, 22]);
  assert.deepEqual(d["roxtra.outfitRotator@5"].outfitIds, [11, 12, 13], "B's write did not touch A's list");
  assert.deepEqual(d["roxtra.gameOutfits@5"], { 777: { default: 11 } }, "B's write did not touch A's map");
  assert.deepEqual(Object.keys(d).filter((k) => !k.includes("@") && !k.startsWith("rx.us.")), [], "every outfit key carries an account id");
  assert.deepEqual(Object.keys((await (await tab(5)).readGameOutfits())), ["777"], "A sees only its own game");
  assert.notDeepEqual((await (await tab(6)).readRotator()).outfitIds, d["roxtra.outfitRotator@5"].outfitIds, "the scoped reader gives B something else than A's list");
});
test("signed out: nothing is read and nothing is written", async () => {
  const before = JSON.stringify(d), L = await tab(null);
  assert.equal((await L.readRotator()).enabled, false); assert.deepEqual((await L.readRotator()).outfitIds, []);
  assert.deepEqual(await L.readGameOutfits(), {});
  await L.updateRotator({ enabled: true, outfitIds: [1, 2], userId: 9 }); await L.writeGameOutfits(() => ({ 1: { default: 1 } }));
  assert.equal(JSON.stringify(d), before, "logged out: storage untouched");
});
test("a listener hears its own account only", async () => {
  const Wt = await tab(5), heard = [], stop = Wt.watchRotator((s) => heard.push(s.outfitIds.join()));
  await new Promise((r) => setTimeout(r, 5));
  await area.set({ "roxtra.outfitRotator@6": { ...R, userId: 6, outfitIds: [91, 92] } });
  await area.set({ "roxtra.outfitRotator": { ...R, outfitIds: [93, 94] } });
  assert.deepEqual(heard, [], "another account's change (and a stray unscoped write) never reaches this tab");
  await area.set({ "roxtra.outfitRotator@5": { ...R, outfitIds: [31, 32] } });
  assert.deepEqual(heard, ["31,32"], "its own account's change does");
  stop();
  await area.set({ "roxtra.outfitRotator@5": { ...R, outfitIds: [41, 42] } });
  assert.equal(heard.length, 1, "unsubscribed");
  delete d["roxtra.outfitRotator"];
});
test("a rotation stops when a different account is signed in right now", async () => {
  const E = await load("features/avatar/look/rotate.ts");
  assert.equal(E.rotatorAccountCheck(5, 5), "go");
  assert.equal(E.rotatorAccountCheck(5, 6), "stop", "account switched: stop");
  assert.equal(E.rotatorAccountCheck(5, null), "wait", "lookup failed: skip this round, keep the state");
  assert.equal(E.rotatorAccountCheck(0, 5), "stop", "a state without an owner never wears");
  assert.notEqual(E.rotatorAccountCheck(5, 6), "go", "guard: a different account must never be allowed to wear");
});

// ── new ──
test("storage that can't be read: rejects, and is not written over", async () => {
  const A = await tab(5), get = area.get, before = JSON.stringify(d);
  area.get = async () => { throw new Error("disk"); };
  try { await assert.rejects(A.readRotator()); await assert.rejects(A.updateRotator({ enabled: false })); } finally { area.get = get; }
  assert.equal(JSON.stringify(d), before);
});
test("change that says null leaves what is saved", async () => {
  const A = await tab(5), before = JSON.stringify(d["roxtra.outfitRotator@5"]);
  assert.deepEqual((await A.change(() => null)).outfitIds, [41, 42]);
  assert.equal(JSON.stringify(d["roxtra.outfitRotator@5"]), before);
});
