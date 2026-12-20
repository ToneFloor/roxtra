// "More details" strip on item pages.
// Phase A: live roblox.com, logged out (public APIs): placement, fee maths, calculator, bundles, recently viewed, no price floor / owned.
// Phase B: logged-in features are MOCKED (price floor, owned-since / last-equipped, recent price change): stubbed APIs + injected user-data meta.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-ix-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-expose-headers": "x-csrf-token", "content-type": "application/json" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const getRecent = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.recentItems"))["roxtra.recentItems"]);
const setRecent = (v) => sw.evaluate(async (x) => { await chrome.storage.local.set({ "roxtra.recentItems": x }); }, v);
const strip = (page) => page.locator("#rx-more");
// on a timeout, say what the page did have: the block needs #asset-resale-data-container (or the details container) to mount under
// waits for the cells of the ROXTRA block; on a timeout prints what the block held, so the next run shows what was there
const cellsIn = async (page, timeout = 25000) => {
  try { await page.waitForSelector("#rx-more .rx-cell, #rx-more .rx-calc", { timeout }); }
  catch (e) { console.log("   no cells on", page.url(), "#rx-more html:", JSON.stringify(await page.evaluate(() => (document.getElementById("rx-more")?.innerHTML ?? "(no #rx-more)").slice(0, 400)).catch(() => "page gone"))); throw e; }
};
const reveal = async (page) => {
  try { await page.waitForSelector("#rx-more", { timeout: 30000 }); }
  catch (e) { console.log("   reveal failed on", page.url(), JSON.stringify(await page.evaluate(() => Object.fromEntries(["#rx-more", "#rx-item-stack", "#asset-resale-data-container", "#item-details-container", "#item-container"].map((s) => [s, document.querySelectorAll(s).length])))).catch(() => "page gone")); throw e; }
  await page.locator("#rx-more").scrollIntoViewIfNeeded();
};
// Live-site rate limit (seen 2026-12-17): Roblox answers its OWN page request (catalog/v1/catalog/items/<id>/details?urlLocale=...)
// with 429 after many loads from one IP, and its client then navigates to /request-error. That is not a ROXTRA failure: say so,
// wait 30 s and load the page once more (once per page), then wait again. Any other timeout still fails.
const liveRetry = (pg) => {
  const st = { url: "", limited: 0, retried: false };
  pg.on("framenavigated", (f) => { if (f === pg.mainFrame() && !/\/request-error/.test(f.url())) { st.url = f.url(); st.limited = 0; } });
  pg.on("response", (r) => { if (r.status() === 429) st.limited++; });
  const wait = pg.waitForSelector.bind(pg);
  pg.waitForSelector = async (sel, o) => {
    try { return await wait(sel, o); }
    catch (e) {
      if (st.retried || !st.limited || !/\/request-error/.test(pg.url())) throw e;
      st.retried = true;
      console.log("   Roblox rate-limited its own page (429) and showed request-error; waiting 30 s, then loading", st.url, "again");
      await pg.waitForTimeout(30_000); await pg.goto(st.url, { waitUntil: "domcontentloaded" });
      return wait(sel, o);
    }
  };
  return pg;
};
const errs = [];
try {
  const page = liveRetry(await ctx.newPage());
  page.on("pageerror", e => { if (!/rbxcdn\.com/.test(e.stack || "")) errs.push(e.message); });

  // ── Phase A: live, logged out ───────────────────────────────────────────────
  await page.goto("https://www.roblox.com/catalog/1028606/Red-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await reveal(page);
  await cellsIn(page);
  await page.waitForSelector("#rx-market .rx-metric", { timeout: 25000 });
  // the block mounts at once and moves under Roblox's price chart when the chart is drawn; the File row needs Roblox's info rows and one
  // more request. Both come later than the first cell, so wait for them before judging the order.
  await page.waitForFunction(() => { const s = document.getElementById("rx-item-stack"), c = document.getElementById("asset-resale-data-container"); return !!s && !!c && (c.nextElementSibling === s || c.contains(s)); }, null, { timeout: 30000 })
    .catch(async () => console.log("   stack never reached the price chart:", JSON.stringify(await page.evaluate(() => { const s = document.getElementById("rx-item-stack"); return { parent: s?.parentElement?.id || s?.parentElement?.className, prev: s?.previousElementSibling?.id || s?.previousElementSibling?.className, container: !!document.getElementById("asset-resale-data-container") }; }))));
  await page.waitForSelector('#rx-more [data-rx-row="file"]', { timeout: 30000 }).catch(() => {});
  const order = await page.evaluate(() => { const m = document.getElementById("rx-more"); return { stack: m.parentElement?.id, markets: m.querySelectorAll(":scope > #rx-market").length, prev: m.parentElement?.previousElementSibling?.id, inChart: !!document.getElementById("asset-resale-data-container")?.contains(m), width: Math.round(m.getBoundingClientRect().width), rows: [...m.querySelectorAll(":scope > .rx-ib-row")].map((r) => r.dataset.rxRow), head: m.querySelector("h2")?.textContent }; });
  check("one ROXTRA block in the item stack, full width, market chart inside it, stack right after Roblox's price chart (or just before its reseller list)", order.stack === "rx-item-stack" && order.markets === 1 && (order.prev === "asset-resale-data-container" || order.inChart) && order.width > 700 && order.head.startsWith("Market insights"), JSON.stringify(order));
  check("optional Details precedes File, no Wear or History logged out", order.rows.includes("file") && order.rows.indexOf("details") < order.rows.indexOf("file") && !order.rows.includes("wear") && !order.rows.includes("history"), JSON.stringify(order.rows));
  const cells = await page.$$eval("#rx-more .rx-cell", (cs) => cs.map((c) => c.innerText.replace(/\s+/g, " ")));
  console.log("   ", JSON.stringify(cells));
  const calc = page.locator("#rx-more .rx-calc");
  const base = Number(await calc.locator(".rx-basis").getAttribute("data-price"));
  const amounts = (await calc.innerText()).match(/R\$ [\d,]+/g).map(v => Number(v.replace(/\D/g, "")));
  const [net, fee] = amounts.slice(-2);
  check("fee calculator floors proceeds and adds back to lowest resale", base > 0 && net === Math.floor(base * 0.7) && net + fee === base, amounts);
  await page.fill("#rx-more input", "1,584");
  check("calculator: 1,584 -> R$ 1,108", (await page.textContent("#rx-more .rx-calc .rx-v")).includes("1,108"));
  await page.fill("#rx-more input", "1");
  check("calculator: 1 -> R$ 0 (floors, not rounds)", /R\$ 0\b/.test(await page.textContent("#rx-more .rx-calc .rx-v")));
  check("logged out: no price floor, no owned button", !cells.some((c) => c.startsWith("Price floor")) && (await page.locator("#rx-more .rx-btn", { hasText: "When did I get it" }).count()) === 0);
  await page.waitForTimeout(1500); await strip(page).screenshot({ path: path.join(OUT, "itemextras-limited.png") });

  // bundles an item comes in (public endpoint) + second recent entry
  await page.goto("https://www.roblox.com/catalog/139610147/Korblox-Deathspeaker-Hood", { waitUntil: "domcontentloaded" });
  await reveal(page);
  await page.waitForSelector("#rx-more .rx-bund a", { timeout: 25000 });
  const link = await page.$eval("#rx-more .rx-bund a", (a) => ({ href: a.getAttribute("href"), text: a.textContent }));
  check("bundles: Korblox Deathspeaker Hood lists bundle 192 with a link", /^\/bundles\/192\//.test(link.href) && /Korblox Deathspeaker/.test(link.text), JSON.stringify(link));
  // recently viewed is per account: logged out there is no section and nothing is stored (no "anon" entry any more)
  check("logged out: no recently viewed section on item pages", (await page.locator("#rx-more summary").count()) === 0);
  check("logged out: nothing stored for recently viewed (no anon entry)", (await getRecent()) === undefined);
  // signed in as 10 through a stand-in <meta name="user-data"> on a second page (the pages stay public; login-only calls just fail quietly).
  // Account 77 and an old "anon" entry sit in the same object: they must never be listed, changed or removed.
  await setRecent({ 77: [{ id: 9001, type: "Asset", name: "Secret77 Hat", price: 1, at: 5 }], anon: [{ id: 9002, type: "Asset", name: "Old Anon Hat", price: 1, at: 6 }] });
  const pr = liveRetry(await ctx.newPage());
  pr.on("pageerror", e => { if (!/rbxcdn\.com/.test(e.stack || "")) errs.push(e.message); });
  await pr.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const m = document.createElement("meta"); m.setAttribute("name", "user-data"); m.dataset.userid = "10"; document.head.append(m);
    const st = document.createElement("style"); st.textContent = "#navigation-container{display:none!important}"; document.head.append(st); }));
  await pr.goto("https://www.roblox.com/catalog/1028606/Red-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await reveal(pr); await pr.waitForSelector("#rx-more summary", { timeout: 25000 });
  for (let i = 0; i < 40 && !((await getRecent())?.["10"]?.length >= 1); i++) await pr.waitForTimeout(250);
  await pr.goto("https://www.roblox.com/catalog/139610147/Korblox-Deathspeaker-Hood", { waitUntil: "domcontentloaded" });
  await reveal(pr);
  await pr.locator("#rx-more summary").click();
  await pr.waitForSelector("#rx-more .rx-rec", { timeout: 15000 });
  const recs = await pr.$$eval("#rx-more .rx-rec a", (as) => as.map((a) => a.textContent));
  check("recently viewed lists both items, newest first (not account 77's or the old anon entry)", recs.length === 2 && /Korblox/.test(recs[0]) && /Baseball/.test(recs[1]), JSON.stringify(recs));
  await pr.waitForTimeout(2500); await strip(pr).screenshot({ path: path.join(OUT, "itemextras-bundles-recent.png") });
  await pr.locator("#rx-more .rx-x").first().click();
  check("remove button drops an entry from the list and from storage", (await pr.locator("#rx-more .rx-rec").count()) === 1 && (await getRecent())["10"].length === 1);
  await pr.locator("#rx-more .rx-btn", { hasText: "Clear history" }).click();
  const after = await getRecent();
  check("clear history empties account 10's storage only (77 and anon untouched)", after["10"].length === 0 && after["77"]?.[0]?.name === "Secret77 Hat" && after.anon?.[0]?.name === "Old Anon Hat", JSON.stringify(after));
  await pr.goto("https://www.roblox.com/catalog", { waitUntil: "domcontentloaded" });
  check("catalog landing page shows the recently viewed section (signed in)", await pr.waitForSelector("#rx-more summary", { timeout: 20000 }).then(() => true).catch(() => false));
  await pr.close();

  // bundle page
  await page.goto("https://www.roblox.com/bundles/192/Korblox-Deathspeaker", { waitUntil: "domcontentloaded" });
  await reveal(page);
  await cellsIn(page);
  // not a Limited, so not resellable: no "If you sell at" calculator (owner 2026-12-19); the "You receive" fee cell stays
  check("bundle page: strip + fee cell, no sell calculator, no 'comes in' row", (await page.locator("#rx-more .rx-bund").count()) === 0 && (await page.locator("#rx-more input").count()) === 0 && (await page.locator("#rx-more .rx-cell", { hasText: "You receive" }).count()) >= 1);
  // RoGold "Bundle Item IDs" (shared/bundleids.ts): every item with its asset id, Copy all IDs
  const bidOk = await page.waitForSelector("#rx-more [data-rx=bundle-ids]", { timeout: 15000 }).then(() => true).catch(() => false);
  const bidIds = bidOk ? await page.$$eval("#rx-more [data-rx=bundle-ids] li code", (l) => l.map((x) => x.textContent)) : [];
  check("bundle page: Items in this bundle lists each item with its ID", bidOk && bidIds.length >= 5 && bidIds.every((x) => /^\d+$/.test(x)), JSON.stringify(bidIds));
  if (bidOk) {
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
    await page.click("#rx-more [data-rx=bundle-ids] summary .rx-bid-copy");
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
    check("bundle page: Copy all IDs copies the asset IDs, list stays shut", /^\d+(, \d+)+$/.test(clip) && !(await page.$eval("#rx-more [data-rx=bundle-ids]", (d) => d.open)), clip);
    await page.click("#rx-more [data-rx=bundle-ids] summary");
    await page.locator("#rx-more [data-rx=bundle-ids]").screenshot({ path: path.join(OUT, "itemextras-bundle-ids.png") });
  }

  // catalog landing (selector .catalog-results is from RoValra, unverified logged in)
  await page.goto("https://www.roblox.com/catalog", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(4000);
  check("catalog landing page (logged out): no recently viewed section", (await page.locator("#rx-more").count()) === 0);

  // setting off -> nothing mounted
  await setSettings({ "items.extras": false });
  await page.goto("https://www.roblox.com/catalog/1028606/Red-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#asset-resale-data-container", { state: "attached", timeout: 25000 });
  await page.waitForTimeout(2500);
  check("items.extras off: no Details row (the File row has its own switch)", (await page.locator('#rx-more [data-rx-row="details"]').count()) === 0);
  await setSettings({ "items.extras": true });

  // ── Phase B: mocked logged-in ───────────────────────────────────────────────
  const calls = { floor: [], inv: [], batch: 0 };
  let details = { id: 1028606, itemType: "Asset", name: "Red Baseball Cap", assetType: 8, owned: true, price: 100, lowestPrice: 100, lowestResalePrice: 100, itemRestrictions: [], taxonomy: [] };
  let floor = 75;
  const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
  await page.addInitScript(() => {
    const add = () => { if (!document.head) return false; const m = document.createElement("meta"); m.name = "user-data"; m.setAttribute("data-userid", "10"); document.head.append(m); return true; };
    if (!add()) { const o = new MutationObserver(() => { if (add()) o.disconnect(); }); o.observe(document, { childList: true, subtree: true }); }
  });
  await page.route("https://catalog.roblox.com/v1/catalog/items/**", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (r.request().method() === "POST") { if (/777/.test(r.request().postData() ?? "")) calls.batch++; return json(r, { data: [{ id: 777, itemType: "Asset", price: 40, lowestPrice: 40 }, { id: 888, itemType: "Asset", priceStatus: "Off Sale" }] }); }
    return json(r, details);
  });
  await page.route("https://itemconfiguration.roblox.com/**", (r) => { if (/\/v1\/items\/price-floor/.test(r.request().url())) calls.floor.push(r.request().url()); else return json(r, {});
     return json(r, { priceFloor: floor }); });
  await page.route("https://avatar.roblox.com/v1/avatar-inventory**", (r) => {
    const u = new URL(r.request().url()); calls.inv.push(u.search);
    const sort = u.searchParams.get("sortOption"), tok = u.searchParams.get("pageToken");
    if (sort === "recentAdded") return tok
      ? json(r, { avatarInventoryItems: [{ itemId: 1028606, acquisitionTime: "2023-04-05T00:00:00Z" }], nextPageToken: "" })
      : json(r, { avatarInventoryItems: [{ itemId: 5, acquisitionTime: "2024-01-01T00:00:00Z" }], nextPageToken: "t2" });
    return json(r, { avatarInventoryItems: [{ itemId: 1028606, lastEquipTime: new Date(Date.now() - 3 * 86400_000).toISOString() }], nextPageToken: "" });
  });
  await setRecent({ 10: [{ id: 777, type: "Asset", name: "Cheaper Hat", price: 50, at: Date.now() - 3600_000 }, { id: 888, type: "Asset", name: "Gone Hat", price: 20, at: Date.now() - 7200_000 }] });

  await page.goto("https://www.roblox.com/catalog/1028606/Red-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await reveal(page);
  await cellsIn(page);
  await page.waitForSelector("#rx-more >> text=Price floor", { timeout: 15000 });
  let txt = await page.$$eval("#rx-more .rx-cell", (cs) => cs.map((c) => c.innerText.replace(/\s+/g, " ")));
  const pf = txt.find((c) => c.startsWith("Price floor"));
  check("price floor: R$ 75 and '25 above the floor' for a 100 price", /R\$ 75/.test(pf) && /R\$ 25 above the floor/.test(pf), pf);
  check("price floor request carries assetType=8 and collectibleItemType=2", calls.floor.length === 1 && /assetType=8/.test(calls.floor[0]) && /collectibleItemType=2/.test(calls.floor[0]), calls.floor[0]);
  check("fee for 100 -> R$ 70 (fee R$ 30)", /R\$ 70\s+after the 30% fee of R\$ 30/.test(await calc.innerText()));
  check("owned button shown when owned, and no inventory call yet (lazy)", (await page.locator("#rx-more .rx-btn", { hasText: "When did I get it" }).count()) === 1 && calls.inv.length === 0);
  await page.locator("#rx-more .rx-btn", { hasText: "When did I get it" }).evaluate((b) => b.click()); // Roblox's own login dialog covers the page under the fake user-data meta
  await page.waitForFunction(() => /Owned since/.test(document.getElementById("rx-more").innerText), null, { timeout: 15000 });
  const own = await page.$eval("#rx-more", (e) => e.innerText);
  check("owned since shows the 2023-04-05 date (found on page 2)", /Owned since .*2023/.test(own), own.match(/Owned since[^\n]*/)?.[0]);
  check("last equipped shows '3 days ago'", /Last equipped 3 days ago/.test(own));
  check("inventory scan filtered by asset type 8 and followed the page token", calls.inv.length === 3 && calls.inv.every((q) => /ItemSubType=8/.test(q)) && calls.inv.some((q) => /pageToken=t2/.test(q)), JSON.stringify(calls.inv.map((q) => q.slice(0, 60))));

  await page.locator("#rx-more summary").evaluate((b) => b.click());
  await page.waitForSelector("#rx-more .rx-rec", { timeout: 15000 });
  await page.waitForFunction(() => /down R\$ 10/.test(document.getElementById("rx-more").innerText), null, { timeout: 15000 });
  const rec = await page.$eval("#rx-more .rx-list", (e) => e.innerText);
  check("recent price change: 50 -> 40 shows 'down R$ 10'; off-sale item flagged", /down R\$ 10/.test(rec) && /now off sale/.test(rec), rec.replace(/\s+/g, " "));
  check("recent list is one batched request", calls.batch === 1);
  const stored = (await getRecent())["10"];
  check("history stored per user id, current item first, price saved", stored[0].id === 1028606 && stored[0].price === 100 && stored.length === 3, JSON.stringify(stored.map((e) => [e.id, e.price])));
  await page.evaluate(() => document.querySelectorAll(".foundation-web-dialog-overlay").forEach((e) => e.remove()));
  await page.waitForTimeout(2500); await strip(page).screenshot({ path: path.join(OUT, "itemextras-loggedin-mock.png") });

  // at the floor, and cap of 30
  floor = 100;
  await setRecent({ 10: Array.from({ length: 30 }, (_, i) => ({ id: 1000 + i, type: "Asset", name: "Seed " + i, price: 1, at: 1000 + i })) });
  // a reload, not a new visit: long-lived answers (the price floor is kept 10 min) are served to the next page load of the tab, a reload asks again
  await page.reload({ waitUntil: "domcontentloaded" });
  await reveal(page);
  await page.waitForSelector("#rx-more >> text=Sells at the floor", { timeout: 20000 });
  check("price == floor says 'Sells at the floor'", true);
  await page.waitForTimeout(800);
  const capped = (await getRecent())["10"];
  check("history capped at 30 with the new item first and the oldest dropped", capped.length === 30 && capped[0].id === 1028606 && capped[1].id === 1000 && !capped.some((e) => e.id === 1029), `${capped.length} ${capped[0].id}`);

  // ── Phase C (WP2): sale timer, owned price, RAP tip, friends who own it, sold-in games, Wear / Take off ─────────
  await setSettings({ "items.wear": true });
  // +30 min of margin: the countdown floors (unit-tested: 3d 4h 59 s -> "3d 4h"), so a deadline of exactly 2d 1h read "2d 0h" a moment later
  const inTwoDays = new Date(Date.now() + 2 * 86400_000 + 3600_000 + 30 * 60_000).toISOString();
  details = { ...details, offSaleDeadline: inTwoDays, itemRestrictions: ["Collectible"], lowestResalePrice: 100, saleLocation: { saleLocationType: "ExperiencesDevApiOnly", universeIds: [55] } };
  const posts = []; let renders = 0;
  await page.route("https://economy.roblox.com/v1/assets/1028606/resale-data", (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: cors }) : json(r, { recentAveragePrice: 200, priceDataPoints: [], volumeDataPoints: [] }));
  await page.route("https://friends.roblox.com/v1/users/10/friends", (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: cors }) : json(r, { data: [{ id: 21, name: "ann", displayName: "Ann" }, { id: 22, name: "bob", displayName: "Bob" }, { id: 23, name: "cy", displayName: "Cy" }] }));
  let friendCalls = 0;
  await page.route(/inventory\.roblox\.com\/v1\/users\/2\d\/items\/Asset\/1028606\/is-owned/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); friendCalls++; return json(r, !/users\/23\//.test(r.request().url())); });
  await page.route("https://games.roblox.com/v1/games**", (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: cors }) : json(r, { data: [{ id: 55, name: "Hat Hub", rootPlaceId: 555 }] }));
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 10 }));
  await page.route("https://avatar.roblox.com/**", (r) => {
    const u = r.request().url(), m = r.request().method();
    if (m === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    // the 3D try-on's render request is read only (it never changes the avatar): not a write, answered and not counted
    if (m === "POST" && new URL(u).pathname === "/v1/avatar/render") { renders++; return json(r, { targetId: 0, state: "Blocked", imageUrl: null }); }
    if (m === "POST") { posts.push([u, r.request().postData()]); return json(r, { success: true }); }
    if (/avatar-rules/.test(u)) return json(r, { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 10 }] });
    return json(r, { playerAvatarType: "R15", assets: [{ id: 5, name: "Old Hat", assetType: { id: 8, name: "Hat" } }] });
  });
  // a reload, not a new visit: the item details (kept 5 min) and the resale data (10 min) are served to the next page load of the tab, and this phase changed both mocks
  await page.reload({ waitUntil: "domcontentloaded" });
  await reveal(page);
  await page.waitForSelector('#rx-more .rx-cell:has-text("Check which friends own this")', { timeout: 25000 });
  await page.waitForTimeout(2500);
  check("friends: a link is shown and NOTHING was asked about friends before the click", friendCalls === 0 && (await page.locator('#rx-more a.text-link:has-text("Check which friends own this")').count()) === 1, String(friendCalls));
  await page.locator('#rx-more a.text-link:has-text("Check which friends own this")').evaluate((a) => a.click());
  await page.waitForSelector('#rx-more .rx-cell:has-text("2 friends own this")', { timeout: 25000 });
  txt = await page.$$eval("#rx-more .rx-cell", (cs) => cs.map((c) => c.innerText.replace(/\s+/g, " ")));
  check("sale timer: 'Leaves sale in 2d 1h' with the exact date underneath", txt.some((c) => /^Leaves sale in 2d 1h/.test(c)), JSON.stringify(txt));
  check("owned price: R$ 100 shown on an item you own", txt.some((c) => /^Price \(you own this\) R\$ 100/.test(c)));
  const tip = await page.locator("#rx-more .rx-tip").innerText();
  check("RAP 200 and lowest resale 100 -> estimated RAP 190", /R\$ 190/.test(tip) && /estimate/i.test(tip), tip);
  check("friends: after the click, 2 of 3 friends own it, names listed, one request per friend", txt.some((c) => /2 friends own this Ann, Bob\./.test(c)) && friendCalls === 3, String(friendCalls));
  check("sold in: link to the game's page", (await page.locator('#rx-more .rx-sold a[href^="/games/555/"]').count()) === 1);
  // the answer is cached for 10 minutes in this tab: a reload shows it with no click and no new friend requests
  await page.reload({ waitUntil: "domcontentloaded" });
  await reveal(page);
  await page.waitForSelector('#rx-more .rx-cell:has-text("2 friends own this")', { timeout: 25000 });
  check("friends: cached answer shown on reload without a click, no new requests", friendCalls === 3 && (await page.locator('#rx-more a.text-link:has-text("Check which friends")').count()) === 0, String(friendCalls));
  const wear = page.locator('#rx-more [data-rx-row="wear"] [data-rx="wear-btn"]');
  await wear.waitFor({ timeout: 15000 });
  check("Wear button shown on an owned, wearable item; nothing posted yet", (await wear.textContent()) === "Wear" && posts.length === 0);
  // a page script's .click() must not wear anything or even open the card; only a real click does
  await wear.evaluate((b) => b.click());
  await page.waitForTimeout(800);
  check("a script's click on Wear opens nothing and posts nothing", (await page.locator('[data-rx="wear-lines"]').count()) === 0 && posts.length === 0);
  await page.evaluate(() => document.querySelectorAll(".foundation-web-dialog-overlay").forEach((e) => e.remove()));
  await wear.click();
  await page.waitForSelector('[data-rx="wear-lines"]', { timeout: 10000 });
  const lines = await page.textContent('[data-rx="wear-lines"]');
  check("confirm card lists what changes and still nothing is posted", /Put on \(1\): Red Baseball Cap/.test(lines) && posts.length === 0, lines);
  await page.locator('[data-rx="wear-go"]').evaluate((b) => b.click());
  await page.waitForTimeout(800);
  check("a script's click on the card's Wear it posts nothing", posts.length === 0 && (await page.locator('[data-rx="wear-go"]').count()) === 1);
  await page.locator('[data-rx="wear-cancel"]').click();
  check("Cancel sends nothing", posts.length === 0);
  await wear.click();
  await page.locator('[data-rx="wear-go"]').click();
  await page.waitForFunction(() => /done/i.test(document.querySelector('[data-rx="wear-status"]')?.textContent ?? ""), null, { timeout: 10000 });
  check("Wear it sends exactly one set-wearing-assets with the old hat and the new one", posts.length === 1 && /set-wearing-assets/.test(posts[0][0]) && /1028606/.test(posts[0][1]) && /"id":5/.test(posts[0][1]), JSON.stringify(posts));
  check("button now says Take off", (await wear.textContent()) === "Take off");
  await setSettings({ "items.wear": false });
  await page.goto("https://www.roblox.com/catalog/1028606/Red-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await reveal(page); await cellsIn(page); await page.waitForTimeout(2500);
  check("items.wear off: no Avatar row", (await page.locator('#rx-more [data-rx-row="wear"]').count()) === 0);
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
