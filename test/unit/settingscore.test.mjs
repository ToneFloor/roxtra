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
d[KEY] = { "friends.bulkUnfriend": true, "theme.amoled": true };
await m.migrateSettings();
assert.deepEqual(d[KEY], { "theme.amoled": true });
assert.equal((await m.loadSettings())["friends.bulkUnfriend"], false);
await m.saveSettings({ "friends.bulkUnfriend": true }); // a deliberate choice after the migration stays
await m.migrateSettings();
assert.equal(d[KEY]["friends.bulkUnfriend"], true, "migration runs only once");

// fresh profile: marker is set, no settings object is invented
for (const k of Object.keys(d)) delete d[k];
await m.migrateSettings();
assert.equal(KEY in d, false);
console.log("settingscore ok");
