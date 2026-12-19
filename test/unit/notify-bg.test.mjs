// Background notification logic against an in-memory fake of chrome.* and a mocked Roblox. No network, no browser.
// Covers: friend events riding on the playtime presence poll (ONE request, no second loop), trades, watched items,
// alarms, quiet hours, dedupe, at-most-once state ordering, back-off, offline.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const mem = () => {
  const d = {};
  return {
    d,
    async get(k) {
      if (k == null) return structuredClone(d);
      const keys = typeof k === "string" ? [k] : k;
      return structuredClone(Object.fromEntries(keys.filter((x) => x in d).map((x) => [x, d[x]])));
    },
    async set(o) { Object.assign(d, structuredClone(o)); },
    async remove(k) { for (const x of [].concat(k)) delete d[x]; },
  };
};
const local = mem(), session = mem();
const alarms = new Map(); const alarmFns = [];
const noop = { addListener() {} }, onMsg = [];
const shown = []; let clickFn = null; let cleared = [];
const created = [];
const notifications = {
  create: async (id, o) => { if (notifications.fail) throw new Error("refused"); shown.push({ id, ...o }); },
  clear: async (id) => { cleared.push(id); },
  onClicked: { addListener(fn) { clickFn = fn; } },
};
globalThis.chrome = {
  cookies: { get: async () => ({ value: "mock-login" }) },
  storage: { local, session }, // no storage.onChanged on purpose: writers message the worker instead
  alarms: { get: async (n) => alarms.get(n), getAll: async () => [...alarms.values()], create: (n, i) => alarms.set(n, { name: n, ...i, ...(i.when != null ? { scheduledTime: i.when } : {}) }), clear: async (n) => alarms.delete(n),
    onAlarm: { addListener(fn) { alarmFns.push(fn); } } },
  runtime: { id: "x", onInstalled: noop, onStartup: noop, onMessage: { addListener(f) { onMsg.push(f); } }, getURL: (p) => "chrome-extension://x/" + p },
  tabs: { create: (o) => created.push(o) },
  notifications,
};

const out = await esbuild.build({ entryPoints: ["src/background/notify.ts"], bundle: true, format: "esm", write: false });
await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const { runTick, ensureAlarm } = globalThis.__rxPlaytime;
const { runNotifyTick, ensureNotifyAlarm } = globalThis.__rxNotify;

const settings = (o) => local.set({ "roxtra.settings": o });
const at = (min, sec = 0, hour = 14) => new Date(2026, 11, 15, hour, min, sec).getTime();
const reset = () => { calls = []; shown.length = 0; created.length = 0; cleared = []; notifications.fail = false; globalThis.chrome.notifications = notifications; for (const k of Object.keys(local.d)) delete local.d[k]; for (const k of Object.keys(session.d)) delete session.d[k]; alarms.clear(); };

// mock Roblox
let calls, behave;
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers });
const mockFetch = async (url, init = {}) => {
  calls.push({ url: String(url), method: init.method ?? "GET", body: init.body ? JSON.parse(init.body) : undefined, cred: init.credentials });
  return behave(String(url), init);
};
const presenceCalls = () => calls.filter((c) => c.url.includes("presence.roblox.com") && c.body);
const P = (userId, type, rp = 0, extra = {}) => ({ userId, userPresenceType: type, rootPlaceId: rp || null, placeId: rp || null, lastLocation: rp ? "Game " + rp : "Website", universeId: rp ? 900 : null, ...extra });
// presence mock: CSRF handshake, own-id lookup, user names, and a per-test presence list
let pres = [];
const roblox = (extra) => (url, init) => {
  if (extra) { const r = extra(url, init); if (r) return r; }
  if (url.includes("users.roblox.com/v1/users/authenticated")) return json({ id: 42 });
  if (url.includes("users.roblox.com/v1/users")) { const ids = JSON.parse(init.body).userIds; return json({ data: ids.map((id) => ({ id, name: "user" + id, displayName: "Friend " + id })) }); }
  if (url.includes("presence.roblox.com")) {
    if (!init.headers["x-csrf-token"]) return json({}, 403, { "x-csrf-token": "TOK" });
    return json({ userPresences: typeof pres === "function" ? pres() : pres });
  }
  return json({}, 404);
};
const tick = (now, extra = {}) => runTick({ fetch: mockFetch, now, ...extra });
const ntick = (now, extra = {}) => runNotifyTick({ fetch: mockFetch, now, ...extra });
const logRows = () => local.d["rx.nt.log@42"] ?? [];

// ───────────────────────── 1. default OFF: nothing happens ─────────────────────────
reset(); behave = roblox();
assert.equal(await tick(at(0)), "off"); assert.equal(await ntick(at(0)), "off"); assert.equal(calls.length, 0, "no network with everything off");
await ensureAlarm(); await ensureNotifyAlarm(); assert.equal(alarms.size, 0, "no alarms with everything off");
await settings({ "notify.friends": true }); await ensureAlarm();
assert.equal(alarms.size, 1, "friend notifications on and the account unknown yet: one poll to find out who is signed in");
assert.equal(await tick(at(0)), "off"); assert.deepEqual(calls.map((c) => c.url), ["https://users.roblox.com/v1/users/authenticated"], "...only the cached id lookup, no presence request");
assert.equal(alarms.size, 0, "nobody to watch for that account: the alarm is cleared again");
calls = []; await ensureAlarm(); assert.equal(alarms.size, 0, "and it stays off now that the account is known (no request)"); assert.equal(calls.length, 0);

