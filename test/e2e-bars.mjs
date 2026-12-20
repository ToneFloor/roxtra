// RoGold ports: sidebar modes (tiny / menu-button toggle / closed / pinned / hide Plus), age group + voice-ban notice, game card size +
// lock scroll (content/bars.ts), and the Home extras (content/homePlus.ts: Games you develop + Edit in Studio, friends order, pinned
// row, wheel, title, width). On a BIG mocked logged-in Home: Roblox's real left-menu markup and the CSS that reserves its width
// (Navigation bundle + stylesheet, read 2026-12-19), 150 friends and 300+ game tiles. Every roblox.com request except the stand-in page
// and the mocked APIs is aborted and counted.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-bars-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const getSettings = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {});
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };

const FRIENDS = 150, FEED = 300;
const KINDS = [2, 3, 1, 0]; // presence type by id % 4: in game, Studio, online, offline
const friend = (i) => `<div><div class="friends-carousel-tile"><div><button id="friend-tile-button" class="options-dropdown" type="button"><div class="flex flex-col"><div class="avatar avatar-card-fullbody" data-testid="avatar-card-container"><a class="avatar-card-link" href="https://www.roblox.com/users/${1000 + i}/profile"><span class="thumbnail-2d-container avatar-card-image"><img alt=""></span></a><div class="avatar-status"></div></div><a data-testid="friends-carousel-tile-labels" href="https://www.roblox.com/users/${1000 + i}/profile"><div class="text-title-small"><span class="text-truncate-end">Friend ${i}</span></div></a></div></button></div></div></div>`;
const gtile = (i) => `<div id="collection-carousel-item"><div class="height-full"><div class="sdui-game-tile sdui-game-tile-wrapper"><a class="sdui-game-tile-primary" href="https://www.roblox.com/games/${5000 + i}/G?placeId=${5000 + i}&universeId=${9000 + i}"><div data-testid="sdui-tile-image-container"><span class="thumbnail-2d-container"><img alt=""></span></div><div data-sdui-text="true" class="text-title-medium">Game ${i}</div></a><div class="sdui-game-tile-footer-row"><div data-testid="tile-footer-left"><span data-sdui-text="true">9${i % 10}%</span></div></div></div></div></div>`;
const tiles = (from, n) => Array.from({ length: n }, (_, i) => gtile(from + i)).join("");
const sort = (name, label, from) => `<div class="game-sort-carousel-wrapper"><div data-testid="section-header"><a href="https://www.roblox.com/charts/v2/${name}?page=homePage" aria-label="${label}" data-testid="section-header-title-subtitle-container"><span class="section-title">${label}</span></a></div><div class="row-scroller">${tiles(from, 14)}</div></div>`;
const grid = (label, from, n) => `<div data-testid="home-page-game-grid"><h2 class="section-title">${label}</h2><div class="grid">${tiles(from, n)}</div></div>`;
// Roblox's left menu (Navigation bundle: To/I3/I4/Tr/Ti components), class names as shipped
const IQ = "content-emphasis text-title-large flex items-center gap-small padding-left-xsmall padding-right-xxsmall radius-medium relative clip group/interactable";
const link = (href, ic, text, badge = "") => `<li><a href="${href}" class="${IQ}"><div role="presentation" class="absolute inset-[0]"></div><span class="size-1000 grow-0 shrink-0 basis-auto flex justify-center items-center"><span class="nav-ic">${ic}</span></span><span class="min-width-0 text-truncate-end text-no-wrap">${text}</span>${badge ? `<span class="fill basis-auto padding-x-small flex justify-end items-center"><span class="badge">${badge}</span></span>` : ""}</a></li>`;
const MENU = `<li class="flex justify-between items-center gap-medium padding-bottom-xsmall"><a href="/users/profile" class="flex items-center gap-medium min-width-0"><span class="radius-circle clip size-1800"><img alt="" style="width:40px;height:40px;border-radius:50%;background:#9aa"></span><div class="flex flex-col justify-center gap-xsmall min-width-0"><span class="flex flex-col min-width-0"><span class="content-emphasis text-title-medium text-truncate-end text-no-wrap">Builder Bob</span><span class="content-default text-body-medium text-truncate-end text-no-wrap">@bob_builds</span></span></div></a><button type="button" class="switch" aria-label="Switch account">⇄</button></li>`
  + link("https://www.roblox.com/home", "⌂", "Home") + link("https://www.roblox.com/users/profile", "☺", "Profile") + link("https://www.roblox.com/plus", "+", "Roblox Plus")
  + link("https://www.roblox.com/my/messages/#!/inbox", "✉", "Messages", "3") + link("https://www.roblox.com/users/friends", "☻", "Friends") + link("https://www.roblox.com/my/avatar", "♙", "Avatar")
  + link("https://www.roblox.com/trades", "⇆", "Trade", "12") + link("https://www.roblox.com/communities", "☷", "Communities") + link("https://www.roblox.com/giftcards-us", "▭", "Gift Cards")
  + `<li><a href="https://www.roblox.com/giftsplosion" class="flex"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Giftsplosion" class="width-full radius-medium" style="height:60px;background:#c33"></a></li>`;
