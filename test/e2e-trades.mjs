// Mocked-API test: /trades needs login, so the page and the trades API are stubbed.
// Phases: A) defaults (tabs, lazy fetch, completed P/L, load more) + search/filter, risk score + pills, completed dates, recent items
//         B) rules ON, dry run  C) live mode + confirmation  D) every trade extra switched off.
//         E) Rolimons values (default ON): background fetch mocked with context.route on api.rolimons.com.
// The panel is the kit's side window in a layer of its own; Playwright's locators look into it on a --test build.
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-trades.mjs
// Every non-www roblox.com request is stubbed; anything unstubbed is aborted and fails the run (no live calls).
// Phases A-D run with trades.rolimons OFF (so their RAP expectations are unchanged) and assert zero Rolimons requests.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs";
import { inParts, choose, chooseNth, press, soon } from "./trades-money/steps.mjs";
import { CSS, tradesPage } from "./trades-money/tradespage.mjs";
import { v2 } from "./trades-money/v2.mjs";
import { closeWelcome } from "./discover-chat/world.mjs";
import { load } from "./kit.mjs";
const LEVELS = (await load("features/trades-money/trades/risk.ts")).RISK_LEVELS, atLeast = (level) => LEVELS.slice(level);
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
// asset 2 = recent spike (3 last sales at 2x); asset 8 = recent drop (3 last sales at half); everything else is flat (score 0).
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

