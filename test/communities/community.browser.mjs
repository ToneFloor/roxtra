// A community page: node build.mjs --test && RX_OUT=dist-test node test/communities/community.browser.mjs
// Breaks if: a pill is missing, wrong or in another sequence, hidden games lists public ones, a section you hid comes back after a reload or is drawn for a
// moment first, a game's tile gets no Play on hover, Edit layout can't be reached in a small window, or switching everything off leaves something behind.
import { captureLaunches, mockLaunch } from "../launch-mock.mjs";
import { noWindow, press, run, sameAs, until } from "./kit.mjs";
import { communityPage, GID, routes } from "./mocks.mjs";

await run("community", {}, async (b, check, step) => {
  await b.ctx.addInitScript(captureLaunches());
  const same = sameAs(check), all = routes(), at = `/communities/${GID}/x`, page = await b.page(at, communityPage, all);
  await mockLaunch(page, { handshake: false });
  await step("pills", async () => {
    await page.locator(".rx-gx-visits").waitFor(); await page.locator(".rx-gx-funds", { hasText: "(private)" }).waitFor(); // the balance is there first
    same("the day it was made", (await page.locator(".rx-gx-created").innerText()).trim(), "Created Oct 31, 2014");
    const pills = () => page.$$eval(".profile-insights-container>*", (l) => l.sort((x, y) => x.getBoundingClientRect().x - y.getBoundingClientRect().x).map((x) => x.innerText.trim()));
    same("the pills, in order", await pills(), ["47.3K Members", "1,234 Place Visits", "Hidden games", "Check members", "R$ 12,345 (private)"]);
  });

  await step("hidden games", async () => {
    await press(page.locator(".rx-gx-hidden"));
    const win = page.locator("dialog[open]").first();
    await win.getByText("Secret B").waitFor(); check("only the hidden game", await win.getByText("Zulu Obby").count() === 0);
    await press(win.getByRole("checkbox", { name: "Show all games" })); await win.getByText("Zulu Obby").waitFor();
    await page.keyboard.press("Escape"); await noWindow(page);
  });

  await step("the buttons on a community's games", async () => {
    const tile = page.locator("group-games li.list-item"), play = tile.nth(0).locator('.rx-tb [data-act="play"]');
    check("nothing before the hover", await page.locator(".rx-tb,.rx-qp").count() === 0);
    await tile.nth(0).hover(); await play.waitFor(); await page.waitForTimeout(300);
    const at2 = await tile.nth(0).evaluate((t) => { const o = t.querySelector(".rx-tb").getBoundingClientRect(), i = t.querySelector(".game-card-thumb-container").getBoundingClientRect(); return [o.left - i.left, o.top - i.top, o.width - i.width, o.height - i.height].map(Math.abs); });
    check("Play shows, exactly over the picture", await play.isVisible() && at2.every((n) => n < 1), at2);
    check("one Play, and the private servers beside it", await tile.nth(0).locator('[data-act="play"],.rx-qp').count() === 1 && await tile.nth(0).locator('[data-act="private"]').count() === 1);
    await page.mouse.move(5, 5); await until("they go with the pointer", async () => await page.locator(".rx-tb").count() === 0);
    await tile.nth(0).hover(); await play.waitFor(); await page.waitForTimeout(300);
    await play.click(); await until("the launch", () => page.evaluate(() => window.__launch.length > 0)); check("a press starts that game", (await page.evaluate(() => JSON.stringify(window.__launch))).includes("10"), await page.evaluate(() => JSON.stringify(window.__launch)));
  });

  const upside = () => { const y = (t) => document.querySelector(t).getBoundingClientRect().y; return y("group-games") < y("group-announcements"); };
  await step("editing the layout", async () => {
    const edit = page.locator("#rx-cl-btn").getByRole("button", { name: "Edit layout", exact: true });
    const size = await edit.boundingBox(); check("Edit layout is a small icon, not a word", size.width <= 40 && size.height <= 40, size);
    await edit.hover(); await until("its name as a tip", async () => (await edit.getAttribute("title")) === "Edit layout" || await page.getByRole("tooltip").filter({ hasText: "Edit layout" }).count() > 0);
    await press(edit);
    const pop = page.locator("#rx-cl-lay");
    await pop.locator('[data-key="group-payouts"]').getByText("Payouts").waitFor();
    await press(pop.getByRole("switch", { name: "Show Payouts" }));
    await page.waitForFunction(() => !document.querySelector("group-payouts").offsetHeight);
    check("a hidden section is dimmed in the list", await pop.locator('[data-key="group-payouts"].off').count() === 1 && await pop.locator('[data-key="group-games"].off').count() === 0);
    await pop.locator('[data-key="group-games"] [data-rx-grip]').focus();
    for (const k of ["Space", "ArrowUp", "Space"]) { await page.keyboard.press(k); await page.waitForTimeout(150); }
    await page.waitForFunction(upside);
  });
  await step("Edit layout in a small window", async () => {
    const icon = page.locator("#rx-cl-btn").getByRole("button", { name: "Edit layout" }), low = page.locator(".profile-insights-container").getByRole("button", { name: "Edit layout" }), pop = page.locator("#rx-cl-lay"), stats = pop.getByRole("switch", { name: "Show Stats and tools" });
    await page.keyboard.press("Escape"); await until("the list has closed", async () => await pop.count() === 0);
    await page.setViewportSize({ width: 882, height: 593 }); await low.waitFor(); await until("the icon has left the name's row", async () => await icon.count() === 0);
    await press(low); await press(stats); await icon.waitFor(); check("hidden with the pills, it comes back beside Roblox's buttons", await low.count() === 0);
    await page.keyboard.press("Escape"); await until("the list has closed", async () => await pop.count() === 0); // it does not go with its button
    await press(icon); await press(stats); await low.waitFor(); await page.setViewportSize({ width: 1280, height: 900 }); await icon.waitFor(); await until("the pill has left", async () => await low.count() === 0);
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
