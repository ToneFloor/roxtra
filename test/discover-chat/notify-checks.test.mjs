// The background checks against a mocked Roblox: no network, no browser.
// Left out here: the playtime check (servers), the CSRF token, the login cookie and "who is signed in" (core). Changed on purpose: one check that
// fails no longer pauses the others (area file, "Changed checks").
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, load } from "../kit.mjs";
import { loadFaked } from "./fake.mjs";

const DEFAULTS = { "notify.friendsPinned": true, "notify.friendEvents": "game", "notify.newReleases": true, "notify.quietFrom": 22, "notify.quietTo": 8, "streamer.preset": "off" };
let calls = [], behave, cleared = [], alarms = new Map(), stored = {}, N, ApiError;
const shown = [], created = [];
const local = { get d() { return chrome.storage.local.data; }, set: (o) => chrome.storage.local.set(o) };
const notifications = { create: async (id, o) => { if (notifications.fail) throw new Error("refused"); shown.push({ id, ...o }); }, clear: async (id) => { cleared.push(id); } };
const at = (min, sec = 0, hour = 14) => new Date(2026, 11, 15, hour, min, sec).getTime();
const get = (id) => stored[id] ?? DEFAULTS[id] ?? false;
const settings = async (o) => { stored = o; };
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers });
const P = (userId, type, rp = 0, extra = {}) => ({ userId, userPresenceType: type, rootPlaceId: rp || null, placeId: rp || null, lastLocation: rp ? "Game " + rp : "Website", ...extra });
let pres = [];
const roblox = (extra) => (url, init) => {
  if (extra) { const r = extra(url, init); if (r) return r; }
  if (url.includes("users.roblox.com/v1/users/authenticated")) return json({ id: 42 });
  if (url.includes("users.roblox.com/v1/users")) return json({ data: JSON.parse(init.body).userIds.map((id) => ({ id, name: "user" + id, displayName: "Friend " + id })) });
  if (url.includes("presence.roblox.com")) return json({ userPresences: pres });
  return json({}, 404);
};
function reset() {
  calls = []; shown.length = created.length = 0; cleared = []; alarms = new Map(); stored = {}; notifications.fail = false;
  fakeChrome({ local: { "rx.us.users": [42, 7] } });
  Object.assign(chrome, { notifications, alarms: { get: async (n) => alarms.get(n), create: async (n, i) => void alarms.set(n, { name: n, ...i }), clear: async (n) => alarms.delete(n) } });
}
/** What core/net does in the worker: the user's session, JSON back, an ApiError for anything else. */
async function ask(url, body) {
  const init = { method: body ? "POST" : "GET", headers: { "x-csrf-token": "TOK" }, ...(body ? { body: JSON.stringify(body) } : {}) };
  calls.push({ url, method: init.method, body, cred: "include" });
  const r = await behave(url, init);
  if (!r.ok) throw new ApiError(r.status, Number(r.headers.get("retry-after")) || null);
  return r.json();
}
const who = async () => (await ask("https://users.roblox.com/v1/users/authenticated")).id;
let swaps = 0;
const ntick = async (now, { online = true } = {}) => { const s = await N.tick({ now, online, get, user: who, swaps: () => swaps, ask }); calls = calls.filter((c) => !c.url.includes("authenticated")); return s; };
const ensureNotifyAlarm = async () => { await N.forget(get); await setAlarm("rx-notify", await N.needed(get, async () => 42) ? 5 : null); };
/** The playtime check of `servers` with only the friends in it. */
const tick = async (now) => {
  const user = await who(), ids = await N.friendIds({ user, get });
  if (!ids.length) return "off";
  await N.friends({ user, now, get, ask }, await ask("https://presence.roblox.com/v1/presence/users", { userIds: ids }), ids);
  return "watching";
};
const clickFn = (id) => { const url = N.clickUrl(id); if (url) created.push({ url }); };
const presenceCalls = () => calls.filter((c) => c.url.includes("presence.roblox.com"));
const logRows = () => local.d["rx.nt.log@42"] ?? [];
const trade = (id, name) => ({ id, status: "Open", user: { id: id * 10, name: name + "_u", displayName: name } });
const tradeWorld = { inbound: [], outbound: [], status: {}, fail: null };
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
const tradeCalls = () => calls.filter((c) => c.url.includes("trades.roblox.com"));
const W = (id, target = null, type = "Asset") => ({ id, type, name: "Item " + id, target, added: 1 });
const itemWorld = { rows: {} };
const catalogApi = (url, init) => {
  if (!url.includes("catalog.roblox.com")) return null;
  const want = JSON.parse(init.body).items;
  return json({ data: want.map((i) => ({ id: i.id, itemType: i.itemType, name: "Item " + i.id, ...itemWorld.rows[i.id] })).filter((r) => itemWorld.rows[r.id]) });
};
/** The title and text of a trade pop-up, in the words of the code itself. */
const said = (kind, name) => { const { title, message } = N.tradeNote({ kind, id: 1, name, key: "", ttl: 1 }, 0); return [title, message]; };
const tells = (n, title, ...parts) => { assert.equal(n.title, title); for (const p of parts) assert.ok(n.message.includes(p), `${p} in: ${n.message}`); };
const catCalls = () => calls.filter((c) => c.url.includes("catalog.roblox.com") && c.body);
const asUser = (id, extra) => roblox((url, init) => (url.includes("users.roblox.com/v1/users/authenticated") ? json({ id }) : extra ? extra(url, init) : null));
const switchTo = async (id, extra) => { behave = asUser(id, extra); };


