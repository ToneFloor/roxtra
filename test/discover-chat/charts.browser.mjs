// Charts: the row of tools, sort and filter, hiding, the block list, playlists. See world.mjs for how to run it.
// Breaks if: a hidden card is painted, sorting moves Roblox's elements, a lookup asks card by card, a script's click hides a game, the other
// account's lists change, or Undo does not bring everything back.
import { doc, ME, OTHER, put, run, shown as whole, stored, until } from "./world.mjs";

const GAMES = [["Alpha", 101, 500, 90], ["Bravo", 102, 9000, 70], ["Casino Night", 103, 20, 99], ["Delta", 104, 3000, null], ["Echo", 105, 1200, 80]];
const card = ([name, u, players, up]) => `<li class="game-card" style="width:150px;height:220px"><div class="game-card-container"><a class="game-card-link" id="${u}" href="https://www.roblox.com/games/${u + 900}/x?placeId=${u + 900}&universeId=${u}"><div style="height:140px;background:#333"></div><div class="game-card-name" title="${name}">${name}</div>
<div class="game-card-info">${up === null ? "" : `<span class="info-label vote-percentage-label">${up}%</span>`}<span class="info-label playing-counts-label">${players >= 1000 ? `${players / 1000}K` : players}</span></div></a></div></li>`;
// Roblox's filters come later than its title, as on a slow page
const body = `<div id="content" class="games-page-container"><div class="games-list-header"><h1>Charts</h1></div><div class="filters-container"></div><ul style="display:flex;gap:8px;list-style:none;padding:0">${GAMES.map(card).join("")}</ul></div>`;
const H = `roxtra.hiddenGames@${ME}`, P = `roxtra.playlists@${ME}`;

