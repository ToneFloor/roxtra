// Mocked-API test: /trades needs login, so the page and the trades API are stubbed.
// Phases: A) defaults (tabs, lazy fetch, completed P/L, load more) + search/filter, risk score + pills, completed dates, recent items
//         B) rules ON, dry run  C) live mode + confirmation  D) every trade extra switched off.
//         E) Rolimons values (default ON): background fetch mocked with context.route on api.rolimons.com.
// Every non-www roblox.com request is stubbed; anything unstubbed is aborted and fails the run (no live calls).
// Phases A-D run with trades.rolimons OFF (so their RAP expectations are unchanged) and assert zero Rolimons requests.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-expose-headers": "x-csrf-token,retry-after", "content-type": "application/json" };
const me = { id: 10, name: "me" };
const asset = (n, rap) => ({ id: n, assetId: n, name: "Item " + n, recentAveragePrice: rap });
const other = (id, name, displayName) => ({ id, name, displayName });
const mk = (id, user, mine, theirs) => ({ id, offers: [{ user: me, userAssets: mine, robux: 0 }, { user, userAssets: theirs.items, robux: theirs.robux ?? 0 }] });
const trades = {
  1: { id: 1, offers: [{ user: me, userAssets: [asset(1, 1000)], robux: 0 }, { user: other(21, "fairpal", "Fair Pal"), userAssets: [asset(2, 800)], robux: 300 }] },
  2: { id: 2, offers: [{ user: other(22, "sneaky"), userAssets: [asset(3, 100)], robux: 0 }, { user: me, userAssets: [{ ...asset(4, 1000), serialNumber: 3 }], robux: 0 }] },
  3: { id: 3, offers: [{ user: me, userAssets: [asset(5, 500)], robux: 0 }, { user: other(23, "gifter"), userAssets: [asset(6, 900)], robux: 0 }] },
  // outbound
  5: mk(5, other(25, "outpal"), [asset(7, 1000)], { items: [asset(8, 1000)] }),
  // phases F/G only (the lists below serve them only then): outbound that lost value (-700), inbound I would lose Value on but receive a projected item
  6: mk(6, other(26, "snipe", "Snipe Pal"), [asset(20, 1000)], { items: [asset(21, 300)] }),
  7: mk(7, other(27, "projguy", "Proj Guy"), [asset(1, 1000)], { items: [asset(6, 900)] }),
  // completed: +500, -300, +20 (fair), then page 2: +200 via taxed Robux
  11: mk(11, other(31, "c1"), [asset(10, 1000)], { items: [asset(11, 1500)] }),
  12: mk(12, other(32, "c2"), [asset(12, 1000)], { items: [asset(13, 700)] }),
  13: mk(13, other(33, "c3"), [asset(14, 1000)], { items: [asset(15, 1020)] }),
  14: mk(14, other(34, "c4"), [asset(16, 1000)], { items: [asset(17, 500)], robux: 1000 }),
};
const who = (id) => { const o = trades[id].offers.find((x) => x.user.id !== 10); return o.user; };
const CREATED = { 11: "2026-11-20T10:00:00Z", 12: "2026-11-21T10:00:00Z", 13: "2026-11-22T10:00:00Z", 14: "2026-11-23T10:00:00Z" };
const row = (id) => ({ id, user: who(id), created: CREATED[id] ?? "2026-12-01T00:00:00Z", status: "Open" });

// Item sales history (resale-data), relative to now so the 30-day window of the risk formula lines up.
// asset 2 = recent spike (3 last sales at 2x) -> score 0.6; asset 8 = recent drop (3 last sales at half) -> 0.3 - 0.15 (RAP 100 above the 95 stable price) = 0.15; everything else is flat (0).
const DAY = 86400000;
const resale = (assetId) => {
  const shape = assetId === 2 ? (d) => (d <= 2 ? 200 : 100) : assetId === 8 ? (d) => (d <= 2 ? 50 : 100) : () => 100;
  const pts = (f) => Array.from({ length: 60 }, (_, i) => { const d = 59 - i; return { date: new Date(Date.now() - d * DAY - 3600e3).toISOString(), value: f(d) }; });
  return { recentAveragePrice: 100, originalPrice: null, sales: 999, assetStock: null, numberRemaining: null, priceDataPoints: pts(shape), volumeDataPoints: pts(() => 5) };
};
// Inbox + TradeRobux records used to find completed dates (newest first, like Roblox).
const sysMsg = (subject, created) => ({ id: Math.floor(Math.random() * 1e9), subject, created, sender: { id: 1 } });
const INBOX = [
  [sysMsg("Trade with c4 completed!", "2026-11-23T11:00:00Z"), sysMsg("Trade with zed completed!", "2026-11-22T08:00:00Z")],
  [sysMsg("Trade with c1 completed!", "2026-11-20T12:30:00Z"), sysMsg("You have a Trade request from c1.", "2026-11-20T10:00:10Z")],
];
const ROBUX = [{ created: "2026-11-21T15:00:00Z", agent: { id: 32 } }];

const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const setRules = (rules) => sw.evaluate(async (r) => { await chrome.storage.local.set({ "roxtra.tradeRules@10": { rules: r, audit: [] } }); }, rules);
const clearSettings = (keys) => sw.evaluate(async (ks) => { const g = await chrome.storage.local.get("roxtra.settings"); const o = g["roxtra.settings"] ?? {}; ks.forEach((k) => delete o[k]); await chrome.storage.local.set({ "roxtra.settings": o }); }, keys);
// Rolimons mock (the background worker's fetch). Real row shape: 11 values. 1 valued, 2 unvalued (default_value = its RAP), 4 valued, 6 valued + projected.
const ROL_ROWS = {
  1: ["Item 1", "I1", 1100, 1500, 1500, 3, 3, -1, -1, -1, 1],
  2: ["Item 2", "", 900, -1, 900, 2, 2, -1, -1, -1, 1],
  4: ["Item 4", "", 1000, 1200, 1200, 1, 2, -1, -1, 1, 1],
  6: ["Item 6", "", 950, 1000, 1000, 1, 0, 1, -1, -1, 1],
};
const rolCalls = [];
await ctx.route("https://api.rolimons.com/**", (r) => {
  const req = r.request(); rolCalls.push({ url: req.url(), inm: req.headers()["if-none-match"] ?? null, cookie: req.headers()["cookie"] ?? null });
  r.fulfill({ status: 200, headers: { "content-type": "application/json", etag: 'W/"mock1"' }, body: JSON.stringify({ success: true, item_count: Object.keys(ROL_ROWS).length, items: ROL_ROWS }) });
});
const getAuto = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.tradeRules@10"))["roxtra.tradeRules@10"]);

