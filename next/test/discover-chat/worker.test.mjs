// The worker part, in the real worker shell with a mocked Roblox: the alarm, the checks, clicks on pop-ups, and the DevForum search.
// The two first DevForum tests are ported from test/unit/powersearch.test.mjs with their assertions unchanged (its display rules belong to Power Search).
import assert from "node:assert/strict";
import t from "node:test";
import { event, fakeChrome, fakeRoblox, later, load, startWorker } from "../kit.mjs";

const R = await load("features/discover-chat/search/devforum.ts");
const D = { devforumUrl: R.searchUrl, devforumQueryOk: R.queryOk, DEVFORUM_HOST: "https://devforum.roblox.com", trimDevforum: R.readDevforum, DEVFORUM_MAX_TOPICS: 12, categoryNames: R.categoryNames };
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
  assert.equal(t2.topics.length, D.DEVFORUM_MAX_TOPICS); assert.deepEqual(Object.keys(t2.topics[0]).sort(), ["category_id", "has_accepted_answer", "id", "last_posted_at", "reply_count", "slug", "title"]);
  assert.deepEqual(t2.posts.map((p) => p.topic_id), [100, 101]); assert.equal(t2.posts[0].blurb, "first"); assert.equal(t2.posts[1].blurb.length, 240);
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

const CODE = `export { worker } from "./features/discover-chat/worker";`;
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
  world.dev = () => ({ status: 429 }); assert.match(JSON.stringify(await w.send(M, "data")), /slow down/);
  world.dev = () => ({ json: { errors: [] } }); assert.match(JSON.stringify(await w.send(M, "data")), /not answer as expected/);
  world.dev = () => ({ text: "x".repeat(2_100_000) }); assert.match(JSON.stringify(await w.send(M, "data")), /too big/);
});
