// Banned players: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/communities/banned.browser.mjs
// Breaks if: the error page sends you on for someone who isn't banned or a second time, a hidden list reads as empty, a friend's name is read as HTML,
// Roblox's error stays visible, or the search card is missing, not first, or lost after Roblox redraws.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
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
const b = await openBrowser();
try {
  const log = [], all = routes(log, [], over);
  /** What the browser tells the worker when a tab goes to a profile. */
  const visit = (page, uid) => b.worker.evaluate(async ([u, id]) => { const [t] = await chrome.tabs.query({ url: `${u.split("?")[0]}*` }); await chrome.storage.session.set({ [`rx.bp.${t.id}`]: { uid: id, t: Date.now() } }); }, [page.url(), uid]);
  const page = await b.page("/request-error?code=404", errorPage, all);
  await visit(page, 55); await page.reload(); await page.waitForTimeout(1000);
  assert.match(page.url(), /request-error/, "not banned: stays");
  await page.reload(); await page.waitForTimeout(800);
  assert.equal(log.filter((l) => l.includes("users/55")).length, 1, "one visit, one question");
  await visit(page, 66); await page.reload(); await page.waitForURL(/\/banned-users\/66\/profile/);

  const box = page.locator("#rx-banned");
  await box.getByRole("heading", { name: "User 66" }).waitFor();
  assert.equal(await page.getByText("Something went wrong").isVisible(), false);
  for (const t of ["Banned", "Joined Apr 22, 2015", "ID 66", "hello <b>you</b>"]) await box.getByText(t, { exact: true }).first().waitFor();
  await box.getByText("Cool Hat").waitFor(); await box.getByRole("heading", { name: "Games (2+)" }).scrollIntoViewIfNeeded();
  await box.getByText("Bud <i>dy</i>").waitFor(); await box.getByText("1.2M visits").waitFor();
  await box.getByText("Roblox did not share the groups of this player with you.").waitFor();
  assert.deepEqual(await box.locator("h2").allInnerTexts(), ["Currently Wearing", "Friends (1)", "Groups", "Games (2+)"]);
  await page.close();

  const results = `<div id="react-player-search-web-app"><div><div class="player-search-results-grid"><article class="player-search-card">Someone</article></div></div></div>`;
  const search = await b.page("/search/users?keyword=BannedGuy", results, all), first = () => search.waitForFunction(() => document.querySelector(".player-search-results-grid").firstElementChild?.id === "rx-sb-card");
  await first();
  assert.equal(await search.locator("#rx-sb-card a").getAttribute("href"), "https://www.roblox.com/banned-users/66/profile");
  await search.evaluate(() => { document.querySelector(".player-search-results-grid").innerHTML = '<article class="player-search-card">Someone</article>'; });
  await first();
  const none = await b.page("/search/users?keyword=Nobody", results, all); await none.waitForTimeout(1000);
  assert.equal(await none.locator("#rx-sb-card").count(), 0);
  console.log("banned: ok"); // leaks: Roblox's renderer fails here on purpose
} finally { await b.close(); }
