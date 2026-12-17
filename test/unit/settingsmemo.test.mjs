// loadSettings() reads storage once per tab; one storage.onChanged listener serves every watcher (settingsCore.ts, state on shared()).
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const d = {}; let gets = 0; const listeners = [];
globalThis.chrome = { storage: {
  local: {
    async get(k) { gets++; const ks = [].concat(k); return structuredClone(Object.fromEntries(ks.filter((x) => x in d).map((x) => [x, d[x]]))); },
    async set(o) { Object.assign(d, structuredClone(o)); },
    async remove(k) { for (const x of [].concat(k)) delete d[x]; },
  },
  onChanged: { addListener: (f) => listeners.push(f) },
} };
globalThis.document = {}; // a page context (the worker has no document and never keeps a copy)
let n = 0;
const load = async () => { // a second bundle of the same page: its own module copy, the same shared()
  const out = await esbuild.build({ entryPoints: ["src/shared/settingsCore.ts"], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(`${out.outputFiles[0].text}\n//${n++}`).toString("base64"));
};
const KEY = "roxtra.settings";
const a = await load(), b = await load();
d[KEY] = { "theme.amoled": true };

// Fails if every bundle (or every call) reads storage again.
const [s1, s2, s3] = await Promise.all([a.loadSettings(), b.loadSettings(), a.loadSettings()]);
assert.equal(gets, 1, "three loads from two bundles: one storage read");
assert.equal(s1["theme.amoled"], true);
s1["theme.amoled"] = false; assert.equal((await b.loadSettings())["theme.amoled"], true, "a caller changing its copy does not change the others");

// Fails if each watcher adds its own storage.onChanged listener.
const seenA = [], seenB = [];
a.watchSettings((s) => seenA.push(s["theme.amoled"])); b.watchSettings((s) => seenB.push(s["theme.amoled"])); b.watchSettings(() => { throw new Error("one bad watcher"); });
assert.equal(listeners.length, 1, "one listener for the tab");

// Fails if a change in storage leaves loadSettings() answering with the old values.
const stop = b.watchSettings(() => seenB.push("detached panel"));
stop();
listeners[0]({ [KEY]: { newValue: { "theme.amoled": false } } }, "local");
assert.deepEqual([seenA, seenB], [[false], [false]], "every watcher hears it, one throwing watcher does not stop the rest");
gets = 0; assert.equal((await a.loadSettings())["theme.amoled"], false); assert.equal(gets, 0, "kept copy updated without another read");
listeners[0]({ [KEY]: { newValue: { "theme.amoled": true } } }, "sync"); assert.equal(seenA.length, 1, "other areas are ignored");

// Fails if a save followed by a load answers with the values from before the save.
await a.saveSettings({ "x.y": 7 });
assert.equal((await b.loadSettings())["x.y"], 7, "load right after a save sees it, even before the change event arrives");
await a.resetSettings(); assert.equal((await b.loadSettings())["x.y"], undefined, "and after a reset");

// other storage keys ride the same listener
const other = []; a.onLocalChanged((c) => other.push(Object.keys(c)));
listeners[0]({ "rx.other": { newValue: 1 } }, "local"); assert.deepEqual(other, [["rx.other"]]); assert.equal(listeners.length, 1);
console.log("settingsmemo.test ok");