// ───────────────────────── 2. friends only (playtime OFF): one presence call, no own-id lookup ─────────────────────────
reset(); behave = roblox();
local.d["roxtra.friends.pins"] = [10, 11]; local.d["rx.nt.friends@42"] = [12];
await settings({ "notify.friends": true });
await ensureAlarm();
assert.deepEqual(alarms.get("rx-playtime"), { name: "rx-playtime", delayInMinutes: 1, periodInMinutes: 1 }, "the playtime alarm runs for notifications too");
pres = [P(10, 0), P(11, 0), P(12, 1)];
assert.equal(await tick(at(0)), "watching");
assert.deepEqual(presenceCalls().map((c) => c.body), [{ userIds: [12, 10, 11] }, { userIds: [12, 10, 11] }], "chosen then pinned, one request (plus the CSRF retry)");
assert.equal(calls.filter((c) => c.url.includes("authenticated")).length, 1, "the friends list is per account, so who we are is looked up once (cached 10 min)");
assert.ok(presenceCalls().every((c) => !c.body.userIds.includes(42)), "but with playtime off our own id is not part of the presence request");
assert.equal(shown.length, 0, "first poll is a baseline: no notification"); assert.equal(logRows().length, 0);
assert.equal(local.d["rx.pt.m.2026-12@42"], undefined, "nothing is counted as playtime");
calls = [];
pres = [P(10, 2, 321), P(11, 0), P(12, 1)];
assert.equal(await tick(at(1)), "watching");
assert.equal(presenceCalls().length, 1, "ONE presence call per minute, CSRF token cached");
assert.equal(calls.filter((c) => c.url.endsWith("/v1/users")).length, 1, "one name lookup, only because there was an event");
assert.equal(shown.length, 1); assert.equal(shown[0].title, "Friend 10"); assert.equal(shown[0].message, "Playing Game 321");
assert.equal(shown[0].iconUrl, "chrome-extension://x/icons/128.png"); assert.equal(shown[0].type, "basic");
assert.deepEqual(logRows().map((r) => [r.id, r.n, r.k, r.g, r.rp]), [[10, "Friend 10", "game", "Game 321", 321]], "logged with a name and game");
calls = [];
assert.equal(await tick(at(2)), "watching"); assert.equal(shown.length, 1, "same state again: nothing new"); assert.equal(calls.filter((c) => c.url.endsWith("/v1/users")).length, 0, "no name lookup without an event");
// click goes to the game PAGE
clickFn(shown[0].id); assert.deepEqual(created, [{ url: "https://www.roblox.com/games/321" }]); assert.deepEqual(cleared, [shown[0].id]);
clickFn("rxn:i:../../evil:1"); assert.equal(created.length, 1, "a bad id opens nothing");
// online events are off by default ("game" only), on with "both"
pres = [P(10, 2, 321), P(11, 1), P(12, 1)];
await tick(at(3)); assert.equal(shown.length, 1, "online alone does not notify by default"); assert.equal(logRows().length, 1, "and is not logged either");
await settings({ "notify.friends": true, "notify.friendEvents": "both" });
pres = [P(10, 2, 321), P(11, 0), P(12, 0)]; await tick(at(4));
pres = [P(10, 2, 321), P(11, 0), P(12, 1)]; await tick(at(5));
assert.equal(shown.length, 2); assert.equal(shown[1].message, "Is online"); assert.equal(shown[1].title, "Friend 12");
// turning the setting off forgets the baseline so re-enabling does not announce old news
await settings({}); await ensureNotifyAlarm(); assert.ok(!("rx.nt.pres@42" in local.d), "baseline dropped when switched off");
assert.equal(await tick(at(6)), "off", "off again: alarm is cleared"); assert.equal(alarms.has("rx-playtime"), false);

// pins are per account too: only the signed-in account's pins are watched, another account's are never read
reset(); behave = roblox();
local.d["roxtra.friends.pins@42"] = [10]; local.d["roxtra.friends.pins@7"] = [99]; local.d["rx.nt.friends@42"] = [12];
await settings({ "notify.friends": true }); await ensureAlarm();
pres = [P(10, 0), P(12, 0)];
assert.equal(await tick(at(0)), "watching");
assert.deepEqual(presenceCalls()[0].body, { userIds: [12, 10] }, "account 42 watches its own pin (10), not account 7's pin (99)");
reset(); behave = roblox();
local.d["roxtra.friends.pins@7"] = [99]; local.d["rx.nt.friends@42"] = [12];
await settings({ "notify.friends": true }); await ensureAlarm();
pres = [P(12, 0)];
assert.equal(await tick(at(0)), "watching");
assert.deepEqual(presenceCalls()[0].body, { userIds: [12] }, "with no pins of its own, 42 does not inherit account 7's pins");

// ───────────────────────── 3. playtime ON + friends ON share ONE request ─────────────────────────
reset(); behave = roblox();
local.d["rx.nt.friends@42"] = [12]; local.d["roxtra.friends.pins"] = [10];
await settings({ "playtime.track": true, "notify.friends": true });
pres = [P(42, 2, 5, { universeId: 99 }), P(10, 0), P(12, 0)];
assert.equal(await tick(at(0)), "playing");
assert.deepEqual(presenceCalls().at(-1).body, { userIds: [42, 12, 10] }, "own id first, then the watched friends, in the SAME request");
assert.equal(calls.filter((c) => c.url.includes("authenticated")).length, 1);
calls = []; pres = [P(42, 2, 5, { universeId: 99 }), P(10, 2, 800), P(12, 0)];
assert.equal(await tick(at(1)), "playing");
assert.equal(presenceCalls().length, 1, "still one presence request per minute with both features on");
assert.equal(local.d["rx.pt.m.2026-12@42"]["2026-12-15"]["99"], 2, "playtime keeps counting");
assert.equal(shown.length, 1, "and the friend event fired from the same answer");
// a friend list of 80 is cut to 50 (+ own id)
reset(); behave = roblox();
local.d["roxtra.friends.pins"] = Array.from({ length: 80 }, (_, i) => 100 + i);
await settings({ "playtime.track": true, "notify.friends": true }); pres = [P(42, 0)];
await tick(at(0)); assert.equal(presenceCalls().at(-1).body.userIds.length, 51, "own id + 50 friends, never more");
// pins excluded when the option is off
reset(); behave = roblox(); local.d["roxtra.friends.pins"] = [10]; local.d["rx.nt.friends@42"] = [12];
await settings({ "notify.friends": true, "notify.friendsPinned": false }); pres = [];
await tick(at(0)); assert.deepEqual(presenceCalls().at(-1).body, { userIds: [12] });
// playtime on, friends off: exactly the old request
reset(); behave = roblox(); await settings({ "playtime.track": true }); local.d["roxtra.friends.pins"] = [10]; pres = [P(42, 0)];
await tick(at(0)); assert.deepEqual(presenceCalls().at(-1).body, { userIds: [42] }, "pins are ignored when friend notifications are off");

