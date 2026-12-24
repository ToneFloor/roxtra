// Several private servers on or off. Breaks if: an expired or repriced one is switched on (that is a renewal, it costs Robux), somebody else's server
// is listed, a subscription is ever touched, Stop is heard too late, or a lost answer is told as done.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, load } from "../kit.mjs";
fakeChrome(); fakePage("https://www.roblox.com/users/7/inventory");
const { normalizePs, normalizeVipDetails, normalizeMine, switchAll, summary, settingsReady, serverIn, priceOf } = await load(null, { code: `export * from "./features/servers/private/bulk"; export { normalizeMine } from "./features/servers/private/lists"; export { normalizePs } from "./features/servers/private/parse"; export { normalizeVipDetails } from "./features/servers/private/details"; export { settingsReady } from "./core/settings/store"; export { serverIn } from "./features/servers/launch/info"; export { priceOf } from "./features/servers/private/plusPrice.feature";` });
await settingsReady();

const full = (id, sub = {}, active = false) => ({ id, name: `S${id}`, active, link: "", game: { id: 1, name: "G", rootPlace: { id: 2 } }, permissions: { friendsAllowed: false, users: [] }, subscription: { active: false, expired: false, price: 100, ...sub } });
/** Roblox: `servers` by id, `patch` answers the switch. */
function roblox(servers, patch = () => [200, {}]) {
  const sent = [];
  globalThis.fetch = async (url, o = {}) => {
    const method = o.method ?? "GET", id = Number(/vip-servers\/(\d+)/.exec(url)?.[1]);
    const say = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (/users\/authenticated/.test(url)) return say(200, { id: 7, name: "me" });
    if (method === "GET") return servers[id] ? say(200, servers[id]) : say(404, {});
    sent.push([method, new URL(url).pathname, o.body]);
    const a = patch(id); if (a === "lost") throw new TypeError("lost");
    return say(...a);
  };
  return sent;
}
const row = (id) => ({ id, name: `S${id}`, game: "G", active: false, price: 100 });
const run = async (list, on, each = () => {}, life = { signal: new AbortController().signal }) => { const ends = []; await switchAll(life, 7, list, on, { gap: 1, each: (s, r) => { ends.push([s.id, r.state]); each(s, r, ends); } }); return ends; };

