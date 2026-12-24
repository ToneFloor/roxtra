// Background tick logic against an in-memory fake of chrome.* and a mocked Roblox. No network, no browser.
import assert from "node:assert/strict";

import { fakeChrome, load, startWorker } from "../kit.mjs";

// The same checks as 0.8.0's test, on the new worker. What changed is marked "changed:".
fakeChrome();
const gets = [];
let api, runTick, ensureAlarm, alarms, local, session, post;
/** A fresh worker with empty storage, as after a browser start. */
async function fresh(code = 'export { worker } from "./features/servers/worker";') {
  const c = fakeChrome(), realGet = c.storage.local.get;
  c.storage.local.get = (k) => { gets.push(k); return realGet(k); };
  const w = await startWorker(code);
  ({ api } = w); api.login.mark = async () => "mock-login";
  alarms = c.alarms.list; local = { d: c.storage.local.data, set: (o) => c.storage.local.set(o) }; session = c.storage.session;
  ({ runTick, ensureAlarm } = globalThis.__rxPlaytime); post = w.post;
  globalThis.fetch = mockFetch;
  return w;
}
const setTrack = (on) => local.set({ "roxtra.settings": { "playtime.track": on } });
const at = (min, sec = 0) => new Date(2026, 11, 15, 10, min, sec).getTime();
const monthKey = "rx.pt.m.2026-12@42"; // playtime is stored per Roblox account: the key carries the user id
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
const realNow = Date.now;
const run = (now, extra = {}) => { Date.now = () => now; return runTick({ now, ...extra }).finally(() => { Date.now = realNow; }); };
const reset = async () => { calls = []; await fresh(); };

// 1. default OFF: nothing happens, nothing is fetched
await reset(); behave = happy(inGame());
assert.equal(await run(at(0)), "off"); assert.equal(calls.length, 0, "no network while the setting is off");
await setTrack(false); assert.equal(await run(at(1)), "off"); assert.equal(calls.length, 0);

// 2. alarm follows the setting
await setTrack(true); await ensureAlarm();
assert.deepEqual(alarms.get("rx-playtime"), { name: "rx-playtime", periodInMinutes: 1 }, "1-minute alarm (changed: the first wait is the period itself)");
await setTrack(false); await ensureAlarm(); assert.equal(alarms.size, 0, "alarm cleared when the setting is turned off");

// 3. tracking: CSRF handshake, uid cached, minutes aggregated, duplicate wake ignored
await reset(); await setTrack(true); behave = happy(inGame());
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
assert.equal(local.d["rx.pt.recent@42"].length, 1); assert.equal(local.d["rx.pt.recent@42"][0].n, 3);
assert.deepEqual(local.d["rx.pt.games@42"]["99"].p, [11]); assert.equal(local.d["rx.pt.games@42"]["99"].rp, 10);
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
await reset(); await setTrack(true);
behave = (url, init) => (url.includes("users.") ? json({ id: 42 }) : json({}, 429, { "retry-after": "600" }));
assert.equal(await run(at(0)), "ratelimited");
assert.ok(local.d["rx.pt.meta"].backoffUntil >= at(0) + 600_000, "Retry-After (10 min) wins over the 2-minute step");
calls = []; assert.equal(await run(at(5)), "backoff"); assert.equal(calls.length, 0, "no requests while backing off");
behave = happy(inGame());
assert.equal(await run(at(11)), "playing"); assert.equal(local.d["rx.pt.meta"].backoffStep, 0); assert.equal(minutes(), 1);

// 7. logged out: 401 on the id lookup, no presence call, 10-minute pause, cached id dropped
await reset(); await setTrack(true);
behave = () => json({ errors: [] }, 401);
assert.equal(await run(at(0)), "loggedout");
assert.equal(calls.length, 1, "only the id lookup was attempted"); assert.ok(!calls[0].url.includes("presence"));
calls = []; assert.equal(await run(at(5)), "backoff"); assert.equal(calls.length, 0);
behave = happy(inGame()); assert.equal(await run(at(11)), "playing", "logging in again resumes tracking"); assert.equal(minutes(), 1);
// 401 later (session expired) also pauses
behave = (url) => (url.includes("users.") ? json({ id: 42 }) : json({}, 401));
assert.equal(await run(at(12)), "loggedout");

// 8. offline: not a single request
await reset(); await setTrack(true); behave = happy(inGame());
assert.equal(await run(at(0), { online: false }), "offline"); assert.equal(calls.length, 0);
// network failure (fetch throws) is an error with back-off, not a crash
globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
assert.equal(await run(at(1)), "error"); globalThis.fetch = mockFetch; assert.equal(minutes(), 0);

