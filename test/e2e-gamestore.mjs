// Store tools on a game page. Since 2026-12-19 they live INSIDE Roblox's own Store tab (#tab-store / #store) as a toolbar at the top
// of that pane (#store > #rx-store.rx-gs-in); ROXTRA's separate "Store tools" tab (#tab-rx-store) is only the fallback when Roblox has
// no Store tab (Part C).
// Part A: the real public page (logged out) with the REAL game-passes / developer-products APIs: no separate tab, toolbar in Roblox's
//         Store tab, passes, sort, search, sale filter, developer products on click, nothing requested before the Store tab is opened,
//         no spending button when logged out. Headless logged out, Roblox's own Store pane stays EMPTY, so every pass shows as a
//         ROXTRA card under the toolbar there.
// Part B: the same page with a FAKED sign-in (user-data meta) and mocked answers: owned state, with-Plus price, total spent (paged, capped),
//         then MOCK Roblox store cards injected into #store (Roblox's logged-in markup is not verified, so the mock is generic): the
//         toolbar filters / sorts those cards, adds the inline Plus line, and survives Roblox re-rendering the pane.
//         (private servers moved to the server browser: see e2e-servers.mjs). Nothing touches a real account.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-gs-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const GAME = "https://www.roblox.com/games/920587237/Adopt-Me";
const ignorable = (e) => /ResizeObserver|Script error|Failed to fetch|NetworkError|rotating-client-service/i.test(e.message ?? String(e));
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS" };
const json = (route, body, status = 200) => route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: pre }) : route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const names = (p) => p.$$eval("#rx-store .rx-gs > .rx-gs-list:first-child .rx-gs-card .nm", (e) => e.map((x) => x.textContent));