// ───────────────────────── 4. quiet hours, missing permission, refused pop-ups ─────────────────────────
const friendRun = async (cfg) => {
  reset(); behave = roblox(); local.d["rx.nt.friends@42"] = [12]; await settings({ "notify.friends": true, ...cfg });
  pres = [P(12, 0)]; await tick(at(0)); pres = [P(12, 2, 77)]; return tick(at(1));
};
await friendRun({ "notify.quiet": true, "notify.quietFrom": 13, "notify.quietTo": 15 });
assert.equal(shown.length, 0, "no pop-up during quiet hours"); assert.equal(logRows().length, 1, "but the log still records it");
await friendRun({ "notify.quiet": true, "notify.quietFrom": 15, "notify.quietTo": 17 }); assert.equal(shown.length, 1, "outside the quiet window it shows");
await friendRun({ "notify.quiet": false, "notify.quietFrom": 13, "notify.quietTo": 15 }); assert.equal(shown.length, 1, "quiet hours off: shown");
reset(); behave = roblox(); local.d["rx.nt.friends@42"] = [12]; await settings({ "notify.friends": true });
delete globalThis.chrome.notifications; pres = [P(12, 0)]; await tick(at(0)); pres = [P(12, 2, 77)];
assert.equal(await tick(at(1)), "watching", "no notifications API: tracking carries on"); assert.equal(logRows().length, 1, "and the event is still logged");
globalThis.chrome.notifications = notifications; notifications.fail = true; pres = [P(12, 0)]; await tick(at(2)); pres = [P(12, 2, 78)];
assert.equal(await tick(at(3)), "watching", "a refused pop-up never breaks the poll"); assert.equal(logRows().length, 2);
notifications.fail = false;
// name lookup failing: still notified, "User N"
reset(); behave = roblox((url) => (url.endsWith("/v1/users") ? json({}, 500) : null)); local.d["rx.nt.friends@42"] = [12]; await settings({ "notify.friends": true });
pres = [P(12, 0)]; await tick(at(0)); pres = [P(12, 2, 77)]; assert.equal(await tick(at(1)), "watching"); assert.equal(shown[0].title, "User 12");
// an event is raised at most once even if the same minute is polled twice (duplicate wake)
reset(); behave = roblox(); local.d["rx.nt.friends@42"] = [12]; await settings({ "notify.friends": true });
pres = [P(12, 0)]; await tick(at(0)); pres = [P(12, 2, 77)]; await tick(at(1)); assert.equal(await tick(at(1, 10)), "toosoon"); await tick(at(2)); assert.equal(shown.length, 1);
// the same friend flapping out and back into the same game inside 5 minutes is announced once, and again after
pres = [P(12, 0)]; await tick(at(3)); pres = [P(12, 2, 77)]; await tick(at(4)); assert.equal(shown.length, 1, "flapping: no second pop-up");
pres = [P(12, 0)]; await tick(at(9)); pres = [P(12, 2, 77)]; await tick(at(10)); assert.equal(shown.length, 2, "announced again after the 5 minute window");
// the log is capped at 500 rows and 30 days
reset(); behave = roblox(); local.d["rx.nt.friends@42"] = [12]; await settings({ "notify.friends": true });
local.d["rx.nt.log@42"] = Array.from({ length: 500 }, (_, i) => ({ t: at(0) - 1000 + i, id: 1, n: "old" + i, u: "", k: "game", g: "", rp: 0 }));
pres = [P(12, 0)]; await tick(at(0)); pres = [P(12, 2, 77)]; await tick(at(1));
assert.equal(logRows().length, 500); assert.equal(logRows().at(-1).id, 12); assert.equal(logRows()[0].n, "old1", "oldest row evicted");
// presence failures still use the shared back-off (429 with Retry-After) and raise nothing
reset(); behave = roblox(); local.d["rx.nt.friends@42"] = [12]; await settings({ "notify.friends": true });
behave = (url, init) => (url.includes("presence") ? json({}, 429, { "retry-after": "600" }) : roblox()(url, init));
assert.equal(await tick(at(0)), "ratelimited"); calls = []; assert.equal(await tick(at(5)), "backoff"); assert.equal(calls.length, 0);
// a hook that throws never breaks playtime tracking
reset(); behave = roblox(); await settings({ "playtime.track": true, "notify.friends": true }); local.d["rx.nt.friends@42"] = [12];
pres = [P(42, 2, 5, { universeId: 99 }), P(12, 0)]; await tick(at(0));
local.set({ "rx.nt.pres@42": "garbage" }); pres = [P(42, 2, 5, { universeId: 99 }), P(12, 2, 9)];
assert.equal(await tick(at(1)), "playing"); assert.equal(local.d["rx.pt.m.2026-12@42"]["2026-12-15"]["99"], 2, "minutes still counted");

// ───────────────────────── 5. trades ─────────────────────────
const tradeWorld = { inbound: [], outbound: [], status: {}, fail: null };
const trade = (id, name) => ({ id, status: "Open", user: { id: id * 10, name: name + "_u", displayName: name } });
const tradesApi = (url) => {
  if (!url.includes("trades.roblox.com")) return null;
  if (tradeWorld.fail && tradeWorld.fail(url)) return tradeWorld.fail(url);
  if (url.endsWith("/Inbound/count")) return json({ count: tradeWorld.inbound.length });
  if (url.endsWith("/Outbound/count")) return json({ count: tradeWorld.outbound.length });
  if (url.includes("/Inbound?")) return json({ data: tradeWorld.inbound, nextPageCursor: null });
  if (url.includes("/Outbound?")) return json({ data: tradeWorld.outbound, nextPageCursor: null });
  const m = /\/v1\/trades\/(\d+)$/.exec(url); if (m) return json({ id: +m[1], status: tradeWorld.status[m[1]] ?? "Open" });
  return json({}, 404);
};
reset(); behave = roblox(tradesApi);
tradeWorld.inbound = [trade(1, "Ann")]; tradeWorld.outbound = [trade(2, "Ben")]; tradeWorld.status = {}; tradeWorld.fail = null;
await settings({ "notify.trades": true }); await ensureNotifyAlarm();
assert.deepEqual(alarms.get("rx-notify"), { name: "rx-notify", delayInMinutes: 1, periodInMinutes: 5 }, "5-minute alarm");
assert.equal(await ntick(at(0)), "ok");
assert.deepEqual(calls.filter((c) => c.url.includes("trades.roblox.com")).map((c) => c.url.replace("https://trades.roblox.com/v1/trades", "")).sort(), ["/Inbound/count", "/Inbound?limit=25&sortOrder=Desc", "/Outbound?limit=25&sortOrder=Desc"], "first wake: inbound count + both lists (Roblox has no outbound count)");
assert.ok(calls.every((c) => c.method === "GET" && c.cred === "include"), "read-only GETs with the user's own session");
const tradeCalls = () => calls.filter((c) => c.url.includes("trades.roblox.com"));
assert.equal(shown.length, 0, "baseline: existing trades are not announced");
calls = []; assert.equal(await ntick(at(2)), "toosoon"); assert.equal(calls.length, 0, "inside 5 minutes: no request");
assert.equal(await ntick(at(5)), "ok"); assert.equal(tradeCalls().length, 2, "nothing changed: inbound count + outbound list only"); assert.equal(shown.length, 0);
// a new inbound trade
tradeWorld.inbound = [trade(3, "Cy"), trade(1, "Ann")]; calls = [];
assert.equal(await ntick(at(10)), "ok"); assert.equal(tradeCalls().length, 3, "count moved: inbound count + both lists");
assert.equal(shown.length, 1); assert.deepEqual([shown[0].title, shown[0].message], ["New trade", "Cy sent you a trade"]);
clickFn(shown[0].id); assert.equal(created.at(-1).url, "https://www.roblox.com/trades");
assert.equal(await ntick(at(15)), "ok"); assert.equal(shown.length, 1, "same trade is never announced twice");
// my outbound trade is completed by the partner
tradeWorld.outbound = []; tradeWorld.status = { 2: "Completed" }; calls = [];
assert.equal(await ntick(at(20)), "ok");
assert.equal(shown.length, 2); assert.deepEqual([shown[1].title, shown[1].message], ["Trade completed", "Your trade with Ben went through"]);
assert.equal(calls.filter((c) => /\/2$/.test(c.url)).length, 1, "one detail call for the one finished trade");
assert.equal(await ntick(at(25)), "ok"); assert.equal(shown.length, 2);
// an outbound trade declined by the partner; an inbound I decline myself is silent
tradeWorld.outbound = [trade(4, "Dee")]; await ntick(at(30)); assert.equal(shown.length, 2, "my own new outbound trade is not announced");
tradeWorld.outbound = []; tradeWorld.inbound = [trade(3, "Cy")]; tradeWorld.status = { 4: "Declined", 1: "Declined" };
await ntick(at(35)); assert.equal(shown.length, 3); assert.deepEqual([shown[2].title, shown[2].message], ["Trade declined", "Dee declined your trade"]);
// expired trades are silent
tradeWorld.outbound = [trade(5, "Eve")]; await ntick(at(40)); tradeWorld.outbound = []; tradeWorld.status = { 5: "Expired" }; await ntick(at(45)); assert.equal(shown.length, 3);
// at-most-once + retry: a rate limit while resolving keeps state, then the event comes through exactly once
tradeWorld.outbound = [trade(6, "Fay")]; await ntick(at(50)); tradeWorld.outbound = []; tradeWorld.status = { 6: "Completed" };
tradeWorld.fail = (url) => (/\/6$/.test(url) ? json({}, 429, { "retry-after": "120" }) : null);
assert.equal(await ntick(at(55)), "ratelimited"); assert.equal(shown.length, 3, "nothing shown while the lookup failed");
assert.equal(await ntick(at(56)), "backoff", "backs off");
tradeWorld.fail = null; assert.equal(await ntick(at(58)), "toosoon", "back-off over, but the 5-minute gap still applies"); assert.equal(await ntick(at(1, 0, 15)), "ok"); assert.equal(shown.length, 4); assert.equal(shown[3].message, "Your trade with Fay went through");
assert.equal(await ntick(at(1, 30, 15)), "toosoon");
// logged out
reset(); behave = () => json({}, 401); await settings({ "notify.trades": true });
assert.equal(await ntick(at(0)), "loggedout"); calls = []; assert.equal(await ntick(at(6)), "backoff"); assert.equal(calls.length, 0, "10 minute pause");
// offline: not a request
reset(); behave = roblox(tradesApi); await settings({ "notify.trades": true }); assert.equal(await ntick(at(0), { online: false }), "offline"); assert.equal(calls.length, 0);
// a malformed count answer backs off and raises nothing
reset(); behave = roblox((url) => (url.includes("trades.roblox.com") ? json({ nope: 1 }) : null)); await settings({ "notify.trades": true });
assert.equal(await ntick(at(0)), "error"); assert.equal(shown.length, 0);
// outbound count refused (400): inbound alone still works
reset(); behave = roblox((url) => (url.endsWith("/Outbound/count") ? json({}, 400) : tradesApi(url))); tradeWorld.inbound = [trade(1, "Ann")]; tradeWorld.outbound = []; await settings({ "notify.trades": true });
assert.equal(await ntick(at(0)), "ok"); tradeWorld.inbound = [trade(7, "Gus"), trade(1, "Ann")]; assert.equal(await ntick(at(5)), "ok"); assert.equal(shown.length, 1, "inbound trades still announced");
// turning trades off forgets the baseline: trades that arrived meanwhile are not announced later
await settings({}); await ensureNotifyAlarm(); assert.ok(!("rx.nt.trades@42" in local.d) && !alarms.has("rx-notify"));
tradeWorld.inbound = [trade(8, "Hal"), trade(7, "Gus")]; await settings({ "notify.trades": true }); await ntick(at(30)); assert.equal(shown.length, 1, "re-enabled: baseline again");