const { setAlarm } = await load("core/worker/shell.ts");
test.before(async () => { reset(); N = await loadFaked("notify/tick.ts", "notify/forget.ts", "notify/steps.ts", "notify/model.ts", "notify/trades.ts"); ApiError = globalThis.__net.ApiError; });

test("friends: quiet hours, refused pop-ups, names, repeats, log limits", async () => {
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
pres = [P(12, 0)]; await tick(at(0)); pres = [P(12, 2, 77)]; await tick(at(1)); await tick(at(2)); assert.equal(shown.length, 1);
// the same friend flapping out and back into the same game within a few minutes is announced once, and again much later
pres = [P(12, 0)]; await tick(at(3)); pres = [P(12, 2, 77)]; await tick(at(4)); assert.equal(shown.length, 1, "flapping: no second pop-up");
pres = [P(12, 0)]; await tick(at(120)); pres = [P(12, 2, 77)]; await tick(at(121)); assert.equal(shown.length, 2, "announced again much later");
// the log is capped at 500 rows and 30 days
reset(); behave = roblox(); local.d["rx.nt.friends@42"] = [12]; await settings({ "notify.friends": true });
local.d["rx.nt.log@42"] = Array.from({ length: 500 }, (_, i) => ({ t: at(0) - 1000 + i, id: 1, n: "old" + i, u: "", k: "game", g: "", rp: 0 }));
pres = [P(12, 0)]; await tick(at(0)); pres = [P(12, 2, 77)]; await tick(at(1));
assert.equal(logRows().length, 500); assert.equal(logRows().at(-1).id, 12); assert.equal(logRows()[0].n, "old1", "oldest row evicted");
});

