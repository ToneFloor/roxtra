// Inventory / favorites panel. Part A: a REAL public inventory, logged out (user 3, read-only GETs; user 1 is private).
// Part B: mocked API for everything that needs a login (own account, archive, unfavorite DELETE: mock only).
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-inv-", { channel: "chromium", headless: true, viewport: { width: 1200, height: 900 }, acceptDownloads: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
// Rolimons table (through the worker): mocked for both parts. [name, acronym, rap, value, default_value, demand, trend, projected, hyped, rare, limitedVersion]
let rolCalls = 0;
await ctx.route("https://api.rolimons.com/**", (r) => { rolCalls++; r.fulfill({ status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify({ success: true, item_count: 2, items: {
  201: ["Limited A", "LA", 1000, 5000, 5000, 3, 2, -1, -1, -1, 1], 206: ["Limited F", "LF", 6000, 20000, 20000, 1, 0, 1, -1, -1, 1] } }) }); });
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const getArchive = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.inventory.archive"))["roxtra.inventory.archive"]);
const names = (page) => page.$$eval("#rx-inv .rx-card .rx-name", (els) => els.map((e) => e.textContent));
const info = (page) => page.textContent("#rx-inv .rx-panel > .rx-bar:last-child .rx-note");
const waitInfo = (page, re, t = 12000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector("#rx-inv .rx-panel > .rx-bar:last-child .rx-note")?.textContent ?? ""), re.source, { timeout: t });
const sortedCopy = (a, cmp) => a.slice().sort(cmp);
try {
  // ════════════ Part A: live, logged out ════════════
  const live = await ctx.newPage(); const errs = [];
  live.on("pageerror", (e) => { if (!/rbxcdn\.com|Maximum call stack/.test(e.stack ?? e.message)) errs.push(e.message); });
  const ours = []; const liveNonGet = [];
  live.on("request", (r) => {
    const u = r.url();
    if (/inventory\.roblox\.com|catalog\.roblox\.com\/v1\/favorites/.test(u) && !/urlLocale/.test(u)) ours.push(u);
    if (/(inventory|catalog|economy|users|friends|trades|games|avatar)\.roblox\.com/.test(u) && !["GET", "HEAD", "OPTIONS"].includes(r.method()) && !/catalog\.roblox\.com\/v1\/catalog\/items\/details/.test(u)) liveNonGet.push(r.method() + " " + u);
  });
  await live.goto("https://www.roblox.com/users/3/inventory/", { waitUntil: "domcontentloaded" });
  await live.waitForSelector(".rx-inv-open", { timeout: 20000 });
  const mount = await live.evaluate(() => { const b = document.querySelector(".rx-inv-open"); return { inContent: !!b.closest("#content"), prev: b.previousElementSibling?.tagName }; });
  check("live: button mounted in #content right after the page title (h1)", mount.inContent && mount.prev === "H1", JSON.stringify(mount));
  await live.waitForTimeout(500);
  check("live: nothing requested by Roxtra before the click", ours.length === 0, ours.join(" "));
  await live.screenshot({ path: path.join(OUT, "inventory-live-button.png") });
  await live.click(".rx-inv-open");
  await live.waitForFunction(() => document.querySelectorAll("#rx-inv .rx-card").length >= 5, null, { timeout: 25000 });
  const collReqs = ours.filter((u) => /assets\/collectibles/.test(u));
  check("live: Limiteds view = ONE collectibles request, no auto page 2", collReqs.length === 1 && /limit=100/.test(collReqs[0]), collReqs.join(" "));
  const priced = await live.$$eval("#rx-inv .rx-card .rx-price", (els) => els.map((e) => e.textContent));
  check("live: limiteds show RAP", priced.length > 0 && priced.every((t) => /RAP R\$ [\d,]+/.test(t)), priced.slice(0, 2).join(" | "));
  const infoTxt = await info(live);
  const mRap = /RAP total R\$ ([\d,]+) over (\d+) items/.exec(infoTxt);
  const rapsDom = priced.map((t) => Number(/RAP R\$ ([\d,]+)/.exec(t)[1].replace(/,/g, "")));
  check("live: RAP total equals the sum of the card RAPs", !!mRap && Number(mRap[1].replace(/,/g, "")) === rapsDom.reduce((a, b) => a + b, 0) && Number(mRap[2]) === rapsDom.length, infoTxt.slice(0, 120));
  await live.waitForFunction(() => document.querySelectorAll("#rx-inv .rx-th[src]").length > 5 && /R\$ [\d,]+ · RAP/.test(document.querySelector("#rx-inv .rx-price")?.textContent ?? ""), null, { timeout: 20000 }).catch(() => {});
  await live.screenshot({ path: path.join(OUT, "inventory-live-limiteds.png") });
  // sort by name
  await live.selectOption("#rx-inv select[aria-label='Sort']", "name");
  const byName = await names(live);
  const cmp = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  check("live: Name A-Z order", JSON.stringify(byName) === JSON.stringify(sortedCopy(byName, cmp)) && byName.length > 3, byName.slice(0, 3).join(" | "));
  await live.selectOption("#rx-inv select[aria-label='Sort']", "rapDesc");
  const rapOrder = await live.$$eval("#rx-inv .rx-card .rx-price", (els) => els.map((e) => Number(/RAP R\$ ([\d,]+)/.exec(e.textContent)?.[1].replace(/,/g, "") ?? -1)));
  check("live: RAP high to low order", JSON.stringify(rapOrder) === JSON.stringify(sortedCopy(rapOrder, (a, b) => b - a)), rapOrder.slice(0, 4).join(","));
  // search
  const first = (await names(live))[0].split(/\s+/)[0];
  const total = (await names(live)).length;
  await live.fill("#rx-inv .rx-search", first.toLowerCase());
  await live.waitForTimeout(400);
  const hit = await names(live);
  check("live: search narrows to matching names", hit.length > 0 && hit.length <= total && hit.every((n) => n.toLowerCase().includes(first.toLowerCase())), `${first}: ${hit.length}/${total}`);
  await live.fill("#rx-inv .rx-search", "");
  // Head accessories (v2 inventory, acquired dates, catalog prices)
  await live.selectOption("#rx-inv select[aria-label='Category']", "8");
  await live.waitForFunction(() => document.querySelectorAll("#rx-inv .rx-card").length >= 5, null, { timeout: 25000 });
  await live.waitForFunction(() => document.querySelectorAll("#rx-inv .rx-lim").length > 0, null, { timeout: 25000 }).catch(() => {});
  const invReqs = ours.filter((u) => /v2\/users\/3\/inventory\/8/.test(u));
  check("live: Head accessories = ONE inventory request (limit=100)", invReqs.length === 1 && /limit=100&sortOrder=Desc/.test(invReqs[0]), invReqs.join(" "));
  const subs = await live.$$eval("#rx-inv .rx-card .rx-sub", (els) => els.map((e) => e.textContent));
  const got = subs.filter((t) => /^Got \d{4}-\d\d-\d\d$/.test(t));
  check("live: acquired dates shown", got.length >= 5, got.slice(0, 2).join(" | "));
  const gotSorted = await live.$$eval("#rx-inv .rx-card", (els) => els.map((e) => /Got (\d{4}-\d\d-\d\d)/.exec(e.textContent)?.[1] ?? ""));
  check("live: default order is newest acquired first", JSON.stringify(gotSorted) === JSON.stringify(sortedCopy(gotSorted, (a, b) => (a < b ? 1 : a > b ? -1 : 0))), gotSorted.slice(0, 3).join(","));
  const offCard = await live.locator("#rx-inv .rx-card:has-text('Next Level Blue Headphones')").first().textContent().catch(() => null);
  check("live: an off-sale item reads 'Off sale', not 'Free' (Roblox sends price 0 for it)", offCard != null && /Off sale/.test(offCard) && !/Free/.test(offCard), (offCard ?? "card not found").slice(0, 70));
  const nLim = await live.locator("#rx-inv .rx-lim").count(), nAll = (await names(live)).length;
  check("live: catalog marks some items LIMITED", nLim > 0 && nLim < nAll, `${nLim}/${nAll}`);
  await live.check("#rx-inv .rx-bar:nth-of-type(1) label:has-text('Limited only') input");
  const limOnly = await live.$$eval("#rx-inv .rx-card", (els) => els.map((e) => !!e.querySelector(".rx-lim")));
  check("live: Limited only keeps just the limiteds", limOnly.length === nLim && limOnly.every(Boolean), `${limOnly.length} vs ${nLim}`);
  await live.uncheck("#rx-inv .rx-bar:nth-of-type(1) label:has-text('Limited only') input");
  await live.waitForFunction(() => document.querySelectorAll("#rx-inv .rx-th[src]").length > 0, null, { timeout: 15000 }).catch(() => {});
  await live.screenshot({ path: path.join(OUT, "inventory-live-head.png") });
  const [dl] = await Promise.all([live.waitForEvent("download"), live.click("#rx-inv button:has-text('Download CSV')")]);
  const file = path.join(OUT, "inv.csv"); await dl.saveAs(file);
  const csv = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  check("live: CSV has header + every shown row", csv.startsWith("Name,Asset ID,") && (csv.match(/\r\n/g) ?? []).length === nAll + 1, `lines=${(csv.match(/\r\n/g) ?? []).length} cards=${nAll}`);
  check("live: no non-GET requests (except catalog details lookup)", liveNonGet.length === 0, liveNonGet.join("|"));
  // user 1: can-view says false but the limiteds are still listed (real collectibles call; can-view answer is mocked to avoid its 1/min limit)
  await live.route(/inventory\.roblox\.com\/v1\/users\/1\/can-view-inventory/, (r) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" }, body: '{"canView":false}' }));
  await live.goto("https://www.roblox.com/users/1/inventory/", { waitUntil: "domcontentloaded" });
  await live.waitForSelector(".rx-inv-open", { timeout: 20000 });
  await live.click(".rx-inv-open");
  await live.waitForFunction(() => document.querySelectorAll("#rx-inv .rx-card").length >= 5, null, { timeout: 25000 });
  const opts = await live.$$eval("#rx-inv select[aria-label='Category'] option", (o) => o.length);
  check("live: private inventory with public limiteds = banner + limiteds only", opts === 1 && /private/i.test(await live.textContent("#rx-inv")), `options=${opts}`);
  await live.screenshot({ path: path.join(OUT, "inventory-live-private-limiteds.png") });
  // user 2: nothing visible at all (real 403)
  await live.goto("https://www.roblox.com/users/2/inventory/", { waitUntil: "domcontentloaded" });
  await live.waitForSelector(".rx-inv-open", { timeout: 20000 });
  await live.click(".rx-inv-open");
  await live.waitForFunction(() => /private/i.test(document.querySelector("#rx-inv .rx-msg")?.textContent ?? "") && getComputedStyle(document.querySelector("#rx-inv .rx-msg")).display !== "none", null, { timeout: 20000 });
  check("live: fully private inventory shows a clear message and no cards", (await live.locator("#rx-inv .rx-card").count()) === 0 && (await live.isDisabled("#rx-inv button:has-text('Load more')")));
  await live.screenshot({ path: path.join(OUT, "inventory-live-private.png") });
  check("live: no page errors", errs.length === 0, errs.join("|"));
  await live.close();

  // ════════════ Part B: mocks ════════════
  const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-expose-headers": "x-csrf-token,retry-after", "content-type": "application/json" };
  const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS" };
  const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  const stub = (title) => `<!doctype html><title>t</title><body style='font:16px sans-serif'><div id="content" class="content"><h1>${title}</h1><p>native page content</p></div></body>`;
  // newest first. #105 was minted long ago but traded to the user in 2026-08 (updated), so it is the NEWEST acquisition.
  const iso = (d) => d + "T12:00:00.000Z";
  const items = [
    { id: 101, name: "Zeta Hat", c: "2026-06-01", price: 100 }, { id: 102, name: "alpha Cap", c: "2026-05-01", price: 50 },
    { id: 103, name: '=HYPERLINK("http://x"),evil', c: "2025-04-01", price: 10 }, { id: 104, name: "Beta, Red", c: "2024-03-01", off: true },
    { id: 105, name: "Gamma Limited", c: "2023-02-01", u: "2026-08-15", limited: true, resale: 900, price: 25 },
    { id: 106, name: "Delta", c: "2022-01-01", price: 70 }, { id: 107, name: "Epsilon Limited", c: "2021-01-01", limited: true, resale: 300 }, { id: 108, name: "Eta Free", c: "2020-01-01", price: 0 },
  ];
  const detOf = Object.fromEntries(items.map((i) => [i.id, i.off ? { id: i.id, name: i.name, price: 0, lowestPrice: 0, lowestResalePrice: 0, priceStatus: "Off Sale", isOffSale: true, itemRestrictions: [] }
    : { id: i.id, name: i.name, price: i.price, lowestResalePrice: i.resale, itemRestrictions: i.limited ? ["Limited"] : [] }]));
  const collect = [201, 202, 203, 204, 205, 206].map((id, i) => ({ userAssetId: 9000 + id, serialNumber: i === 1 ? 42 : null, assetId: id, name: "Limited " + "ABCDEF"[i], recentAveragePrice: (i + 1) * 1000, originalPrice: 0, assetStock: 5000, isOnHold: i === 2 }));
  for (const c of collect) detOf[c.assetId] = { id: c.assetId, name: c.name, lowestResalePrice: c.recentAveragePrice - 50, itemRestrictions: ["Limited"] };
  const favs = [
    { id: 301, itemType: "Asset", name: "Fav Hat One", price: 30, itemRestrictions: [], creatorName: "Roblox", itemCreatedUtc: "2020-01-01T00:00:00Z" },
    { id: 302, itemType: "Asset", name: "Fav Limited Two", price: 5, lowestPrice: 700, itemRestrictions: ["Limited"], creatorName: "Roblox", itemCreatedUtc: "2018-01-01T00:00:00Z" },
    { id: 303, itemType: "Asset", name: "Fav Gone Three", priceStatus: "Off Sale", creatorName: "Someone", itemCreatedUtc: "2022-01-01T00:00:00Z" },
  ];
  const mine = await ctx.newPage(); const merrs = [];
  mine.on("pageerror", (e) => merrs.push(e.message));
  const invReqs2 = [], collReqs2 = [], detPosts = [], favReqs = [], deletes = [], other = [], canViewReqs = [], archiveReqs = [];
  let unfavAttempts = 0, failDetails = false;
  mine.on("request", (r) => {
    const u = r.url();
    if (/archive/i.test(u) && /roblox\.com/.test(u)) archiveReqs.push(u);
    if (/roblox\.com/.test(u) && !["GET", "OPTIONS"].includes(r.method()) && !/items\/details$/.test(u) && !/\/favorite$/.test(u)) other.push(r.method() + " " + u);
  });
  await mine.route("https://www.roblox.com/users/10/inventory**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: stub("me's Inventory") }));
  await mine.route("https://www.roblox.com/users/12/inventory**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: stub("half's Inventory") }));
  await mine.route("https://www.roblox.com/users/11/inventory**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: stub("secret's Inventory") }));
  await mine.route("https://www.roblox.com/users/10/favorites**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: stub("me's Favorites") }));
  await mine.route("https://www.roblox.com/users/99/favorites**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: stub("other's Favorites") }));
  await mine.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "me" }));
  await mine.route(/inventory\.roblox\.com\/v1\/users\/(\d+)\/can-view-inventory/, (r) => { canViewReqs.push(r.request().url()); json(r, { canView: !/users\/1[12]\//.test(r.request().url()) }); });
  const pageOf = (list, cursor, perPage) => {
    const at = cursor ? Number(cursor.replace(/\D/g, "")) : 0;
    const next = at + perPage < list.length ? `c${at + perPage}` : null;
    return { data: list.slice(at, at + perPage), nextPageCursor: next, previousPageCursor: null };
  };
  await mine.route(/inventory\.roblox\.com\/v1\/users\/(10|11|12)\/assets\/collectibles/, (r) => {
    const u = new URL(r.request().url()); collReqs2.push(u.search);
    if (/users\/11\//.test(u.pathname)) return json(r, { errors: [{ code: 11, message: "no" }] }, 403);
    json(r, pageOf(u.searchParams.get("sortOrder") === "Asc" ? collect.slice().reverse() : collect, u.searchParams.get("cursor"), 4));
  });
  await mine.route(/inventory\.roblox\.com\/v2\/users\/(10|11)\/inventory\/8/, (r) => {
    const u = new URL(r.request().url()); invReqs2.push(u.pathname.split("/")[3] + u.search);
    const ordered = u.searchParams.get("sortOrder") === "Asc" ? items.slice().reverse() : items;
    const p = pageOf(ordered.map((i) => ({ userAssetId: 5000 + i.id, assetId: i.id, assetName: i.name, serialNumber: null, created: iso(i.c), updated: iso(i.u ?? i.c), owner: { userId: 10 } })), u.searchParams.get("cursor"), 5);
    json(r, p);
  });
  await mine.route("https://catalog.roblox.com/v1/catalog/items/details", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const ids = JSON.parse(r.request().postData()).items.map((x) => x.id); detPosts.push(ids);
    if (failDetails) return json(r, { errors: [{ code: 0, message: "busy" }] }, 500);
    json(r, { data: ids.map((id) => detOf[id]).filter(Boolean) });
  });
  await mine.route("https://thumbnails.roblox.com/v1/assets**", (r) => {
    const ids = (new URL(r.request().url()).searchParams.get("assetIds") ?? "").split(",").filter(Boolean).map(Number); // other asset thumbnail calls (3D) carry no assetIds
    json(r, { data: ids.map((id) => ({ targetId: id, state: "Completed", imageUrl: `https://t0.rbxcdn.com/${id}.png` })) });
  });
  await mine.route("https://t0.rbxcdn.com/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: png }));
  await mine.route(/catalog\.roblox\.com\/v1\/favorites\/users\/(10|99)\/favorites\/(\d+)\/assets/, (r) => {
    const u = new URL(r.request().url()); favReqs.push(u.pathname.split("/").slice(-3, -1).join("/") + u.search);
    if (/favorites\/11\/assets/.test(u.pathname)) return json(r, { errors: [{ code: 0, message: "" }] }, 429, { "retry-after": "17" });
    json(r, { previousPageCursor: null, nextPageCursor: null, data: u.pathname.includes("/favorites/8/") ? favs : [] });
  });
  await mine.route(/catalog\.roblox\.com\/v1\/favorites\/users\/10\/assets\/(\d+)\/favorite/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const id = Number(/assets\/(\d+)\//.exec(r.request().url())[1]);
    if (!r.request().headers()["x-csrf-token"]) { unfavAttempts++; return json(r, {}, 403, { "x-csrf-token": "tok123" }); }
    deletes.push({ id, method: r.request().method(), token: r.request().headers()["x-csrf-token"] }); json(r, {});
  });

  const openPanel = async (url) => { await mine.goto(url, { waitUntil: "domcontentloaded" }); await mine.waitForSelector(".rx-inv-open", { timeout: 8000 }); await mine.click(".rx-inv-open"); };
  const cardsN = () => mine.locator("#rx-inv .rx-card").count();
  const waitCards = (n) => mine.waitForFunction((k) => document.querySelectorAll("#rx-inv .rx-card").length === k, n, { timeout: 8000 });

  // limiteds (default) + private + paging
  await mine.goto("https://www.roblox.com/users/10/inventory/", { waitUntil: "domcontentloaded" });
  await mine.waitForSelector(".rx-inv-open", { timeout: 8000 });
  await mine.waitForTimeout(500);
  check("mock: nothing requested before the click", collReqs2.length === 0 && invReqs2.length === 0 && canViewReqs.length === 0 && detPosts.length === 0);
  await mine.click(".rx-inv-open");
  await waitCards(4);
  check("mock: first open = 1 collectibles page of 4 (no auto page 2), can-view asked once", collReqs2.length === 1 && canViewReqs.length === 1 && /limit=100/.test(collReqs2[0]), collReqs2.join(" "));
  await waitInfo(mine, /RAP total R\$ 10,000 over 4 items \(loaded so far\)/);
  const t1 = await mine.textContent("#rx-inv .rx-card:nth-child(3)");
  check("mock: serial + on-hold shown on cards", /Serial #42 of 5,000/.test(await mine.textContent("#rx-inv .rx-card:nth-child(2)")) && /On hold/.test(t1), t1.slice(0, 80));
  await mine.click("#rx-inv button:has-text('Load more')");
  await waitCards(6);
  check("mock: Load more fetched page 2 with the cursor", collReqs2.length === 2 && /cursor=c4/.test(collReqs2[1]), collReqs2[1]);
  await waitInfo(mine, /RAP total R\$ 21,000 over 6 items\. /);
  check("mock: RAP total 21,000 after both pages, 'everything Roblox returned'", /everything Roblox returned/.test(await info(mine)));
  check("mock: Load more disabled at the end", await mine.isDisabled("#rx-inv button:has-text('Load more')"));
  // Rolimons values in the Limiteds view (inventory.values, default on)
  await mine.waitForFunction(() => document.querySelectorAll("#rx-inv .rx-inv-vals .rx-lv-stat").length === 3 && /39K/.test(document.querySelector("#rx-inv .rx-inv-vals").textContent), null, { timeout: 8000 }).catch(() => {});
  const vals = await mine.$eval("#rx-inv .rx-inv-vals", (e) => ({ stats: [...e.querySelectorAll(".rx-lv-stat")].map((x) => [x.textContent, x.title]), best: [...e.querySelectorAll(".rx-lv-it")].map((x) => x.dataset.asset),
    rol: [...e.querySelectorAll(".rx-lv-rol")].map((a) => a.href), count: !!e.querySelector("button"), num: getComputedStyle(e.querySelector(".rx-lv-n")).fontVariantNumeric }));
  check("mock: Limiteds view totals: Value 39K / RAP 21K / 6 limiteds, exact amounts in tooltips", JSON.stringify(vals.stats) === JSON.stringify([["Value39K", "R$ 39,000"], ["RAP21K", "R$ 21,000"], ["Limiteds6", "6"]]) && /tabular-nums/.test(vals.num), JSON.stringify(vals));
  check("mock: best items strip by Value (projected F first, then A), each with an Open on Rolimons link", JSON.stringify(vals.best) === JSON.stringify(["206", "201", "205", "204", "203", "202"]) && vals.rol.every((h) => /^https:\/\/www\.rolimons\.com\/item\/\d+$/.test(h)) && !vals.count, JSON.stringify(vals));
  const chipsA = await mine.$eval("#rx-inv .rx-card:has-text('Limited A') .rx-vals", (e) => [...e.children].map((c) => c.textContent));
  check("mock: per-card Value + demand chips", JSON.stringify(chipsA) === JSON.stringify(["Val 5K", "High"]), JSON.stringify(chipsA));
  await mine.selectOption("#rx-inv select[aria-label='Sort']", "valueDesc");
  let vn = await names(mine);
  check("mock: Value sort (F 20K, A 5K, E 5K by RAP, D, C, B)", JSON.stringify(vn) === JSON.stringify(["Limited F", "Limited A", "Limited E", "Limited D", "Limited C", "Limited B"]), vn.join(" | "));
  check("mock: Rolimons table read through the worker once", rolCalls === 1, String(rolCalls));
  await mine.selectOption("#rx-inv select[aria-label='Sort']", "newest");
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-limiteds.png") });

  // head accessories: paging, acquired sort, server order flip, price sort, limited filter
  await mine.selectOption("#rx-inv select[aria-label='Category']", "8");
  await waitCards(5);
  check("mock: head accessories page 1 requested newest-first", invReqs2.length === 1 && /sortOrder=Desc/.test(invReqs2[0]) && !/cursor/.test(invReqs2[0]), invReqs2.join(" "));
  await mine.waitForFunction(() => document.querySelectorAll("#rx-inv .rx-lim").length === 1, null, { timeout: 8000 });
  check("mock: one catalog lookup for that page (5 ids), Limited badge from it", detPosts.length === 3 && detPosts.at(-1).length === 5 && JSON.stringify(detPosts.at(-1)) === "[101,102,103,104,105]", JSON.stringify(detPosts));
  let n = await names(mine);
  check("mock: traded limited (#105, updated 2026-08) is the NEWEST acquisition", n[0] === "Gamma Limited" && (await mine.textContent("#rx-inv .rx-card:nth-child(1)")).includes("Got 2026-08-15"), n.join(" | "));
  await mine.click("#rx-inv button:has-text('Load more')");
  await waitCards(8);
  check("mock: page 2 used the cursor", /cursor=c5/.test(invReqs2.at(-1)), invReqs2.at(-1));
  n = await names(mine);
  check("mock: newest-acquired order over all 8", JSON.stringify(n) === JSON.stringify(["Gamma Limited", "Zeta Hat", "alpha Cap", '=HYPERLINK("http://x"),evil', "Beta, Red", "Delta", "Epsilon Limited", "Eta Free"]), n.join(" | "));
  await mine.selectOption("#rx-inv select[aria-label='Sort']", "priceDesc");
  n = await names(mine);
  check("mock: price high-to-low uses resale for limiteds, off-sale last", JSON.stringify(n) === JSON.stringify(["Gamma Limited", "Epsilon Limited", "Zeta Hat", "Delta", "alpha Cap", '=HYPERLINK("http://x"),evil', "Eta Free", "Beta, Red"]), n.join(" | "));
  const txt104 = await mine.textContent("#rx-inv .rx-card:last-child");
  check("mock: off-sale shown, free shown", /Off sale/.test(txt104) && /Free/.test(await mine.textContent("#rx-inv .rx-card:nth-last-child(2)")), txt104.slice(0, 60));
  await mine.selectOption("#rx-inv select[aria-label='Sort']", "name");
  n = await names(mine);
  check("mock: name sort is case-insensitive (punctuation first, then alpha, Beta, Delta)", n[0].startsWith("=HYPERLINK") && n[1] === "alpha Cap" && n[2] === "Beta, Red" && n[3] === "Delta", n.slice(0, 4).join(" | "));
  const before = invReqs2.length;
  await mine.selectOption("#rx-inv select[aria-label='Sort']", "oldest");
  await waitCards(5);
  check("mock: Oldest reloads from Roblox in Asc order (so the loaded set really starts at the oldest)", invReqs2.length === before + 1 && /sortOrder=Asc/.test(invReqs2.at(-1)), invReqs2.at(-1));
  n = await names(mine);
  check("mock: oldest-acquired first = Eta Free", n[0] === "Eta Free" && n[1] === "Epsilon Limited", n.join(" | "));
  await mine.selectOption("#rx-inv select[aria-label='Sort']", "newest"); await waitCards(5);
  await mine.click("#rx-inv button:has-text('Load more')"); await waitCards(8);
  await mine.check("#rx-inv label:has-text('Limited only') input");
  n = await names(mine);
  check("mock: Limited only = the two limiteds", n.length === 2 && n.every((x) => /Limited/.test(x)), n.join(" | "));
  await mine.uncheck("#rx-inv label:has-text('Limited only') input");
  await mine.fill("#rx-inv .rx-search", "RED beta"); await mine.waitForTimeout(300);
  check("mock: multi-word search is case-insensitive", JSON.stringify(await names(mine)) === JSON.stringify(["Beta, Red"]));
  await mine.fill("#rx-inv .rx-search", "");
  await mine.waitForTimeout(300);

  // archive (local only)
  check("mock: archive buttons present, no Unfavorite on inventory", (await mine.locator("#rx-inv .rx-card button:has-text('Archive')").count()) === 8 && (await mine.locator("#rx-inv button:has-text('Unfavorite')").count()) === 0);
  await mine.click("#rx-inv .rx-card:has-text('Delta') button:has-text('Archive')");
  await waitCards(7);
  check("mock: archived item leaves the grid and is counted", !(await names(mine)).includes("Delta") && /1 archived hidden/.test(await info(mine)));
  check("mock: archive saved locally (asset id 106) and no Roblox archive request", JSON.stringify((await getArchive())["10"]) === "[106]" && archiveReqs.length === 0, JSON.stringify(await getArchive()));
  await mine.check("#rx-inv label:has-text('Show archived') input");
  await waitCards(8);
  check("mock: Show archived brings it back, dimmed, with Restore", (await mine.locator("#rx-inv .rx-card.rx-arch").count()) === 1 && (await mine.locator("#rx-inv button:has-text('Restore')").count()) === 1);
  await mine.uncheck("#rx-inv label:has-text('Show archived') input");
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-head.png") });
  // csv of the filtered view, with guards
  await mine.check("#rx-inv label:has-text('Show archived') input");
  const [dl2] = await Promise.all([mine.waitForEvent("download"), mine.click("#rx-inv button:has-text('Download CSV')")]);
  const f2 = path.join(OUT, "inv2.csv"); await dl2.saveAs(f2);
  const csv2 = fs.readFileSync(f2, "utf8").replace(/^﻿/, "");
  check("mock: CSV header + 8 rows, formula guarded, comma quoted, archived flag", csv2.startsWith("Name,Asset ID,") && (csv2.match(/\r\n/g) ?? []).length === 9 && csv2.includes(`"'=HYPERLINK(""http://x""),evil"`) && csv2.includes('"Beta, Red"') && /Delta,106,5106,,,2022-01-01T12:00:00.000Z,70,,false,false,,true\r\n/.test(csv2), csv2.split("\r\n")[6]);
  check("mock: filename", /^roxtra-inventory-head-accessories-\d{4}-\d\d-\d\d\.csv$/.test(dl2.suggestedFilename()), dl2.suggestedFilename());
  await mine.uncheck("#rx-inv label:has-text('Show archived') input");
  // survives reload
  await openPanel("https://www.roblox.com/users/10/inventory/");
  await mine.selectOption("#rx-inv select[aria-label='Category']", "8");
  await waitCards(5);
  await mine.click("#rx-inv button:has-text('Load more')"); await waitCards(7);
  check("mock: archive persists after a page reload", !(await names(mine)).includes("Delta") && /1 archived hidden/.test(await info(mine)));
  await mine.check("#rx-inv label:has-text('Show archived') input");
  await mine.click("#rx-inv .rx-card:has-text('Delta') button:has-text('Restore')");
  await mine.waitForTimeout(300);
  check("mock: Restore clears it from storage", (await getArchive()) === undefined || !(await getArchive())["10"], JSON.stringify(await getArchive()));
  // Clear archive (RoGold #189): two clicks, every account's archive on this device
  await mine.uncheck("#rx-inv label:has-text('Show archived') input");
  await mine.click("#rx-inv .rx-card:has-text('Delta') button:has-text('Archive')");
  await sw.evaluate(async () => { const k = "roxtra.inventory.archive"; const g = (await chrome.storage.local.get(k))[k] ?? {}; await chrome.storage.local.set({ [k]: { ...g, 77: [1, 2] } }); });
  await mine.click("#rx-inv button:has-text('Clear archive')");
  const armed = await mine.textContent("#rx-inv button:has-text('Click again')").catch(() => "");
  check("mock: Clear archive asks first (first click only arms it)", /Click again/.test(armed) && JSON.stringify((await getArchive())["10"]) === "[106]", armed);
  await mine.click("#rx-inv button:has-text('Click again')");
  await mine.waitForTimeout(300);
  check("mock: second click clears every account's archive, Delta is back", (await getArchive()) === undefined && (await names(mine)).includes("Delta"), JSON.stringify(await getArchive()));
  // private (mock) + escape
  await mine.keyboard.press("Escape");
  await mine.waitForSelector("#rx-inv", { state: "detached", timeout: 3000 }); // the panel fades out before it is removed
  check("mock: Escape closes the panel", (await mine.locator("#rx-inv").count()) === 0);
  const invBefore = invReqs2.length;
  await openPanel("https://www.roblox.com/users/12/inventory/");
  await waitCards(4);
  check("mock: can-view false but limiteds listed = banner, Limiteds only, no v2 inventory request", (await mine.locator("#rx-inv select[aria-label='Category'] option").count()) === 1 && /still lists the limiteds/.test(await mine.textContent("#rx-inv")) && invReqs2.length === invBefore);
  await mine.keyboard.press("Escape");
  await openPanel("https://www.roblox.com/users/11/inventory/");
  await mine.waitForFunction(() => /private/i.test(document.querySelector("#rx-inv .rx-msg")?.textContent ?? "") && getComputedStyle(document.querySelector("#rx-inv .rx-msg")).display !== "none", null, { timeout: 8000 });
  check("mock: collectibles 403 = clear private message, no cards, banner hidden, Load more disabled", invReqs2.length === invBefore && (await mine.locator("#rx-inv .rx-card").count()) === 0 && (await mine.isDisabled("#rx-inv button:has-text('Load more')")) && !(await mine.isVisible("#rx-inv .rx-panel > .rx-note")));
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-private.png") });

  // favorites: unfavorite OFF by default
  await mine.goto("https://www.roblox.com/users/10/favorites/", { waitUntil: "domcontentloaded" });
  await mine.waitForSelector(".rx-inv-open", { timeout: 8000 });
  check("mock: favorites button label", (await mine.textContent(".rx-inv-open")) === "Roxtra favorites");
  await mine.click(".rx-inv-open");
  await waitCards(3);
  check("mock: favorites load 1 request for Head accessories", favReqs.length === 1 && /favorites\/8\?limit=100$/.test(favReqs[0]), favReqs.join(" "));
  check("mock: unfavorite is OFF by default (no button)", (await mine.locator("#rx-inv button:has-text('Unfavorite')").count()) === 0);
  await mine.selectOption("#rx-inv select[aria-label='Sort']", "priceDesc");
  n = await names(mine);
  check("mock: favorites price sort (limited favorite uses lowest price 700)", JSON.stringify(n) === JSON.stringify(["Fav Limited Two", "Fav Hat One", "Fav Gone Three"]), n.join(" | "));
  await mine.selectOption("#rx-inv select[aria-label='Sort']", "oldest");
  check("mock: favorites sort by item age", JSON.stringify(await names(mine)) === JSON.stringify(["Fav Limited Two", "Fav Hat One", "Fav Gone Three"]));
  await mine.fill("#rx-inv .rx-search", "limited"); await mine.waitForTimeout(300);
  check("mock: favorites search", JSON.stringify(await names(mine)) === JSON.stringify(["Fav Limited Two"]));
  await mine.fill("#rx-inv .rx-search", "");
  await mine.check("#rx-inv label:has-text('Limited only') input");
  check("mock: favorites Limited only", (await cardsN()) === 1); await mine.uncheck("#rx-inv label:has-text('Limited only') input");
  check("mock: no archive control on favorites", (await mine.locator("#rx-inv label:has-text('Show archived')").count()) === 0);
  await mine.selectOption("#rx-inv select[aria-label='Category']", "11");
  await mine.waitForFunction(() => /rate limiting/.test(document.querySelector("#rx-inv .rx-msg")?.textContent ?? ""), null, { timeout: 8000 });
  const rl = await mine.textContent("#rx-inv .rx-msg");
  check("mock: 429 shows a wait message with Retry-After", /about 17 seconds/.test(rl), rl.slice(0, 120));
  await mine.selectOption("#rx-inv select[aria-label='Category']", "8"); await waitCards(3);
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-favorites.png") });

  // unfavorite ON
  await setSettings({ "inventory.unfavorite": true });
  await openPanel("https://www.roblox.com/users/10/favorites/");
  await waitCards(3);
  await mine.waitForFunction(() => document.querySelectorAll("#rx-inv button").length > 0 && [...document.querySelectorAll("#rx-inv .rx-mini")].some((b) => b.textContent === "Unfavorite"), null, { timeout: 8000 });
  check("mock: setting on = an Unfavorite button on each of the 3 cards", (await mine.locator("#rx-inv button:has-text('Unfavorite')").count()) === 3);
  await mine.click("#rx-inv .rx-card:has-text('Fav Hat One') button:has-text('Unfavorite')");
  check("mock: click only asks; nothing deleted yet", deletes.length === 0 && unfavAttempts === 0 && /Remove from your favorites\?/.test(await mine.textContent("#rx-inv .rx-card:has-text('Fav Hat One')")));
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-confirm.png") });
  await mine.click("#rx-inv .rx-card:has-text('Fav Hat One') button:has-text('Cancel')");
  check("mock: Cancel sends nothing", deletes.length === 0 && unfavAttempts === 0 && (await cardsN()) === 3);
  // Low (security report 2026-12-19): a script in the page clicking Unfavorite / "Yes, unfavorite" removes nothing. Fails before the fix.
  await mine.evaluate(() => [...document.querySelectorAll("#rx-inv .rx-card")].find((c) => c.textContent.includes("Fav Gone Three"))?.querySelector(".rx-mini")?.click());
  await mine.waitForTimeout(150);
  const scriptAsk = /Remove from your favorites\?/.test(await mine.textContent("#rx-inv .rx-card:has-text('Fav Gone Three')"));
  await mine.click("#rx-inv .rx-card:has-text('Fav Hat One') button:has-text('Unfavorite')");
  await mine.evaluate(() => [...document.querySelectorAll("#rx-inv button")].find((b) => b.textContent === "Yes, unfavorite")?.click());
  await mine.waitForTimeout(600);
  check("mock: script-made clicks neither open the unfavorite confirm nor confirm it", !scriptAsk && deletes.length === 0 && unfavAttempts === 0 && (await cardsN()) === 3);
  await mine.click("#rx-inv .rx-card:has-text('Fav Hat One') button:has-text('Yes, unfavorite')");
  await waitCards(2);
  check("mock: confirm sends ONE DELETE for that item (after the CSRF handshake) and removes the card", deletes.length === 1 && deletes[0].id === 301 && deletes[0].method === "DELETE" && deletes[0].token === "tok123" && unfavAttempts === 1, JSON.stringify(deletes));
  check("mock: the other favorites were not touched", JSON.stringify(await names(mine)).includes("Fav Limited Two") && JSON.stringify(await names(mine)).includes("Fav Gone Three"));
  // someone else's favorites: no buttons even with the setting on
  await openPanel("https://www.roblox.com/users/99/favorites/");
  await waitCards(3);
  await mine.waitForTimeout(500);
  check("mock: another user's favorites never get an Unfavorite button", (await mine.locator("#rx-inv button:has-text('Unfavorite')").count()) === 0);
  // price lookup failing is visible and retryable
  failDetails = true;
  await openPanel("https://www.roblox.com/users/10/inventory/");
  await waitCards(4);
  await mine.waitForFunction(() => /Prices could not be loaded/.test(document.querySelector("#rx-inv")?.textContent ?? ""), null, { timeout: 8000 });
  check("mock: failed price lookup says so, cards still listed with RAP, Retry button shown", (await mine.isVisible("#rx-inv button:has-text('Retry prices')")) && !/R\$ [\d,]+ · RAP/.test(await mine.textContent("#rx-inv .rx-card:nth-child(1)")));
  failDetails = false;
  await mine.click("#rx-inv button:has-text('Retry prices')");
  await mine.waitForFunction(() => /R\$ 950 · RAP R\$ 1,000/.test(document.querySelector("#rx-inv .rx-card")?.textContent ?? ""), null, { timeout: 8000 });
  check("mock: Retry prices fills the prices in and hides the warning", !(await mine.isVisible("#rx-inv button:has-text('Retry prices')")) && !/Prices could not be loaded/.test(await mine.textContent("#rx-inv")));
  // Count all: the full limiteds list once (10 pages at most), totals over everything
  await mine.keyboard.press("Escape");
  await openPanel("https://www.roblox.com/users/10/inventory/");
  await waitCards(4);
  await mine.waitForSelector("#rx-inv .rx-inv-vals button:has-text('Count all')", { timeout: 8000 });
  check("mock: partial list says so and offers Count all", /Totals cover the 4 limiteds loaded so far/.test(await mine.textContent("#rx-inv .rx-inv-vals")));
  await mine.click("#rx-inv .rx-inv-vals button:has-text('Count all')");
  await mine.waitForFunction(() => !document.querySelector("#rx-inv .rx-inv-vals button") && /Limiteds6/.test(document.querySelector("#rx-inv .rx-inv-vals").textContent), null, { timeout: 8000 }).catch(() => {});
  check("mock: Count all totals all 6 limiteds", /Value39K/.test(await mine.textContent("#rx-inv .rx-inv-vals")) && /Limiteds6/.test(await mine.textContent("#rx-inv .rx-inv-vals")), (await mine.textContent("#rx-inv .rx-inv-vals")).slice(0, 120));
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-values.png") });
  await mine.keyboard.press("Escape");
  // Page mode (inventory.redesign, off by default): the panel in place of Roblox's page content, Close brings it back
  await setSettings({ "inventory.redesign": true });
  await mine.goto("https://www.roblox.com/users/10/inventory/", { waitUntil: "domcontentloaded" });
  await mine.waitForSelector("#rx-inv.rx-inline .rx-card", { timeout: 8000 }).catch(() => {});
  const pm = await mine.evaluate(() => ({ inline: !!document.querySelector("#rx-inv.rx-inline"), dialog: document.querySelector("dialog#rx-inv") !== null, native: getComputedStyle(document.querySelector("#content p")).display, afterH1: document.querySelector("#rx-inv")?.previousElementSibling?.previousElementSibling?.tagName }));
  check("mock: page mode opens the grid inline under the title and hides Roblox's list", pm.inline && !pm.dialog && pm.native === "none" && pm.afterH1 === "H1", JSON.stringify(pm));
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-pagemode.png") });
  await mine.click("#rx-inv .rx-x");
  check("mock: Close in page mode brings Roblox's page back", (await mine.locator("#rx-inv").count()) === 0 && (await mine.isVisible("#content p")) && (await mine.isVisible(".rx-inv-open")));
  await setSettings({ "inventory.redesign": false });
  check("mock: no unexpected state-changing requests", other.length === 0, other.join("|"));
  check("mock: no page errors", merrs.length === 0, merrs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