const HOME = (theme) => `<!doctype html><html><head><meta charset="utf-8"><title>Home (mock)</title>
<meta name="user-data" data-userid="10" data-name="bob_builds" data-displayname="Builder Bob">
<style>body{margin:0;font:14px/1.4 Arial,sans-serif;background:var(--color-surface-0);color:var(--color-content-default)}
body.light-theme{--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-surface-200:#fff;--color-content-default:#494d5a;--color-content-emphasis:#202227;--color-content-muted:#5d6275;--color-stroke-default:rgba(0,0,0,.12)}
body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#bcbec8;--color-stroke-default:rgba(255,255,255,.14)}
/* Roblox's own rules for the menu (stylesheet + utility classes, 2026-12-19) */
:root{--left-nav-reserved-width:0px}@media (min-width:1141px){.no-gutter-ads.logged-in{--left-nav-reserved-width:289px}}
.no-gutter-ads main.container-main{margin-left:var(--left-nav-reserved-width)}
.left-nav{top:40px;height:calc(100vh - 40px)}.fixed{position:fixed}.left-\\[0\\]{left:0}.\\[z-index\\:1001\\]{z-index:1001}.bg-surface-0{background:var(--color-surface-0)}
.visible{visibility:visible}.invisible{visibility:hidden}.\\[transform\\:translateX\\(-100\\%\\)\\]{transform:translateX(-100%)}
.motion-safe\\:\\[transition-property\\:transform\\2c visibility\\]{transition-property:transform,visibility;transition-duration:100ms}
@media (min-width:1141px){.large\\:visible{visibility:visible}.large\\:\\[transform\\:unset\\]{transform:unset}.rbx-header .rbx-nav-collapse .menu-button{display:none}}
.width-\\[289px\\]{width:289px}.width-\\[288px\\]{width:288px}.height-full{height:100%}.scroll-y{overflow-y:auto}.padding-x-large{padding-left:24px;padding-right:24px}.padding-y-medium{padding-top:12px;padding-bottom:12px}
.flex{display:flex}.flex-col{flex-direction:column}.items-center{align-items:center}.gap-small{gap:8px}.gap-medium{gap:12px}.min-width-0{min-width:0}.justify-between{justify-content:space-between}
.size-1000{width:40px;height:40px}.text-truncate-end{overflow:hidden;text-overflow:ellipsis}.text-no-wrap{white-space:nowrap}.relative{position:relative}.absolute{position:absolute}.fill{flex:1}
nav ul{list-style:none;margin:0;padding:0}nav a{color:var(--color-content-emphasis);text-decoration:none;min-height:40px}.badge{background:#c33;color:#fff;border-radius:9px;padding:0 6px;font-size:11px}
#header{position:fixed;top:0;left:0;right:0;height:40px;z-index:1002;background:var(--color-surface-100);display:flex;align-items:center;gap:8px;padding:0 8px}
.menu-button{display:inline-block;width:32px;height:32px}.rbx-navbar-icon-group{display:flex;list-style:none;margin:0 0 0 auto;padding:0}.age-bracket-label{display:inline-flex;align-items:center;gap:6px}
.container-main{margin-top:40px}.content{max-width:1338px;margin:0 auto;padding:12px}
#chat-container{position:fixed;right:16px;bottom:0;width:260px;height:44px;background:#888;z-index:1060}
.section-title{font-size:20px;font-weight:700;margin:14px 0 8px;display:block}.friends-carousel-container{display:flex;overflow:hidden}.friends-carousel-list-container{display:flex;gap:12px;padding:4px;flex:1}
.friends-carousel-tile{flex:0 0 auto;width:90px;text-align:center}.avatar-card-image img{width:90px;height:90px;border-radius:50%;display:block;background:#ccc}
button.options-dropdown{all:unset;display:block}a{color:inherit;text-decoration:none}
.row-scroller{display:flex;gap:10px;overflow-x:auto}.row-scroller>*{flex:0 0 150px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.sdui-game-tile img{display:block;width:100%;aspect-ratio:1;background:#dfe2e5;border-radius:8px}</style></head>
<body class="rbx-body ${theme}-theme"><div id="wrap" class="wrap no-gutter-ads logged-in">
<div id="navigation-container"><div id="header" class="rbx-header"><div class="rbx-navbar-header"><div id="header-menu-icon" class="rbx-nav-collapse"><button type="button" class="menu-button btn-navigation-nav-menu-md" title="nav menu">≡</button></div></div><b>ROBLOX</b>
<ul class="nav navbar-right rbx-navbar-icon-group"><li class="age-bracket-label text-header"><a class="text-link dynamic-overflow-container" href="https://www.roblox.com/users/10/profile"><span class="avatar avatar-headshot-xs"></span><span class="text-overflow age-bracket-label-username font-caption-header">bob_builds</span></a></li></ul></div>
<div id="left-navigation-container"><div class="left-nav fixed left-[0] [z-index:1001] bg-surface-0 motion-safe:[transition-property:transform,visibility] large:visible large:[transform:unset] invisible [transform:translateX(-100%)]"><div class="flex width-[289px] height-full scroll-y"><div class="width-[288px]"><div class="padding-x-large padding-y-medium flex flex-col"><nav><ul class="flex flex-col gap-small">${MENU}</ul></nav></div></div><div role="separator" style="width:1px;background:var(--color-stroke-default)"></div></div></div></div></div>
<main class="container-main" id="container-main"><div class="content"><div id="HomeContainer"><div class="section"><h1>Home</h1></div><div class="place-list-container"><div class="game-home-page-container"><div id="sections">
<div class="friend-carousel-container"><div><div class="react-friends-carousel-container"><h2 class="section-title">Friends (${FRIENDS})</h2><div class="friends-carousel-container"><div class="friends-carousel-list-container">${Array.from({ length: FRIENDS }, (_, i) => friend(i)).join("")}</div></div></div></div></div>
${grid("Recommended For You", 0, 12)}${sort("Continue", "Continue", 100)}${sort("StandoutGames", "Standout Games", 200)}<div data-testid="home-feed">${grid("Recommended For You", 1000, FEED)}</div>${sort("Favorites", "Favorites", 300)}
</div></div></div></div></div></main></div><div id="chat-container"></div>
<script>
// React stand-ins: the menu button toggles Roblox's drawer state through the root listener; a wheel handler on the root counts
window.drawerToggles = 0; window.rootWheels = 0;
const nav = document.querySelector(".left-nav");
document.getElementById("navigation-container").addEventListener("click", (e) => { if (e.target.closest(".menu-button")) document.dispatchEvent(new CustomEvent("headerMenuIconClick")); });
document.addEventListener("headerMenuIconClick", () => { window.drawerToggles++; const open = nav.classList.contains("visible"); nav.classList.toggle("visible", !open); nav.classList.toggle("invisible", open); nav.classList.toggle("[transform:translateX(-100%)]", open); });
document.getElementById("wrap").addEventListener("wheel", () => { window.rootWheels++; }, { passive: true });
</script></body></html>`;

