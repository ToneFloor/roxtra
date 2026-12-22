// The chat's "Mark all as read", and Roblox's own Messages page. See world.mjs for how to run it.
// Breaks if: something of ours stands on the Messages page (owner, 2026-12-22: only Roblox's own), or the chat button marks more than what is unread or can't be stopped.
import { doc, run, until } from "./world.mjs";

const chat = `<div id="chat-container" style="position:fixed;right:0;bottom:0;width:360px"><div class="min-height-[48px]" style="display:flex;height:48px;background:#333" onclick="window.toggled=(window.toggled||0)+1"><div><span class="text-title-medium">Chat</span><span class="foundation-web-badge">25</span></div><button>x</button></div></div>`;

await run("chat", {}, async (b, check, step) => {
  const ids = Array.from({ length: 25 }, (_, i) => `c${i}`), marked = [];
  let let20 = () => {}; const held = new Promise((r) => { let20 = r; }); // the first 20 chats: Roblox answers when the script says so
  const page = await b.page("/my/messages", doc(`<main><div class="private-message-page" style="max-width:1000px;margin:0 auto"><h1 style="margin:0;font-size:28px;line-height:34px">Messages</h1><div id="own">Roblox's own messages</div></div></main>${chat}`), {
    "https://users.roblox.com/v1/users/authenticated": { id: 10 }, "https://thumbnails.roblox.com/*": { data: [] },
    "https://apis.roblox.com/platform-chat-api/v1/get-conversation-metadata": { global_unread_message_count: 25 },
    "https://apis.roblox.com/platform-chat-api/v1/get-user-conversations*": (q) => { const second = q.url().includes("cursor=two"); return { json: { conversations: ids.slice(second ? 20 : 0, second ? 25 : 20).map((id) => ({ id, unread_message_count: 1 })), next_cursor: second ? "" : "two" } }; },
    "https://apis.roblox.com/platform-chat-api/v1/mark-conversations": async (q) => { marked.push(q.postDataJSON().conversation_ids); if (marked.length === 1) await held; return { json: {} }; },
  });
  const all = page.getByRole("button", { name: "Mark all as read" });
  await step("Messages", async () => {
    await all.waitFor(); await page.waitForTimeout(500);
    check("the Messages page is Roblox's own: one title, one list, nothing of ours", await page.getByRole("heading", { name: "Messages" }).count() === 1 && await page.locator("#own").isVisible()
      && await page.evaluate(() => document.querySelector(".private-message-page").children.length === 2 && document.querySelector("main").children.length === 1));
  });

  // chat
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