// ───────────────────────── 6. watched items ─────────────────────────
const W = (id, target = null, type = "Asset") => ({ id, type, name: "Item " + id, target, added: 1 });
const itemWorld = { rows: {} };
const catalogApi = (url, init) => {
  if (!url.includes("catalog.roblox.com")) return null;
  if (!init.headers["x-csrf-token"]) return json({}, 403, { "x-csrf-token": "TOK" });
  const want = JSON.parse(init.body).items;
  return json({ data: want.map((i) => ({ id: i.id, itemType: i.itemType, name: "Item " + i.id, ...itemWorld.rows[i.id] })).filter((r) => itemWorld.rows[r.id]) });
};
reset(); behave = roblox(catalogApi);
local.d["rx.nt.items@42"] = [W(1), W(2, 50)]; itemWorld.rows = { 1: { price: 100 }, 2: { price: 80 } };
await settings({ "notify.items": true }); await ensureNotifyAlarm();
assert.equal(alarms.get("rx-notify")?.periodInMinutes, 5, "items use the same 5-minute alarm");
assert.equal(await ntick(at(0)), "ok");
const catCalls = () => calls.filter((c) => c.url.includes("catalog.roblox.com") && c.body);
assert.deepEqual(catCalls().at(-1).body, { items: [{ itemType: "Asset", id: 1 }, { itemType: "Asset", id: 2 }] }, "ONE batched call for all watched items");
assert.equal(shown.length, 0, "baseline");
calls = []; assert.equal(await ntick(at(5)), "toosoon"); assert.equal(calls.length, 0, "items are checked every 10 minutes, not every wake");
itemWorld.rows = { 1: { price: 90 }, 2: { price: 70 } };   // 1 drops (no target), 2 drops but stays above its target of 50
assert.equal(await ntick(at(10)), "ok");
assert.equal(catCalls().length >= 1, true); assert.equal(shown.length, 1, "only the item whose rule matched");
assert.deepEqual([shown[0].title, shown[0].message], ["Item 1", "Price dropped to R$ 90 (was R$ 100)"]);
clickFn(shown[0].id); assert.equal(created.at(-1).url, "https://www.roblox.com/catalog/1");
itemWorld.rows = { 1: { price: 90 }, 2: { price: 45 } }; await ntick(at(20)); assert.equal(shown.length, 2); assert.equal(shown[1].message, "Price dropped to R$ 45 (was R$ 70)");
await ntick(at(30)); assert.equal(shown.length, 2, "unchanged: nothing");
// off sale, then back on sale
itemWorld.rows = { 1: { price: null, isOffSale: true }, 2: { price: 45 } }; await ntick(at(40)); assert.equal(shown.length, 2, "going off sale is silent");
itemWorld.rows = { 1: { price: 120 }, 2: { price: 45 } }; await ntick(at(50)); assert.equal(shown.length, 3); assert.equal(shown[2].message, "Back on sale for R$ 120");
// new lowest resale on a limited
itemWorld.rows = { 1: { price: 120, lowestResalePrice: 500 }, 2: { price: 45 } }; await ntick(at(0, 0, 15)); assert.equal(shown.length, 4, "first resale listing");
itemWorld.rows = { 1: { price: 120, lowestResalePrice: 450 }, 2: { price: 45 } }; await ntick(at(10, 0, 15)); assert.equal(shown.length, 5); assert.equal(shown[4].message, "New lowest resale: R$ 450 (was R$ 500)");
// an item missing from the answer keeps its snapshot (no false "back on sale")
itemWorld.rows = { 2: { price: 45 } }; await ntick(at(20, 0, 15)); itemWorld.rows = { 1: { price: 120, lowestResalePrice: 450 }, 2: { price: 45 } }; await ntick(at(30, 0, 15)); assert.equal(shown.length, 5);
// quiet hours silence pop-ups for trades/items too
await settings({ "notify.items": true, "notify.quiet": true, "notify.quietFrom": 15, "notify.quietTo": 17 });
itemWorld.rows = { 1: { price: 100, lowestResalePrice: 450 }, 2: { price: 45 } }; await ntick(at(40, 0, 15)); assert.equal(shown.length, 5, "quiet hours");
// the watch list must hold items to be polled; with none, the alarm goes away and nothing is requested
reset(); behave = roblox(catalogApi); local.d["rx.us.last"] = 42; local.d["rx.us.mark"] = { id: 42, c: await globalThis.__rxRbx.loginMark() }; await settings({ "notify.items": true }); await ensureNotifyAlarm(); assert.equal(alarms.size, 0, "items on but nothing watched (account known): no alarm");
calls = []; assert.equal(await ntick(at(0)), "toosoon"); assert.equal(calls.length, 0);
// account not known yet (fresh worker): one cached id lookup finds out, still no catalog request, and the alarm goes away
reset(); behave = roblox(catalogApi); await settings({ "notify.items": true }); await ensureNotifyAlarm(); assert.equal(alarms.size, 1, "account unknown: one wake to find out");
calls = []; assert.equal(await ntick(at(0)), "ok"); assert.deepEqual(calls.map((c) => c.url), ["https://users.roblox.com/v1/users/authenticated"], "no catalog request for an empty list");
await ensureNotifyAlarm(); assert.equal(alarms.size, 0, "now known to be empty: no alarm");
// the account is forgotten (another account signed in, maybe after a browser restart): the alarm comes back. Fails if forgetUserId stops telling notify.
reset(); await settings({ "notify.items": true }); local.d["rx.us.last"] = 42; local.d["rx.us.mark"] = { id: 42, c: await globalThis.__rxRbx.loginMark() }; await ensureNotifyAlarm(); assert.equal(alarms.size, 0);
await globalThis.__rxRbx.forgetUserId();
await new Promise((r) => setTimeout(r, 5)); assert.ok(alarms.has("rx-notify"), "re-evaluated when the account is forgotten");
// the first watched item: the writer (writeScoped) messages the worker and the alarm starts. Fails if a watch-list write no longer reaches it.
reset(); await settings({ "notify.items": true }); local.d["rx.us.last"] = 42; local.d["rx.us.mark"] = { id: 42, c: await globalThis.__rxRbx.loginMark() }; await ensureNotifyAlarm(); assert.equal(alarms.size, 0);
local.d["rx.nt.items@42"] = [W(1)];
for (const f of onMsg) f({ type: "rx-changed", keys: ["rx.nt.items"] }, { id: "x" });
await new Promise((r) => setTimeout(r, 5)); assert.ok(alarms.has("rx-notify"), "watch list changed: alarm created");
// the post needs a CSRF handshake like every Roblox POST, done once
reset(); behave = roblox(catalogApi); local.d["rx.nt.items@42"] = [W(1)]; itemWorld.rows = { 1: { price: 100 } }; await settings({ "notify.items": true });
await ntick(at(0)); assert.equal(catCalls().length, 2, "403 handshake then retry"); calls = []; await ntick(at(10)); assert.equal(catCalls().length, 1, "token cached");
// items and trades together share the alarm; each keeps its own gap
reset(); behave = roblox((u, i) => tradesApi(u) ?? catalogApi(u, i)); tradeWorld.inbound = []; tradeWorld.outbound = []; tradeWorld.fail = null; local.d["rx.nt.items@42"] = [W(1)]; itemWorld.rows = { 1: { price: 100 } };
await settings({ "notify.items": true, "notify.trades": true });
await ntick(at(0)); calls = []; await ntick(at(5)); assert.ok(!calls.some((c) => c.url.includes("catalog")) && calls.length === 2, "5 min: trades only (2 count calls)");
calls = []; await ntick(at(10)); assert.equal(catCalls().length, 1, "10 min: items too");
// 429 on items backs off both
reset(); behave = roblox((u, i) => (u.includes("catalog") ? json({}, 429, { "retry-after": "900" }) : tradesApi(u))); local.d["rx.nt.items@42"] = [W(1)]; await settings({ "notify.items": true, "notify.trades": true });
assert.equal(await ntick(at(0)), "ratelimited"); calls = []; assert.equal(await ntick(at(12)), "backoff"); assert.equal(calls.length, 0);
// malformed catalog answer: error + back-off, snapshots untouched
reset(); behave = roblox((u, i) => (u.includes("catalog") ? json({ nope: 1 }) : null)); local.d["rx.nt.items@42"] = [W(1)]; local.d["rx.nt.isnap@42"] = { "Asset:1": { price: 5, resale: null, onSale: true } }; await settings({ "notify.items": true });
assert.equal(await ntick(at(0)), "error"); assert.deepEqual(local.d["rx.nt.isnap@42"], { "Asset:1": { price: 5, resale: null, onSale: true } });
// turning items off forgets snapshots
await settings({}); await ensureNotifyAlarm(); assert.ok(!("rx.nt.isnap@42" in local.d));

