// Mocked-API test: /transactions needs login, so the page and the transaction APIs are stubbed.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 }, acceptDownloads: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const me = { id: 10, name: "me" };
const NOW = Date.UTC(2026, 11, 14, 12);
const mk = (i, over = {}) => ({
  id: 1000 + i, idHash: "h" + i, transactionType: "Purchase", created: new Date(NOW - (i % 30) * 86400000 - i * 1000).toISOString(), isPending: false,
  agent: { id: 7, type: "User", name: "Maker" + (i % 4) }, details: { id: 500 + (i % 12), name: "Item " + (i % 12), type: "Asset", place: null },
  currency: { amount: -((i % 7) + 1) * 10, type: "Robux" }, ...over });
const page1 = Array.from({ length: 100 }, (_, i) => mk(i));
page1[3] = mk(3, { details: { id: 999, name: '=HYPERLINK("http://x"),evil', type: "Asset" } });
page1[5] = mk(5, { details: { id: 998, name: "Hat, Red", type: "Asset" } });
const page2 = Array.from({ length: 50 }, (_, i) => mk(100 + i));
const reqs = []; const nonGet = [];
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => errs.push(e.message));
  page.on("request", r => { if (/roblox\.com/.test(r.url()) && r.method() !== "GET") nonGet.push(r.method() + " " + r.url()); });
  const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
  await page.route("https://www.roblox.com/transactions**", r => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>t</title><body style='font:16px sans-serif'><h1>Transactions (stub)</h1></body>" }));
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, me));
  await page.route("https://apis.roblox.com/transaction-records/v1/users/10/transactions**", r => {
    const u = new URL(r.request().url()); reqs.push(u.search);
    if (u.searchParams.get("transactionType") !== "Purchase") return json(r, { data: [], nextPageCursor: null });
    return u.searchParams.get("cursor") === "c1" ? json(r, { data: page2, nextPageCursor: null }) : json(r, { data: page1, nextPageCursor: "c1" });
  });
  let totalsUrl = "";
  await page.route("https://apis.roblox.com/transaction-records/v1/users/10/transaction-totals**", r => { totalsUrl = r.request().url(); json(r, { purchasesTotal: -1234, salesTotal: 0, premiumStipendsTotal: 450, weirdNewTotal: 5 }); });
  await page.route("https://games.roblox.com/v1/private-servers/my-private-servers**", r => {
    const q = new URL(r.request().url()).searchParams, tab = q.get("privateServersTab");
    if (tab === "0" && !q.has("cursor")) return json(r, { data: [
      { privateServerId: 9, name: "Inactive", active: false, ownerId: 10, priceInRobux: 22 },
      { privateServerId: 8, name: "Date Only", ownerId: 10, priceInRobux: 33, expirationDate: "2027-02-28" },
    ], nextPageCursor: "page+2" });
    json(r, { data: tab === "0" ? [{ privateServerId: 1, placeId: 5, name: "My VIP", universeName: "Cool Game", ownerId: 10, priceInRobux: 100, expirationDate: "2027-01-05T12:00:00Z", willRenew: true }]
      : [{ privateServerId: 2, placeId: 6, name: "Friend VIP", ownerId: 99, priceInRobux: 50, expirationDate: "2027-01-06T12:00:00Z", willRenew: true }], nextPageCursor: null });
  });
  await page.goto("https://www.roblox.com/transactions", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-spend .rx-pill", { timeout: 8000 });
  await page.waitForTimeout(600);
  check("nothing fetched before the pill is clicked", reqs.length === 0 && !totalsUrl);
  await page.click("#rx-spend .rx-pill");
  await page.waitForFunction(() => document.querySelectorAll("#rx-spend .rx-panel table tr").length > 5, null, { timeout: 8000 });
  check("page 1 only (limit=100), no auto page 2", reqs.length === 1 && /limit=100/.test(reqs[0]) && /transactionType=Purchase/.test(reqs[0]), reqs.join(" "));
  const txt = () => page.textContent("#rx-spend .rx-note:last-of-type, #rx-spend .rx-bar .rx-note");
  let info = await page.textContent("#rx-spend .rx-bar .rx-note");
  check("shows 'Showing 100 of 100 loaded'", /Showing 100 of 100 loaded/.test(info), info);
  const spent0 = await page.textContent("#rx-spend .rx-tile:nth-child(1) b");
  const expSpent1 = page1.reduce((a, r) => a + Math.abs(r.currency.amount), 0);
  check("spent total matches data", spent0.replace(/\D/g, "") === String(expSpent1), `${spent0} vs ${expSpent1}`);
  check("chart has bars", (await page.locator("#rx-spend svg rect").count()) > 5);
  await page.screenshot({ path: path.join(OUT, "transactions-1.png") });
  await page.click("#rx-spend .rx-bar button:has-text('Load more')");
  await page.waitForFunction(() => /of 150 loaded/.test(document.querySelector("#rx-spend .rx-bar .rx-note")?.textContent ?? ""), null, { timeout: 8000 });
  check("chart labels stay outside the scaling graphic", await page.locator("#rx-spend .rx-axis").count() === 1);
  check("Load more fetched page 2 with cursor", reqs.length === 2 && /cursor=c1/.test(reqs[1]), reqs[1]);
  check("Load more disabled when no cursor", await page.isDisabled("#rx-spend .rx-bar button:has-text('Load more')"));
  // search
  await page.fill("#rx-spend .rx-search", "item 11");
  await page.waitForTimeout(400);
  const expSearch = [...page1, ...page2].filter(r => r.details.name === "Item 11").length;
  info = await page.textContent("#rx-spend .rx-bar .rx-note");
  check("search narrows list", new RegExp(`Showing ${expSearch} of 150`).test(info) && expSearch > 0 && expSearch < 150, `${info} (expected ${expSearch})`);
  await page.fill("#rx-spend .rx-search", "");
  // date filter: local day keys, as the panel uses them
  const dayOf = r => { const d = new Date(r.created); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const all = [...page1, ...page2];
  const fromDay = dayOf(all[10]);
  await page.fill("#rx-spend input[aria-label='From date']", fromDay);
  await page.waitForTimeout(300);
  const expFrom = all.filter(r => dayOf(r) >= fromDay).length;
  info = await page.textContent("#rx-spend .rx-bar .rx-note");
  check("from-date filter", new RegExp(`Showing ${expFrom} of 150`).test(info) && expFrom < 150, `${info} (expected ${expFrom})`);
  await page.fill("#rx-spend input[aria-label='From date']", "");
  await page.fill("#rx-spend input[aria-label='To date']", "");
  // month grain
  await page.selectOption("#rx-spend select >> nth=1", "month");
  check("month chart renders", (await page.locator("#rx-spend svg rect").count()) >= 1);
  // CSV
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#rx-spend button:has-text('Download CSV')")]);
  const file = path.join(OUT, "tx.csv"); await dl.saveAs(file);
  const csv = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const lines = csv.split("\r\n");
  check("csv: header + 150 records", lines[0].startsWith("Date (UTC),Type,") && csv.endsWith("\r\n") && (csv.match(/\r\n/g) ?? []).length === 151, `lines=${(csv.match(/\r\n/g) ?? []).length}`);
  check("csv: formula cell guarded and quoted", csv.includes(`"'=HYPERLINK(""http://x""),evil"`));
  check("csv: comma name quoted", csv.includes('"Hat, Red"'));
  check("csv: filename", /^roxtra-transactions-Purchase-\d{4}-\d\d-\d\d\.csv$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  // totals + private servers lazy
  check("totals not fetched until opened", totalsUrl === "");
  await page.click("#rx-spend summary:has-text('Roblox totals')");
  await page.waitForFunction(() => /Purchases/.test(document.querySelector("#rx-spend details")?.textContent ?? ""), null, { timeout: 8000 });
  check("totals url (Month, summary)", /timeFrame=Month/.test(totalsUrl) && /transactionType=summary/.test(totalsUrl), totalsUrl);
  const tt = await page.textContent("#rx-spend details");
  check("totals list shows nonzero + humanised unknown key", /Purchases/.test(tt) && /Robux stipends/.test(tt) && /Weird New/.test(tt) && !/Sales of goods/.test(tt), tt.slice(0, 160));
  await page.click("#rx-spend summary:has-text('Private-server')");
  await page.waitForFunction(() => /My VIP/.test(document.querySelector("#rx-spend")?.textContent ?? ""), null, { timeout: 8000 });
  const body = await page.textContent("#rx-spend");
  console.log("   body tail:", body.slice(-300));
  check("private servers: mine shown, someone else's hidden", /Cool Game - My VIP/.test(body) && /R\$ 100\/mo/.test(body) && /Renews 2027-01-05/.test(body) && /Expires 2027-02-28/.test(body) && !/Friend VIP|Inactive/.test(body));
  await page.evaluate(() => document.querySelector("#rx-spend .rx-panel").scrollTo(0, 0));
  await page.screenshot({ path: path.join(OUT, "transactions-2.png") });
  // switching type resets
  await page.selectOption("#rx-spend select >> nth=0", "Sale");
  await page.waitForFunction(() => /No transactions match|of 0 loaded/.test(document.querySelector("#rx-spend")?.textContent ?? ""), null, { timeout: 8000 });
  check("type switch refetches", /transactionType=Sale/.test(reqs[reqs.length - 1]), reqs[reqs.length - 1]);
  // ── Revenue analytics: a section under Roblox's Summary table (selector from RoValra), nothing loads before Show ──
  const pa = await ctx.newPage(); const aReqs = [];
  pa.on("pageerror", e => errs.push(e.message));
  pa.on("request", r => { if (/roblox\.com/.test(r.url()) && !/www\.roblox\.com\/transactions/.test(r.url())) aReqs.push(r.method() + " " + r.url()); if (/roblox\.com/.test(r.url()) && r.method() !== "GET") nonGet.push(r.method() + " " + r.url()); });
  const summaryHtml = "<!doctype html><title>t</title><body style='font:16px sans-serif'><div id='content'><h1>Transactions (stub)</h1><div id='transactions-web-app'><div class='summary'><table class='summary'><tr><td>Sales of goods</td><td>5</td></tr></table><p id='after'>Roblox content below</p></div></div></div></body>";
  await pa.route("https://www.roblox.com/transactions**", r => r.fulfill({ status: 200, contentType: "text/html", body: summaryHtml }));
  await pa.route("https://users.roblox.com/v1/users/authenticated", r => json(r, me));
  const sNow = Date.now();
  const sales = [0, 1, 1, 3, 10, 40].map((d, i) => ({ id: 70 + i, idHash: "x" + i, transactionType: "Sale", created: new Date(sNow - d * 86400000 - 60000).toISOString(), isPending: i === 0,
    agent: { id: 1, type: "User", name: "B" }, details: { id: i % 2 ? 11 : 12, name: i % 2 ? "Shirt" : "Pants", type: "Asset" }, currency: { amount: 10 * (i + 1), type: "Robux" } }));
  await pa.route("https://apis.roblox.com/transaction-records/v1/users/10/transactions**", r => json(r, new URL(r.request().url()).searchParams.get("transactionType") === "Sale" ? { data: sales, nextPageCursor: null } : { data: [], nextPageCursor: null }));
  await pa.route("https://apis.roblox.com/transaction-records/v1/users/10/transaction-totals**", r => json(r, { salesTotal: 210, purchasesTotal: -40, premiumPayoutsTotal: 15 }));
  await pa.route("https://economy.roblox.com/v1/users/10/currency", r => json(r, { robux: 777 }));
  await pa.route("https://economy.roblox.com/v1/developer-exchange/info", r => json(r, { usdPerRobux: 0.0038 }));
  await pa.goto("https://www.roblox.com/transactions", { waitUntil: "domcontentloaded" });
  await pa.waitForSelector("#rx-revenue", { timeout: 10000 });
  await pa.waitForTimeout(500);
  check("analytics section sits right after Roblox's Summary table", await pa.$eval("table.summary", t => t.nextElementSibling?.id === "rx-revenue"));
  check("analytics: nothing requested before Show", aReqs.length === 0, aReqs.join(" "));
  await pa.click("#rx-revenue .rx-sec-head button:has-text('Show')");
  await pa.waitForSelector("#rx-revenue .rx-an-chart svg", { timeout: 10000 });
  await pa.waitForFunction(() => /everything Roblox has/.test(document.querySelector("#rx-revenue .rx-an-note")?.textContent ?? ""), null, { timeout: 10000 });
  check("analytics asks for Sale records, newest first", aReqs.some(u => /transactions\?transactionType=Sale&limit=100&sortOrder=Desc/.test(u)), aReqs.join(" "));
  const at = await pa.$$eval("#rx-revenue .rx-an-tile", e => e.map(x => x.textContent));
  check("analytics headline names the chosen type (Sales:), not all revenue", /^Sales:R\$ 150/.test(at[0]), at[0]);
  check("analytics tiles: 30-day revenue 150, previous 60, balance 777", /R\$ 150/.test(at[0]) && /\+150%/.test(at[0]) && /R\$ 60/.test(at[1]) && at.some(t => /R\$ 777/.test(t) && /balance/i.test(t)), at.join(" | "));
  const cats = await pa.textContent("#rx-revenue .rx-an-cols section:nth-child(1)");
  check("analytics categories: income only (no purchases)", /Sales of goods/.test(cats) && /Engagement payouts/.test(cats) && !/Purchases/.test(cats), cats.slice(0, 120));
  await pa.screenshot({ path: path.join(OUT, "transactions-analytics.png"), fullPage: true });
  await pa.click("#rx-revenue .rx-sec-head button:has-text('Hide')");
  check("Hide collapses the section", await pa.$eval("#rx-revenue .rx-an", e => !e.offsetParent));
  check("only GET requests to roblox.com", nonGet.length === 0, nonGet.join("|"));
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
