// The profile page's layout: section order (Friends before Communities), arrow centring, Currently Wearing (tabs, one scrolling row, prices, cost) and the collapsed Inventory.
// Stand-in page (fixtures/profile.mjs), every Roblox API stubbed. Outfits: e2e-outfits.mjs. Pills and About dialog: e2e-profileextras.mjs.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { routeProfiles, fixtureOpts, parts, press, welcomed } from "./fixtures/profile.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const part = parts(results);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
const PX = "https://tr.rbxcdn.com/px.gif"; // pictures come from Roblox's own servers only

const TYPES = { 8: "Hat", 11: "Shirt", 64: "T-Shirt Accessory", 27: "Torso" };
const worn = Array.from({ length: 20 }, (_, i) => { const id = i === 0 ? 11 : i === 1 ? 64 : i === 2 ? 27 : 8; return { id: 1000 + i, name: `Item ${i}`, assetType: { id, name: TYPES[id] } }; });
const offers = {
  1003: { price: 0, priceStatus: "Free" },
  1004: { itemRestrictions: ["Limited"], isOffSale: true, price: 7, lowestResalePrice: 40 },
  1005: { itemRestrictions: ["LimitedUnique"], price: 10 },
  1006: { itemRestrictions: ["Collectible"], price: 10, totalQuantity: 50 },
  1007: { itemRestrictions: ["Limited", "LimitedUnique"], isOffSale: true },
  1008: { isOffSale: true }
};
const inv = []; const fr = { calls: 0, heads: [], n: 12 }; let avatarFails = false, canView = () => [{ canView: true }];
await routeProfiles(ctx);
await ctx.route(PX, (r) => r.fulfill({ contentType: "image/gif", body: Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64") }));
await ctx.route(/^https:\/\/[a-z]+\.roblox\.com\/(?!users\/\d+\/profile)/, (r) => {
  const u = new URL(r.request().url());
  if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  if (u.hostname.startsWith("inventory.")) inv.push(u.pathname + u.search);
  if (/\/v1\/users\/\d+\/friends$/.test(u.pathname)) { fr.calls++; return json(r, { data: Array.from({ length: fr.n }, (_, i) => ({ id: 500 + i, name: `friend${i}`, displayName: `Friend ${i}` })) }); }
  if (/avatar-headshot/.test(u.pathname)) fr.heads.push(u.searchParams.get("userIds"));
  if (/can-view-inventory/.test(u.pathname)) return json(r, ...canView());
  if (/\/v2\/users\/\d+\/inventory/.test(u.pathname)) {
    const p2 = u.searchParams.get("cursor") === "P2", n = p2 ? 3 : 25;
    return json(r, { nextPageCursor: p2 ? null : "P2", data: Array.from({ length: n }, (_, i) => ({ assetId: (p2 ? 900 : 100) + i, name: `Owned ${i}`, assetType: "Hat" })) });
  }
  if (/\/v1\/users\/\d+\/avatar$/.test(u.pathname)) return avatarFails ? json(r, {}, 500) : json(r, { assets: worn, bodyColors: {}, scales: {}, playerAvatarType: "R15" });
  if (/\/avatar\/users\/\d+\/outfits/.test(u.pathname)) return json(r, { data: [{ id: 5, name: "Fit", isEditable: true, outfitType: "Avatar" }], paginationToken: "" });
  if (/catalog\/items\/details/.test(u.pathname)) {
    const items = r.request().postDataJSON()?.items ?? [];
    return json(r, { data: items.filter(i => i.id !== 1009).map(({ id }) => ({
      id, itemType: "Asset", name: "x", ...(offers[id] ?? { price: 10, isOffSale: false })
    })) });
  }
  if (u.hostname.startsWith("thumbnails.")) return json(r, { data: (u.searchParams.get("assetIds") ?? u.searchParams.get("userOutfitIds") ?? u.searchParams.get("userIds") ?? "").split(",").filter(Boolean).map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: PX })) });
  return json(r, {}, 404);
});