// ───────────────────────── 7b. new releases from watched creators (RoGold newRelease port) ─────────────────────────
{
  const C = (id, type = "User") => ({ id, type, name: "Maker" + id, added: 1 });
  const world = { rows: {}, status: {} };
  const row = (id, extra = {}) => ({ id, itemType: "Asset", name: "Hat " + id, price: 50, creatorName: "Maker", ...extra });
  const creatorApi = (url, init) => {
    if (!url.includes("/v1/search/items/details")) return null;
    const q = new URL(url).searchParams, k = q.get("CreatorType") + ":" + q.get("CreatorTargetId");
    if (world.status[k]) return json({}, world.status[k], world.status[k] === 429 ? { "retry-after": "900" } : {});
    return json({ data: world.rows[k] ?? [] });
  };
  const searches = () => calls.filter((c) => c.url.includes("/v1/search/items/details"));
  const known = async () => { await globalThis.__rxRbx.loginMark(); };
  const setup = async (creators, extra = {}) => {
    reset(); behave = roblox((u, i) => creatorApi(u, i) ?? catalogApi(u, i)); world.rows = { "User:7": [row(2), row(1)], "Group:8": [row(20, { itemType: "Bundle" })] }; world.status = {};
    local.d["rx.nt.creators@42"] = creators; local.d["rx.us.last"] = 42; local.d["rx.us.mark"] = { id: 42, c: await globalThis.__rxRbx.loginMark() };
    await settings({ "notify.items": true, ...extra });
  };
  // alarm: creators alone keep the alarm on (no watched items); the sub-option turns it off again
  await setup([C(7), C(8, "Group")]); await ensureNotifyAlarm(); assert.equal(alarms.size, 1, "watched creators alone start the 5-minute alarm");
  await settings({ "notify.items": true, "notify.newReleases": false }); await ensureNotifyAlarm(); assert.equal(alarms.size, 0, "new releases off and nothing else to watch: no alarm");
  await settings({ "notify.items": true }); await ensureNotifyAlarm(); assert.equal(alarms.size, 1);
  for (const f of onMsg) f({ type: "rx-changed", keys: ["rx.nt.creators"] }, { id: "x" });
  // first check = baseline, one GET per creator, no pop-up
  assert.equal(await ntick(at(0)), "ok"); assert.equal(searches().length, 2, "one request per creator");
  assert.ok(searches().every((c) => c.method === "GET" && c.body === undefined && c.url.startsWith("https://catalog.roblox.com/v1/search/items/details?")), "GET only, public catalog search");
  assert.deepEqual(searches().map((c) => new URL(c.url).searchParams.get("CreatorType") + ":" + new URL(c.url).searchParams.get("CreatorTargetId")), ["User:7", "Group:8"]);
  assert.equal(shown.length, 0, "baseline raises nothing"); assert.deepEqual(local.d["rx.nt.csnap@42"], { "User:7": ["a2", "a1"], "Group:8": ["b20"] });
  calls = []; assert.equal(await ntick(at(5)), "toosoon"); assert.equal(calls.length, 0, "creators are checked every 10 minutes");
  // a new release
  world.rows["User:7"] = [row(3, { price: 75 }), row(2), row(1)];
  assert.equal(await ntick(at(10)), "ok"); assert.equal(shown.length, 1);
  assert.deepEqual([shown[0].title, shown[0].message], ["Hat 3", "New release by Maker: R$ 75"]); clickFn(shown[0].id); assert.equal(created.at(-1).url, "https://www.roblox.com/catalog/3");
  assert.equal(local.d["rx.nt.alerts@42"]?.[0]?.id, 3, "kept in the item alerts list on the Activity page");
  assert.deepEqual(local.d["rx.nt.csnap@42"]["User:7"], ["a3", "a2", "a1"]);
  await ntick(at(20)); await ntick(at(30)); assert.equal(shown.length, 1, "never announced twice");
  // a bundle from the group
  world.rows["Group:8"] = [row(21, { itemType: "Bundle", price: null }), row(20, { itemType: "Bundle" })]; await ntick(at(40));
  assert.equal(shown.length, 2); assert.equal(shown[1].message, "New release by Maker: no price"); clickFn(shown[1].id); assert.equal(created.at(-1).url, "https://www.roblox.com/bundles/21");
  // state is saved BEFORE the pop-up: a refused notification is not shown again later
  notifications.fail = true; world.rows["User:7"] = [row(4), ...world.rows["User:7"]]; await ntick(at(50)); notifications.fail = false;
  const before = shown.length; await ntick(at(0, 0, 15)); assert.equal(shown.length, before, "the missed pop-up is not repeated");
  // quiet hours: silent, and not announced later either
  await settings({ "notify.items": true, "notify.quiet": true, "notify.quietFrom": 15, "notify.quietTo": 17 });
  world.rows["User:7"] = [row(5), ...world.rows["User:7"]]; await ntick(at(10, 0, 15)); assert.equal(shown.length, before, "quiet hours"); await settings({ "notify.items": true });
  await ntick(at(20, 0, 15)); assert.equal(shown.length, before, "...and not shown afterwards");
  // many at once: at most 5 pop-ups, the rest collapse
  world.rows["User:7"] = [...Array.from({ length: 8 }, (_, i) => row(100 + i)), ...world.rows["User:7"]]; const n0 = shown.length; await ntick(at(30, 0, 15));
  assert.equal(shown.length - n0, 5); assert.equal(shown.at(-1).message, "4 more notifications");
  // new releases off: nothing is requested, baselines are forgotten
  await settings({ "notify.items": true, "notify.newReleases": false }); calls = []; await ntick(at(40, 0, 15)); assert.equal(searches().length, 0, "sub-option off: no creator request"); await ensureNotifyAlarm(); assert.ok(!("rx.nt.csnap@42" in local.d), "baseline dropped");
  await settings({}); await ensureNotifyAlarm();

  // an odd answer or error for ONE creator never blocks the others; the baseline of the failing one is kept
  await setup([C(7), C(8, "Group")]); await ntick(at(0));
  world.rows["User:7"] = [row(3), row(2), row(1)]; world.status["Group:8"] = 400;
  assert.equal(await ntick(at(10)), "ok"); assert.equal(shown.length, 1, "creator 7 still announced"); assert.deepEqual(local.d["rx.nt.csnap@42"]["Group:8"], ["b20"], "kept its old memory");
  // an answer that is not a search answer is skipped too
  world.status = {}; behave = roblox((u, i) => (u.includes("/v1/search/items/details") ? json({ nope: 1 }) : null)); await ntick(at(20)); assert.deepEqual(local.d["rx.nt.csnap@42"]["User:7"], ["a3", "a2", "a1"]);
  // 429: backs the whole alarm off, earlier creators' work is saved, later creators are not requested
  await setup([C(7), C(8, "Group"), C(9)]); await ntick(at(0)); world.rows["User:7"] = [row(6), ...world.rows["User:7"]]; world.status["Group:8"] = 429; calls = [];
  assert.equal(await ntick(at(10)), "ratelimited"); assert.equal(searches().length, 2, "stopped at the rate limit"); assert.equal(shown.length, 1, "what was found before the limit is announced");
  calls = []; assert.equal(await ntick(at(12)), "backoff"); assert.equal(calls.length, 0);
  // 401: logged out pause
  await setup([C(7)]); world.status["User:7"] = 401; assert.equal(await ntick(at(0)), "loggedout");
  // items AND creators share the window: one batched POST plus the searches
  await setup([C(7)]); local.d["rx.nt.items@42"] = [W(1)]; itemWorld.rows = { 1: { price: 100 } }; calls = [];
  assert.equal(await ntick(at(0)), "ok"); assert.deepEqual(catCalls().at(-1).body, { items: [{ itemType: "Asset", id: 1 }] }, "one batched item call (a second line is only the CSRF handshake retry)"); assert.equal(searches().length, 1);
  // the creator list belongs to the account: another account's creators are not read
  await setup([C(7)]); local.d["rx.us.last"] = 43; local.d["rx.us.mark"] = { id: 43, c: await globalThis.__rxRbx.loginMark() }; await ensureNotifyAlarm(); assert.equal(alarms.size, 0, "account 43 has no creators");
  reset();
}

