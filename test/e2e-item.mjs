import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => { if (!/rbxcdn\.com/.test(e.stack || "")) errs.push(e.message); });
  await page.goto("https://www.roblox.com/catalog/1028606/Red-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-market .rx-metric", { timeout: 25000 });
  const info = await page.evaluate(() => ({
    cards: [...document.querySelectorAll("#rx-market .rx-metric")].map(c => c.querySelector(".rx-k").textContent + "=" + c.querySelector(".rx-v").textContent),
    rows: document.querySelectorAll("#rx-market tbody tr").length,
    prevText: document.getElementById("rx-market").previousElementSibling?.textContent.slice(0, 40),
  }));
  console.log("   ", JSON.stringify(info));
  check("cards + 3-range table render", info.cards.length >= 4 && info.rows === 3);
  const w = await page.evaluate(() => { const m = document.getElementById("rx-market"); return { panel: Math.round(m.getBoundingClientRect().width), stack: m.parentElement?.parentElement?.id, parent: m.parentElement?.id, count: document.querySelectorAll("#rx-market").length }; });
  check("one full-width market inside the shared item block", w.stack === "rx-item-stack" && w.parent === "rx-more" && w.count === 1 && w.panel > 700, JSON.stringify(w));
  check("RAP card has a real number", /R\$ [\d,]+/.test(info.cards.find(c => c.includes("(RAP)")) ?? ""));
  await page.locator("#rx-market").scrollIntoViewIfNeeded();
  const box = await page.locator("#rx-market svg").boundingBox();
  await page.mouse.move(box.x + box.width * 0.6, box.y + 50);
  await page.waitForTimeout(200);
  const read = await page.textContent("#rx-market .rx-read");
  check("hover readout shows date, price, sold", /\d{4}.*avg R\$ [\d,]+ · \d+ sold/.test(read), read);
  await page.screenshot({ path: path.join(OUT, "item-insights.png") });

  // a non-limited item must not get a panel
  await page.goto("https://www.roblox.com/catalog/607702162/Roblox-Baseball-Cap", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(6000);
  check("no panel on non-Limited item", (await page.locator("#rx-market").count()) === 0);
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
