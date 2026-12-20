// Creator dashboard (src/content/creator.ts + creatorUi.ts) and the Spending panel's Community revenue section.
// Every Roblox call is mocked (the dashboard needs a logged-in owner); www.roblox.com pages are tiny stubs. Headless only.
// Run: RX_OUT=dist-creator node test/e2e-creator.mjs
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-cr-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 }, acceptDownloads: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const putS = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);

// ── data ──
const UID = 10;
const day = (n) => new Date(Date.UTC(2026, 0, 1) + n * 86400000).toISOString();
const userUni = Array.from({ length: 60 }, (_, i) => ({ id: 1000 + i, name: `Game ${i}`, rootPlaceId: 5000 + i, isActive: i % 7 !== 3, isArchived: false, created: day(i), updated: day(100 + i) }));
userUni.push({ id: 1999, name: "Archived", rootPlaceId: 5999, isActive: false, isArchived: true });
const detail = (id) => {
  const i = id - 1000;
  const d = { id, rootPlaceId: 5000 + i, name: id === 1004 ? 'Obby, "Hard"' : `Game ${i}`, playing: i * 3, visits: 1000 * (i + 1) + (i === 42 ? 9_000_000 : 0), created: day(i), updated: day(100 + i) };
  if (id !== 1005) d.favoritedCount = 10 * i;  // 1005: no count -> per-game fallback
  return d;
};
const grpGames = { 700: [{ id: 7001, name: "Group Hit", rootPlace: { id: 7101 }, placeVisits: 50, created: day(1), updated: day(2) }, { id: 7002, name: "Group Two", rootPlace: { id: 7102 }, placeVisits: 20 }],
  800: [{ id: 8001, name: "Other Owned", rootPlace: { id: 8101 }, placeVisits: 5 }], 900: [] };
const grpDetail = { 7001: { id: 7001, rootPlaceId: 7101, name: "Group Hit", playing: 40, visits: 123456, favoritedCount: 77 }, 7002: { id: 7002, rootPlaceId: 7102, name: "Group Two", playing: 0, visits: 20, favoritedCount: 1 }, 8001: { id: 8001, rootPlaceId: 8101, name: "Other Owned", playing: 1, visits: 5, favoritedCount: 0 } };
const groupsResp = { data: [
  { group: { id: 900, name: "Shared Money", memberCount: 50, owner: { userId: 99 } }, role: { rank: 200 } },
  { group: { id: 700, name: "My Studio", memberCount: 1234, owner: { userId: UID } }, role: { rank: 255 } },
  { group: { id: 800, name: "No Money Access", memberCount: 3, owner: { userId: UID } }, role: { rank: 254 } },
  { group: { id: 901, name: "Just A Member", memberCount: 9, owner: { userId: 98 } }, role: { rank: 1 } },
] };
const txRow = (i, gid) => ({ id: i, idHash: `g${gid}-${i}`, transactionType: "Sale", created: day(300 - i), isPending: i === 0, agent: { id: 3, type: "User", name: "Buyer" + i }, details: { id: 40 + i, name: "Pass " + i, type: "GamePass" }, currency: { amount: 25 * (i + 1), type: "Robux" } });

// ── request log + mocks ──
const calls = []; const nonGet = []; const foreign = [];
const count = (re) => calls.filter((u) => re.test(u)).length;
const json = (r, body, status = 200) => r.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const NAV = `<div id="navbar" style="display:flex;justify-content:flex-end;padding:8px"><div id="navbar-settings"><button aria-controls="radix-9" data-state="closed">&#9881;</button></div></div>
<script>(() => { const btn = document.querySelector("#navbar-settings button"); let w = null;
  btn.addEventListener("click", () => { if (w) { w.remove(); w = null; btn.setAttribute("data-state", "closed"); return; }
    setTimeout(() => { w = document.createElement("div"); w.innerHTML = '<div id="radix-9" role="dialog"><div role="menu"><a role="menuitem" href="https://www.roblox.com/my/account" class="mi"><span>Settings</span></a><a role="menuitem" href="https://www.roblox.com/help" class="mi"><span>Help</span></a></div></div>';
      document.body.append(w); btn.setAttribute("data-state", "open"); }, 40); }); })();</script>`;
