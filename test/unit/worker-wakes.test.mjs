// The whole background worker (src/background/background.ts and everything it imports), loaded against a recording chrome.* fake.
// Fails if any module adds a listener that wakes the worker for nothing: storage.onChanged (every storage write from any tab),
// cookies.onChanged (every cookie on every site), or an always-on tabs.onRemoved / webNavigation.onCommitted (every closed tab,
// every roblox.com navigation). Also fails if a cold start does storage work at top level (it belongs in onInstalled/onStartup).
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const live = new Map(); // "storage.onChanged" -> Set of listeners currently registered
const reads = [];
const ev = (name) => ({
  addListener(f) { if (!live.has(name)) live.set(name, new Set()); live.get(name).add(f); },
  removeListener(f) { live.get(name)?.delete(f); },
  hasListener(f) { return !!live.get(name)?.has(f); },
});
const area = (name) => { const d = {}; return {
  async get(k) { reads.push([name, k]); if (k == null) return { ...d }; return Object.fromEntries([].concat(k).filter((x) => x in d).map((x) => [x, d[x]])); },
  async set(o) { Object.assign(d, o); }, async remove(k) { for (const x of [].concat(k)) delete d[x]; }, async getKeys() { reads.push([name, "keys"]); return Object.keys(d); },
}; };
// every namespace the worker touches; unknown members are events (so a new listener anywhere is recorded, not a crash)
const ns = (path, extra = {}) => new Proxy(extra, { get(t, k) { if (k in t) return t[k]; if (typeof k !== "string") return undefined; return (t[k] = k.startsWith("on") ? ev(path + "." + k) : async () => undefined); } });
globalThis.chrome = {
  storage: ns("storage", { local: area("local"), session: area("session"), onChanged: ev("storage.onChanged") }),
  runtime: ns("runtime", { id: "x", getURL: (p) => "chrome-extension://x/" + p }),
  alarms: ns("alarms", { get: async () => undefined, getAll: async () => [] }),
  cookies: ns("cookies"), tabs: ns("tabs"), webNavigation: ns("webNavigation"), notifications: ns("notifications"),
  permissions: ns("permissions"), contextMenus: ns("contextMenus"), declarativeNetRequest: ns("declarativeNetRequest"), windows: ns("windows"), action: ns("action"),
};
const out = await esbuild.build({ entryPoints: ["src/background/background.ts"], bundle: true, format: "esm", write: false, logLevel: "silent" });
await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
await new Promise((r) => setTimeout(r, 20));

const count = (n) => live.get(n)?.size ?? 0;
assert.equal(count("storage.onChanged"), 0, "no storage.onChanged in the worker");
assert.equal(count("cookies.onChanged"), 0, "no cookies.onChanged in the worker");
assert.equal(count("tabs.onRemoved"), 0, "no tab-close listener while no Switch Accounts window is open");
assert.equal(count("webNavigation.onCommitted"), 0, "no navigation listener while no Switch Accounts window is open");
assert.ok(count("runtime.onMessage") > 0 && count("alarms.onAlarm") > 0, "the real wake sources are still there");
// the one exception: the switcher's crash marker. A check cut short by a worker crash must put the old login back at the next start, not the next browser start.
assert.deepEqual(reads.filter(([a]) => a === "local"), [["local", "rx.accounts.restore"]], "a cold start reads only the switcher's crash marker");

// loading settings in the worker (every alarm does) must not start a storage listener either (settingsCore's tab cache)
for (const f of live.get("runtime.onStartup") ?? []) f();
for (const f of live.get("runtime.onInstalled") ?? []) f({ reason: "update" });
await new Promise((r) => setTimeout(r, 20));
assert.ok(reads.some(([a, k]) => a === "local" && [].concat(k).includes("roxtra.settings")), "startup work ran (settings were read)");
assert.equal(count("storage.onChanged"), 0, "still no storage.onChanged after the worker read its settings");
console.log("worker-wakes.test.mjs: all assertions passed");
