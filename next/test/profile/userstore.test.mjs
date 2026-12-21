// Per-account lists. Breaks if an update loses 0.8.0 data, one account sees another's, or two edits at once drop one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, later, load } from "../kit.mjs";
const fresh = () => load("features/profile/userStore.ts");
const S = await fresh();
const families = Object.entries(S.FAMILIES);

test("the keys and markers of 0.8.0", async () => {
  const old = await load("", { code: `export { ALL_GROUPS } from "../../src/shared/userStores";` });
  assert.deepEqual(families.map(([name, bases]) => ({ name, bases })), old.ALL_GROUPS.map((g) => ({ name: g.name, bases: [...g.bases] })));
  const every = families.flatMap(([, b]) => b);
  assert.equal(new Set(every).size, every.length, "no base key is in two families");
  assert.equal(S.storageKey(42, "roxtra.profile.notes"), "roxtra.profile.notes@42");
  for (const bad of [null, undefined, 0, -1, 1.5, "x", "", NaN]) assert.equal(S.storageKey(bad, "roxtra.profile.notes"), null, String(bad));
});

for (const [name, bases] of families) test(`${name}: moves to the first account once, nobody else gets it`, async () => {
  const legacy = Object.fromEntries(bases.map((b) => [b, { owner: "legacy " + b }]));
  const d = fakeChrome({ local: { ...legacy, [bases[0] + "@9"]: { owner: "nine" }, "roxtra.layout": { keep: 1 } } }).storage.local.data;
  assert.equal(await S.moveOld(null, name), false, "logged out");
  assert.deepEqual(Object.keys(d).sort(), [...bases, bases[0] + "@9", "roxtra.layout"].sort(), "untouched while logged out");
  assert.equal(await S.moveOld(5, name), true, "first run for A");
  for (const b of bases) {
    assert.deepEqual(d[b + "@5"], { owner: "legacy " + b }, `${b} now belongs to A`);
    assert.ok(!(b in d), `the unscoped ${b} is gone`);
  }
  assert.deepEqual(d[bases[0] + "@9"], { owner: "nine" }, "user 9's own data is untouched");
  assert.deepEqual(d["roxtra.layout"], { keep: 1 }, "global keys are untouched");
  assert.deepEqual(d["rx.us.mig." + name].to, 5);
  assert.equal(await S.moveOld(6, name), false, "second account does not migrate");
  d[bases[0]] = { owner: "late legacy write" };
  assert.equal(await S.moveOld(6, name), false);
  const s = await fresh();
  for (const b of bases) assert.equal(await s.readMine(6, b), undefined, "B reads nothing of A's data, and not the stray unscoped key");
  assert.deepEqual(await s.readMine(5, bases[0]), { owner: "legacy " + bases[0] }, "A still has its data");
  assert.equal(await s.changeMine(6, bases[0], () => ({ owner: "B" })), true);
  assert.deepEqual(await s.readMine(5, bases[0]), { owner: "legacy " + bases[0] }, "B's write does not touch A");
  assert.equal(await s.changeMine(null, bases[0], () => ({ owner: "anon" })), false, "logged out writes nothing");
  assert.equal(await s.readMine(null, bases[0]), undefined, "no user id: no read at all");
  assert.ok(!JSON.stringify(d).includes('"anon"'), "no anon data anywhere");
});

test("a value the account already has is never overwritten, and the old one is kept", async () => {
  const d = fakeChrome({ local: { "roxtra.profile.notes": { 1: "old" }, "roxtra.profile.notes@5": { 2: "new" } } }).storage.local.data;
  await S.moveOld(5, "pn");
  assert.deepEqual([d["roxtra.profile.notes@5"], d["roxtra.profile.notes"]], [{ 2: "new" }, { 1: "old" }]);
});
test("old outfits go to the account that started the rotator", async () => {
  const d = fakeChrome({ local: { "roxtra.outfitRotator": { userId: 7 }, "roxtra.gameOutfits": { 1: 2 } } }).storage.local.data;
  await S.moveOld(5, "of");
  assert.deepEqual([d["roxtra.gameOutfits@7"], d["roxtra.gameOutfits@5"], d["rx.us.mig.of"].to], [{ 1: 2 }, undefined, 7]);
});
test("edits at the same time are all kept", async () => {
  const c = fakeChrome(), get = c.storage.local.get;
  c.storage.local.get = async (k) => { const v = await get(k); await later(2); return v; }; // a slow disk
  const s = await fresh(), add = (id) => s.changeMine(5, "roxtra.profile.notes", (now) => ({ ...now, [id]: "note" }));
  await Promise.all([1, 2, 3, 4].map(add));
  assert.deepEqual(Object.keys(await s.readMine(5, "roxtra.profile.notes")), ["1", "2", "3", "4"]);
});
test("two tabs: the browser's lock is held from the read to the write", async () => {
  const c = fakeChrome(), get = c.storage.local.get;
  c.storage.local.get = async (k) => { const v = await get(k); await later(2); return v; };
  let tail = Promise.resolve();
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks: { request: (_n, _o, run) => { const p = tail.then(run); tail = p.catch(() => {}); return p; } } } });
  const [a, b] = [await fresh(), await fresh()];
  await Promise.all([a.changeMine(5, "roxtra.playlists", (n) => ({ ...n, a: 1 })), b.changeMine(5, "roxtra.playlists", (n) => ({ ...n, b: 1 }))]);
  assert.deepEqual(await a.readMine(5, "roxtra.playlists"), { a: 1, b: 1 });
});
test("a failed read never leads to a write", async () => {
  const c = fakeChrome({ local: { "roxtra.tradeRules@5": { keep: 1 }, "rx.us.mig.tr": { to: 5, at: 1 } } });
  const s = await fresh(), get = c.storage.local.get; let ran = false;
  await s.readMine(5, "roxtra.tradeRules");
  c.storage.local.get = async () => { throw new Error("disk"); };
  await assert.rejects(s.changeMine(5, "roxtra.tradeRules", () => { ran = true; return {}; }), /disk/);
  c.storage.local.get = get;
  assert.deepEqual([ran, await s.readMine(5, "roxtra.tradeRules")], [false, { keep: 1 }]);
  assert.equal(await s.changeMine(5, "roxtra.tradeRules", () => undefined), true, "works again, and undefined removes");
  assert.equal("roxtra.tradeRules@5" in c.storage.local.data, false);
});
