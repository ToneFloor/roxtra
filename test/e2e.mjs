// E2E smoke test: loads the built extension into Chromium; Roblox's own data for the hover card is live, the avatar answers are recorded.
// Run: node next/build.mjs --test && RX_OUT=dist-next-test node test/e2e.mjs
import path from "node:path";
import fs from "node:fs";
import { launchTempContext } from "./temp-profile.mjs";
import { closeInstallTab, until } from "../next/test/settings-ui/page.mjs";
import { installAvatarMocks } from "./fixtures/outfits/mock.mjs";
import { routeProfiles } from "./fixtures/profile.mjs";

const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots");
fs.mkdirSync(OUT, { recursive: true });

const ctx = await launchTempContext("rx-prof-", {
  channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${extra}`); };

try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent("serviceworker", { timeout: 15000 }).catch(() => null);
  check("extension loaded (service worker up)", !!sw);
  await closeInstallTab(ctx);

  // avatar.roblox.com answers from recorded real responses (logged out it allows ~1 request/min); the rest is live
  await installAvatarMocks(ctx, { noMore: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 1) Profile page: see e2e-profile.mjs and e2e-outfits.mjs. A stand-in here, it only has to host the peek link.
  await routeProfiles(page);
  await page.goto("https://www.roblox.com/users/156/profile", { waitUntil: "domcontentloaded", timeout: 45000 });

  // 2) Hover peek: inject a user link (works on any page) and hover it
  await page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "/users/1/profile"; a.textContent = "hover me"; a.id = "t-link";
    a.style.cssText = "position:fixed;top:120px;left:60px;z-index:99999;background:#fff;padding:6px";
    document.body.append(a);
  });
  await page.hover("#t-link");
  const card = page.locator("#rx-peek:popover-open"), items = card.locator('a[href*="/catalog/"], a[href*="/bundles/"]');
  await card.getByText("@Roblox", { exact: true }).waitFor({ timeout: 15000 }).catch(() => {});
  check("peek card appears on hover", await card.count() === 1);
  await until(() => items.locator("img").count(), Boolean, 5000);
  await page.waitForTimeout(500);
  const peek = {
    name: await card.getByText("Roblox", { exact: true }).count() > 0 ? "Roblox" : (await card.innerText().catch(() => "")).slice(0, 80),
    tiles: await items.count(),
    imgs: await items.locator("img").evaluateAll((list) => list.filter((i) => i.src).length),
  };
  console.log("   ", JSON.stringify(peek));
  check("peek shows name + items", peek.name === "Roblox" && peek.tiles > 0 && peek.imgs > 0);
  await page.screenshot({ path: path.join(OUT, "peek.png"), clip: { x: 0, y: 80, width: 520, height: 420 } });
  await page.mouse.move(900, 700);
  await page.waitForTimeout(600);
  check("peek hides on mouse leave", await card.count() === 0);

  check("no uncaught page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  console.log("FAIL  exception:", e.message); results.push(false);
} finally {
  await ctx.close();
}
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED");
process.exit(results.every(Boolean) ? 0 : 1);
