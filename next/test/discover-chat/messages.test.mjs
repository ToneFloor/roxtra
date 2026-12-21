// Messages view: routes, reading a page, what each action sends. Ported from test/unit/messages.test.mjs with its assertions unchanged.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = { ...await load("features/discover-chat/messages/plain.ts"), ...await load("features/discover-chat/messages/model.ts") };
m.bodyText = m.plainText;
test("messages rules (ported)", async () => {

assert.deepEqual(m.parseRoute("#!/sent?page=3"), { tab: "sent", page: 3 });
assert.deepEqual(m.parseRoute("#!/notifications"), { tab: "news", page: 1 }, "RoGold alias");
assert.deepEqual(m.parseRoute("#!/bogus?page=-2"), { tab: "inbox", page: 1 });
assert.deepEqual(m.parseRoute(""), { tab: "inbox", page: 1 });
assert.equal(m.routeHash({ tab: "archive", page: 2 }), "#!/archive?page=2");
assert.equal(m.routeHash({ tab: "inbox", page: 1 }), "#!/inbox");
assert.equal(m.listUrl({ tab: "inbox", page: 1 }), "https://privatemessages.roblox.com/v1/messages?messageTab=Inbox&pageNumber=0&pageSize=20");
assert.equal(m.listUrl({ tab: "archive", page: 3 }), "https://privatemessages.roblox.com/v1/messages?messageTab=Archive&pageNumber=2&pageSize=20");
assert.equal(m.listUrl({ tab: "news", page: 5 }), "https://privatemessages.roblox.com/v1/announcements");

assert.equal(m.bodyText("Hi<br/>there &amp; <b>you</b>\r\n\r\n\r\nbye &#x41;"), "Hi\nthere & you\n\nbye A");
assert.equal(m.bodyText("<script>x</script>ok"), "xok", "tags never survive (text only)");
assert.equal(m.snippet("a  b\nc"), "a b c");

assert.equal(m.parsePage({}, "inbox"), null);
const pg = m.parsePage({ totalPages: 4, collection: [
  { id: 1, subject: "Hello", body: "B", isRead: false, sender: { id: 7, name: "ann", displayName: "Ann" }, recipient: { id: 9, name: "me" }, created: "2026-12-01T10:00:00Z" },
  { id: "x" }, { id: 2, subject: "", body: "", isRead: true, isSystemMessage: true, sender: null }] }, "inbox");
assert.deepEqual(pg.entries.map((e) => e.id), [1, 2]);
assert.equal(pg.totalPages, 4);
assert.equal(pg.entries[0].from.display, "Ann");
assert.equal(pg.entries[0].to.display, "me", "display falls back to the name");
assert.equal(pg.entries[1].subject, "(no subject)");
assert.equal(pg.entries[1].from, null);
assert.equal(m.parsePage({ collection: [{ id: 5, isRead: false }] }, "sent").entries[0].isRead, true, "sent rows never show unread");
assert.equal(m.parsePage({ collection: [], totalPages: 0 }, "inbox").totalPages, 1);
assert.equal(m.parsePage({ collection: [] , totalPages: 9 }, "news").totalPages, 1);

assert.deepEqual(m.actionsFor("inbox"), ["read", "unread", "archive"]);
assert.deepEqual(m.actionsFor("archive"), ["read", "unread", "unarchive"]);
assert.deepEqual(m.actionsFor("sent"), []);
assert.deepEqual(m.actionsFor("news"), []);
assert.deepEqual(m.targets("read", pg.entries).map((e) => e.id), [1]);
assert.deepEqual(m.targets("unread", pg.entries).map((e) => e.id), [2]);
assert.equal(m.targets("archive", pg.entries).length, 2);

const w = m.writes("read", Array.from({ length: 45 }, (_, i) => i + 1));
assert.deepEqual(w.map((x) => x.body.messageIds.length), [20, 20, 5]);
assert.equal(w[0].url, "https://privatemessages.roblox.com/v1/messages/mark-read");
assert.equal(m.writes("unread", [1])[0].url, "https://privatemessages.roblox.com/v1/messages/mark-unread");
assert.equal(m.writes("unarchive", [1])[0].url, "https://privatemessages.roblox.com/v1/messages/unarchive");
assert.deepEqual(m.succeeded([1, 2, 3], { failedMessages: [{ messageId: 2, errorMessage: "x" }] }), [1, 3]);
assert.deepEqual(m.succeeded([1, 2], {}), [1, 2], "empty answer: nothing failed");
assert.equal(m.succeeded([1], { failedMessages: "?" }), null);
assert.equal(m.succeeded([1], null), null);
assert.equal(m.succeeded([1], { failedMessages: [{}] }), null);

assert.deepEqual(m.applyAction(pg.entries, "read", [1]).map((e) => e.isRead), [true, true]);
assert.deepEqual(m.applyAction(pg.entries, "unread", [2]).map((e) => e.isRead), [false, false]);
assert.deepEqual(m.applyAction(pg.entries, "archive", [1]).map((e) => e.id), [2]);
const ct = m.confirmText("archive", pg.entries);
assert.equal(ct.title, "Archive 2 messages?");
assert.deepEqual(ct.lines, ["Hello (Ann)", "(no subject) (Roblox)"]);
assert.equal(m.confirmText("read", [pg.entries[0]]).title, "Mark 1 message as read?");
});

const ids = Array.from({ length: 45 }, (_, i) => i + 1);
const run = async (answer) => { const sent = []; const r = await m.runAction("archive", ids, async (w) => { sent.push(w.body.messageIds); const a = answer(sent.length, w.body.messageIds); if (a instanceof Error) throw a; return a; }, (e) => e.message === "timeout"); return { ...r, sent: sent.length }; };
test("a failed batch stops the rest, and only what Roblox took counts", async () => {
  const r = await run((n, b) => n === 2 ? { failedMessages: [{ messageId: b[0] }] } : {});
  assert.deepEqual([r.done.length, r.failed, r.end, r.sent], [39, 6, "partly", 2]);
  assert.ok(!r.done.includes(21));
  assert.match(m.outcomeText("archive", r), /^39 of 45 archived\. Roblox refused the rest/);
});
test("refused at once: nothing done", async () => {
  const r = await run(() => new Error("403"));
  assert.deepEqual([r.done, r.end, r.sent], [[], "refused", 1]);
  assert.match(m.outcomeText("archive", r), /Nothing was archived/);
});
test("a timeout or an answer we can't read is never called done or refused, and never sent again", async () => {
  for (const a of [new Error("timeout"), { failedMessages: "?" }, { failedMessages: null }, null, "ok"]) {
    const r = await run(() => a);
    assert.deepEqual([r.done, r.end, r.sent], [[], "unknown", 1]);
    assert.match(m.outcomeText("archive", r), /may have worked/);
  }
});
test("all taken", async () => { const r = await run(() => ({})); assert.deepEqual([r.done.length, r.failed, r.end, r.sent], [45, 0, "done", 3]); assert.equal(m.outcomeText("read", r), "45 messages marked read"); });
