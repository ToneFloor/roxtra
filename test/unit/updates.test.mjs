// An early reload closes settings and clears the unlocked vault. Simulate the two
// Vivaldi APIs that reported no settings tab and zero bytes even with a key present.
import assert from "node:assert/strict";
import { build } from "esbuild";

let install, alarm, scheduled, reloads = 0;
let next = "0.10.0", keys = [], windows = [], active = [];
globalThis.chrome = {
  management: { getSelf: async () => ({ installType: "development" }) },
  runtime: {
    onStartup: { addListener() {} }, onInstalled: { addListener(f) { install = f; } },
    getManifest: () => ({ name: "Roxtra", version: "0.9.5" }), getURL: p => "chrome-extension://local/" + p,
    getContexts: async () => [{ contextType: "BACKGROUND" }], reload: () => reloads++,
  },
  storage: { session: { getKeys: async () => keys, getBytesInUse: async () => 0 } },
  tabs: { query: async filter => {
    assert.deepEqual(filter, { active: true, lastFocusedWindow: true, url: "https://*.roblox.com/*" });
    return active;
  } },
  alarms: { create: name => { scheduled = name; }, onAlarm: { addListener(f) { alarm = f; } } },
};
globalThis.clients = { matchAll: async () => windows };
globalThis.fetch = async url => {
  assert.equal(url, "chrome-extension://local/manifest.json");
  return { json: async () => ({ name: "Roxtra", version: next }) };
};
const out = await build({ stdin: { contents: 'import "./src/background/updates.ts"; export { tracked } from "./src/background/mcpLog.ts";', resolveDir: "." }, bundle: true, write: false, format: "esm" });
const { tracked } = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
install();
await new Promise(resolve => setImmediate(resolve));
assert.ok(scheduled);
async function tick(expected, name = scheduled) {
  alarm({ name });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reloads, expected);
}
await tick(0, "other");
windows = [{}]; await tick(0);
windows = []; keys = ["rx.accounts.key"]; await tick(0);
keys = ["rx.accounts.pending"]; await tick(0);
keys = []; active = [{}]; await tick(0);
active = []; next = "0.9.5"; await tick(0);
next = "0.9.4"; await tick(0);
// A remote MCP call is running, then just ended: a reload now would cut off the call or the next chunk of an upload.
next = "0.10.0";
let end;
const call = tracked(() => new Promise(resolve => { end = resolve; }));
await tick(0);
end(); await call; await tick(0);
const now = Date.now; Date.now = () => now() + 61_000;
await tick(1);
Date.now = now;
