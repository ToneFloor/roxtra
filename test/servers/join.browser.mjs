// Play on tiles, Roulette and Simple Charts:  node build.mjs --test && RX_OUT=dist-test node test/servers/join.browser.mjs
// Breaks if: a reused tile starts the old game, another press on the lock leaves its list open, roulette asks before it is opened.
import { openBrowser } from "../browser.mjs";
import { catchLaunches, checker, foreign, ME, ours, roblox, soon, target } from "./mock.mjs";

const { check, end } = checker(), shots = process.env.RX_SHOTS;
const b = await openBrowser({ settings: { "discover.tileButtons": false } });
const page = (body) => `<!doctype html><html><head><meta name="user-data" data-userid="${ME}" data-name="me"><title>m</title><style>body{margin:0;font:16px sans-serif;background:#121215;color:#fff}ul{display:flex;gap:16px;list-style:none;padding:0}li.game-card{width:150px;height:240px}a{color:#fff}.filters-container{height:40px;background:#222}</style></head><body class="rbx-body dark-theme"><div id="content" style="width:970px;margin:40px auto">${body}</div></body></html>`;
const tile = (id, href) => `<li class="game-card" id="${id}"><a class="game-card-link" href="${href}"><div class="thumbnail-2d-container" style="height:150px;background:#345"></div><div class="game-card-name">Game ${id}</div></a><div class="game-card-info">90%</div></li>`;
try {
  const launched = await catchLaunches(b.ctx), sorts = [], last = () => target(launched.at(-1));
  const games = (a, n) => Array.from({ length: n }, (_, i) => ({ universeId: a + i, rootPlaceId: (a + i) * 10, name: `Game ${a + i}`, playerCount: 1000 * (i + 1), totalUpVotes: 90, totalDownVotes: 10 }));
  let slow = null;
  const r = roblox({
    "https://apis.roblox.com/explore-api/v1/get-sorts*": async (q) => {
      const u = new URL(q.url()); sorts.push(u.search);
      if (!u.searchParams.get("sortsPageToken")) return { json: { sorts: [{ contentType: "Games", sortId: "top", sortDisplayName: "Top Trending", games: games(1, 40) }], nextSortsPageToken: "p2" } };
      await slow; return { json: { sorts: [{ contentType: "Games", sortId: "up", sortDisplayName: "Up-and-Coming", games: games(101, 5) }] } };
    },
    "https://games.roblox.com/v1/games?universeIds=*": { data: [{ id: 900, rootPlaceId: 9000, name: "By universe" }] },
    "https://thumbnails.roblox.com/v1/games/icons*": { data: [] },
    "https://games.roblox.com/v1/games/*/private-servers*": { data: [], nextPageCursor: null },
  });

  // tiles
  const c = await b.page("/charts?device=computer&country=us", page(`<div class="games-page-container"><div class="games-list-header"><h1>Charts</h1></div><div class="filters-container"><div class="filter-items-container" style="display:flex;gap:4px"><button style="height:32px">Computer</button></div></div><ul>${tile("one", "/games/11/x")}${tile("two", "/games/refer?universeId=900")}</ul></div>`), r.routes);
  await c.waitForSelector("#rx-roul-banner button"); await c.waitForTimeout(300);
  check("no Play and no request before a tile is pointed at", await c.locator(".rx-qp").count() === 0 && r.calls.length === 0 && sorts.length === 0, r.calls);
  await c.hover("#one"); await c.waitForSelector("#one .rx-qp"); await c.waitForTimeout(300);
  if (shots) await c.screenshot({ path: `${shots}/tiles.png` });
  await c.evaluate(() => { document.querySelector("#one a").href = "/games/12/other"; document.querySelector(".rx-qp").click(); }); await c.waitForTimeout(300);
  check("a script-made click starts nothing", launched.length === 0);
  await c.locator(".rx-qp").dblclick(); await c.waitForTimeout(700);
  check("Play starts the game the tile shows now, once", launched.length === 1 && last() === "public 12" && new URL(c.url()).pathname === "/charts", launched.map(target));
  await c.hover("#two"); await c.waitForTimeout(500); await c.click("#two .rx-qp"); await c.waitForTimeout(700);
  check("a tile without a place id: looked up on hover", last() === "public 9000" && await c.locator(".rx-qp").count() === 1, launched.map(target));

  const list = () => c.locator(".rx-pv").count(), lock = c.locator("#two .rx-qpl");
  await lock.click(); await soon(list, (n) => n === 1); await c.waitForTimeout(400); await lock.click();
  check("the lock beside Play: a press opens its list, another one closes it", await soon(list, (n) => !n) === 0 && await lock.isVisible(), await list());

  // roulette: one button in a row that is there anyway
  const seat = () => c.evaluate(() => { const e = document.getElementById("rx-roul-banner"), p = e?.parentElement, r = e?.getBoundingClientRect(); return !r?.width ? "not shown" : p.matches("[data-rx-tools]") ? "our row" : p.matches(".filter-items-container") ? "Roblox's row" : p.matches(".games-page-container") ? "its own row" : "elsewhere"; });
  const sits = async (what, where) => { for (let i = 0; i < 60 && await seat() !== where; i++) await c.waitForTimeout(50); await c.waitForTimeout(600); check(what, await seat() === where, await seat()); };
  const mid = async (at) => { const r = await at.boundingBox(); return r.y + r.height / 2; }, OFF = { "discover.chartTools": false, "discover.playlists": false, "discover.hide": false }, ON = Object.fromEntries(Object.keys(OFF).map((k) => [k, true]));
  await sits("beside Sort and Filter", "our row");
  check("our row stands in Roblox's row of filters", await c.evaluate(() => document.querySelector("[data-rx-tools]").parentElement.matches(".filter-items-container")));
  check("on one line with Sort", Math.abs(await mid(c.getByRole("button", { name: /^Sort/ })) - await mid(c.locator("#rx-roul-banner button"))) < 1);
  await b.set(OFF); await sits("our row off: among Roblox's filters", "Roblox's row");
  await b.set({ "discover.simple": true }); await sits("those hidden too: still there", "Roblox's row");
  await b.set({ ...ON, "discover.simple": false }); await sits("back in our row", "our row");
  let go; slow = new Promise((ok) => { go = ok; });
  await c.locator("#rx-roul-banner button").click(); await c.waitForSelector("#rx-roul-spin:not(:disabled)");
  check("Spin works while more charts are on their way", sorts.length === 2 && /device=computer/.test(sorts[0]) && await c.locator("#rx-roul-go").isDisabled(), sorts);
  go(); await c.waitForTimeout(300);
  await c.click("#rx-roul-spin"); await c.waitForTimeout(450); if (shots) await c.screenshot({ path: `${shots}/roulette-roll.png` });
  await c.waitForSelector(".rx-roul-name"); await c.waitForTimeout(400);
  const first = await c.locator(".rx-roul-name").last().textContent(); if (shots) await c.screenshot({ path: `${shots}/roulette.png` });
  await c.click("#rx-roul-spin"); await c.click("#rx-roul-spin"); await c.waitForTimeout(400);
  check("the second press skips the show, and it is another game", await c.locator(".rx-roul-name").count() === 1 && await c.locator(".rx-roul-name").textContent() !== first, first);
  await c.keyboard.press("Escape"); await c.waitForTimeout(500); await c.locator("#rx-roul-banner button").click(); await c.waitForSelector("#rx-roul-spin:not(:disabled)");
  check("opened again: nothing is asked twice", sorts.length === 2);
  await c.keyboard.press("Escape"); await b.set({ "discover.simple": true }); await c.waitForTimeout(400);
  check("Simple Charts hides the title and Roblox's filters, the roulette stays", await c.locator(".games-list-header").isHidden() && await c.getByRole("button", { name: "Computer" }).isHidden() && await c.locator("#rx-roul-banner button").isVisible());
  await b.set({ "discover.roulette": false, "discover.simple": false }); await c.waitForTimeout(600);
  check("off: both gone without a reload", await c.locator("#rx-roul-banner").count() === 0 && await c.locator(".games-list-header").isVisible());
  await c.close();
  check("no other request of ours, no page errors", !ours(b).length && !b.errors.filter((e) => !foreign(e)).length, { leaks: ours(b), errors: b.errors });
} finally { await b.close(); end(); }
