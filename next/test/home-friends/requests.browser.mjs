// The Requests tab in the built extension, everything mocked: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/home-friends/requests.browser.mjs
// Breaks if: Roblox is asked before the tab is open, a date lands on another person, a filter hides the wrong request, or the panel stays when the tab closes.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { closeWelcome, shown as whole } from "../discover-chat/world.mjs";
import { friendRoutes, homeRoutes, tabbedPage, steps, wrong } from "./mocks.mjs";

const b = await openBrowser();
try {
  await closeWelcome(b.ctx); // a tab over ours draws no frames, so nothing would fade in or out
  const log = [], page = await b.page("/users/friends", tabbedPage(), homeRoutes(log, friendRoutes(log)));
  const { step, done } = steps("requests", b);
  let names, has, all = [];

  await step("nothing is asked on the Friends tab", async () => {
    await page.locator("#rx-fc-bar").waitFor();
    assert.equal(log.some((l) => l.startsWith("requests")), false, "nothing is asked on the Friends tab");
  });

  await step("dates on the cards", async () => {
    await page.evaluate(() => { location.hash = "#!/friend-requests"; });
    await page.waitForFunction(() => document.querySelectorAll(".rx-rq-sent").length === 4, null, { timeout: 8000 });
    assert.equal(await page.locator("#rx-fc-bar").count(), 0, "the friends bar is gone");
    const sent = await page.$$eval("li.avatar-card", (l) => Object.fromEntries(l.map((e) => [e.id, e.querySelector(".rx-rq-sent").textContent])));
    assert.match(sent[201], /yesterday|1 day/i); assert.match(sent[202], /9 days|1 week/i);
  });

  await step("names in the panel", async () => {
    await page.getByRole("button", { name: "Sort and filter" }).click();
    names = () => page.locator(".who a").allTextContents(), has = async (want) => { for (let i = 0; i < 40 && (await names()).join() !== want; i++) await page.waitForTimeout(100); assert.equal((await names()).join(), want); };
    await page.locator(".who a").first().waitFor(); assert.equal((await names()).some((n) => /^User \d/.test(n)), false, "no number stands in for a name that is on its way");
    await page.locator(".who a").nth(3).waitFor(); await whole(page.locator(".who a").nth(3));
    all = await names(); assert.equal(all.length, 4); assert.ok(all.every((n) => n && !/^User \d/.test(n)), "names come from the users service: the requests list has none");
  });

  await step("hide banned", async () => {
    await page.getByRole("checkbox", { name: "Hide banned" }).click(); await has(all.filter((n) => !/banhammer/.test(n)).join());
  });

  await step("only Roblox Staff", async () => {
    await page.getByRole("button", { name: /^Roblox Staff/ }).click(); await has(all.filter((n) => /popular/.test(n)).join());
  });

  await step("the panel closes with its tab", async () => {
    await page.evaluate(() => { location.hash = "#!/friends"; });
    await page.locator("#rx-fc-bar").waitFor(); await page.waitForTimeout(600);
    const left = page.getByRole("dialog", { name: "Friend requests" }), n = await left.count();
    // still there: `inert` means it was told to close and its fade never ended, a button that is still there means the change of tab was not noticed, no frames means another tab covers ours
    const why = n ? JSON.stringify({
      inert: await left.first().evaluate((d) => d.inert), button: await page.locator("#rx-friends").count(), tabs: b.ctx.pages().map((p) => p.url().slice(0, 60)),
      frames: await page.evaluate(() => new Promise((ok) => { const t = setTimeout(() => ok(false), 1000); requestAnimationFrame(() => { clearTimeout(t); ok(true); }); })),
      fade: await left.first().evaluate((d) => d.querySelector(".k-wn").getAnimations().map((a) => [a.playState, a.currentTime, a.effect.getTiming().duration])), warnings: b.errors.slice(-3),
    }) : "";
    assert.deepEqual([n, await page.locator(".rx-rq-sent").count()], [0, 0], `the panel closes with its tab. ${why}`);
    assert.equal(log.some((l) => /^POST/.test(l)), false, "reads only");
    assert.deepEqual(wrong(b), []);
  });
  done();
} finally { await b.close(); }
