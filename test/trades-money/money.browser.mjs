// The top bar's balance, the tips on Robux amounts, and Plus prices. See world.mjs for how to run it.
// Breaks if: the balance shows in streamer mode, a hover asks again and again, a reseller's price gets a Plus price, a member's discount is taken off
// twice, the line about Plus moves Buy, or a setting needs a reload.
import { html, run, until, usual } from "./world.mjs";

const item = (price, o = {}) => ({ id: 5, itemType: "Asset", name: "Hat", price, lowestPrice: price, itemRestrictions: [], unitsAvailableForConsumption: 5, ...o });
const less = (price, originalPrice) => item(price, { itemRestrictions: ["Collectible"], discountInformation: { originalPrice, totalDiscountPercentage: 10, discounts: [{ robuxDiscountAmount: originalPrice - price, robuxDiscountPercentage: 10, discountCampaign: "RobloxPlusSubscription" }] } });
const without = { "https://apis.roblox.com/user-profile-api/*": { profileDetails: [{ userId: 10, hasRobloxSubscription: false }] } };
const price = (n) => html(`<h1>Hat</h1><div class="price-row-container"><div class="price-info"><div class="item-price-value"><span class="icon-robux-16x16"></span><span class="text-robux-lg">${n}</span></div><button>Buy</button></div></div>`);
await run("money", { settings: { "money.mode": "buy" } }, async (b, check) => {
  let asked = 0; const routes = { "https://economy.roblox.com/v1/users/10/currency": async () => { asked++; return { json: { robux: 12_345 } }; }, "https://catalog.roblox.com/v1/catalog/items/5/details*": less(100, 112), ...usual };
  const page = await b.page("/catalog/5/Hat", price("100"), routes), own = page.locator("#rx-navbal");
  await own.waitFor(); check("two more digits, cut and not rounded up", await own.textContent() === "12.34K", await own.textContent());
  await page.locator("#navbar-robux").hover(); await page.getByRole("tooltip").getByText(/R\$ 12,345\. Worth \$154\.31/).waitFor(); check("the exact number and its worth on hover", true);
  await page.mouse.move(5, 400); await page.locator("#navbar-robux").hover(); await page.waitForTimeout(700); check("asked at most twice in a minute", asked <= 2, asked);
  await page.mouse.move(5, 400); await page.waitForTimeout(400); await page.locator(".text-robux-lg").hover(); await page.getByRole("tooltip").getByText(/^\$1\.25/).waitFor(); check("a price's worth on hover, its amount readable", await page.getByRole("tooltip").locator("b").evaluate((b) => getComputedStyle(b).color === getComputedStyle(b.closest("[role=tooltip]")).color));
  const plus = async (p, want) => { await p.locator("#rx-plus").waitFor(); return [await p.locator("#rx-plus").textContent(), await p.locator("#rx-plus").getAttribute("title")].join() === want; };
  check("a member's price has the discount already: only how much it is", await plus(page, "10% off with Plus,Saves you R$ 12"), await page.locator("#rx-plus").textContent());
  const buyAt = () => page.getByRole("button", { name: "Buy", exact: true }).evaluate((e) => e.getBoundingClientRect().top), y = await buyAt(); await page.locator("#rx-plus").evaluate((e) => { e.style.display = "none"; }); check("beside the price: Buy stays where it is", await buyAt() === y, [y, await buyAt()]);
  await b.set({ "ui.robuxPrecision": "full" }); await until(page, "live", async () => await own.textContent() === "12,345"); check("another precision, live", true);
  await b.set({ "streamer.preset": "streaming" }); await until(page, "streamer mode", async () => await own.count() === 0); check("streamer mode takes our number away", true);
  await b.set({ "streamer.preset": "off", "plus.tier": "off" }); await own.waitFor(); await until(page, "Plus off", async () => await page.locator("#rx-plus").count() === 0); check("Plus prices off, live", true); await b.set({ "plus.tier": "auto", "plus.showFor": "always" }); await page.close();
  const other = await b.page("/catalog/5/Hat", price("100"), { ...routes, ...without, "https://catalog.roblox.com/v1/catalog/items/5/details*": item(100) }); check("without Plus: what it would cost", await plus(other, "~R$ 90 with Plus,Saves R$ 10: 10% off, as in the first two months of Plus"), await other.locator("#rx-plus").textContent()); await other.close(); await b.set({ "plus.tier": "20" });

  const limited = await b.page("/catalog/5/Hat", price("250"), { "https://catalog.roblox.com/v1/catalog/items/5/details*": item(100, { itemRestrictions: ["Collectible"] }), ...usual, ...without }); await limited.waitForTimeout(1500);
  check("a reseller's price gets no Plus price", await limited.locator("#rx-plus").count() === 0); await limited.close();
  const tile = (n, mark = "") => `<li class="item-card-container"><a href="/catalog/${n}/x">x</a>${mark}<div class="item-card-price"><span class="text-robux-tile">${n}</span></div></li>`;
  const cards = html(`<ul>${tile(100)}${tile(200, '<span class="restriction-icon icon-limited-label"></span>')}</ul>`), member = await b.page("/catalog", cards, usual);
  await member.waitForTimeout(1500); check("a member's card has the price with Plus already: no line", await member.locator(".rx-plus-card").count() === 0); await member.close();
  const shop = await b.page("/catalog", cards, { ...usual, ...without }); await shop.locator(".rx-plus-card").first().waitFor();
  check("one short line on the card that can have it", (await shop.locator(".rx-plus-card").allTextContents()).join() === "R$ 80 with Plus", await shop.locator(".rx-plus-card").allTextContents());
});