// ───────────────────────── 8. per-account storage: switching accounts never mixes two people's data ─────────────────────────
reset(); tradeWorld.inbound = [trade(55, "Example")]; tradeWorld.outbound = [];
behave = roblox(tradesApi); await settings({ "notify.trades": true });
await ntick(at(0));
behave = roblox(url => url.includes("/Outbound?") ? json({}) : tradesApi(url));
assert.equal(await ntick(at(5)), "error", "a missing page is not an empty trade list");
assert.deepEqual(local.d["rx.nt.trades@42"].pending.map(x => x.id), [55]);

reset(); behave = roblox(catalogApi); local.d["rx.nt.items@42"] = [W(9)];
itemWorld.rows = { 9: { price: 100 } }; await settings({ "notify.items": true });
await ntick(at(0)); assert.equal(local.d["rx.nt.alerts@42"], undefined);
itemWorld.rows = { 9: { price: 80 } }; await ntick(at(10));
assert.equal(local.d["rx.nt.alerts@42"]?.[0]?.message, "Price dropped to R$ 80 (was R$ 100)");
await ntick(at(20)); assert.equal(local.d["rx.nt.alerts@42"].length, 1);
assert.equal(local.d["rx.nt.alerts@7"], undefined);
const asUser = (id, extra) => roblox((url, init) => (url.includes("users.roblox.com/v1/users/authenticated") ? json({ id }) : extra ? extra(url, init) : null));
const switchTo = async (id, extra) => { await session.remove("rx.pt.uid"); behave = asUser(id, extra); };