test("trades", async () => {
reset(); behave = roblox(tradesApi);
tradeWorld.inbound = [trade(1, "Ann")]; tradeWorld.outbound = [trade(2, "Ben")]; tradeWorld.status = {}; tradeWorld.fail = null;
await settings({ "notify.trades": true }); await ensureNotifyAlarm();
assert.deepEqual(alarms.get("rx-notify"), { name: "rx-notify", periodInMinutes: 5 }, "5-minute alarm");
assert.equal(await ntick(at(0)), "ok");
assert.deepEqual(calls.filter((c) => c.url.includes("trades.roblox.com")).map((c) => c.url.replace("https://trades.roblox.com/v1/trades", "")).sort(), ["/Inbound/count", "/Inbound?limit=25&sortOrder=Desc", "/Outbound?limit=25&sortOrder=Desc"], "first wake: inbound count + both lists (Roblox has no outbound count)");
assert.ok(calls.every((c) => c.method === "GET" && c.cred === "include"), "read-only GETs with the user's own session");
assert.equal(shown.length, 0, "baseline: existing trades are not announced");
calls = []; assert.equal(await ntick(at(2)), "toosoon"); assert.equal(calls.length, 0, "inside 5 minutes: no request");
assert.equal(await ntick(at(5)), "ok"); assert.equal(tradeCalls().length, 2, "nothing changed: inbound count + outbound list only"); assert.equal(shown.length, 0);
// a new inbound trade
tradeWorld.inbound = [trade(3, "Cy"), trade(1, "Ann")]; calls = [];
assert.equal(await ntick(at(10)), "ok"); assert.equal(tradeCalls().length, 3, "count moved: inbound count + both lists");
assert.equal(shown.length, 1); assert.deepEqual([shown[0].title, shown[0].message], said("new", "Cy"));
clickFn(shown[0].id); assert.equal(created.at(-1).url, "https://www.roblox.com/trades");
assert.equal(await ntick(at(15)), "ok"); assert.equal(shown.length, 1, "same trade is never announced twice");
// my outbound trade is completed by the partner
tradeWorld.outbound = []; tradeWorld.status = { 2: "Completed" }; calls = [];
assert.equal(await ntick(at(20)), "ok");
assert.equal(shown.length, 2); assert.deepEqual([shown[1].title, shown[1].message], said("completed", "Ben"));
assert.equal(calls.filter((c) => /\/2$/.test(c.url)).length, 1, "one detail call for the one finished trade");
assert.equal(await ntick(at(25)), "ok"); assert.equal(shown.length, 2);
// an outbound trade declined by the partner; an inbound I decline myself is silent
tradeWorld.outbound = [trade(4, "Dee")]; await ntick(at(30)); assert.equal(shown.length, 2, "my own new outbound trade is not announced");
tradeWorld.outbound = []; tradeWorld.inbound = [trade(3, "Cy")]; tradeWorld.status = { 4: "Declined", 1: "Declined" };
await ntick(at(35)); assert.equal(shown.length, 3); assert.deepEqual([shown[2].title, shown[2].message], said("declined", "Dee"));
// expired trades are silent
tradeWorld.outbound = [trade(5, "Eve")]; await ntick(at(40)); tradeWorld.outbound = []; tradeWorld.status = { 5: "Expired" }; await ntick(at(45)); assert.equal(shown.length, 3);
// at-most-once + retry: a rate limit while resolving keeps state, then the event comes through exactly once
tradeWorld.outbound = [trade(6, "Fay")]; await ntick(at(50)); tradeWorld.outbound = []; tradeWorld.status = { 6: "Completed" };
tradeWorld.fail = (url) => (/\/6$/.test(url) ? json({}, 429, { "retry-after": "120" }) : null);
assert.equal(await ntick(at(55)), "ratelimited"); assert.equal(shown.length, 3, "nothing shown while the lookup failed");
assert.equal(await ntick(at(56)), "backoff", "backs off");
tradeWorld.fail = null; assert.equal(await ntick(at(58)), "toosoon", "back-off over, but the 5-minute gap still applies"); assert.equal(await ntick(at(1, 0, 15)), "ok"); assert.equal(shown.length, 4); assert.equal(shown[3].message, said("completed", "Fay")[1]);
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
});
test("a trade whose name Roblox left out is told with the name asked for by id, also when it is over", async () => {
reset(); behave = roblox(tradesApi); const bare = (id) => ({ id, status: "Open", user: { id: id * 10, name: "", displayName: "" } });
Object.assign(tradeWorld, { inbound: [], outbound: [bare(2)], status: {}, fail: null }); await settings({ "notify.trades": true });
assert.equal(await ntick(at(0)), "ok"); assert.ok(!calls.some((c) => c.url.includes("users.roblox.com")), "nothing to tell: no name is asked for");
Object.assign(tradeWorld, { inbound: [bare(3)], outbound: [], status: { 2: "Completed" } });
assert.equal(await ntick(at(5)), "ok"); assert.deepEqual(shown.map((s) => s.message), [said("new", "Friend 30")[1], said("completed", "Friend 20")[1]]);
tradeWorld.inbound = [bare(4), bare(3)]; behave = roblox((url) => url.includes("users.roblox.com/v1/users") && !url.includes("authenticated") ? json({}, 500) : tradesApi(url));
assert.equal(await ntick(at(10)), "ok"); assert.equal(shown[2].message, said("new", N.parsePending({ data: [{ id: 1 }] }, "in")[0].name)[1], "no answer for the name: told all the same");
});

