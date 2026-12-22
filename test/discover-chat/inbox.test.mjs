// New-message notifications: when to read the inbox and what is new. Ported from test/unit/msgnotify.test.mjs with its assertions unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = { ...await load("features/discover-chat/notify/inbox.ts") };

test("inbox rules (ported)", async () => {

assert.equal(m.plainText("Hi<br/>there &amp; <b>you</b> &#39;x&#39; &#x41; &bogus;"), "Hi there & you 'x' A &bogus;");
assert.equal(m.plainText("a".repeat(300), 10), "aaaaaaaaa…");
assert.equal(m.plainText(null), "");
assert.equal(m.parseInbox({}), null);
const box = m.parseInbox({ collection: [{ id: 3, subject: "S", body: "B", isRead: true, sender: { id: 2, name: "n", displayName: "D" } }, { id: "x" }, { id: 4, isSystemMessage: true, subject: "Your trade", sender: { id: 1 } }] });
assert.deepEqual(box.map((x) => x.id), [3, 4]);
assert.equal(m.isTradeSystem(box[1]), true);
assert.equal(m.isTradeSystem({ ...box[1], senderId: 5 }), false);

const st = { ...m.EMPTY_MSG };
assert.equal(m.needsInbox(st, 0, 1), true, "no baseline yet");
const ready = { ready: true, count: 2, seen: [], wake: 0 };
assert.equal(m.needsInbox(ready, 0, 1), false);
assert.equal(m.needsInbox(ready, 2, 1), false);
assert.equal(m.needsInbox(ready, 3, 1), true);
assert.equal(m.needsInbox(ready, 2, 6), true, "safety pass every 6th wake while unread");

const first = m.newMessages(st, box, true);
assert.deepEqual([first.fresh.length, first.seen], [0, [3, 4]], "baseline: nothing announced");
const unread = { id: 9, subject: "Hey", body: "yo", senderId: 2, sender: "n", display: "D", isRead: false, isSystem: false };
const next = m.newMessages({ ready: true, count: 0, seen: first.seen, wake: 1 }, [unread, ...box], true);
assert.deepEqual(next.fresh.map((x) => x.id), [9]);
assert.deepEqual(next.seen, [9, 3, 4]);
assert.equal(m.newMessages({ ...st, ready: true, seen: Array.from({ length: 300 }, (_, i) => i + 100) }, [unread], false).seen.length, m.MAX_SEEN_MSG);
const note = m.messageNote(unread, 5);
assert.deepEqual(note, { id: "rxn:pm:9:5", title: "Message from D (@n)", message: "Hey - yo" });
assert.equal(m.messageNote({ ...unread, isSystem: true }, 5).title, "Message from Roblox");
});

test("a stored state that can't be read is a new silent baseline", () => {
  const s = m.readMsgState({ ready: "yes", seen: "x" });
  assert.deepEqual(s, m.EMPTY_MSG);
  assert.deepEqual(m.readMsgState({ ready: true, count: 2, seen: [4, "x", 5], wake: 3 }), { ready: true, count: 2, seen: [4, 5], wake: 3 });
});
