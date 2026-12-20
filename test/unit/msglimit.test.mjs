// Per-sender rate limits on the worker messages that open tabs (security report 2026-12-19): rx-open-tabs, rx-open-page,
// rx-open-playtime (rx-rolimons-player is covered in rolimons-bg.test.mjs). Loads the real background worker against a fake
// chrome.* (like worker-wakes.test.mjs) and dispatches to its real onMessage listeners.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false, logLevel: "silent" })).outputFiles[0].text).toString("base64"));

// ── the bucket itself ──
{
  const L = await load("src/background/msgLimit.ts");
  const a = { tab: { id: 1 }, frameId: 0 }, b = { tab: { id: 2 }, frameId: 0 }, page = { url: "chrome-extension://x/options/options.html" };
  const { burst, everyMs } = L.MSG_LIMITS["rx-open-tabs"];
  let ok = 0; for (let i = 0; i < 50; i++) ok += L.allowMessage("rx-open-tabs", a, 1000) ? 1 : 0;
  assert.equal(ok, burst, "a loop gets only the burst");
  assert.equal(L.allowMessage("rx-open-tabs", b, 1000), true, "another tab is not affected");
  assert.equal(L.allowMessage("rx-open-tabs", page, 1000), true, "an extension page has its own bucket");
  assert.equal(L.allowMessage("rx-open-page", a, 1000), true, "each message type has its own bucket");
  assert.equal(L.allowMessage("rx-open-tabs", a, 1000 + everyMs - 1), false, "not refilled yet");
  assert.equal(L.allowMessage("rx-open-tabs", a, 1000 + everyMs), true, "one token back after everyMs");
  assert.equal(L.allowMessage("rx-open-tabs", a, 1000 + everyMs), false);
  assert.equal(L.allowMessage("rx-open-tabs", a, 1e9), true, "refills after a long pause");
  for (let i = 0; i < 100; i++) assert.equal(L.allowMessage("rx-something-else", a, 1000), true, "unlimited types always pass");
  // a clock going backwards never mints tokens
  L.resetMessageLimits();
  for (let i = 0; i < burst; i++) L.allowMessage("rx-open-tabs", a, 5000);
  assert.equal(L.allowMessage("rx-open-tabs", a, 0), false);
  // many senders: memory stays bounded and nothing throws
  for (let i = 0; i < 5000; i++) L.allowMessage("rx-open-page", { tab: { id: 100 + i } }, 1000);
}

// ── the real handlers in the worker ──
const live = new Map();
const ev = (name) => ({ addListener(f) { if (!live.has(name)) live.set(name, new Set()); live.get(name).add(f); }, removeListener(f) { live.get(name)?.delete(f); }, hasListener: () => false });
const area = () => { const d = {}; return { async get(k) { if (k == null) return { ...d }; return Object.fromEntries([].concat(k).filter((x) => x in d).map((x) => [x, d[x]])); }, async set(o) { Object.assign(d, o); }, async remove() {}, async getKeys() { return Object.keys(d); } }; };
const ns = (path, extra = {}) => new Proxy(extra, { get(t, k) { if (k in t) return t[k]; if (typeof k !== "string") return undefined; return (t[k] = k.startsWith("on") ? ev(path + "." + k) : async () => undefined); } });
const opened = [];
globalThis.chrome = {
  storage: ns("storage", { local: area(), session: area(), onChanged: ev("storage.onChanged") }),
  runtime: ns("runtime", { id: "x", getURL: (p) => "chrome-extension://x/" + p, openOptionsPage: () => opened.push("options") }),
  alarms: ns("alarms", { get: async () => undefined, getAll: async () => [] }),
  tabs: ns("tabs", { create: async (o) => { opened.push(o.url); return {}; } }),
  cookies: ns("cookies"), webNavigation: ns("webNavigation"), notifications: ns("notifications"),
  contextMenus: ns("contextMenus"), declarativeNetRequest: ns("declarativeNetRequest"), windows: ns("windows"), action: ns("action"),
};
await load("src/background/background.ts");
const send = (msg, sender) => { for (const f of live.get("runtime.onMessage") ?? []) { try { f(msg, { id: "x", ...sender }, () => {}); } catch { /* not ours */ } } };
const loop = (msg, sender, n = 40) => { opened.length = 0; for (let i = 0; i < n; i++) send(msg, sender); return opened.length; };
const tab = (id) => ({ tab: { id, index: 0 }, frameId: 0, url: "https://www.roblox.com/x" });