try {
  // ───────────── Part A: real public page, logged out ─────────────
  await setSettings({ "plus.showFor": "member" });
  const a = await ctx.newPage(); const errsA = [];
  // Roblox's own tab script throws "Maximum call stack size exceeded" (js.rbxcdn.com) when any tab is clicked in headless logged-out Chromium, even with no extension loaded: not ours
  a.on("pageerror", (e) => { if (!ignorable(e) && !/rbxcdn\.com/.test(String(e.stack))) errsA.push(e.message + " @ " + String(e.stack).split("\n").slice(0, 6).join(" / ")); });
  const apiCalls = []; a.on("request", (r) => { if (/game-passes|developer-products|transaction-records|private-servers|vip-servers/.test(r.url())) apiCalls.push(r.url()); });
  await a.goto(GAME, { waitUntil: "domcontentloaded" });
  await a.waitForSelector("#tab-store", { timeout: 30000 });
  await a.waitForTimeout(2500);
  // the old separate tab must NOT be added when Roblox has its own Store tab (they looked duplicated)
  check("no separate Store tools tab next to Roblox's Store tab", (await a.locator("#tab-rx-store").count()) === 0 && (await a.locator("#rx-store").count()) === 0, await a.$eval("#horizontal-tabs", (e) => e.textContent.replace(/\s+/g, " ").trim()));
  check("nothing requested before the Store tab is opened", apiCalls.length === 0, apiCalls.join(" "));
  await a.click("#tab-store a");
  await a.waitForSelector("#rx-store .rx-gs-card", { timeout: 30000 });
  check("toolbar sits at the top of Roblox's Store pane", await a.$eval("#rx-store", (e) => e.parentElement?.id === "store" && e.parentElement.firstElementChild === e));
  const passCalls = apiCalls.filter((u) => /game-passes/.test(u));
  check("one game-passes request with passView=Full", passCalls.length === 1 && /passView=Full/.test(passCalls[0]), passCalls.join(" "));
  check("no spending / private-server / transaction requests logged out", !apiCalls.some((u) => /transaction-records|private-servers|vip-servers/.test(u)));
  // compact toolbar: no headings inside Roblox's tab; Developer products is a button, no spending button logged out
  const tools = await a.$$eval("#rx-store .rx-gs > .rx-gs-list:first-child > .rx-gs-bar button", (e) => e.map((x) => x.textContent));
  check("logged out: toolbar offers Developer products only (no spending)", JSON.stringify(tools) === JSON.stringify(["Developer products"]) && (await a.locator("#rx-store h3").count()) === 0, tools.join("|"));
  const counts = await a.textContent("#rx-store .rx-gs-list .rx-gs-sub");
  check("count line is real (live API)", /\d+ loaded: \d+ on sale, \d+ off sale/.test(counts), counts);
  const onSale = Number(/(\d+) on sale/.exec(counts)[1]), total = Number(/(\d+) loaded/.exec(counts)[1]);
  check("default filter is On sale: card count == on-sale count", (await a.locator("#rx-store .rx-gs > .rx-gs-list:first-child .rx-gs-card").count()) === Math.min(24, onSale), `cards=${await a.locator("#rx-store .rx-gs > .rx-gs-list:first-child .rx-gs-card").count()} onSale=${onSale}`);
  check("no 'With Plus' price when logged out and setting is 'only when I have Plus'", (await a.locator("#rx-store .pl").count()) === 0);
  check("no Owned filter option logged out", !(await a.$$eval("#rx-store select[aria-label='Sale filter'] option", (o) => o.map((x) => x.value))).includes("owned"));
  // sort by price both ways
  const prices = () => a.$$eval("#rx-store .rx-gs > .rx-gs-list:first-child .rx-gs-card .pr", (e) => e.map((x) => Number(x.textContent.replace(/[^\d]/g, "")) || 0));
  await a.selectOption("#rx-store select[aria-label='Sort']", "priceAsc");
  const asc = await prices();
  check("price low to high is ascending", asc.length > 1 && asc.every((v, i) => i === 0 || v >= asc[i - 1]), asc.join(","));
  await a.selectOption("#rx-store select[aria-label='Sort']", "priceDesc");
  const desc = await prices();
  check("price high to low is descending", desc.length > 1 && desc.every((v, i) => i === 0 || v <= desc[i - 1]) && desc[0] === asc[asc.length - 1], desc.join(","));
  await a.selectOption("#rx-store select[aria-label='Sort']", "nameAsc");
  const nm = await names(a);
  check("name A to Z", nm.length > 1 && nm.every((v, i) => i === 0 || v.localeCompare(nm[i - 1], undefined, { sensitivity: "base", numeric: true }) >= 0), nm.join("|"));
  // filter: All shows more (or equal), Off sale shows only off sale chips
  await a.selectOption("#rx-store select[aria-label='Sale filter']", "all");
  const allCount = await a.locator("#rx-store .rx-gs > .rx-gs-list:first-child .rx-gs-card").count();
  check("filter All shows every pass (up to 24 per page)", allCount === Math.min(24, total), `${allCount} vs ${total}`);
  await a.selectOption("#rx-store select[aria-label='Sale filter']", "offSale");
  const offChips = await a.$$eval("#rx-store .rx-gs > .rx-gs-list:first-child .rx-gs-card", (c) => c.map((x) => !!x.querySelector(".pr.off")));
  check("filter Off sale shows only off-sale passes", offChips.length === Math.min(24, total - onSale) && offChips.every(Boolean), `${offChips.length}`);
  await a.selectOption("#rx-store select[aria-label='Sale filter']", "discounted");
  check("filter Discounted: matches the count line", (await a.locator("#rx-store .rx-gs > .rx-gs-list:first-child .rx-gs-card").count()) === Number(/(\d+) discounted/.exec(await a.textContent("#rx-store .rx-gs-list .rx-gs-sub"))?.[1] ?? 0));
  await a.selectOption("#rx-store select[aria-label='Sale filter']", "onSale");
  // search
  const first = (await names(a))[0];
  await a.fill("#rx-store .rx-gs > .rx-gs-list:first-child input[type=search]", first.slice(0, 5).toUpperCase());
  const found = await names(a);
  check("search is case-insensitive and keeps the match", found.length >= 1 && found.includes(first), found.join("|"));
  await a.fill("#rx-store .rx-gs > .rx-gs-list:first-child input[type=search]", "zzzzqqqq");
  check("search with no match says so", (await a.locator("#rx-store .rx-gs > .rx-gs-list:first-child .rx-gs-card").count()) === 0 && /Nothing matches/.test(await a.textContent("#rx-store .rx-gs > .rx-gs-list:first-child .rx-gs-msg")));
  await a.fill("#rx-store .rx-gs > .rx-gs-list:first-child input[type=search]", "");
  // pass links
  const href = await a.getAttribute("#rx-store .rx-gs-card", "href");
  check("pass card links to the pass page", /^https:\/\/www\.roblox\.com\/game-pass\/\d+\/-$/.test(href), href);
  // thumbnails load
  await a.waitForSelector("#rx-store .rx-gs-card img.ico", { timeout: 20000 }).catch(() => {});
  check("pass icons load (thumbnails API)", (await a.locator("#rx-store .rx-gs-card img.ico").count()) > 0);
  // developer products: lazy
  check("developer products NOT requested before the click", !apiCalls.some((u) => /developer-products/.test(u)));
  await a.screenshot({ path: path.join(OUT, "gs-passes.png"), clip: { x: 90, y: 380, width: 1100, height: 700 } });
  await a.click("#rx-store button:has-text('Developer products')");
  await a.waitForSelector("#rx-store .rx-gs-prod .rx-gs-card", { timeout: 30000 });
  check("one developer-products request, limit=400", apiCalls.filter((u) => /developer-products/.test(u)).length === 1 && /limit=400/.test(apiCalls.find((u) => /developer-products/.test(u))));
  const prodCount = await a.textContent("#rx-store .rx-gs-prod .rx-gs-sub");
  check("developer products listed (400 per request), without links", /400 loaded/.test(prodCount) && (await a.locator("#rx-store .rx-gs-prod a.rx-gs-card").count()) === 0, prodCount);
  check("a 'Load more from Roblox' button is offered (Adopt Me has more than 400)", (await a.locator("#rx-store button:has-text('Load more from Roblox')").count()) === 1);
  await a.click("#rx-store button:has-text('Load more from Roblox')");
  await a.waitForFunction(() => Number(/(\d+) loaded/.exec(document.querySelector("#rx-store .rx-gs-prod .rx-gs-sub")?.textContent ?? "")?.[1] ?? 0) > 400, null, { timeout: 30000 });
  check("Load more adds another page (2 requests, cursor used)", apiCalls.filter((u) => /developer-products/.test(u)).length === 2 && /cursor=/.test(apiCalls.filter((u) => /developer-products/.test(u))[1]));
  await a.evaluate(() => document.querySelector("#rx-store .rx-gs-prod")?.scrollIntoView());
  await a.screenshot({ path: path.join(OUT, "gs-products.png") });
  // other tabs still work, our pane lets go
  await a.click("#tab-about a");
  await a.waitForTimeout(500);
  // the toolbar belongs to Roblox's Store pane, so Roblox's own tab switching hides it
  check("clicking another tab hides the Store pane with our toolbar", !(await a.$eval("#store", (e) => e.classList.contains("active"))) && !(await a.isVisible("#rx-store")));
  check("part A: no page errors", errsA.length === 0, errsA.join("|"));
  await a.close();

  // ───────────── Part B: faked sign-in, mocked answers ─────────────
  await setSettings({ "plus.tier": "10", "plus.showFor": "member", });
  const b = await ctx.newPage(); const errsB = []; const psCalls = []; b.on("request", (r) => { if (/private-servers|vip-servers/.test(r.url())) psCalls.push(r.url()); });
  // Part B now clicks Roblox's own Store tab, so Roblox's tab script error (js.rbxcdn.com, see Part A) is ignored here too
  b.on("pageerror", (e) => { if (!ignorable(e) && !/rbxcdn\.com/.test(String(e.stack))) errsB.push(e.message); });
  await b.addInitScript(() => { try { sessionStorage.removeItem("rx.plus.flag"); } catch {} });
  await b.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const m = document.createElement("meta"); m.name = "user-data"; m.dataset.userid = "777"; document.head.append(m);
  }));
  const pass = (o) => ({ productId: 1, isForSale: true, userBasePriceInRobux: o.price, priceDiscountDetails: [], isOwned: false, displayDescription: "", displayIconImageAssetId: 55, creator: { creatorType: "Group", creatorId: 1, name: "x" }, ...o, displayName: o.name });
  await b.route(/apis\.roblox\.com\/game-passes\/v1\/universes\/383310974\/game-passes/, (r) => json(r, { gamePasses: [
    pass({ id: 1, name: "VIP Pass", price: 300 }), pass({ id: 2, name: "Owned Pass", price: 100, isOwned: true }),
    pass({ id: 3, name: "Sale Pass", price: 80, userBasePriceInRobux: 100 }), pass({ id: 4, name: "Gone Pass", isForSale: false, price: null, userBasePriceInRobux: 0 }),
    pass({ id: 5, name: "Free Pass", price: 0 }), pass({ id: 6, name: "Big Pass", price: 2000000 })], nextPageToken: null }));
  await b.route(/apis\.roblox\.com\/user-profile-api\/v1\/user\/profiles\/get-profiles/, (r) => json(r, { profileDetails: [{ userId: 777, hasRobloxSubscription: true }] }));
  await b.route(/tr\.rbxcdn\.com\/mock\//, (r) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "image/png" }, body: PNG }));
  await b.route(/thumbnails\.roblox\.com\/v1\/assets/, (r) => json(r, { data: [{ targetId: 55, state: "Completed", imageUrl: "https://tr.rbxcdn.com/mock/p.png" }] }));
  // purchase history: 7 pages of 100 exist; we expect 5 pages for the first click, then the next 2 for "Read older purchases"
  let txPages = 0; const txUrls = [];
  const tx = (id, universe, amt, name = "Gold Pass") => ({ id, idHash: "h" + id, transactionType: "Purchase", created: new Date(Date.UTC(2026, 11, 14) - id * 3600e3).toISOString(), isPending: false, details: { id: 5, name, type: "GamePass", place: { placeId: 920587237, universeId: universe, name: "Adopt Me" } }, currency: { amount: amt, type: "Robux" } });
  await b.route(/apis\.roblox\.com\/transaction-records\/v1\/users\/777\/transactions/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    txPages++; txUrls.push(r.request().url());
    const page = Number(/cursor=p(\d+)/.exec(r.request().url())?.[1] ?? 0);
    const rows = Array.from({ length: 100 }, (_, i) => page * 100 + i + 1).map((id) => id % 50 === 0 ? tx(id, 383310974, -10, id % 100 === 0 ? "Dev Product" : "Gold Pass") : tx(id, 111, -999, "Other game"));
    json(r, { data: rows, nextPageCursor: page < 6 ? `p${page + 1}` : null });
  });
  await b.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
  await b.goto(GAME, { waitUntil: "domcontentloaded" });
  await b.addStyleTag({ content: "#navigation-container{display:none!important}" });
  await b.waitForSelector("#tab-store", { timeout: 30000 });
  await b.click("#tab-store a");
  await b.waitForSelector("#rx-store .rx-gs-card", { timeout: 30000 });
  await b.selectOption("#rx-store select[aria-label='Sale filter']", "all");
  const cards = await b.$$eval("#rx-store .rx-gs > .rx-gs-list:first-child .rx-gs-card", (c) => c.map((x) => ({ n: x.querySelector(".nm").textContent, own: !!x.querySelector(".rx-gs-chip.own"), pr: x.querySelector(".pr").textContent, pl: x.querySelector(".pl")?.textContent ?? "", off: !!x.querySelector(".pr.off"), sale: x.querySelector(".rx-gs-chip.sale")?.textContent ?? "" })));
  const by = Object.fromEntries(cards.map((c) => [c.n, c]));
  check("Owned chip shows for the owned pass only, and it gets no Plus price", by["Owned Pass"].own && cards.filter((c) => c.own).length === 1 && !by["Owned Pass"].pl, JSON.stringify(by["Owned Pass"]));
  check("with-Plus price at the 10% tier: 300 -> 270", /With Plus R\$ 270/.test(by["VIP Pass"].pl), by["VIP Pass"].pl);
  check("already-discounted pass is not discounted twice", /Already 20% off/.test(by["Sale Pass"].pl) && /20% off/.test(by["Sale Pass"].sale) && /R\$ 100/.test(by["Sale Pass"].pr) && !/270/.test(by["Sale Pass"].pl), JSON.stringify(by["Sale Pass"]));
  check("off-sale / free / over-1,000,000 get no Plus price", !by["Gone Pass"].pl && !by["Free Pass"].pl && !by["Big Pass"].pl && by["Gone Pass"].off && /Free/.test(by["Free Pass"].pr));
  check("Owned filter exists logged in and filters", await (async () => { await b.selectOption("#rx-store select[aria-label='Sale filter']", "owned"); return (await b.locator("#rx-store .rx-gs > .rx-gs-list:first-child .rx-gs-card").count()) === 1; })());
  await b.selectOption("#rx-store select[aria-label='Sale filter']", "discounted");
  check("Discounted filter shows only the discounted pass", (await names(b)).join() === "Sale Pass", (await names(b)).join());
  await b.selectOption("#rx-store select[aria-label='Sale filter']", "all");
  check("logged in: toolbar has Developer products + Total I spent", JSON.stringify(await b.$$eval("#rx-store .rx-gs > .rx-gs-list:first-child > .rx-gs-bar button", (e) => e.map((x) => x.textContent))) === JSON.stringify(["Developer products", "Total I spent in this game"]));
  await b.screenshot({ path: path.join(OUT, "gs-loggedin-passes.png"), clip: { x: 90, y: 380, width: 1100, height: 650 } });

  // developer product dates: nothing asked until the button is clicked, then one details request per product listed
  const detailCalls = []; b.on("request", (r) => { if (/developer-products\/v1\/developer-products\/\d+\/details/.test(r.url())) detailCalls.push(r.url()); });
  await b.route(/apis\.roblox\.com\/developer-products\/v1\/developer-products\/\d+\/details/, (r) => json(r, { created: "2023-12-03T10:00:00Z", updated: "2024-01-05T00:00:00Z" }));
  // the dates button belongs to the developer products list, which only exists after the "Developer products" click (lazy, one click)
  await b.route(/apis\.roblox\.com\/developer-products\/v2\/universes\/383310974\/developerproducts/, (r) => json(r, { developerProducts: [
    { ProductId: 9001, Name: "100 Coins", DisplayName: "100 Coins", IsForSale: true, PriceInRobux: 50, UserBasePriceInRobux: 50, IconImageAssetId: 55 },
    { ProductId: 9002, Name: "Boost", DisplayName: "Boost", IsForSale: true, PriceInRobux: 25, UserBasePriceInRobux: 25, IconImageAssetId: 55 }], nextPageCursor: null }));
  check("no dates button before the products are loaded", (await b.locator("#rx-store button[data-act=dates]").count()) === 0 && detailCalls.length === 0);
  await b.click("#rx-store button:has-text('Developer products')");
  await b.waitForSelector("#rx-store button[data-act=dates]", { timeout: 15000 });
  check("no product details requested before the dates button", detailCalls.length === 0);
  await b.click("#rx-store button[data-act=dates]");
  await b.waitForSelector("#rx-store .rx-gs-dates:not(:has-text('Loading'))", { timeout: 15000 });
  check("product cards show Created and Updated dates after the click", /Created .*2023 · Updated .*2024/.test(await b.textContent("#rx-store .rx-gs-dates")) && detailCalls.length === 2, `${detailCalls.length} detail requests; ${await b.textContent("#rx-store .rx-gs-dates")}`);

  // total spent
  check("no transaction request before the click", txPages === 0);
  await b.click("button:has-text('Total I spent in this game')");
  await b.waitForSelector("#rx-gs-spent-total", { timeout: 20000 });
  // pages 0-4 => ids 1..500; matches are ids divisible by 50: 10 rows x 10 Robux, 5 of them (every 100) are "Dev Product"
  check("first click reads exactly 5 pages (500 purchases)", txPages === 5, `pages=${txPages}`);
  check("total counts only this game's purchases: 10 x R$ 10 = R$ 100", (await b.textContent("#rx-gs-spent-total")) === "R$ 100" && /10 purchases/.test(await b.textContent("#rx-gs-spent-box")), await b.textContent("#rx-gs-spent-box"));
  check("per-item breakdown", /Gold Pass ×5/.test(await b.textContent(".rx-gs-items")) && /Dev Product ×5/.test(await b.textContent(".rx-gs-items")));
  check("says older purchases are not included yet + offers more", /Older purchases are not included yet/.test(await b.textContent("#rx-gs-spent-box")) && (await b.locator("button:has-text('Read older purchases')").count()) === 1);
  check("request uses Purchase type, limit 100 and the cursor from the previous page", /transactionType=Purchase/.test(txUrls[1]) && /limit=100/.test(txUrls[1]) && /cursor=p1/.test(txUrls[1]), txUrls[1]);
  await b.screenshot({ path: path.join(OUT, "gs-spent.png") });
  await b.click("button:has-text('Read older purchases')");
  await b.waitForFunction(() => /That is your whole history/.test(document.getElementById("rx-gs-spent-box")?.textContent ?? ""), null, { timeout: 20000 });
  check("second click continues with 2 more pages (7 total) and finishes", txPages === 7, `pages=${txPages}`);
  check("total grew to R$ 140 (14 matching purchases)", (await b.textContent("#rx-gs-spent-total")) === "R$ 140", await b.textContent("#rx-gs-spent-total"));

  // private servers moved to the server browser (test/e2e-servers.mjs): the Store tools tab must not ask for them any more
  check("store tools send no private-server or vip-server request", psCalls.length === 0, psCalls.join(" "));

  // ── Roblox's own cards (MOCK markup: Roblox's logged-in Store pane is not verified; matching is by /game-pass/<id> link or exact name) ──
  // Injected AFTER our list rendered = Roblox's React filling the pane late; the #store observer must pick them up.
  const MOCK = `<div class="rx-mock"><ul class="store-cards">${[[1, "VIP Pass", 300], [2, "Owned Pass", 100], [3, "Sale Pass", 80], [5, "Free Pass", 0]].map(([id, n, p]) =>
    `<li class="list-item store-card" data-mock="${id}">${id === 5 ? "" : `<a class="store-card-link" href="/game-pass/${id}/x"><img alt=""></a>`}<div class="store-card-caption"><div class="store-card-name">${n}</div><div class="store-card-price">${p}</div><button>Buy</button></div></li>`).join("")}</ul></div>`;
  await b.selectOption("#rx-store select[aria-label='Sale filter']", "onSale");
  await b.evaluate((m) => document.getElementById("store").insertAdjacentHTML("beforeend", m), MOCK);
  await b.waitForFunction(() => /in Roblox's list/.test(document.querySelector("#rx-store .rx-gs-sub")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => {});
  const sub = await b.textContent("#rx-store .rx-gs > .rx-gs-list:first-child > .rx-gs-sub");
  check("Roblox's 4 cards matched (3 by link, 1 by name)", /\(4 in Roblox's list\)/.test(sub), sub);
  check("ROXTRA cards only for passes Roblox does not list (On sale: Big Pass)", (await names(b)).join() === "Big Pass", (await names(b)).join());
  const inl = await b.$$eval(".rx-mock li", (l) => l.map((x) => x.querySelector(".rx-gs-inl")?.textContent ?? ""));
  check("inline line on Roblox's cards: Plus price, owned, discount", /With Plus R\$ 270/.test(inl[0]) && /Owned/.test(inl[1]) && /20% off/.test(inl[2]) && inl[3] === "", inl.join("|"));
  const vis = () => b.$$eval(".rx-mock li", (l) => l.filter((x) => getComputedStyle(x).display !== "none").map((x) => x.dataset.mock).join());
  await b.selectOption("#rx-store select[aria-label='Sale filter']", "owned");
  check("Owned filter hides Roblox's other cards", (await vis()) === "2" && (await names(b)).length === 0, await vis());
  await b.selectOption("#rx-store select[aria-label='Sale filter']", "all");
  await b.selectOption("#rx-store select[aria-label='Sort']", "priceAsc");
  check("price sort reorders Roblox's cards (block list: nodes moved in their own parent)", (await vis()) === "5,3,2,1", await vis());
  await b.fill("#rx-store .rx-gs > .rx-gs-list:first-child input[type=search]", "vip");
  check("search filters Roblox's cards", (await vis()) === "1", await vis());
  await b.fill("#rx-store .rx-gs > .rx-gs-list:first-child input[type=search]", "");
  await b.selectOption("#rx-store select[aria-label='Sort']", "default");
  check("Roblox order restores the original order", (await vis()) === "1,2,3,5", await vis());
  await b.screenshot({ path: path.join(OUT, "gs-native.png"), clip: { x: 90, y: 380, width: 1100, height: 650 } });
  // Roblox re-renders its pane (our toolbar and inline lines wiped): the observer puts the toolbar back on top and re-applies the filter
  await b.selectOption("#rx-store select[aria-label='Sale filter']", "owned");
  await b.evaluate((m) => { const st = document.getElementById("store"); document.getElementById("rx-store").remove(); st.innerHTML = m; }, MOCK);
  await b.waitForFunction(() => document.getElementById("store").firstElementChild?.id === "rx-store", null, { timeout: 3000 }).catch(() => {});
  await b.waitForTimeout(300);
  check("after a re-render: toolbar back on top, filter re-applied, inline line back", await b.evaluate(() => document.getElementById("store").firstElementChild?.id === "rx-store") && (await vis()) === "2" && (await b.locator(".rx-mock .rx-gs-inl").count()) >= 1, await vis());
  check("observer is scoped: no ROXTRA store nodes outside #store", await b.evaluate(() => [...document.querySelectorAll(".rx-gs-inl, #rx-store")].every((e) => document.getElementById("store").contains(e))));
  check("part B: no page errors", errsB.length === 0, errsB.join("|"));

  await setSettings({ "store.passes": false, "store.spent": true, "playtime.chip": true, "games.statTips": true });
  const c = await ctx.newPage();
  let passes = 0;
  await c.route((u) => u.protocol.startsWith("http"), (r) => r.abort()); // web only: the lazy store module (chrome-extension://) must load
  await c.route(GAME, (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html>
    <meta name="user-data" data-userid="777"><div id="game-detail-meta-data" data-universe-id="1001"></div>
    <div class="game-title-container"><div class="game-title-row">Test</div></div>
    <div class="game-stat"><span class="text-label">Active</span> 1K</div>
    <ul id="horizontal-tabs"></ul><div class="tab-content rbx-tab-content"></div>` })); // no Roblox Store tab here: the fallback tab
  await c.route("**/game-passes/**", (r) => { passes++; return json(r, {}, 429); });
  await c.route("**/get-top-weekly-screentime-by-universe*", (r) => json(r, { universeWeeklyScreentimes: [{ universeId: 1001, weeklyMinutes: 95 }] }));
  await c.route("**/games?universeIds=1001", (r) => json(r, { data: [{ id: 1001, playing: 1234 }] }));
  await c.goto(GAME);
  const chip = c.locator("#rx-playtime-chip");
  await chip.focus();
  check("Playtime is keyboard accessible", await chip.evaluate((el) => el === document.activeElement && el.matches("button")));
  await c.hover(".game-stat");
  const stat = await c.waitForSelector(".game-stat[title]", { timeout: 3000 });
  check("stat hover works without a vote panel", await stat.getAttribute("title") === "1,234 playing now");
  check("fallback: separate Store tools tab when Roblox has no Store tab", (await c.waitForSelector("#tab-rx-store", { timeout: 10000 }).catch(() => null)) !== null);
  await c.click("#tab-rx-store");
  await c.waitForSelector('#rx-store button:has-text("Total I spent")');
  check("spending-only mode never loads passes", passes === 0);
} catch (e) { console.log("FAIL exception:", e.stack || e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
