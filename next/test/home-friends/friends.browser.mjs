// Your own friends list in the built extension, everything mocked: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/home-friends/friends.browser.mjs
// Breaks if: pins, titles or categories are lost or land on another person, a filter asks Roblox before it is used, an unknown count says 0, people you removed
// come back as "no longer your friends", or a removal sends more, or other, requests than the window showed.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { closeWelcome, shown as whole } from "../discover-chat/world.mjs";
import { friendRoutes, friendsPage, homeRoutes, ME, put, stored, steps, wrong } from "./mocks.mjs";

const PINS = `roxtra.friends.pins@${ME}`, CATS = `roxtra.tags.cats@${ME}`, TRACK = `roxtra.friends.track@${ME}`;
const until = (page, run, arg) => page.waitForFunction(run, arg, { timeout: 8000 });
const b = await openBrowser({ settings: { "friends.bulkUnfriend": true } });
try {
  await closeWelcome(b.ctx); // a tab over ours draws no frames, so nothing would fade in or out
  await put(b, {
    [PINS]: [110, 103], [`rx.nt.lastSeen@${ME}`]: { 106: Date.now() - 3 * 3_600_000 },
    [TRACK]: { snapshot: [{ id: 101, name: "Zed Z" }, { id: 901, name: "Old Pal" }], gone: [{ id: 902, name: "", at: Date.now() - 86_400_000 }] },
    [CATS]: { defs: [{ id: "c1", name: "Family", color: "#3d7fd9" }, { id: "c2", name: "Duo", color: "#c2410c" }, { id: "c3", name: "Trade", color: "#2e9e4f" }], assign: { 102: ["best", "c1", "c2", "c3"], 105: ["c2"] }, titles: { 101: "brother" } },
  });
  const log = [], page = await b.page("/users/friends", friendsPage(), { ...homeRoutes(log, friendRoutes(log)), "https://friends.roblox.com/v1/users/*/trusted-friends": () => ({ status: 500 }) });
  const shown = () => page.evaluate(() => [...document.querySelectorAll("li.avatar-card")].filter((e) => e.getBoundingClientRect().width).sort((x, y) => x.style.order - y.style.order).map((e) => e.id).join());
  const shows = (want) => until(page, (w) => [...document.querySelectorAll("li.avatar-card")].filter((e) => e.getBoundingClientRect().width).sort((x, y) => x.style.order - y.style.order).map((e) => e.id).join() === w, want).catch(async () => assert.equal(await shown(), want));
  const bar = page.locator("#rx-fc-bar"), chip = (key) => bar.locator(`[data-key="${key}"]`), card = (id) => page.locator(`li[id="${id}"]`);
  const { step, done } = steps("friends", b, async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(400); });

  await step("the cards and the bar", async () => {
    await shows("110,103,101,102,104,105,106,107,108,109,111,112,666");
    assert.equal(await card(101).locator(".rx-fc-title").innerText(), "brother");
    assert.deepEqual(await card(102).locator(".rx-fc-tags>span").allInnerTexts(), ["Family", "Duo", "+1"]);
    assert.match(await card(106).locator(".rx-fc-seen").innerText(), /^Seen 3 h ago$/);
    assert.equal(await chip("all").innerText(), "All 13"); assert.equal(await chip("cat:c2").innerText(), "Duo 2");
    assert.equal(await chip("online").innerText(), "Online", "not asked yet: no number, never 0");
    assert.equal(log.some((l) => l.startsWith("status")), false, "nobody's status is asked before a filter needs it");
  });

  await step("organize one friend", async () => {
    await card(105).hover(); await whole(card(105).locator(".rx-fc-btn")); await card(105).locator(".rx-fc-btn").click(); await whole(page.getByRole("dialog", { name: /^Organize / }));
    await page.getByRole("checkbox", { name: "Pin to top" }).click();
    await shows("110,103,105,101,102,104,106,107,108,109,111,112,666");
    assert.deepEqual(await stored(b, PINS), [110, 103, 105]);
    await page.getByLabel(/^Title/).fill("mate"); await page.keyboard.press("Enter");
    await until(page, () => document.querySelector('li[id="105"] .rx-fc-title')?.textContent === "mate");
    await page.getByRole("button", { name: "Manage categories" }).click();
    await page.getByPlaceholder("New category").fill("School"); await page.getByRole("button", { name: "Add" }).click();
    await until(page, () => /School/.test(document.querySelector("#rx-fc-bar").shadowRoot.textContent));
    await page.getByRole("button", { name: "Delete Duo" }).click();
    assert.equal((await stored(b, CATS)).defs.some((d) => d.name === "Duo"), true, "one press only asks");
    await page.getByRole("button", { name: /Confirm: delete Duo/ }).click();
    await until(page, () => !/Duo/.test(document.querySelector("#rx-fc-bar").shadowRoot.textContent));
    const cats = await stored(b, CATS);
    assert.deepEqual([cats.defs.map((d) => d.name), cats.assign[102], cats.titles], [["Family", "Trade", "School"], ["best", "c1", "c3"], { 101: "brother", 105: "mate" }], "only Duo is gone");
    await page.keyboard.press("Escape");
  });

  await step("filters", async () => {
    await chip("online").click(); await shows("110,103,105,101,102,104,108");
    assert.equal(log.filter((l) => l.startsWith("status")).length, 1, "one request for everybody");
    await chip("trusted").click();
    await bar.getByText("Could not load your Trusted friends from Roblox.").waitFor();
    await chip("all").click(); await shows("110,103,105,101,102,104,106,107,108,109,111,112,666");
  });

  await step("no longer your friends", async () => {
    const gone = page.locator("#rx-fc-gone");
    await gone.getByRole("button", { name: /2 people are no longer your friends/ }).click();
    await gone.getByRole("button", { name: /^Dismiss Old/ }).click();
    await gone.getByRole("button", { name: /1 person is no longer your friend/ }).waitFor();
  });

  await step("removing three", async () => {
    await bar.getByRole("button", { name: "Select friends" }).click();
    await page.evaluate(() => document.querySelector('li[id="102"]').click()); // a script marks nobody
    await card(105).click(); await card(101).locator("a.avatar-name").click(); await card(107).click();
    assert.equal(new URL(page.url()).pathname, "/users/friends", "a press on a name marks the card and does not open the profile");
    await page.evaluate(() => { document.querySelector('li[id="104"] .avatar-name').textContent = "Dee"; }); // the page lies about a name
    const window_ = page.getByRole("alertdialog");
    await page.getByRole("button", { name: "Unfriend", exact: true }).click(); await window_.waitFor();
    const words = await window_.innerText();
    for (const name of ["@dee", "@zed", "@fay"]) assert.ok(words.includes(name), `${name} in: ${words}`);
    await window_.getByRole("button", { name: "Cancel" }).click(); await window_.waitFor({ state: "detached" });
    assert.equal(log.some((l) => l.includes("unfriend")), false, "Cancel sends nothing");
    await page.getByRole("button", { name: "Unfriend", exact: true }).click(); await window_.getByRole("button", { name: "Unfriend 3" }).click();
    await shows("110,103,102,104,106,108,109,111,112,666");
    await page.waitForTimeout(1500);
    assert.deepEqual(log.filter((l) => l.includes("unfriend")).sort(), ["POST unfriend 101", "POST unfriend 105", "POST unfriend 107"]);
    const track = await stored(b, TRACK);
    assert.deepEqual([track.gone.map((g) => g.id), track.snapshot.some((f) => [101, 105, 107].includes(f.id))], [[902], false], "whom you removed yourself is never listed as gone");
  });

  await step("everything off leaves nothing", async () => {
    // everything off: nothing left
    await b.set({ "friends.categorize": false }); await page.waitForTimeout(1000);
    assert.equal(await page.locator("#rx-fc-bar,#rx-fc-gone,.rx-fc-btn,.rx-fc-tags,.rx-fc-title,.rx-fc-marks,.rx-fc-sel,li[data-rx-out],ul[data-rx-pick]").count(), 0);
    assert.deepEqual(wrong(b), []);
  });
  done();
} finally { await b.close(); }
