// Background tick logic against an in-memory fake of chrome.* and a mocked Roblox. No network, no browser.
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
const alarms = new Map();
const noop = { addListener() {} };
globalThis.chrome = {
  storage: { local, session, onChanged: noop },
  alarms: { get: async (n) => alarms.get(n), create: (n, i) => alarms.set(n, { name: n, ...i }), clear: async (n) => alarms.delete(n), onAlarm: noop },
  runtime: { id: "x", onInstalled: noop, onStartup: noop, onMessage: noop, getURL: (p) => p },
  tabs: { create() {} },
};

const out = await esbuild.build({ entryPoints: ["src/background/playtime.ts"], bundle: true, format: "esm", write: false });
await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const { runTick, ensureAlarm } = globalThis.__rxPlaytime;

const setTrack = (on) => local.set({ "roxtra.settings": { "playtime.track": on } });
const at = (min, sec = 0) => new Date(2026, 11, 15, 10, min, sec).getTime();
const monthKey = "rx.pt.m.2026-12";
const minutes = () => Object.values(local.d[monthKey]?.["2026-12-15"] ?? {}).reduce((a, b) => a + b, 0);

// mock Roblox: behaviour set per test
let calls, behave;
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers });
const mockFetch = async (url, init = {}) => {
  calls.push({ url: String(url), method: init.method ?? "GET", csrf: init.headers?.["x-csrf-token"], cred: init.credentials });
  return behave(String(url), init);
};
const inGame = (o = {}) => ({ userPresences: [{ userId: 42, userPresenceType: 2, placeId: 11, rootPlaceId: 10, universeId: 99, ...o }] });
const happy = (presence) => (url, init) => {
  if (url.includes("users.roblox.com")) return json({ id: 42 });
  if (!init.headers["x-csrf-token"]) return json({}, 403, { "x-csrf-token": "TOK" });
  assert.equal(init.headers["x-csrf-token"], "TOK");
  assert.deepEqual(JSON.parse(init.body), { userIds: [42] }, "only the owner is queried");
  return json(typeof presence === "function" ? presence() : presence);
};
const run = (now, extra = {}) => runTick({ fetch: mockFetch, now, ...extra });
const reset = () => { calls = []; for (const k of Object.keys(local.d)) delete local.d[k]; for (const k of Object.keys(session.d)) delete session.d[k]; alarms.clear(); };

// 1. default OFF: nothing happens, nothing is fetched
reset(); behave = happy(inGame());
assert.equal(await run(at(0)), "off"); assert.equal(calls.length, 0, "no network while the setting is off");
await setTrack(false); assert.equal(await run(at(1)), "off"); assert.equal(calls.length, 0);

// 2. alarm follows the setting
await setTrack(true); await ensureAlarm();
assert.deepEqual(alarms.get("rx-playtime"), { name: "rx-playtime", delayInMinutes: 1, periodInMinutes: 1 }, "1-minute alarm");
await setTrack(false); await ensureAlarm(); assert.equal(alarms.size, 0, "alarm cleared when the setting is turned off");

// 3. tracking: CSRF handshake, uid cached, minutes aggregated, duplicate wake ignored
reset(); await setTrack(true); behave = happy(inGame());
assert.equal(await run(at(0)), "playing");
assert.equal(minutes(), 1);
assert.ok(calls.every((c) => c.cred === "include"), "uses the user's own session");
assert.equal(calls.filter((c) => c.url.includes("users.roblox.com")).length, 1);
assert.equal(calls.filter((c) => c.url.includes("presence.roblox.com")).length, 2, "403 handshake then retry");
calls = [];
assert.equal(await run(at(0, 10)), "toosoon"); assert.equal(calls.length, 0, "a duplicate wake 10 s later costs nothing and counts nothing");
assert.equal(await run(at(1)), "playing"); assert.equal(await run(at(2)), "playing");
assert.equal(minutes(), 3);
assert.equal(calls.filter((c) => c.url.includes("users.roblox.com")).length, 0, "user id is cached across wakes");
assert.equal(calls.filter((c) => c.url.includes("presence.roblox.com")).length, 2, "CSRF token is cached across wakes (1 call per tick)");
assert.equal(local.d["rx.pt.recent"].length, 1); assert.equal(local.d["rx.pt.recent"][0].n, 3);
assert.deepEqual(local.d["rx.pt.games"]["99"].p, [11]); assert.equal(local.d["rx.pt.games"]["99"].rp, 10);
assert.equal(local.d["rx.pt.meta"].status, "playing");