test("on: only the switch is sent, and only for servers that need no renewal", async () => {
  const sent = roblox({ 1: full(1), 2: full(2, { expired: true }), 3: full(3, { hasPriceChanged: true }), 4: full(4, {}, true), 6: full(99) });
  assert.deepEqual(await run([1, 2, 3, 4, 5, 6].map(row), true), [[1, "done"], [2, "skipped"], [3, "skipped"], [4, "skipped"], [5, "skipped"], [6, "skipped"]]);
  assert.deepEqual(sent, [["PATCH", "/v1/vip-servers/1", '{"active":true}']]);
});
test("on: a price that is not the one the confirm showed is left alone, also when the confirm said free or unknown", async () => {
  const says = {}, sent = roblox({ 1: full(1, { price: 250 }), 2: full(2, { price: 250 }), 3: full(3, { price: 250 }), 4: full(4, { price: 0 }), 5: full(5), 6: full(6, { price: null }), 7: full(7, { price: "" }) });
  const list = [row(1), { ...row(2), price: 0 }, { ...row(3), price: null }, { ...row(4), price: null }, row(5), { ...row(6), price: null }, { ...row(7), price: 0 }];
  assert.deepEqual(await run(list, true, (s, r) => { says[s.id] = r.text; }), [[1, "skipped"], [2, "skipped"], [3, "skipped"], [4, "done"], [5, "done"], [6, "skipped"], [7, "skipped"]]);
  assert.equal(says[1], "Its price changed: look at it first"); assert.deepEqual([says[6], says[7]], Array(2).fill("Its price is unknown: look at it first"));
  assert.deepEqual(sent.map((s) => s[1]), ["/v1/vip-servers/4", "/v1/vip-servers/5"]);
});
test("on: no answer for a paid server ends the run, for a free one it goes on", async () => {
  for (const [price, ends] of [[100, [[1, "unknown"]]], [0, [[1, "unknown"], [2, "done"]]]]) {
    const sent = roblox({ 1: full(1, { price }), 2: full(2, { price }) }, (id) => id === 1 ? "lost" : [200, {}]);
    assert.deepEqual(await run([1, 2].map((id) => ({ ...row(id), price })), true), ends);
    assert.equal(sent.length, ends.length);
  }
});
test("expired by its date, without the flag: not switched on, and both readers agree; one that still renews is not expired", async () => {
  const past = { expired: undefined, expirationDate: "2020-01-01T00:00:00Z" }, sent = roblox({ 1: full(1, past), 2: full(2, { ...past, active: true }), 3: full(3, { expirationDate: "2999-01-01T00:00:00Z" }) });
  const both = (raw) => [normalizePs(raw).sub.expired, normalizeVipDetails(raw).expired];
  assert.deepEqual([both(full(1, past)), both(full(2, { ...past, active: true })), both(full(3, { expirationDate: "2999-01-01T00:00:00Z" }))], [[true, true], [false, false], [false, false]]);
  assert.deepEqual(await run([1, 2, 3].map(row), true), [[1, "skipped"], [2, "done"], [3, "done"]]);
  assert.equal(sent.length, 2);
});
test("off: a refusal and a lost answer are not told as done, and Stop holds the next one back", async () => {
  const stop = new AbortController(), sent = roblox({}, (id) => id === 1 ? "lost" : id === 2 ? [400, {}] : [200, {}]);
  const ends = await run([1, 2, 3, 4].map(row), false, (s) => { if (s.id === 3) stop.abort(); }, { signal: stop.signal });
  assert.deepEqual(ends, [[1, "unknown"], [2, "refused"], [3, "done"]]);
  assert.deepEqual(sent.map((s) => s[2]), Array(3).fill('{"active":false}'));
  assert.equal(summary([{ state: "unknown", status: 0 }, { state: "refused", why: "answer", status: 400, retryAfter: null }, { state: "done", value: {} }], 4, false), "Turned off 1 of 4 private servers. 1 may have worked: Roblox did not answer. Roblox refused 1. 1 not sent.");
});
// Breaks if a rate limit at the reading is told as "couldn't be read", or the closing line says Roblox refused what was never sent.
test("on: too fast at the reading waits and tries that server again", async () => {
  const sent = roblox({ 1: full(1) }), real = globalThis.fetch, waits = [];
  let reads = 0;
  globalThis.fetch = async (url, o = {}) => /vip-servers/.test(url) && (o.method ?? "GET") === "GET" && !reads++ ? new Response("{}", { status: 429, headers: { "retry-after": "1" } }) : real(url, o);
  const ends = [];
  await switchAll({ signal: new AbortController().signal }, 7, [row(1)], true, { gap: 1, each: (s, r) => ends.push([s.id, r.state]), wait: (s) => waits.push(s) });
  assert.deepEqual([ends, waits, reads, sent.length], [[[1, "done"]], [1], 2, 1]);
});
test("the closing line tells every kind of ending", () => {
  const no = (why) => ({ state: "refused", why, status: 0, retryAfter: null });
  assert.equal(summary([no("unchecked"), no("unchecked")], 2, true), "Turned on 0 of 2 private servers. Couldn't check who is logged in, so nothing was sent for 2.");
  assert.equal(summary([{ state: "done", value: {} }, { state: "skipped", text: "Already active" }, no("answer"), no("account")], 6, true), "Turned on 1 of 6 private servers. 1 skipped. Roblox refused 1. You are no longer logged in to the same Roblox account. 3 not sent.");
});
test("only your own servers are listed, and an unknown state or price stays unknown", () => {
  assert.deepEqual(normalizeMine([{ privateServerId: 1, name: "A", ownerId: 7, active: true, priceInRobux: 0, universeName: "G" }, { privateServerId: 2, name: "B", ownerId: 8 }, { privateServerId: "3" }, { privateServerId: 4 }], 7),
    [{ id: 1, name: "A", game: "G", active: true, price: 0 }, { id: 4, name: "Private server 4", game: "", active: null, price: null }]);
});
test("launch notice: only your own presence, in this game, gives a server id", () => {
  const at = (o) => ({ userPresences: [{ userId: 7, userPresenceType: 2, placeId: 5, rootPlaceId: 4, gameId: "a1b2-c3", ...o }] });
  assert.equal(serverIn(at(), 7, 5), "a1b2-c3"); assert.equal(serverIn(at(), 7, 4), "a1b2-c3"); assert.equal(serverIn(at(), 7, 0), "a1b2-c3");
  assert.equal(serverIn(at(), 7, 6), "", "another game"); assert.equal(serverIn(at({ userPresenceType: 1 }), 7, 5), ""); assert.equal(serverIn(at({ gameId: "<b>" }), 7, 5), "");
  assert.throws(() => serverIn(at({ userId: 8 }), 7, 5)); assert.throws(() => serverIn({}, 7, 5));
});
test("the price without Plus: what you pay and what Plus takes off; nothing off or missing is no price", () => {
  const of = (price, robux, source = "RobloxSubscription") => ({ rootPlaceId: 5, privateServerData: { isAvailable: true, price, discounts: [{ source, robux }] } });
  assert.deepEqual([of(0, 200), of(180, 20), of(0, 0), of(100, 20, "Other"), of("0", 200), { privateServerData: { price: 0 } }, {}, null].map(priceOf), [200, 200, null, null, null, null, null, null]);
});
