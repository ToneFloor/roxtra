// The ROXTRA card on a Limited's page: every number once, late and missing answers, focus and keyboard, narrow windows, and each setting alone.
// Then stock and Owned on cards that Roblox uses again. The real extension, everything mocked.
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-item-layout.mjs   (SHOTS=<dir> for screenshots)
import fs from "node:fs";
import path from "node:path";
import { browser, doc, gate, hasFocus, roblox, soon, status, words } from "./items/old.mjs";
import { rows } from "./items/world.mjs";
import { barCount } from "./trades-money/steps.mjs";

const b = await browser({ width: 1280, height: 900 }), failed = [];
const check = (ok, name, more = "") => { console.log(ok ? "PASS" : "FAIL", name, ok ? "" : more); if (!ok) failed.push(name); };
const match = (text, re, name) => check(re.test(text), name, text), without = (text, re, name) => check(!re.test(text), name, text);
const capture = async (page, name) => { if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await page.screenshot({ path: path.join(process.env.SHOTS, `layout-${name}.png`) }); } };
const pause = (ms) => new Promise((r) => setTimeout(r, ms)), times = (text, part) => text.split(part).length - 1;
async function section(name, run) {
  console.log(`── ${name}`);
  try { await run(); } catch (e) { check(false, `${name} ran to its end`, e.stack); }
  for (const p of b.ctx.pages().slice(1)) await p.close();
}

// Rolimons' list, asked by the worker: name, acronym, RAP, value, default value, demand, trend, projected, hyped, rare, version
let downloads = 0;
await b.ctx.route("https://api.rolimons.com/**", (r) => { downloads++; return r.fulfill({ contentType: "application/json", body: JSON.stringify({ success: true, item_count: 1, items: { 100024: ["Fixture", "FX", 276000, 300000, 300000, 2, 3, 1, -1, 1, 2] } }) }); });

const LISTING = "/v1/catalog/items/details", HISTORY = "/v1/assets/100024/resale-data", DETAILS = "/v1/catalog/items/100024/details";
const points = Array.from({ length: 365 }, (_, i) => ({ date: new Date(Date.UTC(2025, 11, 17 + i)).toISOString(), value: 200000 + 190 * i + Math.round(8300 * Math.sin(i / 24) + 5800 * Math.sin(i * 7.3) + 4100 * Math.cos(i * 9.2)) }));
// the page has styles for our class names: nothing of Roblox's, or of another part of ROXTRA, may get into the card
const hostile = ".fact,.four,.facts,.sell,table,td{margin:9px 0 0!important;padding:9px 0 0!important}";
const item = doc('<div id="content"><div id="item-details-container"><div class="item-details-name-row"><h1>Fixture</h1></div><div id="item-details"><div class="clearfix item-info-row-container"><div class="row-label">Created</div><span>Dec 5</span></div></div><div id="asset-resale-data-container"><div id="item-average-price"></div></div></div></div>', { title: "Fixture", css: hostile });
async function open(settings = {}, o = {}) {
  await b.fresh({ "item3d.enabled": false, "items.priceFloor": false, "items.bundles": false, "items.soldIn": false, "item.updatedSales": false, ...settings });
  const g = gate(), facts = { id: 100024, itemType: "Asset", name: "Fixture", assetType: 8, itemRestrictions: ["Collectible"], lowestResalePrice: 285000, totalQuantity: 12500, ...o.details };
  const replies = { [HISTORY]: { recentAveragePrice: 276000, priceDataPoints: o.noChart ? [] : points, volumeDataPoints: points.map(({ date }, i) => ({ date, value: i % 5 })) }, [DETAILS]: facts,
    [LISTING]: { data: [{ ...facts, lowestResalePrice: 285000, ...o.listing }] }, "/v2/assets/100024/details": { AssetTypeId: 8, Name: "Fixture" } };
  const page = await b.page("/catalog/100024/Fixture", item, roblox(async (p) => { if (p === o.late) await g.shut; return p === o.fail || !(p in replies) ? status(404) : replies[p]; }));
  const card = page.locator("#rx-item"), market = page.locator("#rx-item > [slot=market]");
  return { page, card, market, value: market.locator("[data-rx-value]"), input: card.locator(".sell input"), release: g.open, text: () => words(page, "#rx-item") };
}
const has = (t, words_) => soon(async () => (await t.text()).includes(words_));

