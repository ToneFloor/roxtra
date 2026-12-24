// Appear offline and In Studio, the worker's side. Breaks if: something starts without a yes, one account's yes counts for another, or the rule that
// hides you stays behind after the switch went off, ROXTRA was updated, or somebody else signed in.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { event, fakeChrome, fakeRoblox, later, startWorker } from "../kit.mjs";

const KEY = "roxtra.settings", YES = "roxtra.presence";
let rules, cookie, uid, w, asked;
const boot = async () => { w = await startWorker('export { worker } from "./features/accounts/worker"; export { block } from "./features/accounts/worker/presence";'); await later(20); };
const ask = async (said = null) => (await w.send("rx-presence", { said })).value;
const yes = (mode = "offline", as = uid) => ask({ mode, as, yes: true });
const set = async (patch) => { await w.as((api) => api.saveSettings(patch)); await later(20); };
/** Waits for it: on a busy computer one fixed wait is too short. */
const rulesAre = async (n, why) => { for (let i = 0; i < 200 && rules.size !== n; i++) await later(10); assert.equal(rules.size, n, why); };
beforeEach(async () => {
  rules = new Map(); cookie = "login-one"; uid = 10;
  fakeChrome({ local: { [KEY]: { "presence.offline": true } } });
  Object.assign(chrome.runtime, { onInstalled: event(), onStartup: event(), onMessage: event(), onConnect: event() });
  chrome.cookies = { get: async () => cookie ? { name: ".ROBLOSECURITY", value: cookie } : null };
  chrome.declarativeNetRequest = { updateSessionRules: async ({ removeRuleIds, addRules }) => { for (const i of removeRuleIds) rules.delete(i); for (const r of addRules) { assert.ok(!rules.has(r.id)); rules.set(r.id, r); } } };
  asked = fakeRoblox((q) => q.url.endsWith("/users/authenticated") ? uid ? { json: { id: uid } } : { status: 401 } : { status: 404 });
  await boot();
});

test("asks first; a yes for this account adds one rule for the one address", async () => {
  assert.equal(await ask(), "ask");
  await rulesAre(0, "nothing before the yes");
  assert.equal(await yes("offline", 77), "ask", "a yes shown to another account does not count");
  assert.equal(await yes("studio"), "ask", "a yes to something else does not count");
  await rulesAre(0);
  assert.equal(await yes(), "offline");
  const [r] = rules.values();
  assert.deepEqual([rules.size, r.action.type, r.condition.urlFilter, r.condition.initiatorDomains], [1, "block", "||apis.roblox.com/user-heartbeats-api/pulse", ["roblox.com"]]);
  const before = asked.length;
  assert.equal(await ask(), "offline");
  assert.equal(asked.length, before, "the next page needs no request");
});
test("a page that wakes the worker, and a browser start: the block stays", async () => {
  assert.equal(await yes(), "offline");
  const real = navigator.locks.request; // the browser answers for its lock a moment later, not at once
  Object.defineProperty(navigator.locks, "request", { configurable: true, value: async (...a) => { await later(5); return real.apply(navigator.locks, a); } });
  try {
    Object.assign(chrome.runtime, { onMessage: event(), onInstalled: event(), onStartup: event() });
    w = await startWorker('export { worker } from "./features/accounts/worker"; export { block } from "./features/accounts/worker/presence";');
    assert.equal(await ask(), "offline"); await rulesAre(1, "still blocked");
  } finally { delete navigator.locks.request; }
});
test("not now: no more questions until the switch was off", async () => {
  assert.equal(await ask({ mode: "offline", as: uid, yes: false }), null);
  assert.equal(await ask(), null);
  await set({ "presence.offline": false }); await set({ "presence.offline": true });
  assert.equal(await ask(), "ask");
});
test("a Not now on a question still open in another tab, after the yes here: the yes stays", async () => {
  await yes();
  assert.equal(await ask({ mode: "offline", as: uid, yes: false }), "offline");
  await rulesAre(1); assert.equal(await ask(), "offline");
});
test("switched off: the rule goes at once, and so does the yes", async () => {
  await yes();
  await set({ "presence.offline": false });
  await rulesAre(0);
  assert.equal(chrome.storage.local.data[YES], undefined);
  assert.equal(await yes(), null, "a late yes changes nothing");
  await rulesAre(0);
});
test("from offline to In Studio: the rule goes, and it is a new question", async () => {
  await yes();
  await set({ "presence.offline": false, "presence.studio": true });
  await rulesAre(0);
  assert.equal(await ask(), "ask");
  assert.equal(await yes("studio"), "studio");
  await rulesAre(0, "In Studio blocks nothing");
});
test("updated: gone; a browser start: back only for the same login", async () => {
  await yes();
  chrome.runtime.onInstalled.fire({ reason: "update" }); await later(20);
  await rulesAre(0);
  chrome.runtime.onStartup.fire(); await later(20);
  await rulesAre(1);
  rules.clear(); cookie = "login-two"; uid = 20;
  chrome.runtime.onStartup.fire(); await later(200);
  await rulesAre(0);
});
test("another account on the site: gone, and it is asked itself", async () => {
  await yes();
  cookie = "login-two"; uid = 20;
  assert.equal(await ask(), "ask");
  await rulesAre(0);
  cookie = "login-one"; uid = 10;
  assert.equal(await ask(), "ask", "the first one's yes ended there");
});
test("the same person with a new login keeps the yes; signed out, or no answer from Roblox: nothing is blocked", async () => {
  await yes();
  cookie = "login-renewed";
  assert.equal(await ask(), "offline");
  cookie = ""; assert.equal(await ask(), null); await rulesAre(0);
  cookie = "login-three"; uid = 0;
  assert.equal(await ask(), undefined); await rulesAre(0);
});
test("a swap in Switch Accounts: gone before the next page", async () => {
  await yes();
  await w.api.forget(); await later(5);
  await rulesAre(0);
});
test("switched off while the answer was on its way: no rule stays", async () => {
  const add = chrome.declarativeNetRequest.updateSessionRules;
  chrome.declarativeNetRequest.updateSessionRules = async (o) => { if (o.addRules.length) await chrome.storage.local.set({ [KEY]: {} }); return add(o); };
  assert.equal(await yes(), null);
  await rulesAre(0);
});
for (const [name, change] of [["off", [{ "presence.offline": false }]], ["off and on again", [{ "presence.offline": false }, { "presence.offline": true }]], ["to In Studio", [{ "presence.offline": false, "presence.studio": true }]]])
  test(`a yes that comes after the switch went ${name} is not kept: the next time asks again`, async () => {
    const held = Promise.withResolvers(), begun = Promise.withResolvers();
    fakeRoblox(async () => { begun.resolve(); await held.promise; return { json: { id: uid } }; });
    const late = yes(); await begun.promise;
    for (const c of change) await set(c);
    held.resolve(); assert.equal(await late, null);
    assert.equal(chrome.storage.local.data[YES], undefined); await rulesAre(0);
    await set({ "presence.offline": true, "presence.studio": false });
    assert.equal(await ask(), "ask");
  });
