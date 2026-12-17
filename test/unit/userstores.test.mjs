// Per-account stores of the content scripts: every family lives under key@<user id>, migrates once to the signed-in account,
// and one account never reads or overwrites another account's data. Pure logic over an in-memory fake of chrome.storage.local.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";
const load = async (file) => {
  const out = await esbuild.build({ entryPoints: [file], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
};
const mem = (init = {}) => {
  const d = structuredClone(init);
  return {
    d,
    async get(k) { if (k == null) return structuredClone(d); const keys = typeof k === "string" ? [k] : k; return structuredClone(Object.fromEntries(keys.filter((x) => x in d).map((x) => [x, d[x]]))); },
    async set(o) { Object.assign(d, structuredClone(o)); },
    async remove(k) { for (const x of [].concat(k)) delete d[x]; },
  };
};
const U = await load("src/shared/userScope.ts");
const S = await load("src/shared/userStores.ts");

// ── the family list matches the constants the feature modules really use (a drifted string would silently skip the migration) ──
const constOf = (file, name) => { const m = new RegExp(`${name}\\s*=\\s*"([^"]+)"`).exec(fs.readFileSync(file, "utf8")); assert.ok(m, `${name} in ${file}`); return m[1]; };
const expected = {
  fr: [constOf("src/shared/friendcatUi.ts", "KEY_PINS"), constOf("src/shared/friendcatUi.ts", "KEY_TRACK")],
  bm: [constOf("src/shared/gameextras.ts", "BOOKMARKS_KEY")],
  dc: [constOf("src/shared/discover.ts", "HIDDEN_KEY"), constOf("src/shared/discover.ts", "PLAYLISTS_KEY")],
  ev: [constOf("src/shared/discover.ts", "REMINDERS_KEY")],
  ps: [constOf("src/shared/powersearch.ts", "HISTORY_KEY")],
  pn: [constOf("src/content/profileextras.ts", "KEY_NOTES")],
  tg: [constOf("src/shared/usertagsApi.ts", "KEY_CATS")],
  sv: [constOf("src/shared/servers.ts", "RECENT_KEY"), constOf("src/shared/servers.ts", "PRIVATE_KEY")],
  td: [/datesKey\s*=\s*scopedKey\(\s*"([^"]+)"\s*,\s*myId\s*\)/.exec(fs.readFileSync("src/content/trades.ts", "utf8"))?.[1]],
  tr: [constOf("src/shared/tradeRules.ts", "KEY")],
  of: [constOf("src/shared/avatareditor.ts", "ROTATOR_KEY"), constOf("src/shared/avatareditor.ts", "GAME_OUTFITS_KEY")],
};
assert.equal(constOf("src/content/home.ts", "KEY_PINS"), expected.fr[0], "home.ts and friends.ts share the pins key");
assert.equal(constOf("src/shared/notify.ts", "K_PINS"), expected.fr[0], "the background reads the same pins key");
assert.equal(S.ALL_GROUPS.length, Object.keys(expected).length);
for (const g of S.ALL_GROUPS) assert.deepEqual([...g.bases], expected[g.name], `group ${g.name} lists the real keys`);
assert.equal(new Set(S.ALL_GROUPS.map((g) => g.name)).size, S.ALL_GROUPS.length, "group names are unique (one marker each)");
const every = S.ALL_GROUPS.flatMap((g) => [...g.bases]);
assert.equal(new Set(every).size, every.length, "no base key is in two families");
assert.equal(S.groupOf("roxtra.gameBookmarks")?.name, "bm"); assert.equal(S.groupOf("roxtra.layout"), undefined, "global stores are not in any family");
for (const g of S.ALL_GROUPS) for (const b of g.bases) assert.equal(U.parseScoped(b), null, `${b} is a base key, not already scoped`);

// ── each family: migrates to user A once, user B never gets it ──
for (const g of S.ALL_GROUPS) {
  const legacy = Object.fromEntries(g.bases.map((b) => [b, { owner: "legacy " + b }]));
  const area = mem({ ...legacy, [U.scopedKey(g.bases[0], 9)]: { owner: "nine" }, "roxtra.layout": { keep: 1 } });
  // logged out: nothing moves and no marker is written
  assert.equal(await S.migrateGroup(area, g, null), false, `${g.name}: logged out`);
  assert.deepEqual(Object.keys(area.d).sort(), [...g.bases, U.scopedKey(g.bases[0], 9), "roxtra.layout"].sort(), `${g.name}: untouched while logged out`);
  // A signs in
  assert.equal(await S.migrateGroup(area, g, 5), true, `${g.name}: first run for A`);
  for (const b of g.bases) {
    assert.deepEqual(area.d[U.scopedKey(b, 5)], { owner: "legacy " + b }, `${g.name}: ${b} now belongs to A`);
    assert.ok(!(b in area.d), `${g.name}: the unscoped ${b} is gone (nothing left for anyone to read by accident)`);
  }
  assert.deepEqual(area.d[U.scopedKey(g.bases[0], 9)], { owner: "nine" }, `${g.name}: user 9's own data is untouched`);
  assert.deepEqual(area.d["roxtra.layout"], { keep: 1 }, `${g.name}: global keys are untouched`);
  assert.deepEqual(area.d["rx.us.mig." + g.name].to, 5);
  // B signs in later: gets nothing of A's, and a late legacy write is not handed to B
  assert.equal(await S.migrateGroup(area, g, 6), false, `${g.name}: second account does not migrate`);
  area.d[g.bases[0]] = { owner: "late legacy write" };
  assert.equal(await S.migrateGroup(area, g, 6), false);
  const readB = await U.readScoped(area, 6, [...g.bases]);
  assert.deepEqual(readB, {}, `${g.name}: B reads nothing of A's data (and not the stray unscoped key)`);
  const readA = await U.readScoped(area, 5, [...g.bases]);
  assert.deepEqual(readA[g.bases[0]], { owner: "legacy " + g.bases[0] }, `${g.name}: A still has its data`);
  // B writes: A is unchanged
  assert.equal(await U.writeScoped(area, 6, { [g.bases[0]]: { owner: "B" } }), true);
  assert.deepEqual((await U.readScoped(area, 5, [g.bases[0]]))[g.bases[0]], { owner: "legacy " + g.bases[0] }, `${g.name}: B's write does not touch A`);
  assert.equal(await U.writeScoped(area, null, { [g.bases[0]]: { owner: "anon" } }), false, `${g.name}: logged out writes nothing`);
  assert.ok(!JSON.stringify(area.d).includes('"anon"'), `${g.name}: no anon data anywhere`);
}

// ── guard that can fail: a reader that ignores the user would leak A's data to B ──
{
  const area = mem({ "roxtra.gameBookmarks@5": { bookmarks: { 1: {} } } });
  const leaky = async (_uid) => (await area.get("roxtra.gameBookmarks@5"))["roxtra.gameBookmarks@5"]; // what a wrong, user-less reader would do
  assert.ok(await leaky(6), "sanity: the data does exist");
  assert.equal((await U.readScoped(area, 6, ["roxtra.gameBookmarks"]))["roxtra.gameBookmarks"], undefined, "the scoped reader gives B nothing");
  assert.equal(await U.readScoped(area, undefined, ["roxtra.gameBookmarks"]), null, "no user id: no read at all");
}

// ── trade rules + audit log: load/save take the user ──
{
  const area = mem();
  globalThis.chrome = { storage: { local: area } };
  const T = await load("src/shared/tradeRules.ts");
  const rules = { ...T.emptyRules(), minGainPct: 7 };
  assert.equal(await T.saveAutomation(5, { rules, audit: [{ at: "t", tradeId: 1, userId: 2, userName: "x", mode: "dry-run", outcome: "would-decline", reasons: ["r"] }], evaluated: [1, 2] }), true);
  assert.ok("roxtra.tradeRules@5" in area.d && !("roxtra.tradeRules" in area.d), "saved under the account's key only");
  assert.equal((await T.loadAutomation(5)).rules.minGainPct, 7);
  assert.equal((await T.loadAutomation(5)).audit.length, 1);
  const b = await T.loadAutomation(6);
  assert.equal(b.audit.length, 0, "B has no audit log"); assert.notEqual(b.rules.minGainPct, 7, "B has none of A's rules");
  const anon = await T.loadAutomation(null);
  assert.equal(anon.audit.length, 0); assert.notEqual(anon.rules.minGainPct, 7, "logged out: empty");
  assert.equal(await T.saveAutomation(null, { rules, audit: [], evaluated: [] }), false, "logged out: not saved");
  assert.deepEqual(Object.keys(area.d), ["roxtra.tradeRules@5"]);
}

console.log("userstores.test.mjs: all assertions passed");
