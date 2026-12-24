// The worker part, in the real worker shell with a mocked Roblox: the alarm, the checks, clicks on pop-ups, and the DevForum search.
// The two first DevForum tests are ported from test/unit/powersearch.test.mjs with their assertions unchanged (its display rules belong to Power Search).
import assert from "node:assert/strict";
import t from "node:test";
import { event, fakeChrome, fakeRoblox, later, load, startWorker } from "../kit.mjs";

const R = await load("features/discover-chat/search/devforum.ts");
const D = { devforumUrl: R.searchUrl, devforumQueryOk: R.queryOk, DEVFORUM_HOST: "https://devforum.roblox.com", trimDevforum: R.readDevforum, categoryNames: R.categoryNames };
t("DevForum: the route accepts one query shape and builds one URL", () => {
  assert.equal(D.devforumUrl("data store"), "https://devforum.roblox.com/search.json?q=data%20store");
  assert.equal(D.devforumUrl("  a&b=c #bug-reports "), "https://devforum.roblox.com/search.json?q=a%26b%3Dc%20%23bug-reports");
  for (const ok of ["ab", "data store limits", "datastore #bug-reports", "x".repeat(100)]) assert.ok(D.devforumQueryOk(ok), ok);
  for (const bad of ["", " ", "a", "  a ", "x".repeat(101), "a\nb", "a\u0000b", 5, null, undefined, { q: "ab" }, ["ab"]]) assert.ok(!D.devforumQueryOk(bad), String(bad));
  assert.ok(D.devforumUrl("anything").startsWith(D.DEVFORUM_HOST + "/search.json?q="));
  assert.ok(!/[?&]q=[^&]*[&#]/.test(D.devforumUrl("a&b#c")), "typed characters cannot add parameters or a fragment");
});
const topic = (o) => ({ id: 100, title: "DataStore limits", slug: "datastore-limits", category_id: 7, reply_count: 3, last_posted_at: "2026-12-14T12:00:00Z", has_accepted_answer: false, ...o });
t("DevForum: trimming the Discourse answer", () => {
  const raw = { topics: [...Array.from({ length: 30 }, (_, i) => topic({ id: 100 + i, title: `T${i}`, extra: "x".repeat(5000) })), { id: 0, title: "bad" }, { id: 5 }], posts: [{ topic_id: 100, blurb: "first", x: 1 }, { topic_id: 100, blurb: "second post of the same topic" }, { topic_id: 999, blurb: "not a listed topic" }, { topic_id: 101, blurb: "b".repeat(1000) }],
    categories: [{ id: 7, name: "Help and Feedback" }, { id: 8, name: "Unused" }], users: [{ id: 1 }], tags: ["a"] };
  const t2 = D.trimDevforum(raw);
  assert.ok(t2.topics.length > 1 && t2.topics.length < 30, "some, not all"); assert.deepEqual(t2.topics.map((x) => x.id), t2.topics.map((_, i) => 100 + i), "the best ones, in the forum's order"); assert.deepEqual(Object.keys(t2.topics[0]).sort(), ["category_id", "has_accepted_answer", "id", "last_posted_at", "reply_count", "slug", "title"]);
  assert.deepEqual(t2.posts.map((p) => p.topic_id), [100, 101]); assert.equal(t2.posts[0].blurb, "first"); assert.ok(t2.posts[1].blurb.length > 0 && t2.posts[1].blurb.length < 1000, "a snippet, not the whole post");
  assert.deepEqual(t2.categories, [{ id: 7, name: "Help and Feedback" }]);
  assert.deepEqual(Object.keys(t2).sort(), ["categories", "posts", "topics"], "users, tags and the rest are not forwarded");
  // the real search answer has an empty category list: names come from categories.json (sub-categories included)
  const names = D.categoryNames({ category_list: { categories: [{ id: 7, name: "Help and Feedback", subcategory_list: [{ id: 74, name: "Resources" }, { id: 0, name: "bad" }] }, { id: 9, name: "Bug Reports" }, { id: "x", name: "bad" }] } });
  assert.deepEqual(names, [{ id: 7, name: "Help and Feedback" }, { id: 74, name: "Resources" }, { id: 9, name: "Bug Reports" }]);
  assert.deepEqual(D.categoryNames({}), []); assert.deepEqual(D.categoryNames(null), []);
  const viaNames = D.trimDevforum({ topics: [topic({ id: 1, category_id: 74 })], posts: [], categories: [] }, names);
  assert.deepEqual(viaNames.categories, [{ id: 74, name: "Resources" }], "only the categories the topics use, from categories.json");
  assert.equal(D.trimDevforum({ topics: [topic({ id: 1, category_id: 7 })], categories: [{ id: 7, name: "From search" }] }, names).categories[0].name, "From search", "the search answer's own name wins, one entry per id");
  
});
t("DevForum: an answer that is no search answer is an error, nothing found is not", () => {
  for (const bad of [null, "x", {}, { topics: "x" }, { errors: ["no"] }]) assert.equal(R.readDevforum(bad), null);
  assert.deepEqual(R.readDevforum({ posts: [], grouped_search_result: {} }), { topics: [], posts: [], categories: [] });
});

const CODE = `export { worker } from "./features/discover-chat/worker"; export { friendRider } from "./features/discover-chat/notify/rider";`;
const world = { count: 0, dev: () => ({ json: { topics: [topic({ id: 1 })], posts: [] } }) };
const answer = (q) => {
  const u = new URL(q.url);
  if (u.hostname === "devforum.roblox.com") return u.pathname === "/search.json" ? world.dev(q) : { json: { category_list: { categories: [{ id: 7, name: "Help" }] } } };
  if (u.pathname === "/v1/users/authenticated") return { json: { id: 42 } };
  if (u.pathname === "/v1/messages/unread/count") return { json: { count: world.count } };
  if (u.pathname === "/v1/messages") return { json: { collection: Array.from({ length: world.count }, (_, i) => ({ id: i + 1, isRead: false, subject: "Hi", body: "Text", created: new Date().toISOString(), sender: { id: 9, name: "ann", displayName: "Ann" } })) } };
  return { status: 404 };
};
async function start(settings) {
  const c = fakeChrome({ local: settings }), made = [], cleared = [];
  c.alarms.create = async (name, o) => void c.alarms.list.set(name, { name, ...o });
  c.notifications = { onClicked: event(), create: async (id, o) => void made.push({ id, ...o }), clear: async (id) => void cleared.push(id) };
  const asked = fakeRoblox(answer), w = await startWorker(CODE);
  return { c, w, asked, made, cleared };
}

t("the alarm is there only while a check is on, and the check runs from it", async () => {
  const { c, w, asked, made } = await start({});
  const { worker } = w.mod, get = (on) => ({ get: (id) => on[id] ?? (id === "streamer.preset" ? "off" : false) });
  await worker.settings(get({})); assert.equal(c.alarms.list.has("rx-notify"), false);
  await worker.settings(get({ "notify.messages": true })); assert.equal(c.alarms.list.get("rx-notify").periodInMinutes, 5);
  await worker.settings(get({ "notify.friends": true })); assert.equal(c.alarms.list.has("rx-notify"), false, "friends ride on the presence check");
  await worker.alarms["rx-notify"](); assert.equal(asked.length, 0, "all off: no request");
  assert.equal(made.length, 0);
});
t("the alarm asks Roblox who is signed in, notes what is there, and shows only what is new", async () => {
  const { c, w, asked, made } = await start({ "roxtra.settings": { "notify.messages": true } }), run = w.mod.worker.alarms["rx-notify"];
  world.count = 1; await run();
  assert.deepEqual([made.length, c.storage.local.data["rx.nt.msg@42"].ready, asked.every((q) => q.method === "GET")], [0, true, true]);
  world.count = 2; c.storage.local.data["rx.nt.meta"].lastMsgs -= 600_000; await run();
  assert.equal(made.length, 1); assert.match(made[0].title + made[0].message, /Ann/);
});
t("another login is tried during a check and the old one is back at once: nothing saved, no pause", async () => { // breaks if the checks do not hear of the accounts area's swaps
  const { c, w, made } = await start({ "roxtra.settings": { "notify.messages": true } }), run = w.mod.worker.alarms["rx-notify"], d = c.storage.local.data; let turn = 0, expired = false;
  Object.assign(w.api.login, { mark: async () => "mine", revision: () => turn });
  world.count = 1; await run(); const was = JSON.stringify(d["rx.nt.msg@42"]);
  fakeRoblox((q) => { if (!q.url.includes("/unread/count")) return answer(q); turn += 2; return expired ? { status: 401 } : answer(q); });
  for (expired of [false, true]) {
    world.count = 3; d["rx.nt.meta"].lastMsgs -= 600_000; const before = turn; await run();
    assert.ok(turn > before, "asked"); assert.equal(JSON.stringify(d["rx.nt.msg@42"]), was); assert.equal(made.length, 0); assert.deepEqual([d["rx.nt.meta"].backoffUntil, d["rx.nt.meta"].pause ?? {}], [0, {}]);
  }
});
t("item alerts: no alarm while nothing is watched, none for another account's list, one check while the account is unknown", async () => {
  const { c, w } = await start({ "roxtra.settings": { "notify.items": true }, "rx.nt.items@7": [{ id: 5, type: "Asset", name: "Theirs", target: null, added: 1 }] }), { worker } = w.mod, on = () => c.alarms.list.has("rx-notify");
  w.api.login.mark = async () => "mock-login";
  await worker.changed.run([]); assert.equal(on(), true, "nobody knows the account yet: one check finds out");
  await worker.alarms["rx-notify"](); assert.equal(on(), false, "account 42 watches nothing");
  c.storage.local.data["rx.nt.items@42"] = [{ id: 6, type: "Asset", name: "Mine", target: null, added: 1 }]; await worker.changed.run([]); assert.equal(on(), true);
  delete c.storage.local.data["rx.nt.items@42"]; await worker.changed.run([]); assert.equal(on(), false);
  c.storage.local.data["rx.nt.creators@42"] = [{ id: 8, type: "User", name: "Maker", added: 1 }]; await worker.changed.run([]); assert.equal(on(), true, "a watched creator is enough");
  assert.ok(worker.changed.keys.includes("rx.nt.items") && worker.changed.keys.includes("rx.nt.creators"));
});
t("friends: chosen and pinned ones are asked about, and who starts a game is logged and shown", async () => {
  const { c, w, made } = await start({ "rx.nt.friends@42": [5], "roxtra.friends.pins@42": [6] }), rider = w.mod.friendRider(() => async () => ({ data: [{ id: 5, name: "ann", displayName: "Ann" }] }));
  const get = (id) => ({ "notify.friends": true, "notify.friendsPinned": true, "notify.friendEvents": "game", "streamer.preset": "off" })[id] ?? false, ids = await rider.ids(42, get);
  assert.deepEqual([ids, rider.wants(get), rider.wants(() => false), [...rider.keys]], [[5, 6], true, false, ["rx.nt.friends", "roxtra.friends.pins"]]);
  const seen = (type, now) => rider.handle({ answer: { userPresences: [{ userId: 5, userPresenceType: type, rootPlaceId: 9, placeId: 9, lastLocation: "Doors" }] }, ids, uid: 42, now, get });
  const now = Date.now(); await seen(0, now); assert.equal(made.length, 0); await seen(2, now + 60_000);
  assert.equal(made.length, 1); assert.match(made[0].title + made[0].message, /Ann.*Doors/); assert.equal(c.storage.local.data["rx.nt.log@42"].length, 1);
});
t("friends are connected: with both real workers a pinned friend starts the shared presence check, and nothing of 0.8.0's own alarm", async () => {
  const { c } = await start({ "roxtra.settings": { "notify.friends": true, "notify.friendsPinned": true } });
  const w = await startWorker(`import { worker as mine } from "./features/discover-chat/worker"; import { worker as servers } from "./features/servers/worker"; export const worker = [mine, servers];`);
  w.api.login.mark = async () => "mock-login";
  assert.equal(await globalThis.__rxPlaytime.runTick({ now: Date.now() }), "off", "nobody chosen");
  assert.equal(c.alarms.list.has("rx-playtime"), false);
  await w.as((api) => api.updateFor(42, ["roxtra.friends.pins"], () => ({ "roxtra.friends.pins": [6] }))); await later(50);
  assert.deepEqual([c.alarms.list.has("rx-playtime"), c.alarms.list.has("rx-notify")], [true, false]);
});
t("a click on our pop-up opens its page, a click on another one does nothing", async () => {
  const { c, cleared } = await start({}), { noteId } = await load("features/discover-chat/notify/model.ts");
  c.notifications.onClicked.fire("somebody-else:1"); assert.deepEqual(c.tabs.opened, []);
  const id = noteId("t", 5, 1); c.notifications.onClicked.fire(id); await later();
  assert.deepEqual([c.tabs.opened, cleared], [["https://www.roblox.com/trades"], [id]]);
});
t("DevForum search: no cookies, one host, refused senders and texts, errors as a sentence", async () => {
  const { w, asked } = await start({}), M = "rx-devforum-search";
  const ok = await w.send(M, "data store"); assert.equal(ok.ok, true); assert.deepEqual(ok.value?.categories ?? ok.data?.categories, [{ id: 7, name: "Help" }]);
  assert.ok(asked.length && asked.every((q) => q.credentials === "omit" && q.url.startsWith("https://devforum.roblox.com/")));
  const before = asked.length;
  assert.notEqual((await w.send(M, "a"))?.ok, true); assert.notEqual((await w.send(M, "data", { id: "other", url: "https://evil.example/" }))?.ok, true);
  assert.equal(asked.length, before, "refused before any request");
  const said = async (dev) => { world.dev = dev; const r = await w.send(M, "data"); assert.equal(r.ok, false); return r.error; };
  assert.match(await said(() => ({ status: 429 })), /slow down/i, "catalog-buying/search/sources.ts looks for these words");
  const odd = await said(() => ({ json: { errors: [] } })), big = await said(() => ({ text: JSON.stringify({ topics: [], x: "x".repeat(12_000_000) }) }));
  for (const s of [odd, big]) { assert.match(s, /DevForum/); assert.doesNotMatch(s, /slow down/i); } assert.notEqual(big, odd, "too big has its own sentence");
});
