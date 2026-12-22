// Limiteds card on profiles (profile.limiteds, content/limiteds-ui): lazy (nothing read until the slot is on screen), public
// inventories only, ONE paginated collectibles read with a cache, Rolimons values through the worker, top 5 by Value with links.
// Stand-in profile page (fixtures/profile.mjs); every Roblox and Rolimons call is mocked.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { routeProfiles } from "./fixtures/profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-lim-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 700 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "content-type": "application/json" };
const json = (r, body, status = 200) => r.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);

// 7 limiteds (two copies of #1), served 3 per page
const COLL = [[1, 9_000_000, 7], [2, 14_000, null], [3, 52_000, null], [1, 9_100_000, 3], [4, 800, null], [5, 1200, null], [6, 0, null]]
  .map(([assetId, rap, serial], i) => ({ userAssetId: 100 + i, serialNumber: serial, assetId, name: "Limited " + assetId, recentAveragePrice: rap, assetStock: 100, isOnHold: false }));
// [name, acronym, rap, value, default_value, demand, trend, projected, hyped, rare, limitedVersion]
const ROL = { 1: ["Dominus Mock", "DM", 9_000_000, 12_500_000, 12_500_000, 4, 2, -1, -1, 1, 1], 2: ["Fedora Mock", "", 15_000, -1, 15_500, 1, 0, -1, -1, -1, 1], 3: ["Pumped", "", 50_000, 20_000, 20_000, 0, 1, 1, -1, -1, 1] };
const calls = { coll: [], canView: [], rol: 0, live: [] };
await ctx.route("https://api.rolimons.com/**", (r) => { calls.rol++; r.fulfill({ status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify({ success: true, item_count: 3, items: ROL }) }); });
await routeProfiles(ctx);
await ctx.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => {
  const u = new URL(r.request().url());
  if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  const cv = /^\/v1\/users\/(\d+)\/can-view-inventory$/.exec(u.pathname);
  if (cv) { calls.canView.push(+cv[1]); return cv[1] === "44" ? json(r, { errors: [{ code: 0 }] }, 429) : json(r, { canView: cv[1] !== "43" }); }
  const cm = /^\/v1\/users\/(\d+)\/assets\/collectibles$/.exec(u.pathname);
  if (cm) {
    calls.coll.push(cm[1] + u.search);
    if (cm[1] === "44") return json(r, { errors: [{ code: 11 }] }, 403);
    const at = Number(u.searchParams.get("cursor") ?? 0);
    return json(r, { previousPageCursor: null, nextPageCursor: at + 3 < COLL.length ? String(at + 3) : null, data: COLL.slice(at, at + 3) });
  }
  if (u.hostname === "thumbnails.roblox.com") {
    const ids = (u.searchParams.get("assetIds") ?? "").split(",").filter(Boolean).map(Number);
    return json(r, { data: ids.map((targetId) => ({ targetId, state: "Completed", imageUrl: `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="%23888"/></svg>` })) });
  }
  if (u.pathname === "/v1/users/authenticated") return json(r, { id: 10, name: "me" });
  calls.live.push(u.href); return json(r, {}, 404);
});