// 9. a different account in the presence answer is never counted
await reset(); await setTrack(true); behave = happy(inGame({ userId: 7 }));
assert.equal(await run(at(0)), "error"); assert.equal(minutes(), 0);

// 10. crossing midnight lands in the next day; month shard keys follow the local date
await reset(); await setTrack(true); behave = happy(inGame());
const lateDay = new Date(2026, 11, 31, 23, 59).getTime(), nextDay = new Date(2027, 0, 1, 0, 0, 30).getTime() + 60_000;
await run(lateDay); await run(nextDay);
assert.equal(local.d["rx.pt.m.2026-12@42"]["2026-12-31"]["99"], 1); assert.equal(local.d["rx.pt.m.2027-01@42"]["2027-01-01"]["99"], 1);

// 11. daily prune removes expired month shards of EVERY account (once per day), recent shards stay
await reset(); await setTrack(true); behave = happy(inGame());
local.d["rx.pt.m.2024-01@42"] = { "2024-01-05": { 1: 5 } }; local.d["rx.pt.m.2024-01@7"] = { "2024-01-05": { 1: 5 } }; local.d["rx.pt.m.2026-11@42"] = { "2026-11-05": { 1: 5 } };
local.d["rx.pt.m.2026-11@7"] = { "2026-11-05": { 1: 5 } };
await run(at(0));
assert.ok(!("rx.pt.m.2024-01@42" in local.d) && !("rx.pt.m.2024-01@7" in local.d), "month older than 400 days deleted for every account");
assert.ok("rx.pt.m.2026-11@42" in local.d && "rx.pt.m.2026-11@7" in local.d, "recent month kept for every account");

// 12. per-account storage: a switch keeps two people's playtime apart ─────────────────────────────────────────
await reset(); await setTrack(true);
const as = (id, presence) => (url, init) => {
  if (url.includes("users.roblox.com")) return json({ id });
  if (!init.headers["x-csrf-token"]) return json({}, 403, { "x-csrf-token": "TOK" });
  return json(presence);
};
behave = as(42, inGame({ userId: 42, universeId: 99 }));
await run(at(0)); await run(at(1));
// switch account: the account switcher drops the cached id (forgetUserId) and the next poll is for user 7
await session.remove("rx.pt.uid");
behave = as(7, { userPresences: [{ userId: 7, userPresenceType: 2, placeId: 21, rootPlaceId: 20, universeId: 555 }] });
assert.equal(await run(at(2)), "playing");
await run(at(3));
const sum = (k, day = "2026-12-15") => Object.values(local.d[k]?.[day] ?? {}).reduce((a, b) => a + b, 0);
assert.equal(sum("rx.pt.m.2026-12@42"), 2, "user 42 keeps their 2 minutes"); assert.equal(sum("rx.pt.m.2026-12@7"), 2, "user 7 has their own 2");
assert.deepEqual(Object.keys(local.d["rx.pt.m.2026-12@42"]["2026-12-15"]), ["99"], "no game of user 7 in user 42's totals");
assert.deepEqual(Object.keys(local.d["rx.pt.m.2026-12@7"]["2026-12-15"]), ["555"], "no game of user 42 in user 7's totals");
assert.equal(local.d["rx.pt.recent@42"].length, 1); assert.equal(local.d["rx.pt.recent@7"].length, 1);
assert.deepEqual(Object.keys(local.d["rx.pt.games@42"]), ["99"]); assert.deepEqual(Object.keys(local.d["rx.pt.games@7"]), ["555"]);
assert.ok(!Object.keys(local.d).some((k) => /^rx\.pt\.(m\.[\d-]+|recent|games)$/.test(k)), "nothing is ever written under an unscoped key");
assert.equal(local.d["rx.us.last"], 7, "the worker remembers who it saw last");
// guard: this check FAILS if tracking wrote without the account (the pre-fix behaviour)