await section("a late history, then the whole card", async () => {
  const t = await open({}, { late: HISTORY }), { page, card, market, value, input, text } = t;
  await input.waitFor(); check(await has(t, "285,000"), "the calculator starts from the lowest price, before any history");
  await capture(page, "before-listing");
  await input.focus(); t.release();
  await value.getByText("Sold per day").waitFor(); check(await has(t, "276,900"), "estimated RAP: 276,900"); await pause(500); // what fades over is there twice for a moment
  await capture(page, "listing");
  check(await market.locator(".four > .f").evaluateAll((cells) => cells.length === 4 && cells.every((e) => getComputedStyle(e).marginTop === "0px" && getComputedStyle(e).paddingTop === "0px")), "styles of the page must not leak into market stats");
  let now = await text();
  // Roblox's own price and chart above the card say these: the card must not say them again
  for (const [n, what] of [["285,000", "the lowest price"], ["276,000", "RAP"], ["12,500", "how many were made"]]) check(times(now, n) === 0, `not again: ${what}`, now);
  check(await card.count() === 1 && await card.evaluate((e) => [...e.shadowRoot.children].filter((x) => x.localName !== "style").length === 1), "one item surface");
  match(now, /after the 50% fee of R\$ 142,500/, "a Limited made by the community: half of 285,000 is the fee"); match(now, /estimate/i, "an estimate is called one");
  check(await hasFocus(input), "the late answer leaves the focus alone");
  const sell = async (typed, wanted, name) => { await input.fill(typed); check(await soon(async () => wanted.test(await card.locator(".sell").innerText()), 3000), name, await card.locator(".sell").innerText()); };
  await sell("1,584", /R\$ 792\b/, "sell at 1,584: 792"); await sell("1", /R\$ 0\b/, "sell at 1: 0"); await sell("", /142,500/, "empty again: the lowest price");

  // backwards from "Sell at" to Copy ID and forwards again: the order on the screen is the order of the Tab key
  const copy = market.getByRole("button", { name: /^Copy ID/ }); let steps = 0;
  while (steps < 25 && !await hasFocus(copy)) { await page.keyboard.press("Shift+Tab"); steps++; }
  check(await hasFocus(copy), "Shift+Tab reaches Copy ID", steps);
  for (let i = 0; i < steps; i++) await page.keyboard.press("Tab");
  check(await hasFocus(input), "and Tab comes back to the calculator");

  // the value card and the chart (trades-money)
  await value.scrollIntoViewIfNeeded(); check(await value.locator("svg [role=slider],tbody").count() === 0, "the chart and the table wait for More"); await value.getByRole("button", { name: "More" }).click(); const plot = value.getByRole("slider").first(), tip = value.locator(".t-tip").first(); await plot.waitFor(); await soon(async () => /300K/.test(await words(page, "[data-rx-value]")));
  await plot.hover(); await tip.waitFor({ timeout: 3000 }).catch(() => {});
  const tipText = (await tip.innerText().catch(() => "")).replace(/\s+/g, " ");
  match(tipText, /(sale|average) price[^R]*R\$ [\d,]+/i, "chart: the average price of a day"); match(tipText, /RAP[^R]*R\$ [\d,]+/, "chart: RAP of that day"); match(tipText, /Value[^R]*R\$ 300,000/, "chart: today's value, exact"); match(tipText, /sold\s+\d/i, "chart: how many were sold");
  const strip = (await words(page, "[data-rx-value]")).replaceAll("−", "-");
  match(strip, /Value[^R]*R\$ 300K/, "Rolimons value"); match(strip, /\+8\.7%/, "value over RAP in percent"); match(strip, /\+R\$ 24K/, "and in Robux"); match(strip, /Lowest resale -5(\.0)?% against value/, "best price under the value");
  match(strip, /Demand\s+Normal/, "demand"); match(strip, /Raising/, "trend"); match(strip, /projected.*\brare\b/i, "its flags, in order"); match(strip, /Rolimons.*updated|updated.*Rolimons/i, "where the values are from, and how old");
  await value.locator(".f").first().hover(); const exact = page.getByRole("tooltip").filter({ hasText: "R$ 300,000" }); // the kit's own tooltip, no title any more
  check(await soon(async () => await exact.count() > 0, 3000), "the exact value on hover", await page.getByRole("tooltip").allInnerTexts()); await page.mouse.move(2, 2);
  check(await market.locator('a[href="https://www.rolimons.com/item/100024"]').count() === 1, "a link to Rolimons");
  check(await value.locator("svg [stroke-dasharray]").count() === 1, "one dashed Value line");
  const range = (name) => value.getByRole("radio", { name }).or(value.getByRole("button", { name })).first(), bars = () => barCount(value);
  for (const name of [/^30/, /^90/, /^180/, /^All/]) check(await range(name).count() === 1, `a range button ${name.source}`);
  await range(/^180/).click(); await pause(500); const bars180 = await bars(); await range(/^30/).click();
  check(await soon(async () => { const n = await bars(); return n > 0 && n < bars180 && n <= 30; }, 3000), "30D shows at most 30 days of volume bars", `${bars180} -> ${await bars()}`);
  check(downloads === 1, "one Rolimons download", downloads);
  await range(/^180/).click(); await plot.focus(); await page.keyboard.press("Home");
  const day = () => plot.getAttribute("aria-valuetext"), first = await day(); await page.keyboard.press("ArrowRight");
  check(first && await day() !== first, "keyboard can inspect consecutive prices", first);

  await plot.evaluate((e) => e.blur()); await card.evaluate((e) => e.remove()); await card.waitFor();
  check(await soon(async () => await market.count() === 1 && await market.isVisible(), 3000), "Roblox removes the card: it comes back, once");
  await page.setViewportSize({ width: 320, height: 1100 }); await pause(500);
  await capture(page, "narrow");
  now = await text(); without(now, /\bFriends\b/, "friends: the button says it, no label repeats it");
  check(await card.evaluate((e) => { const all = [...e.shadowRoot.querySelectorAll("section > div b")].filter((x) => x.checkVisibility()); return all.length > 0 && all.every((x) => x.offsetHeight < 40); }), "row labels stay on one line");
  check(await card.evaluate((e) => e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().right <= innerWidth), "it fits 320px");
});
await section("how old the Rolimons values are", async () => {
  const { page, value } = await open(); await value.waitFor(); check(await soon(async () => (await b.stored("rx.rol.meta"))?.fetchedAt > 0, 5000), "the time of the download is saved");
  const before = downloads;
  await b.worker.evaluate(async () => { const k = "rx.rol.meta", at = Date.now() - 190_000; await chrome.storage.local.set({ [k]: { ...(await chrome.storage.local.get(k))[k], fetchedAt: at, lastAttempt: at } }); });
  await page.reload(); await value.waitFor(); const said = () => words(page, "[data-rx-value]"); await value.getByRole("button", { name: "More" }).click();
  check(await soon(async () => /Values from Rolimons ?, updated 3m ago/.test(await said()), 8000), "Values from Rolimons, updated 3m ago", await said());
  check(downloads === before, "values of 3 minutes ago are not downloaded again", downloads - before);
});
await section("typing while the history is late", async () => {
  const t = await open({}, { late: HISTORY });
  await t.input.fill("500"); t.release();
  check(await has(t, "276,900"), "the late history arrives"); await pause(500);
  check(await t.input.inputValue() === "500" && await hasFocus(t.input), "what was typed and the focus stay"); check(await soon(async () => /R\$ 250\b/.test(await t.card.locator(".sell").innerText()), 3000), "sell at 500: 250", await t.card.locator(".sell").innerText());
});
await section("without Market insights and the RAP estimate", async () => {
  const t = await open({ "item.insights": false, "items.rapAfter": false });
  await t.input.waitFor(); await pause(500); const now = await t.text();
  match(now, /285,000/, "the lowest resale is still said"); without(now, /Market insights|276,900/, "nothing of the market or the estimate");
});
await section("no sales history", async () => {
  const t = await open({ "items.fee": false }, { noChart: true });
  check(await has(t, "276,900"), "the estimate needs no chart"); await pause(500);
  check(await t.input.count() === 0, "no calculator while fees are off"); match(await t.text(), /285,000/, "the lowest resale is said with the estimate"); check(await t.market.count() === 0, "no Market insights without sales");
});
await section("market insights alone", async () => {
  const t = await open({ "items.extras": false, "item.assetTools": false });
  check(await has(t, "Sold per day"), "market insights without the details"); check(await t.input.count() === 0, "no calculator"); without(await t.text(), /276,900/, "no estimate");
});
await section("the list question fails", async () => {
  const t = await open({ "items.rapAfter": false }, { fail: LISTING });
  await t.input.waitFor(); await t.market.waitFor(); await pause(500); const now = await t.text();
  match(now, /142,500/, "the calculator has the price without it"); without(now, /276,900/, "no estimate");
});
await section("Roblox's two answers disagree", async () => {
  const t = await open({}, { listing: { lowestResalePrice: 290000 } });
  check(await has(t, "276,900"), "the estimate"); await pause(500); const now = await t.text();
  match(now, /142,500/, "the item's own answer counts"); without(now, /290,000|145,000/, "two prices for one thing are never shown");
});
await section("only the estimate", async () => {
  const t = await open({ "items.fee": false, "items.friendsOwn": false, "items.recent": false, "item.assetTools": false });
  check(await has(t, "Estimated RAP if you buy"), "the estimate"); await t.market.waitFor(); await pause(500);
  check(await t.input.count() === 0, "no calculator"); check((await rows(t.page)).join() === "Market,Details" && await t.card.locator(".facts > *").count() === 1, "no other row, no other fact", await rows(t.page));
});
await section("an ordinary item", async () => {
  const t = await open({ "items.friendsOwn": false, "items.recent": false, "item.assetTools": false, "items.rapAfter": false }, { noChart: true, details: { lowestResalePrice: null, price: 100, itemRestrictions: [], owned: true } });
  check(await has(t, "Price (you own this)"), "its facts"); without(await t.text(), /You receive/, "what its maker gets depends on the price floor: we don't say it");
  check(await t.input.count() === 0, "it can't be sold again: no calculator"); check(await t.market.count() === 0, "no Market insights");
});
await section("the item's own answer fails", async () => {
  const t = await open({}, { fail: DETAILS });
  check(await has(t, "Sold per day"), "market insights come from the list question"); check(await t.input.count() === 0, "no calculator"); check(await t.market.count() === 1, "one market part");
});

