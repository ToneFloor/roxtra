// Outfit rotator list + outfit-per-game map are PER ACCOUNT (outfit ids belong to one Roblox account): switching accounts must never
// show or wear another account's outfits, the old unscoped data goes to the account that started the rotator, and a rotation stops
// when Roblox reports a different signed-in account. Pure logic over an in-memory fake of chrome.storage.local and a fake page.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
let n = 0;
const load = async (f) => import("data:text/javascript;base64," + Buffer.from(
  (await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text + `\n//copy${++n}`).toString("base64"));

const d = {};
const listeners = [];
const area = {
  async get(k) { const keys = k == null ? Object.keys(d) : typeof k === "string" ? [k] : k; return structuredClone(Object.fromEntries(keys.filter((x) => x in d).map((x) => [x, d[x]]))); },
  async set(o) { Object.assign(d, structuredClone(o)); for (const f of listeners) f(Object.fromEntries(Object.keys(o).map((k) => [k, { newValue: o[k] }])), "local"); },
  async remove(k) { for (const x of [].concat(k)) delete d[x]; },
};
globalThis.chrome = { storage: { local: area, onChanged: { addListener: (f) => listeners.push(f), removeListener: (f) => listeners.splice(listeners.indexOf(f), 1) } } };
globalThis.sessionStorage = { getItem: () => null, setItem: () => {} };
globalThis.fetch = async () => new Response("{}", { status: 401 }); // logged out unless a page says who it is
/** A fresh tab as `uid` (null = logged out): its own module copies and its own shared state, like a new page load. */
const tab = async (uid) => {
  delete globalThis.__roxtraShared;
  globalThis.document = { querySelector: (s) => (uid && s.includes("user-data") ? { dataset: { userid: String(uid) } } : null) };
  return load("src/shared/avatarstore.ts");
};
const R = { enabled: true, userId: 5, outfitIds: [11, 12, 13], intervalMinutes: 30, lastRotatedAt: 1000 };

// ── legacy unscoped data goes to the account that started the rotator, even when ANOTHER account opens a page first ──
d["roxtra.outfitRotator"] = { ...R }; d["roxtra.gameOutfits"] = { 777: { default: 11 } };
const B0 = await tab(6);
const seenByB = await B0.readRotator();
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

// ── B writes its own: A is unchanged, nothing unscoped appears ──
const B1 = await tab(6);
await B1.updateRotator({ outfitIds: [21, 22], intervalMinutes: 60 });
await B1.writeGameOutfits((cur) => ({ ...cur, 888: { default: 21 } }));
assert.deepEqual((await B1.readRotator()).outfitIds, [21, 22]);
assert.deepEqual(d["roxtra.outfitRotator@5"].outfitIds, [11, 12, 13], "B's write did not touch A's list");
assert.deepEqual(d["roxtra.gameOutfits@5"], { 777: { default: 11 } }, "B's write did not touch A's map");
assert.deepEqual(Object.keys(d).filter((k) => !k.includes("@") && !k.startsWith("rx.us.")), [], "every outfit key carries an account id");
assert.deepEqual(Object.keys((await (await tab(5)).readGameOutfits())), ["777"], "A sees only its own game");

// ── guard that can fail: a reader that ignores the account (the old behaviour) would hand A's list to B ──
{
  const leaky = async () => d["roxtra.outfitRotator@5"]; // what a user-less reader of one shared slot would return for anybody
  assert.ok((await leaky()).outfitIds.length === 3, "sanity: A's data exists");
  assert.notDeepEqual((await (await tab(6)).readRotator()).outfitIds, (await leaky()).outfitIds, "the scoped reader gives B something else than A's list");
}

// ── logged out: nothing is read and nothing is written ──
{
  const before = JSON.stringify(d);
  const L = await tab(null);
  assert.equal((await L.readRotator()).enabled, false); assert.deepEqual((await L.readRotator()).outfitIds, []);
  assert.deepEqual(await L.readGameOutfits(), {});
  await L.updateRotator({ enabled: true, outfitIds: [1, 2], userId: 9 }); await L.writeGameOutfits(() => ({ 1: { default: 1 } }));
  assert.equal(JSON.stringify(d), before, "logged out: storage untouched");
}

// ── the change listener only hears the signed-in account's own state ──
{
  const Wt = await tab(5);
  const heard = [];
  const stop = Wt.watchRotator((s) => heard.push(s.outfitIds.join()));
  await new Promise((r) => setTimeout(r, 5)); // the tab's id is resolved asynchronously
  await area.set({ "roxtra.outfitRotator@6": { ...R, userId: 6, outfitIds: [91, 92] } });
  await area.set({ "roxtra.outfitRotator": { ...R, outfitIds: [93, 94] } });
  assert.deepEqual(heard, [], "another account's change (and a stray unscoped write) never reaches this tab");
  await area.set({ "roxtra.outfitRotator@5": { ...R, outfitIds: [31, 32] } });
  assert.deepEqual(heard, ["31,32"], "its own account's change does");
  stop();
  await area.set({ "roxtra.outfitRotator@5": { ...R, outfitIds: [41, 42] } });
  assert.equal(heard.length, 1, "unsubscribed");
  delete d["roxtra.outfitRotator"];
}

// ── a rotation stops when a different account is signed in right now ──
{
  const E = await load("src/shared/avatareditor.ts");
  assert.equal(E.rotatorAccountCheck(5, 5), "go");
  assert.equal(E.rotatorAccountCheck(5, 6), "stop", "account switched: stop");
  assert.equal(E.rotatorAccountCheck(5, null), "wait", "lookup failed: skip this round, keep the state");
  assert.equal(E.rotatorAccountCheck(0, 5), "stop", "a state without an owner never wears");
  assert.notEqual(E.rotatorAccountCheck(5, 6), "go", "guard: a different account must never be allowed to wear");
}
console.log("avatarstore.test.mjs: all assertions passed");
