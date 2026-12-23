// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-home.mjs
// Home page e2e. MOCK ONLY: the real Home page needs a login, so this serves a stand-in page at https://www.roblox.com/home
// built from Roblox's class names (#HomeContainer .react-friends-carousel-container .friends-carousel-tile ...)
// and mocks every Roblox API. The Continue row mirrors the logged-in SDUI tile markup of docs/port/specs/live-selectors.md ("/charts LOGGED IN":
// div#collection-carousel-item > div.height-full > div.sdui-game-tile > a.sdui-game-tile-primary[?placeId=&universeId=] + footer); its section
// wrapper and scroller classes are ASSUMED (only "H2 headings under .game-home-page-container" is verified). Anything not mocked is aborted and counted, so nothing real is ever reached.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { mockLaunch, captureLaunches, isLaunch, TICKET } from "./launch-mock.mjs";
import { closeWelcome, shown as whole, until } from "./discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-home-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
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
const CONT = [[1, 100, "Alpha", "93%", "12K"], [2, 200, "Beta", "80%", "950"], [3, 300, "Gamma", "70%", "1.2M"], [4, 400, "Delta", "99%", "45K"], [5, 500, "Epsilon", "88%", "3K"]];
const RECO = [[3, 300, "Gamma", "70%", "1.2M"], [9, 900, "Zeta", "60%", "100"], [2, 200, "Beta", "80%", "950"]]; // same games as in Continue: an unscoped code would reorder these too
const sduiTile = ([u, p, name, rate, players], pos) => `<div id="collection-carousel-item" class="ci"><div class="height-full"><div class="sdui-game-tile sdui-game-tile-wrapper"><a class="sdui-game-tile-primary" href="https://www.roblox.com/games/${p}/${name}?appliedFilters=device%253Dcomputer&amp;placeId=${p}&amp;universeId=${u}&amp;position=${pos}&amp;sortPos=1&amp;isAd=false"><div data-testid="sdui-tile-image-container"><span class="thumbnail-2d-container"><img alt="" src="https://mock.invalid/icon${u}.svg"></span></div><div data-sdui-text="true" class="text-title-medium">${name}</div></a><div class="sdui-game-tile-footer-row"><div class="sdui-game-tile-footer"><div data-testid="tile-footer-left"><span class="icon-filled-thumb-up"></span><span data-sdui-text="true">${rate}</span></div><div data-testid="tile-footer-right"><span class="icon-filled-person-play"></span><span data-sdui-text="true">${players}</span></div></div></div></div></div></div>`;
const HOME = `<!doctype html><html><head><meta charset="utf-8"><title>Home (mock)</title><meta name="user-data" data-userid="10" data-name="me">
<style>body{margin:0;font:14px/1.4 Gotham,Arial,sans-serif;background:#f2f4f5;color:#393b3d} #HomeContainer{max-width:980px;margin:0 auto;padding:12px}
.section-title{font-size:20px;font-weight:700;margin:14px 0 8px}
.friends-carousel-container{display:flex}.friends-carousel-list-container-not-full{display:flex;gap:12px;overflow-x:auto;padding:4px;flex:1}
.friends-carousel-tile{flex:0 0 auto;width:90px;text-align:center}.avatar-card-image img{width:90px;height:90px;border-radius:50%;display:block}
.flex{display:flex}.flex-col{flex-direction:column}button.options-dropdown{all:unset;cursor:pointer;display:block}.text-title-small{font-weight:600;margin-top:4px}.text-truncate-end{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}a{color:inherit;text-decoration:none}.dd-open{outline:2px solid #335fff}
.add-friends-icon-container{width:90px;height:90px;border-radius:50%;background:#d0d3d6;display:flex;align-items:center;justify-content:center;font-size:30px}
.row{display:flex;gap:10px}.row div{width:150px;height:150px;background:#dfe2e5;border-radius:8px}
.cont-scroller{display:flex;gap:12px;overflow-x:auto;padding:4px}.ci{width:150px;flex:none}.height-full{display:flex;flex-direction:column;height:100%}.sdui-game-tile{width:150px}
.sdui-game-tile img{background:#ccc;display:block;width:150px;height:150px;border-radius:8px}.text-title-medium{font-weight:700;margin-top:4px}
.sdui-game-tile-footer-row{margin-top:2px;font-size:12px}.sdui-game-tile-footer{display:flex;gap:10px}.sdui-game-tile-footer>div{display:flex;gap:3px}</style></head>
<body><div id="HomeContainer"><div><div class="game-home-page-container">
<div id="sections"><div id="rx-spacer" style="height:${process.env.NO_SPACER ? 0 : 1800}px"></div>
<div class="friend-carousel-container"><div><div class="react-friends-carousel-container"><h2 class="section-title">Friends (12)</h2><div class="friends-carousel-container"><div class="friends-carousel-list-container-not-full">
${ADD}${FR.map(tileHtml).join("")}</div></div></div></div></div>
<div id="rx-spacer2" style="height:1500px"></div>
<div class="continue-section"><h2 class="section-title">Continue</h2><div class="cont-scroller" id="cont-row">${CONT.map((g, i) => sduiTile(g, i)).join("")}</div></div>
<div class="reco-section"><h2 class="section-title">Recommended</h2><div class="cont-scroller" id="reco-row">${RECO.map((g, i) => sduiTile(g, i)).join("")}</div></div>
</div></div></div></div><script>document.addEventListener('click',e=>{const b=e.target.closest('#friend-tile-button');if(b){b.dataset.clicks=String(+(b.dataset.clicks||0)+1)}})</script></body></html>`;