// A recycled card can carry both stock and ownership. Its native ribbon stays on the image.
const shop = doc(`<div id="content"><div class="catalog-search-options-filters" style="display:flex;gap:8px"><button>Sort</button></div><ul id="results" class="results-container">${[1, 2].map((id) => `<li class="cell"><div class="catalog-item-container"><a class="item-card-link" href="https://www.roblox.com/catalog/${id}/Demo"><div class="item-card-thumb-container">
  <span class="restriction-icon icon-limited-unique-label">LIMITED</span><button aria-label="Preview">3D</button></div><span class="item-card-name" title="Studio Headphones">Studio Headphones</span></a><div class="price">R$ 120</div></div></li>`).join("")}</ul></div>`, { title: "Marketplace", css: `
  *{box-sizing:border-box}#results{display:flex;gap:16px;list-style:none;margin:0;padding:0}.catalog-item-container{width:206px}.cell:last-child .catalog-item-container{width:138px}.item-card-thumb-container{aspect-ratio:1;position:relative;overflow:hidden}
  .restriction-icon{position:absolute;bottom:-2px;left:-2px;width:123px;height:18px;font:700 11px/18px sans-serif;background:green}
  [aria-label=Preview]{position:absolute;right:6px;bottom:6px;width:32px;height:28px;visibility:hidden}.item-card-thumb-container:hover [aria-label=Preview]{visibility:visible}` });
