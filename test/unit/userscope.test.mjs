// Per-account storage helper: keys, planning/migration, scoped reads and writes, name cache. Pure logic over an in-memory fake.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/userScope.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

const mem = (init = {}) => {
  const d = structuredClone(init);
  return {
    d,
    async get(k) { if (k == null) return structuredClone(d); const keys = typeof k === "string" ? [k] : k; return structuredClone(Object.fromEntries(keys.filter((x) => x in d).map((x) => [x, d[x]]))); },
    async set(o) { Object.assign(d, structuredClone(o)); },
    async remove(k) { for (const x of [].concat(k)) delete d[x]; },
  };
};

// ── keys ──
assert.equal(m.scopedKey("rx.pt.recent", 42), "rx.pt.recent@42");
assert.equal(m.scopedKey("rx.pt.recent", "42"), "rx.pt.recent@42", "digit strings are ids too");
for (const bad of [null, undefined, 0, -3, 1.5, "abc", "", NaN, "4 2", 2 ** 60, {}]) assert.equal(m.scopedKey("k", bad), null, `no key for ${String(bad)}`);
assert.deepEqual(m.parseScoped("rx.pt.m.2026-12@42"), { base: "rx.pt.m.2026-12", userId: 42 });
assert.equal(m.parseScoped("rx.pt.recent"), null); assert.equal(m.parseScoped("a@b"), null); assert.equal(m.parseScoped("@5"), null);
assert.equal(m.baseOf("rx.nt.log@9"), "rx.nt.log"); assert.equal(m.baseOf("rx.nt.log"), "rx.nt.log");
assert.notEqual(m.scopedKey("k", 1), m.scopedKey("k", 11), "ids never collide (1 vs 11)");
assert.deepEqual(m.usersInKeys(["rx.pt.recent@7", "rx.pt.m.2026-12@42", "rx.nt.log@9", "rx.pt.meta", "rx.pt.recent"], ["rx.pt."]), [7, 42]);
assert.deepEqual(m.keysOfUser(["a@1", "a@11", "b@1", "a"], 1, ["a"]), ["a@1"], "exact user only: not 11, not unscoped, not another prefix");
assert.deepEqual(m.keysOfUser(["a@1"], null, ["a"]), []);

// ── migration plan (pure) ──
{
  const have = { a: 1, b: 2, "a@5": "mine", c: undefined };
  const p = m.planMigration(have, ["a", "b", "c", "d"], 5);
  assert.deepEqual(p.set, { "b@5": 2 }, "moves b; keeps the existing a@5; skips missing c, d");
  assert.deepEqual(p.remove, ["b"], "an unscoped key is only removed when it was copied (a is kept: nothing was lost)");
  assert.deepEqual(m.planMigration(have, ["a"], null), { set: {}, remove: [] }, "unknown user: no plan");
  assert.deepEqual(m.planMigration({ "a@3": 1 }, ["a@3"], 5), { set: {}, remove: [] }, "an already scoped key is never re-scoped");
}

// ── migration (storage) ──
{
  const area = mem({ "rx.pt.recent": [1], "rx.pt.games": { 1: 1 }, "rx.pt.recent@7": ["seven"], other: 1 });
  assert.equal(await m.migrateUnscoped(area, "pt", null, ["rx.pt.recent", "rx.pt.games"]), false, "logged out: nothing moves");
  assert.ok("rx.pt.recent" in area.d && !("rx.us.mig.pt" in area.d), "and no marker is set");
  assert.equal(await m.migrateUnscoped(area, "pt", 42, ["rx.pt.recent", "rx.pt.games"], 123), true);
  assert.deepEqual(area.d["rx.pt.recent@42"], [1]); assert.deepEqual(area.d["rx.pt.games@42"], { 1: 1 });
  assert.ok(!("rx.pt.recent" in area.d) && !("rx.pt.games" in area.d), "the unscoped copies are gone");
  assert.deepEqual(area.d["rx.pt.recent@7"], ["seven"], "another user's data is never touched or deleted");
  assert.deepEqual(area.d["rx.us.mig.pt"], { to: 42, at: 123 });
  // idempotent + never given to a second account
  const snap = JSON.stringify(area.d);
  assert.equal(await m.migrateUnscoped(area, "pt", 42, ["rx.pt.recent"]), false); assert.equal(JSON.stringify(area.d), snap, "second run changes nothing");
  area.d["rx.pt.recent"] = ["late legacy write from an old tab"];
  assert.equal(await m.migrateUnscoped(area, "pt", 7, ["rx.pt.recent"]), false, "a second account does not inherit leftovers");
  assert.ok(!("rx.pt.recent@7" in area.d && area.d["rx.pt.recent@7"][0] !== "seven"), "user 7's own value is intact");
  // groups are independent
  assert.equal(await m.migrateUnscoped(area, "nt", 7, ["other"]), true); assert.equal(area.d["other@7"], 1);
  // a scoped value that already exists is not overwritten, and the unscoped one is kept (nothing deleted)
  const a2 = mem({ k: "old", "k@5": "new" });
  await m.migrateUnscoped(a2, "x", 5, ["k"]); assert.equal(a2.d["k@5"], "new"); assert.equal(a2.d.k, "old");
}

// ── scoped read / write / remove ──
{
  const area = mem({ "k@1": "one", "k@2": "two", k: "legacy" });
  assert.deepEqual(await m.readScoped(area, 1, ["k", "z"]), { k: "one" }, "reads only the viewed user's key");
  assert.equal(await m.readScoped(area, null, ["k"]), null, "unknown user: nothing is read (not even the legacy key)");
  assert.equal(await m.writeScoped(area, null, { k: "x" }), false); assert.equal(area.d.k, "legacy", "unknown user: nothing is written");
  assert.equal(await m.writeScoped(area, 2, { k: "TWO", n: 5 }), true);
  assert.equal(area.d["k@2"], "TWO"); assert.equal(area.d["n@2"], 5); assert.equal(area.d["k@1"], "one", "user 1 is untouched by a write for user 2");
  assert.equal(await m.removeScoped(area, 1, ["k"]), true); assert.ok(!("k@1" in area.d) && "k@2" in area.d && "k" in area.d);
  assert.equal(await m.removeScoped(area, 0, ["k"]), false);
}

// ── remembered user ──
{
  const area = mem();
  assert.equal(await m.lastUser(area), null);
  await m.rememberUser(area, 5); await m.rememberUser(area, 6); await m.rememberUser(area, 5); await m.rememberUser(area, "junk");
  assert.equal(await m.lastUser(area), 5); assert.deepEqual(await m.seenUsers(area), [5, 6]);
}

// ── names ──
{
  const n = m.cleanNames({ 5: { n: "Ann\u0000", u: "ann" }, x: { n: "bad" }, 6: { n: 7 }, 7: null });
  assert.deepEqual(n, { 5: { n: "Ann", u: "ann" } });
  assert.equal(m.nameLabel(5, n), "Ann (@ann)"); assert.equal(m.nameLabel(9, n), "User 9");
}

console.log("userscope.test.mjs: all assertions passed");