let theme = "light"; const unexpected = []; let voiceCalls = 0, ageCalls = 0, presenceCalls = 0, gamesCalls = 0;
const json = (r, body) => r.fulfill({ status: 200, headers: cors, body: JSON.stringify(body) });
const api = (re, fn) => ctx.route(re, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : fn(r)));
await ctx.route(/(roblox\.com|rbxcdn\.com)/, (r) => { unexpected.push(r.request().method() + " " + r.request().url()); r.abort(); });
await ctx.route("https://www.roblox.com/home*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME(theme) }));
const END = Math.floor(Date.now() / 1000) + 5 * 86400;
await api("https://voice.roblox.com/v1/settings", (r) => { voiceCalls++; json(r, { isVoiceEnabled: false, isBanned: true, bannedUntil: { Seconds: END } }); });
await api("https://users.roblox.com/v1/users/authenticated/age-bracket", (r) => { ageCalls++; json(r, { ageBracket: 0 }); });
await api("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "bob_builds" }));
await api("https://presence.roblox.com/v1/presence/users", (r) => { presenceCalls++; const ids = JSON.parse(r.request().postData()).userIds; json(r, { userPresences: ids.map((id) => ({ userId: id, userPresenceType: KINDS[id % 4], lastLocation: KINDS[id % 4] === 2 ? "Some Game" : "", placeId: null, rootPlaceId: null, universeId: null, gameId: null, lastOnline: "2026-12-18T10:00:00Z" })) }); });
await api(/games\.roblox\.com\/v2\/users\/10\/games/, (r) => { gamesCalls++; json(r, { data: [{ id: 77, name: "My Obby", rootPlace: { id: 770 }, placeVisits: 12345, updated: "2026-12-10T00:00:00Z" }, { id: 78, name: "Tycoon Test", rootPlace: { id: 780 }, placeVisits: 12, updated: "2026-11-10T00:00:00Z" }] }); });
await api(/thumbnails\.roblox\.com\/v1\/games\/icons/, (r) => json(r, { data: [] }));
try {
  // network features of home.ts and the hover peek card off (this is about layout); pins on, like the owner's
  await setSettings({ "home.usernames": false, "home.status": false, "home.privacy": false, "home.playtime": false, "home.continueAccurate": false, "home.continuePrivate": false, "home.playerCounts": false, "friends.revealBanned": false, "home.rows": "1", "peek.enabled": false });
  await sw.evaluate(() => chrome.storage.local.set({ "roxtra.friends.pins@10": [1005, 1009], "rx.us.mig.fr": 1 }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const open = async () => { await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" }); await page.waitForSelector("[data-rx-ho] > [data-rx-hs]", { timeout: 10000 }); await page.waitForTimeout(500); };
  const nav = () => page.evaluate(() => { const n = document.querySelector(".left-nav"), r = n.getBoundingClientRect(), cs = getComputedStyle(n);
    return { w: Math.round(r.width), x: Math.round(r.right), vis: cs.visibility, margin: parseFloat(getComputedStyle(document.querySelector("main.container-main")).marginLeft) }; });
  const blueish = (c) => { const m = c.match(/\d+(\.\d+)?/g)?.map(Number) ?? []; return m.length >= 3 && m[2] > m[0] + 40 && m[2] > m[1] + 20; };

  // ── defaults: nothing of this loads, nothing is requested ──
  await open();
  const d = await nav();
  check("defaults: Roblox's menu untouched (289 px, page margin 289)", d.w === 289 && d.margin === 289 && d.vis === "visible", JSON.stringify(d));
  check("defaults: no bars CSS, no voice/age request", !(await page.evaluate(() => document.getElementById("rx-bars"))) && voiceCalls === 0 && ageCalls === 0);
  check("defaults: Games you develop card under the friends row, collapsed, nothing requested", await page.evaluate(() => { const c = document.getElementById("rx-dev"); return !!c && c.previousElementSibling?.matches(".friend-carousel-container") && c.querySelector(".rx-co").hidden; }) && gamesCalls === 0);
  check("the card is a Home section Customize Home knows (key develop)", await page.$eval("#rx-dev", (e) => e.dataset.rxHs === "develop"));

  // ── tiny sidebar ──
  await setSettings({ "bar.sidebarTiny": true });
  await page.waitForFunction(() => document.querySelector(".left-nav").getBoundingClientRect().width < 100, null, { timeout: 5000 });
  const t = await nav();
  const tinyLook = await page.evaluate(() => { const lis = [...document.querySelectorAll("#left-navigation-container nav>ul>li")];
    const labels = lis.flatMap((li) => [...li.querySelectorAll(":scope>a>span:nth-of-type(2)")]).filter((s) => s.offsetWidth > 0).length;
    const titled = [...document.querySelectorAll("#left-navigation-container nav>ul>li>a[title]")].map((a) => a.title);
    const icons = lis.map((li) => li.querySelector(".nav-ic")).filter(Boolean).map((i) => i.getBoundingClientRect()).filter((r) => r.width > 0);
    const inside = icons.every((r) => r.left >= 0 && r.right <= 73);
    const badge = document.querySelector(".badge").getBoundingClientRect();
    return { labels, titled, inside, badgeIn: badge.right <= 75 && badge.width > 0, name: document.querySelector("#left-navigation-container nav>ul>li:first-child>a>div").offsetWidth };
  });
  check("tiny: 73 px menu, the page takes the width back", t.w === 73 && t.margin === 73, JSON.stringify(t));
  check("tiny: labels and name hidden, icons and badges inside the column, each link has its name as a tooltip", tinyLook.labels === 0 && tinyLook.name === 0 && tinyLook.inside && tinyLook.badgeIn && JSON.stringify(tinyLook.titled) === JSON.stringify(["Builder Bob", "Home", "Profile", "Roblox Plus", "Messages", "Friends", "Avatar", "Trade", "Communities", "Gift Cards"]), JSON.stringify(tinyLook));
  await page.screenshot({ path: path.join(OUT, "bars-tiny-light.png"), clip: { x: 0, y: 0, width: 640, height: 520 } });
  await setSettings({ "bar.sidebarTiny": false });
  await page.waitForFunction(() => document.querySelector(".left-nav").getBoundingClientRect().width > 280, null, { timeout: 5000 });
  check("tiny off: tooltips we added are gone again", await page.evaluate(() => !document.querySelector("#left-navigation-container [data-rx-title]")));

  // ── menu button toggle ──
  await setSettings({ "bar.sidebarToggle": true }); await page.waitForTimeout(400);
  check("toggle: Roblox's menu button shows on a wide window", await page.$eval(".menu-button", (b) => getComputedStyle(b).display !== "none" && b.getAttribute("aria-expanded") === "true"));
  await page.click(".menu-button");
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".left-nav")).visibility === "hidden", null, { timeout: 5000 });
  const c1 = await nav();
  check("click: menu closed, the page uses the whole width, the switch is saved", c1.vis === "hidden" && c1.margin === 0 && (await getSettings())["bar.sidebarHidden"] === true, JSON.stringify(c1));
  check("Roblox's own drawer state was not flipped (it would pop open on a narrow window)", await page.evaluate(() => window.drawerToggles === 0));
  check("aria-expanded follows", await page.$eval(".menu-button", (b) => b.getAttribute("aria-expanded") === "false"));
  await page.click(".menu-button");
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".left-nav")).visibility === "visible", null, { timeout: 5000 });
  check("click again: menu back", (await nav()).margin === 289 && (await getSettings())["bar.sidebarHidden"] === false);
  await page.setViewportSize({ width: 1000, height: 900 }); await page.waitForTimeout(200);
  await page.click(".menu-button"); await page.waitForTimeout(250);
  check("narrow window: the button is Roblox's drawer again (no ROXTRA switch change)", await page.evaluate(() => window.drawerToggles === 1) && (await getSettings())["bar.sidebarHidden"] === false);
  await page.click(".menu-button"); await page.waitForTimeout(250);
  await setSettings({ "bar.sidebarToggle": false });

  // ── pinned (narrow window) ──
  await setSettings({ "bar.sidebarPinned": true }); await page.waitForTimeout(400);
  const p = await nav();
  check("pinned: open beside the page below 1141 px, page shifted, menu button hidden", p.vis === "visible" && p.margin === 289 && await page.$eval(".menu-button", (b) => getComputedStyle(b).display === "none"), JSON.stringify(p));
  await setSettings({ "bar.sidebarTiny": true }); await page.waitForTimeout(400);
  check("pinned + tiny: 73 px column on the narrow window", (await nav()).margin === 73);
  await page.screenshot({ path: path.join(OUT, "bars-pinned-tiny-narrow.png") });
  await setSettings({ "bar.sidebarPinned": false, "bar.sidebarTiny": false }); await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(300);

  // ── hide Roblox Plus, age group, voice ban ──
  await setSettings({ "bar.hidePlus": true, "bar.ageGroup": true, "bar.voiceBan": true });
  await page.waitForSelector(".rx-vb", { timeout: 8000 }); await page.waitForSelector(".rx-age", { timeout: 8000 });
  const ui = await page.evaluate(() => {
    const plus = [...document.querySelectorAll("#left-navigation-container nav>ul>li")].find((li) => li.querySelector('a[href$="/plus"]'));
    const vb = document.querySelector(".rx-vb"), age = document.querySelector(".rx-age"), chat = document.getElementById("chat-container").getBoundingClientRect();
    const hit = (r) => !(r.right <= chat.left || r.left >= chat.right || r.bottom <= chat.top || r.top >= chat.bottom);
    return { plusHidden: getComputedStyle(plus).display === "none", vb: vb.textContent, vbUnderName: !!vb.closest('a[href="/users/profile"]'), vbColor: getComputedStyle(vb).color,
      age: age.textContent, ageIn: !!age.closest("li.age-bracket-label"), overlap: [vb, age].some((e) => hit(e.getBoundingClientRect())) };
  });
  check("Roblox Plus row hidden (row and gap)", ui.plusHidden);
  check("voice ban line under the name with its end date", /^Voice banned until /.test(ui.vb) && ui.vbUnderName, JSON.stringify(ui));
  check("age group chip 13+ beside the name on the top bar", ui.age === "13+" && ui.ageIn);
  check("nothing on top of the chat bar", !ui.overlap);
  check("one voice and one age request", voiceCalls === 1 && ageCalls === 1, `${voiceCalls}/${ageCalls}`);
  await open(); await page.waitForSelector(".rx-vb", { timeout: 8000 });
  check("after a reload the answers come from the tab cache (no new requests)", voiceCalls === 1 && ageCalls === 1, `${voiceCalls}/${ageCalls}`);

  // ── game lists ──
  await setSettings({ "list.cardSize": "compact", "list.lockScroll": true });
  await page.waitForFunction(() => document.querySelectorAll("[data-rx-gl]").length >= 5, null, { timeout: 8000 });
  const gl = await page.evaluate(() => ({ rows: document.querySelectorAll("[data-rx-gl]").length, zoom: getComputedStyle(document.querySelector("[data-rx-gl]")).zoom,
    locked: [...document.querySelectorAll("[data-rx-lock]")].map((e) => e.className + ":" + getComputedStyle(e).overflowX), friendsTagged: !!document.querySelector(".friends-carousel-list-container[data-rx-gl]") }));
  check("compact: every game row zoomed, the friends row left alone", gl.rows >= 5 && Math.abs(parseFloat(gl.zoom) - 0.82) < 0.01 && !gl.friendsTagged, JSON.stringify(gl));
  check("lock scroll: the sideways scrollers (and only they) are locked", gl.locked.length === 3 && gl.locked.every((l) => l === "row-scroller:hidden"), JSON.stringify(gl.locked));
  const cs = await page.evaluate(() => { const r = document.querySelector(".row-scroller"); r.scrollLeft = 300; return r.scrollLeft; });
  check("locked rows still move by script (Roblox's arrows)", cs > 0, String(cs));
  await page.screenshot({ path: path.join(OUT, "bars-compact.png") });

  // ── Home extras ──
  await page.click("#rx-dev .rx-dv-btn");
  await page.waitForSelector("#rx-dev .rx-dv-edit", { timeout: 8000 });
  const dev = await page.evaluate(() => [...document.querySelectorAll("#rx-dev .rx-dv-g")].map((g) => [g.querySelector(".rx-dv-t").textContent, g.querySelector(".rx-dv-v").textContent, g.querySelector(".rx-dv-edit")?.getAttribute("href")]));
  check("Games you develop: newest first, visits, Edit in Studio links to Studio's EditPlace", JSON.stringify(dev) === JSON.stringify([["My Obby", "12.3K visits", "roblox-studio:1+launchmode:edit+task:EditPlace+placeId:770+universeId:77"], ["Tycoon Test", "12 visits", "roblox-studio:1+launchmode:edit+task:EditPlace+placeId:780+universeId:78"]]), JSON.stringify(dev));
  await setSettings({ "home.quickEdit": false }); await page.waitForTimeout(300);

  await setSettings({ "home.friendsOrder": "game,studio,online,offline", "home.pinnedRow": true, "home.friendsWheel": true, "home.hideTitle": true, "home.width": "wide" });
  await page.waitForSelector("#rx-pinrow .rx-pr-t", { timeout: 8000 });
  await page.waitForFunction(() => document.querySelectorAll(".rx-fo1").length > 10, null, { timeout: 8000 });
  const fr = await page.evaluate(() => {
    const vis = [...document.querySelectorAll(".friends-carousel-list-container > *")].filter((w) => w.offsetWidth > 0).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const id = (w) => Number(/users\/(\d+)/.exec(w.querySelector("a").href)[1]);
    const ranks = vis.map((w) => [2, 3, 1, 0].indexOf([2, 3, 1, 0][id(w) % 4]) >= 0 ? ({ 2: 1, 3: 2, 1: 3, 0: 4 })[[2, 3, 1, 0][id(w) % 4]] : 9);
    const sorted = ranks.every((r, i) => i === 0 || ranks[i - 1] <= r);
    const pinIds = [...document.querySelectorAll("#rx-pinrow .rx-pr-t")].map((t) => Number(t.dataset.rxUid));
    const pinnedInRow = vis.some((w) => [1005, 1009].includes(id(w)));
    const row = document.getElementById("rx-pinrow").getBoundingClientRect(), list = document.querySelector(".friends-carousel-container").getBoundingClientRect();
    return { sorted, first: ranks.slice(0, 3), pinIds, pinnedInRow, above: row.bottom <= list.top + 1, dupIds: document.querySelectorAll("#friend-tile-button").length };
  });
  check("friends ordered: in game, Studio, online, offline", fr.sorted && fr.first[0] === 1, JSON.stringify(fr));
  check("pinned friends in their own row above, gone from the row below, no duplicate ids", JSON.stringify(fr.pinIds) === "[1005,1009]" && !fr.pinnedInRow && fr.above && fr.dupIds === FRIENDS, JSON.stringify(fr));
  const wheel = await page.evaluate(() => { const l = document.querySelector(".friends-carousel-list-container"); const before = window.rootWheels;
    l.dispatchEvent(new WheelEvent("wheel", { deltaY: 120, bubbles: true, cancelable: true })); const v = window.rootWheels - before;
    l.dispatchEvent(new WheelEvent("wheel", { deltaX: 120, bubbles: true, cancelable: true })); return { vertical: v, sideways: window.rootWheels - before - v, scroll: getComputedStyle(l).overflowX }; });
  check("wheel over friends: a vertical wheel never reaches the row's handlers (page scrolls), sideways still does; scrollbar on", wheel.vertical === 0 && wheel.sideways === 1 && wheel.scroll === "auto", JSON.stringify(wheel));
  const hw = await page.evaluate(() => ({ h1: getComputedStyle(document.querySelector("#HomeContainer h1")).display, max: getComputedStyle(document.querySelector(".content")).maxWidth }));
  check("Home heading hidden, Home width 1600 px", hw.h1 === "none" && hw.max === "1600px", JSON.stringify(hw));
  await page.screenshot({ path: path.join(OUT, "bars-home-light.png") });
  // unpin from the separate row
  await page.click("#rx-pinrow .rx-pr-t[data-rx-uid='1005'] .rx-pin", { force: true }).catch(() => {});
  const pinsNow = await sw.evaluate(async () => (await chrome.storage.local.get("roxtra.friends.pins@10"))["roxtra.friends.pins@10"]);
  await page.waitForFunction(() => document.querySelectorAll("#rx-pinrow .rx-pr-t").length === 1, null, { timeout: 5000 }).catch(() => {});
  check("the star in the pinned row unpins (same per-account store)", JSON.stringify(pinsNow) === "[1009]" && await page.evaluate(() => document.querySelectorAll("#rx-pinrow .rx-pr-t").length === 1), JSON.stringify(pinsNow));

  // ── responsiveness with everything on: 150 friends, 300+ tiles, React-like churn ──
  const churn = await page.evaluate(async () => {
    const wrap = document.getElementById("sections"), feed = document.querySelector('[data-testid="home-feed"] .grid'), friends = document.querySelector(".friends-carousel-list-container");
    const t0 = performance.now(); let worst = 0;
    for (let round = 0; round < 10; round++) {
      const a = performance.now();
      const c = wrap.querySelector(".game-sort-carousel-wrapper"); c.replaceWith(c.cloneNode(true));
      for (let i = 0; i < 30; i++) feed.append(feed.firstElementChild.cloneNode(true));
      friends.append(friends.firstElementChild.cloneNode(true)); friends.firstElementChild.remove();
      document.body.offsetHeight;
      worst = Math.max(worst, performance.now() - a);
      await new Promise((r) => setTimeout(r, 30));
    }
    window.scrollTo(0, 3000); await new Promise((r) => setTimeout(r, 400)); window.scrollTo(0, 0);
    return { worst: Math.round(worst), total: Math.round(performance.now() - t0), tiles: document.querySelectorAll(".sdui-game-tile").length, friends: document.querySelectorAll(".friends-carousel-tile").length };
  });
  await page.waitForTimeout(500);
  const rts = []; for (let i = 0; i < 5; i++) { const a = Date.now(); await page.evaluate(() => 1); rts.push(Date.now() - a); }
  check("300+ tiles / 150 friends stay responsive with every option on (style+layout pass < 100 ms, round-trip < 200 ms)", churn.worst < 100 && Math.max(...rts) < 200 && churn.tiles >= 300 && churn.friends >= 150, JSON.stringify({ churn, rts }));
  console.log(`    churn: worst pass ${churn.worst} ms, ${churn.tiles} tiles, ${churn.friends} friends; round-trips ${rts.join("/")} ms`);
  const ourCss = await page.evaluate(() => [...document.querySelectorAll("style#rx-bars,style#rx-lists,style[id^=rx-hp],style#rx-home-order,style#roxtra-global")].map((s) => s.id + ":" + s.textContent).join("\n"));
  check("no :has() in these options' styles (and the section order) on Home", !ourCss.includes(":has("), ourCss.match(/[^\n]*:has\([^\n]*/)?.[0] ?? "");
  check("the friends order survives Roblox redrawing the row", await page.waitForFunction(() => document.querySelector(".friends-carousel-list-container > *:last-child")?.className.includes("rx-fo"), null, { timeout: 3000 }).then(() => true, () => false));

  // ── dark theme ──
  theme = "dark"; await setSettings({ "bar.sidebarTiny": true, "home.quickEdit": true }); await open();
  await page.waitForSelector(".rx-vb", { timeout: 8000, state: "attached" }); await page.click("#rx-dev .rx-dv-btn"); await page.waitForSelector("#rx-dev .rx-dv-edit", { timeout: 8000 }); await page.waitForTimeout(400);
  const look = await page.evaluate((src) => { const blueish = new Function("return " + src)(); const els = [".rx-age", "#rx-dev", "#rx-dev .rx-dv-edit", "#rx-dev .rx-dv-btn"].map((s) => document.querySelector(s));
    const cols = els.flatMap((e) => { const c = getComputedStyle(e); return [c.color, c.backgroundColor, c.borderTopColor]; });
    return { blue: cols.filter(blueish), panel: getComputedStyle(document.getElementById("rx-dev")).backgroundColor }; }, blueish.toString());
  check("dark theme: theme tokens, no blue/purple", look.blue.length === 0 && look.panel !== "rgba(0, 0, 0, 0)", JSON.stringify(look));
  await page.screenshot({ path: path.join(OUT, "bars-home-dark.png") });

  // ── everything off again: Roblox untouched ──
  await setSettings({ "bar.sidebarTiny": false, "bar.hidePlus": false, "bar.ageGroup": false, "bar.voiceBan": false, "list.cardSize": "", "list.lockScroll": false, "home.friendsOrder": "", "home.pinnedRow": false, "home.friendsWheel": false, "home.hideTitle": false, "home.width": "", "home.develop": false });
  await page.waitForTimeout(600);
  const clean = await page.evaluate(() => ({ bars: document.getElementById("rx-bars")?.textContent ?? "", lists: document.getElementById("rx-lists")?.textContent ?? "", vb: !!document.querySelector(".rx-vb"), age: !!document.querySelector(".rx-age"),
    pin: !!document.getElementById("rx-pinrow"), sep: document.querySelectorAll(".rx-pinsep").length, dev: !!document.getElementById("rx-dev"), w: getComputedStyle(document.querySelector(".content")).maxWidth, margin: parseFloat(getComputedStyle(document.querySelector("main")).marginLeft) }));
  check("all off: no CSS left, no chips, no pinned row, card gone, Roblox's width and menu back", !clean.bars && !clean.lists && !clean.vb && !clean.age && !clean.pin && !clean.sep && !clean.dev && clean.w === "1338px" && clean.margin === 289, JSON.stringify(clean));
  check("no page errors", errs.length === 0, errs.join("|"));
  const stray = unexpected.filter((u) => !/games\.roblox\.com\/v1\/games\?universeIds=/.test(u));
  check("no other Roblox request was attempted", stray.length === 0, stray.slice(0, 5).join(" "));
} catch (e) { console.log("FAIL  exception", e); results.push(false); }
await ctx.close();
const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
