// Play on tiles, Discovery Roulette, Simple Charts and Queue to join:  node next/build.mjs --test && RX_OUT=dist-next-test node next/test/servers/join.browser.mjs
// Breaks if: a reused tile starts the old game, roulette asks before it is opened, the queue starts without a press, opens Roblox twice or goes on after Leave.
import { openBrowser } from "../browser.mjs";
import { catchLaunches, checker, foreign, ME, ours, roblox, target } from "./mock.mjs";

const { check, end } = checker(), shots = process.env.RX_SHOTS;
const b = await openBrowser({ settings: { "queueJoin.interval": 5, "discover.tileButtons": false } });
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
  });

  // tiles
  const c = await b.page("/charts?device=computer&country=us", page(`<div class="games-page-container"><div class="games-list-header"><h1>Charts</h1></div><div class="filters-container"></div><ul>${tile("one", "/games/11/x")}${tile("two", "/games/refer?universeId=900")}</ul></div>`), r.routes);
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

  // roulette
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
  check("Simple Charts hides the header, the roulette stays", await c.locator(".games-list-header").isHidden() && await c.locator("#rx-roul-banner button").isVisible());
  await b.set({ "discover.roulette": false, "discover.simple": false }); await c.waitForTimeout(600);
  check("off: both gone without a reload", await c.locator("#rx-roul-banner").count() === 0 && await c.locator(".games-list-header").isVisible());
  await c.close();

  // queue
  const JOB = "a1b2c3d4-1111-4222-8333-444455556666"; let mode = "offline", presence = 0, seat = 5, who = ME;
  const q = roblox({
    "https://users.roblox.com/v1/users/authenticated": () => ({ json: { id: who, name: "me", displayName: "Me" } }),
    "https://friends.roblox.com/v1/users/*/friends/statuses*": { data: [{ id: 42, status: "Friends" }] },
    "https://users.roblox.com/v1/users": { data: [{ id: 42, name: "kim", displayName: "Kim" }] },
    "https://presence.roblox.com/v1/presence/users": () => { presence++; return { json: { userPresences: [mode === "offline" ? { userId: 42, userPresenceType: 0 } : { userId: 42, userPresenceType: 2, lastLocation: "Cool Game", placeId: 111, rootPlaceId: 100, gameId: JOB }] } }; },
    "https://games.roblox.com/v1/games/*/servers/Friend*": () => ({ json: { data: [{ id: JOB, playing: seat, maxPlayers: 5, players: [{ id: 42 }] }] } }),
  });
  const profile = page('<div class="profile-header-overlay" style="height:90px;background:#223"></div><div style="height:2400px"></div>');
  const off = await b.page("/users/42/profile", profile, q.routes); await off.waitForTimeout(900);
  check("off by default", await off.locator("#rx-qj").count() === 0); await off.close();
  await b.set({ "queueJoin.enabled": true }); launched.length = 0; presence = 0;
  const p = await b.page("/users/42/profile", profile, q.routes); await p.waitForSelector("#rx-qj [data-rx=toggle]");
  await p.evaluate(() => document.querySelector("#rx-qj").shadowRoot.querySelector("[data-rx=toggle]").click()); await p.waitForTimeout(500);
  check("a script can't start it", presence === 0);
  const words = (re) => p.waitForFunction((s) => new RegExp(s).test(document.querySelector("#rx-qj").shadowRoot.querySelector("[data-rx=status]").textContent), re, { timeout: 9000 }).then(() => true, () => false);
  await p.click("#rx-qj [data-rx=toggle]"); check("queued, with the friend's name", await words("Kim is offline"));
  if (shots) await p.screenshot({ path: `${shots}/queue.png` });
  await p.evaluate(() => scrollTo(0, 1500)); await p.waitForTimeout(500);
  check("out of view: a notice with Stop", await p.locator("#rx-qj-pill button").isVisible());
  if (shots) await p.screenshot({ path: `${shots}/queue-pill.png` });
  await p.locator("#rx-qj-pill button").click(); await p.waitForTimeout(500); const n = presence; await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(6000);
  check("Stop ends it", presence === n && await words("Left the queue") && await p.locator("#rx-qj-pill").count() === 0, [n, presence]);
  mode = "in"; await p.click("#rx-qj [data-rx=toggle]"); check("a full server: waits", await words("Server full") && launched.length === 0);
  seat = 4; for (let i = 0; i < 16 && !launched.length; i++) await p.waitForTimeout(500);
  const at = presence; await p.waitForTimeout(6000);
  check("a free seat: Roblox opens once, and the checks stop", launched.length === 1 && last() === `server ${JOB}` && presence === at, launched.map(target));
  await p.click("#rx-qj [data-rx=manual]"); await p.waitForTimeout(700); check("the link starts it again", launched.length === 2 && last() === `server ${JOB}`);
  who = 77; await p.waitForTimeout(2500); await p.click("#rx-qj [data-rx=toggle]"); await p.waitForTimeout(3000);
  check("another account by now: Roblox stays closed, and the card says why", launched.length === 2 && /account changed/.test(await p.evaluate(() => document.querySelector("#rx-qj").shadowRoot.querySelector("[data-rx=notice]").textContent)), launched.map(target));
  check("no other request of ours, no page errors", !ours(b).length && !b.errors.filter((e) => !foreign(e)).length, { leaks: ours(b), errors: b.errors });
} finally { await b.close(); end(); }