assert.equal(loop({ type: "rx-open-page", page: "playtime" }, tab(1)), 5, "rx-open-page: 40 asks, burst of 5 opened");
assert.equal(loop({ type: "rx-open-page", page: "options" }, tab(2)), 5, "per tab");
assert.equal(loop({ type: "rx-open-playtime" }, tab(1)), 3, "rx-open-playtime: burst of 3");
const url = "https://www.roblox.com/catalog/1";
const per = loop({ type: "rx-open-tabs", urls: [url] }, tab(1));
assert.equal(per, 3, "rx-open-tabs: burst of 3 messages");
assert.equal(loop({ type: "rx-open-tabs", urls: Array(100).fill(url) }, tab(3), 10), 3 * 25, "each allowed message still opens at most OPEN_ALL_MAX tabs");
assert.equal(loop({ type: "rx-open-tabs", urls: [url] }, { ...tab(4), id: "evil" }), 0, "other extensions are still ignored");
// Exercise the real listener. Reject an entire edit if any part is outside the site's allowed settings.
function settingsRequest(message, sender = tab(1)) {
  return new Promise(resolve => {
    for (const fn of live.get("runtime.onMessage")) {
      if (fn(message, { id: "x", ...sender }, resolve) === true) return;
    }
    resolve(undefined);
  });
}
const save = (patch, sender, expected) => settingsRequest({ type: "rx-save-settings", patch, expected }, sender);
const reset = { type: "rx-reset-settings" };
const edit = { "peek.enabled": false };
for (const sender of [{ id: "other" }, { frameId: 1 }, { url: "https://example.org/" }]) {
  assert.equal(await save(edit, { ...tab(1), ...sender }), undefined);
  assert.equal(await settingsRequest(reset, { ...tab(1), ...sender }), undefined);
}
for (const bad of [{ "catalog.quickBuy": true }, { "adv.customCss": "a{}" }, { "unknown.key": true },
  { "peek.delay": "700" }, { "peek.delay": -1 }, { "theme.roundness": "invalid" }, { "theme.accent": "invalid" },
  { "streamer.last": "custom" }, { "streamer.preset": "off", "streamer.last": "invalid" }]) {
  assert.equal(await save({ ...edit, ...bad }), false);
}
const stored = async () => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"];
assert.equal(await stored(), undefined);
const good = { ...edit, "peek.delay": 700, "streamer.preset": "off", "streamer.last": "custom" };
assert.equal(await save(good), true);
const undo = { "peek.delay": 350, "peek.enabled": true };
assert.equal(await save(undo, tab(1), { "peek.delay": 800, ...edit }), false, "one stale value rejects the whole Undo");
assert.deepEqual(await stored(), good);
assert.equal(await save(undo, tab(1), { "peek.delay": 700, ...edit }), true);
assert.deepEqual(await stored(), { ...good, ...undo });
const restricted = { "catalog.quickBuy": true, "adv.customCss": "/* keep */" };
await chrome.storage.local.set({ "roxtra.settings": { ...restricted, ...edit, "streamer.preset": "streaming", "streamer.last": "recording" } });
assert.equal(await settingsRequest(reset), true);
assert.deepEqual(await stored(), restricted, "reset clears the remembered preset and preserves options-only settings");
console.log("msglimit.test.mjs: all assertions passed");