// 13. migration: legacy unscoped data goes to the account signed in at the first tick, never to a second account
await reset(); await setTrack(true);
local.d["rx.pt.m.2026-12"] = { "2026-12-10": { 77: 30 } }; local.d["rx.pt.recent"] = [{ u: "77", rp: 1, p: 1, s: at(0) - 5e5, e: at(0) - 4e5, n: 3 }]; local.d["rx.pt.games"] = { 77: { rp: 1, p: [1], t: 1 } };
behave = as(42, inGame({ userId: 42, universeId: 99 }));
await run(at(0));
assert.deepEqual(local.d["rx.pt.m.2026-12@42"]["2026-12-10"], { 77: 30 }, "legacy minutes now belong to user 42");
assert.ok(!("rx.pt.m.2026-12" in local.d) && !("rx.pt.recent" in local.d) && !("rx.pt.games" in local.d), "unscoped keys are gone after the move");
assert.equal(local.d["rx.pt.recent@42"].length, 2); assert.ok("77" in local.d["rx.pt.games@42"]);
const snap = JSON.stringify(local.d["rx.pt.m.2026-12@42"]);
await session.remove("rx.pt.uid"); behave = as(7, { userPresences: [{ userId: 7, userPresenceType: 2, placeId: 21, rootPlaceId: 20, universeId: 555 }] });
await run(at(2));
assert.equal(JSON.stringify(local.d["rx.pt.m.2026-12@42"]), snap, "user 42's data is untouched by user 7");
assert.ok(!("2026-12-10" in (local.d["rx.pt.m.2026-12@7"] ?? {})), "user 7 did NOT inherit the legacy data");
// running the tick again does not move or duplicate anything (idempotent)
await run(at(3)); assert.equal(local.d["rx.pt.recent@42"].length, 2);

// 14. logged out: no per-user key is written at all
await reset(); await setTrack(true); behave = () => json({}, 401);
await run(at(0));
assert.ok(!Object.keys(local.d).some((k) => k.startsWith("rx.pt.m.") || k.startsWith("rx.pt.recent") || k.startsWith("rx.pt.games")), "logged out writes no playtime");

// 15. the account is forgotten (another account signed in, or logged out): the alarm is decided again.
// Fails if forgetUserId no longer tells playtime (it used to be a storage.onChanged listener on the hint).
await reset(); await setTrack(true); local.d["rx.us.last"] = 42;
await api.forget();
await new Promise((r) => setTimeout(r, 5)); assert.equal(alarms.size, 1, "re-evaluated when the account is forgotten");

// 16. a settings save messages the worker (src/shared/workerPing.ts): the alarm follows. Other keys and other senders do nothing.
await reset(); await setTrack(true);
const ping = (keys, id = "roxtra-test") => void post({ type: "rx-changed", data: keys }, { id, url: "chrome-extension://roxtra-test/options/options.html", tab: { id: 1 }, frameId: 0 });
ping(["roxtra.settings"], "another-extension"); ping(["rx.search.recent"]);
await new Promise((r) => setTimeout(r, 5)); assert.equal(alarms.size, 0, "ignored: another extension, or a key the worker does not use");
ping(["roxtra.settings"]); await new Promise((r) => setTimeout(r, 5)); assert.equal(alarms.size, 1, "settings saved: alarm created");

// 17. the daily prune works from the shard keys tracked in meta, never from all of storage.
// Fails if pruneStorage drops a shard it should keep (from storage, or from the tracked list, so it would never be pruned again).
await reset(); await setTrack(true); behave = happy(inGame());
local.d["rx.rol.items"] = { big: "Rolimons table" };
local.d["rx.pt.m.2024-01@42"] = { "2024-01-05": { 1: 5 } }; local.d["rx.pt.m.2026-11@7"] = { "2026-11-05": { 1: 5 } };
local.d["rx.pt.m.2025-11@7"] = { "2025-11-01": { 1: 5 }, "2025-11-20": { 1: 5 } }; // the oldest kept month: day 1 is past 400 days, day 20 is not
await run(at(0)); // first prune after the update: one scan of key names
const tracked = () => [...local.d["rx.pt.meta"].shards].sort();
assert.deepEqual(tracked(), ["rx.pt.m.2025-11@7", "rx.pt.m.2026-11@7", "rx.pt.m.2026-12@42"], "kept shards (and the one just written) are tracked, the expired one is not");
assert.ok(!("rx.pt.m.2024-01@42" in local.d), "expired shard deleted");
assert.deepEqual(Object.keys(local.d["rx.pt.m.2025-11@7"]), ["2025-11-20"], "the oldest month is trimmed to 400 days, not deleted");
gets.length = 0;
const dayAfter = new Date(2026, 11, 16, 10, 0).getTime();
await run(dayAfter); // next day: prune again, from meta only
assert.ok(!gets.some((k) => k == null), "no read of all of storage after the first scan");
assert.ok(!gets.some((k) => [].concat(k).includes("rx.rol.items")), "the Rolimons table is never read");
assert.ok("rx.pt.m.2026-11@7" in local.d && "rx.pt.m.2026-12@42" in local.d && "rx.pt.m.2025-11@7" in local.d, "kept shards still stored");
assert.deepEqual(tracked(), ["rx.pt.m.2025-11@7", "rx.pt.m.2026-11@7", "rx.pt.m.2026-12@42"], "and still tracked");
const { prune: pruneStorage, deletePlaytime } = await load("features/servers/playtime/store.ts");
const r = await pruneStorage("2026-12-16", ["rx.pt.m.2026-11@7", "rx.pt.m.2024-01@7"]);
assert.deepEqual(r.shards, ["rx.pt.m.2026-11@7"], "pruneStorage returns every kept key, drops only expired ones");

