// Charts: the row of tools, sort and filter, hiding, the block list, playlists. See world.mjs for how to run it.
// Breaks if: a hidden card is painted, sorting moves Roblox's elements, a lookup asks card by card, a script's click hides a game, the other
// account's lists change, or Undo does not bring everything back.
import { doc, ME, OTHER, put, run, shown as whole, stored, until } from "./world.mjs";

const GAMES = [["Alpha", 101, 500, 90], ["Bravo", 102, 9000, 70], ["Casino Night", 103, 20, 99], ["Delta", 104, 3000, null], ["Echo", 105, 1200, 80]];
const card = ([name, u, players, up]) => `<li class="game-card" style="width:150px;height:220px"><div class="game-card-container"><a class="game-card-link" id="${u}" href="https://www.roblox.com/games/${u + 900}/x?placeId=${u + 900}&universeId=${u}"><div style="height:140px;background:#333"></div><div class="game-card-name" title="${name}">${name}</div>
<div class="game-card-info">${up === null ? "" : `<span class="info-label vote-percentage-label">${up}%</span>`}<span class="info-label playing-counts-label">${players >= 1000 ? `${players / 1000}K` : players}</span></div></a></div></li>`;
const body = `<div id="content"><div class="games-list-header"><h1>Charts</h1></div><ul style="display:flex;gap:8px;list-style:none;padding:0">${GAMES.map(card).join("")}</ul></div>`;
const H = `roxtra.hiddenGames@${ME}`, P = `roxtra.playlists@${ME}`;

await run("charts", {}, async (b, check) => {
  await put(b, { [H]: { version: 1, items: { 105: { universeId: 105, name: "Echo", at: 1 } }, keywords: [], creators: [] }, [`roxtra.hiddenGames@${OTHER}`]: { version: 1, items: { 101: { universeId: 101, name: "Alpha", at: 1 } }, keywords: [], creators: [] } });
  const asked = [], page = await b.page("/charts", doc(body), {
    "https://games.roblox.com/v1/games/votes*": (q) => { const ids = new URL(q.url()).searchParams.get("universeIds").split(","); asked.push(ids); return { json: { data: ids.map((id) => ({ id: Number(id), upVotes: 995, downVotes: 5 })) } }; },
    "https://games.roblox.com/v1/games?*": { data: [] }, "https://thumbnails.roblox.com/*": { data: [] },
  });
  const shown = () => page.$$eval("li.game-card", (l) => l.filter((c) => getComputedStyle(c).display !== "none").sort((x, y) => (Number(x.style.order) || 0) - (Number(y.style.order) || 0)).map((c) => c.querySelector(".game-card-name").textContent));
  const same = async (what, want) => { await until(what, async () => JSON.stringify(await shown()) === JSON.stringify(want)).catch(() => {}); const got = await shown(); check(what, JSON.stringify(got) === JSON.stringify(want), got); };
  await same("this account's hidden game is gone, the other account's list does nothing", ["Alpha", "Bravo", "Casino Night", "Delta"]);
  await until("votes", () => asked.length > 0);
  check("votes are asked together", asked.length === 1 && asked[0].length >= 4, asked);
  await page.locator('.vote-percentage-label[title*="99.5% liked"]').first().waitFor();
  check("a card without a rating gets one", await page.locator('li:has([title="Delta"]) .rx-dc-like').count() === 1);

  const bar = page.locator("[data-rx-tools]");
  await bar.getByRole("button", { name: /^Sort/ }).click(); await page.getByRole("menuitemradio", { name: "Players" }).or(page.getByRole("menuitem", { name: "Players" })).or(page.getByRole("menuitemcheckbox", { name: "Players" })).first().click();
  await same("most players first", ["Bravo", "Delta", "Alpha", "Casino Night"]);
  check("Roblox's own order in the page is untouched", (await page.$$eval("li.game-card .game-card-name", (l) => l.map((e) => e.textContent))).join() === GAMES.map((g) => g[0]).join());
  await bar.getByRole("button", { name: /^Filter/ }).click(); await page.getByLabel("Players, at least").fill("400");
  await same("at least 400 players", ["Bravo", "Delta", "Alpha"]);
  await page.getByRole("button", { name: "Clear" }).click(); await page.keyboard.press("Escape");

  // hide: a script can't, a person can, and Undo brings it back
  const alpha = page.locator('li:has([title="Alpha"])');
  await alpha.hover(); const x = page.getByRole("button", { name: "Hide Alpha" }); await x.waitFor();
  await x.evaluate((e) => e.click()); await page.waitForTimeout(300);
  check("a script's click hides nothing", !(await stored(b, H)).items[101]);
  await whole(x); await x.click(); await same("hidden", ["Bravo", "Delta", "Casino Night"]);
  await page.getByRole("button", { name: "Undo" }).click(); await same("Undo", ["Bravo", "Delta", "Alpha", "Casino Night"]);

  await bar.getByRole("button", { name: /^Hidden/ }).click(); await page.getByRole("button", { name: "Unhide all" }).click();
  await until("nothing hidden", async () => !Object.keys((await stored(b, H)).items).length);
  await page.getByRole("button", { name: "Undo" }).click(); await until("all back", async () => !!(await stored(b, H)).items[105]);
  check("Unhide all can be undone", true);
  await page.getByRole("button", { name: "Unhide all" }).waitFor({ state: "hidden" }); await bar.getByRole("button", { name: /^Hidden/ }).click(); // the press on Undo closed the list
  await page.getByRole("button", { name: /^Block list/ }).click(); const word = page.getByRole("textbox", { name: "Keyword" }); await whole(word); await word.fill("casino"); await page.keyboard.press("Enter");
  await same("a blocked word hides its games behind the window", ["Bravo", "Delta", "Alpha"]);
  await page.keyboard.press("Escape");

  // playlists
  await alpha.hover(); const plus = page.getByRole("button", { name: "Add Alpha to a playlist" }); await whole(plus); await plus.click();
  await page.getByRole("button", { name: "New playlist" }).click(); const title = page.getByPlaceholder("Name, then Enter"); await whole(title); await title.fill("Evening"); await page.keyboard.press("Enter");
  await until("saved", async () => (await stored(b, P))?.lists.some((l) => l.name === "Evening" && l.items[0]?.universeId === 101));
  await page.getByRole("button", { name: "All playlists" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Evening/ }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Alpha" }).waitFor();
  await page.getByRole("button", { name: "More for Alpha" }).click(); await page.getByText("Remove", { exact: true }).click();
  await until("removed", async () => !(await stored(b, P)).lists.find((l) => l.name === "Evening").items.length);
  await page.getByRole("button", { name: "Undo" }).click(); await until("put back", async () => (await stored(b, P)).lists.find((l) => l.name === "Evening").items.length === 1);
  check("a removed game can be put back", true);
  await page.keyboard.press("Escape");

  await b.set({ "discover.playlists": false, "discover.chartTools": false, "discover.hide": false, "discover.likeRatio": false });
  await until("all off", async () => (await shown()).length === 5 && !await page.locator("[data-rx-tools],.rx-dc-like,.rx-dc-tb").count());
  check("everything off: Roblox's page as it was, without a reload", await page.$$eval("li.game-card", (l) => l.every((c) => !c.style.order)));
});
