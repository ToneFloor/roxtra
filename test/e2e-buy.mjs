// Purchase and visibility helpers (catalog-buying: buy/balance, cards/paid, missing/).
// Phase A: LIVE roblox.com, logged out: paid-access badge on /charts, hidden item /catalog/1028604, restricted experience /games/134080000.
// Phase B: MOCK ONLY: the purchase dialog (needs a login to open for real), Plus lines, laziness/batching of the card lookup, a hidden bundle,
//          a moderated (Blocked) thumbnail, a restricted experience with no public record, settings switches. Nothing is ever confirmed or bought.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-buy.mjs   (SHOTS=<dir> for screenshots)
import { addCss, launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, partsOf } from "./catalog-buying/world.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-buy-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-expose-headers": "x-csrf-token", "content-type": "application/json" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const errs = [];
const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const html = (route, body, status = 200) => route.fulfill({ status, contentType: "text/html", body });
const num = (s) => Number(String(s).replace(/[^\d]/g, ""));

const part = partsOf(results); // one part that stops does not end the others
const go = async (p, url) => { for (let i = 0; ; i++) try { return await p.goto(url, { waitUntil: "domcontentloaded" }); } catch (e) { if (i >= 4) throw e; await new Promise((r) => setTimeout(r, 8000)); } }; // the network here drops the odd connection
try {
  await closeWelcome(ctx);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { if (/chrome-extension:/.test(e.stack || "")) errs.push(e.message); });

  // ── Phase A: live, logged out ───────────────────────────────────────────────
  let universe, paidPrice, OWNED, reqs, playReqs, t; // shared by the parts below
  await part("live charts", async () => {
  // A1 paid-access badge on the live charts page. The expected prices come from an independent fetch of the same public API.
  const gamesReqs = [];
  page.on("request", (r) => { if (/games\.roblox\.com\/v1\/games\?universeIds=/.test(r.url())) gamesReqs.push(r.url()); });
  await go(page, "https://www.roblox.com/charts");
  await page.waitForSelector("a.game-card-link", { state: "attached", timeout: 30000 });
  await page.waitForTimeout(2500);
  const total = await page.$$eval("a.game-card-link", (a) => a.length);
  const ours = () => gamesReqs.filter((u) => /universeIds=(\d+,)*\d+$/.test(u));
  const firstIds = ours().flatMap((u) => u.split("universeIds=")[1].split(","));
  check("live charts: card lookup is lazy (only cards near the viewport are asked about) and within the 50-id limit", total > 100 && firstIds.length > 0 && firstIds.length < total / 2 && ours().every((u) => u.split("universeIds=")[1].split(",").length <= 50), `cards=${total} asked=${firstIds.length} requests=${ours().length}`);
  const ids = await page.$$eval("a.game-card-link", (a) => [...new Set(a.map((x) => x.id))]);
  const truth = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const r = await ctx.request.get("https://games.roblox.com/v1/games?universeIds=" + ids.slice(i, i + 50).join(",")).catch(() => null);
    if (r?.ok()) for (const g of (await r.json()).data) if (g.price > 0) truth.set(String(g.id), g.price);
  }
  console.log("    paid universes among this page's cards (independent API read):", JSON.stringify([...truth]));
  // Charts rows slide sideways and paid cards sit far to the right. To bring one into view like a user scrolling the row, let the rows wrap (test-only CSS), then scroll to a paid card.
  await page.evaluate(addCss, ".horizontal-scroller,.horizontal-scroll-window,.horizontally-scrollable{width:auto!important;max-width:1100px!important;height:auto!important} ul.game-cards{display:flex!important;flex-wrap:wrap!important;max-width:1100px!important;width:1100px!important}");
  await page.waitForTimeout(500);
  const pick = await page.evaluate((paid) => {
    for (const id of paid) for (const a of document.querySelectorAll(`a.game-card-link[id="${id}"]`)) {
      const r = a.getBoundingClientRect();
      if (r.left >= 0 && r.right < innerWidth - 20) { a.setAttribute("data-rx-test", "1"); a.scrollIntoView({ block: "center" }); return id; }
    }
    return null;
  }, [...truth.keys()]);
  if (!pick) { check("live charts: a paid-access card inside the page width exists to test (SKIPPED: none right now; mock covers it)", true); }
  else {
    const sel = 'a.game-card-link[data-rx-test="1"] .rx-paid';
    await page.waitForSelector(sel, { timeout: 20000 }).catch(() => {});
    const got = await page.$eval(sel, (e) => e.textContent).catch(() => null);
    check("live charts: the paid-access card shows its real Robux price (matches the API)", got === `R$ ${truth.get(pick).toLocaleString("en-US")}`, `${got} vs ${truth.get(pick)}`);
    await page.waitForTimeout(800);
    const badged = await page.$$eval(".rx-paid", (e) => e.length);
    check("live charts: only paid cards are badged (badges <= paid cards on the page)", badged >= 1 && badged <= [...truth.keys()].length * 3, `${badged} badges, ${truth.size} paid universes`);
    const bad = await page.$$eval(".rx-paid", (els) => els.map((e) => e.closest("a.game-card-link").id));
    check("live charts: every badge sits on a paid universe", bad.every((i) => truth.has(i)), bad.join(","));
    await page.locator('a.game-card-link[data-rx-test="1"]').locator("xpath=ancestor::li[1]").screenshot({ path: path.join(OUT, "buy-live-paid-card.png") });
    await page.screenshot({ path: path.join(OUT, "buy-live-charts.png") });
  }

  });
  await part("live hidden item", async () => {
  // A2 hidden item (HTTP 404 + Roblox error page), then a normal item
  const itemReqs = [];
  page.on("request", (r) => { if (/economy\.roblox\.com\/v2\/assets\/\d+\/details/.test(r.url())) itemReqs.push(r.url()); });
  await go(page, "https://www.roblox.com/catalog/1028604");
  await page.waitForSelector("#rx-hidden", { timeout: 30000 });
  const hid = await page.$eval("#rx-hidden", (e) => e.innerText.replace(/\s+/g, " "));
  check("live hidden item 1028604: card shows name, creator, type, created and updated", /BaseballCap/.test(hid) && /Creator\s*@Roblox/.test(hid) && /Type\s*Mesh/.test(hid) && /Created\s*May 30, 2007/.test(hid) && /Updated\s*May 30, 2007/.test(hid), hid);
  check("live hidden item: price line says Not for sale (never claims a sale)", /Price\s*Not for sale/.test(hid));
  check("live hidden item: Roblox's own 'Page Not found' stays in place above the card", await page.$eval("#rx-hidden", (c) => { const p = c.previousElementSibling; return !!p && /404|Page Not found/i.test(p.textContent || ""); }));
  const hasImg = await page.$("#rx-hidden img.rx-thumb");
  check("live hidden item: thumbnail shown (state Completed)", !!hasImg);
  await page.locator("#rx-hidden").scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, "buy-live-hidden.png") });
  await setSettings({ "item.updatedSales": false, "item.assetTools": false }); // those rows read the same address on purpose; this check is about the hidden-item card
  itemReqs.length = 0;
  await go(page, "https://www.roblox.com/catalog/1028606");
  await page.waitForSelector(".price-row-container, #item-container", { timeout: 30000 }); await page.waitForTimeout(3500);
  check("live normal item (HTTP 200): no hidden card and no economy details request from us", (await page.locator("#rx-hidden").count()) === 0 && itemReqs.length === 0, itemReqs.join(","));

  });
  await part("live restricted experience", async () => {
  // A3 restricted experience (unrated: server renders the unavailable shell)
  // What to expect comes from the place's public record, read here without ROXTRA. Roblox has no page for this one any more? CLOSED_GAME=<place id of a closed game>
  const CLOSED = process.env.CLOSED_GAME ?? "134080001";
  const seen = []; const look = (r) => { if (/roblox\.com\/(v1\/games|v2\/assets|universes)/.test(r.url())) seen.push(`${r.status()} ${r.url().slice(0, 110)}`); }; page.on("response", look);
  const got = await go(page, `https://www.roblox.com/games/${CLOSED}`);
  await page.waitForSelector("#rx-restricted", { timeout: 30000 }).catch(async () => { // say what Roblox sent: its page, or our card?
    if (got?.status() === 404 || /request-error/.test(page.url())) throw new Error(`Roblox has no page for place ${CLOSED} any more, so there is nothing for our card to stand on. Run again with CLOSED_GAME=<place id of a closed game>`);
    throw new Error("No restricted card: " + JSON.stringify({ http: got?.status(), url: page.url(), page: await page.evaluate(() => { const c = document.querySelector("#game-details-unavailable-container"), m = document.querySelector("#game-detail-meta-data"), b = c?.getBoundingClientRect(); return { title: document.title, shell: c ? [getComputedStyle(c).display, b.width, b.height, b.top] : null, meta: m ? { ...m.dataset } : null, card: !!document.querySelector("#rx-restricted"), text: document.querySelector("#content")?.innerText.slice(0, 160) }; }), seen }));
  }).finally(() => page.off("response", look));
  const rs = await page.$eval("#rx-restricted", (e) => e.innerText.replace(/\s+/g, " "));
  const rec = await (await ctx.request.get(`https://economy.roblox.com/v2/assets/${CLOSED}/details`)).json();
  check(`live restricted experience ${CLOSED}: name, creator and a status, as in the place's public record, never the redacted one`, rs.includes(rec.Name.replace(/\s+/g, " ").trim()) && rs.includes(rec.Creator.Name) && /Status\s*\S/.test(rs) && /Universe ID\s*\d/.test(rs) && !/\[TITLE UNAVAILABLE\]|\[UNKNOWN\]/.test(rs), rs);
  check("live restricted experience: Roblox's own 'Content not accessible' message stays", /Content not accessible/.test(await page.textContent("#game-details-unavailable-container")));
  await page.screenshot({ path: path.join(OUT, "buy-live-restricted.png"), clip: { x: 0, y: 40, width: 1280, height: 700 } });
  });
  await part("live normal experience", async () => {
  await go(page, "https://www.roblox.com/games/1818/Crossroads");
  await page.waitForSelector("#game-detail-meta-data", { state: "attached", timeout: 30000 }); await page.waitForTimeout(4000);
  check("live normal experience: no restricted card", (await page.locator("#rx-restricted").count()) === 0);

  });
  // ── Phase B: MOCK ONLY ──────────────────────────────────────────────────────
  const leaks = [];
  const mp = await ctx.newPage();
  mp.on("pageerror", (e) => { if (/chrome-extension:/.test(e.stack || "")) errs.push(e.message); });
  mp.on("console", (m) => { if (m.type() === "error" && /Uncaught|chrome-extension:|rx-/.test(m.text() + (m.location().url || ""))) console.log("   [page console.error]", m.text().slice(0, 200)); });
  await mp.addInitScript(() => {
    const add = () => { if (!document.head) return false; const m = document.createElement("meta"); m.name = "user-data"; m.setAttribute("data-userid", "10"); document.head.append(m); return true; };
    if (!add()) { const o = new MutationObserver(() => { if (add()) o.disconnect(); }); o.observe(document, { childList: true, subtree: true }); }
  });
  const calls = { currency: 0, profiles: 0, purchase: 0 }; let balance = 1250; let hasPlusFlag = false;
  await mp.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => { leaks.push(r.request().url()); r.abort(); });
  await mp.route(/economy\.roblox\.com\/v1\/users\/10\/currency/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); calls.currency++; json(r, { robux: balance }); });
  await mp.route(/apis\.roblox\.com\/user-profile-api\/v1\/user\/profiles\/get-profiles/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); calls.profiles++; json(r, { profileDetails: [{ userId: 10, hasRobloxSubscription: hasPlusFlag }] }); });
  await mp.route(/\/purchase/i, (r) => { calls.purchase++; r.abort(); });

  await part("purchase dialog", async () => {
  // B1 purchase dialog. A made-up copy of Roblox's dialog (unverified against a real logged-in one).
  const dlgHtml = (s) => `<div class="unified-purchase-dialog-content" role="dialog" style="position:fixed;top:120px;left:380px;width:520px;padding:22px;background:#fff;border:1px solid #bbb;border-radius:12px;font:14px sans-serif">
    <div id="rbx-unified-purchase-heading" style="display:flex;justify-content:space-between"><span class="text-heading-medium" style="font-size:20px;font-weight:700">Buy Item</span><span><span class="icon-robux-16x16"></span> <span class="text-robux">${s.heading}</span></span></div>
    <div style="display:flex;gap:16px;margin-top:16px"><div class="unified-modal-thumbnail-container" style="width:110px;height:110px;background:#ddd"></div>
    <div class="min-w-0 flex flex-col gap-small"><div class="item-name" style="font-weight:700">Mock Game Pass</div><div class="item-price-container">${s.strike ? `<span style="text-decoration:line-through;opacity:.6"><span class="text-robux">${s.strike}</span></span> ` : ""}${s.plusMark ? '<span class="icon-regular-roblox-plus"></span> ' : ""}<span class="icon-robux-16x16"></span> <span class="text-robux" id="mock-price">${s.price}</span></div>${s.extra ?? ""}</div></div>
    <div style="margin-top:24px;text-align:right"><button data-testid="purchase-confirm-button" onclick="window.__confirmed=(window.__confirmed||0)+1" style="padding:8px 18px">Buy</button></div></div>`;
  const pageHtml = `<!doctype html><html><head><title>Mock pass</title></head><body class="light-theme"><div class="price-row-container"><div class="item-info-row-container"><div class="text-label">${"Price"}</div><div class="price-info"><span class="text-robux-lg">250</span><button class="PurchaseButton" data-product-id="7">Buy</button> <button id="cart">Add to Cart</button> <a id="rep" href="#">Report</a></div></div></div>
  <script>window.__scn={heading:"1,000",price:"250"};document.addEventListener("click",function(e){var b=e.target.closest(".PurchaseButton");if(!b)return;var s=window.__scn;document.querySelectorAll(".unified-purchase-dialog-content").forEach(function(d){d.remove()});setTimeout(function(){var h=document.createElement("div");h.innerHTML=window.__dlg(s);var d=h.firstElementChild;if(s.late){var p=d.querySelector("#mock-price");p.textContent="";}document.body.append(d);if(s.late)setTimeout(function(){d.querySelector("#mock-price").textContent=s.price;},s.late);if(s.change)setTimeout(function(){d.querySelector("#mock-price").textContent=s.change;},s.changeAt||900);},s.open||200);});</script></body></html>`;
  await mp.route("https://www.roblox.com/game-pass/555/Mock-Pass", (r) => html(r, pageHtml.replace("</head>", `<script>window.__dlg=${dlgHtml.toString()};</script></head>`)));
  const open = async (scn, opts = {}) => {
    await mp.goto("https://www.roblox.com/game-pass/555/Mock-Pass", { waitUntil: "domcontentloaded" });
    await mp.waitForSelector(".PurchaseButton");
    await mp.evaluate((s) => { window.__scn = s; }, scn);
    await mp.click(opts.target ?? ".PurchaseButton");
    if (opts.expectNone) { await mp.waitForTimeout(2200); return null; }
    await mp.waitForSelector(".rx-after", { timeout: 9000 }).catch(() => {});
    return mp.$eval(".rx-after", (e) => ({ text: e.innerText.replace(/\s+/g, " "), warn: e.classList.contains("rx-warn"), color: getComputedStyle(e.querySelector(".rx-after-main")).color, neg: (() => { const p = document.createElement("span"); p.style.color = "var(--rx-neg)"; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; })() })).catch(() => null);
  };
  await setSettings({ "plus.showFor": "member", "plus.tier": "auto" });

  let r = await open({ heading: "1,000", price: "250" });
  check("MOCK dialog: 'Balance after: R$ 750' (heading balance 1,000 - price 250)", r?.text === "Balance after: R$ 750" && !r.warn, JSON.stringify(r));
  check("MOCK dialog: exact heading balance needs no economy request", calls.currency === 0, `currency calls=${calls.currency}`);
  await mp.screenshot({ path: path.join(OUT, "buy-dialog-after.png"), clip: { x: 330, y: 100, width: 640, height: 330 } });

  calls.currency = 0; balance = 1250;
  r = await open({ heading: "1.2K", price: "250" });
  check("MOCK abbreviated heading (1.2K): balance read from economy currency API -> R$ 1,000", r?.text === "Balance after: R$ 1,000" && calls.currency === 1, JSON.stringify(r) + ` calls=${calls.currency}`);

  r = await open({ heading: "100", price: "250" });
  check("MOCK price above balance: red warning with the shortfall", r?.warn === true && r.text === "Not enough Robux: R$ 150 short (balance R$ 100)" && r.color === r.neg, JSON.stringify(r));
  await mp.screenshot({ path: path.join(OUT, "buy-dialog-short.png"), clip: { x: 330, y: 100, width: 640, height: 330 } });

  r = await open({ heading: "250", price: "250" });
  check("MOCK exactly enough Robux: R$ 0 left, no warning", r?.text === "Balance after: R$ 0" && !r.warn, JSON.stringify(r));

  r = await open({ heading: "1,000", price: "250", open: 6000, late: 900 });
  check("MOCK a dialog 6 s after the press, its price 900 ms later: still decorated", r?.text === "Balance after: R$ 750", JSON.stringify(r));
  r = await open({ heading: "1,000", price: "250", change: "225", changeAt: 1200 });
  await mp.waitForFunction(() => /R\$ 775/.test(document.querySelector(".rx-after")?.textContent ?? ""), null, { timeout: 6000 }).catch(() => {});
  check("MOCK price changes while the dialog is open (250 -> 225): line updates to R$ 775", /R\$ 775/.test(await mp.$eval(".rx-after", (e) => e.textContent)), await mp.$eval(".rx-after", (e) => e.textContent));
  check("MOCK exactly one line (no duplicates after the update)", (await mp.locator(".rx-after").count()) === 1);

  r = await open({ heading: "1,000", price: "250", strike: "300" });
  check("MOCK struck-through original price is not mistaken for the price", r?.text === "Balance after: R$ 750", JSON.stringify(r));

  await open({ heading: "1,000", price: "250" }, { target: "#cart", expectNone: true });
  check("MOCK clicking 'Add to Cart' (not a buy button) adds nothing", (await mp.locator(".rx-after").count()) === 0);
  await open({ heading: "1,000", price: "250" }, { target: "#rep", expectNone: true });
  check("MOCK clicking an unrelated link adds nothing", (await mp.locator(".rx-after").count()) === 0);

  // Plus
  calls.profiles = 0; await mp.evaluate(() => sessionStorage.clear());
  await setSettings({ "plus.tier": "10", "plus.showFor": "always", "buy.plusPrice": true });
  r = await open({ heading: "1,000", price: "250" });
  check("MOCK without Plus, set to Always, 10%: 'R$ 225 with Plus' and the balance with it (R$ 775)", /R\$ 225 with Plus \(10% off\), balance after: R\$ 775/.test(r?.text ?? "") && /Balance after: R\$ 750/.test(r.text), JSON.stringify(r));
  await mp.screenshot({ path: path.join(OUT, "buy-dialog-plus.png"), clip: { x: 330, y: 100, width: 640, height: 330 } });
  check("MOCK Plus flag looked up once", calls.profiles === 1, `profiles=${calls.profiles}`);
  r = await open({ heading: "1,000", price: "250", plusMark: true });
  check("MOCK dialog already shows a Plus discount: no second discount line", r?.text === "Balance after: R$ 750", JSON.stringify(r));
  r = await open({ heading: "1,000", price: "250", extra: '<div>Sold by reseller</div>' });
  check("MOCK resale dialog: no Plus line (resale is not discounted)", r?.text === "Balance after: R$ 750", JSON.stringify(r));
  await setSettings({ "plus.tier": "20" });
  r = await open({ heading: "100", price: "250" });
  check("MOCK tier 20%, cannot afford either way: short at full price and with Plus (R$ 200)", /Not enough Robux: R\$ 150 short/.test(r?.text ?? "") && /R\$ 200 with Plus \(20% off\), still R\$ 100 short/.test(r.text), JSON.stringify(r));
  await setSettings({ "plus.tier": "10", "buy.plusPrice": false });
  r = await open({ heading: "1,000", price: "250" });
  check("MOCK buy.plusPrice off: balance line only", r?.text === "Balance after: R$ 750", JSON.stringify(r));
  hasPlusFlag = true; await mp.evaluate(() => sessionStorage.clear()); await setSettings({ "buy.plusPrice": true });
  r = await open({ heading: "1,000", price: "250" });
  check("MOCK a member: the dialog's price has the discount already, balance line only", r?.text === "Balance after: R$ 750", JSON.stringify(r));

  await setSettings({ "buy.balanceAfter": false });
  r = await open({ heading: "1,000", price: "250" }, { expectNone: true });
  check("MOCK setting off: nothing added, no requests", (await mp.locator(".rx-after").count()) === 0);
  await setSettings({ "buy.balanceAfter": true });
  const confirmed = await mp.evaluate(() => window.__confirmed ?? 0);
  check("NEVER confirms: Confirm button never clicked, no purchase request made", confirmed === 0 && calls.purchase === 0, `confirmed=${confirmed} purchase=${calls.purchase}`);

  });
  await part("paid tags", async () => {
  // B2 card lookups on a synthetic /charts: laziness, 50-id batches, owned, cache, failure
  universe = (i) => 1000 + i; paidPrice = (i) => (i % 7 === 0 ? 100 + i : null); OWNED = 14;
  const cardHtml = (i) => `<li class="list-item game-card game-tile" style="height:230px"><div class="game-card-container" data-testid="game-tile"><a class="game-card-link" id="${universe(i)}" href="https://www.roblox.com/games/${9000 + i}/g${i}?universeId=${universe(i)}"><div class="game-card-thumb-container" style="width:150px;height:150px;background:#ccd"><span class="thumbnail-2d-container game-card-thumb"></span></div><div class="game-card-name">${i === 7 ? "Robux Tycoon" : `Game ${i}`}</div></a></div></li>`;
  await mp.route("https://www.roblox.com/charts", (r) => html(r, `<!doctype html><html><head><title>Charts</title></head><body class="light-theme"><ul class="hlist games game-cards game-tile-list" style="list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(8,170px)">${Array.from({ length: 160 }, (_, i) => cardHtml(i)).join("")}</ul></body></html>`));
  reqs = []; playReqs = []; let failNext = false;
  await mp.route(/games\.roblox\.com\/v1\/games\?universeIds=/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const ids = r.request().url().split("universeIds=")[1].split(",").map(Number); reqs.push(ids);
    if (failNext) { failNext = false; return json(r, { errors: [] }, 429, { "retry-after": "1" }); }
    if (ids.length > 50) return json(r, { errors: [{ code: 9 }] }, 400);
    json(r, { data: ids.map((id) => ({ id, name: "G" + (id - 1000), price: paidPrice(id - 1000) })) });
  });
  await mp.route(/games\.roblox\.com\/v1\/games\/multiget-playability-status/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const ids = r.request().url().split("universeIds=")[1].split(",").map(Number); playReqs.push(ids);
    json(r, ids.map((id) => ({ universeId: id, isPlayable: id === universe(OWNED), playabilityStatus: id === universe(OWNED) ? "Playable" : "PurchaseRequired" })));
  });
  await setSettings({ "games.paidPrice": true });
  await mp.evaluate(() => sessionStorage.clear());
  await mp.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  await mp.waitForSelector(".rx-paid", { timeout: 15000 }); await mp.waitForTimeout(700);
  const asked1 = reqs.flat();
  check("MOCK charts: only cards near the viewport are looked up (not all 160)", asked1.length > 0 && asked1.length < 60, `asked=${asked1.length} in ${reqs.length} request(s)`);
  const badges1 = await mp.$$eval(".game-card-link", (a) => a.map((x) => ({ id: Number(x.id), t: x.querySelector(".rx-paid")?.textContent ?? null })).filter((x) => x.t));
  check("MOCK charts: badge = 'R$ price' on exactly the paid cards in view (0 and 7 here), none elsewhere", badges1.length > 0 && badges1.every((b) => b.t === `R$ ${paidPrice(b.id - 1000)}` ), JSON.stringify(badges1));
  check("MOCK charts: a paid game with 'Robux' in its name still gets its badge", badges1.some((b) => b.id === universe(7)));
  check("MOCK charts: playability checked only for the paid ids", playReqs.flat().every((id) => paidPrice(id - 1000) !== null) && playReqs.length >= 1);
  await mp.screenshot({ path: path.join(OUT, "buy-charts-mock.png"), clip: { x: 0, y: 0, width: 1280, height: 520 } });
  // scroll to the owned card (paid but playable) and further
  await mp.evaluate((id) => document.getElementById(String(id)).scrollIntoView({ block: "center" }), universe(OWNED));
  await mp.waitForTimeout(1500);
  check("MOCK charts: a paid experience the viewer can already play gets no badge", (await mp.locator(`a.game-card-link[id="${universe(OWNED)}"] .rx-paid`).count()) === 0 && playReqs.flat().includes(universe(OWNED)));
  const before = reqs.flat().length;
  await mp.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await mp.waitForTimeout(1800);
  const all = reqs.flat();
  check("MOCK charts: scrolling far looks up the newly visible cards; every request <= 50 ids; no id asked twice", all.length > before && reqs.every((q) => q.length <= 50) && new Set(all).size === all.length, `total asked=${all.length} unique=${new Set(all).size} requests=${reqs.length}`);
  const lastCard = 159; check("MOCK charts: a far card (index 154 is paid) got its badge", (await mp.$eval(`a.game-card-link[id="${universe(154)}"] .rx-paid`, (e) => e.textContent).catch(() => null)) === `R$ ${paidPrice(154)}`);
  // reload: the tab-session cache answers, no new request for ids already known
  reqs.length = 0; playReqs.length = 0;
  await mp.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  await mp.waitForSelector(".rx-paid", { timeout: 15000 }); await mp.waitForTimeout(800);
  check("MOCK charts: after a reload the session cache answers (no new lookup for known ids), badges still shown", reqs.length === 0 && playReqs.length === 0 && (await mp.locator(".rx-paid").count()) > 0, `reqs=${reqs.length}`);
  // Count title scans in the content script's isolated world on recycled, cached cards.
  const cdp = await ctx.newCDPSession(mp);
  let contextId;
  cdp.on("Runtime.executionContextCreated", ({ context }) => {
    if (context.origin === "chrome-extension://" + new URL(sw.url()).host) contextId = context.id;
  });
  await cdp.send("Runtime.enable");
  if (!contextId) throw new Error("Missing extension context");
  const recycle = async () => {
    const links = [...document.querySelectorAll("a.game-card-link")].slice(0, 3);
    const scans = [0, 0, 0];
    links.forEach((link, i) => {
      const card = link.parentElement;
      const query = card.querySelectorAll.bind(card);
      card.querySelectorAll = (sel) => { if (sel.includes(".game-card-name")) scans[i]++; return query(sel); };
      link.id = String([1001, 1000, 1007][i]);
      link.href = "/games/1?universeId=" + link.id;
    });
    links[2].append("R$ 107");
    window.dispatchEvent(new Event("scroll"));
    await new Promise(resolve => setTimeout(resolve, 750));
    return { scans, badges: links.map(a => a.querySelector(".rx-paid")?.textContent ?? null) };
  };
  const { result } = await cdp.send("Runtime.evaluate", { contextId, expression: `(${recycle})()`, awaitPromise: true, returnByValue: true });
  await cdp.detach();
  check("MOCK charts: skip cached free scans, check paid and native prices once", JSON.stringify(result.value) === JSON.stringify({ scans: [0, 1, 1], badges: [null, "R$ 100", null] }) && !reqs.length && !playReqs.length, JSON.stringify(result.value));
  // failure
  await mp.evaluate(() => sessionStorage.clear()); reqs.length = 0; failNext = true;
  await mp.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  await mp.waitForSelector(".rx-paid", { timeout: 15000 }).catch(() => {});
  await mp.evaluate(() => window.scrollBy(0, 50)); await mp.waitForTimeout(800);
  const after = reqs.slice(1).flat(); // the first request is refused. More than 50 cards can be near: then one for the other cards comes too, before or after the second try
  check("MOCK charts: HTTP 429 -> asked once more after the wait, then the badges come", (await mp.locator(".rx-paid").count()) > 0 && reqs[0]?.every((id) => after.includes(id)) && new Set(after).size === after.length, `reqs=${JSON.stringify(reqs)}`);
  await setSettings({ "games.paidPrice": false }); await mp.evaluate(() => sessionStorage.clear()); reqs.length = 0;
  await mp.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  await mp.waitForSelector("a.game-card-link"); await mp.waitForTimeout(1500);
  check("MOCK charts: setting off -> no lookup, no badge", reqs.length === 0 && (await mp.locator(".rx-paid").count()) === 0);
  await setSettings({ "games.paidPrice": true });

  });
  await part("SDUI tiles", async () => {
  // B2b logged-in SDUI tiles (markup from docs/port/specs/live-selectors.md: no a.game-card-link at all)
  const tileHtml = (i) => `<div id="collection-carousel-item" style="height:240px"><div class="height-full"><div class="sdui-game-tile sdui-game-tile-wrapper" style="width:170px"><a class="sdui-game-tile-primary" href="https://www.roblox.com/games/${9000 + i}/g${i}?appliedFilters=x&placeId=${9000 + i}&universeId=${universe(i)}&position=${i}&sortPos=1&isAd=false" style="display:block"><div data-testid="sdui-tile-image-container" style="width:150px;height:150px;background:#cdd"><span class="thumbnail-2d-container"><img alt="" width="150" height="150" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></span></div><div data-sdui-text="true" class="text-title-medium">Game ${i}</div></a><div class="sdui-game-tile-footer-row"><div class="sdui-game-tile-footer"><span data-testid="tile-footer-left">93%</span> <span data-testid="tile-footer-right">1.2K</span></div></div></div></div></div>`;
  await mp.route("https://www.roblox.com/charts", (r) => html(r, `<!doctype html><html><head><title>Charts</title></head><body class="light-theme"><div style="display:grid;grid-template-columns:repeat(8,175px)">${Array.from({ length: 160 }, (_, i) => tileHtml(i)).join("")}</div></body></html>`));
  await mp.evaluate(() => sessionStorage.clear()); reqs.length = 0; playReqs.length = 0;
  await mp.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  await mp.waitForSelector(".rx-paid", { timeout: 15000 }); await mp.waitForTimeout(700);
  const sd = await mp.$$eval(".sdui-game-tile-primary", (a) => a.map((x) => ({ u: new URL(x.href).searchParams.get("universeId"), t: x.querySelector(".rx-paid")?.textContent ?? null, inLink: !!x.querySelector('[data-testid="sdui-tile-image-container"] .rx-paid') })).filter((x) => x.t));
  check("MOCK SDUI tiles (logged in): badge on the paid tiles in view, price read from the universeId in the link, badge inside the image box", sd.length > 0 && sd.every((b) => b.inLink && b.t === `R$ ${paidPrice(Number(b.u) - 1000)}`), JSON.stringify(sd));
  const asked = reqs.flat();
  check("MOCK SDUI tiles: lazy (not all 160), one request <= 50 ids, ids are universe ids not place ids", asked.length > 0 && asked.length < 60 && reqs.every((q) => q.length <= 50) && asked.every((x) => x >= 1000 && x < 1160), `asked=${asked.length}`);
  const lay = await mp.evaluate(() => { const t = [...document.querySelectorAll(".sdui-game-tile")]; const paid = t.find((x) => x.querySelector(".rx-paid")), free = t.find((x) => !x.querySelector(".rx-paid")); const a = paid.querySelector("a"); const b = paid.querySelector(".rx-paid").getBoundingClientRect(); const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { hp: paid.getBoundingClientRect().height, hf: free.getBoundingClientRect().height, wp: paid.getBoundingClientRect().width, wf: free.getBoundingClientRect().width, clickGoesToLink: !!top && (top === a || a.contains(top)), badgeInsideTile: paid.contains(paid.querySelector(".rx-paid")), foot: !!paid.querySelector(".sdui-game-tile-footer-row") }; });
  check("MOCK SDUI tiles: tile size unchanged by the badge, footer intact, a click on the badge reaches the link", lay.hp === lay.hf && lay.wp === lay.wf && lay.clickGoesToLink && lay.badgeInsideTile && lay.foot, JSON.stringify(lay));
  await mp.screenshot({ path: path.join(OUT, "buy-sdui-mock.png"), clip: { x: 0, y: 0, width: 1280, height: 520 } });
  await mp.evaluate((id) => document.querySelector(`a.sdui-game-tile-primary[href*="universeId=${id}&"]`).scrollIntoView({ block: "center" }), universe(OWNED));
  await mp.waitForTimeout(1500);
  check("MOCK SDUI tiles: an already-playable paid tile gets no badge", (await mp.locator(`a.sdui-game-tile-primary[href*="universeId=${universe(OWNED)}&"] .rx-paid`).count()) === 0 && playReqs.flat().includes(universe(OWNED)));
  await mp.evaluate(() => sessionStorage.clear());

  });
  await part("hidden items", async () => {
  // B3 hidden items
  const errHtml = `<!doctype html><html><head><title>Roblox</title></head><body class="light-theme"><div id="content"><div class="request-error-page-content" style="text-align:center;padding:40px 0"><div class="default-error-page section-content"><h3>Something went wrong</h3><p>404 | Page Not found</p><button>Back</button> <button>Home</button></div></div></div></body></html>`;
  const itemCalls = { econ: 0, thumb: 0, resale: 0, bundle: 0 }; let thumbMode = "ok"; let thumbPending = 0;
  await mp.route("https://www.roblox.com/catalog/7001/Hidden-Mock", (r) => html(r, errHtml, 404));
  await mp.route("https://www.roblox.com/catalog/7002/Limited-Mock", (r) => html(r, errHtml, 404));
  await mp.route("https://www.roblox.com/catalog/7003/Pending-Mock", (r) => html(r, errHtml, 404));
  await mp.route("https://www.roblox.com/catalog/7004/Gone-Mock", (r) => html(r, errHtml, 404));
  await mp.route("https://www.roblox.com/bundles/7100/Hidden-Bundle", (r) => html(r, errHtml, 404));
  await mp.route("https://www.roblox.com/catalog/7005/Fine-Mock", (r) => html(r, `<!doctype html><html><head><title>Item</title></head><body><div id="content"><div id="item-container">fine</div></div></body></html>`, 200));
  await mp.route("https://www.roblox.com/catalog/7006/Client-Rendered", (r) => html(r, `<!doctype html><html><head><title>Item</title></head><body><div id="content"></div><script>setTimeout(function(){document.getElementById("content").innerHTML='<div class="request-error-page-content"><div class="default-error-page">404</div></div>'},1200)</script></body></html>`, 200));
  const asset = (id, extra = {}) => ({ AssetId: id, Name: "Mock Item " + id, Description: "A mock description.", AssetTypeId: 8, Creator: { Id: 77, Name: "MockStudio", CreatorType: "Group", CreatorTargetId: 77 }, Created: "2019-03-02T10:00:00Z", Updated: "2020-04-05T10:00:00Z", PriceInRobux: null, IsForSale: false, IsLimited: false, IsLimitedUnique: false, ...extra });
  await mp.route(/economy\.roblox\.com\/v2\/assets\/(\d+)\/details/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    itemCalls.econ++; const id = Number(/assets\/(\d+)\//.exec(r.request().url())[1]);
    if (id === 7004 || id === 556) return json(r, { errors: [{ code: 20 }] }, 404);
    json(r, id === 7002 ? asset(id, { IsLimited: true, Name: "Mock Limited" }) : id === 7001 ? asset(id, { PriceInRobux: 150, Name: "Mock Hat" }) : asset(id));
  });
  await mp.route(/economy\.roblox\.com\/v1\/assets\/\d+\/resale-data/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); itemCalls.resale++; json(r, { recentAveragePrice: 4321 }); });
  await mp.route(/catalog\.roblox\.com\/v1\/bundles\/7100\/details/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); itemCalls.bundle++; json(r, { id: 7100, name: "Mock Bundle", bundleType: "BodyParts", description: "", creator: { id: 5, name: "BundleMaker", type: "User" }, product: { isForSale: false, priceInRobux: null } }); });
  await mp.route(/thumbnails\.roblox\.com\/v1\/(assets|bundles\/thumbnails)\?/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    itemCalls.thumb++; const u = r.request().url(); const id = Number(/(?:assetIds|bundleIds)=(\d+)/.exec(u)[1]);
    if (id === 7001) return json(r, { data: [{ targetId: id, state: "Blocked", imageUrl: null }] });
    if (id === 7003 && thumbPending++ < 2) return json(r, { data: [{ targetId: id, state: "Pending", imageUrl: null }] });
    json(r, { data: [{ targetId: id, state: "Completed", imageUrl: "https://tr.rbxcdn.com/mock/420/420/Image/Webp/noFilter" }] });
  });
  await mp.route(/^https:\/\/tr\.rbxcdn\.com\/mock\//, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420"><rect width="420" height="420" fill="#8a9"/><text x="60" y="220" font-size="60">thumb</text></svg>' }));
  const hidden = async (u) => { await mp.goto(u, { waitUntil: "domcontentloaded" }); await mp.waitForSelector("#rx-hidden", { timeout: 11000 }).catch(() => {}); return mp.$eval("#rx-hidden", (e) => e.innerText.replace(/\s+/g, " ")).catch(() => null); };
  t = await hidden("https://www.roblox.com/catalog/7001/Hidden-Mock");
  check("MOCK moderated item (thumbnail Blocked): last known price, group creator, 'image removed' note, no picture", !!t && /Mock Hat/.test(t) && /Creator\s*MockStudio/.test(t) && /Type\s*Hat/.test(t) && /Last known price\s*R\$ 150 \(not for sale\)/.test(t) && /Created\s*Mar 2, 2019/.test(t) && /took this item's picture away/i.test(t) && (await mp.locator("#rx-hidden img").count()) === 0, t);
  check("MOCK moderated item: group creator links to /communities/77", (await mp.getAttribute("#rx-hidden a", "href")) === "/communities/77");
  await mp.screenshot({ path: path.join(OUT, "buy-hidden-mock-blocked.png"), clip: { x: 0, y: 0, width: 1280, height: 520 } });
  itemCalls.resale = 0;
  t = await hidden("https://www.roblox.com/catalog/7002/Limited-Mock");
  check("MOCK limited item: shows (Limited) and the recent average price from resale data", !!t && /Type\s*Hat \(Limited\)/.test(t) && /Recent average price\s*R\$ 4,321/.test(t) && itemCalls.resale === 1, t);
  t = await hidden("https://www.roblox.com/catalog/7003/Pending-Mock");
  check("MOCK thumbnail Pending twice then Completed: picture appears after retries", !!t && (await mp.locator("#rx-hidden img.rx-thumb").count()) === 1);
  t = await hidden("https://www.roblox.com/bundles/7100/Hidden-Bundle");
  check("MOCK hidden bundle: name, 'Bundle (Body Parts)', user creator, no created date", !!t && /Mock Bundle/.test(t) && /Type\s*Bundle \(Body Parts\)/.test(t) && /Creator\s*@BundleMaker/.test(t) && !/Created/.test(t), t);
  t = await hidden("https://www.roblox.com/catalog/7004/Gone-Mock");
  check("MOCK item Roblox knows nothing about (details 404): no card, Roblox's page untouched", t === null && /Page Not found/.test(await mp.textContent("#content")));
  itemCalls.econ = 0; itemCalls.thumb = 0;
  await mp.goto("https://www.roblox.com/catalog/7005/Fine-Mock", { waitUntil: "domcontentloaded" }); await mp.waitForTimeout(3500);
  check("MOCK normal item page (HTTP 200): no card, zero requests from us", (await mp.locator("#rx-hidden").count()) === 0 && itemCalls.econ === 0 && itemCalls.thumb === 0, JSON.stringify(itemCalls));
  t = await hidden("https://www.roblox.com/catalog/7006/Client-Rendered");
  check("MOCK error shell rendered client-side after load (HTTP 200): still found by the second check", !!t && /Mock Item 7006/.test(t), String(t));
  await mp.route("https://www.roblox.com/catalog/7007/Odd-404", (r) => html(r, `<!doctype html><html><head><title>Odd</title></head><body><div id="content"><p>custom unavailable text</p></div></body></html>`, 404));
  t = await hidden("https://www.roblox.com/catalog/7007/Odd-404");
  check("MOCK HTTP 404 with markup we do not know: card still added inside #content after the last check", !!t && /Mock Item 7007/.test(t), String(t));
  await setSettings({ "items.hidden": false }); itemCalls.econ = 0;
  t = await hidden("https://www.roblox.com/catalog/7001/Hidden-Mock"); await mp.waitForTimeout(3200);
  check("MOCK items.hidden off: no card and no request", t === null && itemCalls.econ === 0);
  await setSettings({ "items.hidden": true });

  });
  await part("restricted games", async () => {
  // B4 restricted experiences
  const gcalls = { place: 0, games: 0, play: 0 }; let gameRows = [];
  const unavailable = (withMeta, text, place = 555, uni = 8800) => `<!doctype html><html><head><title>Roblox</title></head><body class="light-theme"><div id="content">${withMeta ? `<div id="game-detail-meta-data" data-universe-id="${uni}" data-place-id="${place}" data-place-name="[TITLE UNAVAILABLE]"></div>` : ""}<div id="game-details-unavailable-container"><div class="min-height-[70vh] flex items-center justify-center text-center"><div class="flex flex-col items-center gap-medium" style="display:flex;flex-direction:column;align-items:center"><h3 class="text-heading-small">Content not accessible</h3><h4 data-testid="play-error">${text}</h4><a href="/charts">Charts</a></div></div></div></div></body></html>`;
  await mp.route("https://www.roblox.com/games/555/Title-Unavailable", (r) => html(r, unavailable(true, "This experience is not accessible because it is under review")));
  await mp.route("https://www.roblox.com/games/556/Title-Unavailable", (r) => html(r, unavailable(false, "This experience is private")));
  await mp.route("https://www.roblox.com/games/558/Title-Unavailable", (r) => html(r, unavailable(true, "This experience is not accessible because it is unrated", 558, 8803)));
  await mp.route(/thumbnails\.roblox\.com\/v1\/places\/gameicons\?placeIds=(555|558)/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); json(r, { data: [{ targetId: Number(/placeIds=(\d+)/.exec(r.request().url())[1]), state: "Completed", imageUrl: "https://tr.rbxcdn.com/mock/256/256/GameIcon/Webp/noFilter" }] }); });
  await mp.route("https://www.roblox.com/games/557/Fine", (r) => html(r, `<!doctype html><html><body><div id="game-detail-meta-data" data-universe-id="8801" data-place-id="557"></div><div id="game-details-play-button-container">play</div></body></html>`));
  await mp.route(/apis\.roblox\.com\/universes\/v1\/places\/556\/universe/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); gcalls.place++; json(r, { universeId: 8802 }); });
  await mp.route(/games\.roblox\.com\/v1\/games\?universeIds=88\d\d$/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); gcalls.games++; json(r, { data: gameRows }); });
  await mp.route(/games\.roblox\.com\/v1\/games\/multiget-playability-status\?universeIds=88\d\d/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); gcalls.play++;
    const id = Number(/universeIds=(\d+)/.exec(r.request().url())[1]); json(r, [{ universeId: id, isPlayable: false, playabilityStatus: "UnderReview", unplayableDisplayText: null }]);
  });
  gameRows = [{ id: 8800, rootPlaceId: 555, name: "Mock Experience", creator: { id: 12, name: "MockDev", type: "User" }, price: 300, playing: 0, visits: 123456, created: "2021-01-02T12:00:00Z", updated: "2024-06-01T12:00:00Z", genre_l1: "Obby & Platformer" }]; // noon: midnight UTC is the day before in America, and dates are shown in the viewer's own time
  const restricted = async (u) => { await mp.goto(u, { waitUntil: "domcontentloaded" }); await mp.waitForSelector("#rx-restricted", { timeout: 9000 }).catch(() => {}); return mp.$eval("#rx-restricted", (e) => e.innerText.replace(/\s+/g, " ")).catch(() => null); };
  t = await restricted("https://www.roblox.com/games/555/Title-Unavailable");
  check("MOCK under-review experience: name, creator, status 'Under review', dates, 123,456 visits, genre, paid access, Roblox's reason", !!t && t.split("Mock Experience").length === 2 && /Creator\s*@MockDev/.test(t) && /Status\s*Under review/.test(t) && /Visits\s*123,456/.test(t) && /Created\s*Jan 2, 2021/.test(t) && /Genre\s*Obby & Platformer/.test(t) && /Paid access\s*R\$ 300/.test(t) && !/This experience is not accessible/.test(t) && (await mp.locator('[data-testid="play-error"]').innerText()).includes("under review") && /Universe ID\s*8800/.test(t), t);
  await mp.screenshot({ path: path.join(OUT, "buy-restricted-mock.png"), clip: { x: 0, y: 0, width: 1280, height: 640 } });
  gameRows = []; gcalls.place = 0;
  t = await restricted("https://www.roblox.com/games/556/Title-Unavailable");
  check("MOCK private experience with no public record: universe id resolved through the places API, honest 'no public records' note", !!t && gcalls.place === 1 && /no public records/.test(t) && /Universe ID\s*8802/.test(t) && /Place ID\s*556/.test(t), t);
  gameRows = [{ id: 0, rootPlaceId: 0, name: "[TITLE UNAVAILABLE]", description: "[DESCRIPTION UNAVAILABLE]", creator: { id: 0, name: "[UNKNOWN]", type: "User" }, price: null, visits: 0 }];
  t = await restricted("https://www.roblox.com/games/558/Title-Unavailable");
  check("MOCK experience record redacted by Roblox (id 0, [TITLE UNAVAILABLE]): never shown; the place's own record (name, group creator, dates) is used instead", !!t && !/\[TITLE UNAVAILABLE\]|\[UNKNOWN\]/.test(t) && /Mock Item 558/.test(t) && /Creator\s*MockStudio/.test(t) && /Created\s*Mar 2, 2019/.test(t) && !/Visits/.test(t) && /place's own public record/.test(t), t);
  await mp.locator("#rx-restricted img.rx-thumb").waitFor({ timeout: 5000 }).catch(() => {}); // the picture comes after the words
  check("MOCK restricted card shows the experience icon when Roblox serves one", (await mp.locator("#rx-restricted img.rx-thumb").count()) === 1);
  // The live "Updated" time (games.updatedAgo), overview strip / live stats (games.overview, games.liveStats) and stat tooltips
  // (games.statTips) read the same games API on every game page on purpose (added after this check was written); turn them off
  // so this count is only about the restricted-experience card. Their own requests are covered by e2e-gameupdated/e2e-gameoverview.
  await setSettings({ "games.updatedAgo": false, "games.overview": false, "games.liveStats": false, "games.statTips": false });
  gcalls.games = 0; gcalls.play = 0; gcalls.place = 0;
  await mp.goto("https://www.roblox.com/games/557/Fine", { waitUntil: "domcontentloaded" }); await mp.waitForTimeout(7500);
  check("MOCK normal experience page: no card and no lookups from us", (await mp.locator("#rx-restricted").count()) === 0 && gcalls.games === 0 && gcalls.play === 0 && gcalls.place === 0, JSON.stringify(gcalls));
  await setSettings({ "games.updatedAgo": true, "games.overview": true, "games.liveStats": true, "games.statTips": true });
  await setSettings({ "games.restricted": false });
  t = await restricted("https://www.roblox.com/games/555/Title-Unavailable"); await mp.waitForTimeout(3000);
  check("MOCK games.restricted off: no card", t === null);
  await setSettings({ "games.restricted": true });

  check("no extension page errors", errs.length === 0, errs.join("|"));
  });
  console.log("    non-www roblox requests blocked in the mock pages (unstubbed):", leaks.length, [...new Set(leaks)].join("\n      "));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); try { const pg = ctx.pages().at(-1); console.log("   url:", pg.url(), "title:", await pg.title()); await pg.screenshot({ path: path.join(OUT, "buy-failure.png") }); } catch {} }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
