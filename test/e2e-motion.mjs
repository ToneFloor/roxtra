// MOCK ONLY: "Smoother animations" (ui.smoothMotion). A stub roblox.com page (no Roblox request leaves the browser) with Roblox-like tiles,
// a dropdown, a button and a page container. Off (default): no motion stylesheet, nothing moves. On: global.ts @imports content/motion.css,
// the page scrolls smoothly, the content fades in, a tile lifts 2 px on hover, a dropdown slides in, a button presses. A system
// "reduce motion" request or ROXTRA's "Reduce animations" wins (nothing moves; with the latter the file is not even loaded).
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-mo-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const URL_ = "https://www.roblox.com/upgrades/robux"; // a page with only the always-on scripts
const PAGE = `<!doctype html><html><head><title>Mock</title><style>
body{margin:0;font:16px Arial,sans-serif}.game-cards{display:flex;gap:12px;list-style:none;padding:0}
li.game-card{width:150px;height:200px;background:#ddd}.dropdown-menu{display:none;position:absolute;background:#eee;padding:8px}.open>.dropdown-menu{display:block}
</style></head><body class="light-theme rbx-body"><main id="container-main" class="container-main"><div class="content" id="content">
<ul class="game-cards"><li class="game-card" id="t1">A</li><li class="game-card">B</li></ul>
<div class="dd" id="dd"><button class="btn-control-md" id="ddb">Menu</button><ul class="dropdown-menu" id="menu"><li>One</li></ul></div>
<button class="btn-primary-md" id="press">Press me</button><div style="height:3000px"></div></div></main></body></html>`;
const leaks = [];
async function open(reduced = false) {
  const page = await ctx.newPage();
  if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => { leaks.push(r.request().url()); r.fulfill({ status: 404, body: "{}" }); });
  await page.route("https://www.roblox.com/**", (r) => r.request().url() === URL_ ? r.fulfill({ status: 200, contentType: "text/html", body: PAGE }) : r.fulfill({ status: 404, body: "" }));
  await page.goto(URL_, { waitUntil: "load" });
  await page.waitForTimeout(500);
  return page;
}
const probe = async (page) => {
  const base = await page.evaluate(() => {
    const st = document.getElementById("roxtra-global"), rule = st?.sheet?.cssRules[0];
    return { imp: /@import\s*"chrome-extension:\/\/[a-z]+\/content\/motion\.css"/.test(st?.textContent ?? ""), loaded: rule instanceof CSSImportRule && !!rule.styleSheet, // its rules are cross-origin (unreadable): the effects below prove they apply
      scroll: getComputedStyle(document.documentElement).scrollBehavior, contentAnim: getComputedStyle(document.getElementById("content")).animationName };
  });
  await page.hover("#t1"); await page.waitForTimeout(400);
  const lift = await page.$eval("#t1", (e) => getComputedStyle(e).translate);
  await page.mouse.move(5, 5);
  await page.evaluate(() => document.getElementById("dd").classList.add("open"));
  const menu = await page.$eval("#menu", (e) => getComputedStyle(e).animationName);
  await page.evaluate(() => document.getElementById("dd").classList.remove("open"));
  const b = await page.$eval("#press", (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.waitForTimeout(250);
  const press = await page.$eval("#press", (e) => getComputedStyle(e).scale);
  await page.mouse.up();
  return { ...base, lift, menu, press };
};

try {
  let page = await open(), P = await probe(page);
  check("off (default): no motion stylesheet, nothing moves", !P.imp && P.scroll === "auto" && P.contentAnim === "none" && (P.lift === "none" || P.lift === "0px") && P.menu === "none" && P.press === "none", JSON.stringify(P));
  await page.close();

  await setSettings({ "ui.smoothMotion": true });
  page = await open(); P = await probe(page);
  check("on: global.ts @imports content/motion.css and it loads", P.imp && P.loaded, JSON.stringify(P));
  check("on: smooth scrolling, page content fades in", P.scroll === "smooth" && P.contentAnim === "rx-m-fade", JSON.stringify(P));
  check("on: a tile lifts 2 px on hover", P.lift === "0px -2px", P.lift);
  check("on: an opening dropdown slides in", P.menu === "rx-m-drop", P.menu);
  check("on: a pressed button scales down a little", P.press === "0.97", P.press);
  // the toggle applies live: off again without a reload drops the stylesheet
  await setSettings({ "ui.smoothMotion": false }); await page.waitForTimeout(400);
  check("live off: the @import is gone without a reload", !(await page.evaluate(() => document.getElementById("roxtra-global")?.textContent.includes("motion.css") ?? false)));
  await page.close();

  await setSettings({ "ui.smoothMotion": true });
  page = await open(true); P = await probe(page);
  check("system reduce-motion: file present but nothing moves", P.imp && P.scroll === "auto" && P.contentAnim === "none" && (P.lift === "none" || P.lift === "0px") && P.menu === "none" && P.press === "none", JSON.stringify(P));
  await page.close();

  await setSettings({ "ui.smoothMotion": true, "perf.reduceMotion": true });
  page = await open(); P = await probe(page);
  check("ROXTRA Reduce animations wins: file not loaded, nothing moves", !P.imp && P.scroll === "auto" && P.contentAnim === "none" && (P.lift === "none" || P.lift === "0px") && P.press === "none", JSON.stringify(P));
  await page.close();
  await setSettings({ "ui.smoothMotion": false, "perf.reduceMotion": false });
  check("no Roblox request escaped the mocks", leaks.length === 0, leaks.join(" "));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