test("watched items", async () => {
reset(); behave = roblox(catalogApi);
local.d["rx.nt.items@42"] = [W(1), W(2, 50)]; itemWorld.rows = { 1: { price: 100 }, 2: { price: 80 } };
await settings({ "notify.items": true }); await ensureNotifyAlarm();
assert.equal(alarms.get("rx-notify")?.periodInMinutes, 5, "items use the same 5-minute alarm");
assert.equal(await ntick(at(0)), "ok");
assert.deepEqual(catCalls().at(-1).body, { items: [{ itemType: "Asset", id: 1 }, { itemType: "Asset", id: 2 }] }, "ONE batched call for all watched items");
assert.equal(shown.length, 0, "baseline");
calls = []; assert.equal(await ntick(at(5)), "toosoon"); assert.equal(calls.length, 0, "items are checked every 10 minutes, not every wake");
itemWorld.rows = { 1: { price: 90 }, 2: { price: 70 } };   // 1 drops (no target), 2 drops but stays above its target of 50
assert.equal(await ntick(at(10)), "ok");
assert.equal(catCalls().length >= 1, true); assert.equal(shown.length, 1, "only the item whose rule matched");
tells(shown[0], "Item 1", "R$ 90", "R$ 100");
clickFn(shown[0].id); assert.equal(created.at(-1).url, "https://www.roblox.com/catalog/1");
itemWorld.rows = { 1: { price: 90 }, 2: { price: 45 } }; await ntick(at(20)); assert.equal(shown.length, 2); tells(shown[1], "Item 2", "R$ 45", "R$ 70");
await ntick(at(30)); assert.equal(shown.length, 2, "unchanged: nothing");
// off sale, then back on sale
itemWorld.rows = { 1: { price: null, isOffSale: true }, 2: { price: 45 } }; await ntick(at(40)); assert.equal(shown.length, 2, "going off sale is silent");
itemWorld.rows = { 1: { price: 120 }, 2: { price: 45 } }; await ntick(at(50)); assert.equal(shown.length, 3); tells(shown[2], "Item 1", "R$ 120");
// new lowest resale on a limited
itemWorld.rows = { 1: { price: 120, lowestResalePrice: 500 }, 2: { price: 45 } }; await ntick(at(0, 0, 15)); assert.equal(shown.length, 4, "first resale listing");
itemWorld.rows = { 1: { price: 120, lowestResalePrice: 450 }, 2: { price: 45 } }; await ntick(at(10, 0, 15)); assert.equal(shown.length, 5); tells(shown[4], "Item 1", "R$ 450", "R$ 500");
// an item missing from the answer keeps its snapshot (no false "back on sale")
itemWorld.rows = { 2: { price: 45 } }; await ntick(at(20, 0, 15)); itemWorld.rows = { 1: { price: 120, lowestResalePrice: 450 }, 2: { price: 45 } }; await ntick(at(30, 0, 15)); assert.equal(shown.length, 5);
// quiet hours silence pop-ups for trades/items too
await settings({ "notify.items": true, "notify.quiet": true, "notify.quietFrom": 15, "notify.quietTo": 17 });
itemWorld.rows = { 1: { price: 100, lowestResalePrice: 450 }, 2: { price: 45 } }; await ntick(at(40, 0, 15)); assert.equal(shown.length, 5, "quiet hours");
});

test("items and trades share the alarm, each keeps its own gap", async () => {
// items and trades together share the alarm; each keeps its own gap
reset(); behave = roblox((u, i) => tradesApi(u) ?? catalogApi(u, i)); tradeWorld.inbound = []; tradeWorld.outbound = []; tradeWorld.fail = null; local.d["rx.nt.items@42"] = [W(1)]; itemWorld.rows = { 1: { price: 100 } };
await settings({ "notify.items": true, "notify.trades": true });
await ntick(at(0)); calls = []; await ntick(at(5)); assert.ok(!calls.some((c) => c.url.includes("catalog")) && calls.length === 2, "5 min: trades only (2 count calls)");
calls = []; await ntick(at(10)); assert.equal(catCalls().length, 1, "10 min: items too");
});

test("an odd catalog answer leaves the snapshots", async () => {
// malformed catalog answer: error + back-off, snapshots untouched
reset(); behave = roblox((u, i) => (u.includes("catalog") ? json({ nope: 1 }) : null)); local.d["rx.nt.items@42"] = [W(1)]; local.d["rx.nt.isnap@42"] = { "Asset:1": { price: 5, resale: null, onSale: true } }; await settings({ "notify.items": true });
assert.equal(await ntick(at(0)), "error"); assert.deepEqual(local.d["rx.nt.isnap@42"], { "Asset:1": { price: 5, resale: null, onSale: true } });
// turning items off forgets snapshots
await settings({}); await ensureNotifyAlarm(); assert.ok(!("rx.nt.isnap@42" in local.d));
});

