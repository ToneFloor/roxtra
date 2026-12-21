// Logged-in /charts uses "SDUI" tiles. This page is a MOCK that mirrors that markup (docs/port/specs/live-selectors.md, 2026-12-15):
//   div#collection-carousel-item (id repeated on every item) > div.height-full > div.sdui-game-tile.sdui-game-tile-wrapper
//     > a.sdui-game-tile-primary[href ...?placeId=&universeId=] (> image container, div[data-sdui-text].text-title-medium) + footer
//     footer: [data-testid=tile-footer-left] span[data-sdui-text] (rating) and [data-testid=tile-footer-right] span[data-sdui-text] (players)
// Row 1 sits in a flex overflow-x:auto container (CSS order works); row 2 in a plain block container (it does not).
// All Roblox API calls are mocked; the extension is the real build. Each check below fails on code that only knows li.game-card.
// Run: node next/build.mjs --test, then RX_OUT=dist-next-test node test/e2e-discover-sdui.mjs
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, shown as whole, steps, until } from "../next/test/discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs";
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
await ctx.route((u) => u.protocol !== "chrome-extension:", (r) => { const u = r.request().url(); if (/^https:\/\/www\.roblox\.com\/charts/.test(u)) return r.fulfill({ status: 200, contentType: "text/html", body: HTML }); return r.abort(); }); // not our own files: features load from them now
await ctx.route(/games\.roblox\.com\/v1\/games\/votes/, (r) => { const ids = /universeIds=([\d,]+)/.exec(r.request().url())[1].split(",").map(Number); calls.votes.push(ids);
  const v = { 1001: [950, 50], 1002: [600, 400], 1003: [990, 10], 1004: [700, 300] };
  for (const id of ids) v[id] ??= [0, 0]; json(r, { data: ids.map((id) => ({ id, upVotes: v[id][0], downVotes: v[id][1] })) }); });
await ctx.route(/explore-api\/v1\/get-sorts/, (r) => { calls.sorts++; json(r, { error: "mock down" }, 500); }); // nothing may ask for it any more
await ctx.route(/thumbnails\.roblox\.com\/v1\/games\/icons/, (r) => json(r, { data: [] }));