// friends: each account has its own chosen list, baseline, dedupe memory and log
reset(); behave = asUser(42);
local.d["rx.nt.friends@42"] = [12]; local.d["rx.nt.friends@7"] = [13];
await settings({ "notify.friends": true });
pres = [P(12, 0), P(13, 0)]; await tick(at(0));
assert.deepEqual(presenceCalls().at(-1).body, { userIds: [12] }, "user 42 watches only 42's friends");
pres = [P(12, 2, 77), P(13, 2, 88)]; await tick(at(1));
assert.deepEqual(logRows().map((r) => r.id), [12], "user 42's log holds only the friend 42 watches");
await switchTo(7);
pres = [P(12, 2, 77), P(13, 0)]; assert.equal(await tick(at(2)), "watching");
assert.deepEqual(presenceCalls().at(-1).body, { userIds: [13] }, "after the switch the poll is for user 7's friends");
assert.ok(!("rx.nt.pres@7" in local.d && "12" in local.d["rx.nt.pres@7"]), "user 7's baseline holds no friend of user 42");
pres = [P(13, 2, 99)]; await tick(at(3));
assert.deepEqual(local.d["rx.nt.log@7"].map((r) => r.id), [13], "user 7's log has its own row only");
assert.deepEqual(logRows().map((r) => r.id), [12], "user 42's log is unchanged by user 7's activity");
assert.ok(Object.keys(local.d["rx.nt.seen@42"]).every((k) => k.includes(":12:")) && Object.keys(local.d["rx.nt.seen@7"]).every((k) => k.includes(":13:")), "dedupe memory is per account");
assert.ok(!Object.keys(local.d).some((k) => /^rx\.nt\.(pres|log|seen|friends|trades|items|isnap)(\.[ti])?$/.test(k)), "nothing is stored under an unscoped key");

// trades: user 7 never sees (or announces) user 42's pending trades, and the baselines stay apart
reset(); behave = asUser(42, tradesApi); tradeWorld.inbound = [trade(1, "Ann")]; tradeWorld.outbound = []; tradeWorld.status = {}; tradeWorld.fail = null;
await settings({ "notify.trades": true });
await ntick(at(0)); assert.deepEqual(local.d["rx.nt.trades@42"].pending.map((p) => p.id), [1]);
await switchTo(7, tradesApi); tradeWorld.inbound = [trade(5, "Zed")];
await ntick(at(10)); assert.equal(shown.length, 0, "user 7's first poll is a baseline: no announcement, and 42's trade 1 is not reported as gone");
assert.deepEqual(local.d["rx.nt.trades@7"].pending.map((p) => p.id), [5]); assert.deepEqual(local.d["rx.nt.trades@42"].pending.map((p) => p.id), [1], "user 42's state is untouched");
await switchTo(42, tradesApi); tradeWorld.inbound = [trade(1, "Ann")];
await ntick(at(20)); assert.equal(shown.length, 0, "back as user 42: nothing is new, nothing is gone");

// items: the watch list belongs to the account
reset(); behave = asUser(42, (u, i) => catalogApi(u, i)); local.d["rx.nt.items@42"] = [W(1)]; itemWorld.rows = { 1: { price: 100 } };
await settings({ "notify.items": true }); await ntick(at(0)); assert.deepEqual(catCalls().at(-1).body, { items: [{ itemType: "Asset", id: 1 }] });
await switchTo(7, catalogApi); calls = []; await ntick(at(10));
assert.equal(catCalls().length, 0, "user 7 watches nothing: no catalog request for user 42's item");
assert.deepEqual(local.d["rx.nt.items@42"].map((w) => w.id), [1], "user 42's list is untouched");

// migration: the legacy unscoped data goes to the account that is signed in at the first poll, never to a later account
reset(); behave = asUser(42);
local.d["rx.nt.friends"] = [12]; local.d["rx.nt.log"] = [{ t: at(0) - 1000, id: 12, n: "Old", u: "", k: "game", g: "", rp: 0 }]; local.d["rx.nt.items"] = [W(9)]; local.d["rx.nt.trades"] = { ready: true, inCount: 1, outCount: -1, pending: [], wake: 0 };
await settings({ "notify.friends": true }); pres = [P(12, 0)];
await tick(at(0));
assert.deepEqual(local.d["rx.nt.friends@42"], [12]); assert.equal(local.d["rx.nt.log@42"].length, 1); assert.deepEqual(local.d["rx.nt.items@42"].map((w) => w.id), [9]); assert.equal(local.d["rx.nt.trades@42"].ready, true);
assert.ok(!["rx.nt.friends", "rx.nt.log", "rx.nt.items", "rx.nt.trades"].some((k) => k in local.d), "unscoped keys are gone");
await switchTo(7); pres = [P(12, 0)]; await tick(at(2));
assert.ok(!local.d["rx.nt.friends@7"] && !local.d["rx.nt.log@7"] && !local.d["rx.nt.items@7"], "user 7 inherits nothing");
await tick(at(4)); assert.deepEqual(local.d["rx.nt.friends@42"], [12], "running again does not move or duplicate anything");

// logged out: nothing per-user is written
reset(); behave = () => json({}, 401); local.d["rx.nt.friends"] = [12]; await settings({ "notify.friends": true, "notify.trades": true, "playtime.track": true });
await tick(at(0)); await ntick(at(0));
assert.ok(!Object.keys(local.d).some((k) => /@\d+$/.test(k)), "no per-account key exists while logged out"); assert.deepEqual(local.d["rx.nt.friends"], [12], "legacy data stays put until an account is known");

// ───────────────────────── 7. isolation from the Playtime page's "Delete all" ─────────────────────────
for (const k of Object.keys(local.d)) if (k.startsWith("rx.nt.")) assert.ok(!k.startsWith("rx.pt."), "notification keys never share the playtime prefix");

