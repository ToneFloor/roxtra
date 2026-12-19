// Synthetic item page with the purchase helper styling that also loads on catalog pages.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "playwright";

export async function testItemLayout(page, capture = async () => {}) {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const script = (await build({ stdin: { contents: 'import "./src/content/buyhelpers";import "./src/content/item";import "./src/content/itemextras";', resolveDir: process.cwd() },
    bundle: true, write: false, format: "iife" })).outputFiles[0].text;
  // the value card + chart is a lazy ES module (content/itemvalue-ui.js): served here from a blob URL through a stub chrome.runtime.getURL
  const valueUi = (await build({ entryPoints: ["src/content/itemValue.ts"], bundle: true, write: false, format: "esm" })).outputFiles[0].text;
  const origin = "https://fixture.invalid/catalog/100024/Fixture";
  await page.route(/^https?:/, r => r.request().url() === origin ? r.fulfill({ contentType: "text/html",
    body: '<!doctype html><meta name="user-data" data-userid="42"><div id="item-details-container"><div class="item-details-name-row"><h1>Fixture</h1></div><div id="item-details"><div class="item-info-row-container"></div></div><div id="asset-resale-data-container"><div id="item-average-price"></div></div></div>' }) : r.abort());
  const stack = page.locator("#rx-item-stack"), input = stack.locator(".rx-calc input");
  const text = () => stack.innerText();
  async function open(settings = {}, options = {}) {
    await page.goto(origin);
    await page.evaluate(({ settings, options }) => {
      sessionStorage.clear(); // Do not reuse a previous synthetic viewer’s cached catalog response.
      const store = { "roxtra.recentItems": {} };
      window.chrome = window.chrome || {};
      const valueUrl = URL.createObjectURL(new Blob([options.valueUi], { type: "text/javascript" }));
      window.rolMessages = [];
      chrome.runtime = { getURL: () => valueUrl, sendMessage: async (msg) => { window.rolMessages.push(msg); return msg.type === "rx-rolimons"
        ? { ok: true, rows: { 100024: ["Fixture", "FX", 276000, 300000, 300000, 2, 3, 1, -1, 1, 2] }, fetchedAt: Date.now() - 180000, stale: false } : { ok: false }; } };
      chrome.storage = { local: { get: async key => ({ [key]: store[key] ?? {
        "items.extras": true, "items.fee": true, "item.insights": true, "items.rapAfter": true,
        "items.priceFloor": false, "items.bundles": false, "items.soldIn": false, "items.friendsOwn": true,
        "items.recent": true, "item.assetTools": true, "item.updatedSales": false, ...settings
      } }), set: async patch => Object.assign(store, patch) } };
      const details = { id: 100024, assetType: 8, itemRestrictions: ["Collectible"], lowestResalePrice: 285000, ...options.details };
      const points = Array.from({ length: 365 }, (_, i) => ({
        date: new Date(Date.UTC(2025, 11, 17 + i)).toISOString(),
        value: 200000 + 190 * i + Math.round(8300 * Math.sin(i / 24) + 5800 * Math.sin(i * 7.3) + 4100 * Math.cos(i * 9.2))
      }));
      const replies = {
        "/v1/assets/100024/resale-data": { recentAveragePrice: 276000, priceDataPoints: options.noChart ? [] : points,
          volumeDataPoints: points.map(({ date }, i) => ({ date, value: i % 5 })) },
        "/v1/catalog/items/100024/details": details,
        "/v1/catalog/items/details": { data: [{ id: 100024, lowestResalePrice: 285000, totalQuantity: 12500, ...options.listing }] },
        "/v2/assets/100024/details": { AssetTypeId: 8 }
      };
      const gate = new Promise(resolve => { window.release = () => resolve(); });
      window.fetch = async url => {
        const path = new URL(url).pathname;
        if (path === options.late) await gate;
        if (path === options.fail) return new Response("{}", { status: 404 });
        if (!(path in replies)) throw Error(path);
        return Response.json(replies[path]);
      };
    }, { settings, options: { ...options, valueUi } });
    await page.addScriptTag({ content: script });
  }
  const sale = "/v1/catalog/items/details", history = "/v1/assets/100024/resale-data";
  await open({}, { late: sale });
  await input.waitFor();
  await stack.getByText(/276,900/).first().waitFor();
  await capture("before-listing");
  assert.equal(await page.locator("#rx-buy-css").count(), 1);
  assert.ok(await stack.locator(".rx-cards > div").evaluateAll(cells => cells.length === 4 && cells.every(el =>
    getComputedStyle(el).marginTop === "0px" && getComputedStyle(el).paddingTop === "0px")),
    "purchase helper card spacing must not leak into market stats");
  await input.focus();
  await page.evaluate(() => window.release());
  await stack.getByText(/12,500/).first().waitFor();
  await capture("listing");
  assert.equal((await text()).split("285,000").length - 1, 1, "one lowest price after late listing");
  assert.equal((await text()).split("276,000").length - 1, 1, "one RAP");
  assert.equal(await stack.locator(":scope > *").count(), 1, "one item surface");
  assert.match(await text(), /199,500/);
  assert.match(await text(), /85,500/);
  assert.match(await text(), /estimate/i);
  assert.ok(await input.evaluate(el => document.activeElement === el));
  await input.fill("1,584");
  assert.match(await text(), /1,108/);
  await input.fill("1");
  assert.match(await text(), /R\$ 0\b/);
  await input.fill("");
  assert.match(await text(), /199,500/);
  await page.keyboard.press("Shift+Tab");
  assert.match(await page.locator(":focus").innerText(), /Copy ID/);
  await page.keyboard.press("Tab");
  assert.ok(await input.evaluate(el => document.activeElement === el));
  await stack.locator("#rx-market svg").hover();
  assert.match(await stack.locator(".rx-read").innerText(), /avg R\$ .* sold/);
  // value card (lazy module): Rolimons strip, flags, value line + tooltip with exact numbers, ranges, one worker message
  const tipText = await stack.locator(".rx-tipbox").innerText();
  assert.match(tipText, /Avg sale price\s+R\$ [\d,]+/); assert.match(tipText, /RAP \(est\.\)\s+R\$ [\d,]+/); assert.match(tipText, /Value \(today\)\s+R\$ 300,000/); assert.match(tipText, /Sold\s+\d/);
  const strip = await stack.locator("[data-rx=value]").innerText();
  assert.match(strip, /Value\s+R\$ 300K/); assert.match(strip, /Value vs RAP\s+\+8\.7%\s+\+R\$ 24K/); assert.match(strip, /Best price vs value\s+−5\.0%/);
  assert.match(strip, /Demand\s+Normal/); assert.match(strip, /↗ Raising/);
  assert.equal(await stack.locator("[data-rx=value] .rx-value").getAttribute("title"), "Rolimons value: R$ 300,000");
  assert.deepEqual(await stack.locator(".rx-flag").allInnerTexts(), ["PROJECTED", "RARE", "LIMITED U"]);
  assert.match(await stack.locator(".rx-credit").innerText(), /Values from Rolimons, updated 3 min ago/);
  assert.equal(await stack.locator("#rx-market h2 a.rx-rl").getAttribute("href"), "https://www.rolimons.com/item/100024");
  assert.equal(await stack.locator("#rx-market svg line[stroke-dasharray]").count(), 1, "one dashed Value line");
  assert.deepEqual(await stack.locator(".rx-seg button").allInnerTexts(), ["30D", "90D", "180D", "All"]);
  const bars = () => stack.locator("#rx-market svg g rect").count();
  const bars180 = await bars();
  await stack.locator(".rx-seg button", { hasText: "30D" }).click();
  assert.ok((await bars()) < bars180 && (await bars()) <= 30, "30D shows at most 30 days of volume bars");
  assert.deepEqual(await page.evaluate(() => window.rolMessages.map(m => [m.type, m.ids])), [["rx-rolimons", [100024]]]);
  await stack.locator(".rx-seg button", { hasText: "180D" }).click();
  await stack.locator("#rx-market svg").hover();
  await page.mouse.move(0, 0);
  const chart = stack.locator("#rx-market svg");
  await chart.focus();
  await page.keyboard.press("Home");
  const firstDay = await stack.locator(".rx-read").innerText();
  await page.keyboard.press("ArrowRight");
  assert.notEqual(await stack.locator(".rx-read").innerText(), firstDay, "keyboard can inspect consecutive prices");
  await chart.evaluate(el => el.blur());
  await stack.evaluate(el => el.remove());
  await stack.waitFor();
  assert.equal(await page.locator("#rx-market").count(), 1);
  await capture("dark");
  await page.setViewportSize({ width: 320, height: 1100 });
  await capture("light");
  assert.doesNotMatch(await text(), /\bFriends\b/);
  assert.ok(await stack.locator(".rx-ib-label").evaluateAll(labels => labels.length && labels.every(l => l.offsetHeight < 40)));
  assert.ok(await stack.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
  await open({}, { late: history });
  await input.fill("500");
  await page.evaluate(() => window.release());
  await stack.getByText(/276,900/).first().waitFor();
  assert.equal(await input.inputValue(), "500");
  assert.ok(await input.evaluate(el => document.activeElement === el));
  assert.match(await text(), /R\$ 350\b/);
  await open({ "item.insights": false, "items.rapAfter": false }, { details: { price: 100 } });
  await input.waitFor();
  assert.match(await text(), /R\$ 70\b/);
  assert.match(await text(), /285,000/);
  assert.doesNotMatch(await text(), /Market insights|276,900/);
  await open({ "items.fee": false }, { noChart: true });
  await stack.getByText(/276,900/).first().waitFor();
  assert.equal(await input.count(), 0);
  assert.match(await text(), /285,000/);
  assert.equal(await page.locator("#rx-market").count(), 0);
  await open({ "items.extras": false, "item.assetTools": false });
  await stack.getByText(/12,500/).first().waitFor();
  assert.equal(await input.count(), 0);
  assert.doesNotMatch(await text(), /276,900/);
  await open({ "items.rapAfter": false }, { fail: sale });
  await input.waitFor();
  await stack.locator("#rx-market").waitFor();
  assert.match(await text(), /285,000/);
  assert.doesNotMatch(await text(), /276,900/);
  await open({}, { listing: { lowestResalePrice: 290000 } });
  await stack.getByText(/276,900/).first().waitFor();
  await stack.getByText(/290,000/).first().waitFor();
  assert.match(await text(), /285,000/);
  await open({ "items.fee": false, "items.friendsOwn": false, "items.recent": false, "item.assetTools": false });
  await stack.locator(".rx-rap .rx-tip").waitFor();
  assert.equal(await input.count(), 0);
  assert.equal(await stack.locator(".rx-ib-row").count(), 0);
  await open({ "items.friendsOwn": false, "items.recent": false, "item.assetTools": false, "items.rapAfter": false },
    { noChart: true, details: { lowestResalePrice: null, price: 100, itemRestrictions: [] } });
  await stack.getByText(/after the 30% fee/).first().waitFor();
  assert.match(await text(), /R\$ 70\s+after the 30% fee \(R\$ 30\) on R\$ 100/);
  assert.equal(await input.count(), 0); // not a Limited, so not resellable: no "If you sell at" calculator (owner 2026-12-19)
  assert.equal(await stack.locator("#rx-market").count(), 0);
  await open({}, { fail: "/v1/catalog/items/100024/details" });
  await stack.getByText(/12,500/).first().waitFor();
  assert.equal(await input.count(), 0);
  assert.equal(await stack.locator("#rx-market").count(), 1);
  await testStock(page, script, capture);
  assert.deepEqual(errors, []);
  console.log("item layout: passed");
}

// A recycled card can carry both stock and ownership. Its native ribbon stays on the image.
async function testStock(page, script, capture) {
  await page.setViewportSize({ width: 480, height: 420 });
  await page.goto("https://fixture.invalid/catalog/100024/Fixture");
  await page.evaluate(() => {
    history.replaceState(null, "", "/catalog");
    sessionStorage.clear();
    window.chrome = window.chrome || {}; // fresh navigation: a plain page has no `chrome` object (open() guards this the same way)
    chrome.storage = { local: { get: async key => ({ [key]: { "items.extras": false, "catalog.ownedMarker": true,
      "catalog.hideOwned": true, "catalog.leftCount": true } }), set: async () => {} } };
    window.fetch = async (_, init) => {
      const { items } = JSON.parse(init.body);
      if (items.some(i => i.id === 3)) await new Promise(resolve => { window.release = resolve; });
      return Response.json({ data: items.map(({ id }) => ({ id, itemType: "Asset", owned: id !== 2,
        itemRestrictions: ["Collectible"], unitsAvailableForConsumption: id === 2 ? 0 : 1693, totalQuantity: 2000 })) });
    };
    document.body.innerHTML = '<div id="results">' + [1, 2].map(id =>
      '<div class="catalog-item-container"><a href="/catalog/' + id + '/Demo"><div class="item-card-thumb-container">' +
      '<span class="restriction-icon icon-limited-unique-label">LIMITED</span><button aria-label="Preview">3D</button></div>Studio Headphones</a><div class="price">R$ 120</div></div>'
    ).join("") + '</div>';
  });
  await page.addStyleTag({ content: `
    *{box-sizing:border-box} #results{display:flex;gap:16px}.catalog-item-container{width:206px}
    .catalog-item-container:last-child{width:138px}.item-card-thumb-container{aspect-ratio:1;position:relative;overflow:hidden}
    .restriction-icon{position:absolute;bottom:-2px;left:-2px;width:123px;height:18px;font:700 11px/18px sans-serif;background:green}
    .item-card-thumb-container button{position:absolute;right:6px;bottom:6px;width:32px;height:28px;visibility:hidden}
    .item-card-thumb-container:hover button{visibility:visible}
  ` });
  await page.addScriptTag({ content: script });
  const card = page.locator(".catalog-item-container").first();
  await card.locator(".rx-own").waitFor();
  await card.locator(".item-card-thumb-container").hover();
  await capture("catalog");
  assert.deepEqual(await page.locator(".rx-left").allTextContents(), ["1,693 left", "Sold out"]);
  assert.ok(await card.evaluate(el => {
    const stock = el.querySelector(".rx-left").getBoundingClientRect();
    return [".restriction-icon", ".rx-own", "button", ".price"].every(sel => {
      const r = el.querySelector(sel).getBoundingClientRect();
      return stock.bottom <= r.top || stock.top >= r.bottom || stock.right <= r.left || stock.left >= r.right;
    });
  }), "stock must clear the native Limited ribbon, Owned, preview and price");
  const reuse = async id => {
    await card.locator("a").evaluate((a, id) => { a.href = "/catalog/" + id + "/Demo"; }, id);
    await page.waitForFunction(id => document.querySelector(".catalog-item-container").dataset.rxKey === "Asset:" + id, id, { timeout: 3000 });
  };
  const count = page.locator(".rx-hide-bar [role=status]");
  for (const first of [".rx-left", ".rx-own"]) {
    await card.locator(first).evaluate(el => el.parentElement.prepend(el));
    assert.equal(await count.innerText(), "1 owned on this page");
    await page.locator("#rx-hide-owned").click();
    assert.ok(await card.isHidden());
    await reuse(2);
    assert.ok(await card.isVisible());
    assert.deepEqual(await card.locator(".rx-left").allTextContents(), ["Sold out"]);
    assert.equal(await card.locator(".rx-own").count(), 0);
    assert.equal(await count.innerText(), "");
    await page.locator("#rx-hide-owned").click();
    await reuse(1);
  }
  await page.waitForTimeout(500); // Let prior child mutations settle so only the href changes.
  await reuse(3);
  await page.waitForFunction(() => !!window.release);
  await reuse(2);
  await page.evaluate(() => window.release());
  await page.waitForFunction(() => sessionStorage.getItem("rx.btr.owned")?.includes("Asset:3"));
  assert.deepEqual(await card.locator(".rx-left").allTextContents(), ["Sold out"]);
  assert.equal(await card.locator(".rx-own").count(), 0);
}

if (import.meta.main) {
  const browser = await chromium.launch({ headless: true });
  try { await testItemLayout(await browser.newPage({ offline: true, locale: "en-US" })); }
  finally { await browser.close(); }
}
