// The buttons on game tiles. See world.mjs for how to run it.
// Breaks if: a scripted press launches, one press launches twice, two sets of buttons exist, or Hide and Undo end the wrong way round.
import { captureLaunches, mockLaunch } from "../launch-mock.mjs";
import { game, gamePage, ROUTES } from "../games/page.mjs";
import { answers, charts, run, still, stored, until, world } from "./world.mjs";

const HIDDEN = "roxtra.hiddenGames@10", ids = async (b) => Object.keys((await stored(b, HIDDEN))?.items ?? {});
await run("tiles", {}, async (b, check, step) => {
  const FR = [101, 102], all = { ...answers(world()),
    "https://friends.roblox.com/v1/users/10/friends*": { data: FR.map((id) => ({ id, name: `f${id}`, displayName: `F${id}` })) },
    "https://friends.roblox.com/v1/users/*/count": { count: 12 }, "https://users.roblox.com/v1/users/101": { id: 101, name: "f101", displayName: "F101", created: "2016-03-03T12:00:00Z" },
    "https://users.roblox.com/v1/users": { data: FR.map((id) => ({ id, name: `f${id}`, displayName: `F${id}` })) },
    "https://presence.roblox.com/v1/presence/users": { userPresences: FR.map((id) => ({ userId: id, userPresenceType: 2, lastLocation: "Alpha", placeId: 11, rootPlaceId: 11, universeId: 99, gameId: "job" })) },
    "https://games.roblox.com/v1/games?universeIds=*": { data: [{ id: 99, rootPlaceId: 11, name: "Alpha", description: "A test game.", creator: { name: "Maker Co", type: "Group" }, playing: 1234, visits: 2_500_000, favoritedCount: 9100, maxPlayers: 12, created: "2020-01-02T00:00:00Z", updated: "2026-12-01T00:00:00Z" }] },
    "https://games.roblox.com/v1/games/votes*": { data: [] } };
  await b.ctx.addInitScript(captureLaunches());
  const p = await b.page("/charts", charts(), all), tile = (n) => p.locator("li.game-tile").nth(n), act = (n, a) => tile(n).locator(`.rx-tb [data-act="${a}"]`), started = () => p.evaluate(() => window.__launch.length);
  await mockLaunch(p, { handshake: false });
  const asked = []; p.on("request", (r) => asked.push(r.url()));
  /** On the tile, with its buttons there and faded in: a press on a button nobody can see yet does not count. */
  const over = async (n, a) => { await tile(n).hover(); await act(n, a).waitFor(); await still(300); };
  await still(500); check("nothing before a hover", await p.locator(".rx-tb").count() === 0);

  await step("Play", async () => {
    await tile(0).hover(); await act(0, "play").waitFor(); await still(300);
    const spot = await tile(0).evaluate((t) => { const o = t.querySelector(".rx-tb").getBoundingClientRect(), i = t.querySelector(".game-card-thumb-container").getBoundingClientRect(); return [o.left - i.left, o.top - i.top, o.width - i.width, o.height - i.height].map(Math.abs); });
    check("exactly over the picture", spot.every((n) => n < 1), spot); check("one Play per tile, also with Quick play on", await tile(0).locator('[data-act="play"],.rx-qp').count() === 1);
    await act(0, "play").evaluate((e) => e.click()); await still(500); check("a scripted press launches nothing", await started() === 0);
    await act(0, "play").click(); await until("the launch", async () => await started() > 0); await still(600);
    check("one press, one launch, and the tile's link stays shut", await started() === 1 && await p.evaluate(() => window.opened) === 0);
    await tile(1).hover(); await act(1, "play").waitFor(); check("one set of buttons for the page", await p.locator(".rx-tb").count() === 1);
  });

  // breaks when one of Roblox's other game cards gets no buttons: "Standout Games" on Home, a full list, the big first hit of a search
  await step("every kind of game card", async () => {
    const inner = '<a class="game-card-link" href="https://www.roblox.com/games/11/x?placeId=11&universeId=99"><div class="game-card-thumb-container" style="width:200px;height:120px;background:#46505e"><img alt=""></div><div class="game-card-name" title="Alpha">Alpha</div></a>';
    const q = await b.page("/charts/top-trending", charts().replace(/<body[^]*<\/body>/, `<body class="rbx-body dark-theme"><div id="content" style="padding-top:80px"><div class="game-grid"><div class="featured-grid-item-container game-card-container">${inner}</div><div class="grid-item-container game-card-container">${inner}</div></div><ul class="game-carousel"><li class="list-item hover-game-tile event-tile"><div class="featured-game-container game-card-container">${inner}</div></li></ul></div></body>`), all), got = [];
    for (let i = 0; i < 3; i++) { await q.mouse.move(2, 2); await until("none left", async () => !await q.locator(".rx-tb").count()); const at = await q.locator(".game-card-thumb-container").nth(i).boundingBox(); await q.mouse.move(at.x + 60, at.y + 60); got.push(await q.locator('.rx-tb [data-act="play"]').waitFor({ timeout: 4000 }).then(() => true, () => false)); }
    check("Play on each of them", got.every(Boolean), got); await q.close();
  });

  await step("a profile: games get the buttons, items in the same kind of row do not", async () => {
    const pic = '<span class="thumbnail-2d-container" style="display:block;width:150px;height:150px;background:#46505e"><img alt=""></span>', cell = (inner) => `<div id="collection-carousel-item" style="width:150px">${inner}</div>`;
    const html = charts().replace(/<body[^]*<\/body>/, `<body class="rbx-body dark-theme"><div id="content" style="padding-top:80px"><div class="profile-content"><div style="display:flex;gap:12px">${cell(`<div><div class="grid-item-container game-card-container" data-testid="game-tile"><a class="game-card-link" id="99" href="https://www.roblox.com/games/11/x?page=userProfilePage&placeId=11&universeId=99"><div class="game-card-thumb-container">${pic}</div><div class="game-card-name" title="Alpha">Alpha</div></a></div></div>`)}${cell(`<div class="item-card"><a href="https://www.roblox.com/catalog/7/x">${pic}<div>Hat</div></a></div>`)}</div></div></div></body>`);
    const q = await b.page("/users/156/profile", html, all), cells = q.locator('[id="collection-carousel-item"]');
    await cells.nth(0).hover(); await cells.nth(0).locator('.rx-tb [data-act="play"]').waitFor(); check("a game on a profile has Play", true);
    await cells.nth(1).hover(); await until("gone from the game", async () => await q.locator(".rx-tb").count() === 0); check("an item beside it has none", await q.locator(".rx-tb,.rx-qp").count() === 0);
    await q.close();
    const f = await b.page("/users/156/favorites", charts().replace(/<body[^]*<\/body>/, `<body class="rbx-body dark-theme"><div id="content" style="padding-top:80px"><ul id="assetsItems" class="hlist item-cards" style="display:flex;gap:12px;list-style:none"><li class="list-item item-card place-item" style="width:150px"><div class="item-card-container"><a class="item-card-link" href="https://www.roblox.com/games/11/x"><div class="item-card-thumb-container">${pic}</div><div class="item-card-name" title="Alpha">Alpha</div></a></div></li></ul></div></body>`), all);
    await f.locator(".place-item").hover(); await f.locator('.place-item .rx-tb [data-act="play"]').waitFor(); check("a favorite place has Play", true); await f.close();
  });

  await step("a game page: People Also Join and our creator row", async () => {
    const also = `<div class="container-list games-detail"><h3>People Also Join</h3><div class="game-carousel dynamic-layout-sizing-disabled" style="display:flex"><div class="grid-item-container game-card-container" data-testid="game-tile" style="width:150px"><a class="game-card-link" id="99" href="https://www.roblox.com/games/11/x?placeId=11&universeId=99"><div class="game-card-thumb-container" style="height:150px"></div><div class="game-card-name" title="Alpha">Alpha</div><div class="game-card-info">90%</div></a></div></div></div>`;
    const event = `<li class="list-item hover-game-tile experience-events-tile"><div class="featured-game-container game-card-container"><a class="game-card-link" href="https://www.roblox.com/events/5"><div class="featured-game-icon-container" style="width:150px;height:80px"></div></a></div></li>`;
    const html = gamePage().replace("</style>", "#rx-ovm .game-card-thumb-container{width:150px;height:150px}#rx-ovm .game-card-container{width:150px}</style>").replace('<div id="pad">', `${event}${also}$&`);
    const q = await b.page("/games/500/x", html, { ...all, ...ROUTES, "https://games.roblox.com/v1/games?universeIds=*": { data: [game()] }, "https://apis.roblox.com/virtual-events/v2/*": { data: [] }, "https://games.roblox.com/v2/users/9/games*": { data: [{ id: 61, name: "Second game", rootPlace: { id: 610 }, placeVisits: 100 }] } });
    await mockLaunch(q, { handshake: false });
    const theirs = q.locator(".game-carousel > .game-card-container").first(), ours = q.locator("#rx-ovm .game-card-container"), launched = () => q.evaluate(() => window.__launch.map(String).join());
    for (const [name, card, place] of [["People Also Join", theirs, 11], ["More from this creator", ours, 610]]) {
      if (card === ours) await q.locator('[data-rx-slot="games/studio"]').scrollIntoViewIfNeeded();
      const height = await card.evaluate((e) => e.offsetHeight); await card.hover(); const play = card.locator('.rx-tb [data-act="play"]'); await play.waitFor(); await still(300);
      check(`${name}: Play inside the picture, nothing grows`, await card.evaluate((e, h) => { const i = e.querySelector(".game-card-thumb-container").getBoundingClientRect(), x = e.querySelector('[data-act="play"]').getBoundingClientRect(); return e.offsetHeight === h && x.left >= i.left && x.right <= i.right && x.top >= i.top && x.bottom <= i.bottom; }, height));
      await play.click(); await until(`${name}: a launch`, async () => (await launched()).includes(String(place))); check(`${name}: Play starts that game`, true);
    }
    await ours.locator('[data-act="play"]').evaluate((e) => e.focus()); await q.locator(".experience-events-tile").hover(); await until("gone after a press with the mouse, which leaves the focus on the button", async () => await q.locator(".rx-tb").count() === 0); check("Roblox's event cards get none", true);
    await b.set({ "discover.tileButtons": false });
    for (const [name, card] of [["People Also Join", theirs], ["More from this creator", ours]]) { await q.mouse.move(5, 5); await card.hover(); await card.locator(".rx-qp").waitFor(); check(`${name}: Quick play while the buttons are off`, true); }
    await b.set({ "discover.tileButtons": true }); await q.close();
    // search, as on /discover?Keyword=
    const s = await b.page("/discover/?Keyword=x", charts().replace(/<body[^]*<\/body>/, `<body class="rbx-body dark-theme"><div id="content" style="padding-top:80px"><div class="game-grid search-game-grid wide-game-tile-game-grid"><li id="99" class="list-item hover-game-tile grid-tile old-hover" data-testid="wide-game-tile" style="width:340px"><div class="featured-game-container game-card-container"><a class="game-card-link" href="https://www.roblox.com/games/11/x?page=searchPage&placeId=11&universeId=99"><div class="featured-game-icon-container" style="height:190px"><span class="thumbnail-2d-container brief-game-icon"></span></div><div class="info-container"><div class="game-card-name" title="Alpha">Alpha</div></div></a></div></li></div></div></body>`), all);
    await s.locator("li.grid-tile").hover(); await s.locator('li.grid-tile .rx-tb [data-act="play"]').waitFor(); check("a game in search has Play", true); await s.close();
  });

  await step("all buttons", async () => {
    await b.set({ "discover.tileHide": true, "discover.tileInfo": true, "discover.tileServers": true, "discover.tileFriends": true, "discover.tilePlaylist": true, "discover.tileRandom": true });
    await p.mouse.move(900, 700); await tile(0).hover(); await until("all buttons, live", async () => await act(0, "hide").count() && await act(0, "info").count() && await act(0, "servers").count() && await act(0, "random").count() && await act(0, "playlist").count());
    check("every button came without a reload", true);
  });
  await step("friends", async () => {
    await tile(0).locator(".rx-tb-av").first().waitFor(); check("two friends play this one", await tile(0).locator(".rx-tb-av").count() === 2);
    await tile(0).locator(".rx-tb-av").first().hover(); await p.getByText("@f101").first().waitFor(); check("the player card", true);
  });
  await step("game info", async () => {
    await p.mouse.move(900, 700); await still(500);
    await over(0, "info"); await act(0, "info").click();
    await p.getByText("A test game.").waitFor({ timeout: 8000 }).catch(async () => { throw new Error(`No game info: ${JSON.stringify({ button: await act(0, "info").evaluate((e) => [e.isConnected, e.getAttribute("aria-expanded"), e.getAttribute("aria-busy"), getComputedStyle(e.closest(".rx-tb")).opacity]), asked: asked.filter((u) => u.includes("/v1/games?")), said: await p.locator(".k-ts").allInnerTexts(), errors: b.errors })}`); });
    check("game info", true);
  }); await p.keyboard.press("Escape"); await still(300);

  // Hide, Undo
  await step("Hide and Undo", async () => {
    await p.mouse.move(900, 700); await over(1, "hide"); await act(1, "hide").click(); await until("hidden", async () => !await tile(1).isVisible());
    await until("saved", async () => (await ids(b)).join() === "55"); check("Hide takes the tile away and saves it, and 55 only", await tile(0).isVisible() && await tile(2).isVisible());
    await p.getByRole("button", { name: "Undo" }).click(); await until("back", () => tile(1).isVisible()); await until("gone from the list", async () => (await ids(b)).length === 0); check("Undo brings it back", true);
  });
  await step("a quick Undo", async () => {
    await still(500); await over(1, "hide"); await act(1, "hide").click(); await p.getByRole("button", { name: "Undo" }).last().click(); await still(900);
    check("a quick Undo wins over the save", await tile(1).isVisible() && (await ids(b)).length === 0);
  });
  await step("hidden after a reload", async () => {
    await over(2, "hide"); await act(2, "hide").click(); await until("saved", async () => (await ids(b)).includes("300")); await p.mouse.move(900, 700); await p.reload(); await still(700); check("hidden after a reload", !await tile(2).isVisible() && await tile(0).isVisible());
  });
  await step("off, live", async () => {
    await tile(0).hover(); await act(0, "play").waitFor();
    await b.set({ "discover.tileButtons": false }); await until("the buttons go", async () => await p.locator(".rx-tb").count() === 0); check("off, live: no buttons", true);
    await still(600); check("Charts' own Hide keeps the game away: it is still on the Hidden list", !await tile(2).isVisible());
    await b.set({ "discover.hide": false }); check("both off: the game is back at once", await until("the game is back", () => tile(2).isVisible()).catch(() => false), "Charts keeps its Hide setting until a reload (discover-chat, charts/cards.feature.ts)");
    await p.reload(); await tile(0).waitFor(); await still(700); check("both off, after a reload: nothing is hidden", await tile(2).isVisible());
  });
});
