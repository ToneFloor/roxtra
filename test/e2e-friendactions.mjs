// Mocked-API test for the two profile safety nets (WP3): confirm before Roblox's own Unfriend, and "Cancel request" next to the greyed Pending button.
// The profile header is a minimal stand-in (Roblox's real markup for these buttons was never seen: the script matches on button text). MOCK ONLY.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-fa-", { channel: "chromium", headless: true, viewport: { width: 1000, height: 700 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const PROFILE = (kind) => `<!doctype html><html><head><meta charset="utf-8"><title>Profile (mock)</title><meta name="user-data" data-userid="10" data-name="me"><style>body{margin:0;font:16px Arial,sans-serif}.user-profile-header{max-width:800px;margin:24px auto;padding:16px}button{font:inherit;margin-right:8px;padding:6px 12px}</style></head>
<body class="rbx-body light-theme"><div class="user-profile-header"><h1>Amy A</h1><div class="actions">${kind === "friend" ? `<button id="menu">Friends</button><ul><li><button id="unf" class="menu-item">Unfriend</button></li></ul>` : `<button id="pending" disabled>Pending</button>`}</div></div>
<script>window.unfClicks = 0; document.getElementById("unf")?.addEventListener("click", () => { window.unfClicks++; });</script></body></html>`;
const posts = []; let status = "RequestSent"; const statusCalls = [];
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ id: 10, name: "me" }) }));
  await page.route(/friends\.roblox\.com\/v1\/users\/(\d+)\/unfriend/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    posts.push(Number(/users\/(\d+)\//.exec(r.request().url())[1])); r.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.route(/friends\.roblox\.com\/v1\/users\/10\/friends\/statuses/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre }); statusCalls.push(r.request().url()); r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: [{ id: 103, status }] }) }); });
  await page.route(/www\.roblox\.com\/users\/102\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: PROFILE("friend") }));
  await page.route(/www\.roblox\.com\/users\/103\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: PROFILE("pending") }));
  await setSettings({ "friends.cancelRequest": true });   // acts on the account: default OFF, so the test opts in

  // 1. confirm before Unfriend
  await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await page.click("#unf");
  await page.waitForSelector("#rx-confirm");
  check("Roblox's own Unfriend is held back: its handler has not run, nothing was sent", (await page.evaluate(() => window.unfClicks)) === 0 && posts.length === 0);
  check("the dialog names the person", /Amy A/.test(await page.textContent("#rx-confirm h2")));
  await page.screenshot({ path: path.join(OUT, "friendactions-confirm.png") });
  check("the safe choice has focus", await page.evaluate(() => document.activeElement?.classList.contains("rx-cf-no")));
  await page.click("#rx-confirm .rx-cf-no");
  await page.waitForFunction(() => !document.getElementById("rx-confirm"));
  check("Cancel: Roblox's handler never ran", (await page.evaluate(() => window.unfClicks)) === 0);
  await page.click("#unf"); await page.waitForSelector("#rx-confirm");
  await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.getElementById("rx-confirm"));
  check("Escape also cancels", (await page.evaluate(() => window.unfClicks)) === 0);
  await page.click("#unf"); await page.waitForSelector("#rx-confirm");
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => window.unfClicks === 1);
  check("Yes: Roblox's own Unfriend runs exactly once", (await page.evaluate(() => window.unfClicks)) === 1);
  // a page script cannot confirm for the user
  await page.click("#unf"); await page.waitForSelector("#rx-confirm");
  await page.evaluate(() => document.querySelector("#rx-confirm .rx-cf-yes").click());
  await page.waitForTimeout(300);
  check("a script-made click on Yes does nothing (only a real click confirms)", (await page.$("#rx-confirm")) !== null && (await page.evaluate(() => window.unfClicks)) === 1);
  await page.click("#rx-confirm .rx-cf-no");
  await setSettings({ "friends.confirmUnfriend": false });
  await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(800);
  await page.click("#unf"); await page.waitForTimeout(300);
  check("friends.confirmUnfriend off: Roblox's button works at once", (await page.$("#rx-confirm")) === null && (await page.evaluate(() => window.unfClicks)) === 1);
  await setSettings({ "friends.confirmUnfriend": true });

  // 2. cancel a request you sent
  await page.goto("https://www.roblox.com/users/103/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".rx-cancelreq", { timeout: 8000 });
  check("a Cancel request button sits right after the Pending button", await page.evaluate(() => document.querySelector(".rx-cancelreq").previousElementSibling.id === "pending"));
  await page.click(".rx-cancelreq"); await page.waitForSelector("#rx-confirm");
  check("nothing sent before the dialog is answered", posts.length === 0);
  await page.click("#rx-confirm .rx-cf-no");
  await page.waitForFunction(() => !document.getElementById("rx-confirm"));
  check("Keep it: nothing sent", posts.length === 0);
  await page.click(".rx-cancelreq"); await page.waitForSelector("#rx-confirm");
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => /cancelled/i.test(document.querySelector(".rx-cancelreq")?.textContent ?? ""));
  check("Yes: the live status was asked first, then one POST to unfriend for that user, only", statusCalls.length === 1 && posts.join() === "103", posts.join());
  // they accepted while the page still says Pending: the status says Friends -> NO unfriend call (BREAKS if the status check is dropped: an existing friend would be removed)
  status = "Friends"; posts.length = 0;
  await page.goto("about:blank"); await page.goto("https://www.roblox.com/users/103/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".rx-cancelreq", { timeout: 8000 });
  await page.click(".rx-cancelreq"); await page.waitForSelector("#rx-confirm"); await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => /already answered/i.test(document.querySelector(".rx-cancelreq")?.textContent ?? ""));
  check("status Friends: zero unfriend calls, the button says they already answered", posts.length === 0, posts.join());
  status = "RequestSent";
  await setSettings({ "friends.cancelRequest": false });
  await page.goto("https://www.roblox.com/users/103/profile", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1000);
  check("friends.cancelRequest off: no button", (await page.$(".rx-cancelreq")) === null);
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