test("new releases", async () => {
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
  const setup = async (creators, extra = {}) => {
    reset(); behave = roblox((u, i) => creatorApi(u, i) ?? catalogApi(u, i)); world.rows = { "User:7": [row(2), row(1)], "Group:8": [row(20, { itemType: "Bundle" })] }; world.status = {};
    local.d["rx.nt.creators@42"] = creators;
    await settings({ "notify.items": true, ...extra });
  };
  // alarm: creators alone keep the alarm on (no watched items); the sub-option turns it off again
  await setup([C(7), C(8, "Group")]); await ensureNotifyAlarm(); assert.equal(alarms.size, 1, "watched creators alone start the 5-minute alarm");
  await settings({ "notify.items": true }); await ensureNotifyAlarm(); assert.equal(alarms.size, 1);
  // first check = baseline, one GET per creator, no pop-up
  assert.equal(await ntick(at(0)), "ok"); assert.equal(searches().length, 2, "one request per creator");
  assert.ok(searches().every((c) => c.method === "GET" && c.body === undefined && c.url.startsWith("https://catalog.roblox.com/v1/search/items/details?")), "GET only, public catalog search");
  assert.deepEqual(searches().map((c) => new URL(c.url).searchParams.get("CreatorType") + ":" + new URL(c.url).searchParams.get("CreatorTargetId")), ["User:7", "Group:8"]);
  assert.equal(shown.length, 0, "baseline raises nothing"); assert.deepEqual(local.d["rx.nt.csnap@42"], { "User:7": ["a2", "a1"], "Group:8": ["b20"] });
  calls = []; assert.equal(await ntick(at(5)), "toosoon"); assert.equal(calls.length, 0, "creators are checked every 10 minutes");
  // a new release
  world.rows["User:7"] = [row(3, { price: 75 }), row(2), row(1)];
  assert.equal(await ntick(at(10)), "ok"); assert.equal(shown.length, 1);
  tells(shown[0], "Hat 3", "Maker", "R$ 75"); clickFn(shown[0].id); assert.equal(created.at(-1).url, "https://www.roblox.com/catalog/3");
  assert.equal(local.d["rx.nt.alerts@42"]?.[0]?.id, 3, "kept in the item alerts list on the Activity page");
  assert.deepEqual(local.d["rx.nt.csnap@42"]["User:7"], ["a3", "a2", "a1"]);
  await ntick(at(20)); await ntick(at(30)); assert.equal(shown.length, 1, "never announced twice");
  // a bundle from the group
  world.rows["Group:8"] = [row(21, { itemType: "Bundle", price: null }), row(20, { itemType: "Bundle" })]; await ntick(at(40));
  assert.equal(shown.length, 2); tells(shown[1], "Hat 21", "Maker"); assert.ok(!shown[1].message.includes("R$"), "no price is not 0"); clickFn(shown[1].id); assert.equal(created.at(-1).url, "https://www.roblox.com/bundles/21");
  // state is saved BEFORE the pop-up: a refused notification is not shown again later
  notifications.fail = true; world.rows["User:7"] = [row(4), ...world.rows["User:7"]]; await ntick(at(50)); notifications.fail = false;
  const before = shown.length; await ntick(at(0, 0, 15)); assert.equal(shown.length, before, "the missed pop-up is not repeated");
  // quiet hours: silent, and not announced later either
  await settings({ "notify.items": true, "notify.quiet": true, "notify.quietFrom": 15, "notify.quietTo": 17 });
  world.rows["User:7"] = [row(5), ...world.rows["User:7"]]; await ntick(at(10, 0, 15)); assert.equal(shown.length, before, "quiet hours"); await settings({ "notify.items": true });
  await ntick(at(20, 0, 15)); assert.equal(shown.length, before, "...and not shown afterwards");
  // many at once: at most 5 pop-ups, the rest collapse
  world.rows["User:7"] = [...Array.from({ length: 8 }, (_, i) => row(100 + i)), ...world.rows["User:7"]]; const n0 = shown.length; await ntick(at(30, 0, 15));
  assert.equal(shown.length - n0, 5); assert.match(shown.at(-1).message, /\b4\b/);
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
  reset();
}
});

test("a missing page is not an empty trade list; alerts are kept", async () => {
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
assert.match(local.d["rx.nt.alerts@42"]?.[0]?.message ?? "", /R\$ 80\b.*R\$ 100\b|R\$ 100\b.*R\$ 80\b/);
await ntick(at(20)); assert.equal(local.d["rx.nt.alerts@42"].length, 1);
assert.equal(local.d["rx.nt.alerts@7"], undefined);
});

test("accounts are never mixed", async () => {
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
});