// ── new ──
// 18. a delete while the check waits for Roblox: the old minutes stay gone. Fails if the check writes back what it read before the request.
await reset(); await setTrack(true); behave = happy(inGame());
await run(at(0)); await run(at(1)); assert.equal(minutes(), 2);
local.d["rx.pt.m.2026-12@7"] = { "2026-12-15": { 1: 5 } };
let answerNow; const held = new Promise((r) => { answerNow = r; }), usual = behave;
behave = async (url, init) => { if (url.includes("presence")) await held; return usual(url, init); };
const ticking = run(at(2)); await new Promise((r) => setTimeout(r, 10));
await deletePlaytime(42); assert.ok(!("rx.pt.recent@42" in local.d)); answerNow(); await ticking;
assert.equal(minutes(), 1, "only the minute after the delete"); assert.equal(local.d["rx.pt.recent@42"][0].n, 1); assert.ok("rx.pt.m.2026-12@7" in local.d, "another account's playtime is not touched");

// 19. the clock was set back: a pause that is now hours away does not hold tracking up
await reset(); await setTrack(true); behave = happy(inGame());
local.d["rx.pt.meta"] = { lastTick: at(0) + 9e6, backoffUntil: at(0) + 9e6 };
assert.equal(await run(at(0)), "playing");

// 20. a rider (friend notifications): in the same request, once, and its error never costs a minute
calls = [];
const RIDER = `export { worker } from "./features/servers/worker"; export { rideAlong } from "./features/servers/public";`, w = await fresh(RIDER);
let ids = [5, 6, 42], got = null;
const rider = { keys: ["rx.test.pins"], wants: (get) => get("notify.friends"), ids: async () => ids, async handle(x) { got = x; throw new Error("rider broke"); } };
w.mod.rideAlong(rider);
const both = { userPresences: [...inGame().userPresences, { userId: 5, userPresenceType: 1 }] }, asked = [];
behave = (url, init) => { if (url.includes("users.")) return json({ id: 42 }); if (!init.headers["x-csrf-token"]) return json({}, 403, { "x-csrf-token": "TOK" }); asked.push(JSON.parse(init.body).userIds); return json(both); };
await local.set({ "roxtra.settings": { "playtime.track": true, "notify.friends": true } });
assert.equal(await run(at(0)), "playing"); assert.deepEqual(asked, [[42, 5, 6]]); assert.equal(minutes(), 1); assert.deepEqual([got.uid, got.ids, got.answer], [42, [5, 6, 42], both]);
await local.set({ "roxtra.settings": { "playtime.track": false, "notify.friends": true } });
assert.equal(await run(at(1)), "watching"); assert.deepEqual(asked[1], [5, 6, 42]); assert.equal(minutes(), 1, "tracking is off: nothing is counted");
ids = []; calls = []; assert.equal(await run(at(2)), "off"); assert.equal(calls.length, 0, "nobody to watch: no request");

// 22. another login during the check, also there and back again: no minute, no word to the friend check, no pause. Breaks if one account gets another one's minute or friends
for (const how of ["swap", "switch"]) for (const status of [200, 401]) {
  (await fresh(RIDER)).mod.rideAlong(rider); await local.set({ "roxtra.settings": { "playtime.track": true, "notify.friends": true } });
  let turn = 0, mark = "mine"; Object.assign(api.login, { mark: async () => mark, revision: () => turn }); ids = [5]; got = null;
  behave = (url, init) => { if (url.includes("users.")) return json({ id: 42 }); if (!init.headers["x-csrf-token"]) return json({}, 403, { "x-csrf-token": "TOK" }); if (how === "swap") turn += 2; else mark = "other"; return json(both, status); };
  assert.equal(await run(at(0)), "switched"); assert.deepEqual([minutes(), got, local.d["rx.pt.meta"].backoffUntil], [0, null, undefined], `${how} ${status}`);
}

// 21. only our own script on roblox.com opens the Playtime page
const opened = chrome.tabs.opened; opened.length = 0;
await w.send("rx-open-playtime"); await w.send("rx-open-playtime", null, { id: "other", url: "https://www.roblox.com/x", frameId: 0, tab: { id: 1 }, frameId: 0 });
assert.deepEqual(opened, ["chrome-extension://roxtra-test/options/playtime.html"]);
console.log("playtime-bg.test.mjs: all assertions passed");
