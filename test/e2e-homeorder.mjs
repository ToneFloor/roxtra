// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-homeorder.mjs
// Home order: friends row, Continue, Favorites, then the rest; the Event banner hidden. CSS only, so a React re-render must not undo it.
// MOCK ONLY: stand-in page at https://www.roblox.com/home with the section wrappers captured live on 2026-12-16 (docs/port/specs/live-selectors.md);
// everything else on roblox.com is aborted and counted. The "Favorites" row's markup is ASSUMED from the Continue row (same header link, other name).
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome } from "./discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-ho-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);

const tiles = (n) => Array.from({ length: n }, (_, i) => `<div style="flex:none;width:150px"><div style="height:150px;border-radius:8px;background:#c9ccd3"></div>Game ${i}</div>`).join("");
const sort = (name) => `<div class="game-sort-carousel-wrapper"><div class="home-sort-header-container" style="margin-bottom:16px"><div data-testid="section-header"><a href="https://www.roblox.com/charts/v2/${name}?page=homePage" aria-label="${name}" data-testid="section-header-title-subtitle-container"><span>${name}</span></a></div></div><div style="display:flex;gap:12px">${tiles(7)}</div></div>`;
const grid = (name) => `<div data-testid="home-page-game-grid"><h2>${name}</h2><div style="display:flex;gap:12px">${tiles(7)}</div></div>`;
const HOME = `<!doctype html><title>home</title><body class="rbx-body light-theme" style="font:16px sans-serif;margin:0"><div id="HomeContainer" style="width:1000px;margin:auto"><div class="section"><h1>Home</h1></div>
<div class="place-list-container"><div class="game-home-page-container" data-testid="HomePageContainerTestId"><div id="sections">
<div class="friend-carousel-container"><h2>Friends<span class="friends-count">(11)</span></h2><div style="display:flex;gap:16px;margin-bottom:24px">${Array.from({ length: 9 }, () => '<span style="width:90px;height:90px;border-radius:50%;background:#c9ccd3"></span>').join("")}</div></div>
<div class="sdui-feed-item-container"><div><a data-testid="hero-unit" href="#" style="display:block;height:300px;border-radius:12px;background:#4a5fd0;color:#fff;padding:24px;box-sizing:border-box;margin-bottom:24px">Event: RIVALS joins ENC</a></div></div>
${grid("Recommended For You")}${sort("Continue")}${sort("Standout Games")}${sort("Favorites")}${grid("Recommended For You (more)")}<div class="sg-system-feedback"></div>
</div></div></div></div></body>`;

const unexpected = [];
await ctx.route(/(roblox\.com|rbxcdn\.com)/, (r) => { unexpected.push(r.request().url()); r.abort(); });
await ctx.route("https://www.roblox.com/home*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME }));
try {
  await closeWelcome(ctx);
  // every other Home feature off: this test is only about order and the banner
  await setSettings({ "home.usernames": false, "home.status": false, "home.pins": false, "home.privacy": false, "home.playtime": false, "home.continueAccurate": false, "home.continuePrivate": false, "friends.revealBanned": false, "friends.categorize": false, "home.rows": "1" });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const open = async () => { await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(700); };
  const order = () => page.$$eval("#sections>*", (es) => es.filter((e) => e.offsetHeight > 0).map((e) => [e.getBoundingClientRect().top, e.querySelector("[aria-label],h2")?.getAttribute("aria-label") ?? e.querySelector("h2")?.textContent.replace(/\(.*/, "") ?? e.className]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));
  const evShown = () => page.$eval(".sdui-feed-item-container", (e) => e.offsetHeight > 0);

  /** One run shows everything: when a wait throws, that step is counted as failed and the next one still runs. After the first failure nothing waits long. */
  const step = async (what, run) => {
    try { await run(); } catch (e) {
      check(`step "${what}" ran to its end`, false, e.message);
      ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30_000);
      for (const p of ctx.pages()) await p.keyboard.press("Escape").catch(() => {});
    }
  };
  await step("both switches off", async () => {
    await setSettings({ "home.order": false, "home.hideEvent": false }); await open();
    await page.screenshot({ path: path.join(OUT, "home-before.png"), fullPage: true });
    const base = await order();
    check("both off: Continue is still below Recommended, Event shown", base.indexOf("Continue") > base.indexOf("Recommended For You") && await evShown(), base.join());
  });

  await step("both switches on", async () => {
    await setSettings({ "home.order": true, "home.hideEvent": true }); await open();
    const o = await order();
    check("friends, Continue, Favorites, then the rest in Roblox's order", o.slice(0, 3).join() === "Friends,Continue,Favorites" && o.indexOf("Recommended For You") === 3 && o.indexOf("Standout Games") === 4, o.join());
    check("the Event banner is hidden", !(await evShown()));
    await page.screenshot({ path: path.join(OUT, "home-after.png"), fullPage: true });
  });

  await step("React redraws a section", async () => {
    // React redraws a section: the order holds (CSS, no moved nodes)
    await page.evaluate(() => { const s = document.querySelector("#sections"); const c = s.querySelector('[aria-label="Continue"]').closest(".game-sort-carousel-wrapper"); c.replaceWith(c.cloneNode(true)); });
    const o2 = await order();
    check("a re-rendered Continue row keeps its place", o2.slice(0, 3).join() === "Friends,Continue,Favorites", o2.join());
  });

  await step("the switches are independent", async () => {
    // the two switches are independent
    await setSettings({ "home.order": false }); await open();
    const o3 = await order();
    check("order off, banner still hidden", o3.indexOf("Continue") > o3.indexOf("Recommended For You") && !(await evShown()), o3.join());
    await setSettings({ "home.order": true, "home.hideEvent": false }); await open();
    check("banner back when its switch is off, order stays", await evShown() && (await order()).indexOf("Continue") === 1, (await order()).join());
  });
  await step("nothing else happened", async () => {
    check("only the stand-in page was loaded; no page errors", errs.length === 0, errs.join("|"));
    const stray = unexpected.filter((u) => !/users\.roblox\.com\/v1\/users\/authenticated|^https:\/\/cdn\.foundation\.roblox\.com\/current\/fonts\/builder-sans\//.test(u)); // who-am-I, asked by every bundle; the font of our own pages
    check("no other Roblox request was attempted", stray.length === 0, stray.join(" "));
  });
} catch (e) { console.log("FAIL  exception", e); results.push(false); }
await ctx.close();
const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