try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => errs.push(e.message));
  const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
  const listCalls = []; const declines = []; let csrfChallenges = 0; let accepts = 0;
  let inIds = [1, 2, 3], outIds = [5]; const rate429Once = new Set(); const declineAttempts = [];
  const blockPosts = [], blockChecks = []; const alreadyBlocked = new Set([21]);
  const leaks = []; const resaleCalls = []; let catalogCalls = 0, catalogChallenges = 0, msgCalls = 0, robuxCalls = 0, thumbCalls = 0;
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, r => { leaks.push(r.request().url()); r.abort(); });
  // no collectible id: getResaleHistory falls back to economy's resale-data, mocked next
  await page.route(/^https:\/\/catalog\.roblox\.com\/v1\/catalog\/items\/\d+\/details/, r => json(r, {}));
  await page.route("https://economy.roblox.com/v1/assets/*/resale-data", r => { const id = Number(/assets\/(\d+)\//.exec(r.request().url())[1]); resaleCalls.push(id); json(r, resale(id)); });
  await page.route("https://catalog.roblox.com/v1/catalog/items/details", r => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (!req.headers()["x-csrf-token"]) { catalogChallenges++; return json(r, {}, 403, { "x-csrf-token": "tok456" }); }
    catalogCalls++;
    json(r, { data: req.postDataJSON().items.map((i) => ({ id: i.id, name: "Item " + i.id, lowestResalePrice: i.id === 6 ? 100 : undefined })) });
  });
  await page.route(/privatemessages\.roblox\.com\/v1\/messages\?/, r => { msgCalls++; const n = Number(new URL(r.request().url()).searchParams.get("pageNumber")); json(r, { collection: INBOX[n] ?? [], totalPages: INBOX.length, pageNumber: n }); });
  await page.route(/economy\.roblox\.com\/v2\/users\/10\/transactions\?/, r => { robuxCalls++; json(r, { data: ROBUX, nextPageCursor: null }); });
  await page.route(/thumbnails\.roblox\.com\/v1\/assets\?/, r => { thumbCalls++; const ids = new URL(r.request().url()).searchParams.get("assetIds").split(",").map(Number); json(r, { data: ids.map((id) => ({ targetId: id, state: "Completed", imageUrl: "https://t0.rbxcdn.com/mock.png" })) }); });
  await page.route("https://t0.rbxcdn.com/mock.png", r => r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") }));
  await page.route("https://www.roblox.com/trades**", r => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>t</title><body style='font:16px sans-serif'><h1>Trades (stub)</h1></body>" }));
  let viewer = me;
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, viewer));
  // Rules, audit log and completed-date cache are per Roblox account (key@<id>). The mock viewer is 10; account 77 shares the browser and has its own
  // (a date for trade 13 that nobody found for account 10, and an audit row for trade 999): none of it may show up or change.
  await sw.evaluate(async () => { await chrome.storage.local.set({
    "roxtra.tradeDates@77": { 13: { completed: "2026-11-22T00:00:00.000Z" } },
    "roxtra.tradeRules@77": { rules: { minGainPct: 99 }, audit: [{ at: "2026-12-01T00:00:00.000Z", tradeId: 999, userId: 5, userName: "x77", mode: "dry-run", outcome: "would-decline", reasons: ["r77"] }], evaluated: [999] } }); });
  await page.route(/trades\.roblox\.com\/v1\/trades\/(Inbound|Outbound|Completed)\?/, r => {
    const u = new URL(r.request().url()); const type = /trades\/(\w+)$/.exec(u.pathname)[1]; const cursor = u.searchParams.get("cursor");
    listCalls.push({ type, cursor, limit: u.searchParams.get("limit") });
    const ids = type === "Inbound" ? inIds : type === "Outbound" ? outIds : cursor ? [14] : [11, 12, 13];
    json(r, { data: ids.map(row), nextPageCursor: type === "Completed" && !cursor ? "c2" : null });
  });
  await page.route(/trades\.roblox\.com\/v1\/trades\/(\d+)$/, r => json(r, trades[/(\d+)$/.exec(r.request().url())[1]]));
  await page.route(/trades\.roblox\.com\/v1\/trades\/\d+\/(accept|decline)/, r => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (!req.headers()["x-csrf-token"]) { csrfChallenges++; return json(r, {}, 403, { "x-csrf-token": "tok123" }); }
    const m = /trades\/(\d+)\/(accept|decline)/.exec(req.url());
    if (m[2] === "decline") declineAttempts.push(Number(m[1]));
    if (m[2] === "decline" && rate429Once.delete(Number(m[1]))) return json(r, {}, 429, { "retry-after": "1" });
    if (m[2] === "accept") accepts++; else declines.push(Number(m[1]));
    json(r, {});
  });
  // Block From Trades (mock only): user-blocking-api on apis.roblox.com
  await page.route("https://apis.roblox.com/user-blocking-api/**", r => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (!req.headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok123" });
    if (/batch-check-reciprocal-block/.test(req.url())) {
      const body = req.postDataJSON(); blockChecks.push(body);
      return json(r, { users: body.userIds.map((id) => ({ userId: id, isBlocked: alreadyBlocked.has(id), isBlockingViewer: false })) });
    }
    const m = /users\/(\d+)\/block-user/.exec(req.url());
    if (m) {
      blockPosts.push(Number(m[1]));
      if (m[1] === "23") viewer = { id: 77 }; // Switch after the block, before the optional decline.
      return json(r, {});
    }
    json(r, {}, 404);
  });
  const open = async () => { await page.goto("https://www.roblox.com/trades", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#rx-trades .rx-pill", { timeout: 8000 }); };
  const texts = (sel) => page.$$eval(sel, (els) => els.map((e) => e.textContent));
  const rowsInfo = () => page.evaluate(() => [...document.querySelectorAll("#rx-trades .rx-t")].map(t => t.querySelector("strong").textContent + "|" + t.querySelector(".rx-chip").className.replace("rx-chip ", "") + "|" + (t.querySelector(".rx-num")?.textContent ?? "")));
  const settled = (n) => page.waitForFunction((n) => { const t = document.querySelectorAll("#rx-trades .rx-t"); return t.length === n && [...t].every((x) => !/Loading/.test(x.querySelector(".rx-chip").textContent)); }, n, { timeout: 8000 });

  // ── Phase A: defaults (Rolimons off here, see header) ──────────────────────
  await setSettings({ "trades.rolimons": false });
  await open();
  check("pill shows, nothing fetched yet", listCalls.length === 0);
  await page.click("#rx-trades .rx-pill");
  await settled(3);
  const info = await rowsInfo(); console.log("   ", JSON.stringify(info));
  check("tabs Inbound/Outbound/Completed, no Rules tab by default", JSON.stringify(await texts("#rx-trades .rx-tab")) === '["Inbound","Outbound","Completed"]');
  check("fair trade (items+taxed robux)", /Fair Pal\|rx-fair\|\+R\$ 10 /.test(info[0]), info[0]);
  check("trade 2: I get 100 for 1000 -> loss", /sneaky\|rx-loss\|-R\$ 900/.test(info[1]), info[1]);
  check("trade 3: gain", /gifter\|rx-win\|\+R\$ 400/.test(info[2]), info[2]);
  check("risk is lazy: no sales history, catalog, inbox or thumbnail request yet", resaleCalls.length === 0 && catalogCalls === 0 && catalogChallenges === 0 && msgCalls === 0 && robuxCalls === 0 && thumbCalls === 0);
  const numCls = await page.$$eval("#rx-trades .rx-t .rx-num", (els) => els.map((e) => e.className));
  check("pills: profit/loss pill is green/red by sign (fair +10 green, loss red, win green)", /rx-up/.test(numCls[0]) && /rx-dn/.test(numCls[1]) && /rx-up/.test(numCls[2]), JSON.stringify(numCls));
  check("no risk pill before anything is scored", (await page.$$("#rx-trades .rx-risk")).length === 0);
  check("search box + verdict + risk filters are shown", (await page.$$('#rx-trades [data-filter="q"], #rx-trades [data-filter="verdict"], #rx-trades [data-filter="risk"]')).length === 3);
  await page.click("#rx-trades .rx-t >> nth=0");
  const det = await page.textContent("#rx-trades .rx-t.rx-open .rx-det");
  check("detail shows after-tax Robux", /after 30% tax/.test(det) && /R\$ 210/.test(det), det);
  check("only Inbound fetched so far, 25 per page", listCalls.length === 1 && listCalls[0].type === "Inbound" && listCalls[0].limit === "25", JSON.stringify(listCalls));
  check("no rules UI without the setting", (await page.$$("#rx-trades .rx-would, #rx-trades [data-act=decline-flagged]")).length === 0);
  // risk: opening a trade scores just that trade
  await page.waitForSelector('#rx-trades .rx-t[data-trade="1"] [data-riskbox="Insane Risk"]', { timeout: 8000 });
  const box1 = await page.textContent('#rx-trades .rx-t[data-trade="1"] [data-riskbox]');
  check("opened trade 1 scored from item sales history: Insane Risk, score 0.60, spike +82%", /Insane Risk \(score 0\.60\)/.test(box1) && /Recent price spike detected \(\+82% vs total history\)/.test(box1) && /Item 2 \(R\$ 800, 100% of what you receive\)/.test(box1), box1);
  check("only the received item (asset 2) was looked up, one catalog batch with the CSRF handshake", resaleCalls.join() === "2" && catalogCalls === 1 && catalogChallenges === 1, `${resaleCalls} ${catalogCalls} ${catalogChallenges}`);
  const pill1 = await page.$eval('#rx-trades .rx-t[data-trade="1"] .rx-risk', (e) => { const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); const r = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = "#000"; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); }; /* color-mix() computes to color(srgb ...): let the canvas turn any CSS colour into 0-255 */ const L = (c) => { const [R, G, B] = r(c).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * R + .7152 * G + .0722 * B; }; const cs = getComputedStyle(e); const a = L(cs.color), b = L(cs.backgroundColor); return [e.textContent, cs.backgroundColor, e.title, (Math.max(a, b) + .05) / (Math.min(a, b) + .05), cs.color]; });
  check("risk pill on the row: label, muted negative tone (not the old dark red), readable (>= 4.5:1), reason as tooltip", pill1[0] === "Insane Risk" && pill1[1] !== "rgb(90, 0, 0)" && pill1[3] >= 4.5 && /spike/.test(pill1[2]), JSON.stringify(pill1));
  check("only the opened trade has a risk pill", (await page.$$("#rx-trades .rx-risk")).length === 1);
  // Score risk button scores the rest
  check("Score risk offers the 2 unscored trades", /Score risk \(2\)/.test(await page.textContent('#rx-trades [data-act="score-risk"]')));
  await page.click('#rx-trades [data-act="score-risk"]');
  await page.waitForSelector("#rx-trades [data-risk-done]", { timeout: 8000 });
  const lv = await page.$$eval("#rx-trades .rx-t", (els) => els.map((e) => e.dataset.trade + ":" + (e.querySelector(".rx-risk")?.dataset.risk ?? "-")));
  check("trade 2 Medium (low serial given), trade 3 No Risk", lv.join() === "1:Insane Risk,2:Medium Risk,3:No Risk", lv.join());
  const box2 = await page.textContent('#rx-trades .rx-t[data-trade="2"] [data-riskbox]');
  check("trade 2 reason is plain language: low serial #3 given away, score 0.15", /score 0\.15/.test(box2) && /You give a low serial \(Item 4 #3\)/.test(box2) && /RAP may undervalue it/.test(box2), box2);
  check("trade 3: stable prices, score 0.00", /No Risk \(score 0\.00\)/.test(await page.textContent('#rx-trades .rx-t[data-trade="3"] [data-riskbox]')));
  check("scoring the rest looked up assets 3 and 6 only (asset 2 reused, 4 and 5 are items I give)", resaleCalls.slice().sort().join() === "2,3,6", resaleCalls.join());
  await page.screenshot({ path: path.join(OUT, "trades-risk.png") });

  // search + filter (inbound: 1 fair "Fair Pal"/Items 1,2, 2 loss "sneaky"/Items 3,4, 3 win "gifter"/Items 5,6)
  const vis = () => page.$$eval("#rx-trades .rx-t", (els) => els.filter((e) => e.offsetParent !== null).map((e) => e.dataset.trade).join());
  const q = '#rx-trades [data-filter="q"]';
  await page.fill(q, "sneaky"); check("search by player name", (await vis()) === "2");
  await page.fill(q, "fair pal"); check("search by display name (several words)", (await vis()) === "1");
  await page.fill(q, "item 6"); check("search by item name (item I would get)", (await vis()) === "3");
  await page.fill(q, "item 4"); check("search by item name (item I give)", (await vis()) === "2");
  await page.fill(q, "item 6 sneaky"); check("every word must match: no results shows a message", (await vis()) === "" && (await page.$$("#rx-trades [data-no-match]")).length === 1);
  check("count line says how many of the loaded trades match", /Showing 0 of 3 loaded trades/.test(await page.textContent("#rx-trades [data-filter-count]")));
  await page.fill(q, "item 6"); check("count line: 1 of 3", /Showing 1 of 3/.test(await page.textContent("#rx-trades [data-filter-count]")));
  await page.fill(q, "");
  check("empty search shows all again", (await vis()) === "1,2,3" && (await page.$$("#rx-trades [data-filter-count]")).length === 0);
  await page.selectOption('#rx-trades [data-filter="verdict"]', "loss"); check("verdict filter: lopsided only", (await vis()) === "2");
  await page.selectOption('#rx-trades [data-filter="verdict"]', "win"); check("verdict filter: in your favour only", (await vis()) === "3");
  await page.selectOption('#rx-trades [data-filter="verdict"]', "all");
  await page.selectOption('#rx-trades [data-filter="risk"]', "2"); check("risk filter: Medium or higher -> trades 1 and 2", (await vis()) === "1,2");
  await page.selectOption('#rx-trades [data-filter="risk"]', "3"); check("risk filter: High or higher -> trade 1", (await vis()) === "1");
  await page.selectOption('#rx-trades [data-filter="risk"]', "2"); await page.selectOption('#rx-trades [data-filter="verdict"]', "loss");
  check("risk + verdict combine (AND)", (await vis()) === "2");
  await page.click('#rx-trades [data-act="clear-filter"]');
  check("Clear resets search, verdict and risk", (await vis()) === "1,2,3" && (await page.inputValue(q)) === "" && (await page.$eval('#rx-trades [data-filter="risk"]', (e) => e.value)) === "0");

  await page.click('#rx-trades [data-tab="Outbound"]'); await settled(1);
  check("Outbound fetched lazily on first open", listCalls.length === 2 && listCalls[1].type === "Outbound");
  await page.click('#rx-trades [data-tab="Inbound"]'); await page.click('#rx-trades [data-tab="Outbound"]');
  check("re-opening a tab does not refetch", listCalls.length === 2);
  // risk filter on a tab that is not scored yet scores it by itself (user action = choosing the filter)
  const before = resaleCalls.length;
  check("Outbound not scored yet", (await page.$$("#rx-trades .rx-risk")).length === 0 && before === 3);
  await page.selectOption('#rx-trades [data-filter="risk"]', "2");
  await page.waitForFunction(() => [...document.querySelectorAll("#rx-trades .rx-t")].some((e) => e.offsetParent !== null), null, { timeout: 8000 });
  const ob = await page.textContent('#rx-trades .rx-t[data-trade="5"] [data-riskbox]');
  check("risk filter scored Outbound on demand: trade 5 (price drop +0.30, RAP above the lowered stable price -0.15 = 0.15) is Medium and shown", resaleCalls.slice(before).join() === "8" && (await vis()) === "5" && /Medium Risk \(score 0\.15\)/.test(ob) && /Recent price drop detected \(-47% vs 30-day stable\)/.test(ob), `${resaleCalls.slice(before)} | ${await vis()} | ${ob}`);
  await page.click('#rx-trades [data-act="clear-filter"]');
  check("Outbound row visible again after Clear", (await vis()) === "5");

  await page.click('#rx-trades [data-tab="Completed"]'); await settled(3);
  let sum = await page.textContent("#rx-trades [data-sum]");
  check("Completed P/L: total +R$ 220, 1 win 1 loss 1 fair", /\+R\$ 220/.test(sum) && /1 win · 1 loss · 1 fair/.test(sum), sum);
  check("Completed shows per-trade profit", /c1\|rx-win\|\+R\$ 500/.test((await rowsInfo())[0]) && /c2\|rx-loss\|-R\$ 300/.test((await rowsInfo())[1]));
  check("Load more button is offered", (await page.$$('#rx-trades [data-act="more"]')).length === 1);
  await page.click('#rx-trades [data-act="more"]'); await settled(4);
  sum = await page.textContent("#rx-trades [data-sum]");
  check("after Load more: running total includes page 2 (+R$ 420, 2 wins)", /\+R\$ 420/.test(sum) && /2 win · 1 loss · 1 fair/.test(sum), sum);
  // history: best (+R$ 500 with c1), worst (-R$ 300 with c2), net over time as a line (green: net is positive)
  await page.waitForFunction(() => document.querySelector("#rx-trades [data-history] svg"), null, { timeout: 5000 }).catch(() => {}); // drawn by the lazy module
  const hist = await page.$eval("#rx-trades [data-history]", (e) => ({ t: e.textContent, path: e.querySelector("svg path.rx-up")?.getAttribute("d") ?? "", stroke: e.querySelector("svg path.rx-up") ? getComputedStyle(e.querySelector("svg path.rx-up")).stroke : "" })).catch(() => null);
  check("Completed history: best and worst trade, net-over-time line in the gain colour", hist && /Best \+R\$ 500 with c1/.test(hist.t) && /Worst -R\$ 300 with c2/.test(hist.t) && hist.path.split("L").length === 4 && hist.stroke === "rgb(23, 112, 58)", JSON.stringify(hist));
  check("page 2 requested with the cursor; no more button", listCalls[3]?.cursor === "c2" && (await page.$$('#rx-trades [data-act="more"]')).length === 0, JSON.stringify(listCalls[3]));
  await page.screenshot({ path: path.join(OUT, "trades-completed.png") });

  // completed dates + recent items (Completed tab, 4 trades loaded). Dates are only looked up on request.
  check("completed dates are lazy: no inbox or Robux request yet", msgCalls === 0 && robuxCalls === 0);
  check("rows show the sent date only until looked up", (await texts("#rx-trades [data-dates]")).every((x) => /^Created /.test(x) && !/Completed/.test(x)) && (await page.$$("#rx-trades [data-dates]")).length === 4);
  check("recent items closed: no thumbnail request yet", thumbCalls === 0);
  await page.click("#rx-trades [data-recent] summary");
  await page.waitForFunction(() => document.querySelectorAll("#rx-trades .rx-ritem").length === 8, null, { timeout: 8000 });
  const ritems = await texts("#rx-trades .rx-ritem");
  check("recent items: gave = newest trade first (Items 16,14,12,10), got = (17,15,13,11)", ritems.join() === "Item 16,Item 14,Item 12,Item 10,Item 17,Item 15,Item 13,Item 11", ritems.join());
  await page.waitForFunction(() => [...document.querySelectorAll("#rx-trades .rx-ritem img")].every((i) => i.src.includes("mock.png")), null, { timeout: 8000 });
  check("recent item thumbnails loaded in one batch", thumbCalls === 1);
  await page.screenshot({ path: path.join(OUT, "trades-recent.png") });
  await page.click('#rx-trades .rx-ritem[data-asset="15"]');
  check("clicking a recent item filters the list to trades with it (c3)", (await page.inputValue(q)) === "Item 15" && (await vis()) === "13", await vis());
  await page.click('#rx-trades [data-act="clear-filter"]');
  check("Find completed dates button counts the 4 loaded trades", /Find completed dates \(4\)/.test(await page.textContent('#rx-trades [data-act="find-dates"]')));
  await page.click('#rx-trades [data-act="find-dates"]');
  await page.waitForFunction(() => /Found \d of 4/.test(document.querySelector("#rx-trades [data-dates-status]")?.textContent ?? ""), null, { timeout: 10000 });
  const fmt = (iso) => page.evaluate((i) => new Date(i).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }), iso);
  const dl = await texts("#rx-trades [data-dates]");
  check("c1: message found, I received it, completed time shown", dl[0].startsWith("Received ") && dl[0].endsWith("Completed " + await fmt("2026-11-20T12:30:00Z")), dl[0]);
  check("c2: found via TradeRobux record", dl[1].endsWith("Completed " + await fmt("2026-11-21T15:00:00Z")), dl[1]);
  check("c3: nothing matches -> not found", /Completed: not found$/.test(dl[2]), dl[2]);
  check("c4 (page 2): message found, I sent it", dl[3].startsWith("Sent ") && dl[3].endsWith("Completed " + await fmt("2026-11-23T11:00:00Z")), dl[3]);
  check("2 inbox pages and 1 Robux page read for all four (cached across rows)", msgCalls === 2 && robuxCalls === 1, `${msgCalls} ${robuxCalls}`);
  check("status says 3 of 4 found", /Found 3 of 4/.test(await page.textContent("#rx-trades [data-dates-status]")), await page.textContent("#rx-trades [data-dates-status]"));
  let dstore = await sw.evaluate(async () => (await chrome.storage.local.get("roxtra.tradeDates@10"))["roxtra.tradeDates@10"]);
  check("found dates remembered on this device (11, 12, 14; not the missing one)", Object.keys(dstore ?? {}).sort().join() === "11,12,14", JSON.stringify(dstore));
  await page.screenshot({ path: path.join(OUT, "trades-dates.png") });
  // search also works on the Completed tab, by item
  await page.fill(q, "item 15"); check("Completed: search by item", (await vis()) === "13");
  await page.fill(q, "c2"); check("Completed: search by player", (await vis()) === "12");
  await page.click('#rx-trades [data-act="clear-filter"]');

  // reopen: remembered dates show up without any inbox request
  msgCalls = 0; robuxCalls = 0;
  await open(); await page.click("#rx-trades .rx-pill"); await settled(3);
  await page.click('#rx-trades [data-tab="Completed"]'); await settled(3);
  const dl2 = await texts("#rx-trades [data-dates]");
  check("after reload the remembered dates are shown, no inbox/Robux request", msgCalls === 0 && robuxCalls === 0 && dl2[0].includes("Completed ") && dl2[1].includes("Completed ") && !/Completed/.test(dl2[2]), dl2.join(" | "));
  check("Find completed dates now only counts the one still missing", /Find completed dates \(1\)/.test(await page.textContent('#rx-trades [data-act="find-dates"]')));

  // ── Phase E: Rolimons values, defaults (setting removed -> default ON, basis Value) ──
  check("Phase A: zero Rolimons requests while the setting is off", rolCalls.length === 0);
  await clearSettings(["trades.rolimons", "trades.valueBasis"]);
  listCalls.length = 0; resaleCalls.length = 0;
  await open();
  check("Rolimons: loading the page with the pill closed fetched nothing (lazy)", rolCalls.length === 0);
  await page.click("#rx-trades .rx-pill"); await settled(3);
  await page.waitForSelector('#rx-trades [data-rolimons-line][data-state="ok"]', { timeout: 8000 });
  check("exactly one Rolimons request for the whole page of trades, no cookies, no If-None-Match yet", rolCalls.length === 1 && rolCalls[0].url === "https://api.rolimons.com/items/v2/itemdetails" && rolCalls[0].inm === null && !rolCalls[0].cookie, JSON.stringify(rolCalls));
  const credit = await page.textContent("#rx-trades [data-rolimons-line]");
  const creditHref = await page.getAttribute("#rx-trades [data-rolimons-line] a", "href");
  check("credit line: 'Values from Rolimons, updated just now' linking to rolimons.com", /^Values from Rolimons, updated just now$/.test(credit) && creditHref === "https://www.rolimons.com/", credit + " " + creditHref);
  const vinfo = await rowsInfo(); console.log("   ", JSON.stringify(vinfo));
  check("verdicts now on Value: trade 1 flips fair -> loss (-390, -26%)", /Fair Pal\|rx-loss\|-R\$ 390 \(-26%\)/.test(vinfo[0]), vinfo[0]);
  check("trade 2: I give Item 4 (Value 1200) for an unlisted item at RAP 100 -> -1,100", /sneaky\|rx-loss\|-R\$ 1,100 /.test(vinfo[1]), vinfo[1]);
  check("trade 3: Item 6 worth Value 1000 vs my unlisted Item 5 at RAP 500 -> +500 win", /gifter\|rx-win\|\+R\$ 500 /.test(vinfo[2]), vinfo[2]);
  await page.click('#rx-trades .rx-t[data-trade="1"]');
  const l1 = await page.textContent('#rx-trades .rx-t[data-trade="1"] [data-line="give"]'), l2 = await page.textContent('#rx-trades .rx-t[data-trade="1"] [data-line="get"]');
  check("per-side totals in RAP and Value (Robux taxed in both): give 1,000 / 1,500, get 1,010 / 1,110", /RAP R\$ 1,000 · Value R\$ 1,500/.test(l1) && /RAP R\$ 1,010 · Value R\$ 1,110/.test(l2) && /after 30% tax/.test(l2), l1 + " | " + l2);
  const it1 = await page.textContent('#rx-trades .rx-t[data-trade="1"] .rx-item[data-asset="1"]'), it2 = await page.textContent('#rx-trades .rx-t[data-trade="1"] .rx-item[data-asset="2"]');
  check("item line, valued: RAP, Value, demand and trend", /Item 1/.test(it1) && /RAP R\$ 1,000/.test(it1) && /Value R\$ 1,500/.test(it1) && /Demand: High · Trend: Raising/.test(it1) && /Open on Rolimons/.test(it1), it1);
  check("item line, unvalued: says so and shows Rolimons' RAP (default_value)", /no Value \(Rolimons RAP R\$ 900\)/.test(it2) && /Demand: Normal · Trend: Stable/.test(it2), it2);
  check("Open on Rolimons links to the item page in a new tab", (await page.getAttribute('#rx-trades .rx-t[data-trade="1"] .rx-item[data-asset="2"] a', "href")) === "https://www.rolimons.com/item/2" && (await page.getAttribute('#rx-trades .rx-t[data-trade="1"] .rx-item[data-asset="2"] a', "target")) === "_blank");
  check("verdict basis hint says Value", /use Value/.test(await page.textContent('#rx-trades .rx-t[data-trade="1"] [data-basis]')));
  check("no projected pill on trade 1 or 2", (await page.$$('#rx-trades .rx-t[data-trade="1"] [data-projected], #rx-trades .rx-t[data-trade="1"] [data-projected-row], #rx-trades .rx-t[data-trade="2"] [data-projected-row]')).length === 0);
  check("projected row pill on trade 3 (I would receive Item 6)", (await page.$$('#rx-trades .rx-t[data-trade="3"] [data-projected-row]')).length === 1);
  await page.click('#rx-trades .rx-t[data-trade="3"]');
  check("projected pill on the Item 6 line", (await page.textContent('#rx-trades .rx-t[data-trade="3"] .rx-item[data-asset="6"] [data-projected]')) === "Projected");
  await page.waitForSelector('#rx-trades .rx-t[data-trade="3"] [data-riskbox="Insane Risk"]', { timeout: 8000 });
  const box3 = await page.textContent('#rx-trades .rx-t[data-trade="3"] [data-riskbox]');
  check("projected feeds the risk reason: Insane Risk with the Rolimons reason (price history alone is stable)", /flagged as projected on Rolimons/.test(box3) && /score 1\.00/.test(box3), box3);
  check("risk pill on row 3 is Insane Risk", (await page.getAttribute('#rx-trades .rx-t[data-trade="3"] .rx-risk', "data-risk")) === "Insane Risk");
  await page.screenshot({ path: path.join(OUT, "trades-rolimons.png") });
  await page.click('#rx-trades [data-tab="Outbound"]'); await settled(1);
  await page.click('#rx-trades [data-tab="Completed"]'); await settled(3);
  check("Outbound and Completed tabs asked the worker too, but there was still ONE network fetch", rolCalls.length === 1, String(rolCalls.length));
  check("Completed header says Value is used", /Rolimons Value/.test(await page.textContent("#rx-trades [data-sum]")));
  await open(); await page.click("#rx-trades .rx-pill"); await settled(3);
  await page.waitForSelector('#rx-trades [data-rolimons-line][data-state="ok"]', { timeout: 8000 });
  check("page reload: served from the cache, still ONE network fetch, verdicts on Value again", rolCalls.length === 1 && /Fair Pal\|rx-loss/.test((await rowsInfo())[0]), String(rolCalls.length));
  check("credit line after reload: not 'just now' reset by a refetch", /^Values from Rolimons, updated (just now|\d+ min ago)$/.test(await page.textContent("#rx-trades [data-rolimons-line]")));
  // basis = RAP: verdict back on RAP, Value still shown
  await setSettings({ "trades.valueBasis": "rap" });
  await open(); await page.click("#rx-trades .rx-pill"); await settled(3);
  await page.waitForSelector('#rx-trades [data-rolimons-line][data-state="ok"]', { timeout: 8000 });
  await page.waitForSelector('#rx-trades .rx-t[data-trade="1"] .rx-chip.rx-fair', { timeout: 8000 });
  await page.click('#rx-trades .rx-t[data-trade="1"]');
  check("valueBasis=RAP: trade 1 is fair again (RAP +1%), Value totals still listed, still one fetch", (await page.$$('#rx-trades .rx-t[data-trade="1"] .rx-chip.rx-fair')).length === 1 && /Value R\$ 1,500/.test(await page.textContent('#rx-trades .rx-t[data-trade="1"] [data-line="give"]')) && /use RAP \(your setting\)/.test(await page.textContent('#rx-trades .rx-t[data-trade="1"] [data-basis]')) && rolCalls.length === 1);
  check("projected warning is independent of the basis", (await page.$$('#rx-trades .rx-t[data-trade="3"] [data-projected-row]')).length === 1);
  await clearSettings(["trades.valueBasis"]);
  check("Rolimons phase: nothing but the one mocked request left the sandbox", leaks.length === 0 && rolCalls.length === 1, leaks.join(" "));
  await setSettings({ "trades.rolimons": false });

  // ── Phase B: rules on, dry run ─────────────────────────────────────────────
  await setSettings({ "trades.rules": true, "trades.live": false });
  await setRules({ minGainPct: 0, maxLossPct: null, minRap: null, blockedUserIds: [23], protectedAssetIds: [], maxRobuxDemanded: null });
  listCalls.length = 0;
  await open(); await page.click("#rx-trades .rx-pill"); await settled(3);
  check("Rules tab appears", JSON.stringify(await texts("#rx-trades .rx-tab")) === '["Inbound","Outbound","Completed","Rules"]');
  const would = await texts("#rx-trades .rx-would");
  check("dry run flags exactly trades 2 and 3 with reasons", would.length === 2 && /sneaky|below your minimum/.test(would[0]) && /blocked/.test(would[1]) && !/Fair Pal/.test(would.join()), JSON.stringify(would));
  check("fair trade 1 not flagged", (await page.$$('#rx-trades .rx-t[data-trade="1"] .rx-would')).length === 0);
  let auto = await getAuto();
  check("audit log written (dry-run, would-decline) for 2 and 3", auto.audit.length === 2 && auto.audit.every((e) => e.mode === "dry-run" && e.outcome === "would-decline") && auto.audit.map((e) => e.tradeId).sort().join() === "2,3", JSON.stringify(auto.audit.map((e) => [e.tradeId, e.mode, e.outcome])));
  check("no live decline button in dry run", (await page.$$('#rx-trades [data-act="decline-flagged"]')).length === 0);
  check("dry run: ZERO decline/accept requests", declines.length === 0 && accepts === 0 && csrfChallenges === 0);
  await page.screenshot({ path: path.join(OUT, "trades-dryrun.png") });
  // rules editor: edit + save re-evaluates without new list/detail requests
  await page.click('#rx-trades [data-tab="Rules"]');
  check("Rules tab shows the audit log", (await page.$$("#rx-trades [data-audit]")).length === 2);
  await page.fill('#rx-trades input[name="blockedUserIds"]', "");
  await page.fill('#rx-trades input[name="minGainPct"]', "5");
  await page.click('#rx-trades [data-act="save-rules"]');
  await page.waitForSelector("#rx-trades [data-saved]:not(:empty)");
  auto = await getAuto();
  check("saved rules are normalized in storage", auto.rules.minGainPct === 5 && auto.rules.blockedUserIds.length === 0, JSON.stringify(auto.rules));
  await page.click('#rx-trades [data-tab="Inbound"]');
  const would2 = await texts("#rx-trades .rx-would");
  check("re-evaluated: min gain 5% flags 1 (+1%) and 2, not 3", would2.length === 2 && (await page.$$('#rx-trades .rx-t[data-trade="1"] .rx-would')).length === 1 && (await page.$$('#rx-trades .rx-t[data-trade="3"] .rx-would')).length === 0, JSON.stringify(would2));
  check("still zero declines after editing rules", declines.length === 0);
  // put the rules back for the live phase
  await setRules({ minGainPct: 0, maxLossPct: null, minRap: null, blockedUserIds: [23], protectedAssetIds: [], maxRobuxDemanded: null });

  // ── Phase C: live mode needs a confirmed batch ─────────────────────────────
  await setSettings({ "trades.rules": true, "trades.live": true });
  await open(); await page.click("#rx-trades .rx-pill"); await settled(3);
  check("live mode: button visible but nothing declined automatically", (await page.$$('#rx-trades [data-act="decline-flagged"]')).length === 1 && declines.length === 0);
  await page.click('#rx-trades [data-act="decline-flagged"]');
  const confirmText = await page.textContent("#rx-trades [data-confirm]");
  check("confirmation lists exactly trades 2 and 3", /#2 from/.test(confirmText) && /#3 from/.test(confirmText) && !/#1 from/.test(confirmText), confirmText);
  await page.screenshot({ path: path.join(OUT, "trades-confirm.png") });
  await page.click("#rx-trades [data-confirm] .rx-sec");
  await page.waitForSelector("#rx-trades [data-confirm]", { state: "detached", timeout: 3000 }); // the confirm box fades out before it is removed
  check("Cancel: zero requests", declines.length === 0 && (await page.$$("#rx-trades [data-confirm]")).length === 0);
  await page.click('#rx-trades [data-act="decline-flagged"]');
  viewer = { id: 77 };
  await page.click('#rx-trades [data-act="confirm-decline"]');
  await page.waitForSelector('#rx-trades [data-confirm]:has-text("Could not confirm your account")');
  check("viewer changed between review and confirmation: no decline", declines.length === 0 && declineAttempts.length === 0);
  viewer = me;
  await page.click('#rx-trades [data-act="decline-flagged"]');
  // Low (security report 2026-12-19): a script in the page clicking "Yes, decline" sends nothing. Fails before the fix.
  await page.evaluate(() => document.querySelector('#rx-trades [data-act="confirm-decline"]').click()); await new Promise((r) => setTimeout(r, 600));
  check("a script-made click on the decline confirm sends nothing", declines.length === 0 && declineAttempts.length === 0);
  await page.click('#rx-trades [data-act="confirm-decline"]');
  await page.waitForFunction(() => /Declined \d/.test(document.querySelector("#rx-trades [data-confirm]")?.textContent ?? ""), null, { timeout: 8000 });
  check("confirmed: exactly ids 2 and 3 POSTed to decline", declines.slice().sort().join() === "2,3" && declines.length === 2, JSON.stringify(declines));
  check("CSRF challenge handled", csrfChallenges >= 1);
  check("no accept calls ever", accepts === 0);
  check("declined rows removed, fair trade 1 remains", (await page.$$("#rx-trades .rx-t")).length === 1 && (await page.$$('#rx-trades .rx-t[data-trade="1"]')).length === 1);
  auto = await getAuto();
  check("audit has live 'declined' for 2 and 3", auto.audit.filter((e) => e.mode === "live" && e.outcome === "declined").map((e) => e.tradeId).sort().join() === "2,3", JSON.stringify(auto.audit.map((e) => [e.tradeId, e.mode, e.outcome])));
  await page.screenshot({ path: path.join(OUT, "trades-live-done.png") });

  // ── Phase F (RoGold port): Robux loss threshold, whitelist, outgoing cancel, judged-once, 429 backoff, audit details, Block ──
  const pollAuto = async (pred, ms = 8000) => { const end = Date.now() + ms; let a; while (Date.now() < end) { a = await getAuto(); if (pred(a)) return a; await new Promise((r) => setTimeout(r, 150)); } return a; };
  const rulesBase = { minGainPct: null, maxLossPct: null, minRap: null, blockedUserIds: [], protectedAssetIds: [], maxRobuxDemanded: null };
  const sw2 = (fn, arg) => sw.evaluate(fn, arg);
  await setSettings({ "trades.rules": true, "trades.live": true, "trades.rolimons": false, "trades.blockUser": false });
  await setRules({ ...rulesBase, maxLossRobux: 500, autoCancelOutbound: true });
  outIds = [5, 6]; declines.length = 0; declineAttempts.length = 0; listCalls.length = 0;
  await open(); await page.click("#rx-trades .rx-pill"); await settled(3);
  let wouldF = await page.$$eval("#rx-trades .rx-would", (els) => els.map((e) => e.closest(".rx-t").dataset.trade + ":" + e.textContent));
  check("F: Robux threshold 500 flags only inbound trade 2 (-R$ 900), not the fair or winning ones", wouldF.length === 1 && /^2:Would decline: Loss R\$ 900 reaches your Robux threshold of R\$ 500/.test(wouldF[0]), JSON.stringify(wouldF));
  check("F: dry run/live pending: zero decline requests so far", declineAttempts.length === 0);
  check("F: Block button is absent while trades.blockUser is off", (await page.$$('#rx-trades [data-act="block-user"]')).length === 0);
  let autoF = await pollAuto((a) => a?.audit?.length >= 1);
  const e2 = autoF.audit.find((e) => e.tradeId === 2);
  check("F: audit row has direction, both totals, delta and percent", !!e2 && e2.direction === "inbound" && e2.giveValue === 1000 && e2.receiveValue === 100 && e2.delta === -900 && Math.round(e2.percent) === -90 && e2.outcome === "would-decline", JSON.stringify(e2));
  check("F: judged-once memory holds the judged inbound ids", [1, 2, 3].every((id) => autoF.evaluated?.includes(id)), JSON.stringify(autoF.evaluated));
  // outgoing: cancel is only offered once switched on, lists the exact trade, and uses one decline call
  await page.click('#rx-trades [data-tab="Outbound"]'); await settled(2);
  const woutF = await page.$$eval("#rx-trades .rx-would", (els) => els.map((e) => e.closest(".rx-t").dataset.trade + ":" + e.textContent));
  check("F: outgoing trade 6 would be cancelled (not 5)", woutF.length === 1 && /^6:Would cancel: Loss R\$ 700 reaches/.test(woutF[0]), JSON.stringify(woutF));
  check("F: cancel button visible, nothing sent yet", (await page.$$('#rx-trades [data-act="cancel-flagged"]')).length === 1 && declineAttempts.length === 0);
  await page.click('#rx-trades [data-act="cancel-flagged"]');
  const cText = await page.textContent("#rx-trades [data-confirm]");
  check("F: cancel confirmation lists exactly #6 to snipe pal", /#6 to Snipe Pal/.test(cText) && !/#5/.test(cText) && /Cancel (this trade|these 1 trade)/.test(cText), cText);
  rate429Once.add(6);
  const t0F = Date.now();
  await page.click('#rx-trades [data-act="confirm-decline"]');
  await page.waitForFunction(() => /Cancelled \d/.test(document.querySelector("#rx-trades [data-confirm]")?.textContent ?? ""), null, { timeout: 15000 });
  check("F: a 429 was backed off and retried once (>= 1 s wait), then exactly id 6 was declined once", declineAttempts.join() === "6,6" && declines.join() === "6" && Date.now() - t0F >= 900, `${declineAttempts} ${declines} ${Date.now() - t0F}ms`);
  autoF = await getAuto();
  const c6 = autoF.audit.find((e) => e.tradeId === 6 && e.mode === "live");
  check("F: live audit says cancelled, outbound", c6?.outcome === "cancelled" && c6.direction === "outbound", JSON.stringify(c6));
  // whitelist + judged once
  await page.click('#rx-trades [data-tab="Rules"]');
  check("F: Rules tab shows the Robux threshold, mode, whitelist and direction boxes", (await page.$$('#rx-trades input[name="maxLossRobux"], #rx-trades select[name="lossMode"], #rx-trades input[name="whitelist"], #rx-trades input[name="autoCancelOutbound"]')).length === 4 && (await page.inputValue('#rx-trades input[name="maxLossRobux"]')) === "500");
  const logTxt = await texts("#rx-trades [data-audit]");
  check("F: audit rows read 'Would decline #2 from Sneaky ... · -R$ 900 (-90.0%)' with an age", logTxt.some((x) => /Would decline #2 from sneaky · -R\$ 900 \(-90\.0%\):.*just now/.test(x)) && logTxt.some((x) => /Cancelled #6 to Snipe Pal/.test(x)), JSON.stringify(logTxt));
  await page.fill('#rx-trades input[name="whitelist"]', "Sneaky, 999");
  await page.click('#rx-trades [data-act="save-rules"]');
  await page.waitForSelector("#rx-trades [data-saved]:not(:empty)");
  autoF = await getAuto();
  check("F: whitelist saved split into ids and lower-case names, judged ids cleared then refilled", autoF.rules.whitelistNames.join() === "sneaky" && autoF.rules.whitelistIds.join() === "999" && autoF.rules.maxLossRobux === 500);
  await page.click('#rx-trades [data-tab="Inbound"]');
  check("F: whitelisted sneaky is no longer flagged, and says why", (await page.$$("#rx-trades .rx-would")).length === 0 && /whitelist/.test(await page.$eval('#rx-trades .rx-t[data-trade="2"] [data-rule-notes]', (e) => e.textContent)));
  check("F: still no extra decline requests after editing rules", declineAttempts.length === 2);
  // judged once: remove the whitelist, wipe the audit but keep the memory, reload -> the trade is not logged again
  await setRules({ ...rulesBase, maxLossRobux: 500, autoCancelOutbound: true });
  await sw2(async () => { const k = "roxtra.tradeRules@10"; const g = (await chrome.storage.local.get(k))[k]; await chrome.storage.local.set({ [k]: { ...g, audit: [], evaluated: [1, 2, 3] } }); });
  await open(); await page.click("#rx-trades .rx-pill"); await settled(3);
  await new Promise((r) => setTimeout(r, 600));
  check("F: still flagged on screen, but already judged -> not written to the log again", (await page.$$("#rx-trades .rx-would")).length === 1 && (await getAuto()).audit.length === 0);
  // two-step clear
  await sw2(async () => { const k = "roxtra.tradeRules@10"; const g = (await chrome.storage.local.get(k))[k]; await chrome.storage.local.set({ [k]: { ...g, audit: [{ at: new Date().toISOString(), tradeId: 77, userId: 1, userName: "x", mode: "dry-run", outcome: "would-decline", reasons: ["r"] }], evaluated: [] } }); });
  await open(); await page.click("#rx-trades .rx-pill"); await settled(3); await page.click('#rx-trades [data-tab="Rules"]');
  await page.evaluate(() => document.querySelector('#rx-trades [data-act="clear-log"]').click());
  check("F: a script-made click on Clear log does nothing", (await page.$$('#rx-trades [data-act="confirm-clear-log"]')).length === 0);
  await page.click('#rx-trades [data-act="clear-log"]');
  await page.evaluate(() => document.querySelector('#rx-trades [data-act="confirm-clear-log"]').click()); await new Promise((r) => setTimeout(r, 200));
  check("F: a script-made click on Confirm clear erases nothing", (await getAuto()).audit.some((e) => e.tradeId === 77), JSON.stringify((await getAuto()).audit.map((e) => e.tradeId)));
  check("F: Clear log asks to confirm first, nothing erased yet", (await page.$$('#rx-trades [data-act="confirm-clear-log"]')).length === 1 && (await page.$$('#rx-trades [data-audit="77"]')).length === 1);
  await page.click('#rx-trades [data-act="confirm-clear-log"]');
  check("F: Confirm clear empties the log", (await getAuto()).audit.length === 0 && (await page.$$("#rx-trades [data-audit]")).length === 0);
  // Block (mock only)
  await setSettings({ "trades.blockUser": true });
  await open(); await page.click("#rx-trades .rx-pill"); await settled(3);
  check("F: Block button shows on inbound rows with the setting on, but sends nothing by itself", (await page.$$('#rx-trades [data-act="block-user"]')).length === 3 && blockPosts.length === 0 && blockChecks.length === 0);
  await page.click('#rx-trades .rx-t[data-trade="1"]'); await page.click('#rx-trades .rx-t[data-trade="1"] [data-act="block-user"]');
  await page.waitForSelector("#rx-trades [data-act=\"block-cancel\"], #rx-trades [data-block-box] .rx-sec", { timeout: 8000 });
  check("F: already-blocked user: read-only check only, says so, no block request", blockChecks.length === 1 && blockChecks[0].requesterUserId === 10 && blockChecks[0].userIds.join() === "21" && blockPosts.length === 0 && /already blocked/.test(await page.textContent("#rx-trades [data-block-box]")));
  await page.click("#rx-trades [data-block-box] .rx-sec");
  await page.click('#rx-trades .rx-t[data-trade="2"]'); await page.click('#rx-trades .rx-t[data-trade="2"] [data-act="block-user"]');
  await page.waitForSelector('#rx-trades [data-act="confirm-block"]', { timeout: 8000 });
  const bTxt = await page.textContent("#rx-trades [data-block-box]");
  check("F: confirm box names the user and offers 'Decline this trade too' (ticked)", /Block @sneaky\?/.test(bTxt) && /Decline this trade too/.test(bTxt) && (await page.isChecked("#rx-trades [data-block-decline]")));
  await page.screenshot({ path: path.join(OUT, "trades-block-confirm.png") });
  await page.click('#rx-trades [data-act="block-cancel"]');
  check("F: Cancel on the block box sends nothing", blockPosts.length === 0 && declines.length === 1);
  await page.click('#rx-trades .rx-t[data-trade="2"] [data-act="block-user"]');
  await page.waitForSelector('#rx-trades [data-act="confirm-block"]', { timeout: 8000 });
  await page.evaluate(() => document.querySelector('#rx-trades [data-act="confirm-block"]').click()); await new Promise((r) => setTimeout(r, 600));
  check("F: a script-made click on the Block confirm blocks and declines nothing", blockPosts.length === 0 && declines.length === 1);
  await page.click('#rx-trades [data-act="confirm-block"]');
  await page.waitForSelector("#rx-trades [data-block-done]", { timeout: 8000 });
  check("F: confirmed: exactly user 22 blocked and trade 2 declined once, row removed", blockPosts.join() === "22" && declines.join() === "6,2" && (await page.$$('#rx-trades .rx-t[data-trade="2"]')).length === 0 && /Blocked @sneaky and declined the trade/.test(await page.textContent("#rx-trades [data-block-done]")), `${blockPosts} ${declines}`);
  const bAudit = (await getAuto()).audit.filter((e) => e.mode === "live").map((e) => e.outcome + ":" + e.tradeId).join();
  check("F: block + decline written to the audit log", bAudit === "blocked:2,declined:2", bAudit);
  await page.click('#rx-trades .rx-t[data-trade="3"]');
  await page.click('#rx-trades .rx-t[data-trade="3"] [data-act="block-user"]');
  await page.click('#rx-trades [data-act="confirm-block"]');
  const box = '#rx-trades [data-block-box="23"]';
  await page.waitForSelector(box + " [data-block-done]", { timeout: 8000 });
  const log = (await getAuto()).audit.filter((e) => e.tradeId === 3);
  check("F: viewer changed after block: one original-account block, no decline attempt",
    blockPosts.join() === "22,23" && !declineAttempts.includes(3) && log.length === 1 &&
    log[0].outcome === "blocked" && log[0].userId === 23 && log[0].mode === "live");
  check("F: explains why the decline stopped", /account.*decline/i.test(await page.textContent(box)));
  await page.click(box + " .rx-sec");
  await page.waitForSelector(box, { state: "detached", timeout: 8000 });
  viewer = me;

  // ── Phase G (RoGold port): rules on Rolimons Value, projected received items are left alone ──
  await setSettings({ "trades.blockUser": false, "trades.rolimons": true });
  await setRules({ ...rulesBase, maxLossRobux: 100, autoCancelOutbound: false });
  inIds = [1, 2, 3, 7]; outIds = [5]; declineAttempts.length = 0; declines.length = 0;
  await open(); await page.click("#rx-trades .rx-pill"); await settled(4);
  await page.waitForSelector('#rx-trades [data-rolimons-line][data-state="ok"]', { timeout: 8000 });
  await page.waitForSelector("#rx-trades [data-skipped-projected]", { timeout: 8000 });
  const wouldG = await page.$$eval("#rx-trades .rx-would", (els) => els.map((e) => e.closest(".rx-t").dataset.trade).join());
  check("G: Value-based rules flag 1 (-390, fair on RAP) and 2 (-1,100); projected trade 7 (-500) is left alone; gift/win 3 untouched", wouldG === "1,2" && (await page.getAttribute("#rx-trades [data-skipped-projected]", "data-skipped-projected")) === "1", wouldG);
  await page.click('#rx-trades .rx-t[data-trade="7"]');
  check("G: trade 7 explains why it was left alone", /projected item.*Item 6/.test(await page.$eval('#rx-trades .rx-t[data-trade="7"] [data-rule-notes]', (e) => e.textContent)));
  const autoG = await pollAuto((a) => a?.audit?.some((e) => e.outcome === "skipped-projected"));
  check("G: audit has one 'skipped-projected' row for trade 7 and would-decline rows for 1 and 2", autoG.audit.filter((e) => e.outcome === "skipped-projected").map((e) => e.tradeId).join() === "7" && autoG.audit.filter((e) => e.outcome === "would-decline").map((e) => e.tradeId).sort().join() === "1,2", JSON.stringify(autoG.audit.map((e) => e.outcome + ":" + e.tradeId)));
  await page.screenshot({ path: path.join(OUT, "trades-rules-rolimons.png") });
  await page.click('#rx-trades [data-tab="Rules"]');
  await page.uncheck('#rx-trades input[name="skipProjected"]'); await page.click('#rx-trades [data-act="save-rules"]');
  await page.waitForSelector("#rx-trades [data-saved]:not(:empty)");
  await page.click('#rx-trades [data-tab="Inbound"]');
  check("G: with 'leave projected alone' off, trade 7 is flagged too", (await page.$$eval("#rx-trades .rx-would", (els) => els.map((e) => e.closest(".rx-t").dataset.trade).join())) === "1,2,7");
  check("G/F: no decline request in dry-run phase G, nothing but mocks left the sandbox", declineAttempts.length === 0 && leaks.length === 0, leaks.join(" "));
  inIds = [1, 2, 3]; outIds = [5]; await setSettings({ "trades.rolimons": false });

  // ── Phase H: Close during the pause between declines stops the batch, even while the panel is still fading out ──
  await setRules({ ...rulesBase, minGainPct: 0, blockedUserIds: [23] });
  declines.length = 0; declineAttempts.length = 0;
  await open(); await page.click("#rx-trades .rx-pill"); await settled(3);
  await page.click('#rx-trades [data-act="decline-flagged"]');
  await page.click('#rx-trades [data-act="confirm-decline"]');
  for (const end = Date.now() + 5000; declines.length === 0 && Date.now() < end;) await new Promise((r) => setTimeout(r, 5));
  // 150 ms + click: inside the 300 ms pace, but the 180 ms fade keeps the panel connected past it
  await new Promise((r) => setTimeout(r, 150)); await page.click("#rx-trades .rx-x");
  await new Promise((r) => setTimeout(r, 1200));
  check("H: Close after the first decline: exactly 1 decline POSTed, the rest untouched", declineAttempts.length === 1 && declines.length === 1, `${declineAttempts}`);

  // ── Phase D: every trade extra switched off -> the panel is as it was before ─────────
  await setSettings({ "trades.rules": false, "trades.live": false, "trades.filter": false, "trades.risk": false, "trades.pills": false, "trades.completedDate": false, "trades.recentItems": false });
  const resaleBefore = resaleCalls.length, thumbsBefore = thumbCalls; msgCalls = 0;
  await open(); await page.click("#rx-trades .rx-pill"); await settled(3);
  check("extras off: no search/filter bar", (await page.$$("#rx-trades [data-filterbar]")).length === 0);
  await page.click("#rx-trades .rx-t >> nth=0");
  check("extras off: no risk box, risk pill or Score risk button", (await page.$$("#rx-trades .rx-risk, #rx-trades [data-riskbox], #rx-trades [data-act=score-risk]")).length === 0);
  check("extras off: profit/loss is plain text, not a pill", (await page.$$eval("#rx-trades .rx-num", (els) => els.map((e) => e.className))).every((c) => c === "rx-num"));
  await page.click('#rx-trades [data-tab="Completed"]'); await settled(3);
  check("extras off: no completed dates, no Find button, no recent items", (await page.$$("#rx-trades [data-dates], #rx-trades [data-act=find-dates], #rx-trades [data-recent]")).length === 0);
  check("extras off: no sales-history, inbox or thumbnail request", resaleCalls.length === resaleBefore && thumbCalls === thumbsBefore && msgCalls === 0);
  await page.screenshot({ path: path.join(OUT, "trades-extras-off.png") });
  check("with the setting off there was no further Rolimons request, no line, no item pills", rolCalls.length === 1 && (await page.$$("#rx-trades [data-rolimons-line]:not([style*='none']), #rx-trades .rx-item, #rx-trades [data-projected-row]")).length === 0);
  check("every Roblox request outside www was stubbed (nothing left the sandbox)", leaks.length === 0, leaks.join(" "));
  const o77 = await sw.evaluate(async () => { const g = await chrome.storage.local.get(null); return { dates: g["roxtra.tradeDates@77"], rules: g["roxtra.tradeRules@77"], unscoped: ["roxtra.tradeDates", "roxtra.tradeRules"].filter((k) => k in g) }; });
  check("account 77's dates, rules and audit log are untouched; nothing stored unscoped; account 10's log never has trade 999", o77.dates?.[13]?.completed === "2026-11-22T00:00:00.000Z" && o77.rules?.audit?.length === 1 && o77.rules.audit[0].tradeId === 999 && o77.unscoped.length === 0 && !JSON.stringify((await getAuto())?.audit ?? []).includes("999"), JSON.stringify(o77));
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