const errs = [];
await closeWelcome(ctx); // before our tab: it may open in an empty one
const a = await ctx.newPage(); a.on("pageerror", (e) => errs.push(e.message));
const names = (sel) => a.$$eval(`${sel} #collection-carousel-item`, (els) => els.filter((e) => getComputedStyle(e).display !== "none").map((e) => ({ n: e.querySelector(".text-title-medium").textContent, x: e.getBoundingClientRect().x })).sort((p, q) => p.x - q.x).map((o) => o.n));
/** The kit's windows and menus are found by role and name. Run it on a `--test` build: there the closed boxes are open. */
const bar = a.locator("[data-rx-tools]"), tiles = (sel = "") => a.locator(`${sel} #collection-carousel-item`), menu = a.getByRole("menu");
const tileOf = (row, u) => a.locator(`${row} #collection-carousel-item:has(a[href*="universeId=${u}"])`);
const pick = async (...names) => { for (const name of names) { await bar.getByRole("button", { name: /^Sort/ }).click(); await menu.getByRole("menuitemcheckbox", { name, exact: true }).click(); await menu.waitFor({ state: "detached" }); } };
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
/** Cards glide to their place: the order counts once they are there. */
const order = async (n, sel, want) => { await until(n, async () => same(await names(sel), want)).catch(() => {}); const got = await names(sel); check(n, same(got, want), got.join()); };
const status = () => bar.getByRole("status").textContent();
const RATIO = { 1001: "95.0% liked (950 up, 50 down)", 1002: "60.0% liked (600 up, 400 down)", 1003: "99.0% liked (990 up, 10 down)", 1004: "70.0% liked (700 up, 300 down)" };
try {
  a.setDefaultTimeout(10000);
  // Charts' own small + and X buttons are checked here; the tile hover buttons that replace them have e2e-tiles.mjs
  await sw.evaluate(async () => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), "discover.tileButtons": false } }); });
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.hiddenGames@77": { version: 1, items: { 1002: { universeId: 1002, name: "Beta", at: 1 } } }, "roxtra.playlists@77": { version: 1, lists: [{ id: "l77", name: "Secret77", items: [] }] } }); });
  await a.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  const step = steps(check, () => a);
  await step("the row of tools", async () => {
    await bar.getByRole("button", { name: /^Sort/ }).waitFor({ timeout: 20000 });
    check("bar mounts after the header on the SDUI page", await a.evaluate(() => document.querySelector(".games-list-header").nextElementSibling.hasAttribute("data-rx-tools")));
  });
  const t1 = tiles("#c1").first();
  const press = async (t, name) => { await a.mouse.move(5, 5); await t.hover(); const b = t.getByRole("button", { name }); await whole(b); await b.click(); };
  await step("cards and votes", async () => {
    const liked = '[data-testid="tile-footer-left"] span[title*="liked"]';
    await until("a rating on all 7", async () => (await a.locator(liked).count()) === 7).catch(() => {});
    check("all 7 repeated-id items are found (not just the first)", (await a.locator(liked).count()) === 7);
    const tips = await a.$$eval("#collection-carousel-item", (l) => l.map((c) => c.querySelector('[data-testid="tile-footer-left"] span[data-sdui-text]').title));
    check("universe ids come from the link query string: every tile has the votes of its own game", same(tips, [1001, 1002, 1003, 1004, 1004, 1002, 1001].map((u) => RATIO[u])), JSON.stringify(tips));
    let pairs = 0;
    for (let i = 0; i < 7; i++) {
      const t = tiles().nth(i), name = await t.locator(".text-title-medium").textContent(); await t.hover();
      await t.getByRole("button", { name: `Hide ${name}`, exact: true }).waitFor().catch(() => {});
      pairs += await t.evaluate((c, n) => { const own = (l) => { const b = c.querySelectorAll(`.sdui-game-tile button[aria-label="${l}"]`); return b.length === 1 && !b[0].closest("a"); }; return own(`Hide ${n}`) && own(`Add ${n} to a playlist`) && document.querySelectorAll('#content button[aria-label^="Hide "]').length === 1; }, name) ? 1 : 0;
    }
    check("+ and X buttons on every tile you point at, inside .sdui-game-tile and outside the link", pairs === 7, String(pairs));
    await a.mouse.move(5, 5);
    const tip = await a.$eval('#c1 [data-testid="tile-footer-left"] span[data-sdui-text]', (e) => e.title);
    check("like ratio: exact tooltip on the tile's own rating text", /^95\.0% liked \(950 up, 50 down\)$/.test(tip), tip);
    check("votes fetched in ONE batch with the 4 distinct universes", calls.votes.length === 1 && calls.votes[0].slice().sort().join() === "1001,1002,1003,1004", JSON.stringify(calls.votes));
    await a.screenshot({ path: path.join(OUT, "sdui-bar.png") });
  });
  await step("sort", async () => {
    // sort: only inside its own carousel; the block row cannot be re-ordered
    const row2Before = await names("#c2");
    await pick("Players");
    await order("flex row: sorted by players high to low (visual order)", "#c1", ["Gamma", "Delta", "Alpha", "Beta"]);
    check("block row (CSS order would do nothing): left alone", (await names("#c2")).join() === row2Before.join() && (await a.$$eval("#c2 #collection-carousel-item", (e) => e.every((x) => x.style.order === ""))), (await names("#c2")).join());
    check("status says one row cannot be re-ordered", /1 row can't be sorted/.test(await status()), await status());
    check("sorting stayed inside the carousel (same 4 tiles)", (await a.$$eval("#c1 #collection-carousel-item", (e) => e.length)) === 4);
    await pick("Low to high");
    await order("low to high", "#c1", ["Beta", "Alpha", "Delta", "Gamma"]);
    await pick("Rating"); // a new sort starts high to low
    await order("rating sort uses the exact votes (Gamma 99 > Alpha 95 > Delta 70 > Beta 60), not the labels", "#c1", ["Gamma", "Alpha", "Delta", "Beta"]);
    await pick("Name"); // names start with A
    await order("name A to Z", "#c1", ["Alpha", "Beta", "Delta", "Gamma"]);
    await pick("Roblox order");
    await order("default restores the order", "#c1", ["Alpha", "Beta", "Gamma", "Delta"]);
  });
  await step("filter", async () => {
    // filters (work in both rows, including the non-flex one)
    await bar.getByRole("button", { name: /^Filter/ }).click();
    const filter = a.getByRole("dialog", { name: "Filter these experiences" }), least = filter.getByRole("textbox", { name: "Players, at least" }), rating = filter.getByRole("textbox", { name: "Rating, at least (%)" }), find = filter.getByRole("searchbox", { name: "Name" });
    await least.fill("10000");
    await order("min players 10000 filters both rows (players read from the footer text)", "#c1", ["Alpha", "Gamma", "Delta"]);
    await order("min players 10000: the second row too", "#c2", ["Delta", "Alpha"]);
    await least.fill(""); await find.fill("GAM");
    await order("name filter reads div.text-title-medium, case-insensitive", "#c1", ["Gamma"]);
    await order("name filter: nothing left in the second row", "#c2", []);
    await find.fill(""); await rating.fill("90");
    await order("min rating 90 uses exact votes (Alpha 95, Gamma 99)", "#c1", ["Alpha", "Gamma"]);
    await rating.fill("");
    await order("empty filters bring every tile back", "#c1", ["Alpha", "Beta", "Gamma", "Delta"]);
    await a.keyboard.press("Escape"); await filter.waitFor({ state: "detached" });
  });
  await step("later tile", async () => {
    // a tile that appears later is picked up and obeys an active sort
    await pick("Players");
    await a.evaluate((html) => { document.querySelector("#c1").insertAdjacentHTML("beforeend", html); }, tile(1005, 555, "Epsilon", "88%", "9M", 9));
    await until("sorted in", async () => (await names("#c1"))[0] === "Epsilon").catch(() => {});
    check("a later tile is found and sorted in (Epsilon 9M first)", (await names("#c1"))[0] === "Epsilon" && (await names("#c1")).length === 5, (await names("#c1")).join());
    await pick("Roblox order");
    await a.evaluate(() => document.querySelector("#c1 #collection-carousel-item:last-child").remove());
  });
  await step("hide", async () => {
    // hide: the repeated-id unit is hidden, in every row
    await press(t1, "Hide Alpha");
    await order("hide X hides the tile (the #collection-carousel-item ancestor)", "#c1", ["Beta", "Gamma", "Delta"]);
    await order("hide X: in both rows", "#c2", ["Delta", "Beta"]);
    const hs = await get("roxtra.hiddenGames");
    check("hidden list stores the universe id and name", hs?.items?.[1001]?.name === "Alpha", JSON.stringify(hs));
    check("Hidden button counts 1 and status says 1 hidden", (await bar.getByRole("button", { name: "Hidden (1)", exact: true }).count()) === 1 && /1 hidden/.test(await status()), await status());
    await a.reload({ waitUntil: "domcontentloaded" });
    await bar.getByRole("button", { name: "Hidden (1)", exact: true }).waitFor();
    check("still hidden after reload", (await names("#c1")).join() === "Beta,Gamma,Delta");

    check("no Surprise me button and no get-sorts call (roulette was cut)", (await bar.getByRole("button", { name: /surprise/i }).count()) === 0 && calls.sorts === 0, JSON.stringify(calls.sorts));
  });
  await step("playlists", async () => {
    // playlists from an SDUI tile
    const t2 = tileOf("#c1", 1002);
    await press(t2, "Add Beta to a playlist");
    const pop = a.getByRole("dialog", { name: "Save to playlist" }), marks = pop.getByRole("checkbox", { name: /^Bookmarks/ }), fresh = pop.getByRole("button", { name: "New playlist" }), text = pop.getByPlaceholder("Name, then Enter");
    await whole(fresh);
    check("the popup lists the built-in Bookmarks playlist, unticked, above the New playlist row", (await marks.count()) === 1 && !(await marks.isChecked()) && (await pop.getByText("Bookmarks").first().boundingBox()).y < (await fresh.boundingBox()).y);
    check("the text box only appears after a press on New playlist", (await text.count()) === 0);
    await fresh.click(); await whole(text); await text.fill("SDUI list"); await text.press("Enter");
    const mine = pop.getByRole("checkbox", { name: /^SDUI list/ }); await mine.waitFor(); await until("ticked", () => mine.isChecked());
    const pl = await get("roxtra.playlists");
    const sduiItem = pl?.lists?.find((l) => l.name === "SDUI list")?.items?.[0]; // the built-in Bookmarks list is stored first (made by the one-time move), so never index lists[0]
    check("add-to-playlist stores universe, placeId (as root place) and name from the tile", sduiItem?.universeId === 1002 && sduiItem.rootPlaceId === 222 && sduiItem.name === "Beta", JSON.stringify(pl?.lists?.map((l) => [l.id, l.name, l.items.length])));
    await a.screenshot({ path: path.join(OUT, "sdui-addpop.png") });
    await marks.check(); // the built-in list: made on first use, the tile goes in it
    const inMarks = async () => (await get("roxtra.playlists"))?.lists?.find((l) => l.id === "bookmarks");
    await until("saved", async () => (await inMarks())?.items?.length).catch(() => {});
    const pl2 = await get("roxtra.playlists"), bm = await inMarks();
    check("ticking Bookmarks stores the tile in the built-in list; the other list is unchanged", bm?.items?.length === 1 && bm.items[0].universeId === 1002 && pl2.lists.find((l) => l.name === "SDUI list")?.items?.length === 1, JSON.stringify(pl2?.lists?.map((l) => [l.id, l.items.length])));
    await a.keyboard.press("Escape"); await pop.waitFor({ state: "detached" });
  });
  await step("recycled card", async () => {
    await del("roxtra.playlists"); await del("roxtra.hiddenGames");
    await t1.waitFor({ state: "visible" });
    await t1.evaluate((li) => {
      li.querySelector("a").href = "/games/987/Test?universeId=4321";
      li.querySelector(".text-title-medium").textContent = "New";
    });
    const label = t1.locator('[data-testid="tile-footer-left"] span[data-sdui-text]');
    await until("the old votes go", async () => !(await label.getAttribute("title"))).catch(() => {});
    await a.mouse.move(5, 5); await t1.hover(); await t1.getByRole("button", { name: "Hide New" }).waitFor();
    check("recycled card clears previous votes", !(await label.getAttribute("title")), await label.getAttribute("title"));
    // the link changes in the very same press, before the button hears of it
    await a.evaluate(() => addEventListener("click", () => { document.querySelector("#c1 #collection-carousel-item a").href = "/games/999/Test?universeId=4567"; }, { capture: true, once: true }));
    const x = t1.getByRole("button", { name: /^Hide / }); await whole(x); await x.click();
    await t1.waitFor({ state: "hidden" });
    const last = (await get("roxtra.hiddenGames"))?.items;
    check("hide reads current link before observer runs", !!last?.[4567] && !last[4321], JSON.stringify(last));
  });
  const strayKeys = await sw.evaluate(async () => { const g = await chrome.storage.local.get(null); return { hid77: g["roxtra.hiddenGames@77"]?.items?.[1002]?.name, pl77: g["roxtra.playlists@77"]?.lists?.[0]?.name, unscoped: ["roxtra.hiddenGames", "roxtra.playlists", "roxtra.gameBookmarks"].filter((k) => k in g) }; });
  check("account 77's hidden game and playlist are untouched; nothing was written unscoped", strayKeys.hid77 === "Beta" && strayKeys.pl77 === "Secret77" && strayKeys.unscoped.length === 0, JSON.stringify(strayKeys));
  check("no page errors", errs.length === 0, errs.join(" | ").slice(0, 300));
} catch (e) { check("ran to its end", false, e.stack); } finally { await ctx.close(); }
const bad = results.filter((x) => !x).length;
console.log(`${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