await run("charts", { "discover.roulette": false }, async (b, check, step) => {
  await put(b, { [H]: { version: 1, items: { 105: { universeId: 105, name: "Echo", at: 1 } }, keywords: [], creators: [] }, [`roxtra.hiddenGames@${OTHER}`]: { version: 1, items: { 101: { universeId: 101, name: "Alpha", at: 1 } }, keywords: [], creators: [] } });
  const asked = [], routes = {
    "https://games.roblox.com/v1/games/votes*": (q) => { const ids = new URL(q.url()).searchParams.get("universeIds").split(","); asked.push(ids); return { json: { data: ids.map((id) => ({ id: Number(id), upVotes: 995, downVotes: 5 })) } }; },
    "https://games.roblox.com/v1/games?*": { data: [] }, "https://thumbnails.roblox.com/*": { data: [] },
  }, page = await b.page("/charts", doc(body), routes);
  const shown = () => page.$$eval("li.game-card", (l) => l.filter((c) => getComputedStyle(c).display !== "none").sort((x, y) => (Number(x.style.order) || 0) - (Number(y.style.order) || 0)).map((c) => c.querySelector(".game-card-name").textContent));
  const same = async (what, want) => { await until(what, async () => JSON.stringify(await shown()) === JSON.stringify(want)).catch(() => {}); const got = await shown(); check(what, JSON.stringify(got) === JSON.stringify(want), got); };
  await same("this account's hidden game is gone, the other account's list does nothing", ["Alpha", "Bravo", "Casino Night", "Delta"]);
  await until("votes", () => asked.length > 0);
  check("votes are asked together", asked.length === 1 && asked[0].length >= 4, asked);
  await page.locator('.vote-percentage-label[title*="99.5% liked"]').first().waitFor();
  check("a card without a rating gets one", await page.locator('li:has([title="Delta"]) .rx-dc-like').count() === 1);

  const bar = page.locator("[data-rx-tools]"), alpha = page.locator('li:has([title="Alpha"])'), kept = async () => (await stored(b, H)).items, press = async (at) => { await whole(at); await at.click(); }; // the kit ignores a press on something half visible
  const undos = page.getByRole("button", { name: "Undo" }), undo = async () => { await until("one Undo", async () => (await undos.count()) === 1); await press(undos); await until("the message goes", async () => !await undos.count()); };
  const point = async (name) => { await page.mouse.move(5, 5); await alpha.hover(); const at = page.getByRole("button", { name }); await whole(at); return at; };
  const evening = async () => (await stored(b, P))?.lists.find((l) => l.name === "Evening")?.items ?? [], lists = page.getByRole("dialog", { name: "Playlists", exact: true }), blocks = page.getByRole("dialog", { name: "Block list" }), hiddenOnes = page.getByRole("dialog", { name: "Hidden games" });
  await step("our tools move into Roblox's own row of filters", async () => {
    await bar.getByRole("button", { name: /^Sort/ }).waitFor(); check("no filters yet: under the title", await bar.evaluate((e) => !e.closest(".filters-container")));
    await page.evaluate(() => { document.querySelector(".filters-container").innerHTML = '<div class="filter-items-container" style="display:flex;gap:4px"><button id="pc" style="height:32px">Computer</button></div>'; });
    await until("inside", () => bar.evaluate((e) => e.parentElement.matches(".filter-items-container"))); const [ours, theirs] = [await bar.getByRole("button", { name: /^Sort/ }).boundingBox(), await page.locator("#pc").boundingBox()];
    check("on one line with Roblox's filter, behind it", ours.y === theirs.y && ours.height === theirs.height && ours.x > theirs.x + theirs.width - 1, [ours, theirs]);
  });
  // breaks when Roblox's full lists ("Top Trending") are not known: no tools, hidden games back, an empty first place after sorting, or cards that jump when the tools come
  await step("a full list", async () => {
    const cell = (g) => card(g).replace(/^<li[^>]*><div class="/, '<div class="grid-item-container ').replace(/<\/li>$/, ""), q = await b.page("/charts/top-trending", doc(`<div id="content"><h1>Trending</h1><div class="game-sort-detail-container"><div class="game-grid" style="display:grid;grid-template-columns:repeat(4,150px);gap:12px">${GAMES.map(cell).join("")}<div class="grid-item-container game-card-container invisible"></div></div></div></div>`), routes);
    const cells = () => q.$$eval(".game-grid>*", (l) => l.filter((c) => getComputedStyle(c).display !== "none").sort((x, y) => getComputedStyle(x).order - getComputedStyle(y).order).map((c) => c.querySelector(".game-card-name")?.textContent ?? "unseen").join());
    await q.locator("[data-rx-tools]").getByRole("button", { name: /^Sort/ }).waitFor();
    check("the hidden game is gone there too", await cells() === "Alpha,Bravo,Casino Night,Delta,unseen", await cells());
    const [there, before] = await q.evaluate(() => { const g = document.querySelector(".game-grid"), top = () => g.firstElementChild.getBoundingClientRect().top, bar = document.querySelector("[data-rx-tools]"), a = top(); bar.remove(); const z = top(); g.before(bar); return [a, z]; });
    check("the room of our tools is there before them", there === before, [there, before]);
    await q.getByRole("button", { name: /^Sort/ }).click(); await press(q.getByRole("option", { name: "Most players" })); await until("sorted", async () => (await cells()).startsWith("Bravo")).catch(() => {});
    check("sorted, and Roblox's unseen card stays last", await cells() === "Bravo,Delta,Alpha,Casino Night,unseen", await cells());
    await q.locator('.game-card-container:has([title="Alpha"])').hover(); await q.getByRole("button", { name: "Hide Alpha" }).waitFor(); check("the card has its X", true); await q.close();
  });
  await step("sort", async () => {
    await bar.getByRole("button", { name: /^Sort/ }).click(); await press(page.getByRole("option", { name: "Most players" }));
    await same("most players first", ["Bravo", "Delta", "Alpha", "Casino Night"]);
    check("Roblox's own order in the page is untouched", (await page.$$eval("li.game-card .game-card-name", (l) => l.map((e) => e.textContent))).join() === GAMES.map((g) => g[0]).join());
  });
  await step("filter", async () => {
    await bar.getByRole("button", { name: /^Filter/ }).click(); await page.getByLabel("Min players").fill("400");
    await same("at least 400 players", ["Bravo", "Delta", "Alpha"]);
    await press(page.getByRole("button", { name: "Clear" })); await page.keyboard.press("Escape"); await same("Clear shows them again", ["Bravo", "Delta", "Alpha", "Casino Night"]);
  });
  await step("hide", async () => {
    // hide: a script can't, a person can, and Undo brings it back
    let x = await point("Hide Alpha");
    await x.evaluate((e) => e.click()); await page.waitForTimeout(300);
    check("a script's click hides nothing", !(await kept())[101]);
    x = await point("Hide Alpha"); await x.click(); await same("hidden", ["Bravo", "Delta", "Casino Night"]);
    await undo(); await same("Undo", ["Bravo", "Delta", "Alpha", "Casino Night"]);
  });
  await step("unhide all", async () => {
    await bar.getByRole("button", { name: /^Hidden/ }).click(); await press(hiddenOnes.getByRole("button", { name: "Unhide all" }));
    await until("nothing hidden", async () => !Object.keys((await stored(b, H)).items).length);
    await undo(); await until("all back", async () => !!(await stored(b, H)).items[105]);
    check("Unhide all can be undone", true);
  });
  await step("block list", async () => {
    if (await hiddenOnes.count()) await page.keyboard.press("Escape"); // the press on Undo may have closed it already
    await hiddenOnes.waitFor({ state: "detached" }); await bar.getByRole("button", { name: /^Hidden/ }).click();
    await press(hiddenOnes.getByRole("button", { name: /^Block list/ })); const word = page.getByRole("textbox", { name: "Keyword" }); await whole(word); await word.fill("casino"); await page.keyboard.press("Enter");
    await same("a blocked word hides its games behind the window", ["Bravo", "Delta", "Alpha"]);
    await page.keyboard.press("Escape"); await blocks.waitFor({ state: "detached" });
  });
  await step("playlists", async () => {
    // the keyboard. Breaks if the plus goes away under its own popover: Escape then has nothing to give the focus back to
    const pop = page.getByRole("dialog", { name: "Add to playlist" }), add = (game) => page.getByRole("button", { name: `Add ${game} to a playlist` }), got = [];
    await point("Add Alpha to a playlist"); await add("Alpha").focus(); await page.mouse.move(5, 5);
    const tab = async () => { for (let i = 0; i < 6 && !await add("Bravo").count(); i++) await page.keyboard.press("Tab"); }; // the card's other buttons, like Play, come in between
    for (const [game, next, go] of [["Alpha", "Bravo", tab], ["Bravo", "Delta", () => page.locator('li:has([title="Delta"])').hover()]]) {
      await whole(add(game)); await add(game).press("Enter"); await whole(pop); got.push(await add(game).count());
      await page.keyboard.press("Escape"); await pop.waitFor({ state: "detached" }); got.push(await page.evaluate(() => document.activeElement.getAttribute("aria-label")));
      await go(); await add(next).waitFor({ timeout: 4000 }).catch(() => {}); got.push(`${await add(game).count()}${await add(next).count()}`);
    }
    check("the plus stays under its popover and gets the focus back; Tab and the pointer still take it to another card", got.join() === "1,Add Alpha to a playlist,01,1,Add Bravo to a playlist,01", got);
    // playlists
    await (await point("Add Alpha to a playlist")).click();
    await press(page.getByRole("button", { name: "New playlist" })); const title = page.getByPlaceholder("Name, then Enter"); await whole(title); await title.fill("Evening"); await page.keyboard.press("Enter");
    await until("saved", async () => (await evening())[0]?.universeId === 101); check("a new playlist gets the game", true);
    await press(page.getByRole("button", { name: "All playlists" }));
    await press(lists.getByRole("button", { name: /^Evening/ }));
    await lists.getByRole("link", { name: "Alpha" }).waitFor();
    await press(lists.getByRole("button", { name: "More for Alpha" })); await press(page.getByRole("menuitem", { name: "Remove", exact: true }));
    await until("removed", async () => !(await evening()).length);
    await undo(); await until("put back", async () => (await evening()).length === 1);
    check("a removed game can be put back", true);
    await page.keyboard.press("Escape");
  });
  await step("one switch at a time, live", async () => {
    // breaks if: a setting that flips while its neighbours stay on waits for a reload
    const was = await shown(), like = page.locator('li:has([title="Delta"]) .rx-dc-like'), row = async () => (await bar.getByRole("button").allTextContents()).map((t) => /^\w+/.exec(t)[0]).join(), mine = async () => { await page.mouse.move(5, 5); await alpha.hover(); return page.getByRole("button", { name: /^(Hide Alpha|Add Alpha to a playlist)$/ }).evaluateAll((l) => l.map((x) => x.getAttribute("aria-label")[0]).join("")); }; // A: add, H: hide
    const bad = [], now = async (what, patch, want) => { await b.set(patch); const all = async () => { for (const [n, run, is] of want) { const got = await run(); if (JSON.stringify(got) !== JSON.stringify(is)) return `${what}, ${n}: ${JSON.stringify(got)}`; } return ""; }; await until(what, async () => !await all()).catch(async () => { const x = await all(); if (x) bad.push(x); }); };
    const games = async () => [...await shown()].sort(), sorted = () => page.$$eval("li.game-card", (l) => l.some((c) => c.style.order));
    await now("hide off", { "discover.hide": false }, [["games", games, GAMES.map((g) => g[0]).sort()], ["row", row, "Filter,Most,Playlists"], ["card", mine, "A"]]);
    await now("hide on", { "discover.hide": true }, [["games", games, [...was].sort()], ["row", row, "Filter,Most,Playlists,Hidden"], ["card", mine, "AH"]]);
    await now("playlists off", { "discover.playlists": false }, [["row", row, "Filter,Most,Hidden"], ["card", mine, "H"]]);
    await now("playlists on", { "discover.playlists": true }, [["row", row, "Filter,Most,Playlists,Hidden"], ["card", mine, "AH"]]);
    await now("ratings off", { "discover.likeRatio": false }, [["rating", () => like.count(), 0]]);
    await now("ratings on", { "discover.likeRatio": true }, [["rating", () => like.count(), 1]]);
    await now("tools off", { "discover.chartTools": false }, [["row", row, "Playlists,Hidden"], ["order", sorted, false]]);
    await now("tools on", { "discover.chartTools": true }, [["row", row, "Filter,Roblox,Playlists,Hidden"]]);
    check("each of the four goes off and on at once, and takes only its own piece", !bad.length, bad);
  });
  await step("switched off", async () => {
    await b.set({ "discover.playlists": false, "discover.chartTools": false, "discover.hide": false, "discover.likeRatio": false });
    await until("all off", async () => (await shown()).length === 5 && !await page.locator("[data-rx-tools],.rx-dc-like,.rx-dc-tb").count());
    check("everything off: Roblox's page as it was, without a reload", await page.$$eval("li.game-card", (l) => l.every((c) => !c.style.order)));
  });
});