test("a yes that waited behind another tab's question while the switch went off and on again is dropped", async () => {
  const held = Promise.withResolvers(), begun = Promise.withResolvers();
  fakeRoblox(async () => { begun.resolve(); await held.promise; return { json: { id: uid } }; });
  const first = ask(); await begun.promise;
  const waiting = yes(); await later(5);
  await set({ "presence.offline": false }); await set({ "presence.offline": true });
  held.resolve(); await first;
  assert.equal(await waiting, null); await rulesAre(0); assert.equal(chrome.storage.local.data[YES], undefined);
  assert.equal(await ask(), "ask");
});
test("off and on again while the browser is still taking the rule away: the old yes does not count once more", async () => {
  await yes();
  const held = Promise.withResolvers(), rule = chrome.declarativeNetRequest.updateSessionRules;
  chrome.declarativeNetRequest.updateSessionRules = async (o) => { if (!o.addRules.length) await held.promise; return rule(o); };
  await set({ "presence.offline": false }); await set({ "presence.offline": true });
  const asking = ask(); await later(20); held.resolve();
  assert.equal(await asking, "ask"); await rulesAre(0);
});
test("switched on: the page that asks at that same moment gets its question", async () => {
  const { local } = chrome.storage, get = local.get;
  local.get = async function (...a) { await later(4); return get.apply(this, a); };
  for (const ms of [0, 1, 2, 3, 6]) {
    await set({ "presence.offline": false }); await later(40);
    const saved = Promise.withResolvers(), heard = (c, area) => { if (area === "local" && c[KEY]) saved.resolve(); };
    chrome.storage.onChanged.addListener(heard);
    const save = w.as((api) => api.saveSettings({ "presence.offline": true }));
    await saved.promise; chrome.storage.onChanged.removeListener(heard); if (ms) await later(ms);
    assert.equal(await ask(), "ask", `${ms} ms after the save`); await save;
  }
});
test("only a page of www.roblox.com may ask", async () => {
  const r = await w.send("rx-presence", { said: null }, { id: "roxtra-test", frameId: 0, url: "https://evil.example/", tab: { id: 8 } });
  assert.equal(r.ok, false);
});
