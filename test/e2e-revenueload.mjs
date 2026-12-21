// Regression (2026-12-18 live finding): Configure > Revenue analytics stayed on "Loading records…" / "0 Sale records loaded" on a big
// community. Stand-in page, every Roblox API mocked, no live call. The records endpoint has many pages, answers slowly, and returns
// 429 once on the FIRST request and once more later. Checks: the first page is drawn within 2 s of opening the tab, the rate limit is
// shown and retried, totals are exact once loading ends, the DevEx value is left out until known, Stop halts loading, and an error is shown (with
// Try again) instead of an endless "Loading records…".
// Run: node next/build.mjs --test && RX_OUT=dist-next-test node test/e2e-revenueload.mjs
// The card is the communities area's ("Community tools"), the view in its "Revenue analytics" tab is ours.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { inParts, choose, press, soon, whole } from "../next/test/trades-money/steps.mjs";
import { closeWelcome } from "../next/test/discover-chat/world.mjs";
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
await closeWelcome(ctx); // a covered tab draws one frame a second
const step = inParts(check);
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
  const box = page.locator("#rx-gc"), V = page.locator("[data-rx-revenue]"), note = () => V.locator(".says [role=status]").innerText(), btn = (name) => V.getByRole("button", { name, exact: true });
  const top = async () => ({ total: await V.locator(".big .k-roll").isVisible() ? await V.locator(".big .sr").textContent() : "", big: await V.locator(".big").innerText(), change: await V.locator(".big + span").innerText(), facts: await V.locator(".facts").innerText() });
  await step("the first page", async () => {
  await press(box.getByRole("button", { name: "Community tools" }), 15000);
  await whole(box.getByRole("tab", { name: "Revenue analytics" }));
  const t0 = Date.now(); // from before the press, so the press itself counts too
  await box.getByRole("tab", { name: "Revenue analytics" }).click();
  // DevEx must not claim $0.00 before anything is loaded
  const early = await soon(top, (t) => !!t, 3000);
  check("before data (429 retry pending): '…' placeholder, no '$0.00' DevEx and no 'R$ 0' revenue claimed", !!early && !/\$0\.00/.test(early.facts) && early.total === "" && !/R\$ 0/.test(early.big) && /…/.test(early.big), JSON.stringify(early));
  const LOADED = /^[1-9][\d,]* records loaded/, firstNote = (await soon(note, (t) => LOADED.test(t))) ?? "", tFirst = LOADED.test(firstNote) ? Date.now() - t0 : Infinity;
  check("first page drawn within 2 s (after one 429 + retry)", tFirst <= 2000 && /records? loaded/.test(firstNote), `${tFirst} ms: ${firstNote}`);
  check("records asked newest first (sortOrder=Desc)", reqs.length > 0 && reqs.every((r) => r.sort === "Desc"));
  check("chart drawn from the first page, not 'Loading records…'", await V.locator(".t-ch svg rect").count() > 0);
  check("note says still loading while pages come in", /Reading more/.test(firstNote), firstNote);
  });
  await step("a rate limit, and the totals", async () => {
  // the second 429 (page 4) is shown with a countdown
  const rl = await soon(note, (t) => /limiting requests.*Going on in \d+ s/.test(t), 10000);
  check("429 shown as 'Roblox is limiting requests. Going on in N s'", /limiting requests.*Going on in \d+ s/.test(rl), rl);
  await soon(note, (t) => !/Reading more|Going on/.test(t) && /back to/.test(t), 20000);
  const fmt = (n) => n.toLocaleString("en-US"), dvExpect = "$" + (sum30 * 0.0038).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const end = await soon(top, (t) => t.facts.includes(dvExpect) && /Funds/.test(t.facts) && /before/.test(t.change));
  check(`revenue last 30 days = R$ ${fmt(sum30)} (exact)`, end.total === `R$ ${fmt(sum30)}`, end.total);
  check(`transactions = ${fmt(expect30.length)}`, end.facts.includes(`${fmt(expect30.length)} transactions`), end.facts);
  const sum60 = ROWS.filter((r) => { const at = Date.parse(r.created); return at < NOW - 30 * D && at >= NOW - 60 * D; }).reduce((a, r) => a + r.currency.amount, 0);
  check("previous period is known (60 days covered)", end.change.includes(`against R$ ${fmt(sum60)} in the 30 days before`), end.change);
  check(`DevEx value = ${dvExpect} for the range, with funds`, end.facts.includes(`${dvExpect} at the DevEx rate`) && /Funds: R\$ 78,515/.test(end.facts), end.facts);
  check("stopped once 60 days were covered (not all 15 pages)", new Set(reqs.filter((r) => !r.rl).map((r) => r.cursor)).size < 15, String(reqs.length));
  check("only one request per page besides the two 429 retries", reqs.length === new Set(reqs.map((r) => r.cursor)).size + 2, String(reqs.length));
  });
  await step("Stop", async () => {

  // Stop: a 365-day load halts when asked
  mode = "slow";
  await choose(page, V, /^Range/, "Last 365 days");
  await press(btn("Stop"), 5000);
  const halted = await soon(note, (t) => /Stopped/.test(t), 5000);
  check("Stop says so", /Stopped\./.test(halted), halted);
  const nStop = reqs.length; await sleep(800);
  check("Stop halts loading", reqs.length <= nStop + 1, `${nStop} -> ${reqs.length}`);
  check("Load older offered after Stop", await btn("Load older").isVisible());
  });
  await step("an error", async () => {

  // An error is shown, never an endless "Loading records…"
  mode = "error";
  await choose(page, V, /^Kind/, "Engagement payouts"); // a URL not in the 60 s cache
  const shown = (await soon(() => V.locator(".rx").first().innerText(), (t) => /could not/i.test(t))) ?? "";
  check("a failed load shows the error and a Try again button", /Could not load this from Roblox/.test(shown) && await btn("Try again").first().isVisible(), shown.slice(0, 200));
  mode = "normal";
  await press(btn("Try again").first());
  const back = await soon(note, (t) => /back to/.test(t));
  check("Try again loads again", /back to/.test(back), back);
  check("no page errors from the extension", errs.length === 0, errs.join(" | "));
  });
} catch (e) { console.log("FAIL  exception", e.message); results.push(false); }
await ctx.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