try {
  // other profile features off: this test only looks at the Limiteds card and its requests
  await setSettings({ "profile.rolimons": false, "profile.inventory": false, "completion.enabled": false, "profileExtras.enabled": false, "profile.friendsRow": false, "profile.socialLinks": false, "profile.followsYou": false, "profile.idVerified": false, "profile.ageChecked": false, "profile.communityRoles": false, "profile.sendTrade": false, "plus.sendRobux": false, "profile.status": false, "profile.friendedFrom": false });
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-limiteds", { state: "attached", timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const below = await page.$eval("#rx-limiteds", (e) => e.getBoundingClientRect().top > innerHeight + 200).catch(() => null);
  check("slot added at the end of the profile, below the fold", below === true, String(below));
  check("nothing read before the slot scrolls into view", calls.coll.length === 0 && calls.canView.length === 0 && calls.rol === 0, JSON.stringify(calls));
  await page.$eval("#rx-limiteds", (e) => e.scrollIntoView({ block: "center" }));
  await page.waitForSelector("#rx-limiteds .rx-lv-stat", { timeout: 10000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelectorAll("#rx-limiteds .rx-lv-it img[src]").length === 5, null, { timeout: 8000 }).catch(() => {});
  const usd = await page.$eval("#rx-limiteds", (e) => [...e.querySelectorAll(".rx-lv-stat")].map((x) => [Number(x.title.replace(/[^0-9]/g, "")), x.querySelector(".rx-lv-usd")?.textContent ?? ""]));
  check("dollars under Value and RAP, none under the item count", usd.length === 3 && usd.slice(0, 2).every(([n, t]) => { const v = n * 0.0125; return n > 0 && t === `≈ $${v >= 1000 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2)}`; }) && usd[2][1] === "", JSON.stringify(usd));
  const card = await page.$eval("#rx-limiteds", (e) => ({
    stats: [...e.querySelectorAll(".rx-lv-stat")].map((x) => [x.querySelector(".rx-lv-k").textContent, x.querySelector(".rx-lv-n").textContent, x.title]),
    best: [...e.querySelectorAll(".rx-lv-it")].map((x) => [x.dataset.asset, x.querySelector(".rx-lv-v").textContent, x.querySelector(".rx-lv-rol").href, x.querySelector(".rx-lv-rol").textContent]),
    player: e.querySelector(".rx-sec-head a")?.href, head: e.querySelector(".rx-sec-head h2")?.textContent, foot: e.querySelector(".rx-lv-foot")?.textContent,
    num: getComputedStyle(e.querySelector(".rx-lv-n")).fontVariantNumeric }));
  // Value: 12.5M x2 + 20K + 15.5K + RAP fallbacks 800 + 1200 + 0
  check("totals: Value, RAP, number of limiteds (K/M, exact in the tooltip)", JSON.stringify(card.stats) === JSON.stringify([["Value", "25M", "R$ 25,037,500"], ["RAP", "18.1M", "R$ 18,168,000"], ["Limiteds", "7", "7"]]) && /tabular-nums/.test(card.num), JSON.stringify(card.stats));
  check("rarest items: top 5 distinct by Value, copies counted, a Rolimons link each", JSON.stringify(card.best.map((b) => b[0])) === '["1","3","2","5","4"]' && card.best[0][1] === "12.5M" && /x2/.test(card.best[0][3]) && card.best.every((b) => /^https:\/\/www\.rolimons\.com\/item\/\d+$/.test(b[2])), JSON.stringify(card.best));
  check("header: Limiteds + Open on Rolimons (player link), credit and projected note", card.head === "Limiteds" && card.player === "https://www.rolimons.com/player/42" && /Values from Rolimons/.test(card.foot) && /1 projected/.test(card.foot) && /1 with no price/.test(card.foot), JSON.stringify(card));
  check("one paginated read: can-view once, 3 collectibles pages with the cursor, Rolimons table once", calls.canView.length === 1 && calls.coll.length === 3 && /cursor=3/.test(calls.coll[1]) && /cursor=6/.test(calls.coll[2]) && calls.rol === 1, JSON.stringify(calls));
  const layout = await page.$$eval("#rx-limiteds .rx-lv-it, #rx-limiteds .rx-lv-stat", (els) => {
    const r = els.map((e) => e.getBoundingClientRect());
    const over = r.some((a, i) => r.some((b, j) => i < j && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5));
    const clipped = els.some((e) => [...e.querySelectorAll(".rx-lv-row > *, .rx-lv-n")].some((c) => c.getBoundingClientRect().right > e.getBoundingClientRect().right + 0.5));
    return { over, clipped };
  });
  // owner 2026-12-19: 5 tiles left a wide row mostly empty; the profile now shows as many tiles as fill two rows (here every one)
  const fit = await page.$eval("#rx-limiteds .rx-lv-best", (g) => ({ cols: getComputedStyle(g).gridTemplateColumns.split(" ").length, all: g.children.length, shown: [...g.children].filter((t) => !t.hidden).length }));
  check("tiles fill up to two rows of the grid", fit.cols >= 6 && fit.shown === Math.min(fit.all, fit.cols * 2), JSON.stringify(fit));
  check("nothing overlaps or spills out of its tile", !layout.over && !layout.clipped, JSON.stringify(layout));
  const colours = await page.$$eval("#rx-limiteds .rx-vchip, #rx-limiteds .rx-lv-stat", (els) => els.map((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]));
  check("no blue or purple", colours.flat().every((x) => { const m = /(\d+), (\d+), (\d+)/.exec(x); return !m || !(+m[3] > +m[1] + 40 && +m[3] > +m[2] + 20); }), JSON.stringify(colours));
  await page.locator("#rx-limiteds").screenshot({ path: path.join(OUT, "limiteds-profile.png") });
  await page.evaluate(() => { document.body.classList.add("dark-theme"); document.body.style.background = "#121215"; });
  await page.locator("#rx-limiteds").screenshot({ path: path.join(OUT, "limiteds-profile-dark.png") });

  // reload: the session cache answers, nothing read again
  const before = calls.coll.length;
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-limiteds", { state: "attached", timeout: 10000 });
  await page.$eval("#rx-limiteds", (e) => e.scrollIntoView({ block: "center" }));
  await page.waitForSelector("#rx-limiteds .rx-lv-stat", { timeout: 8000 }).catch(() => {});
  check("reload: served from the 10-minute cache (no collectibles request)", calls.coll.length === before && (await page.locator("#rx-limiteds .rx-lv-stat").count()) === 3, JSON.stringify(calls.coll));

  // private inventory: no card, no collectibles read
  await page.goto("https://www.roblox.com/users/43/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-limiteds", { state: "attached", timeout: 10000 });
  await page.$eval("#rx-limiteds", (e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1500);
  check("private inventory: card removed, collectibles never read", (await page.locator("#rx-limiteds").count()) === 0 && !calls.coll.some((c) => c.startsWith("43")), JSON.stringify(calls.coll));
  // can-view throttled (429), collectibles 403: no card
  await page.goto("https://www.roblox.com/users/44/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-limiteds", { state: "attached", timeout: 10000 });
  await page.$eval("#rx-limiteds", (e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1500);
  check("can-view refused + collectibles 403: card removed", (await page.locator("#rx-limiteds").count()) === 0 && calls.coll.filter((c) => c.startsWith("44")).length === 1, JSON.stringify(calls.coll));

  // setting off: no slot at all
  await setSettings({ "profile.limiteds": false });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  check("setting off: nothing added", (await page.locator("#rx-limiteds").count()) === 0);
  const ours = calls.live.filter((u) => !/^https:\/\/avatar\.roblox\.com\/v1\/users\/\d+\/avatar$/.test(u)); // "Currently wearing" (another profile feature) reads the avatar
  check("nothing unmocked from this feature, no page errors", ours.length === 0 && errs.length === 0, JSON.stringify({ ours, errs }));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} FAILED of ${results.length}` : `\nALL ${results.length} PASSED`);
process.exit(failed ? 1 : 0);
