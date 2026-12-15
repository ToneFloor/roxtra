// Home page e2e. MOCK ONLY: the real Home page needs a login, so this serves a stand-in page at https://www.roblox.com/home
// built from RoValra's selectors/class names (#HomeContainer .react-friends-carousel-container .friends-carousel-tile ...)
// and mocks every Roblox API. Anything not mocked is aborted and counted, so nothing real is ever reached.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-home-")), { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const NOW = Date.now(), MIN = 60_000, HOUR = 3600_000, DAY = 86400_000;
const iso = (ago) => new Date(NOW - ago).toISOString();
const JOB1 = "8e1b3a4c-1111-4222-8333-944455556666", JOB2 = "9f2c4b5d-2222-4333-8444-a55566667777", JOB3 = "0a3d5c6e-3333-4444-8555-b66677778888";
const FR = [
  [101, "zed", "Zed Z", { t: 2, loc: "Adopt Me!", pl: 11, rp: 10, u: 99, gid: JOB1 }],
  [102, "amy", "Amy", { t: 2, loc: "Adopt Me!", pl: 12, rp: 10, u: 99, gid: null }],
  [103, "bo", "Bo", { t: 2, loc: "Blox <b>Fruits</b>", pl: 21, rp: 20, u: 55, gid: JOB2 }],
  [104, "cy", "Cy", { t: 3, loc: "My Obby" }],
  [105, "dee", "Dee", { t: 1, loc: "Website" }],
  [106, "eve", "Eve", { t: 0, last: iso(3 * HOUR) }],
  [107, "fay", "Fay", { t: 0, last: "0001-01-01T00:00:00Z" }],
  [108, "gus", "Gus", { t: 2, loc: "Blox <b>Fruits</b>", pl: 22, rp: 20, u: 55, gid: JOB3 }],
  [109, "hal", "Hal", { t: 0, last: iso(2 * DAY) }],
  [110, "ivy", "Ivy", { t: 1, loc: "Website" }],
  [111, "jo", "Jo", { t: 0, last: iso(16 * DAY) }],
  [112, "kit", "Kit", null], // no presence row at all
];
const SVG = (c) => `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><rect width="150" height="150" fill="${c}"/></svg>`;
// Mirrors the real logged-in markup (docs/port/specs/live-selectors.md): tile < unnamed wrapper < list-container-not-full (flex);
// tile > div > button#friend-tile-button.options-dropdown > div.flex.flex-col > [avatar link + status] + a[labels] > div > span.text-truncate-end
const tileHtml = ([id, , dn]) => `<div><div class="friends-carousel-tile"><div><button id="friend-tile-button" class="options-dropdown" type="button"><div class="flex flex-col"><div class="avatar avatar-card-fullbody" data-testid="avatar-card-container"><a class="avatar-card-link" href="https://www.roblox.com/users/${id}/profile"><span class="thumbnail-2d-container avatar-card-image"><img src="https://mock.invalid/head${id % 5}.svg" alt=""></span></a><div class="avatar-status"></div></div><a data-testid="friends-carousel-tile-labels" href="https://www.roblox.com/users/${id}/profile"><div class="text-title-small"><span class="text-truncate-end">${dn}</span></div></a></div></button></div></div></div>`;
const ADD = `<div><div class="friends-carousel-tile"><div><div class="flex flex-col"><div class="add-friends-icon-container">+</div><a data-testid="friends-carousel-tile-labels" href="/users/friends"><div class="text-title-small"><span class="text-truncate-end">Add Friends</span></div></a></div></div></div></div>`;
const HOME = `<!doctype html><html><head><meta charset="utf-8"><title>Home (mock)</title><meta name="user-data" data-userid="10" data-name="me">
<style>body{margin:0;font:14px/1.4 Gotham,Arial,sans-serif;background:#f2f4f5;color:#393b3d} #HomeContainer{max-width:980px;margin:0 auto;padding:12px}
.section-title{font-size:20px;font-weight:700;margin:14px 0 8px}
.friends-carousel-container{display:flex}.friends-carousel-list-container-not-full{display:flex;gap:12px;overflow-x:auto;padding:4px;flex:1}
.friends-carousel-tile{flex:0 0 auto;width:90px;text-align:center}.avatar-card-image img{width:90px;height:90px;border-radius:50%;display:block}
.flex{display:flex}.flex-col{flex-direction:column}button.options-dropdown{all:unset;cursor:pointer;display:block}.text-title-small{font-weight:600;margin-top:4px}.text-truncate-end{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}a{color:inherit;text-decoration:none}.dd-open{outline:2px solid #335fff}
.add-friends-icon-container{width:90px;height:90px;border-radius:50%;background:#d0d3d6;display:flex;align-items:center;justify-content:center;font-size:30px}
.row{display:flex;gap:10px}.row div{width:150px;height:150px;background:#dfe2e5;border-radius:8px}</style></head>
<body><div id="HomeContainer"><div><div class="game-home-page-container">
<div id="rx-spacer" style="height:${process.env.NO_SPACER ? 0 : 1800}px"></div>
<div class="friend-carousel-container"><div><div class="react-friends-carousel-container"><h2 class="section-title">Friends (12)</h2><div class="friends-carousel-container"><div class="friends-carousel-list-container-not-full">
${ADD}${FR.map(tileHtml).join("")}</div></div></div></div></div>
<h2 class="section-title">Continue</h2><div class="row"><div></div><div></div><div></div><div></div></div>
<h2 class="section-title">Recommended</h2><div class="row"><div></div><div></div><div></div><div></div></div>
</div></div></div><script>document.addEventListener('click',e=>{const b=e.target.closest('#friend-tile-button');if(b){b.dataset.clicks=String(+(b.dataset.clicks||0)+1)}})</script></body></html>`;

