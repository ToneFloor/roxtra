// MOCK ONLY: RoValra wave 2, Marketplace / item lane. Stand-in Marketplace, item and game pages, every Roblox API stubbed.
//   /catalog: hero banners (catalog.heroUnits, default OFF), "was R$" on off-sale cards (items.previousPrice)
//   /catalog/100: previous price, extra attributes (from a mock model file), friends "when did they get it?", recently viewed markers
//   /games/1818: AI thumbnail notice
// Build first: RX_OUT=dist-mkt npm run build, then RX_OUT=dist-mkt node test/e2e-rovalra-mkt.mjs
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-mkt-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { ...cors, "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const calls = [];
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const MODEL = `<roblox version="4"><Item class="Accessory"><Properties><string name="Name">Cap</string></Properties><Item class="Part"><Properties></Properties>
<Item class="ParticleEmitter"><Properties></Properties></Item><Item class="Sound"><Properties></Properties></Item></Item></Item></roblox>`;

const page0 = (cls, body) => `<!doctype html><html><head><title>mock</title><meta name="user-data" data-userid="10" data-name="me"></head><body class="rbx-body ${cls}" style="margin:0;font:14px sans-serif;${cls === "dark-theme" ? "background:#121215;color:#f7f7f8" : "background:#fff;color:#202227"}">${body}</body></html>`;
const card = (id, name, price) => `<li><div class="catalog-item-container"><a class="item-card-link" href="/catalog/${id}/${name}">${name}</a><div class="item-card-caption"><div class="item-card-price">${price}</div></div></div></li>`;
const CATALOG = (t) => page0(t, `<div id="content" style="width:970px;margin:auto"><div class="catalog-search-options-top-bar"></div><div class="catalog-results"><ul style="display:flex;gap:12px;list-style:none;padding:0">
${card(201, "Retired", "<span class='text-label'>Off Sale</span>")}${card(202, "Priced", "<span class='icon-robux-tile'></span><span>50</span>")}</ul></div></div>`);
const ITEM = (t) => page0(t, `<div id="content" style="width:970px;margin:auto"><div id="item-details-container"><div class="item-details-name-row"><h1>Mock Cap</h1></div>
<div class="price-row-container"><div class="price-container-text">This item is not currently for sale.</div></div>
<div id="item-details"><div class="clearfix item-info-row-container"><div class="row-label">Type</div><span id="type-content" class="font-body">Hat</span></div>
<div class="clearfix item-info-row-container"><div class="row-label">Created</div><span class="font-body">May 1, 2020</span></div></div>
<div id="asset-resale-data-container"><div id="item-average-price"></div></div></div></div>`);
const GAME = (t) => page0(t, `<div id="content" style="width:970px;margin:auto"><div id="game-detail-meta-data" data-universe-id="4242" data-place-id="1818"></div><div><div id="game-age-recommendation-container">Maturity: Minimal</div></div></div>`);

const hero = { widgets: { w: { type: "HeroUnitWidget", template: { localizedTitle: "Winter Collection", localizedDescription: "Limited-time gear", availableUntil: new Date(Date.now() + 3 * 86400000 + 3600000).toISOString(),
  previewColumns: { xLarge: 6 }, widgetStyle: { backgroundLayers: { default: [{ type: "ImageBackground", resourceIdentifier: { default: "rbxassetid://555" } }] } } }, content: [{ id: 301, type: "Asset" }, { id: 302, type: "Asset" }] } } };
const catRow = (i) => ({ id: i.id, itemType: i.itemType, name: `Item ${i.id}`, ...(i.id === 201 ? { isOffSale: true, price: 75 } : { price: 120 }) });

async function setup(page, theme) {
  await page.route(/^https:\/\/(?!www\.)[a-z0-9.-]+\.(roblox|rbxcdn)\.com\//, async (r) => {
    const req = r.request(), u = req.url(), m = req.method();
    if (m === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const json = (b, s = 200) => r.fulfill({ status: s, headers: cors, body: JSON.stringify(b) });
    calls.push(`${m} ${u}`);
    if (u.startsWith("https://apis.roblox.com/marketplace-widgets/v1/widgets?screenSize=xLarge&context=catalog-tab:all")) return json(hero);
    if (u === "https://catalog.roblox.com/v1/catalog/items/details") return json({ data: JSON.parse(req.postData()).items.map(catRow) });
    if (u === "https://catalog.roblox.com/v1/catalog/items/100/details?itemType=Asset") return json({ id: 100, itemType: "Asset", name: "Mock Cap", assetType: 8, owned: false, isOffSale: true, price: 75, priceStatus: "Off Sale", offSaleDeadline: "2025-03-04T00:00:00Z", saleLocationType: "ShopOnly", itemRestrictions: [] });
    if (u === "https://economy.roblox.com/v2/assets/100/details") return json({ AssetTypeId: 8, Created: "2020-05-01T00:00:00Z", Updated: "2021-05-01T00:00:00Z", Sales: 0 });
    if (u === "https://assetdelivery.roblox.com/v2/assetId/100") return json({ locations: [{ location: "https://fts.rbxcdn.com/model" }] });
    if (u === "https://fts.rbxcdn.com/model") return r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, body: MODEL });
    if (u === "https://friends.roblox.com/v1/users/10/friends") return json({ data: [{ id: 7, name: "Amy" }] });
    if (u === "https://inventory.roblox.com/v1/users/7/items/Asset/100/is-owned") return json(true);
    if (u.startsWith("https://inventory.roblox.com/v2/users/7/inventory/8?")) return json({ data: [{ assetId: 100, created: "2024-05-03T12:00:00Z" }], nextPageCursor: null });
    if (u.startsWith("https://games.roblox.com/v2/games/4242/media")) return json({ data: [{ assetType: "Image", imageId: 901 }] });
    if (u === "https://economy.roblox.com/v2/assets/901/details") return json({ Name: "Castle art", Created: "2026-06-01T00:00:00Z", Updated: "2026-06-01T00:00:00Z" });
    if (u.startsWith("https://thumbnails.roblox.com/v1/assets?")) return json({ data: new URL(u).searchParams.get("assetIds").split(",").map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: "https://tr.rbxcdn.com/t.png" })) });
    if (/rbxcdn\.com\/|assetdelivery/.test(u)) return r.fulfill({ status: 200, contentType: "image/png", body: PNG });
    return json({}, 404);
  });
  await page.route("https://www.roblox.com/**", (r) => {
    const u = new URL(r.request().url());
    const body = u.pathname === "/catalog" ? CATALOG(theme) : u.pathname.startsWith("/catalog/100") ? ITEM(theme) : u.pathname.startsWith("/games/1818") ? GAME(theme) : null;
    return body ? r.fulfill({ status: 200, contentType: "text/html", body }) : r.fulfill({ status: 404, body: "" });
  });
}
const errs = [];
const open = async (url, theme = "light-theme") => {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { if (!/rbxcdn/.test(e.stack ?? "")) errs.push(e.message); });
  await setup(page, theme);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  return page;
};
const seen = (page, sel) => page.waitForSelector(sel, { timeout: 15000 }).then(() => true).catch(() => false);
const asked = (re) => calls.filter((c) => re.test(c)).length;

