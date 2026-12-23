// The one shared list of servers, which list a quick join may ask for, and the saved view.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakePage, load } from "../kit.mjs";

const P = await load("features/servers/game/plan.ts"), V = await load("features/servers/game/prefs.ts"), B = await load("features/servers/game/buttons.ts");
const srv = (id, playing, max = 10, ping = 60, fps = 60) => ({ id, playing, max, ping, fps });
const page = (servers, cursor = null, at = 1000) => ({ servers, cursor, at });

test("a quick join asks for one list at most, and for none when the answer is loaded", () => {
  const plan = (what, lists, { n = 3, now = 1000, can = true, friends = [] } = {}) => { const p = P.plan(what, n, lists, friends, now, can); return [p.pick?.id ?? null, p.need && `${p.need.kind}${p.need.fresh ? "" : "+"}`]; };
  assert.deepEqual(plan("random", {}), [null, "Open"]);
  assert.deepEqual(plan("smallest", {}), [null, "Asc"]);
  assert.deepEqual(plan("smallest", { Asc: page([srv("dead", 0), srv("a", 1), srv("b", 4)]) }), ["a", null]);
  assert.deepEqual(plan("emptiest", { Asc: page([srv("a", 1), srv("b", 4)]) }), ["b", null]);
  assert.deepEqual(plan("emptiest", { Asc: page([srv("a", 1)], "p2") }), [null, "Asc+"], "nothing big enough yet: the next page");
  assert.deepEqual(plan("emptiest", { Asc: page([srv("a", 1)]) }), [null, null], "no page left: no request");
  assert.deepEqual(plan("fullest", { Desc: page([srv("a", 10)]) }), [null, "Open"], "only full ones loaded");
  assert.deepEqual(plan("fullest", { Desc: page([srv("a", 10), srv("b", 9)]) }), ["b", null]);
  assert.deepEqual(plan("closest", { Asc: page([srv("a", 1, 10, 90), srv("b", 2, 10, 30)]) }), ["b", null]);
  assert.deepEqual(plan("random", {}, { friends: [srv("f", 2)] }), ["f", "Open"], "a friend's server is known, but no list is fresh");
  // breaks if stale data is trusted, or if waiting for Roblox throws a usable answer away
  assert.deepEqual(plan("smallest", { Asc: page([srv("a", 1)]) }, { now: 1000 + P.STALE_MS }), ["a", "Asc"]);
  assert.deepEqual(plan("smallest", { Asc: page([srv("a", 1)]) }, { now: 1000 + P.STALE_MS, can: false }), ["a", null]);
  assert.deepEqual(plan("smallest", { Asc: page([srv("a", 10)]) }, { now: 1000 + P.STALE_MS }), [null, "Asc"], "nothing in an old list: a new one may have room");
  assert.deepEqual([P.noServer("smallest", 3, true), P.noServer("smallest", 3, false)], ["No server with room found. Press again to look further.", "No server with room found."]);
});

test("a friends' answer from before the list does not bring old player numbers back (break: quick join picks a full server)", () => {
  const lists = { Open: page([srv("a", 10)], null, 2000) }, friends = [srv("a", 3), srv("f", 1)];
  assert.deepEqual(P.everything(lists, friends, 1000).map((s) => [s.id, s.playing]).sort(), [["a", 10], ["f", 1]]);
  assert.equal(P.plan("random", 3, { Open: page([srv("a", 10)], null, 2000) }, [srv("a", 3)], 2000, true, 1000).pick, null);
  assert.equal(P.everything(lists, friends, 3000).find((s) => s.id === "a").playing, 3, "a newer one counts");
});

test("a pick counts the newest numbers of every list, and is exact by Roblox's order (break: smallest joins 1/2 that Most players just showed as 2/2)", () => {
  const pick = (what, lists, can = true) => { const p = P.plan(what, 3, lists, [], 2000, can); return [p.pick?.id ?? null, p.need && `${p.need.kind}${p.need.fresh ? "" : "+"}`]; };
  const old = page([srv("a", 1, 2), srv("b", 3)]), full = page([srv("a", 2, 2)], null, 2000);
  assert.deepEqual(pick("smallest", { Asc: old, Desc: full }), ["b", null]);
  assert.deepEqual(pick("emptiest", { Asc: page([srv("a", 3), srv("b", 5)]), Desc: page([srv("a", 10)], null, 2000) }), ["b", null]);
  assert.deepEqual(pick("fullest", { Desc: page([srv("a", 9), srv("b", 8)]), Asc: page([srv("a", 10)], null, 2000) }), ["b", null]);
  // "a" grew past the end of what is loaded: the next page may hold a smaller one. While Roblox makes us wait it is still a good answer
  const grown = { Asc: page([srv("a", 1), srv("full", 2, 2)], "p2"), Desc: page([srv("a", 7)], null, 2000) };
  assert.deepEqual([pick("smallest", grown), pick("smallest", grown, false)], [["a", "Asc+"], ["a", null]]);
});