try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
  const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
  await welcomed(ctx);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const open = async (ready = "#rx-wear") => { inv.length = 0; await page.goto("about:blank"); await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" }); await page.waitForSelector(ready, { timeout: 15000 }); };
  const shown = () => page.$$eval("#rx-wear .item-card", (cs) => cs.length);

  // really on screen, not just the hidden attribute. Arrows fade in 180 ms, so the answer is taken once nothing in that row moves any more
  const vis = (sel) => page.$eval(sel, async (e) => { await new Promise(requestAnimationFrame); await Promise.allSettled(e.getAnimations().map((a) => a.finished)); return e.checkVisibility({ visibilityProperty: true, opacityProperty: true }); });
  const mid = (sel) => page.$eval(sel, (e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; });

  await part("Currently Wearing", async () => {
  // Currently Wearing
  await open(); await page.waitForSelector("#rx-pinv"); await page.waitForSelector("#rx-wear .rx-wr-cost", { timeout: 10000 });
  await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, "profile-top.png"), fullPage: true });
  // The Limiteds card has its own test (e2e-limiteds.mjs)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(1500);
  const order = await page.$$eval(".profile-content>*", (es) => es.flatMap((e) => e.id === "rx-limiteds" ? [...e.children].filter((x) => x.getAttribute("aria-label") !== "Limiteds") : [e])
    .map((e) => [e.id || e.className, e.getBoundingClientRect().top]).sort((a, b) => a[1] - b[1]).map((e) => e[0].replace("profile-", "")));
  // Favorites and Badges share one row of tabs (profile/sections.feature.ts). Game completion is a button beside Badges, no section of its own
  check("section order", order.join() === "currently-wearing,react-friends-carousel-container,communities,rx-ptabs,favorite-experiences,carousel,rx-pinv", order.join());
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(200);
  check("Roblox's own carousel is hidden, not removed", await page.$eval(".profile-currently-wearing>.profile-carousel", (e) => getComputedStyle(e).display === "none"));
  const tabs = await page.$$eval("#rx-wear .rx-cats button", (bs) => bs.map((b) => b.textContent));
  check("tabs: only categories in use, layered clothes under Clothing", tabs.join() === "All,Accessories,Clothing,Body", tabs.join());
  check("one row: every item on the same line, wider than the box", await page.$$eval("#rx-wear .item-card", (cs) => new Set(cs.map((c) => c.offsetTop)).size === 1 && cs.length === 20) && await page.$eval("#rx-wear .rx-wr-row", (r) => r.scrollWidth > r.clientWidth));
  check("at the start: right arrow only", !(await vis("#rx-wear .rx-prev")) && await vis("#rx-wear .rx-next"));
  await page.click("#rx-wear .rx-next"); await page.waitForFunction(() => document.querySelector("#rx-wear .rx-wr-row").scrollLeft > 100);
  check("after one click: both arrows", await vis("#rx-wear .rx-prev") && await vis("#rx-wear .rx-next"));
  check("Currently Wearing arrow is centred on the thumbnails", Math.abs(await mid("#rx-wear .rx-next") - await mid("#rx-wear .thumbnail-2d-container")) < 2, `${await mid("#rx-wear .rx-next")} vs ${await mid("#rx-wear .thumbnail-2d-container")}`);
  await page.$eval("#rx-wear .rx-wr-row", (r) => { r.style.scrollBehavior = "auto"; r.scrollLeft = 1e6; }); await page.waitForTimeout(150);
  check("at the end: left arrow only", await vis("#rx-wear .rx-prev") && !(await vis("#rx-wear .rx-next")));
  check("Communities arrow is centred on the thumbnails, not on the whole card", Math.abs(await mid(".profile-communities .scroll-arrow") - await mid(".profile-communities .thumbnail-2d-container")) < 2);
  check("prices and total", await page.$eval("#rx-wear", (e) => [...e.querySelectorAll(".item-card-price")].slice(0, 5).map((x) => x.textContent.trim()).includes("Free") && e.querySelector(".rx-wr-cost").textContent.includes("R$ 180")), await page.$$eval("#rx-wear .item-card-price", (es) => es.map((e) => e.textContent).join()));
  await page.locator("#rx-wear .rx-cats button", { hasText: "Clothing" }).click();
  check("a tab shows its own items only; two items fit, so no arrows", await shown() === 2 && !(await vis("#rx-wear .rx-prev")) && !(await vis("#rx-wear .rx-next")));
  await page.locator("#rx-wear .rx-cats").getByRole("tab", { name: "All", exact: true }).click();
  const cards = await page.$$eval("#rx-wear .item-card-link", links => Object.fromEntries(links.map(a => [
    a.pathname.split("/").pop(), {
      price: a.querySelector(".item-card-price").textContent.trim(),
      icons: a.querySelectorAll(".icon-robux-16x16").length,
      labels: [...a.querySelectorAll(".thumbnail-2d-container [role=img]")].map(el => el.getAttribute("aria-label"))
    }
  ])));
  for (const [id, price, label] of [
    [1003, "Free"], [1004, "40", "Limited"], [1005, "10", "Limited Unique"], [1006, "10", "Limited"],
    [1007, "Price unavailable", "Limited Unique"], [1008, "Off sale"], [1009, "Price unknown"], [1010, "10"]
  ]) {
    const card = cards[id];
    check(`wearing ${id}: price and ribbon count after switching tabs`, card?.price === price &&
      card.icons === Number(/^\d/.test(price)) && card.labels.length === Number(!!label) && card.labels[0] === label, JSON.stringify(card));
  }

  });
  await part("Roblox's own Friends section", async () => {
  // Friends: Roblox's own section when it has one (we add nothing), else one row of ours between Currently Wearing and Communities
  check("Roblox's own Friends section shown: no row of ours, no friends request", !(await page.$("#rx-friends")) && fr.calls === 0, String(fr.calls));
  });
  await part("our Friends row", async () => {
  fixtureOpts.friends = false; await open("#rx-friends"); await page.waitForSelector("#rx-friends .rx-fr-tile", { timeout: 15000 }); await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "profile-friends-row.png"), fullPage: true });
  const ord2 = await page.$$eval(".profile-content>*", (es) => es.filter((e) => e.offsetHeight > 0).map((e) => [e.id || e.className, e.getBoundingClientRect().top]).sort((a, b) => a[1] - b[1]).map((e) => e[0].replace("profile-", "")));
  check("no Roblox Friends section: ours sits between Currently Wearing and Communities", ord2.slice(0, 3).join() === "currently-wearing,rx-friends,communities", ord2.join());
  check("12 friends, names under round pictures, one friends request, one headshot batch", await page.$$eval("#rx-friends .rx-fr-tile", (t) => t.length === 12 && t[0].textContent === "Friend 0" && getComputedStyle(t[0].querySelector("img")).borderRadius.includes("50%")) && fr.calls === 1 && fr.heads.length === 1, `${fr.calls} ${fr.heads.length}`);
  check("header counts them and links to the friends page", await page.$eval("#rx-friends .rx-wr-head", (e) => e.textContent === "Friends(12)" && e.querySelector("a").getAttribute("href").endsWith("/users/42/friends")));
  const fmid = (sel) => page.$eval(sel, (e) => { const b = e.getBoundingClientRect(); return b.top + b.height / 2; });
  check("arrows: right only at the start, centred on the pictures", !(await vis("#rx-friends .rx-prev")) && await vis("#rx-friends .rx-next") && Math.abs(await fmid("#rx-friends .rx-next") - await fmid("#rx-friends .rx-fr-tile img")) < 2);
  await page.click("#rx-friends .rx-next"); await page.waitForFunction(() => document.querySelector("#rx-friends .rx-wr-row").scrollLeft > 100);
  check("an arrow click scrolls and shows the left arrow", await vis("#rx-friends .rx-prev"));
  // Roblox's section arrives late (lazy load): ours hides, never two lists
  await page.evaluate(() => { const d = document.createElement("div"); d.className = "react-friends-carousel-container"; d.textContent = "Friends (Roblox)"; document.querySelector(".profile-content").append(d); });
  await page.waitForTimeout(200);
  check("Roblox's section shows up later: ours is hidden", await page.$eval("#rx-friends", (e) => getComputedStyle(e).display === "none"));
  });
  await part("no friends", async () => {
  fixtureOpts.friends = false;
  fr.n = 0; await open(".profile-content"); await page.waitForTimeout(7500);
  check("no friends: no row", !(await page.$("#rx-friends")));
  });
  await part("Friends row off", async () => {
  await setSettings({ "profile.friendsRow": false }); fr.n = 12; const c0 = fr.calls; await open(".profile-content"); await page.waitForTimeout(7500);
  check("setting off: no row, no request", !(await page.$("#rx-friends")) && fr.calls === c0);
  });
  await setSettings({ "profile.friendsRow": true }); fixtureOpts.friends = true; fr.n = 12;

  // Inventory
  const asked = () => inv.filter((u) => /\/can-view-inventory$/.test(u)).length, quiet = () => inv.length === asked() && asked() <= 1;
  await part("Inventory opens and pages", async () => {
  await open();
  await page.waitForTimeout(600);
  check("Inventory starts collapsed and requests no list (only, once, whether it may be seen: the Rolimons line asks)", quiet() && await page.$eval("#rx-pinv", (e) => e.offsetHeight < 60 && e.querySelector(".rx-pi-tg").getAttribute("aria-expanded") === "false"), JSON.stringify(inv));
  await page.click("#rx-pinv h2"); await page.waitForSelector("#rx-pinv .rx-pi-card", { timeout: 10000 });
  check("a click on the header opens it: 25 cards, page 1", await page.$eval("#rx-pinv", (e) => e.querySelectorAll(".rx-pi-card").length === 25 && e.querySelector(".rx-pi-pager").textContent === "Page 1"));
  check("Limiteds, Rolimons and the Inventory share one can-view question", asked() === 1, JSON.stringify(inv));
  await page.waitForTimeout(400); await page.locator("#rx-pinv").screenshot({ path: path.join(OUT, "profile-inventory.png") });
  await page.locator("#rx-pinv .rx-pi-foot button", { hasText: "Next" }).click();
  await page.waitForFunction(() => document.querySelector("#rx-pinv .rx-pi-pager")?.textContent === "Page 2" && document.querySelectorAll("#rx-pinv .rx-pi-card").length === 3, null, { timeout: 10000 });
  await page.locator("#rx-pinv .rx-cats button", { hasText: "Gear" }).click();
  await page.waitForFunction(() => document.querySelector("#rx-pinv .rx-pi-pager")?.textContent === "Page 1", null, { timeout: 10000 });
  await page.locator("#rx-pinv .rx-cats [role=tab][aria-selected=true]", { hasText: /^Gear$/ }).waitFor({ timeout: 10000 });
  check("paging works and a category switch goes back to page 1", true);
  });
  await part("Inventory after a 429", async () => {
  // a rate-limited "can I view this" check must not read as "private"
  canView = () => [{}, 429]; await open("#rx-pinv"); await page.locator("#rx-pinv").scrollIntoViewIfNeeded();
  check("stays open on the next page load, and a 429 is not 'private'", !!(await page.waitForSelector("#rx-pinv .rx-pi-card", { timeout: 10000 }).catch(() => null)));
  });
  await part("private Inventory", async () => {
  canView = () => [{ canView: false }]; await open("#rx-pinv"); await page.locator("#rx-pinv").scrollIntoViewIfNeeded();
  await page.waitForFunction(() => /private/.test(document.querySelector("#rx-pinv .rx-pi-grid")?.textContent ?? ""), null, { timeout: 10000 });
  await press(page.locator("#rx-pinv .rx-cats button", { hasText: "Outfits" })); // the inventory is still fading in: a press on something half there does not count
  check("private inventory: the Outfits tab still works", !!(await page.waitForSelector("#rx-pinv button.tile[data-id]", { timeout: 10000 }).catch(() => null)));
  });
  await part("Inventory closed again", async () => {
  await page.click("#rx-pinv .rx-pi-tg"); await page.waitForTimeout(300); await open("#rx-pinv"); await page.waitForTimeout(600);
  check("closed again: remembered, no list requested", quiet() && await page.$eval("#rx-pinv", (e) => e.classList.contains("rx-min")), JSON.stringify(inv));

  // fallbacks and switches
  });
  await part("the avatar request fails", async () => {
  avatarFails = true; await open("#rx-pinv"); await page.waitForTimeout(1500);
  check("avatar request fails: Roblox's own section stays", !(await page.$("#rx-wear")) && await page.$eval(".profile-currently-wearing>.profile-carousel", (e) => e.offsetHeight > 0));
  });
  avatarFails = false;
  await part("settings off", async () => {
  await setSettings({ "profile.wearing": false, "profile.inventory": false }); await open(".profile-content"); await page.waitForTimeout(1500);
  check("settings off: neither section", !(await page.$("#rx-wear, #rx-pinv")));
  });
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL  exception", e); results.push(false); }
await ctx.close();
const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
