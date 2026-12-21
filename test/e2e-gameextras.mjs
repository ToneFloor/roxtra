// Game-page extras. Part A uses the live public page (logged out): subplaces tab, badge sort, bot scan (real avatars).
// Part B loads the same live page but fakes the signed-in parts (user id meta + mocked API answers): badge dates/ownership,
// friends who played, the Bookmarks playlist (old bookmark key moved in), and the bot chip (mocked identical headshots). Nothing here touches a real account.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os"; import zlib from "node:zlib";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-gx-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
// Bookmarks are per Roblox account: key roxtra.gameBookmarks@<user id>. Part B is signed in as the faked user 777; account 888 shares the browser and has its own.
const getBm = (who = 777) => sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k], `roxtra.gameBookmarks@${who}`);
// Bookmarks are the built-in "Bookmarks" playlist (id "bookmarks") of roxtra.playlists@<user id>; the old key is only read once, to move it there.
const getPl = (who = 777) => sw.evaluate(async (k) => (await chrome.storage.local.get(k))[k], `roxtra.playlists@${who}`);
const GAME = "https://www.roblox.com/games/920587237/Adopt-Me";
const SUB = "https://www.roblox.com/games/101395111990323/Trading-Hub-v2";
// RX_GAME_HTML=<file>: replay a saved copy of the game page instead of loading it live (Roblox blocks a PC after too many loads).
const gameHtml = process.env.RX_GAME_HTML ? fs.readFileSync(process.env.RX_GAME_HTML, "utf8") : "";
if (gameHtml) await ctx.route((u) => u.href === GAME || u.href === SUB, (r) => r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: gameHtml }));
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
// The bot chip's mock headshot: a 16x16 grey image with black/white quadrants. A flat 1x1 image puts every pixel exactly on the
// hash's mean, so Brave's canvas farbling (+-1 on a few read-back pixels) flipped bits and 3% of identical heads stopped matching.
// Real headshots have contrast; so does this one.
const BOT_PNG = (() => {
  const W = 16, raw = Buffer.alloc((W + 1) * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) raw[y * (W + 1) + 1 + x] = (x < 8) !== (y < 8) ? 230 : 20;
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 0; // 8-bit greyscale
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
})();
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token,roblox-universe-id", "access-control-allow-methods": "GET,POST,OPTIONS" };
const json = (route, body, status = 200) => route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: pre }) : route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const ignorable = (e) => /rbxcdn\.com/.test(e.stack || "");
try {
  // ───────────── Part A: live, logged out ─────────────
  await setSettings({ "games.botDetector": true });
  const a = await ctx.newPage(); const errsA = [];
  a.on("pageerror", (e) => { if (!ignorable(e)) errsA.push(e.message); });
  const calls = { places: 0, badgesU: 0, servers: 0, awarded: 0, friends: 0 };
  a.on("request", (r) => { const u = r.url();
    if (/develop\.roblox\.com\/v2\/universes\/\d+\/places/.test(u)) calls.places++;
    // Roblox's own page now fetches this list itself (with languageCode/urlLocale, checked 2026-12-15); count only ROXTRA's call
    if (/badges\.roblox\.com\/v1\/universes\/\d+\/badges/.test(u) && !/languageCode=/.test(u)) calls.badgesU++;
    if (/games\.roblox\.com\/v1\/games\/\d+\/servers\/Public/.test(u)) calls.servers++;
    if (/awarded-dates/.test(u)) calls.awarded++;
    if (/friendsWhoPlayed/.test(u)) calls.friends++; });
  const iconStatus = []; a.on("response", (r) => { if (/thumbnails\.roblox\.com\/v1\/places\/gameicons/.test(r.url())) iconStatus.push(r.status()); });
  await a.goto(GAME, { waitUntil: "domcontentloaded" });
  await a.waitForSelector("#tab-rx-subplaces", { timeout: 30000 });
  await a.waitForSelector("#rx-gx", { state: "attached", timeout: 15000 });
  // Store tools no longer add a tab when Roblox has its own Store tab (they sit inside #store since 2026-12-19, e2e-gamestore.mjs):
  // 3 native tabs (About, Store, Servers) + Subplaces + Events (games.eventsTab, 2026-12-21) = 5, and no #tab-rx-store
  check("subplaces tab added next to the native tabs", (await a.locator("#horizontal-tabs > li:not([id^='tab-rx-'])").count()) === 3 && (await a.locator("#horizontal-tabs > li#tab-rx-subplaces").count()) === 1);
  await a.waitForTimeout(1500); // give the store loader time to (wrongly) add its fallback tab
  check("no separate Store tools tab beside Roblox's Store tab (5 tabs total)", (await a.locator("#tab-rx-store").count()) === 0 && (await a.locator("#horizontal-tabs > li").count()) === 5, await a.$eval("#horizontal-tabs", (e) => e.textContent.replace(/\s+/g, " ").trim()));
  const widths = await a.$$eval("#horizontal-tabs > li", (els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  check("5 tabs share one row (no wrapping)", new Set(widths).size === 1, widths.join(","));
  check("logged out: no friends / awarded-dates calls", calls.friends === 0 && calls.awarded === 0, JSON.stringify(calls));
  check("lazy: no subplaces or badge-universe call before use", calls.places === 0 && calls.badgesU === 0, JSON.stringify(calls));

  // bot scan runs once (setting on) against REAL data and reports through data-rx-bot
  await a.waitForFunction(() => document.getElementById("rx-gx")?.dataset.rxBot, null, { timeout: 60000 }).catch(() => {});
  const bot = await a.getAttribute("#rx-gx", "data-rx-bot");
  const m = /^(none|some|lots|unknown|error):(\d+):(\d+)$/.exec(bot ?? "") ?? [];
  console.log("    bot scan result:", bot, "servers calls:", calls.servers);
  check("logged out: Roblox sends no player tokens, so exactly one servers call, no verdict, no chip, no error", m[1] === "unknown" && Number(m[2]) === 0 && calls.servers === 1 && (await a.locator("#rx-gx-bots").count()) === 0, `result=${bot}`);

  // subplaces
  await a.click("#tab-rx-subplaces a");
  await a.waitForSelector("#rx-subplaces .rx-gx-card", { timeout: 20000 });
  check("one places request for the whole list", calls.places === 1, `places=${calls.places}`);
  const names = await a.$$eval("#rx-subplaces .rx-gx-card .nm", (e) => e.map((x) => x.textContent));
  const metas = await a.$$eval("#rx-subplaces .rx-gx-card small", (e) => e.map((x) => x.textContent));
  check("subplaces listed, main place first", names.length >= 3 && /^Main place/.test(metas[0]), `${names.length}: ${names.join(" | ")}`);
  check("hash set and tab active", (await a.evaluate(() => location.hash)) === "#!/subplaces" && (await a.locator("#tab-rx-subplaces.active").count()) === 1 && (await a.locator("#rx-subplaces.active").count()) === 1);
  check("native About pane no longer active", (await a.locator("#about.active").count()) === 0);
  await a.selectOption("#rx-subplaces select >> nth=0", "name"); await a.selectOption("#rx-subplaces select >> nth=1", "asc");
  const sorted = await a.$$eval("#rx-subplaces .rx-gx-card .nm", (e) => e.map((x) => x.textContent));
  check("sort by name ascending, client-side (no extra request)", sorted.join("|") === [...names].sort((x, y) => x.localeCompare(y)).join("|") && calls.places === 1, sorted.join("|"));
  await a.fill("#rx-subplaces input[type=search]", "hub v2");
  check("search filters", (await a.locator("#rx-subplaces .rx-gx-card").count()) === 1);
  await a.fill("#rx-subplaces input[type=search]", "");
  await a.locator("#rx-subplaces").scrollIntoViewIfNeeded();
  await a.waitForTimeout(1500);
  await a.screenshot({ path: path.join(OUT, "gx-subplaces.png") });
  // live thumbnails: give a slow answer up to 10 s more; a 429 / 5xx from Roblox is a network flake, not a Roxtra bug (reported, skipped)
  await a.waitForSelector("#rx-subplaces .rx-gx-card img", { state: "attached", timeout: 10000 }).catch(() => {});
  const icons = await a.locator("#rx-subplaces .rx-gx-card img").count();
  if (!icons && iconStatus.some((st) => st === 429 || st >= 500)) console.log(`SKIP  place icons loaded (Roblox thumbnails answered ${iconStatus.join(",")}: live rate limit / outage)`);
  else check("place icons loaded", icons >= 1, `icons=${icons} gameicons statuses=${iconStatus.join(",") || "none"}`);
  // switching to a native tab hands the view back
  await a.click("#tab-store a");
  await a.waitForTimeout(400);
  check("native Store tab works and ours lets go", (await a.locator("#tab-rx-subplaces.active").count()) === 0 && (await a.locator("#rx-subplaces.active").count()) === 0 && (await a.locator("#store.active").count()) === 1);
  await a.click("#tab-about a");
  await a.waitForTimeout(400);
  check("About tab comes back", (await a.locator("#about.active").count()) === 1 && (await a.locator("#rx-subplaces.active").count()) === 0);

  // badge sort
  await a.locator(".game-badges-list").scrollIntoViewIfNeeded();
  check("sort menu on the badge list", (await a.locator(".game-badges-list select.rx-bsort").count()) === 1);
  await a.selectOption(".game-badges-list select.rx-bsort", "mostWon");
  await a.waitForSelector(".game-badges-list.rx-sorted .rx-sorted-list .badge-row", { timeout: 25000 });
  await a.waitForTimeout(1200);
  const won = await a.$$eval(".rx-sorted-list .badge-row", (rows) => rows.map((r) => Number([...r.querySelectorAll(".badge-stats-container li")].find((li) => /Won Ever/.test(li.textContent))?.querySelector(".badge-stats-info")?.textContent.replace(/,/g, ""))));
  check("badges sorted by most won (descending)", won.length >= 5 && won.every((v, i) => i === 0 || won[i - 1] >= v), won.slice(0, 8).join(","));
  check("native list hidden while sorted", await a.$eval(".game-badges-list > ul.stack-list:not(.rx-sorted-list)", (e) => getComputedStyle(e).display === "none"));
  await a.screenshot({ path: path.join(OUT, "gx-badges-sorted.png"), clip: await a.locator(".game-badges-list").boundingBox() });
  await a.selectOption(".game-badges-list select.rx-bsort", "default");
  check("default order shows the native list again", await a.$eval(".game-badges-list > ul.stack-list:not(.rx-sorted-list)", (e) => getComputedStyle(e).display !== "none"));
  await a.evaluate(() => scrollTo(0, 0)); await a.waitForTimeout(300);
  await a.screenshot({ path: path.join(OUT, "gx-top.png"), clip: { x: 0, y: 150, width: 1280, height: 520 } });
  check("part A: no page errors", errsA.length === 0, errsA.join("|"));

  // subplace page: notice from page metadata only
  await setSettings({ "games.botDetector": false });
  await a.goto(SUB, { waitUntil: "domcontentloaded" });
  const note = await a.waitForSelector("#rx-gx-subplace", { timeout: 25000 }).catch(() => null);
  check("subplace page shows the 'open main place' line", !!note && (await note.getAttribute("href")) === "https://www.roblox.com/games/920587237", note ? await note.getAttribute("href") : "no chip (page may be unavailable logged out)");
  check("logged out: no bookmark or playlist button (they belong to an account) and nothing stored for anyone", (await a.locator("#rx-gx-pl").count()) === 0 && (await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("roxtra.gameBookmarks")))).length === 0);
  await a.close();

  // ───────────── Part B: faked sign-in, mocked answers ─────────────
  await setSettings({ "games.botDetector": true });
  const b = await ctx.newPage(); const errsB = []; let uniHeader = "";
  b.on("pageerror", (e) => { if (!ignorable(e)) errsB.push(e.message); });
  await b.addInitScript(() => { try { localStorage.removeItem("rx.bot.920587237"); } catch {} });
  await b.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const m = document.createElement("meta"); m.name = "user-data"; m.dataset.userid = "777"; document.head.append(m);
  }));
  let batchCalls = 0, serversB = 0, awardedUrl = "";
  await b.route(/badges\.roblox\.com\/v1\/users\/777\/badges\/awarded-dates/, (r) => { awardedUrl = r.request().url(); json(r, { data: [{ badgeId: 2124439922, awardedDate: "2023-05-06T10:00:00Z" }] }); });
  await b.route(/friends\.roblox\.com\/v1\/users\/777\/friendsWhoPlayed/, (r) => { uniHeader = r.request().headers()["roblox-universe-id"] ?? ""; json(r, { data: [
    { friendUserId: 11, lastPlayedTimestamp: "2026-11-01T00:00:00Z" }, { friendUserId: 12, lastPlayedTimestamp: "2026-12-01T00:00:00Z" }, { friendUserId: 13 }] }); });
  await b.route(/users\.roblox\.com\/v1\/users$/, (r) => json(r, { data: [{ id: 11, name: "ann", displayName: "Ann" }, { id: 12, name: "ben", displayName: "Ben" }, { id: 13, name: "cat", displayName: "Cat" }] }));
  await b.route(/thumbnails\.roblox\.com\/v1\/users\/avatar-headshot/, (r) => json(r, { data: [11, 12, 13].map((id) => ({ targetId: id, state: "Completed", imageUrl: `https://tr.rbxcdn.com/mock/head${id}.png` })) }));
  await b.route(/tr\.rbxcdn\.com\/mock\//, (r) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "image/png" }, body: PNG }));
  await b.route(/tr\.rbxcdn\.com\/mock\/bot\.png/, (r) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "image/png" }, body: BOT_PNG }));
  await b.route(/games\.roblox\.com\/v1\/games\/\d+\/servers\/Public/, (r) => { serversB++; json(r, { nextPageCursor: null, data: Array.from({ length: 60 }, (_, i) => ({ id: "s" + i, maxPlayers: 12, playing: 5, fps: 60, ping: 50, playerTokens: Array.from({ length: 5 }, (_, k) => `tok-${i}-${k}`) })) }); });
  await b.route(/thumbnails\.roblox\.com\/v1\/batch/, (r) => { batchCalls++; if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const reqs = JSON.parse(r.request().postData()); json(r, { data: reqs.map((q) => ({ requestId: q.requestId, targetId: 0, state: "Completed", imageUrl: "https://tr.rbxcdn.com/mock/bot.png" })) }); });
  // account 888 bookmarked this very game; account 777 (signed in below) must not see it, change it, or inherit it
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.gameBookmarks@888": { version: 1, categories: [], bookmarks: { 383310974: { universeId: 383310974, rootPlaceId: 920587237, name: "Adopt Me! (888)", categoryIds: [], addedAt: 1 } } } }); });
  // account 777 still has the OLD bookmark key (two games, one in a category): the first page load moves it into the Bookmarks playlist
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.gameBookmarks@777": { version: 1, categories: [{ id: "uncategorized", name: "Uncategorized" }, { id: "c1", name: "Obby" }], bookmarks: { 111: { universeId: 111, rootPlaceId: 1110, name: "Old One", categoryIds: ["c1"], addedAt: 1 }, 222: { universeId: 222, rootPlaceId: 2220, name: "Old Two", categoryIds: ["uncategorized"], addedAt: 2 } } } }); });
  await b.goto(GAME, { waitUntil: "domcontentloaded" });
  await b.addStyleTag({ content: "#navigation-container{display:none!important}" }); // the faked user-data meta makes Roblox open its signed-in sidebar over the content
  await b.waitForSelector("#rx-gx-pl", { timeout: 30000 });
  // badge ownership + date
  await b.waitForSelector(".game-badges-list .rx-badge-earned", { timeout: 20000 });
  const rowsState = await b.$$eval(".game-badges-list > ul.stack-list:not(.rx-sorted-list) .badge-row", (rows) => rows.map((r) => ({ id: /badges\/(\d+)/.exec(r.querySelector("a").href)[1], unowned: r.classList.contains("rx-badge-unowned"), line: r.querySelector(".rx-badge-earned")?.textContent ?? "" })));
  const mine = rowsState.find((r) => r.id === "2124439922");
  check("owned badge shows earned date, not dimmed", mine && !mine.unowned && /You earned this: .*2023/.test(mine.line), JSON.stringify(mine));
  check("other badges are dimmed and have no date", rowsState.filter((r) => r.id !== "2124439922").every((r) => r.unowned && !r.line) && rowsState.length >= 2, JSON.stringify(rowsState.map((r) => [r.id, r.unowned])));
  check("ONE batched awarded-dates request for all listed badges", /badgeIds=[\d,]{20,}/.test(awardedUrl) && awardedUrl.includes("2124439922"), awardedUrl);
  // sorted list also gets dates
  await b.selectOption(".game-badges-list select.rx-bsort", "name");
  await b.waitForSelector(".rx-sorted-list .badge-row", { timeout: 25000 });
  await b.waitForSelector(".rx-sorted-list .rx-badge-earned", { timeout: 15000 }).catch(() => {});
  const sortedOwned = await b.$$eval(".rx-sorted-list .badge-row", (rows) => rows.filter((r) => !r.classList.contains("rx-badge-unowned")).length);
  check("sorted list is decorated too (1 owned)", sortedOwned === 1, `owned=${sortedOwned}`);
  await b.selectOption(".game-badges-list select.rx-bsort", "default");
  // friends who played
  await b.waitForSelector("#rx-gx-friends", { timeout: 15000 });
  check("friends line counts 3 and sends the universe header", /3 friends played/.test(await b.textContent("#rx-gx-friends")) && uniHeader === "383310974", `header=${uniHeader}`);
  await b.click("#rx-gx-friends");
  await b.waitForSelector(".rx-gx-modal .rx-gx-li", { timeout: 5000 });
  const fl = await b.$$eval(".rx-gx-modal .rx-gx-li .tx", (e) => e.map((x) => x.textContent));
  check("friends list: newest first, names + last played", fl.length === 3 && /^Ben/.test(fl[0]) && /^Ann/.test(fl[1]) && /^Cat/.test(fl[2]) && /Last played/.test(fl[0]) && !/Last played/.test(fl[2]), fl.join(" | "));
  await b.screenshot({ path: path.join(OUT, "gx-friends.png") });
  await b.keyboard.press("Escape");
  await b.waitForSelector(".rx-gx-modal", { state: "detached", timeout: 3000 }); // the modal fades out before it is removed
  check("Esc closes the modal", (await b.locator(".rx-gx-modal").count()) === 0);
  // bot chip (mock: identical headshots)
  await b.waitForSelector("#rx-gx-bots", { timeout: 20000 });
  const botTxt = await b.textContent("#rx-gx-bots");
  check("bot chip: lots, from 250 identical headshots (50 servers x 5), one servers call", /Lots of possible bots \(100%\)/.test(botTxt) && serversB === 1 && /^lots:250:100$/.test(await b.getAttribute("#rx-gx", "data-rx-bot")), `${botTxt} servers=${serversB} batch=${batchCalls} attr=${await b.getAttribute("#rx-gx", "data-rx-bot")}`);
  await b.waitForTimeout(500);
  check("badge progress line from the same ownership data: one badge owned", /^You have 1 of (the )?\d+ badges/.test((await b.textContent(".rx-badge-progress")) ?? ""), await b.textContent(".rx-badge-progress").catch(() => "none"));
  await b.evaluate(() => scrollTo(0, 0));
  await b.screenshot({ path: path.join(OUT, "gx-strip.png"), clip: { x: 100, y: 430, width: 1100, height: 150 } });

  // one row: Favorite, Playlist (no second Bookmark button any more); the votes under it
  const row = await b.evaluate(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(); const pl = q("#rx-gx-pl"), ul = q("ul.favorite-follow-vote-share"), v = q(".favorite-follow-vote-share > .voting-panel");
    return { over: Math.round(pl.right - ul.right), votes: Math.round(v.top - pl.bottom) }; });
  check("Playlist shares Roblox's icon row, votes on the line below", row.over <= 0 && row.votes >= 0, JSON.stringify(row));
  check("no Bookmark button and no old chips left", (await b.locator("#rx-gx-bm, #rx-gx-bmlist, #rx-ev-bar, #rx-pl-add, #rx-pl-open").count()) === 0);

  // the move of the old key into the Bookmarks playlist
  await b.waitForTimeout(1500);
  await b.click("#rx-gx-pl");
  await b.waitForSelector("[data-rx-add] input[data-list=bookmarks]");
  const moved = await getPl();
  const mainList = moved?.lists?.find((l) => l.id === "bookmarks");
  check("old bookmarks moved into the Bookmarks playlist, once each, oldest first", moved?.bookmarksMigrated === true && mainList?.name === "Bookmarks" && JSON.stringify(mainList.items.map((i) => i.universeId)) === "[111,222]", JSON.stringify(moved));
  check("the old category became a playlist", moved.lists.some((l) => l.name === "Obby" && l.items.length === 1 && l.items[0].universeId === 111));
  check("the old key is gone after the move, account 888's is untouched", (await getBm()) === undefined && (await getBm(888))?.bookmarks?.[383310974]?.name === "Adopt Me! (888)", JSON.stringify(await getBm()));
  check("account 888's bookmark of this game is not shown to account 777", !(await b.$eval("[data-rx-add] input[data-list=bookmarks]", (i) => i.checked)));
  await b.check("[data-rx-add] input[data-list=bookmarks]");
  await b.waitForTimeout(500);
  const saved = (await getPl()).lists.find((l) => l.id === "bookmarks").items.find((i) => i.universeId === 383310974);
  check("ticking Bookmarks saves name and root place locally", saved && saved.rootPlaceId === 920587237 && /Adopt Me/.test(saved.name), JSON.stringify(saved));
  await b.reload({ waitUntil: "domcontentloaded" });
  await b.addStyleTag({ content: "#navigation-container{display:none!important}" });
  await b.waitForSelector("#rx-gx-pl", { timeout: 30000 });
  await b.click("#rx-gx-pl");
  await b.waitForSelector("[data-rx-add] input[data-list=bookmarks]:checked", { timeout: 30000 });
  check("bookmark survives reload, and the move did not run twice", (await getPl()).lists.find((l) => l.id === "bookmarks").items.length === 3);
  await b.uncheck("[data-rx-add] input[data-list=bookmarks]");
  await b.waitForTimeout(300);
  await b.click("#rx-gx-pl"); // close the menu again
  await b.click("#rx-gx-pl");
  await b.click("[data-rx-add] [data-rx-new]");
  await b.fill("[data-rx-add] .rx-dc-in", "Faves");
  await b.press("[data-rx-add] .rx-dc-in", "Enter");
  await b.waitForSelector("[data-rx-add] input[type=checkbox]:checked");
  await b.focus("[data-rx-add] input[type=checkbox]:checked");
  await b.keyboard.press("Space");
  await b.waitForSelector("[data-rx-add] input[type=checkbox]:not(:checked)");
  check("ticking a playlist keeps the keyboard on it", await b.evaluate(() => document.activeElement?.matches("[data-rx-add] input[type=checkbox]")));
  const gap = () => b.evaluate(() => Math.round(document.querySelector("[data-rx-add]").getBoundingClientRect().top - document.getElementById("rx-gx-pl").getBoundingClientRect().bottom));
  check("the popover stays clear of the page's scrollbar", await b.evaluate(() => document.querySelector("[data-rx-add]").getBoundingClientRect().right <= document.body.clientWidth));
  const gap0 = await gap();
  await b.evaluate(() => scrollBy(0, 60)); await b.waitForTimeout(200);
  check("the popover follows its button when the page scrolls", gap0 === 6 && (await gap()) === 6, `${gap0} -> ${await gap()}`);
  await b.click(".rx-dc-pop[data-rx-add] button:has-text('All playlists')");
  await b.waitForSelector(".rx-dc-modal .rx-dc-chips");
  check("Bookmarks is the first playlist and cannot be renamed or deleted", /^Bookmarks/.test(await b.textContent(".rx-dc-chips button:first-child")) && (await b.locator(".rx-dc-modal button:has-text('Delete playlist'), .rx-dc-modal button:has-text('Rename')").count()) === 0);
  await b.screenshot({ path: path.join(OUT, "gx-bmlist.png") });
  const other = await getBm(888), strays = await sw.evaluate(async () => "roxtra.gameBookmarks" in (await chrome.storage.local.get("roxtra.gameBookmarks")) || "roxtra.playlists" in (await chrome.storage.local.get("roxtra.playlists")));
  check("account 888's bookmark is untouched and no unscoped key was written", other?.bookmarks?.[383310974]?.name === "Adopt Me! (888)" && !strays, JSON.stringify(other));
  check("part B: no page errors", errsB.length === 0, errsB.join("|"));
} catch (e) { console.log("FAIL exception:", e.stack || e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
