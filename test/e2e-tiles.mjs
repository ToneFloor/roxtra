// Game tile hover buttons (catalog-buying: tiles/). MOCK ONLY: stand-in /charts (logged-out
// classic `li.game-card` markup, copied from the live page 2026-12-17, see docs/port/specs/live-selectors.md) and /home (signed-in SDUI tiles
// + friends row, same mock markup as e2e-home.mjs) pages, and every Roblox API mocked. Anything not mocked is aborted and counted.
// The pages carry a stand-in <meta name="user-data" data-userid="10">: hidden games and playlists are per account (key@10).
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-tiles.mjs   (SHOTS=<dir> for screenshots)
import { launchTempContext } from "./temp-profile.mjs";
import { mockLaunch, captureLaunches, isLaunch, TICKET } from "./launch-mock.mjs";
import { closeWelcome, settled, until, partsOf } from "./catalog-buying/world.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-tiles-", { channel: "chromium", headless: true, viewport: { width: 1200, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const getKey = (k) => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key], `${k}@10`);
const SVG = (c) => `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><rect width="150" height="150" fill="${c}"/></svg>`;

// [universeId, placeId, name]; friends 101-104 play universe 99, 105 plays 55, 106 is online only
const GAMES = [[99, 10, "Alpha"], [55, 20, "Beta"], [300, 30, "Gamma"], [400, 40, "Delta"], [500, 50, "Epsilon"]];
const FR = [[101, "zed", "Zed Z"], [102, "amy", "Amy"], [103, "bo", "Bo"], [104, "cy", "Cy"], [105, "dee", "Dee"], [106, "eve", "Eve"]];
const PRES = { 101: [2, 99, 10, "job-1"], 102: [2, 99, 10, ""], 103: [2, 99, 11, "job-2"], 104: [2, 99, 10, "job-3"], 105: [2, 55, 20, "job-4"], 106: [1, 0, 0, ""] };
const classic = ([u, p, n]) => `<li class="list-item game-card game-tile"><div class="game-card-container" data-testid="game-tile"><a href="https://www.roblox.com/games/${p}/${n}?appliedFilters=device%253Dcomputer&amp;placeId=${p}&amp;playContext=gamesPage&amp;position=0&amp;universeId=${u}" tabindex="0" class="game-card-link" id="${u}"><div class="game-card-thumb-container"><span class="thumbnail-2d-container float-left overflow-hidden game-card-thumb"><img class="size-full" src="https://tr.rbxcdn.com/mock/u${u}.png" alt="${n}"></span></div><div class="game-card-name game-name-title" title="${n}">${n}</div><div class="game-card-info" data-testid="game-tile-stats"><span class="info-label icon-votes-gray"></span><span class="info-label vote-percentage-label">89%</span><span class="info-label icon-playing-counts-gray"></span><span class="info-label playing-counts-label">136.9K</span></div></a></div></li>`;
const CHARTS = `<!doctype html><html><head><meta charset="utf-8"><title>Charts (mock)</title><meta name="user-data" data-userid="10" data-name="me">
<style>body{margin:0;font:14px/1.4 Arial,sans-serif;background:#fff;color:#393b3d}.wrap{max-width:1000px;margin:0 auto;padding:16px}
ul.game-cards{display:flex;gap:0;list-style:none;margin:0 0 24px;padding:0}li.game-card{width:164px;flex:none}.game-card-container{width:150px;margin:0 7px}
a{color:inherit;text-decoration:none}.game-card-thumb-container{width:150px;height:150px}.game-card-thumb,.game-card-thumb img{display:block;width:150px;height:150px;border-radius:8px}
.game-card-name{font-weight:700;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.game-card-info{font-size:12px;height:22px;display:flex;gap:4px;align-items:center}
#wide li.game-card{width:314px}#wide .game-card-container{width:300px}#wide .game-card-thumb-container,#wide .game-card-thumb,#wide .game-card-thumb img{width:300px;height:170px}
#small li.game-card{width:134px}#small .game-card-container{width:120px}#small .game-card-thumb-container,#small .game-card-thumb,#small .game-card-thumb img{width:120px;height:120px}</style></head>
<body class="rbx-body light-theme"><div class="wrap"><div class="games-list-header"><h1>Charts</h1></div>
<ul class="game-cards" id="row">${GAMES.map(classic).join("")}</ul>
<ul class="game-cards" id="wide">${classic([600, 60, "Wide One"])}</ul>
<ul class="game-cards" id="small">${classic([700, 70, "Small One"])}</ul></div></body></html>`;
// /home: SDUI tiles (live-selectors.md "/charts LOGGED IN") and the friends row (same mock markup as e2e-home.mjs)
const tileHtml = ([id, , dn]) => `<div><div class="friends-carousel-tile"><div><button id="friend-tile-button" class="options-dropdown" type="button"><div class="flex flex-col"><div class="avatar avatar-card-fullbody" data-testid="avatar-card-container"><a class="avatar-card-link" href="https://www.roblox.com/users/${id}/profile"><span class="thumbnail-2d-container avatar-card-image"><img src="https://mock.invalid/head.svg" alt=""></span></a><div class="avatar-status"></div></div><a data-testid="friends-carousel-tile-labels" href="https://www.roblox.com/users/${id}/profile"><div class="text-title-small"><span class="text-truncate-end">${dn}</span></div></a></div></button></div></div></div>`;
const sdui = ([u, p, name], pos) => `<div id="collection-carousel-item" class="ci"><div class="height-full"><div class="sdui-game-tile sdui-game-tile-wrapper"><a class="sdui-game-tile-primary" href="https://www.roblox.com/games/${p}/${name}?appliedFilters=device%253Dcomputer&amp;placeId=${p}&amp;universeId=${u}&amp;position=${pos}&amp;sortPos=1&amp;isAd=false"><div data-testid="sdui-tile-image-container"><span class="thumbnail-2d-container"><img alt="" src="https://tr.rbxcdn.com/mock/u${u}.png"></span></div><div data-sdui-text="true" class="text-title-medium">${name}</div></a><div class="sdui-game-tile-footer-row"><div class="sdui-game-tile-footer"><div data-testid="tile-footer-left"><span data-sdui-text="true">90%</span></div><div data-testid="tile-footer-right"><span data-sdui-text="true">1K</span></div></div></div></div></div></div>`;
const HOME = `<!doctype html><html><head><meta charset="utf-8"><title>Home (mock)</title><meta name="user-data" data-userid="10" data-name="me">
<style>body{margin:0;font:14px/1.4 Arial,sans-serif;background:#121215;color:#ddd}#HomeContainer{max-width:980px;margin:0 auto;padding:12px}.friends-carousel-list-container-not-full{display:flex;gap:12px}
.friends-carousel-tile{width:90px}.avatar-card-image img{width:90px;height:90px;border-radius:50%;display:block}button.options-dropdown{all:unset}a{color:inherit;text-decoration:none}
.cont-scroller{display:flex;gap:12px;padding:4px}.ci{width:150px;flex:none}.sdui-game-tile img{display:block;width:150px;height:150px;border-radius:8px}.text-title-medium{font-weight:700;margin-top:4px}.sdui-game-tile-footer{display:flex;gap:10px;font-size:12px}</style></head>
<body class="rbx-body dark-theme"><div id="HomeContainer"><div><div class="game-home-page-container">
<div class="friend-carousel-container"><div><div class="react-friends-carousel-container"><h2>Friends</h2><div class="friends-carousel-container"><div class="friends-carousel-list-container-not-full">${FR.map(tileHtml).join("")}</div></div></div></div></div>
<div class="continue-section"><h2>Recommended</h2><div class="cont-scroller" id="cont-row">${GAMES.slice(0, 3).map((g, i) => sdui(g, i)).join("")}</div></div>
</div></div></div></body></html>`;

