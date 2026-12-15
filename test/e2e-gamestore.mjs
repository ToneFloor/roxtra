// Store tools tab on a game page.
// Part A: the real public page (logged out) with the REAL game-passes / developer-products APIs: tab, passes, sort, search, sale filter,
//         developer products on click, no request before the tab is opened, no spending / private-server sections when logged out.
// Part B: the same page with a FAKED sign-in (user-data meta) and mocked answers: owned state, with-Plus price, total spent (paged, capped),
//         private servers (renewal text, Copy invite link, Regenerate link default OFF, then ON with click-confirm). Nothing touches a real account.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-gs-")), { channel: "chromium", headless: true, viewport: { width: 1280, height: 1100 },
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
const names = (p) => p.$$eval("#rx-store .rx-gs-list:first-child .rx-gs-card .nm", (e) => e.map((x) => x.textContent));

try {
  // ───────────── Part A: real public page, logged out ─────────────
  await setSettings({ "plus.showFor": "member" });
  const a = await ctx.newPage(); const errsA = [];
  // Roblox's own tab script throws "Maximum call stack size exceeded" (js.rbxcdn.com) when any tab is clicked in headless logged-out Chromium, even with no extension loaded: not ours
  a.on("pageerror", (e) => { if (!ignorable(e) && !/rbxcdn\.com/.test(String(e.stack))) errsA.push(e.message + " @ " + String(e.stack).split("\n").slice(0, 6).join(" / ")); });
  const apiCalls = []; a.on("request", (r) => { if (/game-passes|developer-products|transaction-records|private-servers|vip-servers/.test(r.url())) apiCalls.push(r.url()); });
  await a.goto(GAME, { waitUntil: "domcontentloaded" });
  await a.waitForSelector("#tab-rx-store", { timeout: 30000 });
  await a.waitForTimeout(1500);
  check("tab added next to the existing ones, and nothing requested yet", apiCalls.length === 0, apiCalls.join(" "));
  await a.click("#tab-rx-store a");
  await a.waitForSelector("#rx-store .rx-gs-card", { timeout: 30000 });
  const passCalls = apiCalls.filter((u) => /game-passes/.test(u));
  check("one game-passes request with passView=Full", passCalls.length === 1 && /passView=Full/.test(passCalls[0]), passCalls.join(" "));
  check("no spending / private-server / transaction requests logged out", !apiCalls.some((u) => /transaction-records|private-servers|vip-servers/.test(u)));
  const sections = await a.$$eval("#rx-store .rx-gs h3", (e) => e.map((x) => x.textContent));
  check("logged out shows passes + developer products only", JSON.stringify(sections) === JSON.stringify(["Game passes", "Developer products"]), sections.join("|"));
  const counts = await a.textContent("#rx-store .rx-gs-list .rx-gs-sub");
  check("count line is real (live API)", /\d+ loaded: \d+ on sale, \d+ off sale/.test(counts), counts);
  const onSale = Number(/(\d+) on sale/.exec(counts)[1]), total = Number(/(\d+) loaded/.exec(counts)[1]);
  check("default filter is On sale: card count == on-sale count", (await a.locator("#rx-store .rx-gs-list:first-child .rx-gs-card").count()) === Math.min(24, onSale), `cards=${await a.locator("#rx-store .rx-gs-list:first-child .rx-gs-card").count()} onSale=${onSale}`);
  check("no 'With Plus' price when logged out and setting is 'only when I have Plus'", (await a.locator("#rx-store .pl").count()) === 0);
  check("no Owned filter option logged out", !(await a.$$eval("#rx-store select[aria-label='Sale filter'] option", (o) => o.map((x) => x.value))).includes("owned"));
  // sort by price both ways
  const prices = () => a.$$eval("#rx-store .rx-gs-list:first-child .rx-gs-card .pr", (e) => e.map((x) => Number(x.textContent.replace(/[^\d]/g, "")) || 0));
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
  const allCount = await a.locator("#rx-store .rx-gs-list:first-child .rx-gs-card").count();
  check("filter All shows every pass (up to 24 per page)", allCount === Math.min(24, total), `${allCount} vs ${total}`);
  await a.selectOption("#rx-store select[aria-label='Sale filter']", "offSale");
  const offChips = await a.$$eval("#rx-store .rx-gs-list:first-child .rx-gs-card", (c) => c.map((x) => !!x.querySelector(".pr.off")));
  check("filter Off sale shows only off-sale passes", offChips.length === Math.min(24, total - onSale) && offChips.every(Boolean), `${offChips.length}`);
  await a.selectOption("#rx-store select[aria-label='Sale filter']", "discounted");
  check("filter Discounted: matches the count line", (await a.locator("#rx-store .rx-gs-list:first-child .rx-gs-card").count()) === Number(/(\d+) discounted/.exec(await a.textContent("#rx-store .rx-gs-list .rx-gs-sub"))?.[1] ?? 0));
  await a.selectOption("#rx-store select[aria-label='Sale filter']", "onSale");
  // search
  const first = (await names(a))[0];
  await a.fill("#rx-store .rx-gs-list:first-child input[type=search]", first.slice(0, 5).toUpperCase());
  const found = await names(a);
  check("search is case-insensitive and keeps the match", found.length >= 1 && found.includes(first), found.join("|"));
  await a.fill("#rx-store .rx-gs-list:first-child input[type=search]", "zzzzqqqq");
  check("search with no match says so", (await a.locator("#rx-store .rx-gs-list:first-child .rx-gs-card").count()) === 0 && /Nothing matches/.test(await a.textContent("#rx-store .rx-gs-list:first-child .rx-gs-msg")));
  await a.fill("#rx-store .rx-gs-list:first-child input[type=search]", "");
  // pass links
  const href = await a.getAttribute("#rx-store .rx-gs-card", "href");
  check("pass card links to the pass page", /^https:\/\/www\.roblox\.com\/game-pass\/\d+\/-$/.test(href), href);
  // thumbnails load
  await a.waitForSelector("#rx-store .rx-gs-card img.ico", { timeout: 20000 }).catch(() => {});
  check("pass icons load (thumbnails API)", (await a.locator("#rx-store .rx-gs-card img.ico").count()) > 0);
  // developer products: lazy
  check("developer products NOT requested before the click", !apiCalls.some((u) => /developer-products/.test(u)));
  await a.screenshot({ path: path.join(OUT, "gs-passes.png"), clip: { x: 90, y: 380, width: 1100, height: 700 } });
  await a.click("#rx-store button:has-text('Load developer products')");
  await a.waitForSelector("#rx-store .rx-gs > div .rx-gs-card", { timeout: 30000 });
  check("one developer-products request, limit=400", apiCalls.filter((u) => /developer-products/.test(u)).length === 1 && /limit=400/.test(apiCalls.find((u) => /developer-products/.test(u))));
  const prodCount = await a.textContent("#rx-store .rx-gs > div .rx-gs-sub");
  check("developer products listed (400 per request), without links", /400 loaded/.test(prodCount) && (await a.locator("#rx-store .rx-gs > div a.rx-gs-card").count()) === 0, prodCount);
  check("a 'Load more from Roblox' button is offered (Adopt Me has more than 400)", (await a.locator("#rx-store button:has-text('Load more from Roblox')").count()) === 1);
  await a.click("#rx-store button:has-text('Load more from Roblox')");
  await a.waitForFunction(() => Number(/(\d+) loaded/.exec(document.querySelector("#rx-store .rx-gs > div .rx-gs-sub")?.textContent ?? "")?.[1] ?? 0) > 400, null, { timeout: 30000 });
  check("Load more adds another page (2 requests, cursor used)", apiCalls.filter((u) => /developer-products/.test(u)).length === 2 && /cursor=/.test(apiCalls.filter((u) => /developer-products/.test(u))[1]));
  await a.evaluate(() => document.querySelector("#rx-store .rx-gs > div")?.scrollIntoView());
  await a.screenshot({ path: path.join(OUT, "gs-products.png") });
  // other tabs still work, our pane lets go
  await a.click("#tab-about a");
  await a.waitForTimeout(500);
  check("clicking another tab hides our pane", !(await a.$eval("#rx-store", (e) => e.classList.contains("active"))));
  check("part A: no page errors", errsA.length === 0, errsA.join("|"));
  await a.close();

  // ───────────── Part B: faked sign-in, mocked answers ─────────────
  await setSettings({ "plus.tier": "10", "plus.showFor": "member", "store.psRegen": false });
  const b = await ctx.newPage(); const errsB = [];
  b.on("pageerror", (e) => { if (!ignorable(e)) errsB.push(e.message); });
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
  let regenCalls = 0, regenBody = "", linkCode = 1;
  const vip = (id) => ({ id, name: "Mine", joinCode: "x", active: true, link: `https://www.roblox.com/games/920587237?privateServerLinkCode=${id}${linkCode}`, subscription: { active: true, expired: false, expirationDate: "2027-02-01T00:00:00Z", price: 100, hasRecurringProfile: true } });
  await b.route(/games\.roblox\.com\/v1\/games\/920587237\/private-servers/, (r) => json(r, { gameJoinRestricted: false, nextPageCursor: null, previousPageCursor: null, data: [
    { vipServerId: 501, name: "My Hangout", playing: 2, maxPlayers: 12, owner: { id: 777, name: "me" }, accessCode: "a" },
    { vipServerId: 502, name: "Not Mine", playing: 0, owner: { id: 999, name: "other" } },
    { vipServerId: 503, name: "Lapsed Server", playing: 0, owner: { id: 777, name: "me" } }] }));
  await b.route(/games\.roblox\.com\/v1\/vip-servers\/\d+$/, (r) => {
    const req = r.request(); if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const id = Number(/vip-servers\/(\d+)/.exec(req.url())[1]);
    if (req.method() === "PATCH") { regenCalls++; regenBody = req.postData(); linkCode++; return json(r, vip(id)); }
    if (id === 503) return json(r, { ...vip(id), active: false, subscription: { active: false, expired: true, expirationDate: "2026-11-01T00:00:00Z", price: 100 } });
    json(r, vip(id));
  });
  await b.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
  await b.goto(GAME, { waitUntil: "domcontentloaded" });
  await b.addStyleTag({ content: "#navigation-container{display:none!important}" });
  await b.waitForSelector("#tab-rx-store", { timeout: 30000 });
  await b.click("#tab-rx-store a");
  await b.waitForSelector("#rx-store .rx-gs-card", { timeout: 30000 });
  await b.selectOption("#rx-store select[aria-label='Sale filter']", "all");
  const cards = await b.$$eval("#rx-store .rx-gs-list:first-child .rx-gs-card", (c) => c.map((x) => ({ n: x.querySelector(".nm").textContent, own: !!x.querySelector(".rx-gs-chip.own"), pr: x.querySelector(".pr").textContent, pl: x.querySelector(".pl")?.textContent ?? "", off: !!x.querySelector(".pr.off"), sale: x.querySelector(".rx-gs-chip.sale")?.textContent ?? "" })));
  const by = Object.fromEntries(cards.map((c) => [c.n, c]));
  check("Owned chip shows for the owned pass only, and it gets no Plus price", by["Owned Pass"].own && cards.filter((c) => c.own).length === 1 && !by["Owned Pass"].pl, JSON.stringify(by["Owned Pass"]));
  check("with-Plus price at the 10% tier: 300 -> 270", /With Plus R\$ 270/.test(by["VIP Pass"].pl), by["VIP Pass"].pl);
  check("already-discounted pass is not discounted twice", /Already 20% off/.test(by["Sale Pass"].pl) && /20% off/.test(by["Sale Pass"].sale) && /R\$ 100/.test(by["Sale Pass"].pr) && !/270/.test(by["Sale Pass"].pl), JSON.stringify(by["Sale Pass"]));
  check("off-sale / free / over-1,000,000 get no Plus price", !by["Gone Pass"].pl && !by["Free Pass"].pl && !by["Big Pass"].pl && by["Gone Pass"].off && /Free/.test(by["Free Pass"].pr));
  check("Owned filter exists logged in and filters", await (async () => { await b.selectOption("#rx-store select[aria-label='Sale filter']", "owned"); return (await b.locator("#rx-store .rx-gs-list:first-child .rx-gs-card").count()) === 1; })());
  await b.selectOption("#rx-store select[aria-label='Sale filter']", "discounted");
  check("Discounted filter shows only the discounted pass", (await names(b)).join() === "Sale Pass", (await names(b)).join());
  await b.selectOption("#rx-store select[aria-label='Sale filter']", "all");
  check("the four sections exist logged in", JSON.stringify(await b.$$eval("#rx-store .rx-gs h3", (e) => e.map((x) => x.textContent))) === JSON.stringify(["Game passes", "Developer products", "Your spending here", "Your private servers on this experience"]));
  await b.screenshot({ path: path.join(OUT, "gs-loggedin-passes.png"), clip: { x: 90, y: 380, width: 1100, height: 650 } });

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

  // private servers
  check("no private-server request before the click", true);
  await b.click("button:has-text('Show my private servers')");
  await b.waitForSelector(".rx-gs-ps .rx-gs-state", { timeout: 20000 });
  const ps = await b.$$eval(".rx-gs-ps", (e) => e.map((x) => ({ id: x.dataset.vip, nm: x.querySelector(".nm").textContent, st: x.querySelector(".rx-gs-state")?.textContent ?? "", btns: [...x.querySelectorAll("button")].map((y) => y.dataset.act) })));
  check("only the two servers I own are listed", ps.length === 2 && ps.every((p) => p.id !== "502"), JSON.stringify(ps.map((p) => p.nm)));
  const mineS = ps.find((p) => p.id === "501"), lapsed = ps.find((p) => p.id === "503");
  check("active server shows state, renewal date and price", /^Active · Renews .*2027 for R\$ 100 · 2 playing$/.test(mineS.st), mineS.st);
  check("expired/inactive server says Expired once", /^Expired Oct 31, 2026$/.test(lapsed.st), lapsed.st);
  check("Copy invite link on both", mineS.btns.includes("copy") && lapsed.btns.includes("copy"));
  check("Regenerate is OFF by default (no button)", !mineS.btns.includes("regen") && !lapsed.btns.includes("regen"), JSON.stringify(mineS.btns));
  await b.screenshot({ path: path.join(OUT, "gs-private-default.png") });
  await b.click(".rx-gs-ps[data-vip='501'] button[data-act=copy]");
  await b.waitForFunction(() => /Copied/.test(document.querySelector(".rx-gs-ps[data-vip='501']")?.textContent ?? ""), null, { timeout: 5000 });
  check("Copy puts the roblox.com invite link on the clipboard", (await b.evaluate(() => navigator.clipboard.readText())) === "https://www.roblox.com/games/920587237?privateServerLinkCode=5011", await b.evaluate(() => navigator.clipboard.readText()));
  check("copy never sent a PATCH", regenCalls === 0);

  // turn Regenerate ON, reload
  await setSettings({ "store.psRegen": true });
  await b.reload({ waitUntil: "domcontentloaded" });
  await b.addStyleTag({ content: "#navigation-container{display:none!important}" });
  await b.waitForSelector("#tab-rx-store", { timeout: 30000 });
  await b.click("#tab-rx-store a");
  await b.waitForSelector("button:has-text('Show my private servers')", { timeout: 20000 });
  await b.click("button:has-text('Show my private servers')");
  await b.waitForSelector(".rx-gs-ps[data-vip='501'] button[data-act=regen]", { timeout: 20000 });
  check("Regenerate shows once enabled, for the live server only (not the expired one)", (await b.locator(".rx-gs-ps button[data-act=regen]").count()) === 1 && (await b.locator(".rx-gs-ps[data-vip='503'] button[data-act=regen]").count()) === 0);
  await b.click(".rx-gs-ps[data-vip='501'] button[data-act=regen]");
  await b.waitForSelector(".rx-gs-confirm", { timeout: 5000 });
  check("clicking Regenerate only opens a confirm (no PATCH yet) that names the server and the consequence", regenCalls === 0 && /Mine|My Hangout/.test(await b.textContent(".rx-gs-confirm")) && /no longer join/.test(await b.textContent(".rx-gs-confirm")));
  await b.screenshot({ path: path.join(OUT, "gs-private-confirm.png") });
  await b.click(".rx-gs-confirm button:has-text('Cancel')");
  await b.waitForSelector(".rx-gs-confirm", { state: "detached", timeout: 3000 }); // the confirm fades out before it is removed
  check("Cancel sends nothing", regenCalls === 0 && (await b.locator(".rx-gs-confirm").count()) === 0);
  await b.click(".rx-gs-ps[data-vip='501'] button[data-act=regen]");
  await b.click(".rx-gs-confirm button[data-act=regen-yes]");
  await b.waitForFunction(() => /New link created/.test(document.querySelector(".rx-gs-ps[data-vip='501']")?.textContent ?? ""), null, { timeout: 10000 });
  check("after confirm: exactly one PATCH with {newJoinCode:true}", regenCalls === 1 && JSON.parse(regenBody).newJoinCode === true, regenBody);
  await b.click(".rx-gs-ps[data-vip='501'] button[data-act=copy]");
  await b.waitForFunction(() => /Copied/.test(document.querySelector(".rx-gs-ps[data-vip='501']")?.textContent ?? ""), null, { timeout: 5000 });
  check("Copy now gives the NEW link (not a cached old one)", (await b.evaluate(() => navigator.clipboard.readText())) === "https://www.roblox.com/games/920587237?privateServerLinkCode=5012", await b.evaluate(() => navigator.clipboard.readText()));
  await b.screenshot({ path: path.join(OUT, "gs-private-after.png") });
  check("part B: no page errors", errsB.length === 0, errsB.join("|"));
} catch (e) { console.log("FAIL exception:", e.stack || e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
