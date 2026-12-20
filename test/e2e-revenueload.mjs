// Regression (2026-12-18 live finding): Configure > Revenue analytics stayed on "Loading records…" / "0 Sale records loaded" on a big
// community. Stand-in page, every Roblox API mocked, no live call. The records endpoint has many pages, answers slowly, and returns
// 429 once on the FIRST request and once more later. Checks: the first page is drawn within 2 s of opening the tab, the rate limit is
// shown and retried, totals are exact once loading ends, DevEx shows "-" until known, Stop halts loading, and an error is shown (with
// Retry) instead of an endless "Loading records…".
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const ctx = await launchTempContext("rx-rl-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const ORIGIN = "https://www.roblox.com";
const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-expose-headers": "retry-after,x-csrf-token", "content-type": "application/json" };
const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const GID = 5151, D = 86400000, NOW = Date.now();
const html = `<!doctype html><title>configure</title><meta name="user-data" data-userid="10"><body class="rbx-body light-theme" style="margin:0;font:14px sans-serif">
<div id="header" style="height:40px"></div><main><div id="content" style="max-width:1100px;margin:0 auto;padding:16px">
<div class="configure-header"><a class="back-link" href="/communities/${GID}/x">Back to Community</a><h1>Configure Big Community</h1><div class="owner-line">By someone · Community Funds</div></div>
<div class="configure-layout" style="display:flex;gap:24px"><ul style="width:180px"><li><a href="#!/members">Members</a></li><li><a href="#!/revenue/summary">Revenue</a></li></ul>
<div ng-view style="flex:1"><h2>Revenue</h2><div style="height:300px">Roblox's own section</div></div></div></div></main></body>`;

// 1,500 sales, one every 72 min (20 a day) = 75 days; 15 pages of 100, newest first. Amount varies so totals are checkable.
const ROWS = Array.from({ length: 1500 }, (_, i) => ({ id: i + 1, idHash: "h" + i, transactionType: "Sale", created: new Date(NOW - 60_000 - i * 72 * 60_000).toISOString(), isPending: i < 5,
  agent: { id: 1, type: "User", name: "B" }, details: { id: 7 + (i % 3), name: ["VIP", "Coins", "Gems"][i % 3], type: "GamePass" }, currency: { amount: 10 + (i % 7), type: "Robux" } }));
const PAGE = (n) => ({ data: ROWS.slice(n * 100, n * 100 + 100), nextPageCursor: n < 14 ? "c" + (n + 1) : null, previousPageCursor: null });
const expect30 = ROWS.filter((r) => Date.parse(r.created) >= NOW - 30 * D);
const sum30 = expect30.reduce((a, r) => a + r.currency.amount, 0);

let reqs = [], mode = "normal", n429 = 0; const rlDone = new Set();
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => { if (!/rbxcdn\.com|Maximum call stack/.test(e.stack ?? e.message)) errs.push(e.message); });
  await ctx.route((u) => u.protocol !== "chrome-extension:", (r) => r.abort());
  await page.route(/^https:\/\/www\.roblox\.com\/communities\/configure/, (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "me" }));
  await page.route(`https://groups.roblox.com/v1/groups/${GID}/membership`, (r) => json(r, { groupId: GID, isOwner: true, userRole: { role: { id: 5, name: "Owner", rank: 255 } }, permissions: {} }));
  await page.route(`https://groups.roblox.com/v1/groups/${GID}/roles`, (r) => json(r, { roles: [] }));
  await page.route(/groups\.roblox\.com\/v1\/groups\/\d+\/users\?/, (r) => json(r, { data: [], nextPageCursor: null }));
  await page.route(new RegExp(`economy\\.roblox\\.com/v1/groups/${GID}/revenue/summary/`), (r) => json(r, { itemSaleRobux: 111512, pendingRobux: 900 }));
  await page.route(`https://economy.roblox.com/v1/groups/${GID}/currency`, (r) => json(r, { robux: 78515 }));
  await page.route("https://economy.roblox.com/v1/developer-exchange/info", async (r) => { await sleep(600); json(r, { usdPerRobux: 0.0038 }); });
  await page.route("https://thumbnails.roblox.com/**", (r) => json(r, { data: [] }));
  await page.route(new RegExp(`apis\\.roblox\\.com/transaction-records/v1/groups/${GID}/transactions`), async (r) => {
    const q = new URL(r.request().url()).searchParams;
    reqs.push({ t: Date.now(), cursor: q.get("cursor") ?? "", sort: q.get("sortOrder") });
    if (mode === "error") return json(r, { errors: [{ code: 0, message: "InternalServerError" }] }, 500);
    const n = q.get("cursor") ? Number(q.get("cursor").slice(1)) : 0;
    // 429 once on the very first request and once on page 4 (Retry-After: 1)
    const c = q.get("cursor") ?? "";
    if ((c === "" || c === "c4") && !rlDone.has(c)) { rlDone.add(c); n429++; reqs[reqs.length - 1].rl = true; return json(r, { errors: [{ code: 0, message: "TooManyRequests" }] }, 429, { "retry-after": "1" }); }
    await sleep(mode === "slow" ? 1500 : 150);
    json(r, PAGE(n));
  });

  await page.goto(`${ORIGIN}/communities/configure?id=${GID}#!/members`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-gc [data-key=revenue]", { timeout: 15000 });
  // page-side clock: the time the note first reports loaded records (test-only observer on the section)
  await page.evaluate(() => { const w = window; w.__t0 = performance.now(); new MutationObserver(() => { if (w.__t1 == null && /^[1-9][\d,]* Sale records? loaded/.test(document.querySelector("#rx-gc .rx-an-note")?.textContent ?? "")) w.__t1 = performance.now(); }).observe(document.getElementById("rx-gc"), { subtree: true, childList: true, characterData: true }); });
  await page.click("#rx-gc [data-key=revenue]");
  // DevEx tile must not claim $0.00 before anything is loaded
  const early = await page.$$eval("#rx-gc .rx-an-tile", (e) => e.map((x) => x.textContent));
  check("before data (429 retry pending): '…' placeholders, no '$0.00' DevEx and no 'R$ 0' revenue claimed", !early.some((t) => /\$0\.00/.test(t)) && !early.some((t) => /R\$ 0Revenue/.test(t)) && /…/.test(early[0]), early.join(" | "));
  await page.waitForFunction(() => /^[1-9]\d*(,\d+)* Sale records? loaded/.test(document.querySelector("#rx-gc .rx-an-note")?.textContent ?? ""), null, { timeout: 8000 }).catch(() => {});
  const tFirst = Math.round(await page.evaluate(() => (window.__t1 ?? Infinity) - window.__t0));
  const firstNote = await page.$eval("#rx-gc .rx-an-note", (e) => e.textContent).catch(() => "");
  check("first page drawn within 2 s (after one 429 + retry)", tFirst <= 2000 && /records? loaded/.test(firstNote), `${tFirst} ms: ${firstNote}`);
  check("records asked newest first (sortOrder=Desc)", reqs.length > 0 && reqs.every((r) => r.sort === "Desc"));
  const sawChart = await page.$("#rx-gc .rx-an-chart svg");
  check("chart drawn from the first page, not 'Loading records…'", !!sawChart);
  check("note says still loading while pages come in", /still loading/i.test(firstNote), firstNote);
  // the second 429 (page 4) is shown with a countdown
  const rl = await page.waitForFunction(() => /rate limiting.*retrying in \d+\s*s/i.test(document.querySelector("#rx-gc .rx-an-note")?.textContent ?? ""), null, { timeout: 10000 }).then(() => true, () => false);
  check("429 shown as 'Roblox is rate limiting, retrying in Ns'", rl);
  await page.waitForFunction(() => !/still loading|retrying/i.test(document.querySelector("#rx-gc .rx-an-note")?.textContent ?? "") && /back to/.test(document.querySelector("#rx-gc .rx-an-note")?.textContent ?? ""), null, { timeout: 20000 });
  const tiles = await page.$$eval("#rx-gc .rx-an-tile", (e) => e.map((x) => x.textContent));
  const fmt = (n) => n.toLocaleString("en-US");
  check(`revenue last 30 days = R$ ${fmt(sum30)} (exact)`, tiles[0].includes(`R$ ${fmt(sum30)}`), tiles[0]);
  check(`transactions = ${fmt(expect30.length)}`, tiles.some((t) => t.includes(fmt(expect30.length)) && /Transactions/.test(t)), tiles.join(" | "));
  check("previous period is known (60 days covered)", tiles.some((t) => /Previous period/.test(t) && /R\$ \d/.test(t)), tiles.join(" | "));
  const dvExpect = "$" + (sum30 * 0.0038).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  check(`DevEx tile = ${dvExpect} for the range, with funds`, tiles.some((t) => /DevEx/.test(t) && t.includes(dvExpect) && /Funds/.test(t)), tiles.join(" | "));
  check("stopped once 60 days were covered (not all 15 pages)", new Set(reqs.filter((r) => !r.rl).map((r) => r.cursor)).size < 15, String(reqs.length));
  check("only one request per page besides the two 429 retries", reqs.length === new Set(reqs.map((r) => r.cursor)).size + 2, String(reqs.length));

  // Stop: a 365-day load halts when asked
  mode = "slow";
  await page.selectOption("#rx-gc select[aria-label=Range]", "365");
  await page.waitForSelector("#rx-gc .rx-an-bar button:has-text('Stop'):visible", { timeout: 5000 });
  await page.click("#rx-gc .rx-an-bar button:has-text('Stop')");
  await page.waitForFunction(() => /Stopped/.test(document.querySelector("#rx-gc .rx-an-note")?.textContent ?? ""), null, { timeout: 5000 });
  const nStop = reqs.length; await sleep(800);
  check("Stop halts loading", reqs.length <= nStop + 1, `${nStop} -> ${reqs.length}`);
  check("Load older offered after Stop", await page.$eval("#rx-gc .rx-an-bar", (e) => [...e.querySelectorAll("button")].some((b) => /Load older/.test(b.textContent) && !b.hidden)));

  // An error is shown, never an endless "Loading records…"
  mode = "error";
  await page.selectOption("#rx-gc select[aria-label='Transaction type']", "EngagementPayout"); // a URL not in the 60 s cache
  await page.waitForFunction(() => /error|could not/i.test(document.querySelector("#rx-gc .rx-an")?.textContent ?? ""), null, { timeout: 8000 }).catch(() => {});
  const txt = await page.$eval("#rx-gc .rx-an", (e) => e.textContent);
  check("a failed load shows the error and a Retry button", /Roblox returned an error \(500\)|Could not load/.test(txt) && !!(await page.$("#rx-gc .rx-an button:has-text('Retry')")), txt.slice(0, 200));
  mode = "normal";
  await page.click("#rx-gc .rx-an button:has-text('Retry')");
  await page.waitForFunction(() => /back to/.test(document.querySelector("#rx-gc .rx-an-note")?.textContent ?? ""), null, { timeout: 8000 }).then(() => check("Retry loads again", true), () => check("Retry loads again", false));
  check("no page errors from the extension", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  exception", e.message); results.push(false); }
await ctx.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