// ───────────────────────── last seen: written by the SAME presence call, no extra request ─────────────────────────
{
  reset(); behave = roblox();
  local.d["roxtra.friends.pins"] = [10, 11]; local.d["rx.nt.friends@42"] = [12];
  await settings({ "notify.friends": true });
  pres = [P(10, 1), P(11, 0), P(12, 2, 555)];
  await tick(at(0));
  assert.deepEqual(local.d["rx.nt.lastSeen@42"], { "10": at(0), "12": at(0) }, "online and in-game friends get the time of this check; the offline one has none yet");
  calls = [];
  pres = [P(10, 0), P(11, 0), P(12, 2, 555)];
  await tick(at(1));
  assert.equal(presenceCalls().length, 1, "still ONE presence call per minute: last seen added no request");
  assert.deepEqual(local.d["rx.nt.lastSeen@42"], { "10": at(0), "12": at(1) }, "a friend who went offline keeps the time they were last seen; one still online moves forward (BREAKS if last seen is dropped or overwritten with offline)");
  pres = [];
  await tick(at(2));
  assert.deepEqual(local.d["rx.nt.lastSeen@42"], { "10": at(0), "12": at(1) }, "an empty answer erases nothing");
  await settings({ "notify.friends": true, "notify.friendsPinned": false });
  pres = [P(12, 0)];
  await tick(at(3));
  assert.deepEqual(local.d["rx.nt.lastSeen@42"], { "12": at(1) }, "friends no longer watched are forgotten");
  await settings({});
  await tick(at(4));
  assert.deepEqual(local.d["rx.nt.lastSeen@42"], { "12": at(1) }, "with notifications off nothing is written or read");
}

// Account switch with NO cookie event (review bug): account A (42) has items and friends on but watches nothing, so both alarms are off.
// The browser now holds B's login (signed in on roblox.com, or "Add another"), and B adds a watch: the alarms must come on.
// Fails if the alarm gates trust rx.us.last alone: it still says A, A's lists are empty, so B's alarms would stay off for good.
{
  reset(); let jar = "login-A"; globalThis.chrome.cookies = { get: async () => (jar ? { value: jar } : null) };
  const ping = (keys) => { for (const f of onMsg) f({ type: "rx-changed", keys }, { id: "x" }); };
  const settle = () => new Promise((r) => setTimeout(r, 10));
  await settings({ "notify.items": true, "notify.friends": true });
  behave = asUser(42); await ntick(at(0)); await globalThis.__rxPlaytime.ensureAlarm(); await settle();
  assert.equal(local.d["rx.us.last"], 42); assert.equal(alarms.size, 0, "A: nothing watched, no alarms");
  const readLogin = chrome.cookies.get;
  chrome.cookies.get = async () => { throw Error("unavailable"); };
  await ensureNotifyAlarm(); await ensureAlarm();
  assert.ok(alarms.has("rx-notify") && alarms.has("rx-playtime"), "an unreadable login must not silence alarms using A's empty lists");
  chrome.cookies.get = readLogin;
  await ensureNotifyAlarm(); await ensureAlarm();
  assert.equal(alarms.size, 0, "A verified again");
  jar = "login-B"; // the switch: no event reaches the worker
  local.d["rx.nt.items@7"] = [W(1)]; ping(["rx.nt.items"]); await settle();
  assert.ok(alarms.has("rx-notify"), "B watches an item: the item alarm is on");
  local.d["roxtra.friends.pins@7"] = [10]; ping(["roxtra.friends.pins"]); await settle();
  assert.ok(alarms.has("rx-playtime"), "B pins a friend: the presence alarm is on");
  behave = asUser(7, catalogApi); await ntick(at(30)); await settle();
  assert.equal(local.d["rx.us.last"], 7, "the next poll learns B"); assert.ok(catCalls().length > 0, "and checks B's watched item");
  delete globalThis.chrome.cookies;
}

// ───────────────────────── messages (shared/msgnotify.ts): count first, inbox only when it rose, baseline, no repeat ─────────────────────────
{
  chrome.cookies = { get: async () => ({ value: "mock-login" }) };
  reset();
  let unread = 1;
  let inbox = [{ id: 500, subject: "Old", body: "old mail", isRead: false, isSystemMessage: false, sender: { id: 9, name: "pal", displayName: "Pal" } }];
  const msgApi = (url) => {
    if (url.endsWith("/v1/messages/unread/count")) return json({ count: unread });
    if (url.includes("privatemessages.roblox.com/v1/messages?")) return json({ collection: inbox, totalCollectionSize: inbox.length });
    return null;
  };
  const mcalls = () => calls.filter((c) => c.url.includes("privatemessages"));
  behave = roblox(msgApi);
  await settings({ "notify.messages": true }); await ensureNotifyAlarm();
  assert.ok(alarms.has("rx-notify"), "messages alone turn the 5-minute alarm on");
  assert.equal(await ntick(at(0)), "ok");
  assert.deepEqual(mcalls().map((c) => c.method + " " + c.url.split("?")[0]), ["GET https://privatemessages.roblox.com/v1/messages/unread/count", "GET https://privatemessages.roblox.com/v1/messages"], "first wake: count + inbox (baseline)");
  assert.equal(shown.length, 0, "the first read only notes what is there");
  calls = [];
  assert.equal(await ntick(at(5)), "ok");
  assert.equal(mcalls().length, 1, "count unchanged: only the count call");
  calls = []; unread = 3;
  inbox = [
    { id: 502, subject: "Trade", body: "x", isRead: false, isSystemMessage: true, sender: { id: 1, name: "Roblox", displayName: "Roblox" } },
    { id: 501, subject: "Hi <b>there</b>", body: "Want to <i>play</i>? &amp; more", isRead: false, isSystemMessage: false, sender: { id: 9, name: "pal", displayName: "Pal" } },
    ...inbox];
  await settings({ "notify.messages": true, "notify.trades": true });
  behave = roblox((url) => msgApi(url) ?? (url.includes("trades.roblox.com") ? json(url.includes("/count") ? { count: 0 } : { data: [] }) : null));
  assert.equal(await ntick(at(10)), "ok");
  const pm = shown.filter((n) => n.id.includes(":pm:"));
  assert.deepEqual(pm.map((n) => [n.title, n.message]), [["Message from Pal (@pal)", "Hi there - Want to play? & more"]], "one pop-up for the new mail; the old one and Roblox's trade message are skipped");
  clickFn(pm[0].id); assert.equal(created.at(-1).url, "https://www.roblox.com/my/messages/#!/inbox");
  shown.length = 0; calls = [];
  unread = 4;
  assert.equal(await ntick(at(15)), "ok");
  assert.equal(shown.filter((n) => n.id.includes(":pm:")).length, 0, "the same messages are never shown twice");
  assert.ok(!mcalls().some((c) => c.method !== "GET"), "never writes (nothing is marked read)");
  await settings({}); await ntick(at(20)); await ensureNotifyAlarm();
  assert.equal(local.d["rx.nt.msg@42"], undefined, "turned off: the baseline is forgotten");
  delete globalThis.chrome.cookies;
}

console.log("notify-bg.test.mjs: all assertions passed");
