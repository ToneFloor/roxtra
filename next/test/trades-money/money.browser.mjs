// The top bar's balance, the tips on Robux amounts, and Plus prices. See world.mjs for how to run it.
// Breaks if: the balance shows in streamer mode, a hover asks again and again, a reseller's price gets a Plus price, or a setting needs a reload.
import { html, run, until, usual } from "./world.mjs";

const item = (price, o = {}) => ({ id: 5, itemType: "Asset", name: "Hat", price, lowestPrice: price, itemRestrictions: [], unitsAvailableForConsumption: 5, ...o });
const price = (n) => html(`<h1>Hat</h1><div class="price-row-container"><div class="price-info"><div class="item-price-value"><span class="icon-robux-16x16"></span><span class="text-robux-lg">${n}</span></div><button>Buy</button></div></div>`);
await run("money", { settings: { "money.mode": "buy" } }, async (b, check) => {
  let asked = 0; const routes = { "https://economy.roblox.com/v1/users/10/currency": async () => { asked++; return { json: { robux: 12_345 } }; }, "https://catalog.roblox.com/v1/catalog/items/5/details*": item(100), ...usual };
  const page = await b.page("/catalog/5/Hat", price("100"), routes), own = page.locator("#rx-navbal");
  await own.waitFor(); check("two more digits, cut and not rounded up", await own.textContent() === "12.34K", await own.textContent());
  await page.locator("#navbar-robux").hover(); await page.getByRole("tooltip").getByText(/R\$ 12,345\. Worth \$154\.31/).waitFor(); check("the exact number and its worth on hover", true);
  await page.mouse.move(5, 400); await page.locator("#navbar-robux").hover(); await page.waitForTimeout(700); check("asked at most twice in a minute", asked <= 2, asked);
  await page.mouse.move(5, 400); await page.waitForTimeout(400); await page.locator(".text-robux-lg").hover(); await page.getByRole("tooltip").getByText(/^\$1\.25/).waitFor(); check("a price's worth on hover", true);
  await page.locator("#rx-plus").getByText("~R$ 90 with Plus").waitFor(); check("the price with Plus, the hint in its tooltip", await page.locator("#rx-plus").textContent() === "~R$ 90 with Plus (10% off)" && /^Saves R\$ 10\. .*assumed/.test(await page.locator("#rx-plus").getAttribute("title")));
  await b.set({ "ui.robuxPrecision": "full" }); await until(page, "live", async () => await own.textContent() === "12,345"); check("another precision, live", true);
  await b.set({ "streamer.preset": "streaming" }); await until(page, "streamer mode", async () => await own.count() === 0); check("streamer mode takes our number away", true);
  await b.set({ "streamer.preset": "off", "plus.tier": "off" }); await own.waitFor(); await until(page, "Plus off", async () => await page.locator("#rx-plus").count() === 0); check("Plus prices off, live", true); await b.set({ "plus.tier": "20" }); await page.close();

  const limited = await b.page("/catalog/5/Hat", price("250"), { "https://catalog.roblox.com/v1/catalog/items/5/details*": item(100, { itemRestrictions: ["Collectible"] }), ...usual }); await limited.waitForTimeout(1500);
  check("a reseller's price gets no Plus price", await limited.locator("#rx-plus").count() === 0); await limited.close();
  const tile = (n, mark = "") => `<li class="item-card-container"><a href="/catalog/${n}/x">x</a>${mark}<div class="item-card-price"><span class="text-robux-tile">${n}</span></div></li>`;
  const shop = await b.page("/catalog", html(`<ul>${tile(100)}${tile(200, '<span class="restriction-icon icon-limited-label"></span>')}</ul>`), usual); await shop.locator(".rx-plus-card").first().waitFor();
  check("one short line on the card that can have it", (await shop.locator(".rx-plus-card").allTextContents()).join() === "R$ 80 with Plus", await shop.locator(".rx-plus-card").allTextContents());
});
