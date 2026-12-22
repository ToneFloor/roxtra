// Run: node next/build.mjs --test, then RX_OUT=dist-next-test node test/e2e-messages.mjs
// The messages view (discover-chat/messages) on a stand-in /my/messages page with every Roblox API mocked: no live page load, no live call.
// Checks: mounts at the top of #content (in the page flow, clear of the chat bar), light + dark, tabs and paging, opening a message sends
// nothing, no action buttons while messages.actions is off, with it on every write waits for a confirm (Cancel sends nothing), the
// confirmed write sends exactly the ticked ids, and Roblox's view puts ours away.
import { launchTempContext } from "./temp-profile.mjs";
import { answer as confirmWith, closeWelcome, shown as whole, steps, until } from "../next/test/discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-msg-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const ORIGIN = "https://www.roblox.com";
const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-expose-headers": "retry-after,x-csrf-token", "content-type": "application/json" };
const pre = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS" };
const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);

// Roblox's own theme tokens (the stand-in has none of Roblox's CSS): the values Roblox ships for light and dark
const TOKENS = `<style>body.light-theme{--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-surface-200:#f2f2f3;--color-content-default:#393b3d;--color-content-emphasis:#121215;--color-content-muted:#606162;--color-stroke-default:rgba(0,0,0,.12);--color-stroke-emphasis:rgba(0,0,0,.3);background:#fff}
body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#9a9ca3;--color-stroke-default:rgba(255,255,255,.12);--color-stroke-emphasis:rgba(255,255,255,.3);background:#121215}</style>`;
const html = (theme) => `<!doctype html><title>Messages</title><meta name="user-data" data-userid="10">${TOKENS}<body class="rbx-body ${theme}-theme" style="margin:0;font:14px sans-serif">
<div id="header" style="height:40px;background:#444"></div><main><div id="content" style="max-width:1100px;margin:0 auto;padding:16px"><h1>Messages</h1><div id="roblox-messages-app">Roblox's own messages app</div></div></main>
<div id="chat-container" style="position:fixed;right:0;bottom:0;width:260px;height:40px;background:#888;z-index:1060"></div></body>`;
const msg = (id, subject, read, sender = { id: 20 + id, name: "user" + id, displayName: "User " + id }) => ({ id, subject, body: `Body of ${subject}<br>second line`, isRead: read, isSystemMessage: false, sender, recipient: { id: 10, name: "me", displayName: "Me" }, created: "2026-12-0" + (id % 9 + 1) + "T10:00:00Z", updated: "2026-12-01T10:00:00Z" });
const inbox1 = { collection: [msg(1, "Hello there", false), msg(2, "Trade offer", true), msg(3, "Group shout", false)], totalPages: 2, pageNumber: 0, totalCollectionSize: 4 };
const inbox2 = { collection: [msg(4, "Older one", true)], totalPages: 2, pageNumber: 1, totalCollectionSize: 4 };
const archive = { collection: [msg(5, "Archived note", true)], totalPages: 1, pageNumber: 0, totalCollectionSize: 1 };
const sent = { collection: [{ ...msg(6, "My reply", false), sender: { id: 10, name: "me", displayName: "Me" }, recipient: { id: 21, name: "user1", displayName: "User 1" } }], totalPages: 1 };
const news = { collection: [{ id: 7, subject: "Roblox news", body: "News body", sender: { id: 1, name: "Roblox", displayName: "Roblox" }, created: "2026-12-02T10:00:00Z", updated: "2026-12-02T10:00:00Z" }], totalCollectionSize: 1 };