try {
  // defaults: heroes off
  let page = await open("https://www.roblox.com/catalog");
  check("catalog: 'was R$ 75' on the off-sale card only", await seen(page, ".rx-prev-card") && (await page.locator(".rx-prev-card").count()) === 1 && (await page.textContent(".rx-prev-card")) === "was R$ 75");
  check("catalog defaults: no hero banners, no widgets request", !(await page.$("#rx-hero")) && asked(/marketplace-widgets/) === 0);
  await page.close();

  await setSettings({ "catalog.heroUnits": true });
  page = await open("https://www.roblox.com/catalog", "dark-theme");
  check("catalog: banner above the results with title, end countdown and two item cards", await seen(page, "#rx-hero .rx-hero-item img") &&
    await page.evaluate(() => { const h = document.getElementById("rx-hero"); return h.nextElementSibling?.classList.contains("catalog-results") && /Winter Collection/.test(h.textContent) && /Ends in 3d/.test(h.textContent) && h.querySelectorAll(".rx-hero-item").length === 2; }));
  await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, "rovalra-mkt-catalog-dark.png") });
  await page.evaluate(() => { const f = document.createElement("div"); f.className = "filter-select selected"; document.querySelector(".catalog-search-options-top-bar").append(f); });
  await page.waitForTimeout(600);
  check("catalog: banner hides once a filter is chosen", await page.evaluate(() => document.getElementById("rx-hero").hidden));
  await page.close();

  // item page
  await sw.evaluate(async () => chrome.storage.local.set({ "roxtra.recentItems": { 10: [{ id: 201, type: "Asset", name: "Retired", price: 60, at: 1 }, { id: 202, type: "Asset", name: "Cheaper", price: 200, at: 1 }] } }));
  calls.length = 0;
  page = await open("https://www.roblox.com/catalog/100/Mock-Cap");
  check("item: previous price line with the last sale date", await seen(page, ".rx-prev-line") && /Last on sale .*2025 for R\$ 75/.test(await page.textContent(".rx-prev-line")), await page.textContent(".price-container-text"));
  check("item: attributes row from the model file, sold-in-experiences flag", await seen(page, '[data-rx-row="attributes"]') &&
    (await page.textContent('[data-rx-row="attributes"] .font-body')) === "Can't be sold in experiences, Particles, Sound", await page.textContent("#item-details"));
  check("item: Updated row of the existing feature still there", await seen(page, '[data-rx-row="updated"]'));
  await page.locator("#rx-more a", { hasText: "Check which friends" }).scrollIntoViewIfNeeded().catch(() => {});
  await page.click("#rx-more a:has-text('Check which friends')");
  check("item: owners shown, 'When did they get it?' offered, no inventory pages read yet", await seen(page, ".rx-since a") && asked(/inventory\/8\?/) === 0);
  await page.click(".rx-since a");
  check("item: friend's date after the click", await seen(page, "[data-rx-since='7']") && /Amy: since May 3, 2024/.test(await page.textContent("[data-rx-since='7']")), await page.textContent(".rx-since"));
  await page.locator("#rx-more summary", { hasText: "Recently viewed" }).click();
  check("item: recently viewed marks a price change (cheaper green, off sale red)", await seen(page, ".rx-chg.rx-down") &&
    (await page.textContent(".rx-chg.rx-down")).includes("R$ 80"), await page.textContent(".rx-list"));
  await page.screenshot({ path: path.join(OUT, "rovalra-mkt-item.png"), fullPage: true });
  await page.close();

  // settings off -> nothing
  await setSettings({ "items.previousPrice": false, "item.attributes": false, "items.friendsOwnSince": false, "items.recentChanges": false, "games.aiThumbNotice": false });
  calls.length = 0;
  page = await open("https://www.roblox.com/catalog/100/Mock-Cap");
  await page.waitForTimeout(3000);
  check("item, all off: no line, no row, no model download", !(await page.$(".rx-prev-line,[data-rx-row=attributes],.rx-since")) && asked(/assetdelivery/) === 0, calls.join("\n"));
  await page.close();
  page = await open("https://www.roblox.com/games/1818/x");
  await page.waitForTimeout(2000);
  check("game off: no notice, no media request", !(await page.$(".rx-aithumb")) && asked(/v2\/games\/4242\/media/) === 0);
  await page.close();

  await setSettings({ "games.aiThumbNotice": true });
  page = await open("https://www.roblox.com/games/1818/x", "dark-theme");
  check("game: AI thumbnail notice under the maturity label", await seen(page, ".rx-aithumb") && await page.evaluate(() => document.querySelector("#game-age-recommendation-container").nextElementSibling.className === "rx-aithumb"));
  await page.screenshot({ path: path.join(OUT, "rovalra-mkt-game-dark.png"), clip: { x: 0, y: 0, width: 1000, height: 200 } });
  await page.close();
  check("no page errors", errs.length === 0, errs.join("\n"));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
