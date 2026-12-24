// Game-page extras. Part A uses the live public page (logged out): subplaces tab, badge sort, bot scan (real avatars).
// Part B loads the same live page but fakes the signed-in parts (user id meta + mocked API answers): badge dates/ownership,
// friends who played, the Bookmarks playlist (old bookmark key moved in), and the bot chip (mocked identical headshots). Nothing here touches a real account.
import { chromium } from "playwright";
import { addCss, launchTempContext } from "./temp-profile.mjs";
import { choose, until, whole } from "./games/page.mjs";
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
/** Wait for a state, then let the check itself say what is wrong: a state that never comes is a FAIL of that check, not an exception. */
const settle = (get, want, ms = 8000) => until(get, want, "", ms).catch(() => {});
ctx.setDefaultTimeout(12000); ctx.setDefaultNavigationTimeout(60000); // the live page can take long to answer
const go = async (p, url) => { for (let i = 0; ; i++) try { return await p.goto(url, { waitUntil: "domcontentloaded" }); } catch (e) { if (i >= 4) throw e; await new Promise((r) => setTimeout(r, 8000)); } }; // the network here drops the odd connection
/** One part of the page. When it can't go on, that is one FAIL and the next part starts from the page itself. */
const step = async (name, page, run) => {
  try { await run(); } catch (e) {
    results.push(false); console.log(`FAIL  ${name}: couldn't go on: ${String(e.message).split("\n").slice(0, 4).join(" ")}`);
    await page.screenshot({ path: path.join(OUT, `gx-stopped-${name.replace(/\W+/g, "-")}.png`) }).catch(() => {});
    for (let i = 0; i < 2; i++) await page.keyboard.press("Escape").catch(() => {}); // close what it left open
  }
};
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
  const iconStatus = [], placeStatus = []; a.on("response", (r) => { if (/develop\.roblox\.com\/v2\/universes\/\d+\/places/.test(r.url())) placeStatus.push(r.status()); if (/thumbnails\.roblox\.com\/v1\/places\/gameicons/.test(r.url())) iconStatus.push(r.status()); });
  await go(a, GAME);
  await a.waitForSelector("#tab-rx-subplaces", { timeout: 30000 });
  // Store tools no longer add a tab when Roblox has its own Store tab (they sit inside #store since 2026-12-19, e2e-gamestore.mjs):
  // 3 native tabs (About, Store, Servers) + Subplaces = 4, and no #tab-rx-store
  check("subplaces tab added next to the native tabs", (await a.locator("#horizontal-tabs > li:not([id^='tab-rx-'])").count()) === 3 && (await a.locator("#horizontal-tabs > li#tab-rx-subplaces").count()) === 1);
  await a.waitForTimeout(1500); // give the store loader time to (wrongly) add its fallback tab
  const ours = await a.$$eval("#horizontal-tabs > li[id^='tab-rx-']", (els) => els.map((e) => e.id).sort().join());
  check("no separate Store tools tab beside Roblox's Store tab: ours is Subplaces (4 tabs total)", ours === "tab-rx-subplaces" && (await a.locator("#horizontal-tabs > li").count()) === 4, await a.$eval("#horizontal-tabs", (e) => e.textContent.replace(/\s+/g, " ").trim()));
  const widths = await a.$$eval("#horizontal-tabs > li", (els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  check("4 tabs share one row (no wrapping)", widths.length === 4 && new Set(widths).size === 1, widths.join(","));
  check("logged out: no friends / awarded-dates calls", calls.friends === 0 && calls.awarded === 0, JSON.stringify(calls));
  check("lazy: no subplaces or badge-universe call before use", calls.places === 0 && calls.badgesU === 0, JSON.stringify(calls));

  // bot scan runs once (setting on) against REAL data and reports through data-rx-bot
  await a.waitForFunction(() => document.getElementById("rx-gx")?.dataset.rxBot, null, { timeout: 60000 }).catch(() => {}); // the box is only made once there is something to say
  const bot = await a.evaluate(() => document.getElementById("rx-gx")?.dataset.rxBot ?? null);
  const m = /^(none|some|lots|unknown|error):(\d+):(\d+)$/.exec(bot ?? "") ?? [];
  console.log("    bot scan result:", bot, "servers calls:", calls.servers);
  check("logged out: Roblox sends no player tokens, so exactly one servers call, no verdict, no chip, no error", m[1] === "unknown" && Number(m[2]) === 0 && calls.servers === 1 && (await a.locator("#rx-gx-bots").count()) === 0, `result=${bot}`);

  await step("subplaces", a, async () => {
    // subplaces
    await a.click("#tab-rx-subplaces a");
    // one kit list in our shadow root: cells in reading order, those that are leaving left out
    const cells = a.locator("#rx-subplaces [role=listitem]"), field = a.getByRole("searchbox", { name: "Search subplaces" });
    const texts = (what) => cells.evaluateAll((els, q) => els.filter((e) => e.checkVisibility({ opacityProperty: true })).sort((x, y) => x.ariaPosInSet - y.ariaPosInSet).map((e) => e.querySelector(q).textContent), what);
    await cells.first().waitFor({ timeout: 20000 }).catch(async (e) => {
      const now = await a.evaluate(() => ({ hash: location.hash, open: [...document.querySelectorAll("#horizontal-tabs > li.active, .rbx-tab-content > .tab-pane.active")].map((x) => x.id), text: document.querySelector("#rx-subplaces > *")?.shadowRoot?.textContent.replace(/[^{}]*\{[^}]*\}/g, "").trim().slice(0, 200) ?? "nothing drawn" }));
      throw new Error(`no subplaces: ${JSON.stringify({ ...now, asked: calls.places, answers: placeStatus })}. ${e.message.split("\n")[0]}`);
    });
    await whole(field);
    check("one places request for the whole list", calls.places === 1, `places=${calls.places}`);
    const names = await texts("b"), metas = await texts("small"), total = Number(await cells.first().getAttribute("aria-setsize"));
    check("subplaces listed, main place first", names.length >= 3 && /^Main place/.test(metas[0]), `${names.length} of ${total}: ${names.join(" | ")}`);
    check("hash set and tab active", (await a.evaluate(() => location.hash)) === "#!/subplaces" && (await a.locator("#tab-rx-subplaces.active").count()) === 1 && (await a.locator("#rx-subplaces.active").count()) === 1);
    check("native About pane no longer active", (await a.locator("#about.active").count()) === 0);
    await choose(a, "#rx-subplaces", "Sort subplaces", "Name: A to Z"); // one menu now: what to sort by and the direction together
    const byName = [...names].sort((x, y) => x.localeCompare(y)).join("|");
    await settle(() => texts("b").then((x) => x.join("|")), byName);
    const sorted = await texts("b");
    check("sort by name ascending, client-side (no extra request)", sorted.join("|") === byName && calls.places === 1, sorted.join("|"));
    await field.fill("hub v2");
    await settle(() => cells.count().then(String), "1");
    check("search filters", (await cells.count()) === 1 && /hub v2/i.test((await texts("b"))[0] ?? ""), (await texts("b")).join("|"));
    await field.fill("");
    await settle(() => cells.count().then(String), String(names.length));
    await a.locator("#rx-subplaces").scrollIntoViewIfNeeded();
    await a.waitForTimeout(1500);
    await a.screenshot({ path: path.join(OUT, "gx-subplaces.png") }).catch(() => {});
    // live thumbnails: give a slow answer up to 10 s more; a 429 / 5xx from Roblox is a network flake, not a Roxtra bug (reported, skipped)
    await a.waitForSelector("#rx-subplaces .pic img", { state: "attached", timeout: 10000 }).catch(() => {});
    const icons = await a.locator("#rx-subplaces .pic img").count();
    if (!icons && iconStatus.some((st) => st === 429 || st >= 500)) console.log(`SKIP  place icons loaded (Roblox thumbnails answered ${iconStatus.join(",")}: live rate limit / outage)`);
    else check("place icons loaded", icons >= 1, `icons=${icons} gameicons statuses=${iconStatus.join(",") || "none"}`);
  });
  await step("Roblox's tabs", a, async () => {
    // switching to a native tab hands the view back
    await a.click("#tab-store a");
    await a.waitForTimeout(400);
    check("native Store tab works and ours lets go", (await a.locator("#tab-rx-subplaces.active").count()) === 0 && (await a.locator("#rx-subplaces.active").count()) === 0 && (await a.locator("#store.active").count()) === 1);
    await a.click("#tab-about a");
    await a.waitForTimeout(400);
    check("About tab comes back", (await a.locator("#about.active").count()) === 1 && (await a.locator("#rx-subplaces.active").count()) === 0);
  });

  await step("badge sort", a, async () => {
    if (!(await a.locator("#about.active").count())) await a.click("#tab-about a"); // the part before may have stopped on another tab
    await a.locator(".game-badges-list").scrollIntoViewIfNeeded();
    const menu = a.locator(".game-badges-list .rx-bsort").getByRole("button", { name: "Sort badges" });
    await menu.waitFor({ timeout: 15000 }).catch(() => {});
    check("sort menu on the badge list", (await menu.count()) === 1);
    await choose(a, ".game-badges-list .rx-bsort", "Sort badges", "Most won");
    await a.waitForSelector(".game-badges-list[data-rx-sorted] .rx-sorted-list .badge-row", { timeout: 25000 });
    await a.waitForTimeout(1200);
    const won = await a.$$eval(".rx-sorted-list .badge-row", (rows) => rows.map((r) => Number([...r.querySelectorAll(".badge-stats-container li")].find((li) => /Won Ever/.test(li.textContent))?.querySelector(".badge-stats-info")?.textContent.replace(/\D/g, ""))));
    check("badges sorted by most won (descending)", won.length >= 5 && won.every((v, i) => i === 0 || won[i - 1] >= v), won.slice(0, 8).join(","));
    check("native list hidden while sorted", await a.$eval(".game-badges-list > ul.stack-list:not(.rx-sorted-list)", (e) => getComputedStyle(e).display === "none"));
    await a.screenshot({ path: path.join(OUT, "gx-badges-sorted.png"), clip: await a.locator(".game-badges-list").boundingBox() }).catch(() => {});
    await choose(a, ".game-badges-list .rx-bsort", "Sort badges", "Roblox order");
    await settle(() => a.locator(".game-badges-list > ul.stack-list").isVisible().then(String), "true");
    check("default order shows the native list again", await a.$eval(".game-badges-list > ul.stack-list:not(.rx-sorted-list)", (e) => getComputedStyle(e).display !== "none"));
  });
  await a.evaluate(() => scrollTo(0, 0)); await a.waitForTimeout(300);
  await a.screenshot({ path: path.join(OUT, "gx-top.png"), clip: { x: 0, y: 150, width: 1280, height: 520 } }).catch(() => {});
  check("part A: no page errors", errsA.length === 0, errsA.join("|"));

  // subplace page: notice from page metadata only
  await setSettings({ "games.botDetector": false });
  await step("subplace page", a, async () => {
    await go(a, SUB);
    const note = await a.waitForSelector("#rx-gx-subplace", { timeout: 25000 }).catch(() => null);
    check("subplace page shows the 'open main place' line", !!note && (await note.getAttribute("href")) === "https://www.roblox.com/games/920587237", note ? await note.getAttribute("href") : "no chip (page may be unavailable logged out)");
    check("logged out: no bookmark or playlist button (they belong to an account) and nothing stored for anyone", (await a.locator("#rx-gx-pl").count()) === 0 && (await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("roxtra.gameBookmarks")))).length === 0);
  });
  await a.close();

  // ───────────── Part B: faked sign-in, mocked answers ─────────────
  await setSettings({ "games.botDetector": true });
  const b = await ctx.newPage(); const errsB = []; let uniHeader = "";
  b.on("pageerror", (e) => { if (!ignorable(e)) errsB.push(e.message); });
  await b.addInitScript(() => { try { localStorage.removeItem("rx.bot.920587237"); } catch {} });
  // As on Roblox's own signed-in page the meta is there as soon as the head is: ROXTRA may start before the page is parsed. This page was made
  // for nobody, so Roblox's own scripts only get to see it from DOMContentLoaded on, as before (they share the page, not this patch, with ROXTRA).
  await b.addInitScript(() => {
    const m = document.createElement("meta"); m.name = "user-data"; m.dataset.userid = "777";
    let hide = true;
    document.addEventListener("DOMContentLoaded", () => { hide = false; });
    for (const D of [Document.prototype, Element.prototype]) {
      const one = D.querySelector, all = D.querySelectorAll;
      D.querySelector = function (q) { const e = one.call(this, q); return hide && e === m ? null : e; };
      D.querySelectorAll = function (q) { const l = all.call(this, q); return hide && [...l].includes(m) ? all.call(this, "rx-nothing") : l; };
    }
    new MutationObserver((_, seen) => { if (document.head) { seen.disconnect(); document.head.append(m); } }).observe(document, { childList: true, subtree: true });
  });
  let batchCalls = 0, heads = 0, serversB = 0, awardedUrl = "";
  await b.route(/badges\.roblox\.com\/v1\/users\/777\/badges\/awarded-dates/, (r) => { awardedUrl = r.request().url(); json(r, { data: [{ badgeId: 2124439922, awardedDate: "2023-05-06T10:00:00Z" }] }); });
  await b.route(/friends\.roblox\.com\/v1\/users\/777\/friendsWhoPlayed/, (r) => { uniHeader = r.request().headers()["roblox-universe-id"] ?? ""; json(r, { data: [
    { friendUserId: 11, lastPlayedTimestamp: "2026-11-01T00:00:00Z" }, { friendUserId: 12, lastPlayedTimestamp: "2026-12-01T00:00:00Z" }, { friendUserId: 13 }] }); });
  await b.route(/users\.roblox\.com\/v1\/users$/, (r) => json(r, { data: [{ id: 11, name: "ann", displayName: "Ann" }, { id: 12, name: "ben", displayName: "Ben" }, { id: 13, name: "cat", displayName: "Cat" }] }));
  await b.route(/thumbnails\.roblox\.com\/v1\/users\/avatar-headshot/, (r) => json(r, { data: [11, 12, 13].map((id) => ({ targetId: id, state: "Completed", imageUrl: `https://tr.rbxcdn.com/mock/head${id}.png` })) }));
  await b.route(/tr\.rbxcdn\.com\/mock\//, (r) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "image/png" }, body: PNG }));
  await b.route(/tr\.rbxcdn\.com\/mock\/bot\.png/, (r) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "image/png" }, body: BOT_PNG }));
  await b.route(/games\.roblox\.com\/v1\/games\/\d+\/servers\/Public/, (r) => { serversB++; json(r, { nextPageCursor: null, data: Array.from({ length: 60 }, (_, i) => ({ id: "s" + i, maxPlayers: 12, playing: 5, fps: 60, ping: 50, playerTokens: Array.from({ length: 5 }, (_, k) => `tok-${i}-${k}`) })) }); });
  await b.route(/thumbnails\.roblox\.com\/v1\/batch/, (r) => { batchCalls++; if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre }); heads += r.request().postDataJSON().filter((x) => x.token).length;
    const reqs = JSON.parse(r.request().postData()); json(r, { data: reqs.map((q) => ({ requestId: q.requestId, targetId: 0, state: "Completed", imageUrl: "https://tr.rbxcdn.com/mock/bot.png" })) }); });
  // account 888 bookmarked this very game; account 777 (signed in below) must not see it, change it, or inherit it
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.gameBookmarks@888": { version: 1, categories: [], bookmarks: { 383310974: { universeId: 383310974, rootPlaceId: 920587237, name: "Adopt Me! (888)", categoryIds: [], addedAt: 1 } } } }); });
  // account 777 still has the OLD bookmark key (two games, one in a category): the first page load moves it into the Bookmarks playlist
  await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.gameBookmarks@777": { version: 1, categories: [{ id: "uncategorized", name: "Uncategorized" }, { id: "c1", name: "Obby" }], bookmarks: { 111: { universeId: 111, rootPlaceId: 1110, name: "Old One", categoryIds: ["c1"], addedAt: 1 }, 222: { universeId: 222, rootPlaceId: 2220, name: "Old Two", categoryIds: ["uncategorized"], addedAt: 2 } } } }); });
  await go(b, GAME);
  await b.evaluate(addCss, "#navigation-container{display:none!important}"); // the faked user-data meta makes Roblox open its signed-in sidebar over the content
  await b.waitForSelector("#rx-gx-pl", { timeout: 30000 }).catch(() => { results.push(false); console.log("FAIL  no Playlist button for the faked account"); });
  await step("badge dates", b, async () => {
    // badge ownership + date (asked once the badges are near the screen)
    await b.locator(".game-badges-list").scrollIntoViewIfNeeded();
    await b.waitForSelector(".game-badges-list .rx-badge-earned", { timeout: 20000 });
    const rowsState = await b.$$eval(".game-badges-list > ul.stack-list:not(.rx-sorted-list) .badge-row", (rows) => rows.map((r) => ({ id: /badges\/(\d+)/.exec(r.querySelector("a").href)[1], unowned: r.classList.contains("rx-badge-unowned"), line: r.querySelector(".rx-badge-earned")?.textContent ?? "" })));
    const mine = rowsState.find((r) => r.id === "2124439922");
    check("owned badge shows earned date, not dimmed", mine && !mine.unowned && /You earned this: .*2023/.test(mine.line), JSON.stringify(mine));
    check("other badges are dimmed and have no date", rowsState.filter((r) => r.id !== "2124439922").every((r) => r.unowned && !r.line) && rowsState.length >= 2, JSON.stringify(rowsState.map((r) => [r.id, r.unowned])));
    check("ONE batched awarded-dates request for all listed badges", /badgeIds=[\d,]{20,}/.test(awardedUrl) && awardedUrl.includes("2124439922"), awardedUrl);
  });
  await step("sorted badges", b, async () => {
    // sorted list also gets dates
    await choose(b, ".game-badges-list .rx-bsort", "Sort badges", "Name: A to Z");
    await b.waitForSelector(".rx-sorted-list .badge-row", { timeout: 25000 });
    await b.waitForSelector(".rx-sorted-list .rx-badge-earned", { timeout: 15000 }).catch(() => {});
    const owned = () => b.$$eval(".rx-sorted-list .badge-row", (rows) => rows.filter((r) => !r.classList.contains("rx-badge-unowned")).length);
    await settle(() => owned().then(String), "1");
    const sortedOwned = await owned();
    check("sorted list is decorated too (1 owned)", sortedOwned === 1, `owned=${sortedOwned}`);
    await choose(b, ".game-badges-list .rx-bsort", "Sort badges", "Roblox order");
  });
  await step("friends", b, async () => {
    // friends who played
    await b.waitForSelector("#rx-gx-friends", { timeout: 15000 });
    check("friends line counts 3 and sends the universe header", /3 friends played/.test(await b.textContent("#rx-gx-friends")) && uniHeader === "383310974", `header=${uniHeader}`);
    await b.hover("#rx-gx-friends"); // the list's code loads when you point at the line
    await b.click("#rx-gx-friends");
    const people = b.getByRole("dialog", { name: "3 friends played this" }), lines = () => people.getByRole("listitem").allTextContents();
    await people.waitFor({ timeout: 8000 });
    await settle(() => lines().then((x) => x.join(" | ")), /^Ben.*\| Ann.*\| Cat/); // names come after the rows
    const fl = await lines();
    check("friends list: newest first, names + last played", fl.length === 3 && /^Ben/.test(fl[0]) && /^Ann/.test(fl[1]) && /^Cat/.test(fl[2]) && /Last played/.test(fl[0]) && !/Last played/.test(fl[2]), fl.join(" | "));
    await b.screenshot({ path: path.join(OUT, "gx-friends.png") }).catch(() => {});
    await b.keyboard.press("Escape");
    await people.waitFor({ state: "detached", timeout: 3000 }); // the window fades out before it is removed
    check("Esc closes the modal", (await people.count()) === 0);
  });
  await step("bot chip", b, async () => {
    // bot chip (mock: identical headshots)
    await b.waitForSelector("#rx-gx-bots", { timeout: 20000 });
    const botTxt = await b.textContent("#rx-gx-bots");
    check("bot chip: lots, from identical headshots only, one servers call", /Lots of possible bots \(100%\)/.test(botTxt) && serversB === 1 && /^lots:\d+:100$/.test(await b.getAttribute("#rx-gx", "data-rx-bot")), `${botTxt} servers=${serversB} batch=${batchCalls} attr=${await b.getAttribute("#rx-gx", "data-rx-bot")}`);
    // breaks if: the line tells another number of players than the ones whose headshots were compared
    const told = await b.getAttribute("#rx-gx-bots", "title"), scored = (await b.getAttribute("#rx-gx", "data-rx-bot")).split(":")[1];
    check("bot chip: the count shown is the count scored", heads > 0 && scored === String(heads) && told.includes(`${heads} players`) && told.includes(`${heads} of them`), `asked=${heads} scored=${scored} told=${told}`);
    await b.waitForTimeout(500);
  });
  await step("badge progress", b, async () => {
    check("badge progress line from the same ownership data: one badge owned", /^You have 1 of (the )?\d+ badges/.test((await b.textContent(".rx-badge-progress")) ?? ""), await b.textContent(".rx-badge-progress").catch(() => "none"));
  });
  await b.evaluate(() => scrollTo(0, 0));
  await b.screenshot({ path: path.join(OUT, "gx-strip.png"), clip: { x: 100, y: 430, width: 1100, height: 150 } }).catch(() => {});

  await step("icon row", b, async () => {
    // one row: Favorite, Playlist (no second Bookmark button any more); the votes under it
    const row = await b.evaluate(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(); const pl = q("#rx-gx-pl"), ul = q("ul.favorite-follow-vote-share"), v = q(".favorite-follow-vote-share > .voting-panel");
      return { over: Math.round(pl.right - ul.right), votes: Math.round(v.top - pl.bottom) }; });
    check("Playlist shares Roblox's icon row, votes on the line below", row.over <= 0 && row.votes >= 0, JSON.stringify(row));
    check("no Bookmark button and no old chips left", (await b.locator("#rx-gx-bm, #rx-gx-bmlist, #rx-ev-bar, #rx-pl-add, #rx-pl-open").count()) === 0);
  });

  // the move of the old key into the Bookmarks playlist
  await b.waitForTimeout(1500);
  // the popover is discover-chat's, drawn with the kit: a dialog with one checkbox per playlist
  const pop = b.getByRole("dialog", { name: "Add to playlist" }), box = (name, more = {}) => pop.getByRole("checkbox", { name, exact: true, ...more });
  const openPop = async () => { await b.hover("#rx-gx-pl"); await b.click("#rx-gx-pl"); await whole(pop); };
  const ready = async () => { if (!(await pop.isVisible())) await openPop(); };
  await step("old bookmarks", b, async () => {
    await openPop();
    await box("Bookmarks").waitFor();
    const moved = await getPl();
    const mainList = moved?.lists?.find((l) => l.id === "bookmarks");
    check("old bookmarks moved into the Bookmarks playlist, once each, oldest first", moved?.bookmarksMigrated === true && mainList?.name === "Bookmarks" && JSON.stringify(mainList.items.map((i) => i.universeId)) === "[111,222]", JSON.stringify(moved));
    check("the old category became a playlist", !!moved?.lists?.some((l) => l.name === "Obby" && l.items.length === 1 && l.items[0].universeId === 111));
    check("the old key is gone after the move, account 888's is untouched", (await getBm()) === undefined && (await getBm(888))?.bookmarks?.[383310974]?.name === "Adopt Me! (888)", JSON.stringify(await getBm()));
    check("account 888's bookmark of this game is not shown to account 777", !(await box("Bookmarks").isChecked()));
    await box("Bookmarks").check();
    await b.waitForTimeout(500);
    const saved = (await getPl()).lists.find((l) => l.id === "bookmarks").items.find((i) => i.universeId === 383310974);
    check("ticking Bookmarks saves name and root place locally", saved && saved.rootPlaceId === 920587237 && /Adopt Me/.test(saved.name), JSON.stringify(saved));
  });
  await step("after a reload", b, async () => {
    await go(b, GAME); // the same address again: a whole new page
    await b.evaluate(addCss, "#navigation-container{display:none!important}");
    await b.waitForSelector("#rx-gx-pl", { timeout: 30000 });
    await openPop();
    await box("Bookmarks", { checked: true }).waitFor({ timeout: 30000 });
    check("bookmark survives reload, and the move did not run twice", (await getPl()).lists.find((l) => l.id === "bookmarks").items.length === 3);
    await box("Bookmarks").uncheck();
    await b.waitForTimeout(300);
  });
  await step("the button closes its menu", b, async () => {
    await ready();
    await b.click("#rx-gx-pl"); // close the menu again
    await pop.waitFor({ state: "detached" });
  });
  await step("new playlist", b, async () => {
    await ready();
    await pop.getByRole("button", { name: "New playlist" }).click();
    const newName = pop.getByRole("textbox", { name: "New playlist" });
    await whole(newName);
    await newName.fill("Faves");
    await newName.press("Enter");
    await box("Faves", { checked: true }).waitFor();
    await box("Faves").focus();
    await b.keyboard.press("Space");
    await box("Faves", { checked: false }).waitFor();
    await until(() => box("Faves").getAttribute("aria-busy").then(String), "null", "saved");
    check("ticking a playlist keeps the keyboard on it", await box("Faves").evaluate((e) => e.getRootNode().activeElement === e));
  });
  const gap = () => pop.evaluate((e) => Math.round(e.getBoundingClientRect().top - document.getElementById("rx-gx-pl").getBoundingClientRect().bottom));
  await step("where the popover is", b, async () => {
    // Open it with the button in the middle of the window: the kit closes a popover whose button has left the window, and Playwright may
    // have scrolled the button right to its edge. When it closes all the same, say where the button was.
    if (await pop.isVisible()) { await b.keyboard.press("Escape"); await pop.waitFor({ state: "detached" }); }
    await b.evaluate(() => document.getElementById("rx-gx-pl").scrollIntoView({ block: "center", behavior: "instant" }));
    await openPop();
    const there = async (when) => { if (await pop.isVisible()) return; throw new Error(`the popover is gone ${when}: ${JSON.stringify(await b.evaluate(() => { const e = document.getElementById("rx-gx-pl"), r = e?.getBoundingClientRect();
      return { button: r && [Math.round(r.top), Math.round(r.bottom)], window: innerHeight, scrolled: scrollY, expanded: e?.getAttribute("aria-expanded"), hiddenByPage: document.querySelectorAll("body > [aria-hidden=true], body > [inert]").length, focus: document.activeElement?.id || document.activeElement?.localName }; }))}`); };
    check("the popover stays clear of the page's scrollbar", await pop.evaluate((e) => e.getBoundingClientRect().right <= document.body.clientWidth));
    const gap0 = await gap();
    await b.evaluate(() => scrollBy({ top: 60, behavior: "instant" })); await b.waitForTimeout(200);
    await there("after scrolling 60 px");
    check("the popover follows its button when the page scrolls", gap0 === 6 && (await gap()) === 6, `${gap0} -> ${await gap()}`);
  });
  await step("playlists window", b, async () => {
    await ready();
    await pop.getByRole("button", { name: "All playlists" }).click();
    const win = b.getByRole("dialog", { name: "Playlists", exact: true }), tabs = win.getByRole("group", { name: "Playlists" }).getByRole("button");
    await whole(tabs.first());
    const acts = (name) => win.getByRole("button", { name: `More for ${name}`, exact: true }); // Rename and Delete live in this menu, beside the list's name
    const first = await tabs.first().innerText(), none = (await acts("Bookmarks").count()) === 0 && (await win.getByRole("button", { name: /^(Rename|Delete)/ }).count()) === 0;
    await tabs.filter({ hasText: "Faves" }).click();
    await acts("Faves").waitFor({ timeout: 5000 }).catch(() => {});
    const others = await acts("Faves").count(); // a list of your own does have the menu, so its absence above means something
    await tabs.first().click();
    check("Bookmarks is the first playlist and cannot be renamed or deleted", /^Bookmarks/.test(first) && none && others === 1, JSON.stringify({ first, none, others }));
    await b.screenshot({ path: path.join(OUT, "gx-bmlist.png") }).catch(() => {});
  });
  const other = await getBm(888), strays = await sw.evaluate(async () => "roxtra.gameBookmarks" in (await chrome.storage.local.get("roxtra.gameBookmarks")) || "roxtra.playlists" in (await chrome.storage.local.get("roxtra.playlists")));
  check("account 888's bookmark is untouched and no unscoped key was written", other?.bookmarks?.[383310974]?.name === "Adopt Me! (888)" && !strays, JSON.stringify(other));
  check("part B: no page errors", errsB.length === 0, errsB.join("|"));
} catch (e) { console.log("FAIL exception:", e.stack || e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