test("the saved view: anything a page script writes there becomes a plain default", () => {
  assert.deepEqual(V.readPrefs('{"sort":"ping","hideFull":true,"min":"5","max":"<b>"}'), { sort: "ping", hideFull: true, hideNearEmpty: false, hideLaggy: false, min: "5", max: "", friendsOnly: false });
  for (const bad of [null, "", "[", "null", '"x"', '{"sort":"__proto__","hideFull":"yes"}']) assert.equal(V.readPrefs(bad).sort, "fewest");
  const p = V.readPrefs('{"hideFull":true,"hideLaggy":true,"friendsOnly":true,"min":"2"}');
  assert.equal(V.filtersOf(p, true, []).friendIds, null, "no friend known: friends only shows everything");
  assert.equal(V.filtersOf(p, false, []).hideLaggy, false, "health is off: its filters are off");
  assert.equal(V.filterCount(V.filtersOf(p, true, [])), 3);
});

test("friends only shows every friend's server, also one that is not among the loaded 100 (break: an empty list with two friends in the game)", async () => {
  const M = await load("features/servers/game/model.shared.ts"), friends = [{ ...srv("f1", 8), friends: [{ id: 1, name: "a" }] }, { ...srv("f2", 5), friends: [{ id: 2, name: "b" }] }];
  const lists = { Asc: page(Array.from({ length: 100 }, (_, i) => srv(`s${i}`, 1)), "p2") }, known = { lists, all: P.everything(lists, friends, 1000) };
  const view = (raw) => { const p = V.readPrefs(raw), f = V.filtersOf(p, true, friends); return M.sortServers(M.filterServers(P.listed(p.sort, known, !!f.friendIds), f), p.sort).map((s) => s.id); };
  for (const sort of ["fewest", "ping"]) assert.deepEqual(view(JSON.stringify({ sort, friendsOnly: true })).sort(), ["f1", "f2"], sort);
  assert.equal(view("{}").length, 100, "without it: Roblox's own order, no friend's server in between");
  assert.deepEqual(P.listed("fewest", { lists: {}, all: friends }, true), [], "the friends' servers alone are not a list");
});

test("only Roblox's Play is taken over by a play mode, never a Buy button", () => {
  const b = (className, textContent = "", innerHTML = textContent, dataset = {}) => B.isPlay({ className, textContent, innerHTML, dataset });
  assert.equal(b("btn-common-play-game-lg game-play-button-lg"), true);
  assert.equal(b("btn-primary", "", "", { testid: "play-button" }), true);
  assert.equal(b("btn-common-play-game-lg", "250", '<span class="icon-robux-white"></span>250'), false);
  assert.equal(b("PurchaseButton btn-play-access", "Buy Access"), false);
  assert.equal(b("btn-primary", "Join waitlist"), false);
});

test("the store: one request at a time, one shared wait, friends survive a failed answer", async () => {
  fakeChrome(); fakePage("https://www.roblox.com/games/5/x");
  const S = await load(null, { code: `import * as net from "./core/net"; export { ServerStore } from "./features/servers/game/store.shared"; export const ApiError = net.ApiError;` });
  const store = new S.ServerStore(5), ctx = { undo() {} };
  let told = 0; store.on(ctx, () => told++);
  let release; const first = store.alone(() => new Promise((r) => { release = r; }));
  assert.equal(await store.alone(async () => { throw new Error("must not run"); }), false);
  release(); assert.equal(await first, true); assert.equal(store.busy, false); assert.ok(told >= 2);
  await assert.rejects(store.limited(Promise.reject(new S.ApiError(429, "", 7))));
  assert.ok(store.wait > 5 && store.wait <= 7, `waits ${store.wait}`);
  await assert.rejects(store.limited(Promise.reject(new S.ApiError(500, "", null))));
  store.friends = [{ ...srv("f", 2), friends: [{ id: 1, name: "a" }] }];
  await assert.rejects(store.loadFriends(ctx)); // the request layer refuses: nobody is signed in
  assert.equal(store.friends.length, 1);
});

test("the wait is over for everybody at once, whoever sees it first", async () => {
  fakeChrome(); fakePage("https://www.roblox.com/games/5/x");
  const S = await load(null, { code: `import * as net from "./core/net"; export { ServerStore } from "./features/servers/game/store.shared"; export const ApiError = net.ApiError;` });
  const store = new S.ServerStore(5), real = Date.now, timers = new Set(), locked = {};
  const ctx = { undo() {}, every(_, run) { timers.add(run); return () => timers.delete(run); } };
  let now = real();
  Date.now = () => now;
  try {
    for (const who of ["list", "menu"]) store.watch(ctx, () => { locked[who] = store.wait > 0; });
    await assert.rejects(store.limited(Promise.reject(new S.ApiError(429, "", 4))));
    assert.deepEqual([locked, timers.size], [{ list: true, menu: true }, 2]);
    const [first] = timers;
    now += 1000; first(); assert.deepEqual([locked, timers.size], [{ list: true, menu: true }, 2]);
    now += 3000; first();
    assert.deepEqual(locked, { list: false, menu: false }, "breaks if each one waits for its own next second");
    assert.equal(timers.size, 0, "nobody goes on counting");
  } finally { Date.now = real; }
});
test("a server that is in two lists: the newest answer wins, whichever list it is", () => {
  const playing = (lists) => P.everything(lists).map((s) => s.playing);
  assert.deepEqual(playing({ Asc: page([srv("a", 7)], null, 2000), Desc: page([srv("a", 3)]) }), [7], "Asc was read last");
  assert.deepEqual(playing({ Asc: page([srv("a", 7)]), Desc: page([srv("a", 3)], null, 2000) }), [3]);
  assert.equal(P.merged(page([srv("a", 9)], null, 2000), page([srv("a", 10)]))[0].playing, 9, "Fullest server takes the newer count too");
});
