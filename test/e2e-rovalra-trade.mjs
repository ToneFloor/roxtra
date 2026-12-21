// MOCK ONLY: the RoValra trade-lane ports (2026-12-21). Stand-in pages, every Roblox API stubbed, nothing reaches Roblox.
//   trade window: loss warning in the confirm box, nothing sent     /trades: hover card, quick actions, proof picture
//   profile: Send Trade, Send Robux (confirm, trusted click only)   /plus: stats + transfer limits
//   any page: top bar buttons, privacy + beta confirms, funds, age theme/badge     game page: original private server price
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-rvt-", { channel: "chromium", headless: true, acceptDownloads: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { ...cors, "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };

const ROWS = { 1: ["Item 1", "", 1000, 1000, 1000, 1, 1, -1, -1, -1, 1], 2: ["Item 2", "", 900, 900, 900, 1, 1, -1, -1, -1, 1], 4: ["Item 4", "", 500, 600, 600, 1, 1, -1, -1, -1, 1] };
await ctx.route("https://api.rolimons.com/**", (r) => r.fulfill({ status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify({ success: true, item_count: 3, items: ROWS }) }));

const shell = (body, dark = false) => `<!doctype html><html><head><title>mock</title><meta name="user-data" data-userid="10" data-name="me"></head>
<body class="rbx-body ${dark ? "dark-theme" : "light-theme"}" style="margin:0;font:16px sans-serif;background:${dark ? "#121215;color:#f7f7f8" : "#fff;color:#202227"}">
<div id="header" style="display:flex;height:48px;align-items:center;justify-content:space-between;border-bottom:1px solid #888"><div style="display:flex"><a>Roblox</a><div id="age-badge-container"><span class="rbx-age-badge">SELECT</span></div></div>
<ul class="nav navbar-right rbx-navbar-icon-group" style="display:flex;list-style:none;margin:0;padding:0"><li class="rbx-navbar-right-search">s</li><li>gear</li></ul></div>${body}</body></html>`;
const offer = (title, ids, robux) => `<div class="trade-request-window-offer" style="padding:8px;border:1px solid #888;width:300px"><h3>${title}</h3><ul>${ids.map((i) => `<li><a href="/catalog/${i}/x">Item ${i}</a></li>`).join("")}</ul><input name="robux" value="${robux}"></div>`;
const WINDOW = shell(`<div id="content" style="width:700px;margin:20px auto">${offer("Your Offer", [1, 2], "")}${offer("Your Request", [4], "")}<button class="btn-primary-md" id="make">Make Offer</button></div>
<script>window.sent=0;document.getElementById("make").onclick=()=>{const d=document.createElement("div");d.className="modal-window";d.style.cssText="position:fixed;top:120px;left:400px;width:460px;background:#fff;color:#222;border:1px solid #888;padding:12px";
d.innerHTML='<div class="modal-body"><p>Send this trade?</p><div><button id="ok">Send</button><button>Cancel</button></div></div>';document.body.append(d);d.querySelector("#ok").onclick=()=>window.sent++;};</script>`);
const TRADES = shell(`<div id="content" style="display:flex;gap:16px;width:900px;margin:auto"><div id="list" style="width:260px"><div class="row" style="height:70px;border:1px solid #888"><span>Partner</span><span data-rx-tn="chip" data-trade="1">L -40%</span></div></div><div style="width:500px">detail</div></div>`, true);
const PROFILE = shell(`<div class="profile-platform-container" style="width:970px;margin:20px auto"><div class="user-profile-header-info"><h1>Target</h1></div></div>`);
const PLUS = shell(`<div id="content" style="width:800px;margin:20px auto"><div id="roblox-subscription-container"><h1>Roblox Plus</h1></div></div>`);
const GAME = shell(`<div id="content" style="width:800px;margin:20px auto"><div id="game-detail-meta-data" data-universe-id="4242" data-place-id="1818"></div><div class="create-server-banner-text">Private server: <span class="private-server-price">Free</span></div></div>`);
const PLAIN = shell(`<div id="content" style="width:800px;margin:20px auto">page</div>`);

