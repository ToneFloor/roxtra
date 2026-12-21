// Mocked-API test for the "Pending" tab of the Spending window. Every Roblox call is stubbed: nothing real is touched.
// Run: node next/build.mjs --test && RX_OUT=dist-next-test node test/e2e-pending.mjs
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { press, soon, whole } from "../next/test/trades-money/steps.mjs";
import { closeWelcome } from "../next/test/discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-pend-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const H = 3600000, D = 24 * H; const T0 = Date.now();
const row = (id, ageMs, amount, pending, type = "Sale") => ({ id, idHash: "h" + id, transactionType: type, created: new Date(T0 - ageMs).toISOString(), isPending: pending,
  agent: { id: 7, type: "User", name: "Buyer" }, details: { id: 5, name: "Shirt", type: "Asset" }, currency: { amount, type: "Robux" } });
const pages = {
  "Sale:": { data: [row(1, 10 * H, 50, true), row(2, 30 * H, 7, true), row(3, 48 * H, 100, true)], nextPageCursor: "c1" },
  "Sale:c1": { data: [row(4, 72 * H, 40, false), row(5, 80 * H, 40, false)], nextPageCursor: "c2" },
  "Sale:c2": { data: [row(6, 90 * H, 999, true)], nextPageCursor: null },   // must never be requested
  "GroupPayout:": { data: [row(7, 5 * D, 1000, true, "GroupPayout"), row(8, 12 * D, 20, false, "GroupPayout")], nextPageCursor: null },
};
const reqs = []; let totalsCalls = 0, typesCalls = 0; const nonGet = [];
await closeWelcome(ctx); // a covered tab draws one frame a second
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => errs.push(e.message));
  page.on("request", r => { if (/roblox\.com/.test(r.url()) && r.method() !== "GET") nonGet.push(r.method() + " " + r.url()); });
  const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
  await page.route("https://www.roblox.com/transactions**", r => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>t</title><body style='font:16px sans-serif'><div id='content'><h1>Transactions (stub)</h1></div></body>" }));
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 10, name: "me" }));
  await page.route("https://apis.roblox.com/transaction-records/v1/users/10/transaction-types", r => {
    typesCalls++;
    const flags = {}; for (const k of ["Sale", "AffiliateSale", "AffiliatePayout", "GroupPayout", "CurrencyPurchase", "TradeRobux", "PremiumStipend", "EngagementPayout", "GroupEngagementPayout", "CSAdjustment", "AdsRevsharePayout", "GroupAdsRevsharePayout", "SubscriptionsRevsharePayout", "GroupSubscriptionsRevsharePayout", "PublishingAdvanceRebates", "LicensingPayment", "PrivateServerEngagementPayout"]) flags["Has" + k] = false;
    flags.HasTransfer = false; flags.HasCreatorRewardsPayout = false; flags.HasSale = true; flags.HasGroupPayout = true; flags.HasPurchase = true;
    json(r, flags);
  });
  await page.route("https://apis.roblox.com/transaction-records/v1/users/10/transactions**", r => {
    const u = new URL(r.request().url()); const type = u.searchParams.get("transactionType"), c = u.searchParams.get("cursor") ?? "";
    reqs.push(`${type}:${c}`);
    json(r, pages[`${type}:${c}`] ?? { data: [], nextPageCursor: null });
  });
  await page.route("https://apis.roblox.com/transaction-records/v1/users/10/transaction-totals**", r => { totalsCalls++; json(r, { pendingRobuxTotal: 1157 }); });
  await page.goto("https://www.roblox.com/transactions", { waitUntil: "domcontentloaded" });
  const P = page.locator("dialog.k-md:not([inert])"), tab = (name) => press(P.getByRole("tab", { name })), text = async () => (await P.getByRole("tabpanel").innerText()).replace(/\s+/g, " ");
  await press(page.locator("#rx-spend button"));
  await whole(P.getByRole("tab", { name: "Pending" }));
  await page.waitForTimeout(500);
  check("nothing pending-related requested before the tab is opened", typesCalls === 0 && reqs.every((q) => q.startsWith("Purchase:")), reqs.join(","));
  await tab("Pending");
  const ready = P.getByRole("heading", { name: /clears? in the next 24 hours/ });
  await whole(ready, 20000);
  await press(P.getByRole("button", { name: "How this is worked out" }));
  const body = await soon(text, (t) => /stay pending/.test(t));
  check("headline range: R$ 100 to R$ 1,107", /R\$ 100 to R\$ 1,107 may clear in the next 24 hours/.test(body), body.slice(0, 300));
  check("pending total R$ 1,157", /R\$ 1,157/.test(body));
  check("hold learnt from history (2 to 3 days) and payout note", /sales stay pending for between 2 and 3 days/.test(body) && /Community payouts can stay pending for between 3 and 10 days/.test(body));
  check("next Robux / next payout lines", /Estimated: Next Robux between/.test(body) && /Next community payout between/.test(body), body.slice(300, 700));
  const mine = reqs.filter((q) => !q.startsWith("Purchase:"));
  check("only flagged types read, Sale stopped after the page with no pending", JSON.stringify(mine) === JSON.stringify(["Sale:", "Sale:c1", "GroupPayout:"]), mine.join(","));
  check("types asked once, Year totals not needed (nothing truncated)", typesCalls === 1 && totalsCalls === 0);
  check("only GET requests to roblox.com", nonGet.length === 0, nonGet.join("|"));
  await page.screenshot({ path: path.join(OUT, "pending-1.png") });
  // closing and reopening a finished estimate keeps it (guards: it was thrown away and read again)
  const others = () => reqs.filter((q) => !q.startsWith("Purchase:")).length, doneReqs = others(); // "Transactions" may show its own list again
  await tab("Transactions"); await page.waitForTimeout(400); await tab("Pending"); await whole(ready); await page.waitForTimeout(800);
  check("reopening shows the finished estimate with no new request", others() === doneReqs && typesCalls === 1 && /R\$ 1,157/.test(await text()), `${doneReqs} -> ${others()}`);
  await page.keyboard.press("Escape"); await P.waitFor({ state: "detached" });
  await press(page.locator("#rx-spend button")); await tab("Pending"); await whole(ready);
  check("the same after the window was closed", others() === doneReqs && typesCalls === 1 && /R\$ 1,157/.test(await text()), `${doneReqs} -> ${others()}`);
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
