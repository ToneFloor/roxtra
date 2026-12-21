// Robux to real money hover tip (next/src/features/trades-money/page/tips.ts).
// LIVE logged out: a real item page (/catalog/1192464705, 100 Robux) and the real catalog grid (tiles).
// MOCK ONLY: game-pass store card and the navbar balance (both need a login or an opened Store tab, so the markup Roblox uses is injected into
//           a real /games page), the Developer Exchange answer (login only), setting switches. Nothing is bought, clicked or sent.
// Run: node next/build.mjs --test && RX_OUT=dist-next-test node test/e2e-robuxconv.mjs   (SHOTS=<dir> for screenshots)
// The tip is the kit's own now: .k-tip in a layer of its own at the end of <body>, one line "main. sub. note.", 0.4 s after the hover.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { inParts, soon, tipOn, tipText, visit } from "../next/test/trades-money/steps.mjs";
import { closeWelcome } from "../next/test/discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-money-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "content-type": "application/json" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const TIP = ".k-tip";
const PRICE = ".text-robux-lg", TILE = ".text-robux-tile";
const errs = [];
let devexCalls = 0, devexAnswer = { status: 200, body: { conversionPercent: 0.0035 } };

await closeWelcome(ctx); // a covered tab draws one frame a second
const step = inParts(check);
try {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { if (/chrome-extension:/.test(e.stack || "")) errs.push(e.message); });
  await page.route(/economy\.roblox\.com\/v1\/developer-exchange\/info/, (route) => {
    devexCalls++;
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({ status: devexAnswer.status, headers: cors, body: JSON.stringify(devexAnswer.body) });
  });
  const priceBlock = ".item-price-value";
  await step("live item page, off", async () => {

  // 1. default: off. A live item page gets no tip and no stray elements from this feature.
  await visit(page, "https://www.roblox.com/catalog/1192464705/x", PRICE);
  await page.hover(PRICE); await page.waitForTimeout(1500); // the tip waits 0.4 s, and its file has to load
  check("live item page, default setting: no tip appears", (await page.$(TIP)) === null);
  check("live item page, default setting: no style or element added by the feature", (await page.$("[id^=rx-robuxconv]")) === null && (await page.$eval(PRICE, (e) => !e.hasAttribute("aria-describedby"))));
  });
  let t, after, top;
  await step("live item page, buy mode", async () => {

  // 2. buy mode on a live item page (100 Robux = $1.25), layout untouched
  await setSettings({ "money.mode": "buy", "money.currency": "USD" });
  await visit(page, "https://www.roblox.com/catalog/1192464705/x", PRICE);
  await page.waitForTimeout(800);
  const before = await page.$eval(priceBlock, (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(","); });
  // record every element added from here on, so a failure of the check below names what was added (the tip, or the page itself)
  // Pointing at the price scrolls to it, and Roblox then loads its pictures there: that comes first, until the page has been still for 1.5 s.
  await page.locator(PRICE).first().scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise((ok) => { let t = setTimeout(ok, 1500); const end = setTimeout(ok, 15000); new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { clearTimeout(end); ok(); }, 1500); }).observe(document, { childList: true, subtree: true }); }));
  await page.evaluate(() => { window.__rxAdded = []; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) window.__rxAdded.push({ what: `${n.tagName.toLowerCase()}${n.id ? "#" + n.id : ""}${n.className && typeof n.className === "string" ? "." + n.className.trim().split(/\s+/)[0] : ""}`, count: 1 + n.querySelectorAll("*").length }); }).observe(document, { childList: true, subtree: true }); });
  t = await tipOn(page, page.locator(PRICE).first());
  check("live item page, buy mode: tip says $1.25 for 100 Robux with the rate", t === "$1.25. Cost to buy these Robux: R$ 1 = $0.0125.", String(t));
  after = await page.$eval(priceBlock, (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(","); });
  check("live item page: the price block does not move or resize", before === after, `${before} -> ${after}`);
  // everything that was added, not "more than before": something the page took away can't hide something of ours. Only Roblox's own late
  // pictures (img.loading, a class we use nowhere) do not count
  const added = (await page.evaluate(() => window.__rxAdded)).filter((x) => x.what !== "img.loading");
  // the tip's words are in its layer's shadow root, so the page itself may only gain that one element and one style
  check("live item page: hover adds only the tip (its one layer) and one style element", added.length > 0 && added.reduce((n, x) => n + x.count, 0) <= 2, added.slice(0, 12).map((x) => `${x.what} (${x.count})`).join(" "));
  const priceText = await page.$eval(".text-robux-lg", (e) => e.textContent);
  check("live item page: the page's own price text is unchanged", priceText.trim() === "100", priceText);
  const box = await page.$eval(TIP, (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
  const at = await page.$eval(PRICE, (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
  top = await page.evaluate(({ l, t, r, b }) => { const x = document.elementFromPoint((l + r) / 2, (t + b) / 2); return !!x?.closest(".text-robux-lg"); }, at);
  // the kit's tips can be pointed at on purpose (long ones are read and zoomed), so "ignores the pointer" became "never lies over the price"
  check("tip is inside the window and leaves the price free for the pointer", box.l >= 0 && box.t >= 0 && box.r <= 1280 && box.b <= 900 && (box.b <= at.t || box.t >= at.b || box.r <= at.l || box.l >= at.r) && top, JSON.stringify({ box, at, top }));
  await page.waitForTimeout(300); // let the fade-in finish before the picture
  await page.screenshot({ path: path.join(OUT, "money-item-light.png"), clip: { x: 300, y: 100, width: 700, height: 420 } });
  // dark theme: the same class Roblox itself uses
  await page.evaluate(() => { document.body.classList.remove("light-theme"); document.body.classList.add("dark-theme"); });
  await page.mouse.move(5, 5); await soon(() => tipText(page), (x) => x === null, 1500);
  check("moving off the price hides the tip", (await tipText(page)) === null);
  await tipOn(page, page.locator(PRICE).first());
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, "money-item-dark.png"), clip: { x: 300, y: 100, width: 700, height: 420 } });
  const colors = await page.$eval(TIP, (e) => { const c = getComputedStyle(e); return { bg: c.backgroundColor, fg: c.color }; });
  console.log("    dark tip colors:", JSON.stringify(colors));
  await page.evaluate(() => { document.body.classList.remove("dark-theme"); document.body.classList.add("light-theme"); });
  });
  await step("live catalog", async () => {

  // 3. live catalog grid tiles: hover a tile price, EUR, and a Premium mode switch without reload
  await visit(page, "https://www.roblox.com/catalog?Category=1&salesTypeFilter=1", TILE);
  const tilePrice = await page.$eval(".text-robux-tile", (e) => Number(e.textContent.replace(/[^\d]/g, "")));
  t = await tipOn(page, page.locator(TILE).first());
  const want = (tilePrice * 0.0125).toFixed(2);
  check("live catalog tile: buy-mode tip matches the tile's own price", !!t && t.startsWith("$" + want), `${tilePrice} R$ -> ${t}`);
  await setSettings({ "money.currency": "EUR" }); await page.waitForTimeout(400);
  t = await tipOn(page, page.locator(TILE).first());
  const eur = (tilePrice * 0.0125 * 0.857049).toFixed(2);
  check("live catalog tile: currency switch applies without a reload (EUR + stale-table note)", !!t && t.startsWith("€") && t.includes(eur) && /fixed table from Sep 2025/.test(t), String(t));
  await setSettings({ "money.mode": "premium", "money.currency": "USD" }); await page.waitForTimeout(400);
  t = await tipOn(page, page.locator(TILE).first());
  check("live catalog tile: premium mode switches without a reload and uses the premium rate", !!t && /Premium bonus: R\$ 1 = \$0\.01136/.test(t), String(t));
  check("no Developer Exchange request in buy or premium mode", devexCalls === 0, `calls=${devexCalls}`);
  });
  await step("game pass and balance", async () => {

  // 4. MOCK: a game-pass store card and the navbar balance injected into a real game page; DevEx with a mocked Roblox answer
  await setSettings({ "money.mode": "devex", "money.currency": "USD" });
  await page.goto("https://www.roblox.com/games/2753915549/x", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("body", { timeout: 30000 }); await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const wrap = document.createElement("div");
    wrap.style.cssText = "position:fixed;left:40px;top:160px;z-index:99999;background:var(--color-surface-100,#fff);padding:16px;border-radius:8px;display:flex;flex-direction:column;gap:14px";
    wrap.innerHTML = '<div class="store-card-price" id="t-pass"><span class="icon-robux-16x16"></span><span class="text-robux">1,200</span></div>' +
      '<div class="store-card-price" id="t-free"><span class="text-robux">Free</span></div>' +
      '<div id="t-bal"><span id="nav-robux-amount">1.2K+</span></div>';
    document.body.append(wrap);
  });
  t = await tipOn(page, page.locator("#t-pass .text-robux"));
  check("mock game pass, devex mode: uses Roblox's live rate (1,200 x 0.0035 = $4.20) and says so", !!t && t.startsWith("$4.20") && /DevEx cash-out value/.test(t) && /read from Roblox/i.test(t), String(t));
  check("devex rate is requested once", devexCalls === 1, `calls=${devexCalls}`);
  t = await tipOn(page, page.locator("#t-pass .icon-robux-16x16"));
  check("hovering the Robux icon beside the number counts as the price", !!t?.startsWith("$4.20"), String(t));
  await page.hover("#t-free .text-robux"); await page.waitForTimeout(900);
  check("a non-number price (Free) shows no tip", (await tipText(page)) === null);
  t = await tipOn(page, page.locator("#t-bal #nav-robux-amount"));
  check("mock navbar balance 1.2K+: approximate DevEx value (1200 x 0.0035 = about $4.20)", !!t && t.startsWith("about $4.20") && /approximate/.test(t), String(t));
  check("still one Developer Exchange request after four hovers", devexCalls === 1, `calls=${devexCalls}`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, "money-pass-light.png"), clip: { x: 0, y: 130, width: 520, height: 280 } });
  });
  await step("no DevEx rate", async () => {

  // 5. MOCK: logged-out style 401 on the DevEx endpoint falls back to the default rate, says so, and is not retried
  devexAnswer = { status: 401, body: { errors: [{ code: 9002, message: "Authentication token is missing" }] } };
  const p2 = await ctx.newPage();
  await p2.route(/economy\.roblox\.com\/v1\/developer-exchange\/info/, (route) => {
    devexCalls++;
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({ status: 401, headers: cors, body: JSON.stringify(devexAnswer.body) });
  });
  const callsBefore = devexCalls;
  await visit(p2, "https://www.roblox.com/catalog/1192464705/x", PRICE);
  t = await tipOn(p2, p2.locator(PRICE).first());
  check("devex answered 401: default rate used ($0.38 for 100 Robux) and admitted in the note", !!t && t.startsWith("$0.38") && /Default rate/.test(t), String(t));
  await tipOn(p2, p2.locator(PRICE).first()); await p2.waitForTimeout(300);
  check("devex 401 is asked once per tab, not on every hover", devexCalls - callsBefore === 1, `calls=${devexCalls - callsBefore}`);
  await p2.close();
  });
  await step("switched off", async () => {

  // 6. turning it off removes the tip and the listeners
  await setSettings({ "money.mode": "off" }); await page.waitForTimeout(400);
  await page.mouse.move(5, 5); await page.waitForTimeout(300); await page.hover("#t-pass .text-robux"); await page.waitForTimeout(900);
  check("switching the setting off removes the tip live", (await page.$(TIP)) === null);
  check("no page errors from the feature", errs.length === 0, errs.join(" | "));
  });
} catch (e) {
  console.log("ERROR", e.stack || e); results.push(false);
} finally {
  await ctx.close();
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} checks passed`);
process.exit(pass === results.length ? 0 : 1);
