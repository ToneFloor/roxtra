// Top-bar Robux balance precision. Run: node next/build.mjs --test && RX_OUT=dist-next-test node test/e2e-navbal.mjs
// Mocked page + economy API: default "2" shows
// 1.23M for Roblox's "1M+", one request, exact numbers left alone, "full" and "default" choices, Streamer mode hides it.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome } from "../next/test/discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const ctx = await launchTempContext("rx-nb-", { channel: "chromium", headless: true, viewport: { width: 900, height: 300 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
let navText = "1M+", robux = 1_239_999, reqs = 0, theme = "light";
const stub = () => `<!doctype html><title>x</title><meta name='user-data' data-userid='10'><body class='${theme}-theme' style='margin:0;background:${theme === "dark" ? "#121215" : "#fff"};color:${theme === "dark" ? "#fff" : "#000"}'>
<div id='header' style='height:56px;display:flex;align-items:center;justify-content:flex-end;padding:0 24px;font:600 16px sans-serif'>
<div id='navigation-robux-container'><button id='navbar-robux' style='background:none;border:0;color:inherit;font:inherit'><span class='icon-robux-28x28'>R$</span> <span id='nav-robux-amount' class='rbx-text-navbar-right text-header'>${navText}</span></button></div></div></body>`;
await closeWelcome(ctx); // a covered tab draws one frame a second
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route(/roblox\.com\/(?!home)/, (r) => r.fulfill({ status: 200, headers: cors, body: "{}" }));
  await page.route(/^https:\/\/www\.roblox\.com\/home/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: stub() }));
  await page.route(/economy\.roblox\.com\/v1\/users\/10\/currency/, (r) => { reqs++; return r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ robux }) }); });
  const shown = () => page.evaluate(() => { const o = document.querySelector("#nav-robux-amount"), m = document.querySelector("#rx-navbal");
    return { orig: getComputedStyle(o).display, mine: m && getComputedStyle(m).display !== "none" ? m.textContent : null }; });

  await page.goto("https://www.roblox.com/home", { waitUntil: "load" });
  await page.waitForSelector("#rx-navbal", { timeout: 8000 });
  let s = await shown();
  check("default precision 2: 1M+ becomes 1.23M, Roblox's text hidden", s.mine === "1.23M" && s.orig === "none", JSON.stringify(s));
  check("one balance request", reqs === 1, String(reqs));
  check("same class as Roblox's text", await page.$eval("#rx-navbal", (e) => e.className) === "rbx-text-navbar-right text-header");
  await page.screenshot({ path: path.join(OUT, "navbal-light.png") });
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#rx-navbal", { timeout: 8000 });
  check("reload within a minute: no new request (remembered, still matches 1M+)", reqs === 1, String(reqs));

  // Roblox changes the number (a purchase): the rounded text no longer fits -> one new request
  robux = 2_345_678;
  await page.evaluate(() => { document.querySelector("#nav-robux-amount").textContent = "2M+"; });
  await page.waitForFunction(() => document.querySelector("#rx-navbal")?.textContent === "2.34M", null, { timeout: 5000 });
  check("Roblox's text changed: re-read once, shows 2.34M", reqs === 2, String(reqs));
  await page.evaluate(() => { document.querySelector("#nav-robux-amount").textContent = "8,765"; });
  await page.waitForFunction(() => !document.querySelector("#rx-navbal"), null, { timeout: 5000 });
  s = await shown();
  check("exact number from Roblox left alone", s.orig !== "none" && s.mine === null && reqs === 2);
  await page.evaluate(() => { document.querySelector("#nav-robux-amount").textContent = "2M+"; });
  await page.waitForSelector("#rx-navbal", { timeout: 5000 });

  await setSettings({ "ui.robuxPrecision": "full" });
  await page.waitForFunction(() => document.querySelector("#rx-navbal")?.textContent === "2,345,678", null, { timeout: 5000 });
  check("full number choice", true);
  await setSettings({ "streamer.preset": "streaming" });
  await page.waitForTimeout(800);
  s = await shown();
  check("Streamer mode: nothing of ours shows", s.mine === null, JSON.stringify(s));
  await setSettings({ "streamer.preset": "off", "ui.robuxPrecision": "default" });
  await page.waitForTimeout(800);
  s = await shown();
  check("Roblox default choice: Roblox's text back, ours gone", s.mine === null && s.orig !== "none", JSON.stringify(s));

  theme = "dark"; navText = "12K+"; robux = 12_345;
  await setSettings({ "ui.robuxPrecision": "2" });
  await page.goto("https://www.roblox.com/home", { waitUntil: "load" });
  await page.waitForSelector("#rx-navbal", { timeout: 8000 });
  check("12K+ becomes 12.34K", (await shown()).mine === "12.34K");
  await page.screenshot({ path: path.join(OUT, "navbal-dark.png") });
  // Roblox draws its top bar again (live: /my/messages): the new balance button gets the precise number too
  await page.evaluate(() => { const c = document.querySelector("#navigation-robux-container"); c.innerHTML = c.innerHTML.replace(/<span id="rx-navbal"[^>]*>[^<]*<\/span>/, "").replace(" data-rx-navbal=\"\"", ""); });
  await page.waitForFunction(() => document.querySelector("#rx-navbal")?.previousElementSibling === document.querySelector("#nav-robux-amount"), null, { timeout: 5000 }).catch(() => {});
  check("top bar drawn again: precise balance follows the new button", (await shown()).mine === "12.34K" && (await shown()).orig === "none", JSON.stringify(await shown()));
  // a page without Roblox's user-data meta tag still gets it (asks who is signed in)
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ id: 10, name: "me" }) }));
  await page.route(/^https:\/\/www\.roblox\.com\/my\/messages/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: stub().replace("<meta name='user-data' data-userid='10'>", "") }));
  await page.goto("https://www.roblox.com/my/messages", { waitUntil: "load" });
  await page.waitForSelector("#rx-navbal", { timeout: 8000 }).catch(() => {});
  check("no user-data meta (/my/messages): still 12.34K", (await shown()).mine === "12.34K", JSON.stringify(await shown()));

  await setSettings({ "ui.robuxPrecision": "default" });
  const before = reqs;
  await page.goto("https://www.roblox.com/home", { waitUntil: "load" });
  await page.waitForTimeout(1500);
  s = await shown(); // one small file now holds this and the hover tips, so it does load; what counts is that it asks and changes nothing
  check("default choice: no request, nothing of ours, Roblox's own number stays", reqs === before && !(await page.$("#rx-navbal")) && !(await page.$("#nav-robux-amount[data-rx-navbal]")) && s.orig !== "none", JSON.stringify(s));
  check("no page errors", errs.length === 0, errs.join(" | "));
} finally { await ctx.close(); }
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