// Roblox's own theme tokens (names verified live, docs/port/DESIGN.md), both themes, so light/dark is really exercised
const RBX_THEME = `body.light-theme{--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-surface-200:#fff;--color-content-default:#494d5a;--color-content-emphasis:#202227;--color-content-muted:#5d6275;--color-stroke-default:rgba(0,0,0,.12);--color-stroke-emphasis:rgba(0,0,0,.2);--color-state-hover:rgba(0,0,0,.06);background:#fff;color:#202227}
body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#bcbec8;--color-stroke-default:rgba(255,255,255,.12);--color-stroke-emphasis:rgba(255,255,255,.2);--color-state-hover:rgba(255,255,255,.08);background:#121215;color:#f7f7f8}`;
const stub = (title) => `<!doctype html><html><head><meta charset="utf-8"><meta name="user-data" data-userid="${UID}"><title>${title}</title><style>${RBX_THEME}</style></head><body class="rbx-body light-theme" style="margin:0;font:16px sans-serif">${NAV}<h1 style="padding:16px">${title} (stub)</h1></body></html>`;
await ctx.route(/^https?:\/\//, async (r) => {
  const req = r.request(), url = req.url(), u = new URL(url);
  if (req.method() !== "GET") nonGet.push(req.method() + " " + url);
  if (!/(^|\.)roblox\.com$|(^|\.)rbxcdn\.com$/.test(u.hostname)) { foreign.push(url); return r.abort(); }
  if (u.hostname === "www.roblox.com") return r.fulfill({ status: 200, contentType: "text/html", body: stub(u.pathname.includes("transactions") ? "Transactions" : u.pathname.includes("account") ? "Settings" : "Page") });
  if (u.hostname.endsWith("rbxcdn.com")) return r.fulfill({ status: 200, contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50" fill="#888"/></svg>` });
  calls.push(url);
  const p = u.pathname, q = u.searchParams;
  if (p === "/v1/users/authenticated") return json(r, { id: UID, name: "me" });
  if (u.hostname === "develop.roblox.com") {
    if (p === "/v1/user/universes") return q.get("cursor") === "p2" ? json(r, { data: userUni.slice(50), nextPageCursor: null }) : json(r, { data: userUni.slice(0, 50), nextPageCursor: "p2" });
    return json(r, { errors: [{ code: 2 }] }, 403); // communities: not via develop -> public listing
  }
  let m;
  if ((m = /^\/v2\/groups\/(\d+)\/games$/.exec(p))) return json(r, { data: grpGames[m[1]] ?? [], nextPageCursor: null });
  if (p === "/v1/games") { const ids = q.get("universeIds").split(",").map(Number); return json(r, { data: ids.map((id) => grpDetail[id] ?? detail(id)) }); }
  if (p === "/v1/games/votes") { const ids = q.get("universeIds").split(",").map(Number); return json(r, { data: ids.map((id) => ({ id, upVotes: id % 10 === 0 ? 0 : 90 + (id % 10), downVotes: id % 10 === 0 ? 0 : 10 })) }); }
  if ((m = /^\/v1\/games\/(\d+)\/favorites\/count$/.exec(p))) return json(r, { favoritesCount: 4242 });
  if (p === "/v1/games/icons") { const ids = q.get("universeIds").split(","); return json(r, { data: ids.map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: `https://tr.rbxcdn.com/icon-${id}/50/50/Image/Webp/noFilter` })) }); }
  if (p === `/v1/users/${UID}/groups/roles`) return json(r, groupsResp);
  if ((m = /^\/v1\/groups\/(\d+)\/membership$/.exec(p))) return json(r, { permissions: { groupEconomyPermissions: { viewGroupPayouts: m[1] === "900", spendGroupFunds: false } } });
  if ((m = /^\/v1\/groups\/(\d+)\/currency$/.exec(p))) return m[1] === "800" ? json(r, { errors: [{ code: 3 }] }, 403) : json(r, { robux: m[1] === "700" ? 12345 : 5 });
  if ((m = /^\/v1\/groups\/(\d+)\/revenue\/summary\/(day|week|month|year)$/.exec(p))) return m[1] === "800" ? json(r, { errors: [] }, 401)
    : json(r, { itemSaleRobux: m[2] === "year" ? 99999 : 1000, pendingRobux: 250, premiumPayouts: 100, recurringRobuxStipend: 0 });
  if ((m = /^\/transaction-records\/v1\/groups\/(\d+)\/transactions$/.exec(p))) return m[1] === "800" ? json(r, {}, 403) : json(r, { data: Array.from({ length: 30 }, (_, i) => ({ ...txRow(i, m[1]), transactionType: q.get("transactionType") })), nextPageCursor: "more" });
  if (p === `/transaction-records/v1/users/${UID}/transaction-totals`) return json(r, { salesTotal: 10000, groupPayoutsTotal: 500, purchasesTotal: -800, premiumStipendsTotal: 450, currencyPurchasesTotal: 4000 });
  if (p === "/v1/developer-exchange/info") return json(r, { conversionPercent: 0.0038 });
  return json(r, { errors: [{ message: "unmocked" }] }, 404);
});

