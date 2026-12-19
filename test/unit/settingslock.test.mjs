// settingsCore's save lock where navigator.locks does not exist (Node 22; every supported browser has Web Locks):
// overlapping saves must still run one at a time, so none of them drops another's change. Fails if the fallback is removed
// (TypeError at navigator.locks.request) or if it lets read-then-write saves interleave.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} }); // a host without Web Locks
const d = {};
const tick = () => new Promise((r) => setTimeout(r, 1));
globalThis.chrome = {
  storage: {
    local: {
      async get(k) { await tick(); return structuredClone(Object.fromEntries([].concat(k).filter((x) => x in d).map((x) => [x, d[x]]))); },
      async set(o) { await tick(); Object.assign(d, structuredClone(o)); },
      async remove(k) { for (const x of [].concat(k)) delete d[x]; },
    },
    onChanged: { addListener() {} },
  },
  runtime: { id: "x", sendMessage: async () => undefined },
};
const out = await esbuild.build({ entryPoints: ["src/shared/settingsCore.ts"], bundle: true, format: "esm", write: false, logLevel: "silent" });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
await Promise.all(Array.from({ length: 12 }, (_, i) => m.saveSettings({ ["k" + i]: i })));
assert.deepEqual(Object.keys(d["roxtra.settings"]).sort(), Array.from({ length: 12 }, (_, i) => "k" + i).sort(), "every overlapping save kept");
// a failing save does not jam the queue
const realSet = chrome.storage.local.set; chrome.storage.local.set = async () => { throw new Error("quota"); };
await assert.rejects(m.saveSettings({ bad: 1 }), /quota/);
chrome.storage.local.set = realSet;
await m.saveSettings({ after: 1 });
assert.equal(d["roxtra.settings"].after, 1, "saves continue after a failed one");
console.log("settingslock.test.mjs: all assertions passed");
