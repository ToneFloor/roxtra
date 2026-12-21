// A community page: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/communities/community.browser.mjs
// Breaks if: a pill is missing, wrong or in another sequence, hidden games lists public ones, a section you hid comes back after a reload or is drawn for a
// moment first, or switching everything off leaves something behind.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { communityPage, GID, routes } from "./mocks.mjs";

const b = await openBrowser();
try {
  const all = routes(), at = `/communities/${GID}/x`, page = await b.page(at, communityPage, all);
  await page.locator(".rx-gx-visits").waitFor(); await page.locator(".rx-gx-funds").waitFor();
  assert.equal((await page.locator(".rx-gx-created").innerText()).trim(), "Created Oct 31, 2014");
  const pills = () => page.$$eval(".profile-insights-container>*", (l) => l.sort((x, y) => x.getBoundingClientRect().x - y.getBoundingClientRect().x).map((x) => x.innerText.trim()));
  assert.deepEqual(await pills(), ["47.3K Members", "1,234 Place Visits", "R$ 12,345 (private)", "Hidden games", "Check members"]);
  await page.locator(".rx-gx-hidden").click();
  const win = page.locator("dialog[open]").first();
  await win.getByText("Secret B").waitFor(); assert.equal(await win.getByText("Zulu Obby").count(), 0);
  await win.getByText("Show all games").click(); await win.getByText("Zulu Obby").waitFor();
  await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));

  // layout
  await page.locator("#rx-cl-btn").click();
  const pop = page.locator("#rx-cl-lay");
  await pop.locator('[data-key="group-payouts"]').getByText("Payouts").waitFor();
  await pop.getByRole("switch", { name: "Show Payouts" }).or(pop.getByLabel("Show Payouts")).first().click();
  await page.waitForFunction(() => !document.querySelector("group-payouts").offsetHeight);
  await pop.locator('[data-key="group-games"] [data-rx-grip]').focus();
  for (const k of ["Space", "ArrowUp", "Space"]) { await page.keyboard.press(k); await page.waitForTimeout(150); }
  const upside = () => { const y = (t) => document.querySelector(t).getBoundingClientRect().y; return y("group-games") < y("group-announcements"); };
  await page.waitForFunction(upside);
  await b.ctx.addInitScript(() => { const f = window.__seen = []; const go = () => { const p = document.querySelector("group-payouts"); if (p?.offsetHeight) f.push(1); if (performance.now() < 3000) requestAnimationFrame(go); }; go(); });
  const again = await b.page(at, communityPage, all);
  await again.waitForFunction(upside); await again.waitForTimeout(500);
  assert.deepEqual(await again.evaluate(() => window.__seen), [], "a hidden section never shows, not even for one frame");

  await b.set(Object.fromEntries(["createdDate", "placeVisits", "fundsPill", "hiddenGames", "memberCheck", "layout", "listTools", "folders"].map((k) => [`groups.${k}`, false])));
  const off = await b.page(at, communityPage, all); await off.waitForTimeout(1200);
  assert.equal(await off.locator("[class*=rx-gx],[class*=rx-gl],[id^=rx-gl],[id^=rx-cl]").count(), 0); assert.ok(await off.evaluate(() => document.querySelector("group-payouts").offsetHeight > 0));
  assert.deepEqual(b.leaks, []); assert.deepEqual(b.errors, []);
  console.log("community: ok");
} finally { await b.close(); }
