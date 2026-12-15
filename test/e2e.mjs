// E2E smoke test: loads dist/chrome into Chromium and drives real roblox.com pages.
import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { installAvatarMocks } from "./fixtures/outfits/mock.mjs";

const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots");
fs.mkdirSync(OUT, { recursive: true });
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-prof-"));

const ctx = await chromium.launchPersistentContext(userDir, {
  channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${extra}`); };

try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent("serviceworker", { timeout: 15000 }).catch(() => null);
  check("extension loaded (service worker up)", !!sw);

  // avatar.roblox.com answers from recorded real responses (logged out it allows ~1 request/min); the rest is live
  await installAvatarMocks(ctx, { noMore: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 1) Profile inspector
  await page.goto("https://www.roblox.com/users/156/profile", { waitUntil: "domcontentloaded", timeout: 45000 });
  const insp = await page.waitForSelector("#rx-inspector .rx-tile", { timeout: 30000 }).catch(() => null);
  check("inspector rendered tiles", !!insp);
  await page.waitForTimeout(3500); // thumbnails + prices
  const info = await page.evaluate(() => ({
    tiles: document.querySelectorAll("#rx-inspector .rx-tile").length,
    withImg: [...document.querySelectorAll("#rx-inspector .rx-img")].filter((i) => i.src).length,
    prices: document.querySelectorAll("#rx-inspector .rx-price").length,
    groups: [...document.querySelectorAll("#rx-inspector h3")].map((e) => e.textContent),
    after: document.getElementById("rx-inspector")?.previousElementSibling?.className,
  }));
  console.log("   ", JSON.stringify(info));
  check("tiles have thumbnails", info.withImg > 0 && info.withImg >= info.tiles * 0.8, `${info.withImg}/${info.tiles}`);
  check("price badges loaded", info.prices > 0, String(info.prices));
  await page.locator("#rx-inspector").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "inspector-wearing.png") });

  // outfits tab
  await page.click("#rx-inspector .rx-tab:nth-child(2)");
  const outfitsLoaded = await page.waitForSelector("#rx-inspector .rx-ocard, #rx-inspector .rx-msg", { timeout: 20000 });
  await page.waitForTimeout(2500);
  const nOutfits = await page.locator("#rx-inspector .rx-ocard").count();
  console.log("    outfits:", nOutfits);
  await page.screenshot({ path: path.join(OUT, "inspector-outfits.png") });
  if (nOutfits) {
    await page.locator("#rx-inspector .rx-ocard").first().click();
    await page.waitForSelector("#rx-inspector .rx-tile", { timeout: 20000 });
    check("outfit detail opens", true);
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(OUT, "inspector-outfit-detail.png") });
  }

  // 2) Hover peek: inject a user link (works on any page) and hover it
  await page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "/users/1/profile"; a.textContent = "hover me"; a.id = "t-link";
    a.style.cssText = "position:fixed;top:120px;left:60px;z-index:99999;background:#fff;padding:6px";
    document.body.append(a);
  });
  await page.hover("#t-link");
  const card = await page.waitForSelector("#rx-peek.rx-show .rx-grid, #rx-peek.rx-show .rx-msg", { timeout: 15000 }).catch(() => null);
  check("peek card appears on hover", !!card);
  await page.waitForTimeout(2000);
  const peek = await page.evaluate(() => ({
    name: document.querySelector("#rx-peek .rx-dn")?.textContent,
    tiles: document.querySelectorAll("#rx-peek .rx-tile").length,
    imgs: [...document.querySelectorAll("#rx-peek .rx-tile img")].filter((i) => i.src).length,
  }));
  console.log("   ", JSON.stringify(peek));
  check("peek shows name + items", peek.name === "Roblox" && peek.tiles > 0 && peek.imgs > 0);
  await page.screenshot({ path: path.join(OUT, "peek.png"), clip: { x: 0, y: 80, width: 520, height: 420 } });
  await page.mouse.move(900, 700);
  await page.waitForTimeout(600);
  check("peek hides on mouse leave", await page.evaluate(() => !document.querySelector("#rx-peek.rx-show")));

  check("no uncaught page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  console.log("FAIL  exception:", e.message); results.push(false);
} finally {
  await ctx.close();
  fs.rmSync(userDir, { recursive: true, force: true });
}
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED");
process.exit(results.every(Boolean) ? 0 : 1);