const calls = []; const writes = []; const posted = []; let haveToken = false;
const ignorable = (m) => /rbxcdn\.com|Maximum call stack/.test(m);
const notBlue = (c) => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).map(Number); return !(b > r + 40 && b > g + 20); };
try {
  await closeWelcome(ctx);
  const page = await ctx.newPage(); const errs = [];
  page.setDefaultTimeout(10000);
  // our view is the first thing in #content; its rows, found by the subject in their name
  const view = page.locator("#content > [data-rx-slot]"), rows = view.locator(".row"), row = (subject) => rows.filter({ has: page.getByRole("button", { name: `: ${subject}` }) }), unread = (subject) => row(subject).and(view.locator(".new")), open = (subject) => view.getByRole("button", { name: `: ${subject}` }), pane = view.locator(".pane");
  const act = (name) => view.locator(".tools").getByRole("button", { name }), tick = (subject) => view.getByRole("checkbox", { name: `Tick ${subject}` });
  const ask = page.getByRole("alertdialog"), answer = (name) => confirmWith(ask, name), step = steps(check, () => page);
  const both = async () => { for (const subject of ["Hello there", "Trade offer"]) { await whole(tick(subject)); await tick(subject).check(); } }; // the rows fade in
  const three = async () => { await until("three messages", async () => (await rows.count()) === 3, 15000); };
  page.on("pageerror", e => { if (!ignorable(e.stack ?? e.message)) errs.push(e.message); });
  page.on("request", r => { const u = r.url(); if (/roblox\.com/.test(u) && !/www\.roblox\.com\/my\/messages/.test(u)) calls.push(r.method() + " " + u); if (/roblox\.com/.test(u) && !["GET", "OPTIONS"].includes(r.method())) writes.push(r.method() + " " + u); });
  await ctx.route(u => u.protocol !== "chrome-extension:", r => r.abort());
  let theme = "dark";
  await page.route(/^https:\/\/www\.roblox\.com\/my\/messages/, r => r.fulfill({ contentType: "text/html", body: html(theme) }));
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 10, name: "me" }));
  await page.route("https://thumbnails.roblox.com/**", r => json(r, { data: [] }));
  await page.route(/privatemessages\.roblox\.com\/v1\/messages\?/, r => { const q = new URL(r.request().url()).searchParams; const t = q.get("messageTab");
    json(r, t === "Archive" ? archive : t === "Sent" ? sent : q.get("pageNumber") === "1" ? inbox2 : inbox1); });
  await page.route("https://privatemessages.roblox.com/v1/announcements", r => json(r, news));
  await page.route(/privatemessages\.roblox\.com\/v1\/messages\/(mark-read|mark-unread|archive|unarchive)$/, r => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    if (!haveToken) { haveToken = true; return json(r, { errors: [] }, 403, { "x-csrf-token": "tok" }); }
    posted.push({ url: req.url(), body: JSON.parse(req.postData() ?? "{}") });
    json(r, { failedMessages: [] });
  });

  await step("themes", async () => {
    for (const t of ["dark", "light"]) {
      theme = t;
      await page.goto(`${ORIGIN}/my/messages?t=${t}#!/inbox`, { waitUntil: "domcontentloaded" });
      await three();
      check(`${t}: view is the first child of #content, Roblox's app still below`, await page.$eval("#content", c => c.firstElementChild?.hasAttribute("data-rx-slot") && !!c.querySelector("#roblox-messages-app")));
      const unread = await view.locator(".row.new").getByRole("button").evaluateAll(l => l.map(x => x.getAttribute("aria-label")));
      check(`${t}: unread rows marked, read rows not`, unread.join() === "Unread. User 1: Hello there,Unread. User 3: Group shout", unread.join());
      const fg = [await view.getByRole("heading", { name: "Messages", exact: true }).evaluate(e => getComputedStyle(e).color), await view.locator(".card").evaluate(e => getComputedStyle(e).backgroundColor)];
      check(`${t}: text and surface follow the theme`, t === "dark" ? fg[0] === "rgb(247, 247, 248)" && fg[1] === "rgb(25, 26, 31)" : fg[0] === "rgb(18, 18, 21)" && fg[1] === "rgb(247, 247, 248)", fg.join(" / "));
      const dot = await view.locator(".row.new .dot").first().evaluate(e => getComputedStyle(e).backgroundColor);
      check(`${t}: unread dot is there and not blue or purple`, notBlue(dot) && !/, 0\)$/.test(dot), dot);
      await page.screenshot({ path: path.join(OUT, `messages-${t}.png`) });
    }
  });
  await step("place", async () => {
    check("in the page flow: nothing fixed or sticky", !["fixed", "sticky"].includes(await view.evaluate(e => getComputedStyle(e).position)) && await view.locator("*").evaluateAll(e => e.length > 20 && e.every(x => !["fixed", "sticky"].includes(getComputedStyle(x).position))));
    const [va, vb] = [await view.boundingBox(), await page.locator("#chat-container").boundingBox()];
    check("view does not sit under the chat bar", va.x + va.width <= vb.x || va.x >= vb.x + vb.width || va.y + va.height <= vb.y || va.y >= vb.y + vb.height, JSON.stringify([va, vb]));
    check("no action buttons while messages.actions is off", (await view.getByRole("button", { name: /^(Mark|Archive|Move)/ }).count()) === 0 && (await view.getByRole("checkbox").count()) === 0);
  });
  await step("reading", async () => {
    await page.waitForTimeout(500); // the pictures were asked for
    const before = calls.length;
    await open("Hello there").click();
    await pane.getByRole("heading", { name: "Hello there" }).waitFor();
    check("opening a message shows it", (await pane.innerText()).includes("second line"));
    check("an open message has no action buttons either while messages.actions is off", (await pane.getByRole("button").count()) === 0);
    await page.waitForTimeout(300);
    check("opening a message sends nothing (not marked read)", calls.length === before && writes.length === 0, calls.slice(before).join(" "));
    check("still unread after reading", (await unread("Hello there").count()) === 1);
  });
  await step("pages and folders", async () => {
    await view.getByRole("button", { name: "Next" }).click();
    await open("Older one").waitFor();
    check("Next loads page 2 (pageNumber=1)", calls.some(c => /messageTab=Inbox&pageNumber=1&pageSize=20/.test(c)));
    for (const [tab, subject] of [["Sent", "My reply"], ["News", "Roblox news"], ["Archive", "Archived note"]]) {
      await view.getByRole("tab", { name: tab }).click();
      await open(subject).waitFor();
      check(`${tab} tab lists its messages`, true);
      if (tab === "Sent") check("Sent rows show the recipient", (await row(subject).locator(".tx > :first-child").textContent()) === "To User 1");
    }
  });
  await step("ticking and Cancel", async () => {
    // ── actions on: confirm gating ──
    await setSettings({ "messages.actions": true });
    await page.goto(`${ORIGIN}/my/messages?actions=1#!/inbox`, { waitUntil: "domcontentloaded" });
    await three();
    await until("ticks", async () => (await rows.getByRole("checkbox").count()) === 3);
    check("with the option on, every message can be ticked; nothing ticked: no action yet", (await act(/^(Mark|Archive|Move)/).count()) === 0);
    await both();
    const names = await act(/^(Mark|Archive|Move)/).allTextContents();
    check("one read and one unread ticked: all three actions, each with how many it changes", names.map(x => x.trim()).join() === "Mark read (1),Mark unread (1),Archive (2)", names.join());
    await act("Mark read (1)").click();
    const cf = await ask.innerText();
    check("Mark read confirm lists only the unread ticked message", /Mark 1 message as read\?/.test(cf) && cf.includes("Hello there") && !cf.includes("Trade offer"), cf);
    await answer("Cancel");
    await page.waitForTimeout(400);
    check("Cancel sends nothing", writes.length === 0, writes.join(" "));
  });
  await step("archive", async () => {
    await both(); await act("Archive (2)").click();
    await answer("Archive");
    await until("both rows gone", async () => (await rows.count()) === 1 && (await open("Group shout").count()) === 1, 8000);
    check("confirmed Archive sends exactly the ticked ids, once", posted.length === 1 && /\/archive$/.test(posted[0].url) && JSON.stringify(posted[0].body) === '{"messageIds":[1,2]}', JSON.stringify(posted));
  });
  await step("mark one read", async () => {
    const had = posted.length;
    await open("Group shout").click();
    const one = pane.getByRole("button", { name: "Mark read", exact: true });
    await whole(one); await one.click();
    await answer("Mark read");
    await until("read", async () => (await unread("Group shout").count()) === 0 && posted.length > had, 8000);
    check("one message is left and nothing is unread", (await rows.count()) === 1 && (await view.locator(".row.new").count()) === 0);
    check("single Mark read posts one id and updates the row", posted.length === had + 1 && /mark-read$/.test(posted.at(-1).url) && JSON.stringify(posted.at(-1).body) === '{"messageIds":[3]}');
    check("every write followed a confirm (2 confirms, 2 writes + 1 csrf handshake)", writes.filter(w => w.startsWith("POST")).length === 3, writes.join(" "));
    const left = pane.getByRole("button", { name: "Archive", exact: true });
    await whole(left); await left.evaluate(e => e.click());
    await page.waitForTimeout(300);
    check("a page script click() does nothing", (await ask.count()) === 0 && posted.length === had + 1);
  });
  await step("fold and switch off", async () => {
    const card = view.locator(".card"), fold = (name) => view.getByRole("button", { name, exact: true });
    await fold("Roblox's view").click();
    await card.waitFor({ state: "hidden" });
    check("Roblox's view: ours goes, Roblox's app shows", await page.locator("#roblox-messages-app").isVisible());
    const listed = () => calls.filter(c => /privatemessages/.test(c)).length, had = listed();
    await page.reload({ waitUntil: "domcontentloaded" });
    await fold("ROXTRA's view").waitFor();
    await page.waitForTimeout(500);
    check("folded state is remembered, and nothing is asked while folded", !(await card.isVisible()) && listed() === had);
    await fold("ROXTRA's view").click();
    await card.waitFor();
    await page.locator("#roblox-messages-app").waitFor({ state: "hidden" });
    await setSettings({ "messages.view": false });
    await view.waitFor({ state: "detached", timeout: 5000 });
    check("turning the option off removes the view", true);
  });
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { check("run", false, e.stack); }
await ctx.close();
const failed = results.filter(r => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
