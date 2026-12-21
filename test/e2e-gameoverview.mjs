// MOCK ONLY: game page overview strip (games.overview), live stats (games.liveStats), creator row, top songs, random server button,
// badges tab + tab order (gameMore.ts), and "Confirm before joining private server links" (core.ts + psConfirm.ts).
// The game page and every Roblox API are stubbed (nothing reaches Roblox). Markup follows the live page (2026-12-18/19).
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { mockLaunch, captureLaunches, isLaunch, TICKET } from "./launch-mock.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-ov-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };

const GAME = "https://www.roblox.com/games/1818/Mock-Game";
const stat = (label, value) => `<li class="game-stat"><p class="text-label text-overflow font-caption-header">${label}</p><p class="text-lead font-caption-body">${value}</p></li>`;
const badge = (id, name) => `<li class="stack-row badge-row"><div class="badge-image"><a href="https://www.roblox.com/badges/${id}/x"></a></div><div class="badge-content"><div class="badge-data-container"><div class="badge-name">${name}</div><p>d</p></div><ul class="badge-stats-container"><li><div class="text-label">Rarity</div><div class="font-header-2 badge-stats-info">12.0% (Hard)</div></li></ul></div></li>`;
const PAGE = (dark) => `<!doctype html><html><head><title>Mock game</title><style>
body{margin:0;font:16px/1.3 Arial,sans-serif;background:${dark ? "#121215" : "#fff"};color:${dark ? "#d5d7dd" : "#393b3d"}}#content{width:970px;margin:0 auto;padding:12px}
.game-main-content{display:flex;position:relative}#game-details-carousel-container{width:640px;height:360px;background:#888}
.game-calls-to-action{width:330px;display:flex;flex-direction:column;justify-content:space-between;padding-left:18px}
.game-title-container{width:300px}.game-title-row h1{margin:0;font-size:32px}
#game-details-play-button-container{display:flex;width:300px;height:60px}#game-details-play-button-container>button{border:0;border-radius:8px;background:#335fff;color:#fff;font-size:20px}
#horizontal-tabs{display:flex;list-style:none;padding:0;margin:12px 0 0}#horizontal-tabs>li{flex:1;text-align:center;padding:8px}
.tab-pane{display:none}.tab-pane.active{display:block}
.game-stat-container{display:flex;list-style:none;padding:12px 0;margin:0}.game-stat{width:20%;text-align:center}.text-label{margin:0;color:#777;font-size:14px}.text-lead{margin:4px 0 0}
.game-badges-list{list-style:none;padding:0}
</style></head><body class="${dark ? "dark-theme" : "light-theme"} rbx-body"><div id="content">
<meta name="user-data" data-userid="77" data-name="mockuser">
<div id="game-detail-meta-data" data-universe-id="4242" data-root-place-id="1818" data-place-name="Mock Game"></div>
<div class="col-xs-12 section-content game-main-content"><div id="game-details-carousel-container"></div>
<div class="game-calls-to-action"><div class="game-title-container"><div class="game-title-row"><h1>Mock Game</h1></div><div class="game-creator">By Mock Studio</div><div>Maturity: Minimal</div></div>
<div class="game-buttons-container"><div id="game-details-play-button-container" class="game-details-play-button-container"><button type="button" class="btn-common-play-game-lg game-play-button-lg" id="rbx-play">▶</button></div></div></div></div>
<ul id="horizontal-tabs" class="nav nav-tabs"><li id="tab-about" class="rbx-tab tab-about active"><a href="#about">About</a></li><li id="tab-store" class="rbx-tab tab-store"><a href="#store">Store</a></li><li id="tab-game-instances" class="rbx-tab"><a href="#game-instances">Servers</a></li></ul>
<div class="tab-content rbx-tab-content"><div id="about" class="tab-pane active"><div id="game-details-about-tab-container" class="game-details-about-tab-container"><div class="game-about-tab-container">
<p class="rx-desc">Description text</p>
<ul class="border-top border-bottom game-stat-container">${stat("Active", "12,000")}${stat("Favorites", "5,678")}${stat("Visits", "9.1M+")}${stat("Updated", "12/18/2026")}${stat("Server Size", "12")}</ul>
<div style="height:1200px"></div>
<ul class="stack badge-container game-badges-list"><div class="container-header"><h2>Badges</h2></div>${badge(1, "First")}${badge(2, "Second")}</ul>
</div></div></div><div id="store" class="tab-pane"></div><div id="game-instances" class="tab-pane game-instances"></div></div>
</div></body></html>`;

