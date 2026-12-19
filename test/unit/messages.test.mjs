// Clean messages view (shared/messages.ts): routes, list parsing, body text, which writes a tab offers, batching, result reading, confirm text.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/messages.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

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
console.log("messages.test.mjs ok");