const calls = []; const posts = [];
const trade = { id: 1, status: "Completed", created: "2026-03-05T12:00:00Z", offers: [
  { user: { id: 10, name: "me" }, robux: 0, userAssets: [{ id: 1, assetId: 1, name: "Item 1", recentAveragePrice: 1000, serialNumber: 7 }, { id: 2, assetId: 2, name: "Item 2", recentAveragePrice: 900 }] },
  { user: { id: 42, name: "partner", displayName: "Partner" }, robux: 0, userAssets: [{ id: 3, assetId: 4, name: "Item 4", recentAveragePrice: 500 }] } ] };
async function setup(page, dark = false) {
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, async (r) => {
    const req = r.request(), u = req.url(), m = req.method();
    if (m === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const json = (b, s = 200) => r.fulfill({ status: s, headers: cors, body: JSON.stringify(b) });
    calls.push(`${m} ${u.replace(/\?.*$/, "")}`);
    if (m === "POST") posts.push([u.replace(/^https:\/\/[a-z]+\.roblox\.com/, ""), JSON.parse(req.postData() || "null")]);
    if (/users\/authenticated$/.test(u)) return json({ id: 10, name: "me" });
    if (/trades\.roblox\.com\/v1\/trades\/1$/.test(u)) return json(trade);
    if (/trades\.roblox\.com\/v1\/trades\/Completed/.test(u)) return json({ data: [{ id: 1, user: { id: 42, name: "partner" }, created: trade.created, status: "Completed" }] });
    if (/thumbnails\.roblox\.com/.test(u)) return json({ data: [] });
    if (/can-trade-with/.test(u)) return json({ canTrade: true });
    if (/users\.roblox\.com\/v1\/users\/42$/.test(u)) return json({ id: 42, name: "partner", displayName: "Partner" });
    if (/user-transfer-limit/.test(u)) return json({ dailyLimit: 500, monthlyLimit: 2000, perTransferLimit: 300 });
    if (/initiate-transfer/.test(u)) return json({ transferRequestId: "req-1" });
    if (/process-transfer/.test(u)) return json({});
    if (/roblox-plus\/benefits/.test(u)) return json({ robuxSavedWithPlus: 1234, itemsBoughtWithPlusDiscount: 5, privateServersCreatedForFree: 2, robuxSentToFriends: 50 });
    if (/transaction-records\/v1\/users\/10\/transactions/.test(u)) return json({ data: [{ created: new Date(Date.now() - 3600e3).toISOString(), currency: { amount: -100 }, details: { senderTargetId: 10, transferRole: "Sender", transferRequestId: "a" } }] });
    if (/friend-requests\/count/.test(u)) return json({ count: 4 });
    if (/messages\/unread\/count/.test(u)) return json({ count: 2 });
    if (/test-pilot-api\/v1\/beta-programs/.test(u)) return json({ betaPrograms: [{ id: "p1", displayName: "New player", description: "Test build" }] });
    if (/test-pilot-api\/v1\/opt-in/.test(u)) return json(m === "POST" ? {} : { optIn: { programId: "" } });
    if (/groups\.roblox\.com\/v1\/users\/10\/groups\/roles/.test(u)) return json({ data: [{ group: { id: 5, name: "Mine" }, role: { rank: 255 } }] });
    if (/economy\.roblox\.com\/v1\/groups\/5\/currency/.test(u)) return json({ robux: 7000 });
    if (/transaction-records\/v1\/groups\/5/.test(u)) return json({ pendingRobux: 100 });
    if (/economy\.roblox\.com\/v1\/users\/10\/currency/.test(u)) return json({ robux: 300 });
    if (/user-settings\/settings-and-options/.test(u)) return json({ whoCanSeeMyOnlineStatus: { currentValue: "AllUsers", options: [{ option: { optionValue: "AllUsers" } }, { option: { optionValue: "Friends" } }] }, whoCanJoinMeInExperiences: { currentValue: "Friends", options: [{ option: { optionValue: "Friends" } }] } });
    if (/user-settings-api\/v1\/user-settings$/.test(u)) return json({});
    if (/cloud\/v2\/universes\/4242/.test(u)) return json({ privateServerPriceRobux: 250 });
    if (/user-profile-api/.test(u)) return json({ profileDetails: [{ userId: 10, hasRobloxSubscription: true }] });
    return json({}, 404);
  });
  await page.route("https://www.roblox.com/**", (r) => {
    const u = new URL(r.request().url()).pathname;
    const html = u === "/users/42/trade" ? WINDOW : u === "/trades" ? TRADES : u === "/users/42/profile" ? PROFILE : u === "/plus" ? PLUS : u.startsWith("/games/") ? GAME : u === "/mock" ? PLAIN : null;
    return html ? r.fulfill({ status: 200, contentType: "text/html", body: html }) : r.fulfill({ status: 404, body: "" });
  });
}
const errs = [];
const open = async (url, dark) => { const p = await ctx.newPage(); p.on("pageerror", (e) => { if (!/rbxcdn/.test(e.stack ?? "")) errs.push(e.message); }); await setup(p, dark); await p.goto("https://www.roblox.com" + url, { waitUntil: "domcontentloaded" }); return p; };
const text = (p, s) => p.evaluate((q) => document.querySelector(q)?.textContent ?? "", s);

