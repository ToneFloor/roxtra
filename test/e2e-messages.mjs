// Clean messages view (content/messages.ts) on a stand-in /my/messages page with every Roblox API mocked: no live page load, no live call.
// Checks: mounts at the top of #content (in the page flow, clear of the chat bar), light + dark, tabs and paging, opening a message sends
// nothing, no action buttons while messages.actions is off, with it on every write waits for a confirm (Cancel sends nothing), the
// confirmed write sends exactly the ticked ids, and Hide folds the view.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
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
  const page = await ctx.newPage(); const errs = [];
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

  for (const t of ["dark", "light"]) {
    theme = t;
    await page.goto(`${ORIGIN}/my/messages?t=${t}#!/inbox`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelectorAll("#rx-msg li[data-id]").length === 3, null, { timeout: 15000 });
    check(`${t}: view is the first child of #content, Roblox's app still below`, await page.$eval("#content", c => c.firstElementChild?.id === "rx-msg" && !!c.querySelector("#roblox-messages-app")));
    check(`${t}: unread rows marked, read rows not`, (await page.$$eval("#rx-msg li.rx-unread", e => e.map(x => x.dataset.id))).join() === "1,3");
    const fg = await page.$eval("#rx-msg h2", e => [getComputedStyle(e).color, getComputedStyle(document.querySelector("#rx-msg .rx-mbox")).backgroundColor]);
    check(`${t}: text and surface follow the theme`, t === "dark" ? fg[0] === "rgb(247, 247, 248)" && fg[1] === "rgb(25, 26, 31)" : fg[0] === "rgb(18, 18, 21)" && fg[1] === "rgb(247, 247, 248)", fg.join(" / "));
    check(`${t}: unread dot is not blue or purple`, notBlue(await page.$eval("#rx-msg li.rx-unread .rx-dot", e => getComputedStyle(e).backgroundColor)));
    await page.screenshot({ path: path.join(OUT, `messages-${t}.png`) });
  }
  check("in the page flow: nothing fixed or sticky", await page.$$eval("#rx-msg, #rx-msg *", e => e.every(x => !["fixed", "sticky"].includes(getComputedStyle(x).position))));
  const ov = await page.evaluate(() => { const a = document.querySelector("#rx-msg").getBoundingClientRect(), b = document.querySelector("#chat-container").getBoundingClientRect(); return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom); });
  check("view does not sit under the chat bar", !ov);
  check("no action buttons while messages.actions is off", !(await page.$("#rx-msg [data-act], #rx-msg [data-one], #rx-msg li input[type=checkbox]")));

  const before = calls.length;
  await page.click("#rx-msg li[data-id='1']");
  await page.waitForSelector("#rx-msg .rx-pane h3");
  check("opening a message shows it", (await page.$eval("#rx-msg .rx-pane", e => e.textContent)).includes("second line"));
  check("opening a message sends nothing (not marked read)", calls.length === before && writes.length === 0, calls.slice(before).join(" "));
  check("still unread after reading", await page.$eval("#rx-msg li[data-id='1']", e => e.classList.contains("rx-unread")));

  await page.click("#rx-msg [data-nav=next]");
  await page.waitForFunction(() => document.querySelector("#rx-msg li[data-id='4']"), null, { timeout: 8000 });
  check("Next loads page 2 (pageNumber=1)", calls.some(c => /messageTab=Inbox&pageNumber=1&pageSize=20/.test(c)));
  for (const [tab, id] of [["sent", "6"], ["news", "7"], ["archive", "5"]]) {
    await page.click(`#rx-msg [role=tab][data-tab=${tab}]`);
    await page.waitForFunction((i) => document.querySelector(`#rx-msg li[data-id='${i}']`), id, { timeout: 8000 });
    check(`${tab} tab lists its messages`, true);
    if (tab === "sent") check("Sent rows show the recipient", (await page.$eval("#rx-msg li[data-id='6'] .rx-who", e => e.textContent)) === "To User 1");
  }

  // ── actions on: confirm gating ──
  await setSettings({ "messages.actions": true });
  await page.goto(`${ORIGIN}/my/messages?actions=1#!/inbox`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll("#rx-msg li[data-id] input[type=checkbox]").length === 3, null, { timeout: 15000 });
  check("with the option on, ticks and actions appear", (await page.$$eval("#rx-msg [data-act]", e => e.map(x => x.dataset.act))).join() === "read,unread,archive");
  await page.click("#rx-msg li[data-id='1'] input[type=checkbox]");
  await page.click("#rx-msg li[data-id='2'] input[type=checkbox]");
  await page.click("#rx-msg [data-act=read]");
  await page.waitForSelector("#rx-confirm");
  const cf = await page.$eval("#rx-confirm", e => e.textContent);
  check("Mark read confirm lists only the unread ticked message", /Mark 1 message as read\?/.test(cf) && cf.includes("Hello there") && !cf.includes("Trade offer"), cf);
  await page.click("#rx-confirm .rx-cf-no");
  await page.waitForTimeout(400);
  check("Cancel sends nothing", writes.length === 0, writes.join(" "));
  await page.click("#rx-msg [data-act=archive]");
  await page.waitForSelector("#rx-confirm");
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => !document.querySelector("#rx-msg li[data-id='1']") && !document.querySelector("#rx-msg li[data-id='2']"), null, { timeout: 8000 });
  check("confirmed Archive sends exactly the ticked ids, once", posted.length === 1 && /\/archive$/.test(posted[0].url) && JSON.stringify(posted[0].body) === '{"messageIds":[1,2]}', JSON.stringify(posted));
  await page.click("#rx-msg li[data-id='3']");
  await page.click("#rx-msg [data-one=read]");
  await page.waitForSelector("#rx-confirm");
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => !document.querySelector("#rx-msg li[data-id='3']").classList.contains("rx-unread"), null, { timeout: 8000 });
  check("single Mark read posts one id and updates the row", posted.length === 2 && /mark-read$/.test(posted[1].url) && JSON.stringify(posted[1].body) === '{"messageIds":[3]}');
  check("every write followed a confirm (2 confirms, 2 writes + 1 csrf handshake)", writes.filter(w => w.startsWith("POST")).length === 3, writes.join(" "));
  await page.evaluate(() => document.querySelector("#rx-msg [data-one]")?.click());
  await page.waitForTimeout(300);
  check("a page script click() does nothing", !(await page.$("#rx-confirm")) && posted.length === 2);

  await page.click("#rx-msg .rx-fold");
  check("Hide folds the view to its header", await page.$eval("#rx-msg", e => e.classList.contains("rx-folded") && !e.querySelector(".rx-mbox")));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-msg .rx-fold");
  check("folded state is remembered", await page.$eval("#rx-msg", e => e.classList.contains("rx-folded")));
  await page.click("#rx-msg .rx-fold");
  await setSettings({ "messages.view": false });
  await page.waitForFunction(() => !document.querySelector("#rx-msg"), null, { timeout: 5000 });
  check("turning the option off removes the view", true);
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { check("run", false, e.stack); }
await ctx.close();
const failed = results.filter(r => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
