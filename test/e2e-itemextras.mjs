// "More details" strip on item pages.
// Phase A: live roblox.com, logged out (public APIs): placement, fee maths, calculator, bundles, recently viewed, no price floor / owned.
// Phase B: logged-in features are MOCKED (price floor, owned-since / last-equipped, recent price change): stubbed APIs + injected user-data meta.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-ix-")), { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-expose-headers": "x-csrf-token", "content-type": "application/json" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const getRecent = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.recentItems"))["roxtra.recentItems"]);
const setRecent = (v) => sw.evaluate(async (x) => { await chrome.storage.local.set({ "roxtra.recentItems": x }); }, v);
const strip = (page) => page.locator("#rx-more");
const reveal = async (page) => { await page.waitForSelector("#rx-more", { timeout: 30000 }); await page.locator("#rx-more").scrollIntoViewIfNeeded(); };
const errs = [];
try {
  const page = await ctx.newPage();
  page.on("pageerror", e => { if (!/rbxcdn\.com/.test(e.stack || "")) errs.push(e.message); });

  // ── Phase A: live, logged out ───────────────────────────────────────────────
  await page.goto("https://www.roblox.com/catalog/1028606/Red-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await reveal(page);
  await page.waitForSelector("#rx-more .rx-cell", { timeout: 25000 });
  await page.waitForSelector("#rx-market .rx-card", { timeout: 25000 });
  const order = await page.evaluate(() => { const m = document.getElementById("rx-more"); return { prev: m.previousElementSibling?.id, width: Math.round(m.getBoundingClientRect().width) }; });
  check("strip mounts right after the market panel, full width", order.prev === "rx-market" && order.width > 700, JSON.stringify(order));
  const cells = await page.$$eval("#rx-more .rx-cell", (cs) => cs.map((c) => c.innerText.replace(/\s+/g, " ")));
  console.log("   ", JSON.stringify(cells));
  const resale = cells.find((c) => c.startsWith("You receive (lowest resale)"));
  const mm = resale && /R\$ ([\d,]+) after the 30% fee \(R\$ ([\d,]+)\) on R\$ ([\d,]+)/.exec(resale);
  const n = (s) => Number(s.replace(/,/g, ""));
  check("fee cell: receive = floor(70% of the listed resale price), fee adds back", !!mm && n(mm[1]) === Math.floor(n(mm[3]) * 0.7) && n(mm[1]) + n(mm[2]) === n(mm[3]), resale);
  await page.fill("#rx-more input", "1,584");
  check("calculator: 1,584 -> R$ 1,108", (await page.textContent("#rx-more .rx-cell:last-child .rx-v")).includes("1,108"));
  await page.fill("#rx-more input", "1");
  check("calculator: 1 -> R$ 0 (floors, not rounds)", /R\$ 0\b/.test(await page.textContent("#rx-more .rx-cell:last-child .rx-v")));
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
  const pr = await ctx.newPage();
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
  await page.waitForSelector("#rx-more .rx-cell", { timeout: 25000 });
  check("bundle page: strip + fee box, no 'comes in' row", (await page.locator("#rx-more .rx-bund").count()) === 0 && (await page.locator("#rx-more input").count()) === 1);

  // catalog landing (selector .catalog-results is from RoValra, unverified logged in)
  await page.goto("https://www.roblox.com/catalog", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(4000);
  check("catalog landing page (logged out): no recently viewed section", (await page.locator("#rx-more").count()) === 0);

  // setting off -> nothing mounted
  await setSettings({ "items.extras": false });
  await page.goto("https://www.roblox.com/catalog/1028606/Red-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#asset-resale-data-container", { state: "attached", timeout: 25000 });
  await page.waitForTimeout(2500);
  check("items.extras off: no strip", (await page.locator("#rx-more").count()) === 0);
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
  await page.waitForSelector("#rx-more .rx-cell", { timeout: 25000 });
  await page.waitForSelector("#rx-more >> text=Price floor", { timeout: 15000 });
  let txt = await page.$$eval("#rx-more .rx-cell", (cs) => cs.map((c) => c.innerText.replace(/\s+/g, " ")));
  const pf = txt.find((c) => c.startsWith("Price floor"));
  check("price floor: R$ 75 and '25 above the floor' for a 100 price", /R\$ 75/.test(pf) && /R\$ 25 above the floor/.test(pf), pf);
  check("price floor request carries assetType=8 and collectibleItemType=2", calls.floor.length === 1 && /assetType=8/.test(calls.floor[0]) && /collectibleItemType=2/.test(calls.floor[0]), calls.floor[0]);
  check("fee cell for 100 -> R$ 70 (fee R$ 30)", txt.some((c) => /R\$ 70 after the 30% fee \(R\$ 30\) on R\$ 100/.test(c)));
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
  await page.goto("https://www.roblox.com/catalog/1028606/Red-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await reveal(page);
  await page.waitForSelector("#rx-more >> text=Sells at the floor", { timeout: 20000 });
  check("price == floor says 'Sells at the floor'", true);
  await page.waitForTimeout(800);
  const capped = (await getRecent())["10"];
  check("history capped at 30 with the new item first and the oldest dropped", capped.length === 30 && capped[0].id === 1028606 && capped[1].id === 1000 && !capped.some((e) => e.id === 1029), `${capped.length} ${capped[0].id}`);
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