test("last seen", async () => {
{
  reset(); behave = roblox();
  local.d["roxtra.friends.pins@42"] = [10, 11]; local.d["rx.nt.friends@42"] = [12];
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
});

test("messages", async () => {
{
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
  assert.equal(pm.length, 1); assert.match(pm[0].title, /Pal.*@pal/); assert.match(pm[0].message, /Hi there.*Want to play\? & more/, "one pop-up for the new mail; the old one and Roblox's trade message are skipped");
  clickFn(pm[0].id); assert.equal(created.at(-1).url, "https://www.roblox.com/my/messages/#!/inbox");
  shown.length = 0; calls = [];
  unread = 4;
  assert.equal(await ntick(at(15)), "ok");
  assert.equal(shown.filter((n) => n.id.includes(":pm:")).length, 0, "the same messages are never shown twice");
  assert.ok(!mcalls().some((c) => c.method !== "GET"), "never writes (nothing is marked read)");
  await settings({}); await ntick(at(20)); await ensureNotifyAlarm();
  assert.equal(local.d["rx.nt.msg@42"], undefined, "turned off: the baseline is forgotten");
}
});

// ── new rules, each one broken in 0.8.0 ──
const trades26 = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => trade(from - i, "T" + (from - i)));
/** Inbound trades as Roblox answers: newest 25 and a cursor when there are more. */
const paged = (all) => (url) => url.endsWith("/Inbound/count") ? json({ count: all.length }) : url.includes("/Inbound?") ? json({ data: all.slice(0, 25), nextPageCursor: all.length > 25 ? "x" : null }) : url.includes("/Outbound?") ? json({ data: [], nextPageCursor: null }) : /\/\d+$/.test(url) && url.includes("trades.") ? json({ status: "Declined" }) : null;
test("26 waiting trades, the newest closes: no false notice of a new one", async () => {
  reset(); await settings({ "notify.trades": true });
  behave = roblox(paged(trades26(126, 101))); assert.equal(await ntick(at(0)), "ok");
  behave = roblox(paged(trades26(125, 101))); assert.equal(await ntick(at(5)), "ok");
  assert.deepEqual(shown.map((n) => n.message), []);
  behave = roblox(paged(trades26(127, 101))); assert.equal(await ntick(at(10)), "ok");
  assert.deepEqual(shown.map((n) => n.message).sort(), ["T126", "T127"].map((name) => said("new", name)[1]).sort(), "really new ones still come");
});
test("a trade whose result can't be read at first is announced once, when it can", async () => {
  reset(); await settings({ "notify.trades": true });
  tradeWorld.inbound = []; tradeWorld.outbound = [trade(6, "Fay")]; tradeWorld.status = { 6: "Completed" }; tradeWorld.fail = null; behave = roblox(tradesApi);
  await ntick(at(0)); tradeWorld.outbound = [];
  tradeWorld.fail = (url) => /\/6$/.test(url) ? json({}, 500) : null;
  assert.equal(await ntick(at(5)), "ok"); assert.equal(await ntick(at(10)), "ok"); assert.equal(shown.length, 0);
  tradeWorld.fail = null; await ntick(at(15)); await ntick(at(20)); await ntick(at(25));
  assert.deepEqual(shown.map((n) => [n.title, n.message]), [said("completed", "Fay")]);
  // and it gives up after MAX_TRIES
  tradeWorld.outbound = [trade(7, "Gus")]; await ntick(at(30)); tradeWorld.outbound = []; tradeWorld.fail = (url) => /\/7$/.test(url) ? json({}, 500) : null;
  for (let i = 0; i < N.MAX_TRIES + 2; i++) await ntick(at(35 + 5 * i));
  assert.equal(calls.filter((c) => /\/7$/.test(c.url)).length, N.MAX_TRIES);
});
test("trades down: messages and items are still checked on time, and trades wait on their own", async () => {
  reset(); await settings({ "notify.trades": true, "notify.items": true, "notify.messages": true }); local.d["rx.nt.items@42"] = [W(1)]; itemWorld.rows = { 1: { price: 5 } };
  behave = roblox((u, i) => u.includes("trades.") ? json({}, 500) : u.endsWith("unread/count") ? json({ count: 0 }) : u.includes("privatemessages") ? json({ collection: [] }) : catalogApi(u, i));
  const asked = (s) => calls.filter((c) => c.url.includes(s)).length;
  assert.equal(await ntick(at(0)), "error"); assert.deepEqual([asked("trades."), asked("catalog."), asked("unread")], [1, 1, 1]);
  calls = []; await ntick(at(5)); assert.deepEqual([asked("trades."), asked("unread")], [1, 1]);
  calls = []; await ntick(at(10)); assert.deepEqual([asked("trades."), asked("catalog."), asked("unread")], [1, 1, 1], "4 minute pause over");
  calls = []; await ntick(at(15)); assert.deepEqual([asked("trades."), asked("unread")], [0, 1], "8 minute pause");
});
test("streamer mode: no name, game or text in any pop-up; the log keeps the row; items stay readable", async () => {
  reset(); await settings({ "notify.friends": true, "notify.trades": true, "notify.messages": true, "streamer.preset": "streaming" }); local.d["rx.nt.friends@42"] = [12];
  let mail = []; tradeWorld.inbound = []; tradeWorld.outbound = []; tradeWorld.fail = null;
  behave = roblox((u) => u.endsWith("unread/count") ? json({ count: mail.length }) : u.includes("privatemessages") ? json({ collection: mail }) : tradesApi(u));
  pres = [P(12, 0)]; await tick(at(0)); await ntick(at(0));
  pres = [P(12, 2, 77)]; mail = [{ id: 1, subject: "Private subject", body: "Private text", isRead: false, sender: { id: 9, name: "pal", displayName: "Pal" } }]; tradeWorld.inbound = [trade(3, "Cy")];
  await tick(at(5)); await ntick(at(5));
  assert.deepEqual(shown.map((n) => n.title).sort(), ["Friend activity", "New message", "Trade update"]);
  assert.doesNotMatch(JSON.stringify(shown.map((n) => [n.title, n.message])), /Friend 12|Game 77|Private|Pal|Cy/);
  assert.deepEqual([logRows()[0].n, logRows()[0].g], ["Friend 12", "Game 77"]);
  for (const [preset, hiddenToo] of [["recording", true], ["off", false]]) {
    await settings({ "notify.trades": true, "streamer.preset": preset }); shown.length = 0;
    tradeWorld.inbound = [trade(hiddenToo ? 4 : 5, "Dee"), ...tradeWorld.inbound]; await ntick(at(hiddenToo ? 15 : 25));
    assert.equal(/Dee/.test(JSON.stringify(shown)), !hiddenToo, preset);
  }
  const real = get; stored = new Proxy({ "notify.trades": true }, { get: (t, k) => { if (String(k).startsWith("streamer.")) throw new Error("unreadable"); return t[k]; } });
  shown.length = 0; tradeWorld.inbound = [trade(6, "Eve"), ...tradeWorld.inbound]; await ntick(at(35));
  assert.deepEqual(shown.map((n) => n.title), ["Trade update"], "can't be read: no names"); void real;
});
test("unchanged presence: nothing is written, so no open tab is woken", async () => {
  reset(); behave = roblox(); await settings({ "notify.friends": true }); local.d["rx.nt.friends@42"] = [12]; pres = [P(12, 0)];
  await tick(at(0)); await tick(at(1));
  const set = chrome.storage.local.set; let writes = 0; chrome.storage.local.set = (o) => { writes++; return set(o); };
  await tick(at(2)); assert.equal(writes, 0);
  pres = [P(12, 2, 5)]; await tick(at(3)); assert.ok(writes > 0);
});
test("the log is deleted while a name is looked up: the old rows stay gone", async () => {
  reset(); await settings({ "notify.friends": true }); local.d["rx.nt.friends@42"] = [12]; local.d["rx.nt.log@42"] = [{ t: at(0) - 1000, id: 1, n: "old", u: "", k: "game", g: "", rp: 0 }];
  behave = roblox(); pres = [P(12, 0)]; await tick(at(0)); pres = [P(12, 2, 77)];
  behave = roblox((u) => { if (u.endsWith("/v1/users")) delete local.d["rx.nt.log@42"]; return null; });
  await tick(at(1)); assert.deepEqual(logRows().map((r) => r.id), [12]);
});
test("another account signs in during a check: nothing saved, nothing shown, no pause", async () => { // breaks if a check saves without asking who is signed in: the other account's trades are announced, and then the first one's again
  reset(); tradeWorld.fail = null; tradeWorld.status = {}; tradeWorld.outbound = []; tradeWorld.inbound = [trade(1, "Ann")];
  await settings({ "notify.trades": true, "notify.messages": true, "notify.items": true }); local.d["rx.nt.items@42"] = [W(1)]; itemWorld.rows = { 1: { price: 50 } };
  let me = 42, swap = null, unread = 0;
  const world = (url, init) => { if (url.includes("/authenticated")) return json({ id: me }); if (swap?.test(url)) { me = 7; tradeWorld.inbound = [trade(9, "Zed")]; itemWorld.rows = { 1: { price: 5 } }; unread = 3; } return tradesApi(url) ?? catalogApi(url, init) ?? (url.includes("unread") ? json({ count: unread }) : url.includes("/messages") ? json({ collection: [] }) : null); };
  behave = roblox(world); assert.equal(await ntick(at(0)), "ok");
  const kept = () => JSON.stringify(Object.entries(local.d).filter(([k]) => k !== "rx.nt.meta" && k.startsWith("rx.nt.")).sort()), was = kept();
  for (const [i, first] of [/Inbound\/count/, /catalog/, /unread/].entries()) {
    me = 42; swap = null; tradeWorld.inbound = [trade(1, "Ann")]; itemWorld.rows = { 1: { price: 50 } }; unread = 0;
    await settings({ "notify.trades": i === 0, "notify.items": i === 1, "notify.messages": i === 2 }); swap = first;
    await ntick(at(20 + i * 10)); assert.equal(me, 7, "switched on the way"); assert.equal(kept(), was, String(first)); assert.equal(shown.length, 0); assert.deepEqual(local.d["rx.nt.meta"].pause ?? {}, {}); assert.equal(local.d["rx.nt.meta"].backoffUntil, 0);
  }
  me = 42; swap = null; tradeWorld.inbound = [trade(1, "Ann")]; await settings({ "notify.trades": true });
  assert.equal(await ntick(at(50)), "ok"); assert.equal(shown.length, 0, "back again: the old trade is not new");
});
test("another login for a moment during a check, and back again: nothing saved, nothing shown, no pause", async () => { // breaks if only who is signed in at the end counts: the other account's trades are announced as this one's, or its 401 pauses all checks
  reset(); tradeWorld.fail = null; tradeWorld.status = {}; tradeWorld.outbound = []; await settings({ "notify.trades": true });
  const mine = [trade(1, "Ann")], theirs = [trade(9, "Zed"), trade(8, "Yan")]; let from = null, to = null, expired = false, away = false;
  behave = roblox((url) => {
    if (from?.test(url)) { from = null; away = true; swaps++; }
    tradeWorld.inbound = away ? theirs : mine; const r = away && expired ? json({}, 401) : tradesApi(url);
    if (away && to.test(url)) { away = false; swaps++; }
    return r;
  });
  assert.equal(await ntick(at(0)), "ok");
  const kept = () => JSON.stringify([local.d["rx.nt.trades@42"], local.d["rx.nt.seen@42"]]), was = kept(); let min = 0;
  for (const [a, b, dead] of [[/Inbound\/count/, /Outbound/, false], [/Inbound\/count/, /Inbound\/count/, true], [/authenticated/, /authenticated/, 401], [/authenticated/, /authenticated/, 503]]) {
    from = a; to = b; expired = dead;
    if (a.source === "authenticated") { const before = behave; behave = (url, init) => (url.includes("authenticated") && from ? (from = null, swaps += 2, json({}, dead)) : before(url, init)); }
    assert.equal(await ntick(at(min += 10)), "ok"); assert.equal(from, null, "swapped on the way"); assert.equal(kept(), was, `${a} ${dead}`); assert.equal(shown.length, 0);
    const meta = local.d["rx.nt.meta"]; assert.deepEqual([meta.pause ?? {}, meta.backoffUntil], [{}, 0]);
  }
  assert.equal(await ntick(at(min + 10)), "ok"); assert.equal(shown.length, 0, "the old trade is not new");
});
test("nobody signed in: a pause, no other request, no key without an account", async () => {
  reset(); await settings({ "notify.trades": true, "notify.items": true }); const user = async () => null;
  assert.equal(await N.tick({ now: at(0), online: true, get, user, swaps: () => 0, ask }), "loggedout");
  assert.equal(await N.tick({ now: at(5), online: true, get, user, swaps: () => 0, ask }), "backoff");
  assert.equal(calls.length, 0); assert.deepEqual(Object.keys(local.d).filter((k) => k.startsWith("rx.nt.")), ["rx.nt.meta"]);
});

test("an answer without a word about the sale changes nothing: no false notice of a sale", async () => {
  reset(); behave = roblox(catalogApi); local.d["rx.nt.items@42"] = [W(1)]; await settings({ "notify.items": true, "notify.newReleases": false });
  itemWorld.rows = { 1: { price: 50 } }; await ntick(at(0));
  itemWorld.rows = { 1: { creatorName: "x" } }; await ntick(at(10));
  assert.deepEqual(local.d["rx.nt.isnap@42"]["Asset:1"], { price: 50, resale: null, onSale: true });
  itemWorld.rows = { 1: { price: 50 } }; await ntick(at(20)); assert.equal(shown.length, 0);
});
test("no creator could be checked: an error with a pause, not 'ok'", async () => {
  reset(); behave = roblox((u) => u.includes("/v1/search/items/details") ? json({}, 500) : null); await settings({ "notify.items": true, "notify.newReleases": true });
  local.d["rx.nt.creators@42"] = [{ id: 7, type: "User", name: "a", added: 1 }];
  assert.equal(await ntick(at(0)), "error"); assert.ok(local.d["rx.nt.meta"].pause.items.until > at(0));
});
