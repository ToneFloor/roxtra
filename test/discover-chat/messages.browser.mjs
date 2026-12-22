// The messages view and the chat's "Mark all as read". See world.mjs for how to run it.
// Breaks if: reading sends anything, an action goes out without the confirm or by a script's click, ids are sent that were not ticked, a message's
// HTML is drawn, two inboxes or none are on screen, or the chat button marks more than what is unread or can't be stopped.
import { answer, doc, run, shown as whole, until } from "./world.mjs";

const msg = (id, subject, isRead) => ({ id, subject, body: `Body of ${subject}<br><img src=x onerror="window.hacked=1">second line`, isRead, isSystemMessage: false, sender: { id: 20 + id, name: `user${id}`, displayName: `User ${id}` }, recipient: { id: 10, name: "me", displayName: "Me" }, created: `2026-12-0${id}T10:00:00Z` });
const inbox = { collection: [msg(1, "Hello there", false), msg(2, "Trade offer", true), msg(3, "Group shout", false)], totalPages: 1 };
const chat = `<div id="chat-container" style="position:fixed;right:0;bottom:0;width:360px"><div class="min-height-[48px]" style="display:flex;height:48px;background:#333" onclick="window.toggled=(window.toggled||0)+1"><div><span class="text-title-medium">Chat</span><span class="foundation-web-badge">25</span></div><button>x</button></div></div>`;

