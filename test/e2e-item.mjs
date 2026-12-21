// Market insights on a live Limited, signed out, and nothing of it on an ordinary item.
// Run: node next/build.mjs --test && RX_OUT=dist-next-test node test/e2e-item.mjs   (SHOTS=<dir> for screenshots)
import { soon, words } from "../next/test/items/old.mjs";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist-next-test", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const MARKET = "#rx-item > [slot=market]", CHART = `${MARKET} [data-rx-value]`; // Playwright sees inside the open roots of a --test build
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => { if (!/rbxcdn\.com/.test(e.stack || "")) errs.push(e.message); });
  await page.goto("https://www.roblox.com/catalog/1028606/Red-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(`${MARKET} .four .fact`, { timeout: 25000 });
  const info = {
    cards: await page.locator(`${MARKET} .four .fact`).evaluateAll((all) => all.map((c) => c.querySelector(".small").textContent + "=" + c.querySelector(".v").textContent)),
    rows: await page.locator(`${MARKET} tbody tr`).count(),
    prevText: await page.evaluate(() => document.getElementById("rx-item").previousElementSibling?.textContent.slice(0, 40)),
  };
  console.log("   ", JSON.stringify(info));
  check("cards + 3-range table render", info.cards.length >= 4 && info.rows === 3);
  const w = { ...await page.locator(MARKET).first().evaluate((m) => ({ panel: Math.round(m.getBoundingClientRect().width), parent: m.parentElement?.id })), count: await page.locator(MARKET).count(), blocks: await page.locator("#rx-item").count() };
  check("one full-width market inside the shared item block", w.parent === "rx-item" && w.count === 1 && w.blocks === 1 && w.panel > 700, JSON.stringify(w));
  check("RAP card has a real number", /R\$ [\d,]+/.test(info.cards.find(c => c.includes("(RAP)")) ?? ""));
  await page.locator(CHART).scrollIntoViewIfNeeded();
  const plot = page.locator(`${CHART} [role=slider]`).first(); await plot.waitFor({ timeout: 15000 }); await plot.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
  const box = await plot.boundingBox(); let read = "";
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4);
  const tip = page.locator(`${CHART} .t-tip`).first(); // date, average price, sold: one line each now
  const shown = await soon(async () => { read = await tip.isVisible() ? await words(page, `${CHART} .t-tip`) : ""; return /\d{4}/.test(read) && /av(era)?ge?[^R]*R\$ [\d,]+/i.test(read) && /sold\D*\d+|\d+ sold/i.test(read); }, 2000);
  check("hover readout shows date, price, sold", shown, read);
  await page.screenshot({ path: path.join(OUT, "item-insights.png") });

  // a non-limited item must not get a panel
  await page.goto("https://www.roblox.com/catalog/607702162/Roblox-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(6000);
  check("no panel on non-Limited item", await page.locator("#rx-item").count() === 1 && (await page.locator(MARKET).count()) === 0);
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
