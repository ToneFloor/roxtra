// Coexistence with RoGold: both extensions loaded together in headless Chromium, logged out, public game page.
// Needs the pinned RoGold copy (Roxtra-ref). Does not scroll to the server list, so no rate-limited API call is made.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const RX = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const RG = path.resolve("..", "Roxtra-ref", "rogold-2.1.2");
if (!fs.existsSync(path.join(RG, "manifest.json"))) { console.log("SKIP: RoGold copy missing"); process.exit(0); }
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const launch = (exts) => chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-co-")), { channel: "chromium", headless: true, viewport: { width: 1200, height: 900 },
  args: [`--disable-extensions-except=${exts.join(",")}`, `--load-extension=${exts.join(",")}`] });
const URL = "https://www.roblox.com/games/920587237/Adopt-Me";
async function visit(ctx) {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => { if (!/rbxcdn\.com/.test(e.stack || "")) errs.push(e.message); });
  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#game-instances", { state: "attached", timeout: 25000 });
  await page.waitForTimeout(6000);
  return { page, errs };
}
let ctx;
try {
  // 1) Roxtra alone: panel mounts, RoGold not detected
  ctx = await launch([RX]);
  let { page, errs } = await visit(ctx);
  check("alone: server panel mounts", (await page.locator("#rx-servers").count()) === 1);
  check("alone: Roxtra global styles injected", (await page.locator("style#roxtra-global").count()) === 1);
  check("alone: RoGold not detected", (await page.evaluate(() => sessionStorage.getItem("rx.hasRoGold"))) === "0");
  await ctx.close();

  // 2) Both, default (auto): RoGold detected, Roxtra steps aside, no duplicate ids, no Roxtra errors
  ctx = await launch([RX, RG]);
  ({ page, errs } = await visit(ctx));
  check("both/auto: RoGold detected", (await page.evaluate(() => sessionStorage.getItem("rx.hasRoGold"))) === "1");
  check("both/auto: Roxtra server panel steps aside", (await page.locator("#rx-servers").count()) === 0);
  const dupes = await page.evaluate(() => { const c = {}; document.querySelectorAll("[id]").forEach(e => c[e.id] = (c[e.id] || 0) + 1); return Object.keys(c).filter(k => c[k] > 1 && k.startsWith("rx-")); });
  check("both/auto: no duplicate rx- ids", dupes.length === 0, dupes.join(","));
  check("both/auto: Roxtra global styles still injected", (await page.locator("style#roxtra-global").count()) === 1);
  check("both/auto: no Roxtra page errors", errs.filter(m => /roxtra|rx-/i.test(m)).length === 0, errs.slice(0, 2).join("|"));

  // 3) Both, setting = run: Roxtra runs everything
  const sw = ctx.serviceWorkers().find(w => /chrome-extension:/.test(w.url()) && !w.url().includes("mafcicn")) ?? (await ctx.waitForEvent("serviceworker"));
  await sw.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "coexist.rogold": "run" } }));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#game-instances", { state: "attached", timeout: 25000 });
  await page.waitForTimeout(5000);
  check("both/run: server panel mounts again", (await page.locator("#rx-servers").count()) === 1);
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx?.close().catch(() => {}); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