await run("messages", {}, async (b, check, step) => {
  const sent = [], ids = Array.from({ length: 25 }, (_, i) => `c${i}`), marked = [];
  let let20 = () => {}; const held = new Promise((r) => { let20 = r; }); // the first 20 chats: Roblox answers when the script says so
  let broken = false, wait = 0;
  const page = await b.page("/my/messages", doc(`<main><div class="private-message-page" style="max-width:1000px;margin:0 auto"><h1 style="margin:0;font-size:28px;line-height:34px">Messages</h1><div id="own">Roblox's own messages</div></div></main>${chat}`), {
    "https://privatemessages.roblox.com/v1/messages?*": async (q) => await new Promise((r) => setTimeout(r, wait)) || broken ? { status: 500, json: {} } : ({ json: q.url().includes("Archive") ? { collection: [], totalPages: 0 } : inbox }), "https://privatemessages.roblox.com/v1/announcements": { collection: [] },
    "https://privatemessages.roblox.com/v1/messages/*": (q) => { sent.push([new URL(q.url()).pathname.split("/").pop(), q.postDataJSON().messageIds]); return { json: { failedMessages: [] } }; },
    "https://users.roblox.com/v1/users/authenticated": { id: 10 }, "https://thumbnails.roblox.com/*": { data: [] },
    "https://apis.roblox.com/platform-chat-api/v1/get-conversation-metadata": { global_unread_message_count: 25 },
    "https://apis.roblox.com/platform-chat-api/v1/get-user-conversations*": (q) => { const second = q.url().includes("cursor=two"); return { json: { conversations: ids.slice(second ? 20 : 0, second ? 25 : 20).map((id) => ({ id, unread_message_count: 1 })), next_cursor: second ? "" : "two" } }; },
    "https://apis.roblox.com/platform-chat-api/v1/mark-conversations": async (q) => { marked.push(q.postDataJSON().conversation_ids); if (marked.length === 1) await held; return { json: {} }; },
  });
  const first = page.getByRole("button", { name: /Hello there/ }), ask = page.getByRole("alertdialog"), read = page.getByRole("button", { name: "Mark read (1)" }), last = (what) => JSON.stringify(sent.at(-1)) === JSON.stringify(what);
  const tick = async (subject) => { const t = page.getByRole("checkbox", { name: `Tick ${subject}` }); await whole(t); await t.check(); }; // new rows fade in, and the kit ignores a press on something half visible
  /** Which inboxes a user sees now, by their title and their list. */
  const inboxes = async () => (await Promise.all([["ours", page.getByRole("heading", { level: 2, name: "Messages", exact: true })], ["our list", page.getByRole("tab", { name: "Inbox" })], ["roblox", page.getByRole("heading", { level: 1 })], ["roblox list", page.locator("#own")]].map(async ([n, at]) => await at.isVisible() ? n : ""))).filter(Boolean).join();
  const OURS = "ours,our list", THEIRS = "roblox,roblox list", press = (name) => page.getByRole("button", { name, exact: true }).click(), sees = (what, want) => until(`${what}: ${want}`, async () => await inboxes() === want).then(() => check(what, true));
  await step("reading", async () => {
    await first.click(); await page.getByRole("heading", { name: "Hello there" }).waitFor();
    check("the text is text, never HTML", await page.evaluate(() => window.hacked) === undefined && await page.getByText("second line").first().isVisible());
    check("reading sends nothing and there are no action buttons by default", sent.length === 0 && await page.getByRole("button", { name: "Archive" }).count() === 0, sent);
    await sees("our list has drawn: only our inbox", OURS); check("Roblox's is hidden, not taken out", await page.locator("#own").count() === 1);
  });

  await b.set({ "messages.actions": true });
  await step("ticking and Cancel", async () => {
    await tick("Hello there"); await tick("Trade offer");
    const open = await page.locator(".row:not([data-rx-leaving]) [aria-current=true]").evaluateAll((l) => l.map((e) => e.getAttribute("aria-label"))), box = await page.getByRole("checkbox", { name: "Tick Hello there" }).boundingBox();
    check("only the message is marked as open, and its tick box is small", open.join() === "Unread. User 1: Hello there" && box.width < 40, [open, box]);
    await read.waitFor(); await read.evaluate((e) => e.click()); await page.waitForTimeout(300); check("a script's click does nothing", await page.getByRole("dialog").count() + await ask.count() === 0);
    await read.click(); await answer(ask, "Cancel"); check("Cancel sends nothing", sent.length === 0, sent);
    const names = await page.getByRole("button", { name: /^Mark read/ }).evaluateAll((l) => l.filter((e) => !e.closest("[data-rx-leaving]")).map((e) => e.textContent));
    check("no action twice for the ticked: only the open message has one without a number", names.sort().join() === "Mark read,Mark read (1)", names);
  });
  await step("mark read", async () => {
    await tick("Hello there"); await tick("Trade offer");
    await read.click(); await answer(ask, "Mark read");
    await until("sent", () => sent.length === 1); check("only the unread ticked one", last(["mark-read", [1]]), sent);
    await page.getByRole("button", { name: "Archive (1)" }).waitFor(); check("done ones lose their tick", true);
  });
  await step("archive", async () => {
    const before = sent.length; await tick("Hello there"); await tick("Trade offer");
    await page.getByRole("button", { name: "Archive (2)" }).click(); await answer(ask, "Archive");
    await until("archived", () => sent.length === before + 1); check("exactly the ticked ids", last(["archive", [1, 2]]), sent);
    await first.waitFor({ state: "detached" }); check("archived rows leave the list", true);
  });
  await step("folders", async () => { await page.getByRole("tab", { name: "Archive" }).click(); await page.getByText("You have no archived messages.").waitFor(); check("tabs change the address Roblox uses", page.url().includes("#!/archive"), page.url()); });
  await step("one inbox at a time", async () => {
    await press("Roblox's view"); await sees("Roblox's view: only Roblox's inbox", THEIRS); check("the choice is stored", await page.evaluate(() => localStorage.getItem("rx.msg.folded")) === "1");
    const at = await page.getByRole("button", { name: "ROXTRA's view" }).boundingBox(), h1 = await page.getByRole("heading", { level: 1 }).boundingBox();
    check("the way back stands on the line of Roblox's title", at.y >= h1.y - 2 && at.y + at.height <= h1.y + h1.height + 2 && at.x > h1.x + 300, [at, h1]);
    await page.reload(); await page.getByRole("button", { name: "ROXTRA's view" }).waitFor(); await sees("still so after a reload", THEIRS);
    await press("ROXTRA's view"); await sees("and back", OURS);
    broken = true; await page.getByRole("tab", { name: "Sent" }).click(); await page.getByText("ROXTRA's view could not load.").waitFor(); await sees("a folder that fails to load: Roblox's inbox", THEIRS);
    await page.reload(); await page.getByText("ROXTRA's view could not load.").waitFor(); await sees("a first load that fails: Roblox's inbox", THEIRS);
    broken = false; await press("Try again"); await sees("Try again works", OURS);
    wait = 7000; await page.reload(); await page.getByRole("tab", { name: "Inbox" }).waitFor(); check("while ours loads: never two", await inboxes() === OURS, await inboxes());
    await sees("no answer after 4 s: Roblox's inbox is there too", `${OURS},${THEIRS}`); await sees("and gone when ours has drawn", OURS); wait = 0;
    await b.set({ "messages.view": false }); await sees("switched off: Roblox's inbox", THEIRS); check("and nothing of ours", await page.getByRole("button", { name: "Roblox's view" }).count() === 0);
  });

  // chat
  const all = page.getByRole("button", { name: "Mark all as read" });
  await step("chat: Stop", async () => {
    await all.evaluate((e) => e.click()); await page.waitForTimeout(300); check("a script's click marks nothing", marked.length === 0);
    await all.click(); await until("the first 20 are on their way", () => marked.length === 1);
    await page.getByRole("button", { name: "Looking..." }).click(); let20(); // pressed while Roblox still thinks, however slow this PC is
    await page.getByRole("button", { name: "20 of 25 marked" }).waitFor(); await page.waitForTimeout(800); check("Stop: no second request", marked.length === 1 && marked[0].length === 20, marked);
    check("the chat itself did not open or close", await page.evaluate(() => window.toggled) === undefined);
  });
  let20();
  await step("chat: all", async () => {
    await all.waitFor(); const before = marked.length; await all.click(); await page.getByRole("button", { name: "All read" }).waitFor();
    check("all unread chats, 20 at a time", marked.slice(before).map((m) => m.length).join() === "20,5", marked.map((m) => m.length));
  });
  await step("chat: badges", async () => { await b.set({ "chat.noBadges": true }); await page.locator(".foundation-web-badge").waitFor({ state: "hidden" }); check("badges hidden without a reload", true); });
});
