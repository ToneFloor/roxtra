// Chat "Mark all as read": pages, stop rules, batches. Ported from test/unit/chatread.test.mjs with its assertions unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = { ...await load("features/discover-chat/chat/model.ts") };
m.collectUnread = async (page, total) => (await m.findUnread(page, total)).ids;
test("chat rules (ported)", async () => {

assert.equal(m.listUrl(null), "https://apis.roblox.com/platform-chat-api/v1/get-user-conversations?include_user_data=true&pageSize=20");
assert.equal(m.listUrl("a b/c"), "https://apis.roblox.com/platform-chat-api/v1/get-user-conversations?include_user_data=true&cursor=a%20b%2Fc&pageSize=20");
assert.equal(m.markUrl, "https://apis.roblox.com/platform-chat-api/v1/mark-conversations");
assert.equal(m.metaUrl, "https://apis.roblox.com/platform-chat-api/v1/get-conversation-metadata");

const conv = (id, n) => ({ id, type: "one_to_one", name: "", participant_user_ids: [1, 2], unread_message_count: n, updated_at: "2026-12-17T00:00:00Z" });
let p = m.readPage({ conversations: [conv("a", 2), conv("b", 0), conv("c", 1), { id: null, unread_message_count: 3 }, { id: "d" }, null, conv("", 4)], next_cursor: "n1" });
assert.deepEqual([...p.unread], [["a", 2], ["c", 1]]);
assert.equal(p.next, "n1");
assert.equal(m.readPage({ conversations: [], next_cursor: "" }).next, null, "empty cursor = last page (what Roblox's chat checks)");
assert.equal(m.readPage(null).unread.size, 0);
assert.equal(m.readTotal({ global_unread_message_count: 7 }), 7);
assert.equal(m.readTotal({}), null);

// paging: stops once every unread message counted by Roblox is found
const pages = { "": { conversations: [conv("a", 2), conv("b", 0)], next_cursor: "p2" }, p2: { conversations: [conv("c", 1)], next_cursor: "p3" }, p3: { conversations: [conv("z", 9)], next_cursor: "" } };
let calls = [];
const fetchPage = async (c) => { calls.push(c); return pages[c ?? ""]; };
assert.deepEqual(await m.collectUnread(fetchPage, 3), ["a", "c"]);
assert.deepEqual(calls, [null, "p2"], "page 3 not read: the 3 unread messages were already found");
calls = [];
assert.deepEqual(await m.collectUnread(fetchPage, null), ["a", "c", "z"], "unknown total: read to the end");
assert.deepEqual(calls, [null, "p2", "p3"]);
// a repeating cursor or an endless list stops
calls = [];
const loop = async (c) => { calls.push(c); return { conversations: [conv("x" + calls.length, 0)], next_cursor: "same" }; };
await m.collectUnread(loop, 5);
assert.deepEqual(calls, [null, "same"], "repeated cursor stops");
calls = [];
let k = 0;
await m.collectUnread(async (c) => { calls.push(c); return { conversations: [], next_cursor: "c" + ++k }; }, 1);
assert.equal(calls.length, m.MAX_PAGES, "never more than MAX_PAGES pages");

// batching: 20 per call, duplicates removed, order kept
const ids = Array.from({ length: 45 }, (_, i) => "id" + i);
const b = m.markBodies([...ids, "id3"]);
assert.deepEqual(b.map((x) => x.conversation_ids.length), [20, 20, 5]);
assert.deepEqual(b.flatMap((x) => x.conversation_ids), ids);
assert.deepEqual(m.markBodies([]), []);
assert.deepEqual(Object.keys(b[0]), ["conversation_ids"], "body shape Roblox's chat sends");
});

const conv = (id, n = 1) => ({ id, unread_message_count: n });
test("an answer that is no chat list is an error, never 'nothing unread'", async () => {
  await assert.rejects(m.findUnread(async () => ({ error: "x" }), 3), /could not be read/);
  await assert.rejects(m.findUnread(async () => null, null));
});
test("the page limit is reported", async () => {
  let i = 0;
  const r = await m.findUnread(async () => ({ conversations: [conv("a" + ++i)], next_cursor: "c" + i }), null);
  assert.deepEqual([r.ids.length, r.all], [m.MAX_PAGES, false]);
  assert.match(m.markedText({ done: 15, total: 15, end: "all" }, r.all), /only the newest checked/);
  assert.equal((await m.findUnread(async () => ({ conversations: [conv("a")] }), null)).all, true);
});
const ids = Array.from({ length: 60 }, (_, i) => "c" + i);
const run = (o) => { const sent = []; let taken = 0; return m.markAll(ids, { send: async (b) => { if (o.failAt === sent.length + 1) { sent.push(b); throw o.error ?? new Error("500"); } sent.push(b); taken++; }, stop: () => taken === o.stopAfter, pause: async () => {}, mayHaveWorked: (e) => e.message === "timeout" }).then((r) => ({ ...r, sent: sent.length })); };
test("a failure after some batches reports the true number", async () => {
  const r = await run({ failAt: 3 });
  assert.deepEqual([r.done, r.total, r.end, r.sent], [40, 60, "refused", 3]);
  assert.equal(m.markedText(r, true), "40 of 60 marked");
  assert.equal(m.markedText(await run({ failAt: 1 }), true), "Could not mark");
});
test("Stop is asked before every request, also the first", async () => {
  const r = await run({ stopAfter: 1 });
  assert.deepEqual([r.done, r.end, r.sent], [20, "stopped", 1]);
  assert.equal((await run({ stopAfter: 0 })).sent, 0);
});
test("a request that may have worked is not called a failure", async () => {
  const r = await run({ failAt: 2, error: new Error("timeout") });
  assert.deepEqual([r.done, r.end, r.sent], [20, "unknown", 2], "and it is not sent again");
  assert.match(m.markedText(r, true), /check the rest/);
});
test("all done", async () => { const r = await run({}); assert.deepEqual([r.done, r.end, r.sent], [60, "all", 3]); assert.equal(m.markedText(r, true), "All read"); });

test("a page that comes back twice is not the end of the list: never 'All read'", async () => {
  const r = await m.findUnread(async () => ({ conversations: [conv("a", 1)], next_cursor: "same" }), 5);
  assert.deepEqual(r, { ids: ["a"], all: false });
  assert.doesNotMatch(m.markedText({ done: 1, total: 1, end: "all" }, r.all), /All read/);
});
test("stopped while a batch still waited to be sent: stopped, not refused", async () => {
  let stop = false;
  const r = await m.markAll(["a"], { send: async () => { stop = true; throw new Error("cancelled"); }, stop: () => stop, pause: async () => {}, mayHaveWorked: () => false });
  assert.deepEqual([r.done, r.end, m.markedText(r, true)], [0, "stopped", "0 of 1 marked"]);
});
