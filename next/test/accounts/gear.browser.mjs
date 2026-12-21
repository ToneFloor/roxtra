// "ROXTRA settings", "Creator dashboard" and "Layout" in Roblox's gear menu, built extension, all mocked:
// node next/build.mjs --test && node next/test/accounts/gear.browser.mjs
// Breaks if: an entry is missing, out of order or shown while its setting is off, the arrow keys skip one, a press doesn't lead to our settings,
// "Layout" doesn't open its editor on the spot, or Roblox's own entries are changed.
import assert from "node:assert/strict";
import { openAccounts } from "./mocks.mjs";

const b = await openAccounts({ "layout.editor": true, "creator.enabled": true, "creator.gearItem": true, "settings.inRoblox": true, "settings.gearItem": true }), SHOTS = process.env.SHOTS;
try {
  await b.signIn("alice");
  const site = await b.site(); await site.waitForTimeout(300); await site.bringToFront();
  const open = async () => { await site.hover("#navbar-settings button"); await site.waitForTimeout(500); await site.click("#navbar-settings button"); await site.locator("#sw").waitFor(); await site.waitForTimeout(200); };
  const items = () => site.locator("[role=menuitem]").evaluateAll((l) => l.map((e) => e.textContent.trim())), shut = async () => { await site.click("#navbar-settings button"); await site.locator("#sw").waitFor({ state: "detached" }); };

  await open(); if (SHOTS) await site.screenshot({ path: `${SHOTS}/g-menu.png` });
  assert.deepEqual(await items(), ["Settings", "ROXTRA settings", "Creator dashboard", "Layout", "Switch Accounts", "Logout"]);
  assert.equal(await site.locator("[role=menuitem]").first().getAttribute("href"), "https://www.roblox.com/my/account", "Roblox's own is untouched");
  await site.locator("[role=menuitem]").first().focus(); await site.keyboard.press("ArrowDown"); await site.keyboard.press("ArrowDown"); assert.equal(await site.evaluate(() => document.activeElement.textContent.trim()), "Creator dashboard");
  await site.keyboard.press("End"); assert.equal(await site.evaluate(() => document.activeElement.id), "out");
  await shut();

  await b.set({ "creator.gearItem": false }); await open(); assert.ok(!(await items()).includes("Creator dashboard")); await shut();
  await open(); await site.locator("[data-rx-gear-layout]").click(); await site.locator("#sw").waitFor({ state: "detached" }); await site.waitForTimeout(700); if (SHOTS) await site.screenshot({ path: `${SHOTS}/g-layout.png` });
  assert.equal(new URL(site.url()).pathname, "/home", "Layout opens here, without leaving the page");
  await site.reload(); await open(); await Promise.all([site.waitForURL(/\/my\/account/), site.locator("[data-rx-gear]").click()]);
  // all off: nothing of ours in the menu
  await b.set({ "settings.gearItem": false, "layout.editor": false }); await site.goto("https://www.roblox.com/home"); await open(); assert.deepEqual(await items(), ["Settings", "Switch Accounts", "Logout"]);
  assert.deepEqual(b.errors, []);
  console.log("Gear menu: ok");
} finally { await b.close(); }
