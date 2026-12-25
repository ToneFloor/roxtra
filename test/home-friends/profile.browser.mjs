// The profile header in the built extension, everything mocked: node build.mjs --test && RX_OUT=dist-test node test/home-friends/profile.browser.mjs
// Breaks if: Roblox's Unfriend, a cancelled request or a trusted friend request goes out before a real Yes or twice, the window names somebody the page made up,
// or a control shows while its switch is off.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { closeWelcome, shown as whole } from "../discover-chat/world.mjs";
import { friendRoutes, homeRoutes, ME, profilePage, profileRoutes, put, stored, THEM, steps, wrong } from "./mocks.mjs";

const TRACK = `roxtra.friends.track@${ME}`, sentOnly = (log) => log.filter((l) => /^POST/.test(l));
const press = async (at) => { await at.waitFor(); await whole(at); await at.click(); }; // our buttons fade in: a press on something half visible does not count
const b = await openBrowser();
try {
  await closeWelcome(b.ctx); // a tab over ours draws no frames, so nothing would fade in or out
  await put(b, { [`roxtra.tags.cats@${ME}`]: { defs: [{ id: "c1", name: "Family", color: "#3d7fd9" }], assign: { [THEM]: ["best", "c1"] }, titles: { [THEM]: "brother" } }, [TRACK]: { snapshot: [{ id: THEM, name: "Them" }, { id: 43, name: "x" }], gone: [] } });
  const log = [], world = { friend: true, status: "RequestSent", trust: "Friends" }, routes = { ...homeRoutes(log), ...friendRoutes(log), ...profileRoutes(log, world) };
  let page = await b.page(`/users/${THEM}/profile`, profilePage(), routes);
  const unfriended = () => page.evaluate(() => window.unfriended), ask = page.getByRole("alertdialog");
  const { step, done } = steps("profile", b, async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(400); });
  let ask2, cancel;

  await step("the row of tags", async () => {
    const row = page.locator("#rx-tags"); await row.getByText("Video Star").waitFor();
    assert.match((await row.locator(".row").innerText()).replace(/\s+/g, " "), /brother.*Best friend.*Video Star.*Family/);
    assert.equal(await page.locator('[data-rx="cancel-request"],[data-rx="trusted"]').count(), 0, "both are off by default");
    assert.equal(log.some((l) => l.startsWith("live")), false, "and ask nothing");
  });

  await step("the question before Unfriend", async () => {
    await page.locator("#more").click(); await page.getByRole("menuitem").click(); await ask.waitFor();
    const words = await ask.innerText(); assert.ok(words.includes("@them") && !words.includes("Someone else"), words);
    assert.equal(await unfriended(), 0, "nothing before the answer");
    await ask.getByRole("button", { name: "Cancel" }).click(); await ask.waitFor({ state: "detached" }); assert.equal(await unfriended(), 0);
    await page.getByRole("menuitem").click(); await ask.getByRole("button", { name: "Unfriend" }).click();
    await page.getByText(/^Unfriended .+\. Roblox/).waitFor(); await page.waitForTimeout(500);
    assert.deepEqual([sentOnly(log), await unfriended()], [["POST unfriend 42"], 0], "sent once for the person in the question; Roblox's button may belong to somebody else and is never pressed");
    log.length = 0;
    assert.deepEqual((await stored(b, TRACK)).snapshot.map((f) => f.id), [43], "you did it: never listed as gone");
  });

  await step("the Unfriend question follows its setting on the same page", async () => {
    // friends.unfriendNotice stays on, so the feature is not started again
    await b.set({ "friends.confirmUnfriend": false }); await page.waitForTimeout(300);
    await page.getByRole("menuitem").click(); await page.waitForTimeout(600);
    assert.deepEqual([await ask.count(), await unfriended(), sentOnly(log)], [0, 1, []], "off: Roblox's own button works at once and we send nothing");
    await b.set({ "friends.confirmUnfriend": true }); await page.waitForTimeout(300);
    await page.getByRole("menuitem").click(); await ask.waitFor();
    await ask.getByRole("button", { name: "Cancel" }).click(); await ask.waitFor({ state: "detached" }); assert.equal(await unfriended(), 1, "on again: it asks again");
  });

  await step("trusted friend", async () => {
    await b.set({ "friends.trusted": true, "friends.cancelRequest": true });
    const add = page.locator('[data-rx="trusted"]').getByRole("button"); // Friends: one thing to do
    await press(add); await ask.waitFor();
    assert.deepEqual(sentOnly(log), []);
    await ask.getByRole("button", { name: "Cancel" }).click(); await ask.waitFor({ state: "detached" }); assert.deepEqual(sentOnly(log), []);
    await press(add); await ask.locator("footer button").last().click();
    await page.waitForTimeout(1200);
    assert.equal(sentOnly(log).length, 1); assert.match(sentOnly(log)[0], /send-trusted-friend-request/);
    await page.close();
  });

  await step("cancel a request: No", async () => {
    log.length = 0;
    page = await b.page(`/users/${THEM}/profile`, profilePage({ state: "pending" }), routes);
    ask2 = page.getByRole("alertdialog"), cancel = page.locator('[data-rx="cancel-request"]').getByRole("button");
    await press(cancel); await ask2.locator("footer button").first().click(); await ask2.waitFor({ state: "detached" });
    assert.deepEqual(sentOnly(log), []);
  });

  await step("each button follows its own setting on the same page", async () => {
    const trusted = page.locator('[data-rx="trusted"]').getByRole("button");
    await trusted.waitFor();
    await b.set({ "friends.cancelRequest": false }); await cancel.waitFor({ state: "detached" }); assert.equal(await trusted.count(), 1, "the other one stays");
    await b.set({ "friends.cancelRequest": true }); await cancel.waitFor();
    await b.set({ "friends.trusted": false }); await trusted.waitFor({ state: "detached" }); assert.equal(await cancel.count(), 1, "the other one stays");
    await b.set({ "friends.trusted": true }); await trusted.waitFor(); await whole(trusted);
    assert.deepEqual(sentOnly(log), [], "a flip sends nothing");
  });

  await step("cancel a request: they accepted meanwhile", async () => {
    world.status = "Friends"; // they accepted meanwhile
    await press(cancel); await ask2.getByRole("button", { name: "Cancel request" }).click();
    await page.locator('[data-rx="cancel-request"]').getByRole("status").waitFor();
    assert.deepEqual([log.includes("live status"), sentOnly(log)], [true, []], "asked again, and a new friend is not removed");
  });

  await step("a label switched on later is looked up then", async () => {
    await b.set({ "tags.star": false, "tags.staff": false }); await put(b, { "roxtra.tags.cache": {} });
    const later = await b.page(`/users/${THEM}/profile`, profilePage(), routes), row = later.locator("#rx-tags");
    await row.getByText("Family").waitFor(); assert.equal(await row.getByText("Video Star").count(), 0);
    await b.set({ "tags.star": true }); await row.getByText("Video Star").waitFor({ timeout: 5000 }); await b.set({ "tags.staff": true }); await later.close();
  });

  await step("your own profile has nothing to sort", async () => {
    const mine = await b.page(`/users/${ME}/profile`, profilePage(), { ...routes, [`https://users.roblox.com/v1/users/${ME}`]: { id: ME, name: "me", created: "2015-01-01T00:00:00Z", isBanned: false }, "https://groups.roblox.com/v1/users/*/groups/roles*": async () => { await new Promise((r) => setTimeout(r, 1000)); return { json: { data: [] } }; } });
    const line = mine.locator('#rx-tags'); await line.waitFor({ state: "attached" });
    assert.deepEqual([await line.evaluate((e) => e.offsetHeight), await mine.getByRole("button", { name: "Category" }).count()], [0, 0], "no button and no empty line, also while Roblox is asked");
    await mine.waitForTimeout(1500); assert.equal(await line.evaluate((e) => e.offsetHeight), 0, "nor once it answered"); await mine.close();
  });

  await step("nothing else was sent", async () => {
    assert.deepEqual(wrong(b), []);
  });
  done();
} finally { await b.close(); }
