// Logged-in /charts uses "SDUI" tiles. This page is a MOCK that mirrors that markup (docs/port/specs/live-selectors.md, 2026-12-15):
//   div#collection-carousel-item (id repeated on every item) > div.height-full > div.sdui-game-tile.sdui-game-tile-wrapper
//     > a.sdui-game-tile-primary[href ...?placeId=&universeId=] (> image container, div[data-sdui-text].text-title-medium) + footer
//     footer: [data-testid=tile-footer-left] span[data-sdui-text] (rating) and [data-testid=tile-footer-right] span[data-sdui-text] (players)
// Row 1 sits in a flex overflow-x:auto container (CSS order works); row 2 in a plain block container (it does not).
// All Roblox API calls are mocked; the extension is the real build. Each check below fails on code that only knows li.game-card.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-sdui-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
// Hidden games / playlists / bookmarks are per Roblox account (key@<id>). The mock page is signed in as user 10 (meta tag below);
// account 77 shares the browser and has its own hidden game, which must never apply here.
const ME = 10, OTHER = 77;
const get = (k) => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key], `${k}@${ME}`);
const put = (o) => sw.evaluate(async (v) => { await chrome.storage.local.set(v); }, Object.fromEntries(Object.entries(o).map(([k, v]) => [`${k}@${ME}`, v])));
const del = (k) => sw.evaluate(async (key) => { await chrome.storage.local.remove(key); }, `${k}@${ME}`);