let friendsCalls = 0, presenceCalls = 0, settingsGet = 0, devCalls = 0; const posts = []; let unexpected = [];
let online = "AllUsers", joinNow = "Friends", failPost = false;
const optsOf = (vals) => vals.map((v) => ({ option: { optionValue: v } }));
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const api = (re, fn) => ctx.route(re, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : fn(r)));
try {
  await ctx.route(/(roblox\.com|rbxcdn\.com)/, (r) => { unexpected.push(r.request().method() + " " + r.request().url()); r.abort(); });
  await ctx.route("https://www.roblox.com/home*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME }));
  await ctx.route(/mock\.invalid\/head\d\.svg/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG(["#e57373", "#64b5f6", "#81c784", "#ffb74d", "#ba68c8"][Number(/head(\d)/.exec(r.request().url())[1])]) }));
  await ctx.route(/mock\.invalid\/icon\d+\.svg/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#5c6bc0") }));
  await api(/friends\.roblox\.com\/v1\/users\/10\/friends$/, (r) => { friendsCalls++; json(r, { data: FR.map(([id, name, displayName]) => ({ id, name, displayName })) }); });
  await api(/presence\.roblox\.com\/v1\/presence\/users$/, (r) => {
    presenceCalls++;
    const ids = JSON.parse(r.request().postData()).userIds;
    json(r, { userPresences: FR.filter(([id, , , p]) => p && ids.includes(id)).map(([id, , , p]) => ({
      userId: id, userPresenceType: p.t, lastLocation: p.loc ?? "", placeId: p.pl ?? null, rootPlaceId: p.rp ?? null, gameId: p.gid ?? null, universeId: p.u ?? null, lastOnline: p.last ?? iso(MIN) })) });
  });
  await api(/apis\.roblox\.com\/user-settings-api\/v1\/user-settings\/settings-and-options/, (r) => { settingsGet++; json(r, {
    whoCanJoinMeInExperiences: { currentValue: joinNow, options: optsOf(["All", "Followers", "Following", "Friends", "TrustedFriends", "NoOne"]) },
    whoCanSeeMyOnlineStatus: { currentValue: online, options: optsOf(["AllUsers", "FriendsFollowingAndFollowers", "FriendsAndFollowing", "Friends", "TrustedFriends", "NoOne"]) } }); });
  await api(/apis\.roblox\.com\/user-settings-api\/v1\/user-settings$/, (r) => {
    const b = JSON.parse(r.request().postData() ?? "{}"); posts.push({ m: r.request().method(), b });
    if (failPost) return json(r, {}, 400);
    if (b.whoCanJoinMeInExperiences) joinNow = b.whoCanJoinMeInExperiences; if (b.whoCanSeeMyOnlineStatus) online = b.whoCanSeeMyOnlineStatus; json(r, {});
  });
  await api(/games\.roblox\.com\/v2\/users\/10\/games/, (r) => { devCalls++; json(r, { data: [
    { id: 7001, name: "Space Tycoon", rootPlace: { id: 8001 }, placeVisits: 1_250_000, updated: iso(2 * DAY) },
    { id: 7002, name: "Obby <i>Madness</i>", rootPlace: { id: 8002 }, placeVisits: 3400, updated: iso(30 * DAY) },
    { id: 7003, name: "Old Test", rootPlace: { id: 8003 }, placeVisits: 12, updated: iso(500 * DAY) }], nextPageCursor: null }); });
  await api(/thumbnails\.roblox\.com\/v1\/games\/icons/, (r) => json(r, { data: [7001, 7002, 7003].map((id, i) => ({ targetId: id, state: i === 2 ? "Pending" : "Completed", imageUrl: i === 2 ? null : `https://mock.invalid/icon${id}.svg` })) }));
  await api(/games\.roblox\.com\/v1\/games\?universeIds=/, (r) => json(r, { data: [{ id: 99, name: "Adopt Me!" }, { id: 7001, name: "Space Tycoon" }] }));

  // playtime data: today 55 min, a week and a month, two games
  const d = new Date(); const pad = (n) => String(n).padStart(2, "0"); const key = (x) => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  const y = new Date(d); y.setDate(y.getDate() - 3);
  const shard = (dt, row) => ({ [`rx.pt.m.${key(dt).slice(0, 7)}`]: { [key(dt)]: row } });
  const seed = async () => sw.evaluate(async (s) => { await chrome.storage.local.set(s); }, key(d).slice(0, 7) === key(y).slice(0, 7)
    ? { [`rx.pt.m.${key(d).slice(0, 7)}`]: { [key(d)]: { 99: 40, 7001: 15 }, [key(y)]: { 99: 90 } } }
    : { ...shard(d, { 99: 40, 7001: 15 }), ...shard(y, { 99: 90 }) });
  await seed();

  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/status of 400/.test(m.text())) errs.push("console: " + m.text()); });
  await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-home", { timeout: 15000 });

  // ── defaults + laziness ──
  check("default OFF: no privacy panel", (await page.locator("#rx-home [data-rx=privacy]").count()) === 0);
  check("default ON: develop (collapsed), playtime strip present", (await page.locator("#rx-home [data-rx=develop]").count()) === 1 && (await page.locator("#rx-home [data-rx=playtime]").count()) === 1);
  await page.waitForTimeout(700);
  check("friends row below the fold: no friends/presence request yet", friendsCalls === 0 && presenceCalls === 0, `friends=${friendsCalls} presence=${presenceCalls}`);
  check("no privacy or develop request before a click", settingsGet === 0 && devCalls === 0);
  check("tiles untouched before data (no labels yet)", (await page.locator(".rx-home-meta").count()) === 0);
  await page.evaluate(() => document.querySelector(".react-friends-carousel-container").scrollIntoView());
  await page.waitForSelector(".rx-home-meta", { timeout: 8000 });
  await page.waitForSelector("#rx-home [data-rx=playing]:not([hidden])", { timeout: 8000 });
  check("scrolled into view: exactly 1 friends request and 1 presence batch", friendsCalls === 1 && presenceCalls === 1, `friends=${friendsCalls} presence=${presenceCalls}`);

  // ── friends row labels ──
  const meta = await page.$$eval(".friends-carousel-tile", (ts) => Object.fromEntries(ts.map((t) => [t.querySelector("[data-testid=friends-carousel-tile-labels] span.text-truncate-end").textContent, [...t.querySelectorAll(".rx-home-meta > div")].map((n) => n.textContent)])));
  check("@usernames under display names", meta["Zed Z"]?.[0] === "@zed" && meta["Amy"]?.[0] === "@amy", JSON.stringify(meta["Zed Z"]));
  check("in-game status shows the game", meta["Zed Z"]?.[1] === "Playing Adopt Me!", meta["Zed Z"]?.[1]);
  check("game names are text, never HTML", meta["Bo"]?.[1] === "Playing Blox <b>Fruits</b>" && (await page.locator(".rx-home-meta b").count()) === 0, meta["Bo"]?.[1]);
  check("studio status", meta["Cy"]?.[1] === "In Studio: My Obby", meta["Cy"]?.[1]);
  check("online status", meta["Dee"]?.[1] === "Online");
  check("offline friend shows last online (3h)", meta["Eve"]?.[1] === "Last online 3h ago", meta["Eve"]?.[1]);
  check("unknown last-online (year 1) shows plain Offline", meta["Fay"]?.[1] === "Offline", meta["Fay"]?.[1]);
  check("2 days and 2 weeks last online", meta["Hal"]?.[1] === "Last online 2d ago" && meta["Jo"]?.[1] === "Last online 2w ago", `${meta["Hal"]?.[1]} | ${meta["Jo"]?.[1]}`);
  check("friend without a presence row gets a username but no status", meta["Kit"]?.length === 1 && meta["Kit"][0] === "@kit", JSON.stringify(meta["Kit"]));
  check("add-friends tile untouched", (await page.locator(".friends-carousel-tile:has(.add-friends-icon-container) .rx-home-meta").count()) === 0);

  // ── real-structure guards (these fail with the old selectors / placement) ──
  check("mock mirrors the real page: the old class names do not exist", (await page.locator(".friends-carousel-list-container, .friends-carousel-display-name").count()) === 0 && (await page.locator("div.friends-carousel-list-container-not-full").count()) === 1);
  const place = await page.evaluate(() => { const m = document.querySelector(".friends-carousel-tile:has(a[href$='/users/101/profile']) .rx-home-meta");
    return { inBtn: !!m?.closest("button#friend-tile-button.options-dropdown"), prevIsLabels: m?.previousElementSibling?.matches("[data-testid=friends-carousel-tile-labels]"), parentFlexCol: m?.parentElement?.matches("div.flex.flex-col") }; });
  check("labels sit inside the tile button's flex column, right after the name link", place.inBtn && place.prevIsLabels && place.parentFlexCol, JSON.stringify(place));
  await page.click(".friends-carousel-tile:has(a[href$='/users/101/profile']) .rx-home-meta .rx-hm-user");
  check("clicking our label still reaches the tile button (dropdown click not broken)", await page.evaluate(() => document.querySelector("#friend-tile-button").closest(".friends-carousel-tile") && [...document.querySelectorAll("#friend-tile-button")].some((b) => b.dataset.clicks === "1")));
  check("pin buttons are outside the tile button (no nested buttons)", await page.evaluate(() => [...document.querySelectorAll(".rx-pin")].every((b) => !b.closest("button#friend-tile-button"))));
  check("panel sits in the Home sections container, after the friends section", await page.evaluate(() => { const h = document.getElementById("rx-home"); return !!h.closest("#HomeContainer > div > div.game-home-page-container") && h.previousElementSibling?.matches(".friend-carousel-container"); }));

  // ── who's playing what ──
  const pl = await page.$$eval("[data-rx=playing] .rx-hm-group", (gs) => gs.map((g) => ({ game: g.querySelector(":scope > a").textContent, href: g.querySelector(":scope > a").getAttribute("href"),
    friends: [...g.querySelectorAll(".rx-hm-f")].map((f) => ({ n: f.querySelector(".rx-hm-n a").textContent, join: f.querySelector("a.rx-join")?.getAttribute("href") ?? null, noJoin: !!f.querySelector("span.rx-hm-muted") })) })));
  check("two game groups, 2 friends each", pl.length === 2 && pl.every((g) => g.friends.length === 2), JSON.stringify(pl.map((g) => [g.game, g.friends.length])));
  const adopt = pl.find((g) => g.game === "Adopt Me!"), blox = pl.find((g) => g.game.startsWith("Blox"));
  check("group links the root place game page", adopt?.href === "/games/10" && blox?.href === "/games/20");
  check("Join deep link carries place and server id", adopt?.friends.find((f) => f.n === "Zed Z")?.join === `roblox://experiences/start?placeId=11&gameInstanceId=${JOB1}`, adopt?.friends.find((f) => f.n === "Zed Z")?.join);
  check("friend with a hidden server has NO Join button", adopt?.friends.find((f) => f.n === "Amy")?.join === null && adopt?.friends.find((f) => f.n === "Amy")?.noJoin === true);
  check("studio/online/offline friends are not listed as playing", !JSON.stringify(pl).includes("Cy") && !JSON.stringify(pl).includes("Dee"));
  check("game name with markup is text in the panel", (await page.locator("[data-rx=playing] b").count()) === 0);
  await page.screenshot({ path: path.join(OUT, "home-default.png"), fullPage: false });

  // ── playtime strip ──
  const pt = (await page.textContent("[data-rx=playtime]")).replace(/\s+/g, " ");
  check("playtime strip: today 55m, 7 days 2h 25m", /Today 55m/.test(pt) && /7 days 2h 25m/.test(pt), pt);
  await page.waitForFunction(() => /Top \(30 days\): Adopt Me! 2h 10m/.test(document.querySelector("[data-rx=playtime]").textContent), null, { timeout: 5000 }).catch(() => {});
  check("playtime strip: top game by name", /Top \(30 days\): Adopt Me! 2h 10m, Space Tycoon 15m/.test((await page.textContent("[data-rx=playtime]")).replace(/\s+/g, " ")), (await page.textContent("[data-rx=playtime]")).replace(/\s+/g, " "));

  // ── pins ──
  const order = () => page.$$eval(".friends-carousel-tile", (ts) => ts.filter((t) => t.querySelector("a.avatar-card-link")).sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((t) => t.querySelector("[data-testid=friends-carousel-tile-labels] span.text-truncate-end").textContent));
  check("before pinning: Roblox order", (await order())[0] === "Zed Z");
  await page.hover(".friends-carousel-tile:has(a.avatar-card-link[href$='/users/110/profile'])");
  await page.click(".friends-carousel-tile:has(a.avatar-card-link[href$='/users/110/profile']) .rx-pin");
  await page.hover(".friends-carousel-tile:has(a.avatar-card-link[href$='/users/106/profile'])");
  await page.click(".friends-carousel-tile:has(a.avatar-card-link[href$='/users/106/profile']) .rx-pin");
  await page.waitForFunction(() => document.querySelectorAll(".rx-pin.rx-on").length === 2);
  const o2 = await order();
  check("pinned friends move to the front in pin order (Ivy, Eve)", o2[0] === "Ivy" && o2[1] === "Eve" && o2[2] === "Zed Z", JSON.stringify(o2.slice(0, 4)));
  const ordInfo = await page.evaluate(() => { const t = document.querySelector(".friends-carousel-tile:has(a[href$='/users/110/profile'])"); return { tile: t.style.order, wrapper: t.parentElement.style.order }; });
  check("CSS order is on the wrapper div around the tile, not on the tile", ordInfo.tile === "" && Number(ordInfo.wrapper) < 0, JSON.stringify(ordInfo));
  const stored = await sw.evaluate(async () => (await chrome.storage.local.get("roxtra.friends.pins"))["roxtra.friends.pins"]);
  check("pins saved under the Friends-page key as numbers", JSON.stringify(stored) === "[110,106]", JSON.stringify(stored));
  await page.click(".friends-carousel-tile:has(a.avatar-card-link[href$='/users/110/profile']) .rx-pin");
  await page.waitForFunction(() => document.querySelectorAll(".rx-pin.rx-on").length === 1);
  check("unpin puts the friend back", (await order())[0] === "Eve" && !(await order()).slice(0, 2).includes("Ivy"));
  check("Add Friends tile has no pin button and stays in front of the pinned friends", (await page.locator(".friends-carousel-tile:has(.add-friends-icon-container) .rx-pin").count()) === 0 && await page.evaluate(() => {
    const x = (el) => el.getBoundingClientRect().x; const add = document.querySelector(".friends-carousel-tile:has(.add-friends-icon-container)");
    return x(add) < x(document.querySelector(".friends-carousel-tile:has(.rx-pin.rx-on)")); }));

  // ── row layouts ──
  const rowsOf = () => page.$$eval(".friends-carousel-tile", (ts) => new Set(ts.map((t) => Math.round(t.getBoundingClientRect().y))).size);
  check("default: one row", (await rowsOf()) === 1);
  await setSettings({ "home.rows": "wrap" });
  await page.waitForFunction(() => document.querySelector("[class^=friends-carousel-list-container].rx-rows-wrap"), null, { timeout: 5000 });
  await page.waitForSelector(".rx-home-meta", { timeout: 5000 });
  const wrapRows = await rowsOf();
  check("layout class is on the real flex row (list-container-not-full)", await page.evaluate(() => document.querySelector("div.friends-carousel-list-container-not-full").classList.contains("rx-rows-wrap")));
  check("wrap: friends fill several rows, no horizontal scroll", wrapRows >= 2 && (await page.evaluate(() => { const l = document.querySelector("[class^=friends-carousel-list-container]"); return l.scrollWidth <= l.clientWidth + 1; })), `rows=${wrapRows}`);
  await page.evaluate(() => document.querySelector(".react-friends-carousel-container").scrollIntoView());
  await page.screenshot({ path: path.join(OUT, "home-wrap.png") });
  await setSettings({ "home.rows": "2" });
  await page.waitForFunction(() => document.querySelector("[class^=friends-carousel-list-container].rx-rows-2"), null, { timeout: 5000 });
  const r2 = await rowsOf();
  check("two rows scrolling together", r2 === 2 && (await page.evaluate(() => { const l = document.querySelector("[class^=friends-carousel-list-container]"); return l.scrollWidth > 0; })), `rows=${r2}`);
  await page.screenshot({ path: path.join(OUT, "home-2rows.png") });
  await setSettings({ "home.rows": "1" });
  await page.waitForFunction(() => !document.querySelector(".rx-rows-2,.rx-rows-wrap"), null, { timeout: 5000 });
  check("back to one row removes our layout class", (await rowsOf()) === 1);
  check("settings changes caused no extra friends/presence requests (cached)", friendsCalls === 1 && presenceCalls === 1, `friends=${friendsCalls} presence=${presenceCalls}`);

  // ── Games you develop (collapsed by default, loads on open) ──
  check("develop collapsed and empty", await page.evaluate(() => document.querySelector("[data-rx=develop] > div:last-child").hidden) && devCalls === 0);
  await page.click("[data-rx=develop] button");
  await page.waitForSelector("[data-rx=develop] .rx-hm-dev a", { timeout: 6000 });
  const dev = await page.$$eval("[data-rx=develop] .rx-hm-dev a", (as) => as.map((a) => [a.getAttribute("href"), a.querySelector(".rx-t").textContent, a.querySelector(".rx-v").textContent, !!a.querySelector("img")]));
  check("3 games newest first with visits, links to /games/<place>", JSON.stringify(dev.map((x) => x.slice(0, 3))) === JSON.stringify([["/games/8001", "Space Tycoon", "1.2M visits"], ["/games/8002", "Obby <i>Madness</i>", "3.4K visits"], ["/games/8003", "Old Test", "12 visits"]]), JSON.stringify(dev));
  check("icons where Roblox has them, placeholder where pending; one request", dev[0][3] && dev[1][3] && !dev[2][3] && devCalls === 1);
  await page.click("[data-rx=develop] button"); await page.click("[data-rx=develop] button");
  check("reopening does not re-request", devCalls === 1);

  // ── Quick privacy: OFF by default; ON = mock only, click + confirm ──
  await setSettings({ "home.privacy": true });
  await page.waitForSelector("[data-rx=privacy]", { timeout: 5000 });
  await page.waitForTimeout(500);
  check("privacy on: no settings request and no POST until a button is clicked", settingsGet === 0 && posts.length === 0);
  await page.click("[data-rx=privacy] .rx-hm-bar button:has-text('Who can join me')");
  await page.waitForSelector("[data-rx=privacy] .rx-hm-opts button", { timeout: 5000 });
  check("opening a button reads the settings once (GET)", settingsGet === 1 && posts.length === 0, `get=${settingsGet}`);
  const joinOpts = await page.$$eval("[data-rx=privacy] .rx-hm-opts button", (bs) => bs.map((b) => [b.textContent, b.disabled]));
  check("current option marked and not clickable", joinOpts.some(([t, dis]) => /^Friends \(current\)$/.test(t) && dis), JSON.stringify(joinOpts));
  await page.click("[data-rx=privacy] .rx-hm-opts button:has-text('No one')");
  await page.waitForSelector("[data-rx=privacy] .rx-hm-confirm");
  const conf = (await page.textContent("[data-rx=privacy] .rx-hm-confirm")).replace(/\s+/g, " ");
  check("confirm box lists the exact change; still no POST", /Who can join me in experiences: Friends . No one/.test(conf) && posts.length === 0, conf);
  await page.screenshot({ path: path.join(OUT, "home-privacy-confirm.png") });
  await page.click("[data-rx=privacy] .rx-hm-confirm button:has-text('Cancel')");
  check("Cancel sends nothing", posts.length === 0 && (await page.locator(".rx-hm-confirm").count()) === 0);
  await page.click("[data-rx=privacy] .rx-hm-opts button:has-text('No one')");
  await page.click("[data-rx=privacy] .rx-hm-confirm button:has-text('Change my Roblox setting')");
  await page.waitForFunction(() => /Saved/.test(document.querySelector("[data-rx=privacy]").textContent), null, { timeout: 5000 });
  check("confirm sends exactly one POST with only that field", posts.length === 1 && JSON.stringify(posts[0].b) === '{"whoCanJoinMeInExperiences":"NoOne"}', JSON.stringify(posts));
  check("button label shows the new value", /Who can join me: No one/.test(await page.textContent("[data-rx=privacy] .rx-hm-bar")));
  // cascade: join is "No one"; narrow online from Everyone to Friends: join already narrower => no extra change. Reset join wider to test cascade.
  joinNow = "All"; posts.length = 0;
  await page.click("[data-rx=privacy] .rx-hm-bar button:has-text('Who sees me online')");
  await page.waitForSelector("[data-rx=privacy] .rx-hm-opts button:has-text('Friends')");
  await page.click("[data-rx=privacy] .rx-hm-opts button:text-is('Friends')");
  const conf2 = (await page.textContent("[data-rx=privacy] .rx-hm-confirm")).replace(/\s+/g, " ");
  check("narrowing online below join lists BOTH changes", /Who can join me in experiences: Everyone . Friends/.test(conf2) && /Who can see my online status: Everyone . Friends/.test(conf2) && posts.length === 0, conf2);
  failPost = true;
  await page.click("[data-rx=privacy] .rx-hm-confirm button:has-text('Change my Roblox setting')");
  await page.waitForFunction(() => /refused/.test(document.querySelector("[data-rx=privacy]").textContent), null, { timeout: 5000 });
  check("a refused change shows an error, join sent first", posts.length >= 1 && "whoCanJoinMeInExperiences" in posts[0].b, JSON.stringify(posts));
  failPost = false; posts.length = 0;
  await page.click("[data-rx=privacy] .rx-hm-bar button:has-text('Who sees me online')"); // toggles closed
  await page.click("[data-rx=privacy] .rx-hm-bar button:has-text('Who sees me online')"); // reopens (fresh GET)
  await page.waitForSelector("[data-rx=privacy] .rx-hm-opts button:text-is('Friends')");
  await page.click("[data-rx=privacy] .rx-hm-opts button:text-is('Friends')");
  await page.click("[data-rx=privacy] .rx-hm-confirm button:has-text('Change my Roblox setting')");
  await page.waitForFunction(() => /Saved/.test(document.querySelector("[data-rx=privacy]").textContent), null, { timeout: 5000 });
  check("cascade applied in order: join first, then online", posts.length === 2 && "whoCanJoinMeInExperiences" in posts[0].b && "whoCanSeeMyOnlineStatus" in posts[1].b, JSON.stringify(posts));

  // ── no tracking data: strip hidden ──
  await sw.evaluate(async () => { const all = await chrome.storage.local.get(null); await chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith("rx.pt."))); });
  await setSettings({ "home.playtime": false }); await page.waitForFunction(() => !document.querySelector("[data-rx=playtime]"));
  await setSettings({ "home.playtime": true }); await page.waitForTimeout(600);
  check("no playtime data: strip stays hidden", (await page.locator("[data-rx=playtime]").count()) === 0);

  // ── switching everything off removes all of it ──
  await setSettings({ "home.usernames": false, "home.status": false, "home.pins": false, "home.playing": false, "home.privacy": false, "home.develop": false, "home.playtime": false });
  await page.waitForFunction(() => !document.getElementById("rx-home"), null, { timeout: 5000 });
  check("all off: panel, labels, pin buttons, classes gone", (await page.locator(".rx-home-meta,.rx-pin,.rx-home-tile,.rx-rows-2,.rx-rows-wrap").count()) === 0 && (await page.evaluate(() => [...document.querySelectorAll("[style]")].every((e) => !e.style.order))));

  check("only mocked requests were made (nothing real reached)", unexpected.length === 0, unexpected.slice(0, 3).join(" | "));
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  crashed:", e.message); results.push(false); }
await ctx.close();
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
