// Chat "Mark all as read" (src/shared/chatread.ts): page reading, paging stop rules, batched mark bodies. No network.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: [process.env.CR_SRC ?? "src/shared/chatread.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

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
console.log("chatread: ok");