const G = [ // universeId, placeId, name, rating label, players label
  [1001, 111, "Alpha", "93%", "12.3K"], [1002, 222, "Beta", "80%", "950"], [1003, 333, "Gamma", "70%", "1.2M"], [1004, 444, "Delta", "99%", "45K"],
];
const tile = (u, p, name, rate, players, pos) => `<div id="collection-carousel-item" class="ci"><div class="height-full"><div class="sdui-game-tile sdui-game-tile-wrapper">
<a class="sdui-game-tile-primary" href="https://www.roblox.com/games/${p}/${name}?appliedFilters=device%253Dcomputer&amp;placeId=${p}&amp;universeId=${u}&amp;position=${pos}&amp;sortPos=1&amp;isAd=false">
<div data-testid="sdui-tile-image-container"><span class="thumbnail-2d-container"><img alt="" width="120" height="120"></span></div>
<div data-sdui-text="true" class="text-title-medium">${name}</div></a>
<div class="sdui-game-tile-footer-row"><div class="sdui-game-tile-footer"><div data-testid="tile-footer-left"><span class="icon-filled-thumb-up"></span><span data-sdui-text="true">${rate}</span></div><div data-testid="tile-footer-right"><span class="icon-filled-person-play"></span><span data-sdui-text="true">${players}</span></div></div></div>
</div></div></div>`;
const HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="user-data" data-userid="10" data-name="me"><title>Charts</title><style>
body{font-family:system-ui;margin:0}.ci{width:150px;flex:none}.flex{display:flex;gap:12px}.sdui-game-tile{width:150px}.sdui-game-tile img{background:#ccc;display:block}
.text-title-medium{font-weight:700}.row2{width:1000px}.row2 .ci{display:inline-block;vertical-align:top}</style></head><body><div id="content">
<div class="games-list-header"><h1>Charts</h1></div>
<h2>Row one (flex)</h2>
<div class="flex [overflow-x:auto]" id="c1">${G.map((g, i) => tile(...g, i)).join("")}</div>
<h2>Row two (block, same ids)</h2>
<div class="row2" id="c2">${[G[3], G[1], G[0]].map((g, i) => tile(...g, i)).join("")}</div>
<div style="height:1500px"></div></div></body></html>`;

const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const calls = { votes: [], sorts: 0 };
await ctx.route(/.*/, (r) => { const u = r.request().url(); if (/^https:\/\/www\.roblox\.com\/charts/.test(u)) return r.fulfill({ status: 200, contentType: "text/html", body: HTML }); return r.abort(); });
await ctx.route(/games\.roblox\.com\/v1\/games\/votes/, (r) => { const ids = /universeIds=([\d,]+)/.exec(r.request().url())[1].split(",").map(Number); calls.votes.push(ids);
  const v = { 1001: [950, 50], 1002: [600, 400], 1003: [990, 10], 1004: [700, 300] };
  for (const id of ids) v[id] ??= [0, 0]; json(r, { data: ids.map((id) => ({ id, upVotes: v[id][0], downVotes: v[id][1] })) }); });
await ctx.route(/explore-api\/v1\/get-sorts/, (r) => { calls.sorts++; json(r, { error: "mock down" }, 500); }); // nothing may ask for it any more
await ctx.route(/thumbnails\.roblox\.com\/v1\/games\/icons/, (r) => json(r, { data: [] }));

const errs = [];
const a = await ctx.newPage(); a.on("pageerror", (e) => errs.push(e.message)); a.on("dialog", (d) => d.accept());
const names = (sel) => a.$$eval(`${sel} #collection-carousel-item`, (els) => els.filter((e) => getComputedStyle(e).display !== "none").map((e) => ({ n: e.querySelector(".text-title-medium").textContent, x: e.getBoundingClientRect().x })).sort((p, q) => p.x - q.x).map((o) => o.n));
try {
  // Charts' own small + and X buttons are checked here; the tile hover buttons that replace them have e2e-tiles.mjs
  await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "discover.tileButtons": false } }); });
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.hiddenGames@77": { version: 1, items: { 1002: { universeId: 1002, name: "Beta", at: 1 } } }, "roxtra.playlists@77": { version: 1, lists: [{ id: "l77", name: "Secret77", items: [] }] } }); });
  await a.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  await a.waitForSelector("#rx-dc", { timeout: 20000 });
  check("bar mounts after the header on the SDUI page", await a.evaluate(() => document.querySelector(".games-list-header").nextElementSibling.id === "rx-dc"));
  await a.waitForFunction(() => document.querySelectorAll("#collection-carousel-item[data-rx-dc]").length === 7, null, { timeout: 8000 });
  check("all 7 repeated-id items are found (not just the first)", true);
  const ids = await a.$$eval("#collection-carousel-item[data-rx-dc]", (e) => e.map((x) => x.dataset.rxU).join());
  check("universe ids come from the link query string", ids === "1001,1002,1003,1004,1004,1002,1001", ids);
  await a.waitForFunction(() => document.querySelectorAll(".rx-dc-hidebtn").length === 7, null, { timeout: 5000 });
  check("+ and X buttons added on every tile, inside .sdui-game-tile and outside the link", await a.evaluate(() => [...document.querySelectorAll("#collection-carousel-item")].every((c) => c.querySelector(".sdui-game-tile > .rx-dc-addbtn") && c.querySelector(".sdui-game-tile > .rx-dc-hidebtn") && !c.querySelector("a .rx-dc-cardbtn"))));
  await a.waitForFunction(() => document.querySelectorAll('[data-testid="tile-footer-left"] span[title*="liked"]').length === 7, null, { timeout: 8000 });
  const tip = await a.$eval('#c1 [data-testid="tile-footer-left"] span[data-sdui-text]', (e) => e.title);
  check("like ratio: exact tooltip on the tile's own rating text", /^95\.0% liked \(950 up, 50 down\)$/.test(tip), tip);
  check("votes fetched in ONE batch with the 4 distinct universes", calls.votes.length === 1 && calls.votes[0].slice().sort().join() === "1001,1002,1003,1004", JSON.stringify(calls.votes));
  await a.screenshot({ path: path.join(OUT, "sdui-bar.png") });

  // sort: only inside its own carousel; the block row cannot be re-ordered
  const row2Before = await names("#c2");
  await a.selectOption("#rx-dc-sort", "players");
  check("flex row: sorted by players high to low (visual order)", (await names("#c1")).join() === "Gamma,Delta,Alpha,Beta", (await names("#c1")).join());
  check("block row (CSS order would do nothing): left alone", (await names("#c2")).join() === row2Before.join() && (await a.$$eval("#c2 #collection-carousel-item", (e) => e.every((x) => x.style.order === ""))), (await names("#c2")).join());
  check("status says one row cannot be re-ordered", /1 row cannot be re-ordered/.test(await a.textContent("#rx-dc-status")), await a.textContent("#rx-dc-status"));
  check("sorting stayed inside the carousel (same 4 tiles)", (await a.$$eval("#c1 #collection-carousel-item", (e) => e.length)) === 4);
  await a.click("#rx-dc-dir");
  check("low to high", (await names("#c1")).join() === "Beta,Alpha,Delta,Gamma");
  await a.click("#rx-dc-dir");
  await a.selectOption("#rx-dc-sort", "rating");
  check("rating sort uses the exact votes (Gamma 99 > Alpha 95 > Delta 70 > Beta 60), not the labels", (await names("#c1")).join() === "Gamma,Alpha,Delta,Beta", (await names("#c1")).join());
  await a.selectOption("#rx-dc-sort", "name"); await a.click("#rx-dc-dir");
  check("name A to Z", (await names("#c1")).join() === "Alpha,Beta,Delta,Gamma");
  await a.click("#rx-dc-dir"); await a.selectOption("#rx-dc-sort", "default");
  check("default restores the order", (await names("#c1")).join() === "Alpha,Beta,Gamma,Delta");

  // filters (work in both rows, including the non-flex one)
  await a.fill("#rx-dc-minp", "10000");
  await a.waitForTimeout(350);
  check("min players 10000 filters both rows (players read from the footer text)", (await names("#c1")).join() === "Alpha,Gamma,Delta" && (await names("#c2")).join() === "Delta,Alpha", `${await names("#c1")} / ${await names("#c2")}`);
  await a.fill("#rx-dc-minp", ""); await a.fill("#rx-dc-name", "GAM");
  await a.waitForTimeout(350);
  check("name filter reads div.text-title-medium, case-insensitive", (await names("#c1")).join() === "Gamma" && (await names("#c2")).length === 0);
  await a.fill("#rx-dc-name", ""); await a.fill("#rx-dc-minr", "90");
  await a.waitForTimeout(350);
  check("min rating 90 uses exact votes (Alpha 95, Gamma 99)", (await names("#c1")).join() === "Alpha,Gamma", (await names("#c1")).join());
  await a.fill("#rx-dc-minr", "");
  await a.waitForTimeout(350);

  // a tile that appears later is picked up by the next scroll/click event and obeys an active sort
  await a.selectOption("#rx-dc-sort", "players");
  await a.evaluate((html) => { document.querySelector("#c1").insertAdjacentHTML("beforeend", html); window.dispatchEvent(new Event("scroll")); document.dispatchEvent(new Event("scroll")); }, tile(1005, 555, "Epsilon", "88%", "9M", 9));
  await a.waitForFunction(() => document.querySelectorAll("#c1 #collection-carousel-item[data-rx-dc]").length === 5, null, { timeout: 5000 });
  check("a later tile is found and sorted in (Epsilon 9M first)", (await names("#c1"))[0] === "Epsilon", (await names("#c1")).join());
  await a.selectOption("#rx-dc-sort", "default");
  await a.evaluate(() => document.querySelector("#c1 #collection-carousel-item:last-child").remove());

  // hide: the repeated-id unit is hidden, in every row
  const t1 = a.locator("#c1 #collection-carousel-item").first();
  await t1.hover();
  await t1.locator(".rx-dc-hidebtn").click();
  await a.waitForFunction(() => [...document.querySelectorAll('#collection-carousel-item[data-rx-u="1001"]')].every((e) => getComputedStyle(e).display === "none"));
  check("hide X hides the tile (the #collection-carousel-item ancestor) in both rows", (await names("#c1")).join() === "Beta,Gamma,Delta" && (await names("#c2")).join() === "Delta,Beta");
  const hs = await get("roxtra.hiddenGames");
  check("hidden list stores the universe id and name", hs?.items?.[1001]?.name === "Alpha", JSON.stringify(hs));
  check("Hidden button counts 1 and status says 1 hidden", (await a.textContent("#rx-dc-hidden")) === "Hidden (1)" && /1 hidden/.test(await a.textContent("#rx-dc-status")));
  await a.reload({ waitUntil: "domcontentloaded" });
  await a.waitForFunction(() => document.querySelectorAll("#collection-carousel-item[data-rx-dc]").length === 7);
  check("still hidden after reload", (await names("#c1")).join() === "Beta,Gamma,Delta");

  check("no Surprise me button and no get-sorts call (roulette was cut)", (await a.locator("#rx-dc-surprise").count()) === 0 && calls.sorts === 0, JSON.stringify(calls.sorts));

  // playlists from an SDUI tile
  const t2 = a.locator('#c1 #collection-carousel-item[data-rx-u="1002"]');
  await t2.hover();
  await t2.locator(".rx-dc-addbtn").click();
  await a.waitForSelector(".rx-dc-pop[data-rx-add]");
  check("the popup lists the built-in Bookmarks playlist, unticked, above the New playlist row", (await a.locator('.rx-dc-pop[data-rx-add] input[data-list="bookmarks"]').count()) === 1 && !(await a.locator('.rx-dc-pop[data-rx-add] input[data-list="bookmarks"]').isChecked()));
  await a.click(".rx-dc-pop[data-rx-add] [data-rx-new]"); // the text box only appears after this click
  await a.waitForSelector(".rx-dc-pop[data-rx-add] input[type=text]");
  await a.fill(".rx-dc-pop[data-rx-add] input[type=text]", "SDUI list"); await a.press(".rx-dc-pop[data-rx-add] input[type=text]", "Enter");
  await a.waitForSelector(".rx-dc-pop[data-rx-add] input[type=checkbox]:checked");
  const pl = await get("roxtra.playlists");
  const sduiItem = pl?.lists?.find((l) => l.name === "SDUI list")?.items?.[0]; // the built-in Bookmarks list is stored first (made by the one-time move), so never index lists[0]
  check("add-to-playlist stores universe, placeId (as root place) and name from the tile", sduiItem?.universeId === 1002 && sduiItem.rootPlaceId === 222 && sduiItem.name === "Beta", JSON.stringify(pl?.lists?.map((l) => [l.id, l.name, l.items.length])));
  await a.screenshot({ path: path.join(OUT, "sdui-addpop.png") });
  await a.check('.rx-dc-pop[data-rx-add] input[data-list="bookmarks"]'); // the built-in list: made on first use, the tile goes in it
  await a.waitForFunction(() => document.querySelector('.rx-dc-pop[data-rx-add] input[data-list="bookmarks"]')?.checked);
  const pl2 = await get("roxtra.playlists");
  const bm = pl2?.lists?.find((l) => l.id === "bookmarks");
  check("ticking Bookmarks stores the tile in the built-in list; the other list is unchanged", bm?.items?.length === 1 && bm.items[0].universeId === 1002 && pl2.lists.find((l) => l.name === "SDUI list")?.items?.length === 1, JSON.stringify(pl2?.lists?.map((l) => [l.id, l.items.length])));
  await a.keyboard.press("Escape");
  await del("roxtra.playlists"); await del("roxtra.hiddenGames");
  await t1.evaluate((li) => {
    li.querySelector("a").href = "/games/987/Test?universeId=4321";
    li.querySelector(".text-title-medium").textContent = "New";
  });
  await t1.locator('[aria-label="Hide New"]').waitFor();
  check("recycled card clears previous votes", await t1.getAttribute("data-rx-r") === null);
  await t1.evaluate((li) => {
    li.querySelector("a").href = "/games/999/Test?universeId=4567";
    li.querySelector(".rx-dc-hidebtn").click();
  });
  await t1.waitFor({ state: "hidden" });
  check("hide reads current link before observer runs", !!(await get("roxtra.hiddenGames"))?.items?.[4567]);
  const strayKeys = await sw.evaluate(async () => { const g = await chrome.storage.local.get(null); return { hid77: g["roxtra.hiddenGames@77"]?.items?.[1002]?.name, pl77: g["roxtra.playlists@77"]?.lists?.[0]?.name, unscoped: ["roxtra.hiddenGames", "roxtra.playlists", "roxtra.gameBookmarks"].filter((k) => k in g) }; });
  check("account 77's hidden game and playlist are untouched; nothing was written unscoped", strayKeys.hid77 === "Beta" && strayKeys.pl77 === "Secret77" && strayKeys.unscoped.length === 0, JSON.stringify(strayKeys));
  check("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
} finally { await ctx.close(); }
const bad = results.filter((x) => !x).length;
console.log(`${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
