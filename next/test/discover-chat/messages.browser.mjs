// The messages view and the chat's "Mark all as read". See world.mjs for how to run it.
// Breaks if: reading sends anything, an action goes out without the confirm or by a script's click, ids are sent that were not ticked, a message's
// HTML is drawn, or the chat button marks more than what is unread or can't be stopped.
import { doc, run, shown as whole, until } from "./world.mjs";

const msg = (id, subject, isRead) => ({ id, subject, body: `Body of ${subject}<br><img src=x onerror="window.hacked=1">second line`, isRead, isSystemMessage: false, sender: { id: 20 + id, name: `user${id}`, displayName: `User ${id}` }, recipient: { id: 10, name: "me", displayName: "Me" }, created: `2026-12-0${id}T10:00:00Z` });
const inbox = { collection: [msg(1, "Hello there", false), msg(2, "Trade offer", true), msg(3, "Group shout", false)], totalPages: 1 };
const chat = `<div id="chat-container" style="position:fixed;right:0;bottom:0;width:360px"><div class="min-height-[48px]" style="display:flex;height:48px;background:#333" onclick="window.toggled=(window.toggled||0)+1"><div><span class="text-title-medium">Chat</span><span class="foundation-web-badge">25</span></div><button>x</button></div></div>`;

await run("messages", {}, async (b, check) => {
  const sent = [], ids = Array.from({ length: 25 }, (_, i) => `c${i}`), marked = [];
  const page = await b.page("/my/messages", doc(`<main><div id="content" style="max-width:1000px;margin:0 auto"><div id="own">Roblox's own messages</div></div></main>${chat}`), {
    "https://privatemessages.roblox.com/v1/messages?*": (q) => ({ json: q.url().includes("Archive") ? { collection: [], totalPages: 0 } : inbox }), "https://privatemessages.roblox.com/v1/announcements": { collection: [] },
    "https://privatemessages.roblox.com/v1/messages/*": (q) => { sent.push([new URL(q.url()).pathname.split("/").pop(), q.postDataJSON().messageIds]); return { json: { failedMessages: [] } }; },
    "https://users.roblox.com/v1/users/authenticated": { id: 10 }, "https://thumbnails.roblox.com/*": { data: [] },
    "https://apis.roblox.com/platform-chat-api/v1/get-conversation-metadata": { global_unread_message_count: 25 },
    "https://apis.roblox.com/platform-chat-api/v1/get-user-conversations*": (q) => { const second = q.url().includes("cursor=two"); return { json: { conversations: ids.slice(second ? 20 : 0, second ? 25 : 20).map((id) => ({ id, unread_message_count: 1 })), next_cursor: second ? "" : "two" } }; },
    "https://apis.roblox.com/platform-chat-api/v1/mark-conversations": async (q) => { marked.push(q.postDataJSON().conversation_ids); await new Promise((r) => setTimeout(r, 700)); return { json: {} }; },
  });
  const first = page.getByRole("button", { name: /Hello there/ });
  await first.click(); await page.getByRole("heading", { name: "Hello there" }).waitFor();
  check("the text is text, never HTML", await page.evaluate(() => window.hacked) === undefined && await page.getByText("second line").first().isVisible());
  check("reading sends nothing and there are no action buttons by default", sent.length === 0 && await page.getByRole("button", { name: "Archive" }).count() === 0, sent);
  check("Roblox's own page is still there", await page.locator("#own").isVisible());

  await b.set({ "messages.actions": true });
  const tick = async (subject) => { const t = page.getByRole("checkbox", { name: `Tick ${subject}` }); await whole(t); await t.check(); }; // new rows fade in, and the kit ignores a press on something half visible
  await tick("Hello there"); await tick("Trade offer");
  check("only the message is marked as open, and its tick box is small", await page.locator(".row:not([data-rx-leaving]) [aria-current=true]").getAttribute("aria-label") === "Unread. User 1: Hello there" && (await page.getByRole("checkbox", { name: "Tick Hello there" }).boundingBox()).width < 40);
  const read = page.getByRole("button", { name: "Mark read (1)" }); await read.waitFor();
  await read.evaluate((e) => e.click()); await page.waitForTimeout(300); check("a script's click does nothing", await page.getByRole("dialog").count() + await page.getByRole("alertdialog").count() === 0);
  await read.click(); await page.getByRole("button", { name: "Cancel" }).click(); await page.waitForTimeout(300); check("Cancel sends nothing", sent.length === 0, sent);
  check("no action twice for the ticked: only the open message has one without a number", await page.getByRole("button", { name: "Mark read", exact: true }).count() === 1);
  const ask = page.getByRole("alertdialog"); await read.click(); await ask.getByRole("button", { name: "Mark read", exact: true }).click();
  await until("sent", () => sent.length === 1); check("only the unread ticked one", JSON.stringify(sent[0]) === JSON.stringify(["mark-read", [1]]), sent);
  await page.getByRole("button", { name: "Archive (1)" }).waitFor(); await ask.waitFor({ state: "detached" }); await tick("Hello there"); // done ones lose their tick
  await page.getByRole("button", { name: "Archive (2)" }).click(); await ask.getByRole("button", { name: "Archive", exact: true }).click();
  await until("archived", () => sent.length === 2); check("exactly the ticked ids", JSON.stringify(sent[1]) === JSON.stringify(["archive", [1, 2]]), sent);
  await first.waitFor({ state: "detached" }); check("archived rows leave the list", true);
  await page.getByRole("tab", { name: "Archive" }).click(); await page.getByText("You have no archived messages.").waitFor(); check("tabs change the address Roblox uses", page.url().includes("#!/archive"), page.url());
  await page.getByRole("button", { name: "Hide", exact: true }).click(); await page.getByRole("tab", { name: "Inbox" }).waitFor({ state: "hidden" }); check("folded", await page.evaluate(() => localStorage.getItem("rx.msg.folded")) === "1");

  // chat
  const all = page.getByRole("button", { name: "Mark all as read" });
  await all.evaluate((e) => e.click()); await page.waitForTimeout(300); check("a script's click marks nothing", marked.length === 0);
  await all.click(); await until("the first 20 are on their way", () => marked.length === 1); await page.getByRole("button", { name: /^(Looking|Stop)/ }).click();
  await page.getByRole("button", { name: "20 of 25 marked" }).waitFor(); check("Stop: no second request", marked.length === 1 && marked[0].length === 20, marked);
  check("the chat itself did not open or close", await page.evaluate(() => window.toggled) === undefined);
  await all.waitFor(); await all.click(); await page.getByRole("button", { name: "All read" }).waitFor();
  check("all unread chats, 20 at a time", marked.length === 3 && marked[2].length === 5, marked.map((m) => m.length));
  await b.set({ "chat.noBadges": true }); await page.locator(".foundation-web-badge").waitFor({ state: "hidden" }); check("badges hidden without a reload", true);
});