const errs = [];
try {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(e.message));

  // 1. plain /my/account: nothing happens, nothing is fetched
  await page.goto("https://www.roblox.com/my/account", { waitUntil: "load" }); await sleep(800);
  check("plain /my/account: no dashboard, no Roblox API call", (await page.locator("#rx-creator").count()) === 0 && calls.length === 0, calls.join(" "));

  // 2. deep link
  await page.goto("https://www.roblox.com/my/account?roxtra=creator", { waitUntil: "load" });
  await page.waitForSelector("#rx-creator .rx-cr-games tbody tr", { timeout: 10000 });
  await sleep(500);
  check("deep link: parameter removed from the address bar", !page.url().includes("roxtra="), page.url());
  const tabs = await page.$$eval("#rx-creator .rx-cr-tab", (b) => b.map((x) => x.textContent));
  check("tabs: You + owned communities only (owned first)", JSON.stringify(tabs) === JSON.stringify(["You", "My Studio", "No Money Access"]), tabs.join("|"));
  check("'Other communities' button offered", (await page.locator("#rx-creator .rx-cr-more").count()) === 1);
  const rows = await page.locator("#rx-creator .rx-cr-pane:not([hidden]) .rx-cr-games tbody tr").count();
  check("user: 60 experiences (archived one left out)", rows === 60, String(rows));
  check("develop listing paged (2 calls), batched details/votes (<=50 ids each), icons in one call",
    count(/develop\.roblox\.com\/v1\/user\/universes/) === 2 && count(/games\.roblox\.com\/v1\/games\?universeIds=/) === 2 && count(/v1\/games\/votes/) === 2 && count(/v1\/games\/icons/) === 1
    && calls.filter((u) => /universeIds=/.test(u)).every((u) => new URL(u).searchParams.get("universeIds").split(",").length <= 100)
    && calls.filter((u) => /\/v1\/games(\/votes)?\?universeIds=/.test(u)).every((u) => new URL(u).searchParams.get("universeIds").split(",").length <= 50), calls.filter((u) => /universeIds/.test(u)).join("\n"));
  check("favourite count fetched per game only where details lacked it (1 call)", count(/favorites\/count/) === 1 && /games\/1005\/favorites/.test(calls.find((u) => /favorites\/count/.test(u)) ?? ""));
  const expVisits = userUni.filter((u) => !u.isArchived).reduce((a, u) => a + detail(u.id).visits, 0);
  const tileTitles = await page.$$eval("#rx-creator .rx-cr-pane:not([hidden]) .rx-cr-tile", (t) => t.map((x) => [x.querySelector("span").textContent, x.querySelector("b").textContent, x.title]));
  const visitsTile = tileTitles.find((t) => t[0] === "Total visits");
  check("totals: visits tile = sum (full number in the tooltip)", visitsTile && visitsTile[2] === expVisits.toLocaleString("en-US"), JSON.stringify(visitsTile) + " " + expVisits);
  check("totals: experiences tile", tileTitles.find((t) => t[0] === "Experiences")?.[1] === "60");
  const hub = await page.getAttribute("#rx-creator tr[data-universe='1001'] a.rx-cr-hub", "href");
  check("Creator Hub link per game", hub === "https://create.roblox.com/dashboard/creations/experiences/1001/overview", hub);
  check("private experiences tagged", (await page.locator("#rx-creator tr[data-universe='1003'] .rx-cr-priv").count()) === 1 && (await page.locator("#rx-creator tr[data-universe='1001'] .rx-cr-priv").count()) === 0);
  const firstName = () => page.textContent("#rx-creator .rx-cr-pane:not([hidden]) .rx-cr-games tbody tr:first-child .rx-cr-game a");
  check("default sort: most playing first", (await firstName()) === "Game 59", await firstName());
  await page.click("#rx-creator .rx-cr-pane:not([hidden]) th button:has-text('Visits')");
  check("sort by visits", (await firstName()) === "Game 42", await firstName());
  const like = await page.textContent("#rx-creator tr[data-universe='1010'] td:nth-child(5)");
  check("no votes -> ratio '-'", like.trim() === "-", like);
  await page.fill("#rx-creator .rx-cr-pane:not([hidden]) input[type=search]", "game 1");
  const filtered = await page.locator("#rx-creator .rx-cr-pane:not([hidden]) .rx-cr-games tbody tr").count();
  check("filter narrows rows", filtered === 11, String(filtered)); // Game 1, 10..19
  await page.fill("#rx-creator .rx-cr-pane:not([hidden]) input[type=search]", "");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#rx-creator .rx-cr-pane:not([hidden]) .rx-cr-btn:has-text('Download CSV')")]);
  const csv = fs.readFileSync(await dl.path(), "utf8").replace(/^﻿/, "");
  check("CSV: header + 60 rows, quoting", csv.startsWith("Universe ID,Place ID,Name,") && (csv.match(/\r\n/g) ?? []).length === 61 && csv.includes('"Obby, ""Hard"""'), csv.slice(0, 120));
  check("CSV filename", /^roxtra-experiences-you-\d{4}-\d\d-\d\d\.csv$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  await page.waitForFunction(() => /Creator income/.test(document.querySelector("#rx-creator .rx-cf")?.textContent ?? ""), null, { timeout: 8000 });
  const fin = await page.textContent("#rx-creator .rx-cr-pane:not([hidden]) .rx-cf");
  check("personal money: creator income excludes bought Robux and stipends", /R\$ 10,500\s*Creator income/.test(fin), fin.slice(0, 200));
  check("personal money: DevEx value from Roblox's rate ($39.90)", /\$39\.90/.test(fin), fin.slice(0, 200));
  check("personal totals asked for Month", calls.some((u) => /transaction-totals\?timeFrame=Month/.test(u)));
  const noOverflow = await page.$$eval("#rx-creator .rx-cr-tile b, #rx-creator .rx-cf-tile b", (bs) => bs.every((b) => b.scrollWidth <= b.clientWidth + 1));
  check("tile numbers fit their tiles (no clipped text)", noOverflow);
  await page.screenshot({ path: path.join(OUT, "creator-light.png") });
  await page.evaluate(() => document.body.classList.replace("light-theme", "dark-theme")); await sleep(300);
  const bgDark = await page.$eval("#rx-creator .rx-cr-dlg", (d) => getComputedStyle(d).backgroundColor);
  const selBorder = await page.$eval("#rx-creator .rx-cr-tab[aria-selected=true]", (t) => getComputedStyle(t).borderBottomColor);
  const fgDark = await page.$eval("#rx-creator .rx-cr-tile b", (b) => getComputedStyle(b).color);
  check("dark theme follows Roblox (dialog on surface-100, light text)", bgDark === "rgb(25, 26, 31)" && fgDark === "rgb(247, 247, 248)", bgDark + " " + fgDark);
  const blueish = (c) => { const [r, g, b] = (c.match(/\d+/g) ?? []).map(Number); return b > r + 40 && b > g + 20; };
  check("selected tab accent is not blue or purple", !blueish(selBorder), selBorder);
  await page.screenshot({ path: path.join(OUT, "creator-dark.png") });
  await page.evaluate(() => document.body.classList.replace("dark-theme", "light-theme"));

  // 3. owned community with money
  const before700 = count(/groups\/700/);
  check("community data not fetched before its tab is opened", before700 === 0);
  await page.click("#rx-creator .rx-cr-tab:has-text('My Studio')");
  await page.waitForFunction(() => /Group Hit/.test(document.querySelector("#rx-creator .rx-cr-pane:not([hidden])")?.textContent ?? ""), null, { timeout: 8000 });
  await page.waitForFunction(() => /Recent transactions/.test(document.querySelector("#rx-creator .rx-cr-pane:not([hidden])")?.textContent ?? "") && document.querySelectorAll("#rx-creator .rx-cr-pane:not([hidden]) .rx-cf table").length >= 2, null, { timeout: 8000 });
  const g7 = await page.textContent("#rx-creator .rx-cr-pane:not([hidden])");
  check("community: develop refused -> public listing, noted", /Public experiences only/.test(g7) && count(/v2\/groups\/700\/games/) === 1, g7.slice(0, 200));
  check("community: funds, pending, revenue", /R\$ 12,345\s*Community funds/.test(g7) && /R\$ 250\s*Pending Robux/.test(g7) && /R\$ 1,100\s*Revenue, last month/.test(g7) && /Sales of goods/.test(g7) && !/Recurring stipend/.test(g7), g7.slice(0, 600));
  check("community: DevEx value of funds", /\$46\.91/.test(g7));
  const txRows = await page.locator("#rx-creator .rx-cr-pane:not([hidden]) .rx-cf table").nth(1).locator("tr").count();
  check("community: recent transactions (25 shown + header), pending marked", txRows === 26 && /Pass 0 \(pending\)/.test(g7), String(txRows));
  const typeSelector = "#rx-creator .rx-cr-pane:not([hidden]) select[aria-label='Transaction type']";
  await page.selectOption(typeSelector, "GroupPayout");
  await page.waitForSelector('#rx-creator .rx-cr-pane:not([hidden]) .rx-cf td.rx-out:has-text("-R$ 25")');
  await page.selectOption(typeSelector, "Sale");
  check("community transactions url", calls.some((u) => /transaction-records\/v1\/groups\/700\/transactions\?transactionType=Sale&limit=25/.test(u)));
  await page.selectOption("#rx-creator .rx-cr-pane:not([hidden]) select[aria-label='Revenue period']", "year");
  await page.waitForFunction(() => /Revenue, last year/.test(document.querySelector("#rx-creator .rx-cr-pane:not([hidden])")?.textContent ?? ""), null, { timeout: 8000 });
  check("revenue period switch -> /year", calls.some((u) => /revenue\/summary\/year/.test(u)));
  await page.screenshot({ path: path.join(OUT, "creator-group.png") });

  // 4. owned community without money permission: section hidden silently
  await page.click("#rx-creator .rx-cr-tab:has-text('No Money Access')");
  await page.waitForFunction(() => /Other Owned/.test(document.querySelector("#rx-creator .rx-cr-pane:not([hidden])")?.textContent ?? ""), null, { timeout: 8000 });
  await sleep(600);
  const g8 = await page.textContent("#rx-creator .rx-cr-pane:not([hidden])");
  check("401/403 on funds and revenue: money section removed, no error text", !/Community money|Could not load|Roblox did not allow|hidden for your role/.test(g8) && count(/groups\/800\/transactions/) === 0, g8.slice(0, 300));

  // 5. other communities: membership check on demand
  const memb0 = count(/membership/);
  await page.click("#rx-creator .rx-cr-more");
  await page.waitForFunction(() => /more found|No other/.test(document.querySelector("#rx-creator .rx-cr-more")?.textContent ?? ""), null, { timeout: 8000 });
  const tabs2 = await page.$$eval("#rx-creator .rx-cr-tab", (b) => b.map((x) => x.textContent));
  check("other communities: only the one sharing money is added", memb0 === 0 && count(/membership/) === 2 && tabs2.includes("Shared Money") && !tabs2.includes("Just A Member"), tabs2.join("|"));

  // 6. close and reopen in place (gear item event): cached, no repeat requests
  await page.keyboard.press("Escape"); await sleep(500);
  check("Escape closes the dashboard", (await page.locator("#rx-creator").count()) === 0);
  const n0 = calls.length;
  const handled = await page.evaluate(() => !document.dispatchEvent(new CustomEvent("roxtra:open-creator", { cancelable: true })));
  await page.waitForSelector("#rx-creator .rx-cr-games tbody tr", { timeout: 8000 }); await sleep(500);
  check("in-place open event handled; reopening uses the tab cache (no new game/universe calls)", handled && calls.slice(n0).filter((u) => /universes|universeIds/.test(u)).length === 0, calls.slice(n0).join("\n"));
  await page.close();

  // 7. gear menu item on another page
  const g = await ctx.newPage(); g.on("pageerror", (e) => errs.push(e.message));
  await g.goto("https://www.roblox.com/info/terms", { waitUntil: "load" }); await sleep(400);
  await g.click("#navbar-settings button"); await g.waitForSelector("#radix-9 [data-rx-gear-creator]", { timeout: 4000 });
  const items = await g.$$eval("#radix-9 [role=menuitem]", (a) => a.map((x) => [x.textContent.trim(), x.getAttribute("href")]));
  const ci = items.findIndex((x) => x[0] === "Creator dashboard");
  const names = () => g.$$eval("#radix-9 [role=menuitem]", (a) => a.map((x) => x.textContent.trim()).join("|"));
  const REST = "Help"; // this mock menu has only Settings and Help
  // default settings: order is Settings, ROXTRA settings, Creator dashboard, Layout, then Roblox's own items
  check("gear: Creator dashboard item after Settings (and ROXTRA settings) with the deep link", items[0][0] === "Settings" && ci > 0 && items[ci][1] === "https://www.roblox.com/my/account?roxtra=creator" && items.filter((x) => x[0] === "Creator dashboard").length === 1 && items.slice(0, ci).every((x) => ["Settings", "ROXTRA settings"].includes(x[0])), JSON.stringify(items));
  check("gear (Layout on): Creator dashboard comes before Layout, and Roblox's items follow", items.map((x) => x[0]).join("|").includes("Creator dashboard|Layout|" + REST), items.map((x) => x[0]).join("|"));
  await g.keyboard.press("Escape").catch(() => {}); await sleep(200);
  await g.click("#radix-9 [data-rx-gear-creator]");
  await g.waitForSelector("#rx-creator .rx-cr-dlg", { timeout: 8000 });
  check("gear item from another page opens the dashboard", /\/my\/account$/.test(new URL(g.url()).pathname));
  const reopen = async () => { await g.goto("https://www.roblox.com/info/terms", { waitUntil: "load" }); await sleep(300); await g.click("#navbar-settings button"); await g.waitForSelector("#radix-9 [role=menuitem]", { timeout: 4000 }); await sleep(500); };
  // Layout off: Creator dashboard is directly followed by Roblox's own items
  await putS({ "layout.editor": false, "creator.gearItem": true }); await sleep(200); await reopen();
  check("gear (Layout off): Creator dashboard directly before Help, no Layout item", /Creator dashboard\|Help$/.test(await names()) && (await g.locator("#radix-9 [data-rx-gear-layout]").count()) === 0, await names());
  // each item follows its own switch
  await putS({ "layout.editor": true, "creator.gearItem": false }); await sleep(200); await reopen();
  check("creator.gearItem off, Layout on: Layout stays, no Creator item", (await g.locator("#radix-9 [data-rx-gear-creator]").count()) === 0 && (await g.locator("#radix-9 [data-rx-gear-layout]").count()) === 1 && (await names()).includes("Layout"), await names());
  await putS({ "layout.editor": false, "creator.gearItem": false }); await sleep(200); await reopen();
  check("creator.gearItem off, Layout off: plain Roblox menu, no Roxtra item of either kind", (await g.locator("#radix-9 [data-rx-gear-creator], #radix-9 [data-rx-gear-layout]").count()) === 0, await names());
  await putS({ "layout.editor": true });
  await putS({ "creator.gearItem": true, "creator.enabled": false });
  await g.goto("https://www.roblox.com/my/account?roxtra=creator", { waitUntil: "load" }); await sleep(900);
  check("creator.enabled off: deep link does nothing", (await g.locator("#rx-creator").count()) === 0);
  await putS({ "creator.enabled": true });
  await g.close();

  // 8. Spending panel: the old Community revenue section is gone (transactions.groupTab was cut; the dashboard and the funds pill stay)
  const t = await ctx.newPage(); t.on("pageerror", (e) => errs.push(e.message));
  await t.route("https://apis.roblox.com/transaction-records/v1/users/10/transactions**", (r) => json(r, { data: [], nextPageCursor: null }));
  await t.goto("https://www.roblox.com/transactions", { waitUntil: "load" });
  await t.waitForSelector("#rx-spend .rx-pill", { timeout: 8000 }); await t.click("#rx-spend .rx-pill");
  await sleep(500);
  check("Spending has no Community revenue section any more (the Creator dashboard shows it)", (await t.locator("#rx-spend details.rx-grp").count()) === 0 && !/Community revenue/.test(await t.textContent("#rx-spend")));
  await t.close();

  check("only GET requests", nonGet.length === 0, nonGet.join("\n"));
  check("no request to any non-Roblox host", foreign.length === 0, foreign.join("\n"));
  check("no page errors", errs.length === 0, errs.join("\n"));
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
console.log(results.every(Boolean) ? "ALL PASS" : "SOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
