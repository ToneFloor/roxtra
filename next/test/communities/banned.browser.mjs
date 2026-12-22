// Banned players: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/communities/banned.browser.mjs
// Breaks if: the error page sends you on for someone who isn't banned or a second time, a hidden list reads as empty, a friend's name is read as HTML,
// Roblox's error stays visible, or the search card is missing, not first, or lost after Roblox redraws.
import { run, sameAs } from "./kit.mjs";
import { errorPage, routes } from "./mocks.mjs";

const user = (id, isBanned) => ({ id, name: `user${id}`, displayName: `User ${id}`, created: "2015-04-22T22:38:02Z", description: "hello <b>you</b>", isBanned });
const over = {
  "https://users.roblox.com/v1/users/66": user(66, true), "https://users.roblox.com/v1/users/55": user(55, false),
  "https://users.roblox.com/v1/users": { data: [{ id: 31, name: "buddy", displayName: "Bud <i>dy</i>" }] },
  "https://users.roblox.com/v1/usernames/users": (q) => ({ json: { data: q.postDataJSON().usernames[0] === "BannedGuy" ? [{ id: 66, name: "BannedGuy" }] : [] } }),
  "https://friends.roblox.com/v1/users/66/friends": { data: [{ id: 31, name: "", displayName: "" }] },
  "https://groups.roblox.com/v1/users/66/groups/roles*": () => ({ status: 403 }),
  "https://games.roblox.com/v2/users/66/games*": { data: [{ id: 5, name: "Zero", rootPlace: { id: 55 }, placeVisits: 0 }, { id: 6, name: "Top game", rootPlace: { id: 66 }, placeVisits: 1_250_000 }], nextPageCursor: "x" },
  "https://avatar.roblox.com/v1/users/*/avatar": { playerAvatarType: "R15", assets: [{ id: 1001, name: "Cool Hat", assetType: { id: 8, name: "Hat" } }, { id: 1003, name: "Shirt of Doom", assetType: { id: 11, name: "Shirt" } }], scales: {}, bodyColors: {} },
  "https://avatar.roblox.com/v2/avatar/users/*/avatar": { playerAvatarType: "R15", assets: [{ id: 1001, name: "Cool Hat", assetType: { id: 8, name: "Hat" } }, { id: 1003, name: "Shirt of Doom", assetType: { id: 11, name: "Shirt" } }], scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((k) => [`${k}Color3`, "AF9483"])) },
  "https://avatar.roblox.com/v1/avatar/render": () => ({ status: 500 }), "https://catalog.roblox.com/*": { data: [{ id: 1001, itemType: "Asset", name: "Cool Hat", price: 75 }] },
};
await run("banned", {}, async (b, check, step) => {
  const same = sameAs(check), log = [], all = routes(log, [], over);
  /** What the browser tells the worker when a tab goes to a profile. */
  const visit = (page, uid) => b.worker.evaluate(async ([u, id]) => { const t = (await chrome.tabs.query({ url: `${u.split("?")[0]}*` })).find((x) => x.url === u); await chrome.storage.session.set({ [`rx.bp.${t.id}`]: { uid: id, t: Date.now() } }); }, [page.url(), uid]);
  // the visit is there before the error page opens, as in a real browser: an error page that is still starting would use it up
  await step("not banned", async () => {
    const page = await b.page("/info/1", errorPage, all);
    await visit(page, 55); await page.goto("https://www.roblox.com/request-error?code=404&n=1"); await page.waitForTimeout(1500);
    check("stays on Roblox's error page", /request-error/.test(page.url()), page.url());
    await page.reload(); await page.waitForTimeout(1000);
    same("one visit, one question", log.filter((l) => l.includes("users/55")).length, 1);
  });

  await step("banned", async () => {
    const page = await b.page("/info/2", errorPage, all), box = page.locator("#rx-banned"), says = (t) => box.getByText(t, { exact: true }).first().waitFor();
    await visit(page, 66); await page.goto("https://www.roblox.com/request-error?code=404&n=2"); await page.waitForURL(/\/banned-users\/66\/profile/);
    await box.getByRole("heading", { name: "User 66" }).waitFor();
    check("Roblox's error is out of sight", !(await page.getByText("Something went wrong").isVisible()));
    for (const t of ["Banned", "Joined Apr 22, 2015", "ID 66", "hello <b>you</b>"]) await says(t);
    // each part is asked for when it is almost on screen, and only cards near the screen are drawn: go there, then look
    for (const [part, text] of [["wearing", "Cool Hat"], ["friends", "Bud <i>dy</i>"], ["groups", "Roblox did not share the communities of this player with you."], ["games", "1.2M visits"]]) await step(`banned: ${part}`, async () => {
      await box.locator(`[data-rx-section=${part}]`).evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" })); await says(text);
    });
    same("the parts, in order", await box.locator("h2").allInnerTexts(), ["Currently Wearing", "Friends (1)", "Communities", "Games (2+)"]);
  });

  const results = `<div id="react-player-search-web-app"><div><div class="player-search-results-grid"><article class="player-search-card">Someone</article></div></div></div>`;
  await step("People search", async () => {
    const page = await b.page("/search/users?keyword=BannedGuy", results, all), first = () => page.waitForFunction(() => document.querySelector(".player-search-results-grid").firstElementChild?.id === "rx-sb-card");
    await first();
    same("the card goes to our page", await page.locator("#rx-sb-card a").getAttribute("href"), "https://www.roblox.com/banned-users/66/profile");
    await page.evaluate(() => { document.querySelector(".player-search-results-grid").innerHTML = '<article class="player-search-card">Someone</article>'; });
    await first(); // Roblox drew its results again
  });
  await step("People search: nobody", async () => {
    const page = await b.page("/search/users?keyword=Nobody", results, all); await page.waitForTimeout(1500);
    check("no card", await page.locator("#rx-sb-card").count() === 0);
  });
});