await section("stock and Owned on recycled cards", async () => {
  await b.fresh({ "items.extras": false, "catalog.ownedMarker": true, "catalog.hideOwned": true, "catalog.leftCount": true, "discover.hide": false });
  const g = gate(); let third = 0;
  const page = await b.page("/catalog", shop, roblox(async (p, q, r) => {
    if (p !== LISTING) return { data: [] };
    const { items } = r.postDataJSON(); if (items.some((i) => i.id === 3)) { third++; await g.shut; }
    return { data: items.map(({ id }) => ({ id, itemType: "Asset", name: "Studio Headphones", owned: id !== 2, itemRestrictions: ["Collectible"], unitsAvailableForConsumption: id === 2 ? 0 : 1693, totalQuantity: 2000 })) };
  }));
  await page.setViewportSize({ width: 480, height: 420 });
  const card = page.locator(".catalog-item-container").first(), hide = page.locator("#rx-hide-owned"), left = () => card.locator(".rx-left").allTextContents().then((t) => t.map((x) => x.trim()).join()), bar = async () => `${(await hide.innerText()).replace(/\s+/g, " ").trim()} | ${await hide.getAttribute("title")}`; // the count stands in brackets in the button, like in Filter (2) and Hidden (3); its title says of what
  await card.locator(".rx-own").waitFor(); await page.locator(".rx-left").nth(1).waitFor();
  await card.locator(".item-card-thumb-container").hover(); await pause(300);
  await capture(page, "catalog");
  check((await page.locator(".rx-left").allTextContents()).map((x) => x.trim()).join("|") === "1,693 left|Sold out", "stock on both cards", await page.locator(".rx-left").allTextContents());
  check(await card.evaluate((el) => { const stock = el.querySelector(".rx-left").getBoundingClientRect();
    return [".restriction-icon", ".rx-own", "[aria-label=Preview]", ".price"].every((sel) => { const r = el.querySelector(sel).getBoundingClientRect(); return stock.bottom <= r.top || stock.top >= r.bottom || stock.right <= r.left || stock.left >= r.right; }); }), "stock must clear the native Limited ribbon, Owned, preview and price");
  const reuse = (id) => card.locator("a").first().evaluate((a, n) => { a.href = `https://www.roblox.com/catalog/${n}/Demo`; }, id);
  for (const first of [".rx-left", ".rx-own"]) {
    await card.locator(first).evaluate((e) => e.parentElement.prepend(e)); // Roblox may shuffle what is on the picture
    check(await soon(async () => await bar() === "Hide owned (1) | 1 you own on this page", 3000), "1 owned on this page", await bar());
    await hide.click(); check(await soon(() => card.isHidden(), 3000), "Hide owned hides it");
    await reuse(2); check(await soon(() => card.isVisible(), 3000), "used again for something you don't own: it is back");
    check(await soon(async () => await left() === "Sold out" && await card.locator(".rx-own").count() === 0, 3000), "with the new item's stock and no Owned", await left());
    check(await soon(async () => await bar() === "Hide owned | Hide the items you already own", 3000), "nothing owned is left to count", await bar());
    await hide.click(); await reuse(1); await card.locator(".rx-own").waitFor();
  }
  await pause(500); // let the marks settle, so that only the address changes
  await reuse(3); check(await soon(() => third > 0), "the third item is asked about"); await reuse(2); await soon(async () => await left() === "Sold out", 3000); g.open(); await pause(800);
  check(await left() === "Sold out" && await card.locator(".rx-own").count() === 0, "a late answer for the item before does not mark this one", await left());
});

for (const e of b.errors) check(false, `page error: ${e}`);
await b.close();
console.log(failed.length ? `\nSOME FAILED (${failed.length})` : "\nALL PASS");
process.exit(failed.length ? 1 : 0);