await closeWelcome(ctx); // a covered tab draws one frame a second
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => errs.push(e.message));
  const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
  const listCalls = []; const declines = []; let csrfChallenges = 0; let accepts = 0;
  let inIds = [1, 2, 3], outIds = [5]; const rate429Once = new Set(); const declineAttempts = [];
  const blockPosts = [], blockChecks = []; const alreadyBlocked = new Set([21]);
  const leaks = []; const resaleCalls = []; let catalogCalls = 0, catalogChallenges = 0, msgCalls = 0, robuxCalls = 0, thumbCalls = 0;
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, r => { leaks.push(r.request().url()); r.abort(); });
  // the sales history that is still updated (the one 0.8.0 read stopped in January 2025): it goes by the item's collectible id
  await page.route("https://apis.roblox.com/marketplace-sales/v1/item/*/resale-data", r => { const id = Number(/item\/cid-0*(\d+)\//.exec(r.request().url())[1]); resaleCalls.push(id); json(r, resale(id)); });
  await page.route("https://catalog.roblox.com/v1/catalog/items/details", r => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (!req.headers()["x-csrf-token"]) { catalogChallenges++; return json(r, {}, 403, { "x-csrf-token": "tok456" }); }
    catalogCalls++;
    json(r, { data: req.postDataJSON().items.map((i) => ({ id: i.id, itemType: "Asset", collectibleItemId: "cid-" + String(i.id).padStart(8, "0"), name: "Item " + i.id, lowestResalePrice: i.id === 6 ? 100 : undefined })) });
  });
  await page.route(/privatemessages\.roblox\.com\/v1\/messages\?/, r => { msgCalls++; const n = Number(new URL(r.request().url()).searchParams.get("pageNumber")); json(r, { collection: INBOX[n] ?? [], totalPages: INBOX.length, pageNumber: n }); });
  await page.route(/economy\.roblox\.com\/v2\/users\/10\/transactions\?/, r => { robuxCalls++; json(r, { data: ROBUX, nextPageCursor: null }); });
  await page.route(/thumbnails\.roblox\.com\/v1\/assets\?/, r => { thumbCalls++; const ids = new URL(r.request().url()).searchParams.get("assetIds").split(",").map(Number); json(r, { data: ids.map((id) => ({ targetId: id, state: "Completed", imageUrl: "https://t0.rbxcdn.com/mock.png" })) }); });
  await page.route("https://t0.rbxcdn.com/mock.png", r => r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") }));
  await page.route("https://www.roblox.com/trades**", r => r.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><title>t</title><meta name="user-data" data-userid="10" data-name="me"><style>${CSS}</style><body style="font:16px sans-serif"><div id="content">${tradesPage({ Inbound: inIds.map((id) => ({ ...trades[id], created: row(id).created })), Outbound: outIds.map((id) => trades[id]), Completed: [11, 12, 13, 14].map((id) => ({ ...trades[id], created: CREATED[id] })) })}</div></body>` }));
  let viewer = me;
  // people Roblox's list gives without a display name are looked up. No token in the answer: the handshake counts below are the other stubs'
  await page.route("https://users.roblox.com/v1/users", r => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const all = Object.keys(trades).map((id) => who(id));
    json(r, { data: r.request().postDataJSON().userIds.flatMap((id) => { const u = all.find((x) => x.id === id); return u ? [{ id, name: u.name, displayName: u.displayName ?? u.name }] : []; }) });
  });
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
  let slowRead = 0; // phase H
  await page.route(/trades\.roblox\.com\/v2\/trades\/(\d+)$/, async r => { if (slowRead) await new Promise((d) => setTimeout(d, slowRead)); await json(r, v2({ ...trades[/(\d+)$/.exec(r.request().url())[1]], status: "Open" })); });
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
  // ── the panel, by hand ──
  const live = ":not([inert]):not([data-rx-leaving])"; // what fades out is inert and does not count
  const P = page.locator(`dialog.k-side${live}`), pill = page.locator("#rx-trades button");
  const ask = page.locator(`dialog[role=alertdialog]${live}`), win = page.locator(`dialog.k-middle:not([role=alertdialog])${live}`); // the kit's question, and its plain window
  let tab = "Inbound";
  const L = () => P.locator(`[data-list="${tab}"]`).last();
  const R = (id) => L().locator(`.row[data-trade="${id}"]${live}`);
  const goneNow = (loc) => soon(() => loc.count(), (n) => n === 0, 4000).then((n) => n === 0);
  const btn = (name) => P.getByRole("button", { name });
  const count = (loc) => loc.count();
  const open = async () => { tab = "Inbound"; await page.goto("https://www.roblox.com/trades", { waitUntil: "domcontentloaded" }); await pill.waitFor({ timeout: 8000 }); };
  const texts = (loc) => loc.evaluateAll((els) => els.filter((e) => !e.closest("[data-rx-leaving]")).map((e) => e.textContent));
  const rows = () => L().locator(".row[data-trade]").evaluateAll((els) => els.filter((e) => !e.closest("[data-rx-leaving]")).map((e) => ({ id: e.dataset.trade, name: e.querySelector(".nm").textContent, tags: [...e.querySelectorAll(".tags .k-bg")].map((b) => b.textContent), sum: e.querySelector(".sum")?.textContent ?? "", cls: e.querySelector(".sum")?.className ?? "" })));
  /** "name|verdict|difference" of each row. */
  const rowsInfo = async () => (await rows()).map((r) => `${r.name}|${r.tags[0]}|${r.sum}`);
  const settled = async (n) => { const got = await soon(rows, (l) => l.length === n && l.every((r) => r.tags[0] && !/Loading/.test(r.tags[0]))); if (got?.length !== n) throw new Error(`expected ${n} settled rows in ${tab}, got ${JSON.stringify(got)}`); };
  const show = async (n) => { await press(pill); await settled(n); };
  const goTab = async (name, n) => { await press(P.getByRole("tab", { name: { Inbound: "Received", Outbound: "Sent" }[name] ?? name, exact: true })); tab = name; if (n !== undefined) await settled(n); };
  const vis = async () => (await rows()).map((r) => r.id).join();
  const seen = async (want) => (await soon(vis, (v) => v === want, 4000)) === want;
  const openRow = async (id) => { const top = R(id).locator(".top"); if (await top.getAttribute("aria-expanded") !== "true") await press(top); await R(id).locator(".in [data-side]").first().waitFor({ timeout: 8000 }); };
  const inRow = async (id) => { await openRow(id); return R(id).locator(".in").textContent(); };
  /** The risk box of an opened trade, once it says `level`. */
  /** `levels`: any of these will do; what the score is worth is the unit tests' part. */
  const riskBox = async (id, levels) => { await openRow(id); const b = R(id).locator("[data-risk]"); await soon(() => b.getAttribute("data-risk"), (v) => levels.includes(v)); return `${await b.getAttribute("data-risk")}: ${await b.textContent()}`; };
  const risks = async () => (await rows()).map((r) => `${r.id}:${r.tags.find((t) => LEVELS.includes(t)) ?? "-"}`);
  const riskCount = async () => (await risks()).filter((r) => !r.endsWith(":-")).length;
  const projectedRow = async (id) => (await rows()).find((r) => r.id === String(id)).tags.includes("Projected item");
  const would = () => L().locator(".row[data-trade]").evaluateAll((els) => els.filter((e) => !e.closest("[data-rx-leaving]") && e.querySelector(".would")).map((e) => `${e.dataset.trade}:${e.querySelector(".would").textContent}`));
  const said = () => P.locator(".note").last().textContent();
  const q = P.getByRole("searchbox"), pop = page.locator(`.k-pp[aria-label="Filters"]${live}`);
  const filters = async (run) => { await press(P.getByRole("button", { name: /^Filter( \(\d\))?$/ })); await pop.waitFor(); await run(); await page.keyboard.press("Escape"); await goneNow(pop); };
  const RESULT = /^Result/, RISK = /^Risk of what you receive/, filter = (label, option) => filters(() => choose(page, pop, label, option)), riskFrom = (n) => filters(() => chooseNth(page, pop, RISK, n));
  const all = P.getByRole("tabpanel").getByRole("button", { name: "Clear filters" }), clear = async () => { await press(all); await goneNow(all); }; // the one of the list: the box has its own
  const rule = (name, kind = "rule") => P.locator(`[data-${kind}="${name}"]`);
  const saveRules = async () => { await press(rule("save", "do")); await P.getByText(/^Saved/).waitFor({ timeout: 8000 }); };
  const field = (name) => P.getByRole("textbox", { name }), closeWin = async (name) => { await press(win.getByRole("button", { name, exact: true }).last()); await goneNow(win); };
  const flagged = btn(/^(Decline|Cancel) \d+ flagged trade/), agree = (name) => ask.getByRole("button", { name, exact: true });
  const byScript = async (loc) => { await loc.evaluate((e) => e.click()); await new Promise((r) => setTimeout(r, 600)); };
  const pollAuto = async (pred, ms = 8000) => { const end = Date.now() + ms; let a; while (Date.now() < end) { a = await getAuto(); if (pred(a)) return a; await new Promise((r) => setTimeout(r, 150)); } return a; };
  const audit = () => P.locator(`[data-audit]${live}`);
  const credit = () => P.locator(".credit").textContent(), valuesHere = () => soon(credit, (t) => /^Values from/.test(t));
  const step = inParts(check, async () => { await open(); await show(3); });
  await step("A: defaults", async () => {

  // ── Phase A: defaults (Rolimons off here, see header) ──────────────────────
  await setSettings({ "trades.rolimons": false, "trades.native": false }); // the panel alone: the marks on the page ask for the list by themselves (e2e-trades-native.mjs)
  await open();
  check("button shows, nothing fetched yet", listCalls.length === 0);
  await show(3);
  const info = await rowsInfo(); console.log("   ", JSON.stringify(info));
  check("tabs Received/Sent/Completed, no Rules tab by default", JSON.stringify(await texts(P.getByRole("tab"))) === '["Received","Sent","Completed"]');
  check("fair trade (items+taxed robux)", /Fair Pal\|Fair\|\+R\$ 10 /.test(info[0]), info[0]);
  check("trade 2: I get 100 for 1000 -> loss", /sneaky\|Loss\|-R\$ 900/.test(info[1]), info[1]);
  check("trade 3: gain", /gifter\|Win\|\+R\$ 400/.test(info[2]), info[2]);
  check("risk is lazy: no sales history, catalog, inbox or thumbnail request yet", resaleCalls.length === 0 && catalogCalls === 0 && catalogChallenges === 0 && msgCalls === 0 && robuxCalls === 0 && thumbCalls === 0);
  const numCls = (await rows()).map((r) => r.cls);
  check("difference is green/red by sign (fair +10 green, loss red, win green)", /\bwin\b/.test(numCls[0]) && /\bloss\b/.test(numCls[1]) && /\bwin\b/.test(numCls[2]), JSON.stringify(numCls));
  check("no risk badge before anything is scored", await riskCount() === 0);
  let boxes = await count(q);
  await filters(async () => { boxes += await count(pop.getByRole("button", { name: RESULT })) + await count(pop.getByRole("button", { name: RISK })); });
  check("search box + result + risk filters are there", boxes === 3, String(boxes));
  const det = await inRow(1);
  check("detail shows after-tax Robux", /with R\$ 210 after the 30% fee/.test(det), det);
  check("only Inbound fetched so far, 25 per page", listCalls.length === 1 && listCalls[0].type === "Inbound" && listCalls[0].limit === "25", JSON.stringify(listCalls));
  check("no rules UI without the setting", (await would()).length === 0 && await count(flagged) === 0);
  // risk: opening a trade scores just that trade
  const box1 = await riskBox(1, atLeast(1));
  check("opened trade 1 scored from item sales history: a level above the calmest, with its reason", atLeast(1).some((l) => box1.includes(`${l} (score 0.`) || box1.includes(`${l} (score 1.`)) && /Item 2 \(R\$ 800, 100% of what you receive\)/.test(box1), box1);
  check("only the received item (asset 2) was looked up, one catalog batch with the CSRF handshake", resaleCalls.join() === "2" && catalogCalls === 1 && catalogChallenges === 1, `${resaleCalls} ${catalogCalls} ${catalogChallenges}`);
  const pill1 = await R(1).locator(".tags .k-bg").filter({ hasText: (await risks())[0].slice(2) }).evaluate((e) => {
    // colours can be see-through and color-mix(): paint every background from the page up to the badge, and let the canvas say what comes out
    const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true }), paint = (c) => { cv.fillStyle = "#000"; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); }, now = () => [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3);
    const under = []; for (let x = e; x; x = x.assignedSlot ?? x.parentElement ?? x.getRootNode().host) under.unshift(getComputedStyle(x).backgroundColor);
    paint("#fff"); under.forEach(paint); const back = now(), color = getComputedStyle(e).color; paint(color); const text = now();
    const L = (rgb) => { const [R, G, B] = rgb.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * R + .7152 * G + .0722 * B; }, a = L(text), b = L(back);
    return [e.textContent, `rgb(${back.join(", ")})`, e.title, (Math.max(a, b) + .05) / (Math.min(a, b) + .05), color];
  });
  check("risk badge on the row: label, muted negative tone (not the old dark red), readable (>= 4.5:1), reason as tooltip", atLeast(1).includes(pill1[0]) && pill1[1] !== "rgb(90, 0, 0)" && pill1[3] >= 4.5 && pill1[2].length > 10, JSON.stringify(pill1));
  check("only the opened trade has a risk badge", await riskCount() === 1);
  // one button scores the rest
  await filters(async () => {
    const go = pop.getByRole("button", { name: /^Score the risk/ });
    check("Score the risk offers the 2 unscored trades", /of 2 trades$/.test(await go.innerText()), await go.innerText());
    await press(go);
  });
  const lv = await soon(risks, (l) => l.every((x) => !x.endsWith(":-")));
  check("trade 1 above the calmest level, trade 2 on the third (low serial given), trade 3 on the calmest", lv.length === 3 && atLeast(1).includes(lv[0].slice(2)) && lv.slice(1).join() === `2:${LEVELS[2]},3:${LEVELS[0]}`, lv.join());
  const box2 = await riskBox(2, [LEVELS[2]]);
  check("trade 2 reason is plain language: low serial #3 given away", /You give a low serial \(Item 4 #3\)/.test(box2) && /RAP may undervalue it/.test(box2), box2);
  const box3a = await riskBox(3, [LEVELS[0]]);
  check("trade 3: stable prices, score 0.00", box3a.includes(`${LEVELS[0]} (score 0.00)`), box3a);
  check("scoring the rest looked up assets 3 and 6 only (asset 2 reused, 4 and 5 are items I give)", resaleCalls.slice().sort().join() === "2,3,6", resaleCalls.join());
  await page.screenshot({ path: path.join(OUT, "trades-risk.png") });
  });
  let back;
  await step("A: search and filters", async () => {

  // search + filter (inbound: 1 fair "Fair Pal"/Items 1,2, 2 loss "sneaky"/Items 3,4, 3 win "gifter"/Items 5,6)
  await q.fill("sneaky"); check("search by player name", await seen("2"));
  await q.fill("fair pal"); check("search by display name (several words)", await seen("1"));
  await q.fill("item 6"); check("search by item name (item I would get)", await seen("3"));
  await q.fill("item 4"); check("search by item name (item I give)", await seen("2"));
  await q.fill("item 6 sneaky"); check("every word must match: no results shows a message", await seen("") && await count(P.getByText("Nothing matches", { exact: true })) === 1);
  check("count line says how many of the loaded trades match", /Showing 0 of 3 loaded trades/.test(await said()), await said());
  await q.fill("item 6"); check("count line: 1 of 3", /Showing 1 of 3/.test(await soon(said, (t) => /Showing 1/.test(t))));
  await q.fill("");
  check("empty search shows all again", await seen("1,2,3") && (await said()) === "");
  await filter(RESULT, "Loss"); check("result filter: lopsided only", await seen("2"));
  await filter(RESULT, "Win"); check("result filter: wins only", await seen("3"));
  await filter(RESULT, "Any result");
  await riskFrom(1); check("risk filter: above the calmest level -> trades 1 and 2", await seen("1,2"));
  await riskFrom(3); check("risk filter: from the fourth level up -> not trade 2, which is on the third", !(await vis()).includes("2"));
  await riskFrom(1); await filter(RESULT, "Loss");
  check("risk + result combine (AND)", await seen("2"));
  await q.fill("sneaky"); await clear();
  back = false;
  await filters(async () => { back = await count(pop.getByRole("button", { name: /^Result: Any result/ })) === 1 && await count(pop.getByRole("button", { name: /^Risk of what you receive: Any risk/ })) === 1; });
  check("Clear resets result and risk, the words stay", await seen("2") && (await q.inputValue()) === "sneaky" && back); await q.fill("");
  });
  let before;
  await step("A: Outbound", async () => {

  await goTab("Outbound", 1);
  check("Outbound fetched lazily on first open", listCalls.length === 2 && listCalls[1].type === "Outbound");
  await goTab("Inbound", 3); await goTab("Outbound", 1);
  check("re-opening a tab does not refetch", listCalls.length === 2);
  // the risk filter never asks by itself: Score does
  before = resaleCalls.length;
  check("Outbound not scored yet", await riskCount() === 0 && before === 3);
  await filters(async () => { await chooseNth(page, pop, RISK, 1); await press(pop.getByRole("button", { name: /^Score the risk/ })); });
  const shown5 = await seen("5"), ob = await riskBox(5, atLeast(1));
  check("risk filter scored Outbound on demand: trade 5 (its price fell by half) is above the calmest level and shown", resaleCalls.slice(before).join() === "8" && shown5 && atLeast(1).some((l) => ob.includes(`${l} (score `)), `${resaleCalls.slice(before)} | ${await vis()} | ${ob}`);
  await clear();
  check("Outbound row visible again after Clear", await seen("5"));
  });
  let total, dates;
  await step("A: Completed", async () => {

  await goTab("Completed", 3);
  total = () => P.locator("[data-total]").textContent();
  let sum = await soon(total, (t) => /3 loaded/.test(t));
  check("Completed P/L: total +R$ 220, 1 win 1 loss 1 fair", /^\+R\$ 220/.test(sum) && /Win 1 · Fair 1 · Loss 1 /.test(sum), sum);
  check("Completed shows per-trade profit", /c1\|Win\|\+R\$ 500/.test((await rowsInfo())[0]) && /c2\|Loss\|-R\$ 300/.test((await rowsInfo())[1]));
  check("Load more button is offered", await count(btn("Load more")) === 1);
  await press(btn("Load more")); await settled(4); await page.mouse.move(2, 2); // resting on a row would open its card, with pictures of its own
  sum = await soon(total, (t) => /4 loaded/.test(t));
  check("after Load more: running total includes page 2 (+R$ 420, 2 wins)", /^\+R\$ 420/.test(sum) && /Win 2 · Fair 1 · Loss 1 /.test(sum), sum);
  // history: best (+R$ 500 with c1), worst (-R$ 300 with c2), net over time as a line (green: net is positive)
  const hist = await P.locator("[data-total]").evaluate((e) => { const l = e.querySelector('svg path[stroke-width="2"]'); return { t: e.textContent, path: l?.getAttribute("d") ?? "", stroke: l ? getComputedStyle(l).stroke : "" }; }).catch(() => null);
  check("Completed history: best and worst trade, net-over-time line in the gain colour", hist && /Best: \+R\$ 500 with c1/.test(hist.t) && /Worst: -R\$ 300 with c2/.test(hist.t) && hist.path.split("L").length === 4 && hist.stroke === "rgb(23, 112, 58)", JSON.stringify(hist));
  check("page 2 requested with the cursor; no more button", listCalls[3]?.cursor === "c2" && await count(btn("Load more")) === 0, JSON.stringify(listCalls[3]));
  await page.screenshot({ path: path.join(OUT, "trades-completed.png") });

  // completed dates + recent items (Completed tab, 4 trades loaded). Dates are only looked up on request.
  dates = () => texts(L().locator(".row[data-trade] .wide.muted"));
  check("completed dates are lazy: no inbox or Robux request yet", msgCalls === 0 && robuxCalls === 0);
  const dl0 = await dates();
  check("rows show the sent date only until looked up", dl0.length === 4 && dl0.every((x) => /^Created /.test(x) && !/Completed/.test(x)), dl0.join(" | "));
  check("recent items closed: no thumbnail request yet", thumbCalls === 0);
  });
  let recent;
  await step("A: recent items", async () => {
  await press(btn("Recent trade items"));
  recent = P.locator("button[data-asset]");
  await soon(() => count(recent), (n) => n === 8);
  const ritems = (await texts(recent)).map((t) => t.trim());
  check("recent items: gave = newest trade first (Items 16,14,12,10), got = (17,15,13,11)", ritems.join() === "Item 16,Item 14,Item 12,Item 10,Item 17,Item 15,Item 13,Item 11", ritems.join());
  const pics = await soon(() => recent.locator("img").evaluateAll((l) => l.filter((i) => i.src.includes("mock.png")).length), (n) => n === 8);
  check("recent item thumbnails loaded in one batch", thumbCalls === 1 && pics === 8, `${thumbCalls} ${pics}`);
  await page.screenshot({ path: path.join(OUT, "trades-recent.png") });
  await press(P.locator('button[data-asset="15"]'));
  check("clicking a recent item filters the list to trades with it (c3)", await seen("13") && (await q.inputValue()) === "Item 15", await vis());
  await q.fill("");
  });
  let find;
  await step("A: completed dates", async () => {
  find = btn(/^Find completed dates/);
  check("Find completed dates button counts the 4 loaded trades", /Find completed dates \(4\)/.test(await find.innerText()));
  await press(find);
  const status = () => P.getByRole("status").filter({ hasText: /Found \d of/ }).textContent({ timeout: 500 });
  const foundText = await soon(status, (t) => /Found \d of 4/.test(t), 10000);
  const fmt = (iso) => page.evaluate((i) => new Date(i).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }), iso);
  const dl = await soon(dates, (l) => l.length === 4 && l.every((x) => /Completed/.test(x)));
  check("c1: message found, I received it, completed time shown", dl[0].startsWith("Received ") && dl[0].endsWith("Completed " + await fmt("2026-11-20T12:30:00Z")), dl[0]);
  check("c2: found via TradeRobux record", dl[1].endsWith("Completed " + await fmt("2026-11-21T15:00:00Z")), dl[1]);
  check("c3: nothing matches -> not found", /Completed: not found$/.test(dl[2]), dl[2]);
  check("c4 (page 2): message found, I sent it", dl[3].startsWith("Sent ") && dl[3].endsWith("Completed " + await fmt("2026-11-23T11:00:00Z")), dl[3]);
  check("2 inbox pages and 1 Robux page read for all four (cached across rows)", msgCalls === 2 && robuxCalls === 1, `${msgCalls} ${robuxCalls}`);
  check("status says 3 of 4 found", /Found 3 of 4/.test(foundText), foundText);
  let dstore = await sw.evaluate(async () => (await chrome.storage.local.get("roxtra.tradeDates@10"))["roxtra.tradeDates@10"]);
  check("found dates remembered on this device (11, 12, 14; not the missing one)", Object.keys(dstore ?? {}).sort().join() === "11,12,14", JSON.stringify(dstore));
  await page.screenshot({ path: path.join(OUT, "trades-dates.png") });
  // search also works on the Completed tab, by item
  await q.fill("item 15"); check("Completed: search by item", await seen("13"));
  await q.fill("c2"); check("Completed: search by player", await seen("12"));
  await q.fill("");
  });
  await step("A: after a reload", async () => {

  // reopen: remembered dates show up without any inbox request
  msgCalls = 0; robuxCalls = 0;
  await open(); await show(3);
  await goTab("Completed", 3);
  const dl2 = await soon(dates, (l) => l.length === 3 && /Completed /.test(l[0]));
  check("after reload the remembered dates are shown, no inbox/Robux request", msgCalls === 0 && robuxCalls === 0 && dl2[0].includes("Completed ") && dl2[1].includes("Completed ") && !/Completed/.test(dl2[2]), dl2.join(" | "));
  check("Find completed dates now only counts the one still missing", /Find completed dates \(1\)/.test(await find.innerText()));
  });
  let line, side, item, basis;
  await step("E: Rolimons values", async () => {

  // ── Phase E: Rolimons values, defaults (setting removed -> default ON, basis Value) ──
  check("Phase A: zero Rolimons requests while the setting is off", rolCalls.length === 0);
  await clearSettings(["trades.rolimons", "trades.valueBasis"]);
  listCalls.length = 0; resaleCalls.length = 0;
  await open();
  check("Rolimons: loading the page with the panel closed fetched nothing (lazy)", rolCalls.length === 0);
  await show(3);
  line = await valuesHere();
  check("exactly one Rolimons request for the whole page of trades, no cookies, no If-None-Match yet", rolCalls.length === 1 && rolCalls[0].url === "https://api.rolimons.com/items/v2/itemdetails" && rolCalls[0].inm === null && !rolCalls[0].cookie, JSON.stringify(rolCalls));
  const creditHref = await P.locator(".credit a").getAttribute("href");
  check("credit line: 'Values from Rolimons, updated just now.' linking to rolimons.com", /^Values from Rolimons, updated just now\.$/.test(line) && creditHref === "https://www.rolimons.com/", line + " " + creditHref);
  const vinfo = await soon(rowsInfo, (l) => /Against/.test(l[0])); console.log("   ", JSON.stringify(vinfo));
  check("verdicts now on Value: trade 1 flips fair -> loss (-390, -26%)", /Fair Pal\|Loss\|-R\$ 390 \(-26%\)/.test(vinfo[0]), vinfo[0]);
  check("trade 2: I give Item 4 (Value 1200) for an unlisted item at RAP 100 -> -1,100", /sneaky\|Loss\|-R\$ 1,100 /.test(vinfo[1]), vinfo[1]);
  check("trade 3: Item 6 worth Value 1000 vs my unlisted Item 5 at RAP 500 -> +500 win", /gifter\|Win\|\+R\$ 500 /.test(vinfo[2]), vinfo[2]);
  await openRow(1);
  side = (id, s) => R(id).locator(`[data-side="${s}"] > div.num`).textContent(), item = (id, a) => R(id).locator(`.it[data-asset="${a}"]`), basis = (id) => R(id).locator("[data-basis]").textContent();
  const l1 = await side(1, "give"), l2 = await side(1, "get");
  check("per-side totals in RAP and Value (Robux taxed in both): give 1,000 / 1,500, get 1,010 / 1,110", /Value R\$ 1,500, RAP R\$ 1,000/.test(l1) && /Value R\$ 1,110, RAP R\$ 1,010/.test(l2) && /after the 30% fee/.test(l2), l1 + " | " + l2);
  const it1 = await item(1, 1).textContent(), it2 = await item(1, 2).textContent(), v1 = await item(1, 1).locator("b").textContent();
  check("item line, valued: RAP, Value, demand and trend", /Item 1/.test(it1) && /RAP R\$ 1,000/.test(it1) && v1 === "R$ 1,500" && /Demand: High · Trend: Raising/.test(it1) && (await item(1, 1).locator("a.ext").getAttribute("title")) === "Open on Rolimons", it1);
  check("item line, unvalued: says so and shows Rolimons' RAP (default_value)", /No Value \(Rolimons RAP R\$ 900\)/.test(it2) && /Demand: Normal · Trend: Stable/.test(it2), it2);
  check("Open on Rolimons links to the item page in a new tab", (await item(1, 2).locator("a.ext").getAttribute("href")) === "https://www.rolimons.com/item/2" && (await item(1, 2).locator("a.ext").getAttribute("target")) === "_blank");
  check("basis hint says Value", /Judged on Rolimons Value/.test(await basis(1)));
  check("no projected badge on trade 1 or 2", await count(R(1).locator(".it .k-bg")) === 0 && !await projectedRow(1) && !await projectedRow(2));
  check("projected badge on trade 3's row (I would receive Item 6)", await projectedRow(3));
  await openRow(3);
  check("projected badge on the Item 6 line", (await item(3, 6).locator(".k-bg").textContent()) === "Projected");
  const box3 = await riskBox(3, [LEVELS[4]]);
  check("projected feeds the risk reason: the worst level with the Rolimons reason (price history alone is stable)", /flagged as projected on Rolimons/.test(box3) && /score 1\.00/.test(box3), box3);
  check("risk badge on row 3 is the worst level", (await risks()).includes(`3:${LEVELS[4]}`));
  await page.screenshot({ path: path.join(OUT, "trades-rolimons.png") });
  await goTab("Outbound", 1);
  await goTab("Completed", 3);
  check("Outbound and Completed tabs asked the worker too, but there was still ONE network fetch", rolCalls.length === 1, String(rolCalls.length));
  check("Completed header says Value is used", /Rolimons Value/.test(await soon(total, (t) => /3 loaded/.test(t))));
  });
  let line2, again;
  await step("E: after a reload", async () => {
  await open(); await show(3);
  line2 = await valuesHere(), again = await soon(rowsInfo, (l) => /Against/.test(l[0]));
  check("page reload: served from the cache, still ONE network fetch, verdicts on Value again", rolCalls.length === 1 && /Fair Pal\|Loss/.test(again[0]), String(rolCalls.length));
  check("credit line after reload: not 'just now' reset by a refetch", /^Values from Rolimons, updated (just now|\d+m ago)\.$/.test(line2), line2);
  });
  await step("E: by RAP", async () => {
  // basis = RAP: verdict back on RAP, Value still shown
  await setSettings({ "trades.valueBasis": "rap" });
  await open(); await show(3);
  await valuesHere();
  const onRap = await soon(rowsInfo, (l) => /\|Fair\|/.test(l[0])); await openRow(1);
  check("valueBasis=RAP: trade 1 is fair again (RAP +1%), Value totals still listed, still one fetch", /Fair Pal\|Fair\|\+R\$ 10 \(\+1%\)/.test(onRap[0]) && /Value R\$ 1,500/.test(await side(1, "give")) && /Judged on RAP \(your setting\)/.test(await basis(1)) && rolCalls.length === 1, onRap[0]);
  check("projected warning is independent of the basis", await projectedRow(3));
  await clearSettings(["trades.valueBasis"]);
  check("Rolimons phase: nothing but the one mocked request left the sandbox", leaks.length === 0 && rolCalls.length === 1, [...new Set(leaks)].join(" "));
  });
  await setSettings({ "trades.rolimons": false });
  let auto;
  await step("B: dry run", async () => {

  // ── Phase B: rules on, dry run ─────────────────────────────────────────────
  await setSettings({ "trades.rules": true, "trades.live": false });
  await setRules({ minGainPct: 0, maxLossPct: null, minRap: null, blockedUserIds: [23], protectedAssetIds: [], maxRobuxDemanded: null });
  listCalls.length = 0;
  await open(); await show(3);
  check("Rules tab appears", JSON.stringify(await texts(P.getByRole("tab"))) === '["Received","Sent","Completed","Rules"]');
  const w1 = await soon(would, (l) => l.length === 2);
  check("dry run flags exactly trades 2 and 3 with reasons", w1.length === 2 && /^2:.*your smallest gain/.test(w1[0]) && /^3:.*blocked/.test(w1[1]), JSON.stringify(w1));
  check("fair trade 1 not flagged", !w1.some((x) => x.startsWith("1:")));
  auto = await pollAuto((a) => a?.audit?.length >= 2);
  check("audit log written (dry-run, would-decline) for 2 and 3", auto.audit.length === 2 && auto.audit.every((e) => e.mode === "dry-run" && e.outcome === "would-decline") && auto.audit.map((e) => e.tradeId).sort().join() === "2,3", JSON.stringify(auto.audit.map((e) => [e.tradeId, e.mode, e.outcome])));
  check("no live decline button in dry run", await count(flagged) === 0);
  check("dry run: ZERO decline/accept requests", declines.length === 0 && accepts === 0 && csrfChallenges === 0);
  await page.screenshot({ path: path.join(OUT, "trades-dryrun.png") });
  // rules editor: edit + save re-evaluates without new list/detail requests
  await goTab("Rules"); await rule("blockedUserIds").waitFor();
  check("Rules tab shows the audit log", await count(audit()) === 2);
  await rule("blockedUserIds").fill("");
  await rule("minGainPct").fill("5");
  await saveRules();
  auto = await getAuto();
  check("saved rules are normalized in storage", auto.rules.minGainPct === 5 && auto.rules.blockedUserIds.length === 0, JSON.stringify(auto.rules));
  await goTab("Inbound", 3);
  const w2 = await soon(would, (l) => l.length === 2);
  check("re-evaluated: min gain 5% flags 1 (+1%) and 2, not 3", w2.map((x) => x[0]).join() === "1,2", JSON.stringify(w2));
  check("still zero declines after editing rules", declines.length === 0);
  // put the rules back for the live phase
  await setRules({ minGainPct: 0, maxLossPct: null, minRap: null, blockedUserIds: [23], protectedAssetIds: [], maxRobuxDemanded: null });
  });
  let result, no;
  await step("C: declining", async () => {

  // ── Phase C: live mode needs a confirmed batch ─────────────────────────────
  await setSettings({ "trades.rules": true, "trades.live": true });
  await open(); await show(3);
  await flagged.waitFor({ timeout: 8000 });
  check("live mode: button visible but nothing declined automatically", await count(flagged) === 1 && /Decline 2 flagged trades/.test(await flagged.innerText()) && declines.length === 0);
  await press(flagged); await ask.waitFor();
  const confirmText = await ask.textContent();
  check("confirmation lists exactly trades 2 and 3", /From sneaky #2/.test(confirmText) && /From gifter #3/.test(confirmText) && !/#1(?!\d)/.test(confirmText) && await count(ask.locator("[data-trade]")) === 2, confirmText);
  await page.screenshot({ path: path.join(OUT, "trades-confirm.png") });
  await press(agree("Cancel"));
  check("Cancel: zero requests", await goneNow(ask) && declines.length === 0);
  await press(flagged);
  viewer = { id: 77 };
  await press(agree("Decline 2"));
  result = (re) => soon(() => win.innerText({ timeout: 500 }), (t) => re.test(t), 15000);
  no = await result(/Couldn't confirm that you are still logged in/);
  check("viewer changed between review and confirmation: no decline, and it says why", /Couldn't confirm that you are still logged in to the same account/.test(no) && /2 trades not touched/.test(no) && declines.length === 0 && declineAttempts.length === 0, no);
  viewer = me; await closeWin("Close");
  await press(flagged); await agree("Decline 2").waitFor();
  // Low (security report 2026-12-19): a script in the page clicking the confirm sends nothing. Waits until the button is awake, so it is the click that is refused.
  await soon(() => agree("Decline 2").isEnabled(), (v) => v); await byScript(agree("Decline 2"));
  check("a script-made click on the decline confirm sends nothing", declines.length === 0 && declineAttempts.length === 0 && await count(ask) === 1);
  await press(agree("Decline 2"));
  const yes = await result(/Declined 2 trades\./);
  check("confirmed: exactly ids 2 and 3 POSTed to decline", declines.slice().sort().join() === "2,3" && declines.length === 2 && /Declined 2 trades\./.test(yes), JSON.stringify(declines));
  check("CSRF challenge handled", csrfChallenges >= 1);
  check("no accept calls ever", accepts === 0);
  await closeWin("Close");
  check("declined rows removed, fair trade 1 remains", await seen("1"), await vis());
  auto = await getAuto();
  check("audit has live 'declined' for 2 and 3", auto.audit.filter((e) => e.mode === "live" && e.outcome === "declined").map((e) => e.tradeId).sort().join() === "2,3", JSON.stringify(auto.audit.map((e) => [e.tradeId, e.mode, e.outcome])));
  await page.screenshot({ path: path.join(OUT, "trades-live-done.png") });
  });
  let rulesBase, sw2, block;
  await step("F: limits, whitelist, outgoing", async () => {

  // ── Phase F: Robux loss threshold, whitelist, outgoing cancel, judged-once, 429 backoff, audit details, Block ──
  rulesBase = { minGainPct: null, maxLossPct: null, minRap: null, blockedUserIds: [], protectedAssetIds: [], maxRobuxDemanded: null };
  sw2 = (fn, arg) => sw.evaluate(fn, arg);
  await setSettings({ "trades.rules": true, "trades.live": true, "trades.rolimons": false, "trades.blockUser": false });
  await setRules({ ...rulesBase, maxLossRobux: 500, autoCancelOutbound: true });
  outIds = [5, 6]; declines.length = 0; declineAttempts.length = 0; listCalls.length = 0;
  await open(); await show(3);
  const wouldF = await soon(would, (l) => l.length === 1);
  check("F: Robux threshold 500 flags only inbound trade 2 (-R$ 900), not the fair or winning ones", wouldF.length === 1 && /^2:Would decline: .*R\$ 900.*R\$ 500/.test(wouldF[0]), JSON.stringify(wouldF));
  check("F: dry run/live pending: zero decline requests so far", declineAttempts.length === 0);
  for (const id of [1, 2, 3]) await openRow(id);
  block = (id) => R(id).getByRole("button", { name: /^Block / });
  check("F: Block button is absent while trades.blockUser is off", await count(L().getByRole("button", { name: /^Block / })) === 0);
  let autoF = await pollAuto((a) => a?.audit?.length >= 1);
  const e2 = autoF.audit.find((e) => e.tradeId === 2);
  check("F: audit row has direction, both totals, delta and percent", !!e2 && e2.direction === "inbound" && e2.giveValue === 1000 && e2.receiveValue === 100 && e2.delta === -900 && Math.round(e2.percent) === -90 && e2.outcome === "would-decline", JSON.stringify(e2));
  check("F: judged-once memory holds the judged inbound ids", [1, 2, 3].every((id) => autoF.evaluated?.includes(id)), JSON.stringify(autoF.evaluated));
  // outgoing: cancel is only offered once switched on, lists the exact trade, and uses one decline call
  await goTab("Outbound", 2);
  const woutF = await soon(would, (l) => l.length === 1);
  check("F: outgoing trade 6 would be cancelled (not 5)", woutF.length === 1 && /^6:Would cancel: .*R\$ 700/.test(woutF[0]), JSON.stringify(woutF));
  await soon(() => flagged.innerText({ timeout: 500 }), (t) => /^Cancel/.test(t));
  check("F: cancel button visible, nothing sent yet", await count(flagged) === 1 && /Cancel 1 flagged trade/.test(await flagged.innerText()) && declineAttempts.length === 0);
  await press(flagged); await ask.waitFor();
  const cText = await ask.textContent();
  check("F: cancel confirmation lists exactly #6 to snipe pal", /To Snipe Pal #6/.test(cText) && !/#5/.test(cText) && /Cancel this trade\?/.test(cText), cText);
  rate429Once.add(6);
  await soon(() => agree("Cancel 1").isEnabled(), (v) => v);
  const t0F = Date.now();
  await press(agree("Cancel 1"));
  const cDone = await result(/Canceled 1 trade\./), tookF = Date.now() - t0F;
  check("F: the window says so, in one spelling", /^Canceling trades/.test(cDone) && /Canceled 1 trade\./.test(cDone), cDone);
  check("F: a 429 was backed off and retried once (>= 1 s wait), then exactly id 6 was declined once", declineAttempts.join() === "6,6" && declines.join() === "6" && tookF >= 900 && tookF < 14000, `${declineAttempts} ${declines} ${tookF}ms`);
  await closeWin("Close");
  autoF = await getAuto();
  const c6 = autoF.audit.find((e) => e.tradeId === 6 && e.mode === "live");
  check("F: live audit says cancelled, outbound", c6?.outcome === "cancelled" && c6.direction === "outbound", JSON.stringify(c6));
  // whitelist + judged once
  await goTab("Rules");
  const limit = rule("maxLossRobux"), whitelist = rule("whitelist"); await limit.waitFor();
  const four = await count(limit) + await count(rule("lossMode")) + await count(whitelist) + await count(rule("autoCancelOutbound"));
  check("F: Rules tab shows the Robux threshold, mode, whitelist and direction boxes", four === 4 && (await limit.inputValue()) === "500", String(four));
  const logTxt = await texts(audit());
  check("F: audit rows name the person, the trade, the difference and the age", logTxt.some((x) => [/sneaky/, /#2/, /-R\$ 900 \(-90%\)/, /just now/].every((r) => r.test(x))) && logTxt.some((x) => /Snipe Pal/.test(x) && /#6/.test(x)) && await count(P.locator('[data-audit="6"][data-outcome="cancelled"]')) === 1, JSON.stringify(logTxt));
  await whitelist.fill("Sneaky, 999");
  await saveRules();
  autoF = await getAuto();
  check("F: whitelist saved split into ids and lower-case names, judged ids cleared then refilled", autoF.rules.whitelistNames.join() === "sneaky" && autoF.rules.whitelistIds.join() === "999" && autoF.rules.maxLossRobux === 500);
  await goTab("Inbound", 3);
  const none = await soon(would, (l) => l.length === 0), why2 = await inRow(2);
  check("F: whitelisted sneaky is no longer flagged, and says why", none.length === 0 && /whitelist/.test(why2), why2);
  check("F: still no extra decline requests after editing rules", declineAttempts.length === 2);
  // judged once: remove the whitelist, wipe the audit but keep the memory, reload -> the trade is not logged again
  await setRules({ ...rulesBase, maxLossRobux: 500, autoCancelOutbound: true });
  });
  let still;
  await step("F: judged once, and the log", async () => {
  await sw2(async () => { const k = "roxtra.tradeRules@10"; const g = (await chrome.storage.local.get(k))[k]; await chrome.storage.local.set({ [k]: { ...g, audit: [], evaluated: [1, 2, 3] } }); });
  await open(); await show(3);
  still = await soon(would, (l) => l.length === 1);
  await new Promise((r) => setTimeout(r, 600));
  check("F: still flagged on screen, but already judged -> not written to the log again", still.length === 1 && (await getAuto()).audit.length === 0);
  // clearing the log asks first
  await sw2(async () => { const k = "roxtra.tradeRules@10"; const g = (await chrome.storage.local.get(k))[k]; await chrome.storage.local.set({ [k]: { ...g, audit: [{ at: new Date().toISOString(), tradeId: 77, userId: 1, userName: "x", mode: "dry-run", outcome: "would-decline", reasons: ["r"] }], evaluated: [] } }); });
  await open(); await show(3); await goTab("Rules");
  const wipe = rule("clear", "do"), yes = ask.getByRole("button").last(); await wipe.waitFor(); await byScript(wipe);
  check("F: a script-made click on Clear log does nothing", await count(ask) === 0);
  await press(wipe); await yes.waitFor();
  await soon(() => yes.isEnabled(), (v) => v); await byScript(yes);
  check("F: a script-made click on the clear confirm erases nothing", (await getAuto()).audit.some((e) => e.tradeId === 77), JSON.stringify((await getAuto()).audit.map((e) => e.tradeId)));
  check("F: Clear log asks to confirm first, nothing erased yet", await count(ask) === 1 && await count(P.locator('[data-audit="77"]')) === 1);
  await press(yes); await goneNow(ask);
  const wiped = await pollAuto((a) => a.audit.length === 0);
  check("F: the confirm empties the log", wiped.audit.length === 0 && await goneNow(audit()));
  });
  let stopped, log;
  await step("F: blocking", async () => {
  // Block (mock only)
  await setSettings({ "trades.blockUser": true });
  await open(); await show(3);
  for (const id of [1, 2, 3]) await openRow(id);
  check("F: Block button shows in opened inbound trades with the setting on, but sends nothing by itself", await count(block(1)) + await count(block(2)) + await count(block(3)) === 3 && blockPosts.length === 0 && blockChecks.length === 0);
  await press(block(1));
  const already = await result(/already blocked/);
  check("F: already-blocked user: read-only check only, says so, no block request", blockChecks.length === 1 && blockChecks[0].requesterUserId === 10 && blockChecks[0].userIds.join() === "21" && blockPosts.length === 0 && await count(ask) === 0 && /already blocked/.test(already), already);
  await closeWin("OK");
  await press(block(2)); await ask.waitFor({ timeout: 8000 });
  const bTxt = await ask.textContent(), also = ask.getByRole("checkbox", { name: "Also decline this trade" });
  check("F: confirm names the user and offers 'Also decline this trade' (ticked)", /Block @sneaky\?/.test(bTxt) && await also.isChecked(), bTxt);
  await page.screenshot({ path: path.join(OUT, "trades-block-confirm.png") });
  await press(agree("Cancel")); await goneNow(ask);
  check("F: Cancel on the block question sends nothing", blockPosts.length === 0 && declines.length === 1);
  await press(block(2)); await agree("Block").waitFor({ timeout: 8000 });
  await soon(() => agree("Block").isEnabled(), (v) => v); await byScript(agree("Block"));
  check("F: a script-made click on the Block confirm blocks and declines nothing", blockPosts.length === 0 && declines.length === 1);
  await press(agree("Block"));
  const bDone = await result(/Blocked @sneaky/);
  check("F: confirmed: exactly user 22 blocked and trade 2 declined once, row removed", blockPosts.join() === "22" && declines.join() === "6,2" && /Blocked @sneaky\. The trade is declined\./.test(bDone) && await seen("1,3"), `${blockPosts} ${declines} ${bDone}`);
  await closeWin("OK");
  const bAudit = (await getAuto()).audit.filter((e) => e.mode === "live").map((e) => e.outcome + ":" + e.tradeId).join();
  check("F: block + decline written to the audit log, newest first", bAudit === "declined:2,blocked:2", bAudit);
  await press(block(3)); await agree("Block").waitFor({ timeout: 8000 });
  await press(agree("Block"));
  stopped = await result(/Blocked @gifter/);
  log = (await getAuto()).audit.filter((e) => e.tradeId === 3);
  check("F: viewer changed after block: one original-account block, no decline attempt",
    blockPosts.join() === "22,23" && !declineAttempts.includes(3) && log.length === 1 &&
    log[0].outcome === "blocked" && log[0].userId === 23 && log[0].mode === "live", JSON.stringify(log));
  check("F: explains why the decline stopped", /account.*decline/i.test(stopped), stopped);
  await closeWin("OK");
  viewer = me;
  });
  await step("G: rules on Value", async () => {

  // ── Phase G: rules on Rolimons Value, projected received items are left alone ──
  await setSettings({ "trades.blockUser": false, "trades.rolimons": true });
  await setRules({ ...rulesBase, maxLossRobux: 100, autoCancelOutbound: false });
  inIds = [1, 2, 3, 7]; outIds = [5]; declineAttempts.length = 0; declines.length = 0;
  await open(); await show(4);
  await valuesHere();
  const wouldG = (await soon(would, (l) => l.length === 2)).map((x) => x[0]).join(), leftAlone = await soon(() => P.locator(".head").last().textContent(), (t) => /left alone/.test(t));
  check("G: Value-based rules flag 1 (-390, fair on RAP) and 2 (-1,100); projected trade 7 (-500) is left alone; gift/win 3 untouched", wouldG === "1,2" && /1 trade left alone because you would receive a projected item/.test(leftAlone), `${wouldG} ${leftAlone}`);
  const why7 = await inRow(7);
  check("G: trade 7 explains why it was left alone", /projected item.*Item 6/.test(why7), why7);
  const autoG = await pollAuto((a) => a?.audit?.some((e) => e.outcome === "skipped-projected"));
  check("G: audit has one 'skipped-projected' row for trade 7 and would-decline rows for 1 and 2", autoG.audit.filter((e) => e.outcome === "skipped-projected").map((e) => e.tradeId).join() === "7" && autoG.audit.filter((e) => e.outcome === "would-decline").map((e) => e.tradeId).sort().join() === "1,2", JSON.stringify(autoG.audit.map((e) => e.outcome + ":" + e.tradeId)));
  await page.screenshot({ path: path.join(OUT, "trades-rules-rolimons.png") });
  await goTab("Rules");
  const leave = rule("skipProjected"); await press(leave); await soon(() => leave.isChecked(), (v) => v === false);
  await saveRules();
  await goTab("Inbound", 4);
  const all3 = (await soon(would, (l) => l.length === 3)).map((x) => x[0]).join();
  check("G: with 'leave projected alone' off, trade 7 is flagged too", all3 === "1,2,7", all3);
  check("G/F: no decline request in phase G without a confirm, nothing but mocks left the sandbox", declineAttempts.length === 0 && leaks.length === 0, [...new Set(leaks)].join(" "));
  inIds = [1, 2, 3]; outIds = [5]; await setSettings({ "trades.rolimons": false });
  });
  await step("H: Stop", async () => {

  // ── Phase H: Stop during the pause between declines stops the batch, even while the window is still busy ──
  await setRules({ ...rulesBase, minGainPct: 0, blockedUserIds: [23] });
  declines.length = 0; declineAttempts.length = 0;
  await open(); await show(3);
  await flagged.waitFor({ timeout: 8000 }); slowRead = 300; // a slow Roblox: the run's window has faded in before the first decline goes out
  await press(flagged);
  await press(agree("Decline 2"));
  for (const end = Date.now() + 8000; declines.length === 0 && Date.now() < end;) await new Promise((r) => setTimeout(r, 5));
  await win.getByRole("button", { name: "Stop", exact: true }).click({ timeout: 3000 });
  const halted = await result(/You stopped it/);
  await new Promise((r) => setTimeout(r, 1500)); slowRead = 0;
  check("H: Stop after the first decline: exactly 1 decline POSTed, the rest untouched, and it says so", declineAttempts.length === 1 && declines.length === 1 && /Declined 1 trade\. You stopped it\. 1 trade not touched\./.test(halted), `${declineAttempts} ${halted}`);
  });
  await step("D: extras off", async () => {

  // ── Phase D: every trade extra switched off -> the panel is as it was before ─────────
  await setSettings({ "trades.rules": false, "trades.live": false, "trades.filter": false, "trades.risk": false, "trades.pills": false, "trades.completedDate": false, "trades.recentItems": false });
  const resaleBefore = resaleCalls.length, thumbsBefore = thumbCalls; msgCalls = 0;
  await open(); await show(3);
  check("extras off: no search/filter bar", await count(q) === 0 && await count(P.getByRole("button", { name: /^Filter( \(\d\))?$/ })) === 0);
  await openRow(1);
  check("extras off: no risk box or risk badge", await count(P.locator("[data-risk]")) === 0 && await riskCount() === 0);
  check("extras off: the difference has no colour", (await rows()).every((r) => r.cls && !/\b(win|loss)\b/.test(r.cls)));
  await goTab("Completed", 3); await soon(total, (t) => /3 loaded/.test(t));
  check("extras off: no completed dates, no Find button, no recent items", (await dates()).length === 0 && await count(find) === 0 && await count(btn("Recent trade items")) === 0);
  check("extras off: no sales-history, inbox or thumbnail request", resaleCalls.length === resaleBefore && thumbCalls === thumbsBefore && msgCalls === 0);
  await page.screenshot({ path: path.join(OUT, "trades-extras-off.png") });
  await openRow(11);
  check("with the setting off there was no further Rolimons request, no line, no Rolimons link or badge", rolCalls.length === 1 && (await credit()) === "" && await count(P.locator(".ext")) === 0 && !(await rows()).some((r) => r.tags.includes("Projected item")));
  check("every Roblox request outside www was stubbed (nothing left the sandbox)", leaks.length === 0, [...new Set(leaks)].join(" "));
  const o77 = await sw.evaluate(async () => { const g = await chrome.storage.local.get(null); return { dates: g["roxtra.tradeDates@77"], rules: g["roxtra.tradeRules@77"], unscoped: ["roxtra.tradeDates", "roxtra.tradeRules"].filter((k) => k in g) }; });
  check("account 77's dates, rules and audit log are untouched; nothing stored unscoped; account 10's log never has trade 999", o77.dates?.[13]?.completed === "2026-11-22T00:00:00.000Z" && o77.rules?.audit?.length === 1 && o77.rules.audit[0].tradeId === 999 && o77.unscoped.length === 0 && !JSON.stringify((await getAuto())?.audit ?? []).includes("999"), JSON.stringify(o77));
  check("no page errors", errs.length === 0, errs.join("|"));
  });
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