const askedIds = []; let friendsCalls = 0, nameCalls = 0, presenceCalls = 0, settingsGet = 0, placeCalls = 0, landingCalls = 0, univCalls = 0, contIconCalls = 0; const placeIds = []; let univIds = [], contIcons = [], rootOnly = false, landingBad = false; const posts = []; let unexpected = [];
let online = "AllUsers", joinNow = "Friends", failPost = false;
const optsOf = (vals) => vals.map((v) => ({ option: { optionValue: v } }));
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const api = (re, fn) => ctx.route(re, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : fn(r)));
try {
  await closeWelcome(ctx);
  // the order of the sections and the event banner have their own script (e2e-homeorder): here the friends row and Continue stay far below, where laziness shows
  await setSettings({ "home.order": false, "home.hideEvent": false });
  await ctx.route(/(roblox\.com|rbxcdn\.com)/, (r) => { unexpected.push(r.request().method() + " " + r.request().url()); r.abort(); });
  await mockLaunch(ctx, { handshake: false }); // auth.roblox.com ticket for Quick play (Roblox's own launch path)
  await ctx.route("https://www.roblox.com/home*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME }));
  await ctx.route(/mock\.invalid\/head\d\.svg/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG(["#e57373", "#64b5f6", "#81c784", "#ffb74d", "#ba68c8"][Number(/head(\d)/.exec(r.request().url())[1])]) }));
  await ctx.route(/mock\.invalid\/icon\d+\.svg/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#5c6bc0") }));
  await ctx.route(/tr\.rbxcdn\.com\/icon\d+\.svg/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#5c6bc0") }));
  await api(/users\.roblox\.com\/v1\/users\/authenticated$/, (r) => json(r, { id: 10 }));
  await api(/friends\.roblox\.com\/v1\/users\/10\/friends$/, (r) => { friendsCalls++; json(r, { data: [...FR, [998, "ghost", "Ghost", null]].map(([id, name, displayName]) => ({ id, name, displayName })) }); }); // 998 has no tile on the row
  // names by id: Roblox sends empty names in the friends list now
  await api(/users\.roblox\.com\/v1\/users$/, (r) => { nameCalls++; const ids = JSON.parse(r.request().postData()).userIds; json(r, { data: FR.filter(([id]) => ids.includes(id)).map(([id, name, displayName]) => ({ id, name, displayName })) }); });
  await api(/presence\.roblox\.com\/v1\/presence\/users$/, (r) => {
    presenceCalls++;
    const ids = JSON.parse(r.request().postData()).userIds;
    askedIds.push(...ids);
    json(r, { userPresences: FR.filter(([id, , , p]) => p && ids.includes(id)).map(([id, , , p]) => ({
      userId: id, userPresenceType: p.t, lastLocation: p.loc ?? "", placeId: p.pl ?? null, rootPlaceId: rootOnly && p.pl ? p.pl : p.rp ?? null, gameId: p.gid ?? null, universeId: p.u ?? null, lastOnline: p.last ?? iso(MIN) })) });
  });
  await api(/apis\.roblox\.com\/user-settings-api\/v1\/user-settings\/settings-and-options/, (r) => { settingsGet++; json(r, {
    whoCanJoinMeInExperiences: { currentValue: joinNow, options: optsOf(["All", "Followers", "Following", "Friends", "TrustedFriends", "NoOne"]) },
    whoCanSeeMyOnlineStatus: { currentValue: online, options: optsOf(["AllUsers", "FriendsFollowingAndFollowers", "FriendsAndFollowing", "Friends", "TrustedFriends", "NoOne"]) } }); });
  await api(/apis\.roblox\.com\/user-settings-api\/v1\/user-settings$/, (r) => {
    const b = JSON.parse(r.request().postData() ?? "{}"); posts.push({ m: r.request().method(), b });
    if (failPost) return json(r, {}, 400);
    if (b.whoCanJoinMeInExperiences) joinNow = b.whoCanJoinMeInExperiences; if (b.whoCanSeeMyOnlineStatus) online = b.whoCanSeeMyOnlineStatus; json(r, {});
  });
  await api(/thumbnails\.roblox\.com\/v1\/games\/icons/, (r) => {
    const ids = new URL(r.request().url()).searchParams.get("universeIds").split(",").map(Number);
    if (ids.some((i) => i < 7000 || i > 7003)) { contIconCalls++; contIcons = ids; } // the Continue row's icon batch
    json(r, { data: ids.map((id) => ({ targetId: id, state: id === 7003 ? "Pending" : "Completed", imageUrl: id === 7003 ? null : `https://tr.rbxcdn.com/icon${id}.svg` })) }); // only Roblox's own picture host is accepted
  });
  await api(/games\.roblox\.com\/v1\/games\/multiget-place-details/, (r) => {
    placeCalls++; const ids = new URL(r.request().url()).searchParams.getAll("placeIds").map(Number); placeIds.push(ids);
    const N = { 11: "Nursery", 12: "Adopt Me!", 21: "Sea <i>One</i>" }; // 12 repeats the game name, 22 has no name
    json(r, ids.filter((i) => N[i]).map((i) => ({ placeId: i, name: N[i], universeId: 1 })));
  });
  await api(/apis\.roblox\.com\/search-landing-page-api\/v1/, (r) => {
    landingCalls++;
    if (landingBad) return json(r, {}, 500);
    json(r, { sorts: [{ sortId: "Other", games: [{ universeId: 9, rootPlaceId: 900, name: "Zeta" }] }, { sortId: "RecentlyVisited", topic: "Continue", games: [
      { universeId: 3, rootPlaceId: 300, name: "Gamma" }, { universeId: 1, rootPlaceId: 100, name: "Alpha" }, { universeId: 7, rootPlaceId: 700, name: "Sevens <b>x</b>" }] }] });
  });
  await api(/develop\.roblox\.com\/v1\/universes\/multiget/, (r) => {
    univCalls++; univIds = new URL(r.request().url()).searchParams.getAll("ids").map(Number);
    const U = { 99: ["Adopt Me!", 10, "Public"], 7001: ["Space Tycoon", 8001, "Public"], 8800: ["Test Place", 88000, "Private"], 8801: ["Obby Lab", 88010, "Private"], 8802: ["Hidden", 88020, "Private"] };
    json(r, { data: univIds.filter((u) => U[u]).reverse().map((u) => ({ id: u, name: U[u][0], rootPlaceId: U[u][1], privacyType: U[u][2] })) }); // answers in the opposite order on purpose
  });
  await api(/games\.roblox\.com\/v1\/games\?universeIds=/, (r) => json(r, { data: [{ id: 99, name: "Adopt Me!" }, { id: 7001, name: "Space Tycoon" }] }));

  // playtime data: today 55 min, a week and a month, two games
  const d = new Date(); const pad = (n) => String(n).padStart(2, "0"); const key = (x) => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  const y = new Date(d); y.setDate(y.getDate() - 3);
  // The signed-in mock user is 10 (meta user-data). Playtime and pins are stored per account (key@<id>), and ANOTHER account (77) on this
  // browser has loud data of its own: if the strip or the pins read it, the numbers / order below break.
  const ME = 10, OTHER = 77;
  const mkey = (dt, who) => `rx.pt.m.${key(dt).slice(0, 7)}@${who}`;
  const seed = async () => sw.evaluate(async (s) => { await chrome.storage.local.set(s); }, {
    ...(key(d).slice(0, 7) === key(y).slice(0, 7)
      ? { [mkey(d, ME)]: { [key(d)]: { 99: 40, 7001: 15 }, [key(y)]: { 99: 90 } } }
      : { [mkey(d, ME)]: { [key(d)]: { 99: 40, 7001: 15 } }, [mkey(y, ME)]: { [key(y)]: { 99: 90 } } }),
    [mkey(d, OTHER)]: { [key(d)]: { 99: 777, 5555: 888 } },
    [`roxtra.friends.pins@${OTHER}`]: [101, 102],
  });
  await seed();
  // older local plays for the Continue merge: universes 1 and 2 are in the row, 8800/8801 are private (1-2 minutes each so the strip checks below stay true)
  const addPlay = (daysAgo, row) => { const t = new Date(d); t.setDate(t.getDate() - daysAgo); return sw.evaluate(async ([k, row]) => { const cur = (await chrome.storage.local.get(k.m))[k.m] ?? {}; await chrome.storage.local.set({ [k.m]: { ...cur, [k.d]: { ...(cur[k.d] ?? {}), ...row } } }); }, [{ d: key(t), m: mkey(t, ME) }, row]); };
  await addPlay(25, { 1: 1 }); await addPlay(15, { 2: 1 }); await addPlay(20, { 8800: 2 }); await addPlay(9, { 8801: 2 }); await addPlay(45, { 8802: 5 }); // 8802 is outside the 30 days

  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/status of 400/.test(m.text())) errs.push("console: " + m.text()); });
  await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".friends-carousel-tile", { timeout: 15000 });

  /** One run shows everything: when a wait throws, that step is counted as failed and the next one still runs. After the first failure nothing waits long. */
  const step = async (what, run) => {
    try { await run(); } catch (e) {
      check(`step "${what}" ran to its end`, false, e.message);
      ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30_000);
      for (const p of ctx.pages()) await p.keyboard.press("Escape").catch(() => {});
    }
  };
  let rowTo, strip, landed; // set in one step, used in another
  await step("defaults + laziness", async () => {
    // ── defaults + laziness ──
    await page.waitForTimeout(1500);
    check("friends row below the fold: no friends/presence request yet", friendsCalls === 0 && nameCalls === 0 && presenceCalls === 0, `friends=${friendsCalls} names=${nameCalls} presence=${presenceCalls}`);
    check("no privacy request before a click", settingsGet === 0);
    check("tiles untouched before data (no labels yet)", (await page.locator(".rx-home-meta").count()) === 0);
    await page.evaluate(() => document.querySelector(".react-friends-carousel-container").scrollIntoView());
    await page.waitForSelector(".rx-home-meta", { timeout: 8000 });
    // our lines under the friends row start when the row is near: before that nothing of them loads
    await page.waitForSelector("#rx-home [data-rx=playtime]", { timeout: 8000 });
    check("default OFF: no privacy panel", (await page.locator("#rx-home [data-rx=privacy]").count()) === 0);
    check("default ON: playtime strip present, no develop section", (await page.locator("#rx-home [data-rx=develop]").count()) === 0 && (await page.locator("#rx-home [data-rx=playtime]").count()) === 1);
    // a tile outside the row's own scroll box is dressed when someone scrolls there
    const kit = page.locator(".friends-carousel-tile:has(a.avatar-card-link[href$='/users/112/profile'])");
    rowTo = (x) => page.evaluate((x) => { document.querySelector("div.friends-carousel-list-container-not-full").scrollLeft = x; }, x);
    await rowTo(9999); await kit.locator(".rx-hm-user").waitFor({ timeout: 8000 }); await rowTo(0);
    await page.waitForFunction(() => /Nursery/.test(document.querySelector(".rx-home-meta .rx-hm-status")?.textContent), null, { timeout: 8000 }).catch(() => {}); // the places' names come after the first answer
    check("scrolled into view: exactly 1 names request and 1 presence batch, and the whole friends list is not asked for", friendsCalls === 0 && nameCalls === 1 && presenceCalls === 1, `friends=${friendsCalls} names=${nameCalls} presence=${presenceCalls}`);
    check("presence is asked only for the friends the row shows (not the whole friends list)", askedIds.length > 0 && !askedIds.includes(998) && askedIds.every((i) => FR.some(([id]) => id === i)), JSON.stringify(askedIds));
  });

  await step("friends row labels", async () => {
    // ── friends row labels ──
    const meta = await page.$$eval(".friends-carousel-tile", (ts) => Object.fromEntries(ts.map((t) => [t.querySelector("[data-testid=friends-carousel-tile-labels] span.text-truncate-end").textContent, [...t.querySelectorAll(".rx-home-meta > div")].map((n) => n.textContent)])));
    check("@usernames under display names", meta["Zed Z"]?.[0] === "@zed" && meta["Amy"]?.[0] === "@amy", JSON.stringify(meta["Zed Z"]));
    check("in-game status shows the game and the subplace name", meta["Zed Z"]?.[1] === "Playing Adopt Me! \u00b7 Nursery", meta["Zed Z"]?.[1]);
    check("subplace named like the game adds nothing", meta["Amy"]?.[1] === "Playing Adopt Me!", meta["Amy"]?.[1]);
    check("subplace without a name from Roblox: plain status", meta["Gus"]?.[1] === "Playing Blox <b>Fruits</b>", meta["Gus"]?.[1]);
    check("game and subplace names are text, never HTML", meta["Bo"]?.[1] === "Playing Blox <b>Fruits</b> \u00b7 Sea <i>One</i>" && (await page.locator(".rx-home-meta b, .rx-home-meta i").count()) === 0, meta["Bo"]?.[1]);
    check("subplace names: ONE batched lookup of the 4 subplace ids", placeCalls === 1 && JSON.stringify(placeIds[0]) === "[11,12,21,22]", JSON.stringify(placeIds));
    check("Continue row below the fold: only the games played last were asked for, once, before Roblox draws the row (ask.feature.ts); nothing changed yet", landingCalls === 1 && univCalls === 0 && contIconCalls === 0 && (await page.locator("[data-rx-cont],[data-rx-cont-off],#cont-row [style*=order]").count()) === 0, `landing=${landingCalls} univ=${univCalls}`);
    check("studio status", meta["Cy"]?.[1] === "In Studio: My Obby", meta["Cy"]?.[1]);
    check("online status", meta["Dee"]?.[1] === "Online");
    check("offline friend shows last online (3h)", meta["Eve"]?.[1] === "Last online 3h ago", meta["Eve"]?.[1]);
    check("unknown last-online (year 1) shows plain Offline", meta["Fay"]?.[1] === "Offline", meta["Fay"]?.[1]);
    check("2 days and 2 weeks last online", meta["Hal"]?.[1] === "Last online 2d ago" && meta["Jo"]?.[1] === "Last online 2w ago", `${meta["Hal"]?.[1]} | ${meta["Jo"]?.[1]}`);
    check("friend without a presence row gets a username but no status", meta["Kit"]?.length === 1 && meta["Kit"][0] === "@kit", JSON.stringify(meta["Kit"]));
    check("add-friends tile untouched", (await page.locator(".friends-carousel-tile:has(.add-friends-icon-container) .rx-home-meta").count()) === 0);
  });

  await step("real-structure guards", async () => {
    // ── real-structure guards (these fail with the old selectors / placement) ──
    check("mock mirrors the real page: the old class names do not exist", (await page.locator(".friends-carousel-list-container, .friends-carousel-display-name").count()) === 0 && (await page.locator("div.friends-carousel-list-container-not-full").count()) === 1);
    const place = await page.evaluate(() => { const m = document.querySelector(".friends-carousel-tile:has(a[href$='/users/101/profile']) .rx-home-meta");
      return { inBtn: !!m?.closest("button#friend-tile-button.options-dropdown"), prevIsLabels: m?.previousElementSibling?.matches("[data-testid=friends-carousel-tile-labels]"), parentFlexCol: m?.parentElement?.matches("div.flex.flex-col") }; });
    check("labels sit inside the tile button's flex column, right after the name link", place.inBtn && place.prevIsLabels && place.parentFlexCol, JSON.stringify(place));
    await page.click(".friends-carousel-tile:has(a[href$='/users/101/profile']) .rx-home-meta .rx-hm-user");
    check("clicking our label still reaches the tile button (dropdown click not broken)", await page.evaluate(() => document.querySelector("#friend-tile-button").closest(".friends-carousel-tile") && [...document.querySelectorAll("#friend-tile-button")].some((b) => b.dataset.clicks === "1")));
    check("pin buttons are outside the tile button (no nested buttons)", await page.evaluate(() => [...document.querySelectorAll(".rx-pin")].every((b) => !b.closest("button#friend-tile-button"))));
    check("panel sits in the Home sections container, after the friends section", await page.evaluate(() => { const h = document.getElementById("rx-home"); return !!h.closest("#HomeContainer > div > div.game-home-page-container") && h.previousElementSibling?.matches(".friend-carousel-container"); }));

    await page.screenshot({ path: path.join(OUT, "home-default.png"), fullPage: false });
  });

  await step("playtime strip", async () => {
    // ── playtime strip ──
    // the numbers roll: read the plain text kept for screen readers
    strip = () => page.locator("[data-rx=playtime] .line").evaluate((l) => { const c = l.cloneNode(true); for (const n of c.querySelectorAll(".num")) n.textContent = n.querySelector(".sr")?.textContent ?? n.textContent; return c.textContent.replace(/\s+/g, " "); });
    const pt = await strip();
    check("playtime strip: today 55m, 7 days 2h 25m (this account only: account 77's 1665 min today are not in it)", /Today 55m/.test(pt) && /7 days 2h 25m/.test(pt), pt);
    await until("the top games", async () => /Most played: Adopt Me! 2h 10m/.test(await strip()), 5000).catch(() => {});
    check("playtime strip: top game by name", /Most played: Adopt Me! 2h 10m, Space Tycoon 15m/.test(await strip()), await strip());
  });

  await step("pins", async () => {
    // ── pins ──
    const order = () => page.$$eval(".friends-carousel-tile", (ts) => ts.filter((t) => t.querySelector("a.avatar-card-link")).sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((t) => t.querySelector("[data-testid=friends-carousel-tile-labels] span.text-truncate-end").textContent));
    // scrolled into the row's box first, then pointed at: the button fades in and counts a press only when it is really seen
    const pin = async (id) => { const t = page.locator(`.friends-carousel-tile:has(a.avatar-card-link[href$='/users/${id}/profile'])`); await t.scrollIntoViewIfNeeded(); await t.hover(); await whole(t.locator(".rx-pin")); await t.locator(".rx-pin").click(); await page.mouse.move(2, 2); };
    landed = () => page.waitForTimeout(600); // tiles glide to their new place
    check("before pinning: Roblox order (account 77's pins of Zed and Amy are not applied)", (await order())[0] === "Zed Z" && (await page.locator(".rx-pin[aria-pressed=true]").count()) === 0);
    await pin(110);
    await pin(106);
    await page.waitForFunction(() => document.querySelectorAll(".rx-pin[aria-pressed=true]").length === 2);
    await landed();
    const o2 = await order();
    check("pinned friends move to the front in pin order (Ivy, Eve)", o2[0] === "Ivy" && o2[1] === "Eve" && o2[2] === "Zed Z", JSON.stringify(o2.slice(0, 4)));
    const ordInfo = await page.evaluate(() => { const t = document.querySelector(".friends-carousel-tile:has(a[href$='/users/110/profile'])"); return { tile: t.style.order, wrapper: t.parentElement.style.order }; });
    check("CSS order is on the wrapper div around the tile, not on the tile", ordInfo.tile === "" && Number(ordInfo.wrapper) < 0, JSON.stringify(ordInfo));
    const stored = await sw.evaluate(async () => (await chrome.storage.local.get(["roxtra.friends.pins@10", "roxtra.friends.pins@77", "roxtra.friends.pins"])));
    check("pins saved under this account's Friends-page key as numbers; the other account's pins and the unscoped key untouched", JSON.stringify(stored["roxtra.friends.pins@10"]) === "[110,106]" && JSON.stringify(stored["roxtra.friends.pins@77"]) === "[101,102]" && !("roxtra.friends.pins" in stored), JSON.stringify(stored));
    await pin(110);
    await page.waitForFunction(() => document.querySelectorAll(".rx-pin[aria-pressed=true]").length === 1);
    await landed();
    check("unpin puts the friend back", (await order())[0] === "Eve" && !(await order()).slice(0, 2).includes("Ivy"));
    check("Add Friends tile has no pin button and stays in front of the pinned friends", (await page.locator(".friends-carousel-tile:has(.add-friends-icon-container) .rx-pin").count()) === 0 && await page.evaluate(() => {
      const x = (el) => el.getBoundingClientRect().x; const add = document.querySelector(".friends-carousel-tile:has(.add-friends-icon-container)");
      return x(add) < x(document.querySelector(".friends-carousel-tile:has(.rx-pin[aria-pressed=true])")); }));
  });

  await step("row layouts", async () => {
    // ── row layouts ──
    const rowsOf = () => page.$$eval(".friends-carousel-tile", (ts) => new Set(ts.map((t) => Math.round(t.getBoundingClientRect().y))).size);
    check("default: one row", (await rowsOf()) === 1);
    await setSettings({ "home.rows": "wrap" });
    const layout = (want) => page.waitForFunction((want) => { const c = getComputedStyle(document.querySelector("div.friends-carousel-list-container-not-full")); return (c.display === "grid" && c.gridTemplateRows.split(" ").length === 2 ? "2" : c.flexWrap === "wrap" ? "wrap" : "1") === want; }, want, { timeout: 5000 }).then(landed);
    await layout("wrap");
    await page.waitForSelector(".rx-home-meta", { timeout: 5000 });
    const wrapRows = await rowsOf();
    check("the layout is on the real flex row (list-container-not-full)", await page.evaluate(() => getComputedStyle(document.querySelector("div.friends-carousel-list-container-not-full")).flexWrap === "wrap"));
    check("wrap: friends fill several rows, no horizontal scroll", wrapRows >= 2 && (await page.evaluate(() => { const l = document.querySelector("[class^=friends-carousel-list-container]"); return l.scrollWidth <= l.clientWidth + 1; })), `rows=${wrapRows}`);
    await page.evaluate(() => document.querySelector(".react-friends-carousel-container").scrollIntoView());
    await page.screenshot({ path: path.join(OUT, "home-wrap.png") });
    await setSettings({ "home.rows": "2" });
    await layout("2");
    const r2 = await rowsOf();
    check("two rows scrolling together", r2 === 2 && (await page.evaluate(() => { const l = document.querySelector("[class^=friends-carousel-list-container]"); return l.scrollWidth > 0; })), `rows=${r2}`);
    await page.screenshot({ path: path.join(OUT, "home-2rows.png") });
    await setSettings({ "home.rows": "1" });
    await layout("1");
    check("back to one row removes our layout", (await rowsOf()) === 1 && await page.evaluate(() => { const c = getComputedStyle(document.querySelector("div.friends-carousel-list-container-not-full")); return c.display === "flex" && c.flexWrap === "nowrap"; }));
    check("settings changes caused no extra friends/presence/place requests (cached)", friendsCalls === 0 && nameCalls === 1 && presenceCalls === 1 && placeCalls === 1, `friends=${friendsCalls} names=${nameCalls} presence=${presenceCalls} places=${placeCalls}`);

    // the game name in a friend's status: only the middle button may open it (guards: a right-click navigating away)
    const glink = page.locator(".friends-carousel-tile:has(a[href$='/users/101/profile']) .rx-hm-glink");
    await rowTo(0); await glink.waitFor({ timeout: 5000 });
    const homeUrl = page.url(), tabsBefore = ctx.pages().length;
    await glink.click({ button: "right" }); await page.waitForTimeout(700);
    check("right-click on a friend's game stays on Home", page.url() === homeUrl && ctx.pages().length === tabsBefore, page.url());
  });

  await step("Continue row", async () => {
    // ── Continue row: accurate order + private games (mock of the logged-in SDUI markup) ──
    await page.evaluate(() => document.querySelectorAll("#cont-row .ci,#reco-row .ci").forEach((e, i) => { e.__orig = i + 1; })); // expandos are not copied by cloneNode: tells our own clones from Roblox's tiles
    const contOrder = (id = "cont-row") => page.$$eval(`#${id} .ci`, (cs) => cs.filter((c) => getComputedStyle(c).display !== "none").sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((c) => c.querySelector(".text-title-medium").textContent));
    check("mock mirrors the real logged-in Continue markup (no classic cards)", (await page.locator("li.game-card, a.game-card-link").count()) === 0 && (await page.locator("#cont-row #collection-carousel-item > .height-full > .sdui-game-tile > a.sdui-game-tile-primary").count()) === 5);
    check("Continue before scrolling: Roblox order", JSON.stringify(await contOrder()) === JSON.stringify(["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]));
    // The first visible game can have a live Quick Play control when the extra cards are cloned.
    await page.locator("#cont-row .sdui-game-tile-primary").first().focus();
    await page.waitForSelector("#cont-row .rx-qp, #cont-row .rx-tb", { state: "attached" }); // quick play, or the tile hover buttons when they own Play
    await page.evaluate(() => document.querySelector(".continue-section h2").scrollIntoView());
    await page.waitForSelector("#cont-row [data-rx-cont]", { timeout: 8000 });
    await page.waitForFunction(() => [...document.querySelectorAll("#cont-row [data-rx-cont] img")].every((i) => i.getAttribute("src")), null, { timeout: 8000 }).catch(() => {}); // the pictures come last
    await landed();
    check("Continue additions never copy another game’s Quick Play target or tile buttons", !await page.locator("[data-rx-cont] .rx-qp,[data-rx-cont] [data-rx-qp],[data-rx-cont] .rx-tb,[data-rx-cont][data-rx-tb],[data-rx-cont] [data-rx-tb]").count());
    await page.locator("#cont-row").screenshot({ path: path.join(OUT, "home-template.png") });
    await page.evaluate(() => document.activeElement.blur());
    check("Continue: recently-visited order + private games placed by last-played day, cut to the row length", JSON.stringify(await contOrder()) === JSON.stringify(["Gamma", "Obby Lab", "Test Place", "Alpha", "Sevens <b>x</b>"]), JSON.stringify(await contOrder()));
    // the lookup goes out before the row is read: 2 (Beta) stands in the row and is asked about too; 1 is in Roblox's own list and 8802 was played 45 days ago
    check("one request each: recently visited, private lookup (only games played lately that Roblox's list does not have, newest first), one icon batch for the 3 built tiles", landingCalls === 1 && univCalls === 1 && JSON.stringify(univIds) === "[99,7001,8801,2,8800]" && contIconCalls === 1 && JSON.stringify(contIcons) === "[8801,8800,7]", `landing=${landingCalls} univ=${univCalls} ids=${JSON.stringify(univIds)} icons=${contIconCalls} ${JSON.stringify(contIcons)}`);
    const cs = await page.evaluate(() => { const items = [...document.querySelectorAll("#cont-row .ci")]; const byName = (n) => items.find((c) => c.querySelector(".text-title-medium").textContent === n);
      const o = (n) => { const c = byName(n); return { orig: !!c.__orig, hidden: getComputedStyle(c).display === "none", order: c.style.order, tileOrder: c.querySelector(".sdui-game-tile").style.order, innerOrder: c.querySelector(".height-full").style.order, parentOk: c.parentElement.id === "cont-row" }; };
      const clone = (n) => { const c = byName(n); const a = c.querySelector("a.sdui-game-tile-primary"); return { rx: c.getAttribute("data-rx-cont"), href: a.getAttribute("href"), text: c.textContent, img: c.querySelector("img").getAttribute("src"), foot: c.querySelector(".sdui-game-tile-footer-row").offsetHeight >= byName("Gamma").querySelector(".sdui-game-tile-footer-row").offsetHeight, footText: c.querySelector(".sdui-game-tile-footer-row").textContent, lock: !!c.querySelector(".sdui-game-tile-footer-row svg"), bold: c.querySelectorAll("b").length }; };
      return { gamma: o("Gamma"), alpha: o("Alpha"), beta: o("Beta"), delta: o("Delta"), eps: o("Epsilon"), test: clone("Test Place"), obby: clone("Obby Lab"), sev: clone("Sevens <b>x</b>"), cloneCount: document.querySelectorAll("#cont-row [data-rx-cont]").length, cloneOrig: [...document.querySelectorAll("#cont-row [data-rx-cont]")].some((c) => c.__orig) }; });
    check("Roblox's own tiles are reused (same nodes), only 3 built; the rest of the row is hidden, not removed", cs.gamma.orig && cs.alpha.orig && cs.cloneCount === 3 && !cs.cloneOrig && cs.beta.orig && cs.beta.hidden && cs.delta.hidden && cs.eps.hidden && !cs.gamma.hidden, JSON.stringify(cs));
    check("CSS order is on the carousel item wrapper (the flex child), not on .sdui-game-tile or .height-full", cs.gamma.order === "0" && cs.alpha.order === "3" && cs.gamma.tileOrder === "" && cs.gamma.innerOrder === "" && cs.alpha.tileOrder === "", JSON.stringify([cs.gamma, cs.alpha]));
    check("built tiles sit in the same scroller and link the game", cs.gamma.parentOk && cs.test.href === "https://www.roblox.com/games/88000?placeId=88000&universeId=8800" && cs.obby.href.includes("universeId=8801") && cs.sev.href.includes("placeId=700"), JSON.stringify([cs.test, cs.sev]));
    check("private tiles are marked, the public built tile is not", cs.test.footText === "Private" && cs.test.lock && cs.obby.footText === "Private" && cs.obby.lock && !/Private/.test(cs.sev.text) && !cs.sev.lock, JSON.stringify([cs.test, cs.obby, cs.sev]));
    check("built tiles use the batched icon, keep the footer height but no stale numbers, and names are text", cs.test.img === "https://tr.rbxcdn.com/icon8800.svg" && cs.sev.img === "https://tr.rbxcdn.com/icon7.svg" && cs.test.foot && cs.sev.foot && !/\d/.test(cs.test.footText) && cs.sev.footText === "" && cs.sev.bold === 0, JSON.stringify(cs.sev));
    check("Recommended row (same games!) is untouched", JSON.stringify(await contOrder("reco-row")) === JSON.stringify(["Gamma", "Zeta", "Beta"]) && (await page.locator("#reco-row [style*=order], #reco-row [data-rx-cont], #reco-row [data-rx-cont-off]").count()) === 0);
    await page.screenshot({ path: path.join(OUT, "home-continue.png") });
    await setSettings({ "home.continuePrivate": false });
    await page.waitForFunction(() => document.querySelectorAll("#cont-row [data-rx-cont]").length === 1, null, { timeout: 5000 });
    await landed();
    check("accurate only: recent order, one built tile, private lookup not repeated", JSON.stringify(await contOrder()) === JSON.stringify(["Gamma", "Alpha", "Sevens <b>x</b>", "Beta", "Delta"]) && landingCalls === 1 && univCalls === 1, `${JSON.stringify(await contOrder())} landing=${landingCalls} univ=${univCalls}`);
    await setSettings({ "home.continueAccurate": false, "home.continuePrivate": true });
    await page.waitForFunction(() => document.querySelectorAll("#cont-row [data-rx-cont]").length === 2, null, { timeout: 5000 });
    await landed();
    check("private only: games inserted by day into Roblox's own order (Alpha played 25 days ago, Beta 15), no recent-visited request", JSON.stringify(await contOrder()) === JSON.stringify(["Obby Lab", "Test Place", "Alpha", "Beta", "Gamma"]) && landingCalls === 1 && univCalls === 2 && JSON.stringify(univIds) === "[99,7001,8801,2,8800,1]", `${JSON.stringify(await contOrder())} landing=${landingCalls} univ=${univCalls} ids=${JSON.stringify(univIds)}`); // without Roblox's list Alpha (1) is asked about too: one other lookup
    await setSettings({ "home.continueAccurate": false, "home.continuePrivate": false });
    await page.waitForFunction(() => document.querySelectorAll("#cont-row [data-rx-cont]").length === 0, null, { timeout: 5000 });
    await landed();
    check("both off: the row is exactly as Roblox drew it", JSON.stringify(await contOrder()) === JSON.stringify(["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]) && (await page.locator("#cont-row [style*=order], #cont-row [data-rx-cont-off]").count()) === 0);
    await setSettings({ "home.continueAccurate": true, "home.continuePrivate": true });
    await page.waitForFunction(() => document.querySelectorAll("#cont-row [data-rx-cont]").length === 3, null, { timeout: 5000 });
    await landed();
    check("on again: same result, no new requests (cached)", landingCalls === 1 && univCalls === 2 && JSON.stringify(await contOrder()) === JSON.stringify(["Gamma", "Obby Lab", "Test Place", "Alpha", "Sevens <b>x</b>"]), `landing=${landingCalls} univ=${univCalls}`);
  });

  await step("Quick privacy", async () => {
    // ── Quick privacy: OFF by default; ON = mock only, click + confirm ──
    await page.evaluate(() => document.querySelector(".react-friends-carousel-container").scrollIntoView()); // our lines start only near the friends row
    await setSettings({ "home.privacy": true });
    await page.waitForSelector("[data-rx=privacy]", { timeout: 5000 });
    await page.waitForTimeout(500);
    check("privacy on: no settings request and no POST until a button is clicked", settingsGet === 0 && posts.length === 0);
    // both buttons, their menu, the kit's confirm window and what it says afterwards. Every opening reads the settings again
    const priv = page.locator("[data-rx=privacy]"), ask = page.getByRole("alertdialog"), menu = page.getByRole("menu"), pick = (name) => menu.getByRole("menuitemcheckbox", { name, exact: true });
    const openPriv = async (name) => { const b = priv.getByRole("button", { name }); await whole(b); await b.click(); await menu.waitFor({ timeout: 5000 }); await whole(menu); };
    const choose = async (name) => { await pick(name).click(); await ask.waitFor({ timeout: 5000 }); await whole(ask); };
    const answer = async (name) => { await ask.getByRole("button", { name, exact: true }).click(); await ask.waitFor({ state: "detached", timeout: 5000 }); };
    const said = async () => (await ask.innerText()).replace(/\s+/g, " ");
    await openPriv(/^Who can join me/);
    check("opening a button reads the settings once (GET)", settingsGet === 1 && posts.length === 0, `get=${settingsGet}`);
    const joinOpts = await menu.getByRole("menuitemcheckbox").evaluateAll((bs) => bs.map((b) => [b.textContent, b.getAttribute("aria-checked")]));
    check("current option marked, and only that one", joinOpts.length > 1 && joinOpts.every(([t, on]) => (on === "true") === (t === "Friends")), JSON.stringify(joinOpts));
    await pick("Friends").click(); await menu.waitFor({ state: "detached", timeout: 5000 }); await page.waitForTimeout(400);
    check("choosing the current option asks and sends nothing", (await ask.count()) === 0 && posts.length === 0);
    await openPriv(/^Who can join me/);
    await choose("No one");
    const conf = await said();
    check("confirm box lists the exact change; still no POST", /Who can join me in games: Friends . No one/.test(conf) && posts.length === 0, conf);
    await page.screenshot({ path: path.join(OUT, "home-privacy-confirm.png") });
    await answer("Cancel");
    await page.waitForTimeout(300);
    check("Cancel sends nothing", posts.length === 0 && (await ask.count()) === 0);
    await openPriv(/^Who can join me/);
    await choose("No one"); await answer("Change");
    await page.getByText(/^Saved\. Who can join me in games: No one/).waitFor({ timeout: 5000 });
    check("confirm sends exactly one POST with only that field", posts.length === 1 && JSON.stringify(posts[0].b) === '{"whoCanJoinMeInExperiences":"NoOne"}', JSON.stringify(posts));
    check("button label shows the new value", (await priv.getByRole("button", { name: "Who can join me: No one", exact: true }).count()) === 1);
    // cascade: join is "No one"; narrow online from Everyone to Friends: join already narrower => no extra change. Reset join wider to test cascade.
    joinNow = "All"; posts.length = 0;
    await openPriv(/^Who sees me online/);
    await choose("Friends");
    const conf2 = await said();
    check("narrowing online below join lists BOTH changes", /Who can join me in games: Everyone . Friends/.test(conf2) && /Who can see my online status: Everyone . Friends/.test(conf2) && posts.length === 0, conf2);
    failPost = true;
    await answer("Change");
    const refused = page.getByText(/^Not changed: Who can join me in games/); await refused.waitFor({ timeout: 5000 });
    check("a refused change shows an error, join sent first, and nothing after the refusal", posts.length === 1 && "whoCanJoinMeInExperiences" in posts[0].b && /Check your privacy settings on Roblox/.test(await refused.innerText()), JSON.stringify(posts));
    const shut = page.getByRole("alert").filter({ hasText: "Not changed" }).getByRole("button", { name: "Close message" }); await whole(shut); await shut.click(); // bad news stays until someone closes it
    await refused.waitFor({ state: "detached", timeout: 5000 });
    failPost = false; posts.length = 0;
    await openPriv(/^Who sees me online/); // a fresh GET
    await choose("Friends"); await answer("Change");
    await page.getByText(/^Saved\. .*Who can see my online status: Friends/).waitFor({ timeout: 5000 });
    check("cascade applied in order: join first, then online", posts.length === 2 && "whoCanJoinMeInExperiences" in posts[0].b && "whoCanSeeMyOnlineStatus" in posts[1].b, JSON.stringify(posts));
  });

  await step("an old install", async () => {
    // ── an old install: UNSCOPED playtime/pins from before the account switcher go to the signed-in account once, the strip shows them ──
    await sw.evaluate(async ([m, dkey]) => {
      const all = await chrome.storage.local.get(null);
      await chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith("rx.pt.") || k.startsWith("rx.us.mig.pt")));
      await chrome.storage.local.set({ [m]: { [dkey]: { 99: 33 } } });
    }, [`rx.pt.m.${key(d).slice(0, 7)}`, key(d)]);
    await setSettings({ "home.playtime": false }); await page.waitForFunction(() => !document.querySelector("[data-rx=playtime]"));
    await setSettings({ "home.playtime": true });
    await page.waitForTimeout(600);
    check("before the first check of who is signed in, nobody's old minutes are shown", (await page.locator("[data-rx=playtime]").count()) === 0);
    // The minutes are moved by the once-a-minute check, not by this page. Its own test door, with a stand-in for Roblox: user 10, not in a game
    await setSettings({ "playtime.track": true });
    const tick = await sw.evaluate(() => self.__rxPlaytime.runTick({ fetch: async (url) => new Response(JSON.stringify(/\/authenticated/.test(String(url)) ? { id: 10 } : { userPresences: [{ userId: 10, userPresenceType: 0 }] })) }));
    await setSettings({ "playtime.track": false });
    await page.waitForSelector("[data-rx=playtime]", { timeout: 5000 }).catch(() => {});
    const ptOld = `${tick}: ${(await page.locator("[data-rx=playtime]").count()) ? await strip() : "no strip"}`;
    const migrated = await sw.evaluate(async (m) => { const g = await chrome.storage.local.get(null); return { mine: g[m + "@10"], unscoped: m in g, marker: g["rx.us.mig.pt"] }; }, `rx.pt.m.${key(d).slice(0, 7)}`);
    check("legacy unscoped playtime: shown for the signed-in account, moved to key@10, marker set", /Today 33m/.test(ptOld) && migrated.mine?.[key(d)]?.[99] === 33 && !migrated.unscoped && migrated.marker?.to === 10, ptOld + " " + JSON.stringify(migrated));
  });

  await step("no tracking data", async () => {
    // ── no tracking data: strip hidden ──
    await sw.evaluate(async () => { const all = await chrome.storage.local.get(null); await chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith("rx.pt."))); });
    await setSettings({ "home.playtime": false }); await page.waitForFunction(() => !document.querySelector("[data-rx=playtime]"));
    await setSettings({ "home.playtime": true }); await page.waitForTimeout(600);
    check("no playtime data: strip stays hidden", (await page.locator("[data-rx=playtime]").count()) === 0);
  });

  await step("Tile hover buttons", async () => {
    // ── Tile hover buttons (default ON) own Play on tiles with a picture: quick play shows nothing there (one Play per tile; e2e-tiles.mjs has the rest) ──
    {
      // "Beta" is Roblox's second tile: without the private games it is back in the row
      await setSettings({ "home.continuePrivate": false });
      await page.locator("#cont-row .ci:not([data-rx-cont])").nth(1).waitFor({ state: "visible", timeout: 5000 }); await landed();
      const t = page.locator("#cont-row .ci").nth(1); await t.scrollIntoViewIfNeeded(); await t.hover();
      await page.waitForSelector("#cont-row .rx-tb .rx-tb-play", { state: "visible", timeout: 8000 });
      check("tile buttons on: the overlay's Play shows and quick play adds no button", (await page.locator(".rx-qp").count()) === 0);
      await page.mouse.move(2, 2);
      await setSettings({ "discover.tileButtons": false }); // quick play below runs where the overlay is not shown
      await page.waitForFunction(() => !document.querySelector(".rx-tb"), null, { timeout: 5000 });
    }
  });
  await step("Quick play", async () => {
    // ── Quick play: a Play button under the title of the hovered card (default ON, setting discover.quickPlay) ──
    await page.evaluate(captureLaunches("__qpLaunch")); // stands in for the protocol prompt
    await page.evaluate(() => { window.__qpLink = 0;
      document.querySelectorAll("a.sdui-game-tile-primary").forEach((a) => a.addEventListener("click", (e) => { window.__qpLink++; e.preventDefault(); })); }); // a card-link navigation would land here
    await setSettings({ "discover.quickPlay": false });
    await page.waitForSelector(".rx-qp", { state: "detached", timeout: 3000 });
    await setSettings({ "discover.quickPlay": true });
    const qpTile = page.locator("#cont-row .ci").nth(1);
    await qpTile.scrollIntoViewIfNeeded();
    check("Quick play: no button before any hover (rows look like Roblox's)", (await page.locator(".rx-qp").count()) === 0);
    await qpTile.hover();
    await page.waitForSelector("#cont-row .rx-qp", { state: "visible", timeout: 5000 });
    await page.waitForFunction(() => document.querySelector("#cont-row .rx-qp")?.style.width, null, { timeout: 5000 }); // it gets its place one frame later
    const qp = await qpTile.evaluate((c) => { const b = c.querySelector(".rx-qp").getBoundingClientRect(), t = c.querySelector(".text-title-medium").getBoundingClientRect(), n = document.querySelectorAll(".rx-qp").length; return { n, own: c.querySelectorAll(".rx-qp").length, under: b.top >= t.bottom - 1, w: Math.round((c.querySelector(".rx-qpl")?.getBoundingClientRect().right ?? b.right) - b.left), cw: Math.round(c.getBoundingClientRect().width), text: c.querySelector(".rx-qp").textContent }; });
    check("Quick play: hover shows ONE Play button, with the private servers' lock as wide as the card, under the title", qp.n === 1 && qp.own === 1 && qp.under && qp.w === qp.cw && qp.text === "Play", JSON.stringify(qp));
    await page.screenshot({ path: path.join(OUT, "home-quickplay.png") });
    await page.mouse.move(2, 2);
    check("Quick play: pointer leaves the card -> button hidden again", !(await page.locator("#cont-row .rx-qp").isVisible()));
    await qpTile.hover();
    const urlBefore = page.url();
    await page.locator("#cont-row .rx-qp").click();
    await page.waitForFunction(() => window.__qpLaunch.length >= 1, null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
    const qpRes = await page.evaluate(() => ({ launch: window.__qpLaunch, link: window.__qpLink }));
    check("Quick play: click = exactly one roblox-player: launch (RequestGame, place 200, fresh ticket), no card-link navigation", qpRes.launch.length === 1 && isLaunch(qpRes.launch[0], { request: "RequestGame", placeId: "200" }) && qpRes.link === 0 && page.url() === urlBefore, JSON.stringify(qpRes).replace(TICKET, "<ticket>"));
    await page.evaluate(() => document.querySelector("#cont-row .rx-qp").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))); // a script-made click is not a real click
    check("Quick play: script-made clicks do nothing", (await page.evaluate(() => window.__qpLaunch.length)) === 1);
    await setSettings({ "discover.quickPlay": false });
    await page.waitForFunction(() => !document.querySelector(".rx-qp"), null, { timeout: 5000 });
    await page.locator("#cont-row .ci").nth(2).hover(); await page.waitForTimeout(300);
    check("Quick play: setting off -> button removed and none added on hover", (await page.locator(".rx-qp").count()) === 0);
    await setSettings({ "discover.quickPlay": true, "discover.tileButtons": true });
    await page.mouse.move(2, 2);
  });

  await step("second tab", async () => {
    // ── second tab: Roblox's recently-visited call fails; later nobody is in a subplace ──
    await setSettings({ "home.continuePrivate": false }); landingBad = true;
    const p2 = await ctx.newPage(); const errs2 = []; p2.on("pageerror", (e) => errs2.push(e.message));
    await p2.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" });
    await p2.waitForSelector(".continue-section h2", { timeout: 15000 });
    await p2.evaluate(() => document.querySelector(".continue-section h2").scrollIntoView());
    await p2.waitForTimeout(1200);
    const landingBefore = landingCalls;
    check("recently-visited fails (500): the row stays as Roblox drew it, nothing built, no page error", landingBefore >= 2 && JSON.stringify(await p2.$$eval("#cont-row .ci", (cs) => cs.map((c) => c.querySelector(".text-title-medium").textContent))) === JSON.stringify(["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]) && (await p2.locator("#cont-row [data-rx-cont], #cont-row [style*=order], #cont-row [data-rx-cont-off]").count()) === 0 && errs2.length === 0, `landing=${landingBefore} ${errs2.join("|")}`);
    rootOnly = true; landingBad = false;
    const placesBefore = placeCalls;
    await p2.reload({ waitUntil: "domcontentloaded" });
    await p2.waitForSelector(".friends-carousel-tile", { timeout: 15000 });
    await p2.evaluate(() => document.querySelector(".react-friends-carousel-container").scrollIntoView());
    await p2.waitForSelector(".rx-home-meta .rx-hm-status", { timeout: 8000 });
    const st2 = await p2.$$eval(".rx-home-meta .rx-hm-status", (n) => n.map((x) => x.textContent).filter((t) => /^Playing/.test(t)));
    check("nobody in a subplace: no place-name request at all, plain status text, no sub line", placeCalls === placesBefore && st2.length === 4 && st2.every((t) => !t.includes("\u00b7")) && (await p2.locator(".rx-hm-sub").count()) === 0, `places ${placesBefore}->${placeCalls} ${JSON.stringify(st2)}`);
    await p2.close();
    await setSettings({ "home.continuePrivate": true });
  });

  await step("switching everything off removes all of it", async () => {
    // ── switching everything off removes all of it ──
    await setSettings({ "home.usernames": false, "home.status": false, "home.pins": false, "friends.categorize": false, "home.privacy": false, "home.playtime": false, "home.continueAccurate": false, "home.continuePrivate": false });
    await page.waitForFunction(() => !document.getElementById("rx-home"), null, { timeout: 5000 });
    await landed();
    check("all off: panel, labels, pin buttons, classes gone", (await page.locator(".rx-home-meta,.rx-pin,.rx-hm-title,.rx-hm-best,[data-rx-tile],[data-rx-status],[data-rx-cont],[data-rx-cont-off]").count()) === 0 && (await page.evaluate(() => [...document.querySelectorAll("[style]")].every((e) => !e.style.order))));

    check("only mocked requests were made (nothing real reached)", unexpected.length === 0, unexpected.slice(0, 3).join(" | "));
    check("no page errors", errs.length === 0, errs.join(" | "));
  });
} catch (e) { console.log("FAIL  crashed:", e.message); results.push(false); }
await ctx.close();
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