try {
  // ── trade window: loss warning ──
  let page = await open("/users/42/trade");
  await page.waitForTimeout(1500);
  await page.click("#make");
  await page.waitForSelector(".rx-rvt-box[data-verdict]", { timeout: 8000 }).catch(() => {});
  let t = await text(page, ".rx-rvt-box");
  check("window: give 1,900 vs get 600 shows a loss warning inside Roblox's box", /looks like a loss/.test(t) && /R\$ 1,900/.test(t) && /R\$ 600/.test(t), t);
  check("window: ROXTRA pressed nothing and sent nothing", (await page.evaluate(() => window.sent)) === 0 && !posts.length, JSON.stringify(posts));
  await page.screenshot({ path: path.join(OUT, "rovalra-trade-confirm.png") });
  await page.close();

  // ── /trades: hover card + quick actions + proof ──
  page = await open("/trades", true);
  await page.waitForTimeout(1500);
  await page.hover(".row span");
  await page.waitForSelector(".rx-rvt-card", { timeout: 8000 }).catch(() => {});
  t = await text(page, ".rx-rvt-card");
  check("trades: hover card shows both sides, items and totals", /You give · R\$ 1,900/.test(t) && /You get · R\$ 600/.test(t) && /Item 4/.test(t), t);
  const links = await page.evaluate(() => [...document.querySelectorAll(".rx-rvt-card .rx-rvt-acts a")].map((a) => a.getAttribute("href")));
  check("trades: quick actions are profile / new trade / Rolimons only", JSON.stringify(links) === JSON.stringify(["/users/42/profile", "/users/42/trade", "https://www.rolimons.com/player/42"]) && !/accept|decline/i.test(t), JSON.stringify(links));
  await page.screenshot({ path: path.join(OUT, "rovalra-trade-hover-dark.png") });
  const box = await page.locator(".rx-rvt-card .rx-rvt-proof").boundingBox();
  await page.mouse.move(box.x + 5, box.y + 5, { steps: 4 });
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }).catch(() => null), page.click(".rx-rvt-card .rx-rvt-proof")]);
  const file = dl && path.join(OUT, "rovalra-trade-proof.png"); if (dl) await dl.saveAs(file);
  check("trades: Save proof picture downloads roxtra-trade-1.png", !!dl && dl.suggestedFilename() === "roxtra-trade-1.png" && fs.statSync(file).size > 5000);
  check("trades: only reads", !posts.some((p) => /trades/.test(p[0])), JSON.stringify(posts));
  await page.close();

  // ── profile: defaults show Send Trade only ──
  posts.length = 0;
  page = await open("/users/42/profile");
  await page.waitForSelector(".rx-rvbtns button", { timeout: 10000 }).catch(() => {});
  let b = await page.evaluate(() => [...document.querySelectorAll(".rx-rvbtns button")].map((x) => x.textContent));
  check("profile defaults: Send Trade only (Send Robux off)", JSON.stringify(b) === '["Send Trade"]', JSON.stringify(b));
  await page.close();
  await setSettings({ "plus.sendRobux": true });
  page = await open("/users/42/profile");
  await page.waitForSelector("[data-rx=robux]", { timeout: 10000 }).catch(() => {});
  await page.click("[data-rx=robux]");
  await page.waitForSelector("#rx-rvp input", { timeout: 8000 });
  await page.fill("#rx-rvp input", "500"); await page.click("#rx-rvp .rx-go");
  check("robux: over Roblox's per-transfer limit is refused in the box", /1 to 300/.test(await text(page, "#rx-rvp .rx-bad")));
  await page.fill("#rx-rvp input", "25"); await page.click("#rx-rvp .rx-go");
  await page.waitForSelector("#rx-confirm", { timeout: 5000 });
  t = await text(page, "#rx-confirm");
  check("robux: confirm names the amount and the recipient", /Send R\$ 25\?/.test(t) && /Partner \(@partner\)/.test(t), t);
  await page.screenshot({ path: path.join(OUT, "rovalra-trade-robux-confirm.png") });
  await page.evaluate(() => document.querySelector("#rx-confirm .rx-cf-yes").click()); await page.waitForTimeout(300);
  check("robux: a scripted click confirms nothing", !posts.some((p) => /transfer/.test(p[0])), JSON.stringify(posts));
  await page.click("#rx-confirm .rx-cf-no"); await page.waitForTimeout(400);
  check("robux: Cancel sends nothing", !posts.some((p) => /transfer/.test(p[0])), JSON.stringify(posts));
  await page.click("[data-rx=robux]"); await page.waitForSelector("#rx-rvp input"); await page.fill("#rx-rvp input", "25"); await page.click("#rx-rvp .rx-go");
  await page.waitForSelector("#rx-confirm"); await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForSelector("#rx-rvp-toast", { timeout: 8000 }).catch(() => {});
  const tr = posts.filter((p) => /transfer/.test(p[0]));
  check("robux: confirmed send = initiate then process with 25", tr.length === 2 && tr[0][1].recipientId === 42 && /process-transfer\/req-1/.test(tr[1][0]) && tr[1][1].robuxAmount === 25 && /Sent R\$ 25/.test(await text(page, "#rx-rvp-toast")), JSON.stringify(tr));
  await page.close();

  // ── /plus ──
  page = await open("/plus");
  await page.waitForSelector("[data-rx=limits] .rx-c", { timeout: 15000 }).catch(() => {});
  t = await text(page, "#roblox-subscription-container");
  check("plus: savings and limits (400 of 500 left today)", /saved 1,234 Robux/.test(t) && /Left todayR\$ 400/.test(t) && /Sent in the last 30 daysR\$ 100/.test(t), t);
  await page.screenshot({ path: path.join(OUT, "rovalra-trade-plus.png") });
  await page.close();

  // ── game: private server price ──
  page = await open("/games/1818/Mock");
  await page.waitForSelector(".rx-ps-orig", { timeout: 10000 }).catch(() => {});
  t = await page.evaluate(() => document.querySelector(".rx-ps-orig")?.title ?? "");
  check("game: free private server shows the original price", /R\$ 250/.test(t), t);
  await page.close();

  // ── top bar: off by default ──
  calls.length = 0; posts.length = 0;
  page = await open("/mock"); await page.waitForTimeout(2000);
  check("top bar off: nothing added, nothing asked", (await page.evaluate(() => document.querySelectorAll(".rx-nv").length)) === 0 && !calls.some((c) => /friend-requests|unread|test-pilot|groups/.test(c)), calls.join("\n"));
  await page.close();
  await setSettings({ "bar.friendsButton": true, "bar.messagesButton": true, "bar.privacy": true, "bar.betaPrograms": true, "bar.groupFunds": true, "bar.ageTheme": "kids", "bar.ageBadge": "text", "bar.ageBadgeText": "hello" });
  page = await open("/mock", true);
  await page.waitForSelector(".rx-nv .rx-gx-funds", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  let R = await page.evaluate(() => ({ keys: [...document.querySelectorAll(".rx-nv")].map((l) => l.dataset.rxNv), counts: [...document.querySelectorAll(".rx-nv-n")].map((n) => n.textContent), funds: document.querySelector(".rx-nv .rx-gx-funds")?.textContent, badge: document.querySelector(".rbx-age-badge").textContent, cls: document.body.className, search: document.querySelector(".rbx-navbar-right-search").nextElementSibling?.dataset.rxNv }));
  check("top bar: five buttons after search, counts, funds total", R.keys.length === 5 && R.counts.join() === "4,2" && R.funds === "R$ 7,000" && R.search === "friendsButton", JSON.stringify(R));
  check("age: custom badge text and Kids theme class", R.badge === "hello" && /age-kids-theme/.test(R.cls), JSON.stringify(R));
  check("top bar: beta programs not asked before a click", !calls.some((c) => /test-pilot/.test(c)));
  await page.click('.rx-nv[data-rx-nv=groupFunds] button'); await page.waitForSelector("#rx-nv-panel .rx-nv-row", { timeout: 8000 });
  t = await text(page, "#rx-nv-panel");
  check("funds panel: each community and the combined total", /Mine/.test(t) && /R\$ 7,300/.test(t), t);
  await page.screenshot({ path: path.join(OUT, "rovalra-trade-funds-dark.png") });
  await page.click('.rx-nv[data-rx-nv=betaPrograms] button'); await page.waitForSelector("#rx-nv-panel [data-program] button", { timeout: 8000 });
  await page.click("#rx-nv-panel [data-program] button"); await page.waitForSelector("#rx-confirm");
  await page.click("#rx-confirm .rx-cf-no"); await page.waitForTimeout(300);
  check("beta: Join asks first and Cancel changes nothing", !posts.some((p) => /opt-in/.test(p[0])), JSON.stringify(posts));
  await page.click("#rx-nv-panel [data-program] button"); await page.waitForSelector("#rx-confirm"); await page.click("#rx-confirm .rx-cf-yes"); await page.waitForTimeout(800);
  check("beta: confirmed Join posts the program id", posts.some((p) => /opt-in/.test(p[0]) && p[1].programId === "p1"), JSON.stringify(posts));
  await page.click('.rx-nv[data-rx-nv=privacy] button'); await page.click("#rx-nv-panel button.rx-hm-btn >> text=Who sees me online");
  await page.click("#rx-nv-panel .rx-hm-opts button >> text=Friends"); await page.waitForSelector("#rx-nv-panel .rx-hm-confirm");
  check("privacy: choosing an option only shows the confirm", !posts.some((p) => /user-settings/.test(p[0])), JSON.stringify(posts));
  await page.click("#rx-nv-panel button.rx-hm-danger"); await page.waitForTimeout(800);
  check("privacy: confirm saves the one setting", posts.some((p) => /user-settings$/.test(p[0]) && p[1].whoCanSeeMyOnlineStatus === "Friends"), JSON.stringify(posts));
  await page.screenshot({ path: path.join(OUT, "rovalra-trade-topbar-dark.png") });
  await page.close();

  // ── remove all Plus adverts ──
  await setSettings({ "hide.plusAds": true });
  page = await open("/mock");
  await page.evaluate(() => document.querySelector("#content").insertAdjacentHTML("beforeend", '<div class="subscribe-upsell-container subscribe-upsell-banner">ad</div>'));
  await page.waitForTimeout(800);
  check("plus adverts: subscribe banner hidden", (await page.evaluate(() => getComputedStyle(document.querySelector(".subscribe-upsell-banner")).display)) === "none");
  await page.close();
  check("no page errors", !errs.length, errs.join("\n"));
} catch (e) { check("run", false, e.stack); }
await ctx.close();
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
