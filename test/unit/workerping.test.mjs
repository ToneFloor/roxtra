// The worker no longer listens to storage.onChanged; writers message it instead (src/shared/workerPing.ts).
// Fails if a key the worker acts on is renamed without WORKER_KEYS, or if a settings save / watch-list write stops messaging it.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const entry = `
export { WORKER_KEYS, pingWorker, onPing } from "./src/shared/workerPing";
export { K_ITEMS, K_EXTRA, K_PINS } from "./src/shared/notify";
export { saveSettings, resetSettings } from "./src/shared/settingsCore";
export { writeScoped, removeScoped } from "./src/shared/userScope";
`;
const out = await esbuild.build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: "ts" }, bundle: true, format: "esm", write: false });
const sent = [];
const d = {};
const local = {
  async get(k) { return Object.fromEntries([].concat(k).filter((x) => x in d).map((x) => [x, d[x]])); },
  async set(o) { Object.assign(d, o); }, async remove(k) { for (const x of [].concat(k)) delete d[x]; },
};
globalThis.chrome = { storage: { local }, runtime: { sendMessage: (m) => { sent.push(m); return Promise.reject(new Error("no receiver")); } } };
if (!globalThis.navigator?.locks) Object.defineProperty(globalThis, "navigator", { value: { locks: { request: (_k, fn) => fn() } }, configurable: true });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// every key the worker's listeners check is in the list the writers filter by
for (const k of ["roxtra.settings", m.K_ITEMS, m.K_EXTRA, m.K_PINS]) assert.ok(m.WORKER_KEYS.includes(k), k + " reaches the worker");

await m.saveSettings({ "ui.contextMenu": true });
assert.deepEqual(sent.pop(), { type: "rx-changed", keys: ["roxtra.settings"] }, "a settings save messages the worker");
await m.resetSettings();
assert.deepEqual(sent.pop(), { type: "rx-changed", keys: ["roxtra.settings"] }, "a reset too");

await m.writeScoped(local, 42, { [m.K_ITEMS]: [], "rx.search.recent": [] });
assert.deepEqual(sent.pop(), { type: "rx-changed", keys: [m.K_ITEMS] }, "a watch-list write messages the worker with the base key only");
await m.writeScoped(local, 42, { "rx.search.recent": [1] });
await m.removeScoped(local, 42, ["roxtra.layout"]);
assert.equal(sent.length, 0, "writes the worker does not use send nothing (that was the point: no wake)");
m.pingWorker([m.K_PINS + "@42", m.K_PINS + "@7"]);
assert.deepEqual(sent.pop(), { type: "rx-changed", keys: [m.K_PINS] }, "per-account keys fold to one base key");

globalThis.chrome = {}; // orphaned content script: never throws
m.pingWorker(["roxtra.settings"]);
globalThis.chrome = { storage: { local }, runtime: { onMessage: { addListener() {} } } };
const updates = [];
m.onPing(keys => updates.push(keys));
await m.saveSettings({ "ui.contextMenu": false });
assert.deepEqual(updates, [["roxtra.settings"]], "a save inside the worker must notify its own listeners");
console.log("workerping.test.mjs: all assertions passed");
