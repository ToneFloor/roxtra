// The one shared list of servers, which list a quick join may ask for, and the saved view.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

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
  assert.deepEqual([P.noServer("smallest", 3, true), P.noServer("smallest", 3, false)], ["No server with room found. Press again to look further.", "No server with room found"]);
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

test("a play mode takes over a plain click on Play and no other (break: Ctrl+click, Play in browser, a script or the dice starts Roblox)", async (t) => {
  const dom = fakePage("https://www.roblox.com/games/5/x"); fakeChrome(); dom.head.append(dom.el("meta", { name: "user-data" })); globalThis.__joins = []; t.after(() => { delete globalThis.__joins; });
  const m = await load(null, { code: `export { start } from "./features/servers/game/playmode.feature"; export { serverStore } from "./features/servers/game/store.shared";`, stub: {
    "features/servers/launch/launcher": `export const launch = async (target) => { globalThis.__joins.push(await target); return "player"; };`, "features/servers/launch/notice": `export const showLate = () => {}, showLaunch = () => {}, say = () => {};` } });
  let mode = "smallest", click; const ctx = { page: { id: 5 }, signal: new AbortController().signal, get: (id) => id === "servers.joinMode" && mode, undo() {}, each: (_, run) => run({}), on: (_box, _type, run) => { click = run; } };
  m.serverStore(ctx).lists = { Asc: page([srv("a", 1)], null, Date.now()) }; m.start(ctx);
  const taken = (over = {}, className = "btn-common-play-game-lg", within = "") => { let stopped = 0; const b = { className, dataset: {}, textContent: "Play", innerHTML: "Play", matches: (sel) => !!within && sel.includes(within) };
    click({ isTrusted: true, button: 0, target: { closest: () => b }, preventDefault() { stopped++; }, stopImmediatePropagation() { stopped++; }, ...over }); return stopped === 2; };
  for (const over of [{ isTrusted: false }, { button: 1 }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { target: { closest: () => null } }]) assert.equal(taken(over), false, JSON.stringify(over));
  assert.deepEqual([taken({}, "PurchaseButton btn-play"), taken({}, "play", ".rx-qb"), taken({}, "play", ".play-on-web")], [false, false, false]);
  mode = "roblox"; assert.equal(taken(), false, "the rule is read at the press"); mode = "smallest";
  await later(20); assert.deepEqual(globalThis.__joins, []);
  assert.equal(taken(), true); await later(50); assert.deepEqual(globalThis.__joins, [{ kind: "server", placeId: 5, jobId: "a" }]);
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

for (const [answers, names, users] of [["", ["Ann", "Mia"], { json: { data: [{ id: 13, name: "mia", displayName: "Mia" }] } }], [", and that is lost", ["Ann", ""], { status: 400 }]])
  test(`a friend whose name Roblox left out is named by id${answers}: the server shows either way (break: a friend's server without a name, or none)`, async () => {
    fakeChrome(); const dom = fakePage("https://www.roblox.com/games/5/x"); dom.head.append(dom.el("meta", { name: "user-data", "data-userid": "7" }));
    const { ServerStore } = await load("features/servers/game/store.shared.ts"), store = new ServerStore(5);
    const asked = fakeRoblox((q) => q.url.includes("/servers/Friend") ? { json: { data: [{ id: "f1", playing: 2, maxPlayers: 9, players: [{ id: 11, name: "ann", displayName: "Ann" }, { id: 13, name: "", displayName: "" }] }] } }
      : q.url.endsWith("/v1/users") ? users : { json: { id: 7 } });
    await store.loadFriends({ signal: new AbortController().signal });
    assert.deepEqual(store.friends.map((s) => s.friends.map((f) => f.name)), [names]);
    assert.deepEqual(asked.filter((q) => q.url.endsWith("/v1/users")).map((q) => q.body.userIds), [[13]], "only the one without a name");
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
test("the menu's rows can be pressed while a list loads; only a join or Roblox's limit locks them", async () => { // breaks if the press is lost although quickJoin waits for the list
  fakeChrome(); fakePage("https://www.roblox.com/games/5/x");
  const made = globalThis.__rows = [];
  const { toggle, ServerStore } = await load(null, { code: `export { toggle } from "./features/servers/game/menu"; export { ServerStore } from "./features/servers/game/store.shared";`, stub: {
    "ui": `import { h } from "./core"; export const oops = () => {}, button = () => { const b = { el: Object.defineProperty(h("button"), "id", { writable: true }), set(p) { Object.assign(b, p); } }; globalThis.__rows.push(b); return b; };`,
    "ui/flow.shared": "export const swap = async () => {};", "ui/forms.shared": `import { h } from "./core"; export const textField = () => ({ el: h("div"), input: Object.assign(h("input"), { classList: { add() {} } }), set() {} });`,
    "ui/float.shared": "export const openPopover = () => ({ close() {}, closed: new Promise(() => {}) });", "features/servers/launch/join": "" } });
  const store = new ServerStore(5), locked = () => [...new Set(made.map((b) => b.disabled))];
  toggle({ signal: new AbortController().signal, every: () => () => {} }, store, document.body);
  let done; const list = store.alone(() => new Promise((r) => { done = r; }));
  assert.deepEqual([made.length, locked()], [4, [false]]);
  store.joining = Promise.resolve(true); store.tell(); assert.deepEqual(locked(), [true]);
  store.joining = null; done(); await list; assert.deepEqual(locked(), [false]);
  delete globalThis.__rows;
});
/** Play on a game page with a play mode, up to the launcher: `joins` lists what it opened, `told` what the user reads. `list` answers another lookup that is under way (null: it
 *  is lost); `own`: there is none, and it answers Play's, or that of the `dice`. */
async function playing(t, joinMode, own = false) {
  const dom = fakePage("https://www.roblox.com/games/5/x"), joins = globalThis.__joins = [], told = globalThis.__told = [], here = new AbortController();
  fakeChrome(); dom.head.append(dom.el("meta", { name: "user-data" })); t.after(() => { delete globalThis.__joins; delete globalThis.__told; });
  const m = await load(null, { code: `export { start } from "./features/servers/game/playmode.feature"; export { quickJoin, serverStore } from "./features/servers/game/store.shared"; export { playMode } from "./features/servers/public";`, stub: {
    "features/servers/launch/launcher": `export const launch = async (target, o) => { const t = await target; if (!t || !o.may()) return "none"; globalThis.__joins.push(t); return "player"; };`,
    "features/servers/launch/notice": `export const showLate = () => {}, showLaunch = () => {}, say = (text) => { globalThis.__told.push(text); };` } });
  const ctx = { page: { id: 5 }, signal: here.signal, get: (id) => id === "servers.joinMode" && joinMode, undo() {}, each() {} }, store = m.serverStore(ctx);
  m.start(ctx);
  let go, lose; const answer = () => new Promise((r, no) => { go = r; lose = no; });
  if (own) store.load = answer; else void store.alone(answer);
  return { joins, told, store, list: (servers) => { if (!servers) return lose(new Error("lost")); store.lists = { Asc: page(servers, null, Date.now()) }; go(); }, leave: () => here.abort(), play: () => m.playMode.play("kit"),
    dice: () => m.quickJoin(ctx, store, "random", 0, "kit", (text, now) => { if (now === "fails") told.push(text); }) };
}
const turns = async () => { for (let i = 0; i < 20; i++) await new Promise(setImmediate); };

test("Play while the list is still loading joins by the rule, and once, however often it is pressed", async (t) => {
  const { joins, told, store, list, play } = await playing(t, "smallest"), both = [play(), play()];
  await later(20);
  assert.deepEqual([joins, told], [[], ["Looking up servers…"]], "it waits for the list, and says so");
  list([srv("b", 4), srv("a", 1)]);
  assert.deepEqual(await Promise.all(both), ["player", "player"]);
  assert.deepEqual([joins, store.busy, store.joining], [[{ kind: "server", placeId: 5, jobId: "a" }], false, null]);
});

for (const own of [false, true]) test(`the list does not come${own ? ", and Play itself asked for it" : ""}: after 3 seconds Play plays without it, once (break: it waits as long as Roblox does)`, async (t) => {
  const { joins, told, store, list, play } = await playing(t, "smallest", own);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const both = [play(), play()];
  await turns(); assert.deepEqual(told, ["Looking up servers…"]);
  t.mock.timers.tick(2900); await turns(); assert.deepEqual(joins, []);
  t.mock.timers.tick(100); await turns(); assert.deepEqual(joins, [{ kind: "public", placeId: 5 }]);
  assert.deepEqual([await Promise.all(both), store.joining], [["player", "player"], null], "the next press starts anew");
  list([srv("a", 1)]); await turns(); assert.equal(joins.length, 1, "the late answer opens nothing");
});

for (const [then, servers, late] of [["and finds one", [srv("a", 1)]], ["and gets no answer", null], ["for longer than Play waits", [srv("a", 1)], true]]) test(`Play while the dice still looks, ${then}: Play says so and plays, and only one of them opens Roblox`, async (t) => {
  // breaks if Play gets the dice's join: no word, no end after 3 seconds, and nothing at all when that lookup is lost. Or if the dice opens its server as well
  const { joins, told, store, list, play, dice } = await playing(t, "smallest", true);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const first = dice(); await turns(); t.mock.timers.tick(10_000); await turns();
  const both = [play(), play()]; await turns(); assert.deepEqual([joins, told], [[], ["Looking up servers…"]]);
  t.mock.timers.tick(2900); await turns(); assert.deepEqual(joins, []);
  if (late) t.mock.timers.tick(100); else list(servers);
  await turns(); const want = [servers && !late ? { kind: "server", placeId: 5, jobId: "a" } : { kind: "public", placeId: 5 }]; assert.deepEqual([joins, told], [want, ["Looking up servers…"]]);
  if (late) list(servers); await first;
  assert.deepEqual([await Promise.all(both), joins, store.joining], [["player", "player"], want, null]);
});

test("left, or switched off, during the lookup: nothing opens, also not a server from the old list", async (t) => {
  const { joins, store, list, leave, play } = await playing(t, "smallest", true);
  store.lists = { Asc: page([srv("old", 1)], null, Date.now() - P.STALE_MS) };
  const press = play();
  await turns(); leave(); list([srv("new", 1)]);
  assert.deepEqual([await press, joins], ["none", []]);
});

test("a server that is in two lists: the newest answer wins, whichever list it is", () => {
  const playing = (lists) => P.everything(lists).map((s) => s.playing);
  assert.deepEqual(playing({ Asc: page([srv("a", 7)], null, 2000), Desc: page([srv("a", 3)]) }), [7], "Asc was read last");
  assert.deepEqual(playing({ Asc: page([srv("a", 7)]), Desc: page([srv("a", 3)], null, 2000) }), [3]);
  assert.equal(P.merged(page([srv("a", 9)], null, 2000), page([srv("a", 10)]))[0].playing, 9, "Fullest server takes the newer count too");
});