const calls = { friends: 0, presence: 0, servers: 0, serverUrls: [], info: 0, user: 0, counts: 0 }; const unexpected = [];
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const api = (re, fn) => ctx.route(re, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : fn(r)));
const part = partsOf(results); // one part that stops does not end the others
ctx.setDefaultTimeout(12_000);
try {
  await closeWelcome(ctx);
  await ctx.route(/(roblox\.com|rbxcdn\.com)/, (r) => { unexpected.push(r.request().method() + " " + r.request().url()); r.abort(); });
  const auth = await mockLaunch(ctx); // auth.roblox.com ticket (Roblox's own launch path)
  await ctx.route(/^https:\/\/www\.roblox\.com\/charts/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: CHARTS }));
  await ctx.route(/^https:\/\/www\.roblox\.com\/home/, (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME }));
  await ctx.route(/tr\.rbxcdn\.com\/mock\//, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#5c6bc0") }));
  await ctx.route(/mock\.invalid\//, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#81c784") }));
  await api(/users\.roblox\.com\/v1\/users\/authenticated$/, (r) => json(r, { id: 10 }));
  await api(/friends\.roblox\.com\/v1\/users\/10\/friends$/, (r) => { calls.friends++; json(r, { data: FR.map(([id, name, displayName]) => ({ id, name, displayName })) }); });
  await api(/presence\.roblox\.com\/v1\/presence\/users$/, (r) => {
    calls.presence++;
    const ids = JSON.parse(r.request().postData()).userIds;
    json(r, { userPresences: ids.filter((i) => PRES[i]).map((i) => { const [t, u, pl, gid] = PRES[i]; return { userId: i, userPresenceType: t, lastLocation: t === 2 ? "A game" : "", placeId: pl || null, rootPlaceId: u === 99 ? 10 : u === 55 ? 20 : null, universeId: u || null, gameId: gid || null, lastOnline: new Date().toISOString() }; }) });
  });
  await api(/thumbnails\.roblox\.com\/v1\/users\/avatar(-headshot)?\?/, (r) => { const ids = new URL(r.request().url()).searchParams.get("userIds").split(",").map(Number); json(r, { data: ids.map((id) => ({ targetId: id, state: "Completed", imageUrl: "https://tr.rbxcdn.com/mock/av.png" })) }); });
  await api(/users\.roblox\.com\/v1\/users$/, (r) => { const ids = JSON.parse(r.request().postData()).userIds; json(r, { data: FR.filter(([id]) => ids.includes(id)).map(([id, name, displayName]) => ({ id, name, displayName, hasVerifiedBadge: false })) }); }); // names for the tips
  await api(/users\.roblox\.com\/v1\/users\/\d+$/, (r) => { calls.user++; const id = Number(/users\/(\d+)$/.exec(r.request().url())[1]); const f = FR.find((x) => x[0] === id); json(r, { id, name: f?.[1] ?? "x", displayName: f?.[2] ?? "X", hasVerifiedBadge: false, created: "2016-03-03T12:00:00Z" }); });
  await api(/friends\.roblox\.com\/v1\/users\/\d+\/(friends|followers|followings)\/count$/, (r) => { calls.counts++; const k = /\/(friends|followers|followings)\/count$/.exec(r.request().url())[1]; json(r, { count: { friends: 12, followers: 1234, followings: 34 }[k] }); });
  await api(/games\.roblox\.com\/v1\/games\/\d+\/servers\/Public/, (r) => { calls.servers++; calls.serverUrls.push(r.request().url());
    json(r, { data: [{ id: "full-1", maxPlayers: 10, playing: 10, fps: 60, ping: 50 }, { id: "open-1", maxPlayers: 10, playing: 4, fps: 60, ping: 80 }, { id: "open-2", maxPlayers: 10, playing: 7, fps: 59, ping: 90 }], nextPageCursor: null }); });
  await api(/games\.roblox\.com\/v1\/games\?universeIds=/, (r) => { calls.info++; const u = Number(new URL(r.request().url()).searchParams.get("universeIds").split(",")[0]); const g = GAMES.find((x) => x[0] === u) ?? [u, 1, "Game"];
    json(r, { data: [{ id: u, rootPlaceId: g[1], name: g[2], description: "A test game.\nSecond line.", creator: { name: "Maker Co", type: "Group" }, playing: 1234, visits: 2500000, favoritedCount: 9100, maxPlayers: 12, created: "2020-01-02T00:00:00Z", updated: "2026-12-01T00:00:00Z" }] }); });
  await api(/games\.roblox\.com\/v1\/games\/votes/, (r) => json(r, { data: [] }));
  await api(/games\.roblox\.com\/v1\/games\/multiget-place-details/, (r) => json(r, [])); // Home's subplace names (friend 103 is in place 11)
  await api(/apis\.roblox\.com\/search-landing-page-api\/v1\?/, (r) => json(r, { sorts: [] })); // the games played last, asked at the start of every Home (home/ask.feature.ts): no list, so the Continue row stays as it is

  // on the tile, its buttons there and faded in: a press on something half visible does not count
  const on = async (tile, act) => { await tile.hover(); return settled(tile.locator(`.rx-tb [data-act="${act}"]`)); };
  await part("/charts", async () => {
  // ───────────── /charts (classic cards) ─────────────
  // only Play is on by default (owner, 2026-12-17); this suite covers every button, so switch them all on
  await setSettings({ "discover.tilePlaylist": true, "discover.tileHide": true, "discover.tileRandom": true, "discover.tileInfo": true, "discover.tileServers": true, "discover.tileFriends": true });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("https://www.roblox.com/charts", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("li.game-card", { timeout: 15000 });
  await page.waitForTimeout(1500);
  check("nothing built or asked before a hover", (await page.locator(".rx-tb").count()) === 0 && calls.friends + calls.presence + calls.servers + calls.user + calls.counts === 0, JSON.stringify(calls));
  await page.evaluate(captureLaunches()); // stands in for the protocol prompt
  await page.evaluate(() => { window.__link = 0;
    document.querySelectorAll("a.game-card-link").forEach((a) => a.addEventListener("click", (e) => { window.__link++; e.preventDefault(); })); });

  const t0 = page.locator("#row li.game-card").nth(0);
  // the kit moves things with animations, not transitions: note what runs on the buttons, frame by frame
  await page.evaluate(() => { window.__fades = []; const f = () => { for (const a of document.getAnimations()) { const e = a.effect; if (e?.target?.classList?.contains("rx-tb") && e.getKeyframes().some((k) => "opacity" in k)) window.__fades.push(Number(e.getTiming().duration)); } if (window.__fades.length < 40) requestAnimationFrame(f); }; f(); });
  await t0.hover();
  await page.waitForSelector("#row .rx-tb", { state: "visible", timeout: 8000 });
  await page.waitForTimeout(350); // the 180 ms fade
  const lay = await t0.evaluate((li) => {
    const ov = li.querySelector(".rx-tb"), R = (e) => e.getBoundingClientRect();
    const o = R(ov), th = R(li.querySelector(".game-card-thumb-container")), nm = R(li.querySelector(".game-card-name")), st = R(li.querySelector(".game-card-info"));
    const btns = [...ov.querySelectorAll(".rx-tb-b, .rx-tb-pill")];
    const inside = btns.every((b) => { const r = R(b); return r.left >= o.left - 0.5 && r.right <= o.right + 0.5 && r.top >= o.top - 0.5 && r.bottom <= o.bottom + 0.5; });
    const centred = [...ov.querySelectorAll(".rx-tb-b")].every((b) => { const r = R(b), s = R(b.querySelector("svg")); return Math.abs(r.left + r.width / 2 - (s.left + s.width / 2)) <= 1.6 && Math.abs(r.top + r.height / 2 - (s.top + s.height / 2)) <= 1; });
    const round = [...ov.querySelectorAll(".rx-tb-b")].every((b) => { const r = R(b); return Math.round(r.width) === Math.round(r.height) && getComputedStyle(b).borderRadius === "50%"; });
    return { parent: ov.parentElement === li, onThumb: Math.abs(o.left - th.left) < 1 && Math.abs(o.top - th.top) < 1 && Math.abs(o.width - th.width) < 1 && Math.abs(o.height - th.height) < 1,
      clear: o.bottom <= nm.top + 0.5 && o.bottom <= st.top + 0.5, inside, centred, round, size: Math.round(R(btns[0]).width),
      top: [...ov.querySelectorAll(".rx-tb-top [data-act]")].map((b) => b.dataset.act), bottom: [...ov.querySelectorAll(".rx-tb-bot [data-act]")].map((b) => b.dataset.act),
      pill: ov.querySelector(".rx-tb-pill").getAttribute("href"), pillText: ov.querySelector(".rx-tb-pill").innerText.trim(), opacity: getComputedStyle(ov).opacity,
      fade: [...new Set(window.__fades)], playCls: ov.querySelector(".rx-tb-play").className, playBg: getComputedStyle(ov.querySelector(".rx-tb-play")).backgroundColor, btnBg: getComputedStyle(ov.querySelector('.rx-tb-b[data-act="hide"]')).backgroundColor,
      qp: document.querySelectorAll(".rx-qp").length, legacy: [...li.querySelectorAll(".rx-dc-tb")].filter((b) => getComputedStyle(b).display !== "none").length };
  });
  check("overlay: a child of the tile, exactly over the picture, clear of the title and the stats row", lay.parent && lay.onThumb && lay.clear, JSON.stringify(lay));
  // discover.quickPlayPrivate (on by default since 2026-12-21) puts a lock at the free end of the bottom row; on a small picture the pill then says "Servers"
  check("top row: playlist, hide, random server, Play; bottom: info + Servers + private servers", lay.top.join() === "playlist,hide,random,play" && lay.bottom.join() === "info,servers,private" && lay.pillText === "Servers", `${lay.top} / ${lay.bottom} / ${lay.pillText}`);
  const bottom = () => t0.evaluate((li) => `${[...li.querySelectorAll(".rx-tb-bot [data-act]")].map((b) => b.dataset.act)} / ${li.querySelector(".rx-tb-pill")?.innerText.trim()}`);
  await setSettings({ "discover.quickPlayPrivate": false });
  let without = ""; for (let i = 0; i < 40 && without !== "info,servers / View servers"; i++) { await page.waitForTimeout(100); without = await bottom(); }
  check("without the private servers' lock the pill has room for View servers", without === "info,servers / View servers", without);
  await setSettings({ "discover.quickPlayPrivate": true });
  await page.mouse.move(2, 2); await page.waitForTimeout(400); await on(t0, "private"); // the lock comes with the next tile that is pointed at
  check("buttons round, big enough to press, icons centred, all inside the picture", lay.round && lay.size >= 24 && lay.centred && lay.inside, JSON.stringify({ r: lay.round, s: lay.size, c: lay.centred, i: lay.inside }));
  check("fade 120-180 ms, fully shown on hover", lay.opacity === "1" && lay.fade.length > 0 && lay.fade.every((ms) => ms >= 120 && ms <= 180), JSON.stringify(lay.fade));
  // owner: Play is not red or blue; it matches the other round buttons
  check("Play matches the other buttons (no Roblox blue / brand red)", !/bg-action-emphasis/.test(lay.playCls) && lay.playBg !== "rgba(0, 0, 0, 0)" && lay.playBg === lay.btnBg, `${lay.playBg} vs ${lay.btnBg}`);
  check("View servers goes to the game's server list", lay.pill === "https://www.roblox.com/games/10/#!/game-instances", lay.pill);
  check("one Play per tile: no quick play button, Charts' own + / X hidden", lay.qp === 0 && lay.legacy === 0, JSON.stringify({ qp: lay.qp, legacy: lay.legacy }));
  await page.screenshot({ path: path.join(OUT, "tiles-charts.png"), clip: { x: 0, y: 0, width: 900, height: 320 } });

  // tooltip
  await t0.locator('[data-act="hide"]').hover();
  await settled(page.locator(".k-tip"));
  await page.waitForFunction(() => { const t = document.querySelector(".k-tip"); return t && getComputedStyle(t).opacity === "1"; }, null, { timeout: 3000 }).catch(() => {}); // its fade ends when the PC has drawn it, not after a fixed time
  const tip = await page.locator(".k-tip").evaluate((t) => { const b = document.querySelector('.rx-tb [data-act="hide"]').getBoundingClientRect(), r = t.getBoundingClientRect(); return { text: t.textContent, above: r.bottom <= b.top, op: getComputedStyle(t).opacity }; });
  check('tooltip reads exactly "Hide this game", above the button', tip.text === "Hide this game" && tip.above && tip.op === "1", JSON.stringify(tip));
  check("hide button has the same accessible name", (await t0.locator('[data-act="hide"]').getAttribute("aria-label")) === "Hide this game");

  // friends in this game: no Home presence on Charts -> ONE friends list + ONE presence lookup on the first hover
  await page.waitForFunction(() => document.querySelectorAll("#row .rx-tb-av").length > 0, null, { timeout: 8000 });
  const fr = await t0.evaluate((li) => ({ n: li.querySelectorAll(".rx-tb-av").length, more: li.querySelector(".rx-tb-more")?.textContent, ids: [...li.querySelectorAll(".rx-tb-av")].map((a) => a.dataset.uid) }));
  check("friends stack: faces and \"+N\" make the 4 friends in this game, joinable first", fr.n > 1 && fr.n + Number(fr.more ?? 0) === 4 && "101,103,104,102".startsWith(fr.ids.join()), JSON.stringify(fr));
  const t1 = page.locator("#row li.game-card").nth(1);
  await t1.hover();
  await page.waitForFunction(() => document.querySelector("#row li.game-card:nth-child(2) .rx-tb-av"), null, { timeout: 5000 });
  check("moving to another tile: the one overlay moves, its friends redraw from the same answer (no new request)",
    (await page.locator(".rx-tb").count()) === 1 && (await t1.locator(".rx-tb-av").count()) === 1 && calls.friends === 1 && calls.presence === 1, JSON.stringify(calls));
  await t1.locator('.rx-tb-av[aria-label^="Dee "]').waitFor({ timeout: 5000 }).catch(() => {}); // the name is looked up once the face is there
  await t1.locator(".rx-tb-av").hover();
  const theirs = page.locator(".k-tip").filter({ hasNotText: "Hide this" }).first();
  await theirs.waitFor({ timeout: 3000 }).catch(() => {});
  check("friend avatar tooltip: their name", (await theirs.textContent({ timeout: 500 }).catch(() => null)) === "Dee");
  const cardBox = page.locator(".rx-tb-card"); await cardBox.locator(".n").waitFor({ timeout: 5000 });
  await cardBox.locator(".w img[src]").waitFor({ timeout: 3000 }).catch(() => {});
  // label and number are read as pairs: the number stands above its label on screen
  const pc = { dn: await cardBox.locator(".n").textContent(), un: await cardBox.locator(".u").textContent(), stats: (await cardBox.locator("dl > div").evaluateAll((all) => all.map((d) => `${d.querySelector("dd").textContent} ${d.querySelector("dt").textContent}`))).join(" "), foot: await cardBox.locator(".f").innerText(), img: (await cardBox.locator(".w img[src]").count()) === 1 };
  check("player card: display name, @username, Friends / Followers / Following, join date, avatar", pc.dn === "Dee" && pc.un === "@dee" && /12 Friends 1\.2K Followers 34 Following/.test(pc.stats) && /Joined .*2016/.test(pc.foot) && pc.img, JSON.stringify(pc));
  await page.screenshot({ path: path.join(OUT, "tiles-playercard.png"), clip: { x: 0, y: 0, width: 900, height: 420 } });
  await page.mouse.move(600, 700);
  await until("the player card is gone", async () => (await cardBox.count()) === 0, 3000);

  // Play: Roblox's own launch (one fresh ticket, roblox-player: URI for place 10), no card-link navigation
  await (await on(t0, "play")).click();
  await page.waitForFunction(() => window.__launch.length >= 1, null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  let L = await page.evaluate(() => ({ launch: window.__launch, link: window.__link }));
  check("Play: exactly one roblox-player: launch (RequestGame, place 10, fresh ticket), the tile link is not followed", L.launch.length === 1 && isLaunch(L.launch[0], { request: "RequestGame", placeId: "10" }) && L.link === 0, JSON.stringify(L).replace(TICKET, "<ticket>"));
  check("Play: one ticket POST after the CSRF handshake, sent from www.roblox.com", auth.tickets.length === 2 && auth.tickets[1].csrf === "mock-csrf" && auth.tickets.every((t) => t.method === "POST" && t.origin === "https://www.roblox.com" && t.referer.startsWith("https://www.roblox.com/")), JSON.stringify(auth.tickets));
  check("Play: the \"Opening Roblox\" notice shows", await page.locator("#rx-launch").isVisible().catch(() => false));
  await page.evaluate(() => document.querySelector('.rx-tb [data-act="play"]').dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
  await page.waitForTimeout(200);
  check("Play: a script-made click launches nothing", (await page.evaluate(() => window.__launch.length)) === 1);

  // Random server: ONE servers/Public page on click, a non-full server, launched with its gameInstanceId
  await (await on(t0, "random")).click();
  await page.waitForFunction(() => window.__launch.length === 2, null, { timeout: 5000 });
  L = await page.evaluate(() => window.__launch[1]);
  check("Random server: one GET servers/Public for place 10, joins an open server by job id (RequestGameJob)", calls.servers === 1 && /games\/10\/servers\/Public\?/.test(calls.serverUrls[0]) && isLaunch(L, { request: "RequestGameJob", placeId: "10", gameId: /^open-[12]$/ }), `${calls.serverUrls[0]} -> ${L}`);

  // ticket refused (signed out): the old roblox:// deep link opens instead
  auth.fail = true;
  await (await on(t0, "play")).click();
  await page.waitForFunction(() => window.__launch.length === 3, null, { timeout: 5000 }).catch(() => {});
  L = await page.evaluate(() => window.__launch[2]);
  check("Play with no ticket falls back to roblox://experiences/start?placeId=10", L === "roblox://experiences/start?placeId=10", String(L));
  auth.fail = false;

  // Info
  await (await on(t0, "info")).click();
  await settled(page.locator(".rx-ti h3"));
  const info = await page.locator(".rx-ti").textContent();
  check("(i): game details popover (creator, players, visits, description), buttons stay up while it is open",
    /Alpha/.test(info) && /By Maker Co/.test(info) && /2\.5M/.test(info) && /A test game/.test(info) && (await t0.locator(".rx-tb").evaluate((o) => getComputedStyle(o).opacity)) === "1", info.slice(0, 120));
  await page.screenshot({ path: path.join(OUT, "tiles-info.png"), clip: { x: 0, y: 0, width: 900, height: 520 } });
  await page.keyboard.press("Escape"); await page.locator(".rx-ti").waitFor({ state: "detached" });

  // Add to playlist: ROXTRA's playlists menu; ticking Bookmarks stores the game for account 10
  await (await on(t0, "playlist")).click();
  const menu = page.getByRole("dialog", { name: "Add to playlist" }), tick = menu.getByRole("checkbox", { name: /^Bookmarks/ });
  await settled(tick); await tick.click();
  await until("Bookmarks is ticked", () => tick.isChecked()).catch(() => {});
  await page.waitForTimeout(400);
  const pl = await getKey("roxtra.playlists");
  check("Add to playlist: the local playlists menu, Bookmarks now holds the game", !!pl?.lists?.find((l) => l.id === "bookmarks")?.items?.some((i) => i.universeId === 99 && i.rootPlaceId === 10), JSON.stringify(pl).slice(0, 160));
  await page.keyboard.press("Escape"); await menu.waitFor({ state: "detached" });

  // Hide: the tile folds away, Undo toast; Undo brings it back
  const t2 = page.locator("#row li.game-card").nth(2);
  // watched from before the press: the whole fade is over in a tenth of a second
  await t2.evaluate((li) => { const o = window.__mid = { anim: 0, op: 1 }; const f = () => { o.anim = Math.max(o.anim, li.getAnimations().length); if (getComputedStyle(li).display === "none") return; o.op = Math.min(o.op, Number(getComputedStyle(li).opacity)); requestAnimationFrame(f); }; f(); });
  await (await on(t2, "hide")).click();
  const toast = page.locator(".k-ts").filter({ hasText: "Gamma hidden" }), undo = toast.getByRole("button", { name: "Undo" });
  await toast.waitFor({ timeout: 3000 });
  await page.waitForFunction(() => getComputedStyle(document.querySelectorAll("#row li.game-card")[2]).display === "none", null, { timeout: 4000 });
  await page.waitForTimeout(300);
  const mid = await page.evaluate(() => window.__mid);
  check("Hide: the tile animates out (fade + fold), then is gone; toast with Undo", mid.anim > 0 || mid.op < 1, JSON.stringify(mid));
  check("toast text", /Gamma hidden/.test(await toast.textContent()) && (await undo.innerText()).trim() === "Undo");
  check("Hide: stored on the local hidden list (account 10)", !!(await getKey("roxtra.hiddenGames"))?.items?.[300]);
  await (await settled(undo)).click();
  await page.waitForFunction(() => getComputedStyle(document.querySelectorAll("#row li.game-card")[2]).display !== "none", null, { timeout: 4000 });
  await page.waitForTimeout(400);
  check("Undo: the tile is back and the hidden list is empty again", !(await getKey("roxtra.hiddenGames"))?.items?.[300]);
  await (await on(t2, "hide")).click();
  await page.waitForTimeout(900);
  await page.mouse.move(600, 700); // off the tiles: the reload must not begin with a hover
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("li.game-card", { state: "attached", timeout: 15000 });
  await page.waitForTimeout(1500);
  check("after a reload the hidden game's tile stays hidden, before any hover", await page.evaluate(() => getComputedStyle(document.querySelector('a.game-card-link[id="300"]').closest("li")).display === "none") && (await page.locator(".rx-tb").count()) === 0);
  await sw.evaluate(async () => { await chrome.storage.local.remove("roxtra.hiddenGames@10"); });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('a.game-card-link[id="300"]').closest("li")).display !== "none", null, { timeout: 4000 });
  check("unhiding elsewhere (storage) shows it again without a reload", true);

  // sizes: wide and small tiles
  await page.evaluate(() => { window.__launch = []; });
  let widest = Infinity; // a smaller picture never has larger buttons
  for (const [sel, label] of [["#wide li.game-card", "View servers"], ["#small li.game-card", "Servers"]]) {
    const t = page.locator(sel);
    await t.scrollIntoViewIfNeeded(); await t.hover();
    await page.waitForSelector(`${sel} .rx-tb`, { state: "visible", timeout: 5000 });
    await page.waitForTimeout(250);
    const r = await t.evaluate((li) => { const o = li.querySelector(".rx-tb").getBoundingClientRect(); const bs = [...li.querySelectorAll(".rx-tb-b,.rx-tb-pill,.rx-tb-av")];
      return { size: Math.round(li.querySelector(".rx-tb-b").getBoundingClientRect().width), pill: li.querySelector(".rx-tb-pill").innerText.trim(),
        inside: bs.every((b) => { const x = b.getBoundingClientRect(); return x.left >= o.left - 0.5 && x.right <= o.right + 0.5 && x.top >= o.top - 0.5 && x.bottom <= o.bottom + 0.5; }) }; });
    check(`${sel === "#wide li.game-card" ? "wide (300 px)" : "small (120 px)"} tile: buttons big enough, pill "${label}", nothing outside the picture`, r.size >= 24 && r.size <= widest && r.pill === label && r.inside, JSON.stringify(r)); widest = r.size;
  }
  await page.screenshot({ path: path.join(OUT, "tiles-sizes.png"), fullPage: true });

  // dark theme follows Roblox's body class
  await page.evaluate(() => { document.body.classList.replace("light-theme", "dark-theme"); });
  const t3 = page.locator("#row li.game-card").nth(3);
  await t3.scrollIntoViewIfNeeded(); await t3.hover();
  await page.waitForSelector("#row li.game-card:nth-child(4) .rx-tb", { state: "visible" });
  await page.waitForTimeout(250);
  const dark = await t3.evaluate((li) => getComputedStyle(li.querySelector('[data-act="info"]')).color);
  await page.evaluate(() => { document.body.classList.replace("dark-theme", "light-theme"); });
  await page.waitForTimeout(250);
  const light = await t3.evaluate((li) => getComputedStyle(li.querySelector('[data-act="info"]')).color);
  check("buttons follow light/dark (theme tokens)", dark !== light, `${light} / ${dark}`);

  // settings: Play off -> quick play serves the tile; sub-switch off -> button gone; master off -> overlay gone, Charts' own buttons back
  await setSettings({ "discover.tilePlay": false });
  await page.waitForTimeout(400);
  await page.mouse.move(2, 2); await t3.hover();
  await page.waitForSelector("#row .rx-qp", { state: "visible", timeout: 5000 });
  check("tile Play off: no Play in the overlay, quick play's button appears instead", (await page.locator(".rx-tb .rx-tb-play").count()) === 0 && (await page.locator(".rx-tb").count()) === 1);
  await setSettings({ "discover.tilePlay": true, "discover.tileRandom": false, "discover.tileFriends": false });
  await page.waitForTimeout(400);
  await page.mouse.move(2, 2); await t0.hover();
  await page.waitForSelector("#row li.game-card:first-child .rx-tb", { state: "visible" });
  check("sub-switches: random server and friends gone, Play back, quick play gone", (await t0.locator('[data-act="random"], .rx-tb-av').count()) === 0 && (await t0.locator('[data-act="play"]').count()) === 1 && (await page.locator(".rx-qp").count()) === 0);
  await setSettings({ "discover.tileButtons": false });
  await page.waitForFunction(() => !document.querySelector(".rx-tb"), null, { timeout: 5000 });
  await page.mouse.move(2, 2); await t1.hover();
  const chartsHide = t1.locator(".rx-dc-tb").getByRole("button", { name: /^Hide / }); await chartsHide.waitFor({ timeout: 4000 }).catch(() => {}); await page.waitForTimeout(400);
  check("master off: no overlay, Charts' own + / X show again, quick play back", (await page.locator(".rx-tb").count()) === 0 && (await chartsHide.isVisible()) && (await page.locator("#row .rx-qp").count()) === 1);
  await setSettings({ "discover.tileButtons": true, "discover.tileRandom": true, "discover.tileFriends": true });
  check("charts: no page errors", errs.length === 0, errs.join(" | "));
  await page.close();

  });
  await part("/home", async () => {
  // ───────────── /home (SDUI tiles): friends come from the presence the friends row already asked for ─────────────
  const before = { ...calls };
  const home = await ctx.newPage(); const herrs = []; home.on("pageerror", (e) => herrs.push(e.message));
  await home.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" });
  await home.waitForFunction(() => document.querySelector(".rx-home-meta, .rx-hm-status"), null, { timeout: 15000 }).catch(() => {});
  await home.waitForTimeout(1200);
  const homeAsked = { friends: calls.friends - before.friends, presence: calls.presence - before.presence };
  const h0 = home.locator("#cont-row .ci").nth(0);
  await h0.hover();
  await home.waitForSelector("#cont-row .rx-tb", { state: "visible", timeout: 8000 });
  await home.waitForFunction(() => document.querySelectorAll("#cont-row .rx-tb-av").length > 1, null, { timeout: 5000 });
  await home.waitForTimeout(500);
  const hl = await h0.evaluate((c) => { const o = c.querySelector(".rx-tb").getBoundingClientRect(), th = c.querySelector('[data-testid="sdui-tile-image-container"]').getBoundingClientRect(), nm = c.querySelector(".text-title-medium").getBoundingClientRect();
    return { parent: c.querySelector(":scope > .rx-tb") !== null, onThumb: Math.abs(o.top - th.top) < 1 && Math.abs(o.height - th.height) < 1, clear: o.bottom <= nm.top + 0.5, bg: getComputedStyle(c.querySelector('[data-act="hide"]')).backgroundColor }; });
  check("home SDUI tile: overlay on the tile item, over the picture, clear of the title", hl.parent && hl.onThumb && hl.clear, JSON.stringify(hl));
  check("home: friends stack drawn from the friends row's presence (the tile buttons asked nothing more)", homeAsked.presence >= 1 && calls.presence - before.presence === homeAsked.presence && calls.friends - before.friends === homeAsked.friends, JSON.stringify({ homeAsked, now: { friends: calls.friends - before.friends, presence: calls.presence - before.presence } }));
  await home.screenshot({ path: path.join(OUT, "tiles-home-dark.png"), clip: { x: 0, y: 0, width: 900, height: 600 } });
  // the owner's live case (2026-12-19): Play on a Home tile opens Roblox through Roblox's own launch, not the roblox:// link
  await home.evaluate(captureLaunches());
  await (await on(h0, "play")).click();
  await home.waitForFunction(() => window.__launch.length >= 1, null, { timeout: 5000 }).catch(() => {});
  const HL = await home.evaluate(() => window.__launch);
  check("home tile Play: one roblox-player: launch for place 10 with a fresh ticket", HL.length === 1 && isLaunch(HL[0], { request: "RequestGame", placeId: "10" }), JSON.stringify(HL).replace(TICKET, "<ticket>"));
  check("home tile Play: the \"Opening Roblox\" notice shows", await home.locator("#rx-launch").isVisible().catch(() => false));
  check("home: no page errors", herrs.length === 0, herrs.join(" | "));
  await home.close();

  });
  check("only mocked requests were made (nothing real reached)", unexpected.length === 0, [...new Set(unexpected)].join(" | "));
} catch (e) { console.log("FAIL  crashed:", e.message); results.push(false); }
await ctx.close();
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