let gamesCalls = 0, dark = false;
const leaks = [];
async function setup(page) {
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => {
    const u = r.request().url();
    const json = (b) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify(b) });
    if (/games\.roblox\.com\/v1\/games\?universeIds=4242$/.test(u)) { gamesCalls++; return json({ data: [{ id: 4242, rootPlaceId: 1818, name: "Mock Game", playing: 12345 + gamesCalls, visits: 9_150_000, favoritedCount: 5678, maxPlayers: 12, genre_l1: "Obby & Platformer", created: "2020-06-15T12:00:00Z", updated: new Date(Date.now() - 600_000).toISOString(), creator: { id: 55, name: "Mock Studio", type: "Group" } }] }); }
    if (/games\.roblox\.com\/v1\/games\/votes\?universeIds=4242/.test(u)) return json({ data: [{ id: 4242, upVotes: 920, downVotes: 80 }] });
    if (/games\.roblox\.com\/v2\/groups\/55\/gamesV2/.test(u)) return json({ data: [{ id: 4242, name: "Mock Game", rootPlace: { id: 1818 }, placeVisits: 9 }, { id: 5001, name: "Sequel", rootPlace: { id: 6001 }, placeVisits: 500 }, { id: 5002, name: "Spin-off", rootPlace: { id: 6002 }, placeVisits: 50 }] });
    if (/music-discovery\/v1\/experience-songs\?universeId=4242/.test(u)) return json({ songs: [{ assetId: 900, title: "Song A", artist: "Artist A", duration: 237, albumArtAssetId: 901 }, { assetId: 902, title: "Song B", artist: "Artist B", duration: 65 }] });
    if (/thumbnails\.roblox\.com/.test(u)) return json({ data: [] });
    if (/develop\.roblox\.com\/v1\/universes\/multiget\/permissions/.test(u)) return json({ data: [{ universeId: 4242, canManage: false }] });
    leaks.push(u); r.fulfill({ status: 404, headers: cors, body: "{}" });
  });
  await page.route("https://www.roblox.com/**", (r) => r.request().url().startsWith(GAME) ? r.fulfill({ status: 200, contentType: "text/html", body: PAGE(dark) }) : r.fulfill({ status: 404, body: "" }));
}

