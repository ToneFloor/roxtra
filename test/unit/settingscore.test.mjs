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

await m.saveSettings({ "theme.amoled": true });
assert.deepEqual(d[KEY], { "theme.amoled": true }, "only the changed key is stored");
await m.saveSettings({ "x.y": 1 });
assert.deepEqual(d[KEY], { "theme.amoled": true, "x.y": 1 }, "later saves add to the stored object");
assert.equal((await m.loadSettings())["friends.bulkUnfriend"], false, "an untouched key follows the current default");

// migration: old frozen default dropped, other choices and untouched keys survive, runs once
d[KEY] = { "friends.bulkUnfriend": true, "events.panel": true, "theme.amoled": true };
await m.migrateSettings();
assert.deepEqual(d[KEY], { "theme.amoled": true });
assert.equal((await m.loadSettings())["friends.bulkUnfriend"], false);
assert.equal((await m.loadSettings())["events.panel"], false, "the frozen Event reminders default is dropped too");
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

// two overlapping saves both survive. Fails without the lock in saveSettings.
d[KEY] = {};
await Promise.all([m.saveSettings({ a: 1 }), m.saveSettings({ b: 2 })]);
assert.deepEqual(d[KEY], { a: 1, b: 2 });
console.log("settingscore ok");
