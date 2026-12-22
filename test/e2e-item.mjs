// Market insights on a live Limited, signed out, and nothing of it on an ordinary item.
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-item.mjs   (SHOTS=<dir> for screenshots)
import { live, soon, words } from "./items/old.mjs";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist-test", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const MARKET = "#rx-item > [slot=market]", CHART = `${MARKET} [data-rx-value]`; // Playwright sees inside the open roots of a --test build
const { check, step, part, go, results, errs } = live(ctx);
await part("a Limited", async (page) => {
  await go(page, "/catalog/1028606/Red-Baseball-Cap");
  await page.waitForSelector(`${MARKET} .four .f`, { timeout: 25000 });
  const closed = await page.locator(`${MARKET} tbody tr`).count(); // the chart and the ranges stand behind "More" now
  await page.locator(MARKET).getByRole("button", { name: "More" }).click(); await page.locator(`${MARKET} tbody tr`).first().waitFor({ timeout: 15000 });
  const info = {
    cards: await page.locator(`${MARKET} .four .f`).evaluateAll((all) => all.map((c) => c.innerText.replace(/\s+/g, " ").trim())),
    rows: await page.locator(`${MARKET} tbody tr`).count(),
    prevText: await page.evaluate(() => document.getElementById("rx-item").previousElementSibling?.textContent.slice(0, 40)),
  };
  console.log("   ", JSON.stringify(info));
  check("cards, and the 3-range table behind More", info.cards.length === 4 && closed === 0 && info.rows === 3);
  const w = { ...await page.locator(MARKET).first().evaluate((m) => ({ panel: Math.round(m.getBoundingClientRect().width), parent: m.parentElement?.id })), count: await page.locator(MARKET).count(), blocks: await page.locator("#rx-item").count() };
  check("one full-width market inside the shared item block", w.parent === "rx-item" && w.count === 1 && w.blocks === 1 && w.panel > 700, JSON.stringify(w));
  // RAP itself is in Roblox's own chart above. Rolimons may be out of reach for this computer: then the card says so, and never a number
  const num = (label, re) => check(`${label} card has a real number`, re.test(info.cards.find((c) => c.startsWith(label)) ?? ""), JSON.stringify(info.cards));
  num("Value", /^Value (R\$ [\d,.]+[KMB]?\b.*against RAP|Not valued Worth is its RAP|Unknown Rolimons can't be reached)/); num("Trend", /^Trend [+-]?\d+\.\d%/); num("Sold per day", /^Sold per day \d/);
  await step("the chart", async () => {
  await page.locator(CHART).scrollIntoViewIfNeeded();
  const plot = page.locator(`${CHART} [role=slider]`).first(); await plot.waitFor({ timeout: 15000 }); await plot.scrollIntoViewIfNeeded(); let read = "", box = null;
  // Roblox is still loading what stands above the chart, and that pushes it down, off the screen: scroll until it stays in one place
  const seen = await soon(async () => { await plot.scrollIntoViewIfNeeded(); const was = await plot.boundingBox(); await page.waitForTimeout(400); box = await plot.boundingBox(); return !!was && !!box && was.y === box.y && box.y >= 0 && box.y + box.height <= 1000; });
  check("the chart can be scrolled onto the screen and stays there", seen, JSON.stringify(box));
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4);
  const tip = page.locator(`${CHART} .t-tip`).first(); // date, average price, sold: one line each now
  const shown = await soon(async () => { read = await tip.isVisible() ? await words(page, `${CHART} .t-tip`) : ""; return /\d{4}/.test(read) && /(average|sale) price[^R]*R\$ [\d,]+/i.test(read) && /sold\D*\d+|\d+ sold/i.test(read); }, 2000);
  check("hover readout shows date, price, sold", shown, read || `no readout; chart at ${JSON.stringify(await plot.boundingBox())}`);
  });
  await page.screenshot({ path: path.join(OUT, "item-insights.png") });
});
await part("an ordinary item: no Market insights", async (page) => {
  await go(page, "/catalog/607702162/Roblox-Baseball-Cap");
  await page.waitForTimeout(6000);
  check("no panel on non-Limited item", await page.locator("#rx-item").count() === 1 && (await page.locator(MARKET).count()) === 0);
});
for (const e of errs) check(`page error: ${e}`, false);
await ctx.close();
console.log(results.every(Boolean) ? "\nALL PASS" : `\nSOME FAILED (${results.filter((x) => !x).length} of ${results.length})`); process.exit(results.every(Boolean) ? 0 : 1);