// 4. not in a game / Studio / website: polled, nothing counted
behave = happy(inGame({ userPresenceType: 3 })); assert.equal(await run(at(3)), "idle");
behave = happy(inGame({ userPresenceType: 1 })); assert.equal(await run(at(4)), "idle");
assert.equal(minutes(), 3, "Studio and website presence add no minutes");

// 5. malformed answer: counts nothing and backs off
behave = (url, init) => (url.includes("users.") ? json({ id: 42 }) : json({ nope: true }));
assert.equal(await run(at(5)), "error"); assert.equal(minutes(), 3);
assert.equal(await run(at(6)), "backoff", "2-minute back-off after the first failure");
assert.equal(await run(at(7, 1)), "error", "tries again after the back-off");
assert.equal(await run(at(9)), "backoff", "second failure doubles it to 4 min");
assert.ok(local.d["rx.pt.meta"].backoffUntil >= at(7, 1) + 4 * 60_000);

// 6. 429 honours Retry-After, then recovers and resets the step
reset(); await setTrack(true);
behave = (url, init) => (url.includes("users.") ? json({ id: 42 }) : json({}, 429, { "retry-after": "600" }));
assert.equal(await run(at(0)), "ratelimited");
assert.ok(local.d["rx.pt.meta"].backoffUntil >= at(0) + 600_000, "Retry-After (10 min) wins over the 2-minute step");
calls = []; assert.equal(await run(at(5)), "backoff"); assert.equal(calls.length, 0, "no requests while backing off");
behave = happy(inGame());
assert.equal(await run(at(11)), "playing"); assert.equal(local.d["rx.pt.meta"].backoffStep, 0); assert.equal(minutes(), 1);

// 7. logged out: 401 on the id lookup, no presence call, 10-minute pause, cached id dropped
reset(); await setTrack(true);
behave = () => json({ errors: [] }, 401);
assert.equal(await run(at(0)), "loggedout");
assert.equal(calls.length, 1, "only the id lookup was attempted"); assert.ok(!calls[0].url.includes("presence"));
calls = []; assert.equal(await run(at(5)), "backoff"); assert.equal(calls.length, 0);
behave = happy(inGame()); assert.equal(await run(at(11)), "playing", "logging in again resumes tracking"); assert.equal(minutes(), 1);
// 401 later (session expired) also pauses
behave = (url) => (url.includes("users.") ? json({ id: 42 }) : json({}, 401));
assert.equal(await run(at(12)), "loggedout");

// 8. offline: not a single request
reset(); await setTrack(true); behave = happy(inGame());
assert.equal(await run(at(0), { online: false }), "offline"); assert.equal(calls.length, 0);
// network failure (fetch throws) is an error with back-off, not a crash
const thrower = async () => { throw new TypeError("Failed to fetch"); };
assert.equal(await runTick({ fetch: thrower, now: at(1) }), "error"); assert.equal(minutes(), 0);

// 9. a different account in the presence answer is never counted
reset(); await setTrack(true); behave = happy(inGame({ userId: 7 }));
assert.equal(await run(at(0)), "error"); assert.equal(minutes(), 0);

// 10. crossing midnight lands in the next day; month shard keys follow the local date
reset(); await setTrack(true); behave = happy(inGame());
const lateDay = new Date(2026, 11, 31, 23, 59).getTime(), nextDay = new Date(2027, 0, 1, 0, 0, 30).getTime() + 60_000;
await runTick({ fetch: mockFetch, now: lateDay }); await runTick({ fetch: mockFetch, now: nextDay });
assert.equal(local.d["rx.pt.m.2026-12"]["2026-12-31"]["99"], 1); assert.equal(local.d["rx.pt.m.2027-01"]["2027-01-01"]["99"], 1);

// 11. daily prune removes expired month shards (once per day)
reset(); await setTrack(true); behave = happy(inGame());
local.d["rx.pt.m.2024-01"] = { "2024-01-05": { 1: 5 } }; local.d["rx.pt.m.2026-11"] = { "2026-11-05": { 1: 5 } };
await run(at(0));
assert.ok(!("rx.pt.m.2024-01" in local.d), "month older than 400 days deleted"); assert.ok("rx.pt.m.2026-11" in local.d, "recent month kept");

console.log("playtime-bg.test.mjs: all assertions passed");
