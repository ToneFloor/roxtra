// Audit fix 1: a save must not freeze today's defaults into storage, and the one-time migration must reset flipped risky defaults.
// Fails if saveSettings goes back to merging into loadSettings() (stored object then holds every default),
// or if migrateSettings stops dropping the old `friends.bulkUnfriend: true`.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const d = {};
globalThis.chrome = { storage: { local: {
  async get(k) { const ks = [].concat(k); return structuredClone(Object.fromEntries(ks.filter((x) => x in d).map((x) => [x, d[x]]))); },
  async set(o) { Object.assign(d, structuredClone(o)); },
  async remove(k) { for (const x of [].concat(k)) delete d[x]; },
}, onChanged: { addListener() {} } } };
const out = await esbuild.build({ entryPoints: ["src/shared/settingsCore.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const KEY = "roxtra.settings";

assert.equal((await m.loadSettings())["accounts.enabled"], true, "the local switcher starts on");
assert.equal(d[KEY], undefined, "loading defaults writes nothing");
await m.saveSettings({ "theme.amoled": true });
assert.deepEqual(d[KEY], { "theme.amoled": true }, "only the changed key is stored");
await m.saveSettings({ "x.y": 1 });
assert.deepEqual(d[KEY], { "theme.amoled": true, "x.y": 1 }, "later saves add to the stored object");
assert.equal((await m.loadSettings())["friends.bulkUnfriend"], false, "an untouched key follows the current default");

// migration: old frozen default dropped, other choices and untouched keys survive, runs once
d[KEY] = { "friends.bulkUnfriend": true, "theme.amoled": true, "accounts.enabled": false };
await m.migrateSettings();
assert.deepEqual(d[KEY], { "theme.amoled": true, "accounts.enabled": false });
assert.equal((await m.loadSettings())["accounts.enabled"], false, "migration respects the switcher opt-out");
assert.equal((await m.loadSettings())["friends.bulkUnfriend"], false);
await m.saveSettings({ "friends.bulkUnfriend": true }); // a deliberate choice after the migration stays
await m.migrateSettings();
assert.equal(d[KEY]["friends.bulkUnfriend"], true, "migration runs only once");

// fresh profile: marker is set, no settings object is invented
for (const k of Object.keys(d)) delete d[k];
await m.migrateSettings();
assert.equal(KEY in d, false);

// a key added to the list later is migrated once, even on a profile that already ran the first migration (which stored 1).
// Fails if one marker blocks every later key, or if the first key is migrated a second time.
for (const k of Object.keys(d)) delete d[k];
d["roxtra.settingsMigrated"] = 1; d[KEY] = { "friends.bulkUnfriend": true, "new.risky": true, "theme.amoled": true };
const later = { "friends.bulkUnfriend": true, "new.risky": true };
await m.migrateSettings(later);
assert.deepEqual(d[KEY], { "friends.bulkUnfriend": true, "theme.amoled": true });
await m.saveSettings({ "new.risky": true }); await m.migrateSettings(later);
assert.equal(d[KEY]["new.risky"], true, "the later key is migrated only once too");

// nothing to delete: the settings object is not rewritten (a rewrite could undo a save made meanwhile)
delete d["roxtra.settingsMigrated"]; d[KEY] = { "theme.amoled": true };
const set = chrome.storage.local.set; const wrote = [];
chrome.storage.local.set = async (o) => { wrote.push(...Object.keys(o)); return set(o); };
await m.migrateSettings();
assert.deepEqual(wrote, ["roxtra.settingsMigrated"]);

// Regenerate invite link moved from store.psRegen to servers.psRegen (acts on the account): a saved "on" must stay on under the new id and
// the old id must go. Fails if the old choice is lost, or if the move runs again and overrides a later choice.
for (const k of Object.keys(d)) delete d[k];
d[KEY] = { "store.psRegen": true, "theme.amoled": true };
await m.migrateSettings();
assert.deepEqual(d[KEY], { "servers.psRegen": true, "theme.amoled": true }, "the saved value moves to the new id, the old id is dropped");
await m.saveSettings({ "servers.psRegen": false }); await m.migrateSettings();
assert.equal(d[KEY]["servers.psRegen"], false, "a later choice is not overridden");
d[KEY] = { "store.psRegen": false };
await m.migrateSettings();
assert.deepEqual(d[KEY], {}, "an old off just disappears (off is the default)");

// two overlapping saves both survive. Fails without the lock in saveSettings.
d[KEY] = {};
await Promise.all([m.saveSettings({ a: 1 }), m.saveSettings({ b: 2 })]);
assert.deepEqual(d[KEY], { a: 1, b: 2 });

// Merged switches (retro.corners / retro.font -> theme selects): a user who had the old switch ON keeps that look. perf.lowPowerThumbs is just dropped
// (its image rule is gone), and must NOT switch perf.skipOffscreen on for someone who turned that off. Fails if migrateSettings stops mapping them (the user silently loses square corners / Verdana / off-screen skipping),
// if the old id is left behind, or if an unrelated saved choice is touched.
for (const k of Object.keys(d)) delete d[k];
d[KEY] = { "retro.corners": true, "retro.font": true, "perf.lowPowerThumbs": true, "perf.skipOffscreen": false, "retro.flat": true, "theme.amoled": true };
await m.migrateSettings();
assert.deepEqual(d[KEY], { "theme.roundness": "square", "theme.font": "verdana", "perf.skipOffscreen": false, "retro.flat": true, "theme.amoled": true });
let l = await m.loadSettings();
assert.equal(l["theme.roundness"], "square"); assert.equal(l["theme.font"], "verdana"); assert.equal(l["perf.skipOffscreen"], false);
// the old switch was explicitly OFF: it is dropped and the new option keeps the user's own value
d[KEY] = { "retro.corners": false, "retro.font": false, "perf.lowPowerThumbs": false, "theme.roundness": "round", "theme.font": "mono", "perf.skipOffscreen": false };
await m.migrateSettings();
assert.deepEqual(d[KEY], { "theme.roundness": "round", "theme.font": "mono", "perf.skipOffscreen": false });
// running again (next worker start) changes nothing and does not rewrite
d[KEY] = { "theme.roundness": "square" };
const w2 = []; const set2 = chrome.storage.local.set; chrome.storage.local.set = async (o) => { w2.push(...Object.keys(o)); return set2(o); };
await m.migrateSettings(); await m.migrateSettings();
chrome.storage.local.set = set2;
assert.deepEqual(w2, [], "nothing to migrate: no write");
assert.deepEqual(d[KEY], { "theme.roundness": "square" });
// the same fold for an imported settings file
const o = { "retro.corners": true, "retro.font": true, "perf.lowPowerThumbs": true };
assert.equal(m.foldMerged(o), true);
assert.deepEqual(o, { "theme.roundness": "square", "theme.font": "verdana" });
assert.equal(m.foldMerged(o), false);
console.log("settingscore ok");
