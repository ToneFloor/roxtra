// Inventory / favorites panel. Part A: a REAL public inventory, logged out (user 3, read-only GETs; user 1 is private).
// Part B: mocked API for everything that needs a login (own account, archive, unfavorite DELETE: mock only).
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-inventory.mjs
// The panel is a kit window now (a <dialog> in an open shadow root). Its list draws only the cards near the screen, so a check on every
// loaded item walks the whole list (`everyCard`).
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { inParts, choose, press, soon, tick, tipOn, whole } from "./trades-money/steps.mjs";
import { closeWelcome } from "./discover-chat/world.mjs";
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
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** The panel, and what is in it. */
const PANEL = "dialog.k-md:not([role=alertdialog])", OPEN = "#rx-inv-open";
const panel = (page) => page.locator(PANEL), cards = (page) => panel(page).locator(".card"), btn = (page, name) => panel(page).getByRole("button", { name, exact: true });
const names = (page) => cards(page).locator(".nm").allTextContents();
const namesAre = (page, want) => soon(() => names(page), (n) => same(n, want));
const info = (page) => panel(page).locator(".says[role=status]").textContent();
const loaded = async (page) => { const m = /([\d,]+) of ([\d,]+) loaded items/.exec(await info(page)); return { shown: Number(m?.[1].replace(/,/g, "")), all: Number(m?.[2].replace(/,/g, "")) }; };
const search = (page, text) => panel(page).getByRole("searchbox").fill(text);
const alert_ = (page) => page.getByRole("alertdialog");
/** Every card in order, also those that are only drawn when you scroll to them. */
async function everyCard(page) {
  const got = new Map(), box = panel(page).locator(".k-bd");
  await box.evaluate((e) => { e.scrollTop = 0; });
  for (let end = false, i = 0; i < 200; i++) {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // the list draws in the next frame
    await page.waitForTimeout(120);
    for (const [at, c] of await panel(page).locator("[role=listitem][aria-posinset]:not([data-rx-leaving])").evaluateAll((l) => l.map((x) => { const [price, sub] = [...x.querySelectorAll(".line")].map((e) => e.textContent); return [Number(x.getAttribute("aria-posinset")), { name: x.querySelector(".nm").textContent, price, sub, limited: !!x.querySelector(".lim"), text: x.textContent }]; }))) got.set(at, c);
    if (end) break;
    end = await box.evaluate((e) => { e.scrollTop += e.clientHeight * 0.8; return e.scrollTop + e.clientHeight >= e.scrollHeight - 2; });
  }
  await box.evaluate((e) => { e.scrollTop = 0; }); await page.waitForTimeout(150);
  return [...got].sort((a, b) => a[0] - b[0]).map(([, c]) => c);
}
const sortedCopy = (a, cmp) => a.slice().sort(cmp);
await closeWelcome(ctx); // a covered tab draws one frame a second
const step = inParts(check, async () => { const p = ctx.pages().at(-1); if (await alert_(p).count()) await p.keyboard.press("Escape"); });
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
  let sums, exact;
  await step("live: Limiteds", async () => {
  await live.goto("https://www.roblox.com/users/3/inventory/", { waitUntil: "domcontentloaded" });
  await whole(live.locator(`${OPEN} button`), 20000);
  // inside the title, right after its words (trades-money/page/titleButton.ts), so it is measured against the words and not against the whole heading
  const mount = await live.evaluate((id) => { const b = document.querySelector(id), h = document.querySelector("#content h1"), inTitle = b.parentElement === h; if (!inTitle) return { inTitle };
    const words = document.createRange(); words.setStart(h, 0); words.setEndBefore(b); const a = b.getBoundingClientRect(), t = words.getBoundingClientRect();
    return { inTitle, words: words.toString().trim(), gap: Math.round(a.left - t.right), line: a.top < t.bottom && a.bottom > t.top }; }, OPEN);
  check("live: button in the page title (h1 of #content), on its line, right after its words", mount.inTitle && !!mount.words && mount.line && mount.gap >= 0 && mount.gap <= 40, JSON.stringify(mount)); // it stood below the title and pushed the page down
  await live.waitForTimeout(500);
  check("live: nothing requested by Roxtra before the click", ours.length === 0, ours.join(" "));
  await live.screenshot({ path: path.join(OUT, "inventory-live-button.png") });
  await press(live.locator(`${OPEN} button`));
  await soon(() => cards(live).count(), (n) => n >= 5, 25000);
  const collReqs = ours.filter((u) => /assets\/collectibles/.test(u));
  check("live: Limiteds view = ONE collectibles request, no auto page 2", collReqs.length === 1 && /limit=100/.test(collReqs[0]), collReqs.join(" "));
  await soon(() => panel(live).locator(".sums").isVisible(), (v) => v);
  const priced = (await everyCard(live)).map((c) => c.price);
  check("live: limiteds show RAP", priced.length > 0 && priced.every((t) => /RAP R\$ [\d,]+/.test(t)), priced.slice(0, 2).join(" | "));
  sums = (page) => panel(page).locator(".sums > div"), exact = async (page, i) => tipOn(page, sums(page).nth(i)); // the exact amount is in the tip of the total
  const rapTip = await exact(live, 1), overAll = await sums(live).nth(2).locator(".sr").textContent();
  const rapsDom = priced.map((t) => Number(/RAP R\$ ([\d,]+)/.exec(t)[1].replace(/,/g, "")));
  check("live: RAP total equals the sum of the card RAPs", Number(rapTip?.replace(/\D/g, "")) === rapsDom.reduce((a, b) => a + b, 0) && Number(overAll.replace(/,/g, "")) === rapsDom.length, `${rapTip} over ${overAll}, cards ${rapsDom.length}`);
  await soon(async () => await panel(live).locator(".card .pic[src]").count() > 3 && /R\$ [\d,]+ · RAP/.test(await cards(live).first().locator(".line").first().textContent()), (v) => v, 20000);
  await live.screenshot({ path: path.join(OUT, "inventory-live-limiteds.png") });
  });
  await step("live: sorting", async () => {
  // sort by name
  await choose(live, panel(live), /^Sort/, "Name: A to Z");
  const byName = (await everyCard(live)).map((c) => c.name);
  const cmp = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  check("live: Name A-Z order", JSON.stringify(byName) === JSON.stringify(sortedCopy(byName, cmp)) && byName.length > 3, byName.slice(0, 3).join(" | "));
  await choose(live, panel(live), /^Sort/, "Highest RAP");
  const rapOrder = (await everyCard(live)).map((c) => Number(/RAP R\$ ([\d,]+)/.exec(c.price)?.[1].replace(/,/g, "") ?? -1));
  check("live: RAP high to low order", JSON.stringify(rapOrder) === JSON.stringify(sortedCopy(rapOrder, (a, b) => b - a)), rapOrder.slice(0, 4).join(","));
  });
  let first, total;
  await step("live: search", async () => {
  // search
  first = (await names(live))[0].split(/\s+/)[0];
  total = (await loaded(live)).all;
  await search(live, first.toLowerCase());
  await live.waitForTimeout(700);
  const hit = (await everyCard(live)).map((c) => c.name);
  check("live: search narrows to matching names", hit.length > 0 && hit.length <= total && hit.every((n) => n.toLowerCase().includes(first.toLowerCase())), `${first}: ${hit.length}/${total}`);
  await search(live, "");
  });
  let nLim, nAll;
  await step("live: head accessories", async () => {
  // Head accessories (v2 inventory, acquired dates, catalog prices)
  await choose(live, panel(live), /^Category/, /^Head accessories/);
  await soon(() => panel(live).locator(".card .small", { hasText: /Got \w/ }).count(), (n) => n >= 5, 25000);
  // Roblox limits how often one computer may ask for prices. Then the panel has to say so and offer another try; that is pressed after a minute, at most twice
  // they come in several answers and one of them can be refused: the card that is judged below must have its price too
  const OFF = "Next Level Blue Headphones", priced = () => soon(async () => { const all = await everyCard(live); return all.some((c) => c.limited) && all.some((c) => c.name.includes(OFF) && /Off sale|Free|R\$/.test(c.text)); }, (v) => v, 25000), retry = btn(live, "Try prices again");
  for (let left = 2; !await priced() && left; left--) {
    const says = await retry.isVisible() && /Couldn't load some prices\./.test(await panel(live).innerText());
    check("live: prices that did not come are named, with a way to try again", says); if (!says) break;
    await live.waitForTimeout(60_000); await press(retry);
  }
  const invReqs = ours.filter((u) => /v2\/users\/3\/inventory\/8/.test(u));
  check("live: Head accessories = ONE inventory request (limit=100)", invReqs.length === 1 && /limit=100&sortOrder=Desc/.test(invReqs[0]), invReqs.join(" "));
  const headCards = await everyCard(live);
  const got = headCards.map((c) => c.sub).filter((t) => /\bGot [A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(t)); // the line can say the creator first
  check("live: acquired dates shown", got.length >= 5, got.slice(0, 2).join(" | "));
  const gotSorted = headCards.map((c) => Date.parse(/Got (.+)$/.exec(c.sub)?.[1]));
  check("live: default order is newest acquired first", gotSorted.length > 4 && gotSorted.every((t, i) => t > 0 && (!i || t <= gotSorted[i - 1])), gotSorted.slice(0, 3).join(","));
  const offCard = headCards.find((c) => c.name.includes(OFF))?.text ?? null;
  check("live: an off-sale item reads 'Off sale', not 'Free' (Roblox sends price 0 for it)", offCard != null && /Off sale/.test(offCard) && !/Free/.test(offCard), (offCard ?? "card not found").slice(0, 70));
  nLim = headCards.filter((c) => c.limited).length, nAll = headCards.length;
  check("live: catalog marks some items LIMITED", nLim > 0 && nLim < nAll && nAll === (await loaded(live)).all, `${nLim}/${nAll} of ${(await loaded(live)).all}`);
  await tick(panel(live), "Limiteds only", true);
  await live.waitForTimeout(500);
  const limOnly = (await everyCard(live)).map((c) => c.limited);
  check("live: Limiteds only keeps just the limiteds", limOnly.length === nLim && limOnly.every(Boolean), `${limOnly.length} vs ${nLim}`);
  await tick(panel(live), "Limiteds only", false);
  await soon(() => panel(live).locator(".card .pic[src]").count(), (n) => n > 0, 15000);
  await live.screenshot({ path: path.join(OUT, "inventory-live-head.png") });
  });
  let csv;
  await step("live: CSV", async () => {
  const [dl] = await Promise.all([live.waitForEvent("download"), press(btn(live, "Download CSV"))]);
  const file = path.join(OUT, "inv.csv"); await dl.saveAs(file);
  csv = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  check("live: CSV has header + every shown row", csv.startsWith("Name,Asset ID,") && (csv.match(/\r\n/g) ?? []).length === nAll + 1, `lines=${(csv.match(/\r\n/g) ?? []).length} cards=${nAll}`);
  check("live: no non-GET requests (except catalog details lookup)", liveNonGet.length === 0, liveNonGet.join("|"));
  });
  let only;
  await step("live: private with Limiteds", async () => {
  // user 1: can-view says false but the limiteds are still listed (real collectibles call; can-view answer is mocked to avoid its 1/min limit)
  await live.route(/inventory\.roblox\.com\/v1\/users\/1\/can-view-inventory/, (r) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" }, body: '{"canView":false}' }));
  await live.goto("https://www.roblox.com/users/1/inventory/", { waitUntil: "domcontentloaded" });
  await press(live.locator(`${OPEN} button`), 20000);
  await soon(() => cards(live).count(), (n) => n >= 5, 25000);
  // one category is no choice: the menu says which one and can't be opened
  only = async (page) => { const c = panel(page).getByRole("button", { name: /^Category/ }); return await c.isDisabled() && /Limiteds/.test(await c.getAttribute("aria-label")); };
  check("live: private inventory with public limiteds = banner + limiteds only", await only(live) && /private/i.test(await info(live)), await info(live));
  await live.screenshot({ path: path.join(OUT, "inventory-live-private-limiteds.png") });
  });
  await step("live: private", async () => {
  // user 2: nothing visible at all (real 403)
  await live.goto("https://www.roblox.com/users/2/inventory/", { waitUntil: "domcontentloaded" });
  await press(live.locator(`${OPEN} button`), 20000);
  await whole(panel(live).getByText("This inventory is private"), 20000);
  check("live: fully private inventory shows a clear message and no cards", (await cards(live).count()) === 0 && (await btn(live, "Load more").count()) === 0);
  await live.screenshot({ path: path.join(OUT, "inventory-live-private.png") });
  });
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

  const openPanel = async (url) => { await mine.goto(url, { waitUntil: "domcontentloaded" }); await press(mine.locator(`${OPEN} button`)); };
  const P = panel(mine), cardsN = () => cards(mine).count(), cardOf = (name) => cards(mine).filter({ hasText: name });
  const waitCards = (n, ms) => soon(cardsN, (k) => k === n, ms);
  const HIDE = "Hide on this device", SHOW = "Unhide", BIN = "Remove from favorites";
  let stat;
  await step("Limiteds", async () => {

  // limiteds (default) + private + paging
  await mine.goto("https://www.roblox.com/users/10/inventory/", { waitUntil: "domcontentloaded" });
  await whole(mine.locator(`${OPEN} button`));
  await mine.waitForTimeout(500);
  check("mock: nothing requested before the click", collReqs2.length === 0 && invReqs2.length === 0 && canViewReqs.length === 0 && detPosts.length === 0);
  await press(mine.locator(`${OPEN} button`));
  await waitCards(4);
  check("mock: first open = 1 collectibles page of 4 (no auto page 2), can-view asked once", collReqs2.length === 1 && canViewReqs.length === 1 && /limit=100/.test(collReqs2[0]), collReqs2.join(" "));
  await whole(sums(mine).first());
  const part = { rap: await exact(mine, 1), text: await P.locator(".head").innerText() };
  check("mock: RAP total 10,000 over the 4 loaded so far, and it says so", part.rap === "R$ 10,000" && /At least/.test(part.text) && /Covers the 4 loaded Limiteds/.test(part.text), JSON.stringify(part));
  const t1 = await cards(mine).nth(2).textContent();
  check("mock: serial + on-hold shown on cards", /#42 of 5,000/.test(await cards(mine).nth(1).textContent()) && /On hold/.test(t1), t1.slice(0, 80));
  await press(btn(mine, "Load more"));
  await waitCards(6);
  check("mock: Load more fetched page 2 with the cursor", collReqs2.length === 2 && /cursor=c4/.test(collReqs2[1]), collReqs2[1]);
  await soon(() => info(mine), (t) => /6 of 6 loaded items/.test(t));
  const rap2 = await exact(mine, 1);
  check("mock: RAP total 21,000 after both pages, 'everything Roblox gave'", rap2 === "R$ 21,000" && /That is everything Roblox gave/.test(await info(mine)), `${rap2} ${await info(mine)}`);
  check("mock: no Load more at the end", (await btn(mine, "Load more").count()) === 0);
  // Rolimons values in the Limiteds view (inventory.values, default on)
  await soon(() => sums(mine).first().locator("b .sr").textContent(), (t) => t === "R$ 39,000");
  stat = async (i) => [await sums(mine).nth(i).locator(".muted:not(.num)").textContent(), await sums(mine).nth(i).locator("b .sr").textContent()];
  const vals = { stats: [[...await stat(0), await exact(mine, 0)], [...await stat(1), await exact(mine, 1)], await stat(2)],
    best: await P.locator(".best .tile > a:first-child").evaluateAll((l) => l.map((a) => /catalog\/(\d+)/.exec(a.href)?.[1])), rol: await P.locator(".best .tile > a.ext").evaluateAll((l) => l.map((a) => a.href)),
    usd: await P.locator(".sums .muted.num .sr").allTextContents(), count: await btn(mine, "Count all").isVisible(), num: await sums(mine).first().locator("b").evaluate((e) => getComputedStyle(e).fontVariantNumeric) };
  check("mock: Limiteds view totals: Value 39,000 / RAP 21,000 / 6 limiteds, exact amounts in tooltips", JSON.stringify(vals.stats) === JSON.stringify([["Value", "R$ 39,000", "R$ 39,000. What this many Robux cost to buy at $0.0125 each. Not a sale price."], ["RAP", "R$ 21,000", "R$ 21,000"], ["Limiteds", "6"]]) && /tabular-nums/.test(vals.num), JSON.stringify(vals));
  check("mock: dollars (limiteds.usd) once, beside Value and not beside RAP", vals.usd.join("|") === "≈ $487.50", vals.usd.join("|"));
  check("mock: best items strip by Value (projected F first, then A), each with a Rolimons link", JSON.stringify(vals.best) === JSON.stringify(["206", "201", "205", "204", "203", "202"]) && vals.rol.length === 6 && vals.rol.every((h) => /^https:\/\/www\.rolimons\.com\/item\/\d+$/.test(h)) && !vals.count, JSON.stringify(vals));
  const chipsA = await cardOf("Limited A").locator(".marks > *").allTextContents();
  check("mock: per-card Value + demand chips", JSON.stringify(chipsA) === JSON.stringify(["Value R$ 5,000", "High demand"]), JSON.stringify(chipsA));
  });
  await step("sort by value", async () => {
  await choose(mine, P, /^Sort/, "Highest value");
  const byValue = ["Limited F", "Limited A", "Limited E", "Limited D", "Limited C", "Limited B"], vn = await namesAre(mine, byValue);
  check("mock: Value sort (F 20K, A 5K, E 5K by RAP, D, C, B)", same(vn, byValue), vn.join(" | "));
  check("mock: Rolimons table read through the worker once", rolCalls === 1, String(rolCalls));
  await choose(mine, P, /^Sort/, "Newest first");
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-limiteds.png") });
  });
  let n;
  await step("head accessories", async () => {

  // head accessories: paging, acquired sort, server order flip, price sort, limited filter
  await choose(mine, P, /^Category/, /^Head accessories/);
  await waitCards(5);
  check("mock: head accessories page 1 requested newest-first", invReqs2.length === 1 && /sortOrder=Desc/.test(invReqs2[0]) && !/cursor/.test(invReqs2[0]), invReqs2.join(" "));
  await soon(() => P.locator(".card .lim").count(), (n) => n === 1);
  check("mock: one catalog lookup for that page (5 ids), Limited badge from it", detPosts.length === 3 && detPosts.at(-1).length === 5 && JSON.stringify(detPosts.at(-1)) === "[101,102,103,104,105]", JSON.stringify(detPosts));
  await mine.waitForTimeout(500);
  n = await names(mine);
  check("mock: traded limited (#105, updated 2026-08) is the NEWEST acquisition", n[0] === "Gamma Limited" && (await cards(mine).first().textContent()).includes("Got Aug 15, 2026"), n.join(" | "));
  await press(btn(mine, "Load more"));
  await waitCards(8);
  check("mock: page 2 used the cursor", /cursor=c5/.test(invReqs2.at(-1)), invReqs2.at(-1));
  await mine.waitForTimeout(500); // cards on their way out are still there for a moment
  n = await names(mine);
  check("mock: newest-acquired order over all 8", JSON.stringify(n) === JSON.stringify(["Gamma Limited", "Zeta Hat", "alpha Cap", '=HYPERLINK("http://x"),evil', "Beta, Red", "Delta", "Epsilon Limited", "Eta Free"]), n.join(" | "));
  });
  let before;
  await step("sorting", async () => {
  await choose(mine, P, /^Sort/, "Price: high to low");
  await mine.waitForTimeout(500); // cards on their way out are still there for a moment
  n = await names(mine);
  check("mock: price high-to-low uses resale for limiteds, off-sale last", JSON.stringify(n) === JSON.stringify(["Gamma Limited", "Epsilon Limited", "Zeta Hat", "Delta", "alpha Cap", '=HYPERLINK("http://x"),evil', "Eta Free", "Beta, Red"]), n.join(" | "));
  const txt104 = await cards(mine).nth(7).textContent();
  check("mock: off-sale shown, free shown", /Off sale/.test(txt104) && /Free/.test(await cards(mine).nth(6).textContent()), txt104.slice(0, 60));
  await choose(mine, P, /^Sort/, "Name: A to Z");
  await mine.waitForTimeout(500); // cards on their way out are still there for a moment
  n = await names(mine);
  check("mock: name sort is case-insensitive (punctuation first, then alpha, Beta, Delta)", n[0].startsWith("=HYPERLINK") && n[1] === "alpha Cap" && n[2] === "Beta, Red" && n[3] === "Delta", n.slice(0, 4).join(" | "));
  before = invReqs2.length;
  await choose(mine, P, /^Sort/, "Oldest first");
  await waitCards(5);
  check("mock: Oldest reloads from Roblox in Asc order (so the loaded set really starts at the oldest)", invReqs2.length === before + 1 && /sortOrder=Asc/.test(invReqs2.at(-1)), invReqs2.at(-1));
  await mine.waitForTimeout(500); // cards on their way out are still there for a moment
  n = await names(mine);
  check("mock: oldest-acquired first = Eta Free", n[0] === "Eta Free" && n[1] === "Epsilon Limited", n.join(" | "));
  await choose(mine, P, /^Sort/, "Newest first"); await waitCards(5);
  await press(btn(mine, "Load more")); await waitCards(8);
  });
  await step("filters", async () => {
  await tick(P, "Limiteds only", true);
  await mine.waitForTimeout(500); // cards on their way out are still there for a moment
  n = await names(mine);
  check("mock: Limiteds only = the two limiteds", n.length === 2 && n.every((x) => /Limited/.test(x)), n.join(" | "));
  await tick(P, "Limiteds only", false);
  await search(mine, "RED beta"); await mine.waitForTimeout(600);
  check("mock: multi-word search is case-insensitive", JSON.stringify(await names(mine)) === JSON.stringify(["Beta, Red"]));
  await search(mine, "");
  await mine.waitForTimeout(300);
  });
  await step("hidden items", async () => {

  // archive (local only)
  check("mock: archive buttons present, no Unfavorite on inventory", (await cards(mine).getByRole("button", { name: HIDE }).count()) === 8 && (await P.getByRole("button", { name: BIN }).count()) === 0);
  await press(cardOf("Delta").getByRole("button", { name: HIDE }));
  await waitCards(7);
  check("mock: archived item leaves the grid and is counted", !(await names(mine)).includes("Delta") && /1 hidden by you/.test(await info(mine)));
  check("mock: archive saved locally (asset id 106) and no Roblox archive request", JSON.stringify((await getArchive())["10"]) === "[106]" && archiveReqs.length === 0, JSON.stringify(await getArchive()));
  await tick(P, "Show hidden items", true);
  await waitCards(8);
  check("mock: Show hidden items brings it back, dimmed, with Unhide", (await P.locator(".card.off").count()) === 1 && (await P.getByRole("button", { name: SHOW, exact: true }).count()) === 1);
  await tick(P, "Show hidden items", false);
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-head.png") });
  // csv of the filtered view, with guards
  await tick(P, "Show hidden items", true);
  });
  await step("CSV", async () => {
  const [dl2] = await Promise.all([mine.waitForEvent("download"), press(btn(mine, "Download CSV"))]);
  const f2 = path.join(OUT, "inv2.csv"); await dl2.saveAs(f2);
  const csv2 = fs.readFileSync(f2, "utf8").replace(/^﻿/, "");
  check("mock: CSV header + 8 rows, formula guarded, comma quoted, archived flag", csv2.startsWith("Name,Asset ID,") && (csv2.match(/\r\n/g) ?? []).length === 9 && csv2.includes(`"'=HYPERLINK(""http://x""),evil"`) && csv2.includes('"Beta, Red"') && /Delta,106,5106,,,2022-01-01T12:00:00.000Z,70,,false,false,,true\r\n/.test(csv2), csv2.split("\r\n")[6]);
  check("mock: filename", /^roxtra-inventory-head-accessories-\d{4}-\d\d-\d\d\.csv$/.test(dl2.suggestedFilename()), dl2.suggestedFilename());
  await tick(P, "Show hidden items", false);
  });
  await step("hidden items after a reload", async () => {
  // survives reload
  await openPanel("https://www.roblox.com/users/10/inventory/");
  await choose(mine, P, /^Category/, /^Head accessories/);
  await waitCards(5);
  await press(btn(mine, "Load more")); await waitCards(7);
  check("mock: archive persists after a page reload", !(await names(mine)).includes("Delta") && /1 hidden by you/.test(await info(mine)));
  await tick(P, "Show hidden items", true);
  await press(cardOf("Delta").getByRole("button", { name: SHOW, exact: true }));
  await mine.waitForTimeout(300);
  check("mock: Restore clears it from storage", (await getArchive()) === undefined || !(await getArchive())["10"], JSON.stringify(await getArchive()));
  await tick(P, "Show hidden items", false);
  await press(cardOf("Delta").getByRole("button", { name: HIDE }));
  });
  await step("unhide all, and undo", async () => {
  await soon(getArchive, (x) => x?.["10"]?.length === 1); // our own save first: the next line writes the whole record
  await sw.evaluate(async () => { const k = "roxtra.inventory.archive"; const g = (await chrome.storage.local.get(k))[k] ?? {}; await chrome.storage.local.set({ [k]: { ...g, 77: [1, 2] } }); });
  await waitCards(7);
  await press(btn(mine, "Unhide all"));
  await soon(getArchive, (a) => !a?.["10"]); await waitCards(8);
  check("mock: Unhide all brings Delta back at once, another account's hidden items stay hidden", JSON.stringify(await getArchive()) === '{"77":[1,2]}' && (await names(mine)).includes("Delta"), JSON.stringify(await getArchive()));
  await press(mine.getByRole("button", { name: "Undo" }).first()); // the newest message stands on top: the one about hiding may still be there
  await soon(getArchive, (a) => !!a?.["10"]); await waitCards(7);
  check("mock: Undo hides exactly the same again", JSON.stringify(await getArchive()) === '{"10":[106],"77":[1,2]}' && !(await names(mine)).includes("Delta"), JSON.stringify(await getArchive()));
  });
  await step("other people's inventories", async () => {
  // private (mock) + escape
  await mine.keyboard.press("Escape");
  await P.waitFor({ state: "detached", timeout: 3000 }).catch(() => {}); // the panel fades out before it is removed
  check("mock: Escape closes the panel", (await P.count()) === 0);
  const invBefore = invReqs2.length;
  await openPanel("https://www.roblox.com/users/12/inventory/");
  await waitCards(4);
  check("mock: can-view false but limiteds listed = banner, Limiteds only, no v2 inventory request", await only(mine) && /still lists its Limiteds/.test(await info(mine)) && invReqs2.length === invBefore);
  await mine.keyboard.press("Escape");
  await openPanel("https://www.roblox.com/users/11/inventory/");
  await whole(P.getByText("This inventory is private"));
  check("mock: collectibles 403 = clear private message, no cards, banner hidden, no Load more", invReqs2.length === invBefore && (await cardsN()) === 0 && (await btn(mine, "Load more").count()) === 0 && (await info(mine)) === "");
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-private.png") });
  });
  await step("favorites", async () => {

  // favorites: unfavorite OFF by default
  await mine.goto("https://www.roblox.com/users/10/favorites/", { waitUntil: "domcontentloaded" });
  await whole(mine.locator(`${OPEN} button`));
  check("mock: favorites button label", (await mine.locator(`${OPEN} button`).innerText()).trim() === "Browse favorites");
  await press(mine.locator(`${OPEN} button`));
  await waitCards(3);
  check("mock: favorites load 1 request for Head accessories", favReqs.length === 1 && /favorites\/8\?limit=100$/.test(favReqs[0]), favReqs.join(" "));
  check("mock: unfavorite is OFF by default (no button)", (await P.getByRole("button", { name: BIN }).count()) === 0);
  await choose(mine, P, /^Sort/, "Price: high to low");
  await mine.waitForTimeout(500); // cards on their way out are still there for a moment
  n = await names(mine);
  check("mock: favorites price sort (limited favorite uses lowest price 700)", JSON.stringify(n) === JSON.stringify(["Fav Limited Two", "Fav Hat One", "Fav Gone Three"]), n.join(" | "));
  await choose(mine, P, /^Sort/, "Oldest first");
  await mine.waitForTimeout(500);
  check("mock: favorites sort by item age", JSON.stringify(await names(mine)) === JSON.stringify(["Fav Limited Two", "Fav Hat One", "Fav Gone Three"]));
  await search(mine, "limited"); await mine.waitForTimeout(600);
  check("mock: favorites search", JSON.stringify(await names(mine)) === JSON.stringify(["Fav Limited Two"]));
  await search(mine, "");
  await tick(P, "Limiteds only", true);
  await waitCards(1);
  check("mock: favorites Limiteds only", (await cardsN()) === 1); await tick(P, "Limiteds only", false);
  check("mock: no archive control on favorites", (await P.getByRole("checkbox", { name: "Show hidden items" }).count()) === 0);
  });
  await step("a rate limit", async () => {
  await choose(mine, P, /^Category/, /^Classic shirts/);
  await whole(P.getByRole("alert"));
  const rl = await P.getByRole("alert").innerText();
  check("mock: 429 shows a wait message with Retry-After", /limiting requests/.test(rl) && /about 17 seconds/.test(rl), rl.slice(0, 120));
  await choose(mine, P, /^Category/, /^Head accessories/); await waitCards(3, 25000); // nothing is asked before the 17 seconds are over
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-favorites.png") });
  });
  await step("removing a favorite", async () => {

  // unfavorite ON
  await setSettings({ "inventory.unfavorite": true });
  await openPanel("https://www.roblox.com/users/10/favorites/");
  await waitCards(3);
  await soon(() => P.getByRole("button", { name: BIN }).count(), (n) => n === 3);
  check("mock: setting on = an Unfavorite button on each of the 3 cards", (await P.getByRole("button", { name: BIN }).count()) === 3);
  const bin = (name) => cardOf(name).getByRole("button", { name: BIN }), yes = alert_(mine).getByRole("button", { name: "Remove", exact: true });
  await press(bin("Fav Hat One"));
  await whole(alert_(mine));
  const asks = await alert_(mine).innerText();
  check("mock: click only asks; nothing deleted yet", deletes.length === 0 && unfavAttempts === 0 && /Remove this favorite\?/.test(asks) && /Fav Hat One/.test(asks), asks);
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-confirm.png") });
  await press(alert_(mine).getByRole("button", { name: "Cancel" })); await alert_(mine).waitFor({ state: "detached" });
  check("mock: Cancel sends nothing", deletes.length === 0 && unfavAttempts === 0 && (await cardsN()) === 3);
  // Low (security report 2026-12-19): a script in the page clicking Unfavorite / "Yes, unfavorite" removes nothing. Fails before the fix.
  await bin("Fav Gone Three").evaluate((b) => b.click());
  await mine.waitForTimeout(500);
  const scriptAsk = await alert_(mine).count() > 0;
  await press(bin("Fav Hat One"));
  await whole(yes); await soon(() => yes.isEnabled(), (v) => v, 3000); // it sleeps for the first half second
  await yes.evaluate((b) => b.click());
  await mine.waitForTimeout(600);
  check("mock: script-made clicks neither open the unfavorite confirm nor confirm it", !scriptAsk && deletes.length === 0 && unfavAttempts === 0 && (await cardsN()) === 3);
  await press(yes);
  await waitCards(2);
  check("mock: confirm sends ONE DELETE for that item (after the CSRF handshake) and removes the card", deletes.length === 1 && deletes[0].id === 301 && deletes[0].method === "DELETE" && deletes[0].token === "tok123" && unfavAttempts === 1, JSON.stringify(deletes));
  check("mock: the other favorites were not touched", JSON.stringify(await names(mine)).includes("Fav Limited Two") && JSON.stringify(await names(mine)).includes("Fav Gone Three"));
  });
  await step("other people's favorites", async () => {
  // someone else's favorites: no buttons even with the setting on
  await openPanel("https://www.roblox.com/users/99/favorites/");
  await waitCards(3);
  await mine.waitForTimeout(500);
  check("mock: another user's favorites never get an Unfavorite button", (await P.getByRole("button", { name: BIN }).count()) === 0);
  });
  await step("prices that fail", async () => {
  // price lookup failing is visible and retryable
  failDetails = true;
  await openPanel("https://www.roblox.com/users/10/inventory/");
  await waitCards(4);
  const again = btn(mine, "Try prices again");
  await whole(again, 15000).catch(() => {});
  const bare = await cards(mine).first().textContent();
  check("mock: failed price lookup says so, cards still listed with RAP, Retry button shown", /Couldn't load some prices/.test(await info(mine)) && await again.isVisible() && /RAP R\$ 1,000/.test(bare) && !/R\$ [\d,]+ · RAP/.test(bare), `${await info(mine)} | ${bare}`);
  failDetails = false;
  await press(again);
  const filled = await soon(() => cards(mine).first().textContent(), (t) => /R\$ 950 · RAP R\$ 1,000/.test(t));
  check("mock: Try prices again fills the prices in and hides the warning", /R\$ 950 · RAP R\$ 1,000/.test(filled) && !(await again.isVisible()) && !/Couldn't load some prices/.test(await info(mine)), filled);
  });
  await step("Count all", async () => {
  // Count all: the full limiteds list once (10 pages at most), totals over everything
  await mine.keyboard.press("Escape");
  await openPanel("https://www.roblox.com/users/10/inventory/");
  await waitCards(4);
  await whole(btn(mine, "Count all"));
  check("mock: partial list says so and offers Count all", /Covers the 4 loaded Limiteds/.test(await P.locator(".head").innerText()) && /At least/.test(await P.locator(".head").innerText()));
  await press(btn(mine, "Count all"));
  await soon(async () => await sums(mine).nth(2).locator(".sr").textContent() === "6" && !await btn(mine, "Count all").isVisible(), (v) => v);
  const counted = [await stat(0), await stat(2)];
  check("mock: Count all totals all 6 limiteds", same(counted, [["Value", "R$ 39,000"], ["Limiteds", "6"]]) && !await btn(mine, "Count all").isVisible(), JSON.stringify(counted));
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-values.png") });
  await mine.keyboard.press("Escape");
  });
  await step("in the page", async () => {
  // Page mode (inventory.redesign, off by default): the panel in place of Roblox's page content, Close brings it back
  await setSettings({ "inventory.redesign": true });
  await mine.goto("https://www.roblox.com/users/10/inventory/", { waitUntil: "domcontentloaded" });
  await whole(mine.locator("#rx-inv .card").first()).catch(() => {});
  const pm = { inline: await mine.locator("#rx-inv .card").count() > 0, dialog: await P.count() > 0, ...await mine.evaluate(() => ({ native: getComputedStyle(document.querySelector("#content p")).display, afterH1: document.querySelector("#rx-inv")?.previousElementSibling?.tagName })) };
  check("mock: page mode opens the grid inline under the title and hides Roblox's list", pm.inline && !pm.dialog && pm.native === "none" && pm.afterH1 === "H1", JSON.stringify(pm));
  await mine.screenshot({ path: path.join(OUT, "inventory-mock-pagemode.png") });
  await press(mine.locator(`${OPEN} button`)); // the button in the title line opens and closes it
  await mine.locator("#rx-inv").waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  check("mock: closing page mode brings Roblox's page back", (await mine.locator("#rx-inv").count()) === 0 && (await mine.isVisible("#content p")) && (await mine.locator(`${OPEN} button`).isVisible()));
  });
  await setSettings({ "inventory.redesign": false });
  check("mock: no unexpected state-changing requests", other.length === 0, other.join("|"));
  check("mock: no page errors", merrs.length === 0, merrs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