try {
  // ── off: nothing from the overview ──
  await setSettings({ "games.overview": false, "games.liveStats": false, "games.topSongs": false, "games.updatedAgo": false, "games.statTips": false });
  let page = await ctx.newPage(); await setup(page);
  await page.goto(GAME, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(3000);
  check("off: no strip, no live stat, no games read", await page.evaluate(() => !document.getElementById("rx-ov") && !document.querySelector(".rx-live")) && gamesCalls === 0, String(gamesCalls));
  await page.close();

  // ── on ──
  await setSettings({ "games.overview": true, "games.liveStats": true, "games.creatorMore": true, "games.topSongs": true, "games.badgeTab": true, "games.tabOrder": true, "servers.randomButton": true });
  page = await ctx.newPage(); await setup(page);
  await page.addInitScript(() => { try { if (!sessionStorage.getItem("rx.ov.sp.4242")) sessionStorage.setItem("rx.ov.sp.4242", JSON.stringify([[Date.now() - 120_000, 12000]])); localStorage.setItem("rx.gameTabOrder", JSON.stringify(["tab-game-instances", "tab-about"])); } catch {} });
  gamesCalls = 0;
  await page.goto(GAME, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-ov .rx-ov-like:not([hidden])", { timeout: 15000 });
  // votes and numbers come in on their own: until then the strip says "–"
  await page.waitForFunction(() => /\d/.test(document.querySelector("#rx-ov .rx-ov-pl > b")?.textContent ?? "") && document.querySelectorAll(".rx-live").length >= 2, null, { timeout: 15000 });
  await page.waitForSelector("#rx-quick-chev", { timeout: 15000 });
  await page.waitForSelector("#rx-quick-rand", { timeout: 15000 });
  const R = await page.evaluate(() => {
    const t = (s) => document.querySelector(s)?.textContent?.trim() ?? "";
    const vals = [...document.querySelectorAll("#rx-ov .rx-ov-c > b, #rx-ov .rx-ov-pl > b")].map((b) => b.textContent);
    const box = (s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && { t: r.top, b: r.bottom, l: r.left, r: r.right }; };
    const live = [...document.querySelectorAll(".game-stat")].map((li) => [li.querySelector(".text-label").textContent, li.querySelector(".rx-live")?.textContent ?? null, getComputedStyle(li.querySelector(".text-lead:not(.rx-live)")).display]);
    return { vals, like: t("#rx-ov .rx-ov-like span"), bar: document.querySelector("#rx-ov .rx-ov-bar > i").style.width, meta: t("#rx-ov .rx-ov-meta"),
      spark: document.querySelector("#rx-ov svg path")?.getAttribute("d") ?? "",
      strip: box("#rx-ov"), play: box("#game-details-play-button-container"), cta: box(".game-calls-to-action"), live,
      dice: !!document.querySelector("#game-details-play-button-container > #rx-quick-rand"), playBtn: box("#rbx-play"), diceBox: box("#rx-quick-rand"), chev: box("#rx-quick-chev"),
      order: [...document.querySelectorAll("#horizontal-tabs > li")].map((li) => li.id + ":" + li.style.order) };
  });
  check("strip: playing / visits / favorites", R.vals[0] === "12.3K" && R.vals[1] === "9.1M" && R.vals[2] === "5.6K", JSON.stringify(R.vals));
  check("strip: like ratio 92.0% with a 92% bar", R.like === "92.0% liked" && R.bar === "92%", R.like + " " + R.bar);
  check("strip: server size, genre, created, updated", /12 per server · Obby & Platformer · Created .*2020 · Updated 10 minutes ago/.test(R.meta), R.meta);
  check("sparkline: drawn from the session's samples", /^M2\.0 \d.*L38\.0/.test(R.spark), R.spark);
  check("layout: strip inside the details column, above Play, no overlap", R.strip.l >= R.cta.l - 1 && R.strip.r <= R.cta.r + 1 && R.strip.b <= R.play.t, JSON.stringify(R));
  const act = R.live.find((x) => x[0] === "Active"), vis = R.live.find((x) => x[0] === "Visits");
  check("live stats: Active and Visits follow the games read (Roblox's value hidden)", act[1] === "12,346" && act[2] === "none" && vis[1] === "9.1M+", JSON.stringify(R.live));
  check("random server button between Play and the arrow, no overlap", R.dice && R.diceBox.l >= R.playBtn.r - 1 && R.diceBox.r <= R.chev.l + 1, JSON.stringify([R.playBtn, R.diceBox, R.chev]));
  { // the dice: a real click starts Roblox's own launch (ticket asked at the click, beside ONE server list read), into an open server
    const auth = await mockLaunch(page, { handshake: false });
    let pubCalls = 0;
    await page.route(/games\.roblox\.com\/v1\/games\/1818\/servers\/Public/, (r) => { pubCalls++; r.fulfill({ status: 200, headers: cors, body: JSON.stringify({ nextPageCursor: null,
      data: [{ id: "full-1", maxPlayers: 12, playing: 12, fps: 60, ping: 40 }, { id: "open-1", maxPlayers: 12, playing: 5, fps: 60, ping: 50 }] }) }); });
    await page.evaluate(captureLaunches());
    await page.evaluate(() => document.getElementById("rx-quick-rand").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    await page.waitForTimeout(400);
    check("dice: a script-made click launches and asks nothing", pubCalls === 0 && auth.tickets.length === 0 && (await page.evaluate(() => window.__launch.length)) === 0);
    await page.click("#rx-quick-rand");
    await page.waitForFunction(() => window.__launch.length > 0, null, { timeout: 6000 }).catch(() => {});
    const DL = await page.evaluate(() => window.__launch);
    check("dice: one roblox-player: launch into the open server (RequestGameJob, place 1818, open-1), one ticket, one list read", DL.length === 1 && isLaunch(DL[0], { request: "RequestGameJob", placeId: "1818", gameId: "open-1" }) && auth.tickets.length === 1 && pubCalls === 1, JSON.stringify(DL).replace(TICKET, "<ticket>") + ` pub=${pubCalls}`);
    check("dice: the \"Opening Roblox\" notice shows", await page.locator("#rx-launch").waitFor({ timeout: 3000 }).then(() => true, () => false) && await page.getByText("Opening Roblox…").first().isVisible());
  }
  check("tab order: saved order applied with CSS order", R.order.join(",").startsWith("tab-about:1,tab-store:2,tab-game-instances:0"), R.order.join(","));
  check("one games read at load (shared)", gamesCalls === 1, String(gamesCalls));
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, "gameoverview-light.png"), clip: { x: 140, y: 0, width: 1000, height: 480 } });

  // the copy buttons are behind Details (after the strip was read: pointing at it swaps in the rolling numbers)
  await page.hover("#rx-ov");
  await page.click("#rx-ov-more");
  await page.locator("#rx-ov dl").waitFor({ timeout: 8000 }).catch(() => {});
  const ids = await page.locator("#rx-ov dl").innerText().catch(() => ""), btns = await page.locator("#rx-ov .acts button").allInnerTexts();
  check("strip: copy place / universe ID buttons", btns.includes("Copy place ID") && btns.includes("Copy universe ID") && /Place ID\s+1818\b/.test(ids) && /Universe ID\s+4242\b/.test(ids), JSON.stringify({ btns, ids }));
  await page.click("#rx-ov-more");

  // creator row + songs: only once scrolled to
  // what ROXTRA draws there is in a shadow root: Playwright's own selectors see it, document.querySelector does not
  const before = [await page.locator("#rx-ovm a").count(), await page.locator("#rx-songs a").count()];
  for (const slot of ["songs", "studio"]) await page.evaluate((s) => document.querySelector(`[data-rx-slot="games/${s}"]`)?.scrollIntoView(), slot);
  await page.waitForSelector("#rx-ovm a", { timeout: 10000 }).catch(() => {});
  await page.waitForSelector("#rx-songs a", { timeout: 10000 }).catch(() => {});
  const C = { games: await page.locator("#rx-ovm a b").allTextContents(), h: await page.locator("#rx-ovm h2").textContent({ timeout: 1000 }).catch(() => ""),
    songs: await page.locator("#rx-songs article").evaluateAll((all) => all.map((c) => c.querySelector("b").textContent + "|" + (c.querySelector("small.num")?.textContent ?? "") + "|" + c.querySelector("a").getAttribute("href"))) };
  check("creator row: lazy, other games by visits", before[0] === 0 && C.h === "More from Mock Studio" && C.games.join() === "Sequel,Spin-off", JSON.stringify({ before, C }));
  check("top songs: lazy, title, length, link", before[1] === 0 && C.songs[0] === "Song A|3:57|https://www.roblox.com/music/900" && C.songs.length === 2, JSON.stringify(C.songs));

  // badges tab: the About pane shows only the badge list
  await page.evaluate(() => scrollTo(0, 0));
  await page.click("#tab-rx-badges");
  await page.waitForTimeout(300);
  const B = await page.evaluate(() => ({ list: getComputedStyle(document.querySelector(".game-badges-list")).display, desc: getComputedStyle(document.querySelector(".rx-desc")).display }));
  check("badges tab: only the badge list shows", B.list === "block" && B.desc === "none", JSON.stringify(B));
  await page.click("#tab-about a");
  await page.waitForTimeout(300);
  const B2 = await page.evaluate(() => ({ list: getComputedStyle(document.querySelector(".game-badges-list")).display, desc: getComputedStyle(document.querySelector(".rx-desc")).display, btab: document.documentElement.hasAttribute("data-rx-btab") }));
  check("about tab: badges hidden there, the rest back", B2.list === "none" && B2.desc !== "none" && !B2.btab, JSON.stringify(B2));

  // the minute timer: exactly one more games read after ~60 s, the sparkline grows
  const n0 = gamesCalls;
  await page.waitForTimeout(63_000);
  const sp = await page.evaluate(() => JSON.parse(sessionStorage.getItem("rx.ov.sp.4242") ?? "[]").length);
  check("one games read per minute while visible", gamesCalls === n0 + 1 && sp === 3, JSON.stringify({ n0, gamesCalls, sp }));
  await page.close();

  // dark theme screenshot + layout
  dark = true;
  page = await ctx.newPage(); await setup(page);
  await page.goto(GAME, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-ov .rx-ov-like:not([hidden])", { timeout: 15000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, "gameoverview-dark.png"), clip: { x: 140, y: 0, width: 1000, height: 480 } });
  await page.close();
  dark = false;

  // ── private server link: held back, asked, then Roblox's own link ──
  await setSettings({ "games.psConfirm": true });
  page = await ctx.newPage(); await setup(page);
  await page.goto(GAME + "?privateServerLinkCode=abc123", { waitUntil: "domcontentloaded" });
  // the kit's confirm: a <dialog>, buttons by name; Join wakes up half a second after it opens (Playwright waits for that)
  const box = page.locator("dialog"), press = (name) => box.getByRole("button", { name, exact: true }).click();
  await box.waitFor({ timeout: 10000 }).catch(() => {});
  const modal = async () => (await box.count()) > 0;
  let P = { modal: await modal(), url: page.url() };
  check("invite link: code taken out of the address, confirm shown", P.modal && !P.url.includes("privateServerLinkCode"), JSON.stringify(P));
  await press("Cancel");
  await box.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  P = { modal: await modal(), url: page.url() };
  check("Cancel: stays on the game page without the code", !P.modal && !P.url.includes("privateServerLinkCode"), JSON.stringify(P));
  // Join with a ticket: Roblox's own launch with the link code, the page stays
  const psAuth = await mockLaunch(page, { handshake: false });
  await page.addInitScript(captureLaunches());
  await page.goto(GAME + "?privateServerLinkCode=abc123", { waitUntil: "domcontentloaded" });
  await box.waitFor({ timeout: 10000 });
  check("invite link: nothing launched or asked before Join", psAuth.tickets.length === 0 && (await page.evaluate(() => window.__launch.length)) === 0);
  await press("Join");
  await page.waitForFunction(() => window.__launch.length > 0, null, { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(700); // the confirm's close animation
  P = { modal: await modal(), ...await page.evaluate(() => ({ url: location.href, L: window.__launch })) };
  check("Join: one roblox-player: launch (RequestPrivateGame, place 1818, linkCode abc123), confirm closed, page stays", P.L.length === 1 && isLaunch(P.L[0], { request: "RequestPrivateGame", placeId: "1818", linkCode: "abc123" }) && !P.modal && P.url === GAME, JSON.stringify(P).replace(TICKET, "<ticket>"));
  // Join with no ticket (signed out): the link is opened again for Roblox's own page launch
  psAuth.fail = true;
  await page.goto(GAME + "?privateServerLinkCode=abc123", { waitUntil: "domcontentloaded" });
  await box.waitFor({ timeout: 10000 });
  await Promise.all([page.waitForNavigation({ timeout: 10000 }), press("Join")]);
  await page.waitForTimeout(1500);
  P = { modal: await modal(), ...await page.evaluate(() => ({ url: location.href, L: window.__launch })) };
  check("Join without a ticket: reopens the link with the code kept for Roblox, no second confirm, no roblox:// link", !P.modal && P.url.endsWith("privateServerLinkCode=abc123") && P.L.length === 0, JSON.stringify(P));
  await page.close();

  await setSettings({ "games.psConfirm": false });
  page = await ctx.newPage(); await setup(page);
  await page.goto(GAME + "?privateServerLinkCode=zz9", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  P = { modal: await page.locator("dialog").count() > 0, url: page.url() };
  check("setting off: address restored, no confirm", !P.modal && P.url.endsWith("privateServerLinkCode=zz9"), JSON.stringify(P));
  await page.close();
  check("no public server list request on load (3 per minute limit)", !leaks.some((u) => /servers\/(Public|0)/.test(u)), JSON.stringify([...new Set(leaks)].slice(0, 8)));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
