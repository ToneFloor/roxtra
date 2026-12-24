// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-friendactions.mjs
// Mocked-API test for the two profile safety nets (WP3): confirm before Roblox's own Unfriend, and "Cancel request" next to the greyed Pending button.
// The profile header is a minimal stand-in (Roblox's real markup for these buttons was never seen: the script matches on button text). MOCK ONLY.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, shown as whole, until } from "./discover-chat/world.mjs";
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
const posts = []; let status = "RequestSent", canceled = ""; const statusCalls = [];
try {
  await closeWelcome(ctx);
  await ctx.route(/(roblox|rbxcdn)\.com/, (r) => r.abort()); // what is not answered below never leaves this computer
  const page = await ctx.newPage(); const errs = [];
  // our window, and "Cancel request" with what it says afterwards
  const ask = page.getByRole("alertdialog"), answer = async (name) => { await ask.getByRole("button", { name, exact: true }).click(); await ask.waitFor({ state: "detached" }); };
  const cancelReq = page.locator('[data-rx="cancel-request"]'), pressCancel = async () => { const b = cancelReq.getByRole("button", { name: "Cancel request" }); await whole(b); await b.click(); await ask.waitFor(); };
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ id: 10, name: "me" }) }));
  // the names in our windows come from here, never from the page
  await page.route(/users\.roblox\.com\/v1\/users$/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre }); const who = { 102: ["amy", "Amy A"], 103: ["bo", "Bo"] }, ids = JSON.parse(r.request().postData()).userIds; r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: ids.filter((i) => who[i]).map((i) => ({ id: i, name: who[i][0], displayName: who[i][1], hasVerifiedBadge: false })) }) }); });
  await page.route(/friends\.roblox\.com\/v1\/users\/(\d+)\/unfriend/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    posts.push(Number(/users\/(\d+)\//.exec(r.request().url())[1])); r.fulfill({ status: 200, headers: cors, body: "{}" });
  });
  await page.route(/friends\.roblox\.com\/v1\/users\/10\/friends\/statuses/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre }); statusCalls.push(r.request().url()); r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: [{ id: 103, status }] }) }); });
  await page.route(/www\.roblox\.com\/users\/102\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: PROFILE("friend") }));
  await page.route(/www\.roblox\.com\/users\/103\/profile/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: PROFILE("pending") }));
  await setSettings({ "friends.cancelRequest": true });   // acts on the account: default OFF, so the test opts in

  /** One run shows everything: when a wait throws, that step is counted as failed and the next one still runs. After the first failure nothing waits long. */
  const step = async (what, run) => {
    try { await run(); } catch (e) {
      check(`step "${what}" ran to its end`, false, e.message);
      ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30_000);
      for (const p of ctx.pages()) await p.keyboard.press("Escape").catch(() => {});
    }
  };
  await step("confirm before Unfriend", async () => {
    // 1. confirm before Unfriend
    await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    await page.click("#unf");
    await ask.waitFor();
    check("Roblox's own Unfriend is held back: its handler has not run, nothing was sent", (await page.evaluate(() => window.unfClicks)) === 0 && posts.length === 0);
    check("the dialog names the person", /Amy A/.test(await ask.innerText()));
    await page.screenshot({ path: path.join(OUT, "friendactions-confirm.png") });
    check("the safe choice has focus", await ask.getByRole("button", { name: "Cancel", exact: true }).evaluate((b) => b.getRootNode().activeElement === b));
    await answer("Cancel");
    check("Cancel: Roblox's handler never ran", (await page.evaluate(() => window.unfClicks)) === 0);
    await page.click("#unf"); await ask.waitFor();
    await page.keyboard.press("Escape"); await ask.waitFor({ state: "detached" });
    check("Escape also cancels", (await page.evaluate(() => window.unfClicks)) === 0);
    await page.click("#unf"); await ask.waitFor();
    await answer("Unfriend");
    await page.getByText(/^Unfriended .+\. Roblox/).waitFor();
    check("Yes: exactly one unfriend, for the person in the question; Roblox's own button is not pressed", posts.join() === "102" && (await page.evaluate(() => window.unfClicks)) === 0, posts.join());
    await page.waitForTimeout(300);
  });
  await step("a page script cannot confirm", async () => {
    // a page script cannot confirm for the user
    await page.click("#unf"); await ask.waitFor();
    const yes = ask.getByRole("button", { name: "Unfriend", exact: true }); await until("Yes can be pressed", () => yes.isEnabled()); // it sleeps for half a second first
    await yes.evaluate((b) => b.click());
    await page.waitForTimeout(600);
    check("a script-made click on Yes does nothing (only a real click confirms)", (await ask.count()) === 1 && posts.join() === "102" && (await page.evaluate(() => window.unfClicks)) === 0);
    await answer("Cancel"); posts.length = 0;
    await setSettings({ "friends.confirmUnfriend": false });
    await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
    await page.click("#unf"); await page.waitForTimeout(300);
    check("friends.confirmUnfriend off: Roblox's button works at once", (await ask.count()) === 0 && (await page.evaluate(() => window.unfClicks)) === 1);
    await setSettings({ "friends.confirmUnfriend": true });
  });

  await step("cancel a request you sent", async () => {
    // 2. cancel a request you sent
    await page.goto("https://www.roblox.com/users/103/profile", { waitUntil: "domcontentloaded" });
    await cancelReq.waitFor({ timeout: 8000 });
    check("a Cancel request button sits right after the Pending button", await page.evaluate(() => document.querySelector('[data-rx="cancel-request"]').previousElementSibling.id === "pending"));
    await pressCancel();
    check("nothing sent before the dialog is answered", posts.length === 0);
    await ask.locator("footer button").first().click(); await ask.waitFor({ state: "detached" });
    check("No: nothing sent", posts.length === 0);
    await pressCancel();
    await answer("Cancel request");
    await cancelReq.getByRole("status").waitFor(); canceled = await cancelReq.getByRole("status").innerText();
    check("Yes: the live status was asked first, then one POST to unfriend for that user, only", statusCalls.length === 1 && posts.join() === "103", posts.join());
  });
  await step("they accepted while the page still says Pending", async () => {
    // they accepted while the page still says Pending: the status says Friends -> NO unfriend call (BREAKS if the status check is dropped: an existing friend would be removed)
    status = "Friends"; posts.length = 0;
    await page.goto("about:blank"); await page.goto("https://www.roblox.com/users/103/profile", { waitUntil: "domcontentloaded" });
    await cancelReq.waitFor({ timeout: 8000 });
    await pressCancel(); await answer("Cancel request");
    await cancelReq.getByRole("status").waitFor();
    check("status Friends: zero unfriend calls, and it does not say that the request was canceled", posts.length === 0 && await cancelReq.getByRole("status").innerText() !== canceled, posts.join());
    status = "RequestSent";
    await setSettings({ "friends.cancelRequest": false });
    await page.goto("https://www.roblox.com/users/103/profile", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1000);
    check("friends.cancelRequest off: no button", (await cancelReq.count()) === 0);
    check("no page errors", errs.length === 0, errs.join("|"));
  });
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
