// A community page: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/communities/community.browser.mjs
// Breaks if: a pill is missing, wrong or in another sequence, hidden games lists public ones, a section you hid comes back after a reload or is drawn for a
// moment first, or switching everything off leaves something behind.
import { noWindow, press, run, sameAs, until } from "./kit.mjs";
import { communityPage, GID, routes } from "./mocks.mjs";

await run("community", {}, async (b, check, step) => {
  const same = sameAs(check), all = routes(), at = `/communities/${GID}/x`, page = await b.page(at, communityPage, all);
  await step("pills", async () => {
    await page.locator(".rx-gx-visits").waitFor(); await page.locator(".rx-gx-funds").waitFor();
    same("the day it was made", (await page.locator(".rx-gx-created").innerText()).trim(), "Created Oct 31, 2014");
    const pills = () => page.$$eval(".profile-insights-container>*", (l) => l.sort((x, y) => x.getBoundingClientRect().x - y.getBoundingClientRect().x).map((x) => x.innerText.trim()));
    same("the pills, in order", await pills(), ["47.3K Members", "1,234 Place Visits", "R$ 12,345 (private)", "Hidden games", "Check members"]);
  });

  await step("hidden games", async () => {
    await press(page.locator(".rx-gx-hidden"));
    const win = page.locator("dialog[open]").first();
    await win.getByText("Secret B").waitFor(); check("only the hidden game", await win.getByText("Zulu Obby").count() === 0);
    await press(win.getByRole("switch", { name: "Show all games" })); await win.getByText("Zulu Obby").waitFor();
    await page.keyboard.press("Escape"); await noWindow(page);
  });

  const upside = () => { const y = (t) => document.querySelector(t).getBoundingClientRect().y; return y("group-games") < y("group-announcements"); };
  await step("editing the layout", async () => {
    await press(page.locator("#rx-cl-btn").getByRole("button", { name: "Edit layout", exact: true }));
    const pop = page.locator("#rx-cl-lay");
    await pop.locator('[data-key="group-payouts"]').getByText("Payouts").waitFor();
    await press(pop.getByRole("switch", { name: "Show Payouts" }));
    await page.waitForFunction(() => !document.querySelector("group-payouts").offsetHeight);
    await pop.locator('[data-key="group-games"] [data-rx-grip]').focus();
    for (const k of ["Space", "ArrowUp", "Space"]) { await page.keyboard.press(k); await page.waitForTimeout(150); }
    await page.waitForFunction(upside);
  });
  await step("the layout after a reload", async () => {
    await b.ctx.addInitScript(() => { const f = window.__seen = []; const go = () => { const p = document.querySelector("group-payouts"); if (p?.offsetHeight) f.push(1); if (performance.now() < 3000) requestAnimationFrame(go); }; go(); });
    const again = await b.page(at, communityPage, all);
    await again.waitForFunction(upside); await again.waitForTimeout(500);
    same("a hidden section never shows, not even for one frame", await again.evaluate(() => window.__seen), []);
  });

  await step("everything off", async () => {
    await b.set(Object.fromEntries(["createdDate", "placeVisits", "fundsPill", "hiddenGames", "memberCheck", "layout", "listTools", "folders"].map((k) => [`groups.${k}`, false])));
    await page.waitForTimeout(500); // the open tabs forget the layout too
    const off = await b.page(at, communityPage, all); await off.waitForTimeout(1200);
    same("nothing of ours is left", await off.locator("[class*=rx-gx],[class*=rx-gl],[id^=rx-gl],[id^=rx-cl]:not(style)").evaluateAll((l) => l.map((e) => e.id || e.className)), []);
    check("no layout is drawn", await off.evaluate(() => !document.getElementById("rx-cl")?.textContent && document.querySelector("group-payouts").offsetHeight > 0));
    await until("the open tab too", () => page.evaluate(() => document.querySelector("group-payouts").offsetHeight > 0));
  });
});
