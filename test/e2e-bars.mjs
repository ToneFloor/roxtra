// RoGold ports: sidebar modes (tiny / menu-button toggle / closed / pinned / hide Plus), age group + voice-ban notice, game card size +
// lock scroll (the look area), and the Home extras (home-friends: Games you develop + Edit in Studio, friends order, pinned
// row, wheel, title, width). On a BIG mocked logged-in Home: Roblox's real left-menu markup and the CSS that reserves its width
// (Navigation bundle + stylesheet, read 2026-12-19), 150 friends and 300+ game tiles. Every roblox.com request except the stand-in page
// and the mocked APIs is aborted and counted.
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, deepPages, overColour, parts, press, soon } from "./look/page.mjs";
import path from "node:path"; import fs from "node:fs"; 
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-bars-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker", { timeout: 60_000 });
await closeWelcome(ctx); await deepPages(ctx);
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const getSettings = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {});
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };

const part = parts(check, ctx);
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
// React stand-ins: the menu button toggles Roblox's drawer state through the root listener; a wheel handler on the root counts.
// It is not passive, like one that turns the wheel sideways: with only passive ones the browser scrolls first and then looks what is under the pointer, which is no longer the row
window.drawerToggles = 0; window.rootWheels = 0;
const nav = document.querySelector(".left-nav");
document.getElementById("navigation-container").addEventListener("click", (e) => { if (e.target.closest(".menu-button")) document.dispatchEvent(new CustomEvent("headerMenuIconClick")); });
document.addEventListener("headerMenuIconClick", () => { window.drawerToggles++; const open = nav.classList.contains("visible"); nav.classList.toggle("visible", !open); nav.classList.toggle("invisible", open); nav.classList.toggle("[transform:translateX(-100%)]", open); });
document.getElementById("wrap").addEventListener("wheel", (e) => { window.rootWheels++; window.lastWheel = e.deltaX + "," + e.deltaY + " on " + e.target.tagName + "#" + e.target.id + "." + e.target.className; }, { passive: false });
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
// the pinned row draws its own tiles, so it asks for these two people's names and pictures
await api(/users\.roblox\.com\/v1\/users$/, (r) => json(r, { data: JSON.parse(r.request().postData()).userIds.map((id) => ({ id, name: `friend${id - 1000}`, displayName: `Friend ${id - 1000}`, hasVerifiedBadge: false })) }));
await api(/thumbnails\.roblox\.com\/v1\/users\/avatar-headshot/, (r) => json(r, { data: [] }));
try {
  // network features of home.ts and the hover peek card off (this is about layout); pins on, like the owner's
  await setSettings({ "home.usernames": false, "home.status": false, "home.privacy": false, "home.playtime": false, "home.continueAccurate": false, "home.continuePrivate": false, "home.playerCounts": false, "friends.revealBanned": false, "home.rows": "1", "peek.enabled": false });
  await sw.evaluate(() => chrome.storage.local.set({ "roxtra.friends.pins@10": [1005, 1009], "rx.us.mig.fr": 1 }));
  const main = await ctx.newPage(), page = main; const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  // by way of about:blank: the same address again would be a reload, and a reload asks for new answers on purpose
  const open = async (page = main) => { await page.goto("about:blank"); await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#sections > [data-rx-hs]", { timeout: 10000 }); await page.waitForTimeout(500); };
  const nav = () => page.evaluate(() => { const n = document.querySelector(".left-nav"), r = n.getBoundingClientRect(), cs = getComputedStyle(n);
    return { w: Math.round(r.width), x: Math.round(r.right), vis: cs.visibility, margin: parseFloat(getComputedStyle(document.querySelector("main.container-main")).marginLeft) }; });
  /** The friends row as a person sees it, left to right: in game, Studio, online, offline = 1 to 4. The profile links in the pinned row above. */
  const friendsNow = () => page.evaluate(() => {
    const vis = [...document.querySelectorAll(".friends-carousel-list-container > *")].filter((w) => w.offsetWidth > 0).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const id = (w) => Number(/users\/(\d+)/.exec(w.querySelector("a").href)[1]);
    const ranks = vis.map((w) => ({ 2: 1, 3: 2, 1: 3, 0: 4 })[[2, 3, 1, 0][id(w) % 4]]);
    const sorted = ranks.every((r, i) => i === 0 || ranks[i - 1] <= r), pinrow = document.getElementById("rx-pinrow");
    const pinIds = pinrow ? [...new Set(rxDeep.all(pinrow).filter((e) => e.matches('a[href*="/users/"]')).map((a) => Number(/users\/(\d+)/.exec(a.href)[1])))] : [];
    const row = pinrow?.getBoundingClientRect(), list = document.querySelector(".friends-carousel-container").getBoundingClientRect();
    return { sorted, n: vis.length, first: ranks.slice(0, 3), pinIds, pinnedInRow: vis.some((w) => [1005, 1009].includes(id(w))), above: !!row && row.height > 0 && row.bottom <= list.top + 1, dupIds: document.querySelectorAll("#friend-tile-button").length };
  });
  const isClean = (c) => !c.bars && !c.lists && !c.vb && !c.age && !c.pin && !c.hiddenFriends && !c.dev && c.w === "1338px" && c.margin === 289;
  const devText = (tab = main) => tab.evaluate(() => rxDeep.text(document.getElementById("rx-dev")));
  const openDev = async (tab = main) => { await press(tab.locator("#rx-dev button").first()); return soon(() => devText(tab), (t) => /Tycoon Test/.test(t), 8000); };
  const saved = (key, want) => soon(async () => (await getSettings())[key], (v) => v === want);
  const blueish = (c) => { const m = c.match(/\d+(\.\d+)?/g)?.map(Number) ?? []; return m.length >= 3 && m[2] > m[0] + 40 && m[2] > m[1] + 20; };

  await part("defaults", async () => {
    // ── defaults: nothing of this loads, nothing is requested ──
    await open();
    const d = await nav();
    check("defaults: Roblox's menu untouched (289 px, page margin 289)", d.w === 289 && d.margin === 289 && d.vis === "visible", JSON.stringify(d));
    check("defaults: no bars CSS, no voice/age request", !(await page.evaluate(() => rxDeep.css().includes("--left-nav-reserved-width"))) && voiceCalls === 0 && ageCalls === 0);
    check("defaults: Games you develop card under the friends row, collapsed, nothing requested", await soon(() => page.evaluate(() => { const c = document.getElementById("rx-dev"); return !!c && c.offsetHeight > 0 && !!c.previousElementSibling?.matches(".friend-carousel-container") && !/My Obby|Tycoon Test/.test(rxDeep.text(c)); })) && gamesCalls === 0);
    check("the card is a Home section Customize Home knows (key develop)", await soon(() => page.$eval("#rx-dev", (e) => e.dataset.rxHs === "develop")));
  });

  await part("tiny", async () => {
    // ── tiny sidebar ──
    await setSettings({ "bar.sidebarTiny": true });
    await page.waitForFunction(() => document.querySelector(".left-nav").getBoundingClientRect().width < 100, null, { timeout: 5000 });
    const t = await nav();
    const tinyLook = await soon(() => page.evaluate(() => { const lis = [...document.querySelectorAll("#left-navigation-container nav>ul>li")];
      const labels = lis.flatMap((li) => [...li.querySelectorAll(":scope>a>span:nth-of-type(2)")]).filter((s) => s.offsetWidth > 0).length;
      const titled = [...document.querySelectorAll("#left-navigation-container nav>ul>li>a[title]")].map((a) => a.title);
      const icons = lis.map((li) => li.querySelector(".nav-ic")).filter(Boolean).map((i) => i.getBoundingClientRect()).filter((r) => r.width > 0);
      const inside = icons.every((r) => r.left >= 0 && r.right <= 73);
      const badge = document.querySelector(".badge").getBoundingClientRect();
      return { labels, titled, inside, badgeIn: badge.right <= 75 && badge.width > 0, name: document.querySelector("#left-navigation-container nav>ul>li:first-child>a>div").offsetWidth };
    }), (l) => l.titled.length === 10);
    check("tiny: 73 px menu, the page takes the width back", t.w === 73 && t.margin === 73, JSON.stringify(t));
    check("tiny: labels and name hidden, icons and badges inside the column, each link has its name as a tooltip", tinyLook.labels === 0 && tinyLook.name === 0 && tinyLook.inside && tinyLook.badgeIn && JSON.stringify(tinyLook.titled) === JSON.stringify(["Builder Bob", "Home", "Profile", "Roblox Plus", "Messages", "Friends", "Avatar", "Trade", "Communities", "Gift Cards"]), JSON.stringify(tinyLook));
    await page.screenshot({ path: path.join(OUT, "bars-tiny-light.png"), clip: { x: 0, y: 0, width: 640, height: 520 } });
    await setSettings({ "bar.sidebarTiny": false });
    await page.waitForFunction(() => document.querySelector(".left-nav").getBoundingClientRect().width > 280, null, { timeout: 5000 });
    check("tiny off: tooltips we added are gone again", await soon(() => page.evaluate(() => !document.querySelector("#left-navigation-container nav>ul>li>a[title]"))));
  });

  await part("menu button", async () => {
    // ── menu button toggle ──
    await setSettings({ "bar.sidebarToggle": true });
    check("toggle: Roblox's menu button shows on a wide window", await soon(() => page.$eval(".menu-button", (b) => getComputedStyle(b).display !== "none" && b.getAttribute("aria-expanded") === "true")));
    await page.click(".menu-button");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".left-nav")).visibility === "hidden", null, { timeout: 5000 });
    const c1 = await nav();
    check("click: menu closed, the page uses the whole width, the switch is saved", c1.vis === "hidden" && c1.margin === 0 && await saved("bar.sidebarHidden", true) === true, JSON.stringify(c1));
    check("Roblox's own drawer state was not flipped (it would pop open on a narrow window)", await page.evaluate(() => window.drawerToggles === 0));
    check("aria-expanded follows", await page.$eval(".menu-button", (b) => b.getAttribute("aria-expanded") === "false"));
    await page.click(".menu-button");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".left-nav")).visibility === "visible", null, { timeout: 5000 });
    check("click again: menu back", (await nav()).margin === 289 && await saved("bar.sidebarHidden", false) === false);
    await page.setViewportSize({ width: 1000, height: 900 }); await page.waitForTimeout(200);
    await page.click(".menu-button"); await page.waitForTimeout(250);
    check("narrow window: the button is Roblox's drawer again (no ROXTRA switch change)", await page.evaluate(() => window.drawerToggles === 1) && (await getSettings())["bar.sidebarHidden"] === false);
    await page.click(".menu-button"); await page.waitForTimeout(250);
    await setSettings({ "bar.sidebarToggle": false });
  });

  await part("pinned", async () => {
    // ── pinned (narrow window) ──
    await setSettings({ "bar.sidebarPinned": true });
    const p = await soon(nav, (n) => n.vis === "visible" && n.margin === 289);
    check("pinned: open beside the page below 1141 px, page shifted, menu button hidden", p.vis === "visible" && p.margin === 289 && await page.$eval(".menu-button", (b) => getComputedStyle(b).display === "none"), JSON.stringify(p));
    await setSettings({ "bar.sidebarTiny": true });
    check("pinned + tiny: 73 px column on the narrow window", (await soon(nav, (n) => n.margin === 73)).margin === 73);
    await page.screenshot({ path: path.join(OUT, "bars-pinned-tiny-narrow.png") });
    await setSettings({ "bar.sidebarPinned": false, "bar.sidebarTiny": false }); await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(300);
  });

  await part("labels", async () => {
    // ── hide Roblox Plus, age group, voice ban ──
    await setSettings({ "bar.hidePlus": true, "bar.ageGroup": true, "bar.voiceBan": true });
    await page.waitForSelector(".rx-vb", { timeout: 8000 }); await page.waitForSelector(".rx-age", { timeout: 8000 });
    const ui = await soon(() => page.evaluate(() => {
      const plus = [...document.querySelectorAll("#left-navigation-container nav>ul>li")].find((li) => li.querySelector('a[href$="/plus"]'));
      const vb = document.querySelector(".rx-vb"), age = document.querySelector(".rx-age"), chat = document.getElementById("chat-container").getBoundingClientRect();
      const hit = (r) => !(r.right <= chat.left || r.left >= chat.right || r.bottom <= chat.top || r.top >= chat.bottom);
      return { plusHidden: getComputedStyle(plus).display === "none", vb: vb.textContent, vbUnderName: !!vb.closest('a[href="/users/profile"]'), vbColor: getComputedStyle(vb).color,
        age: age.textContent, ageIn: !!age.closest("li.age-bracket-label"), overlap: [vb, age].some((e) => hit(e.getBoundingClientRect())) };
    }), (u) => u.plusHidden);
    check("Roblox Plus row hidden (row and gap)", ui.plusHidden);
    check("voice ban line under the name with its end date", /^Voice banned until /.test(ui.vb) && ui.vbUnderName, JSON.stringify(ui));
    check("age group chip 13+ beside the name on the top bar", ui.age === "13+" && ui.ageIn);
    check("nothing on top of the chat bar", !ui.overlap);
    check("one voice and one age request", voiceCalls === 1 && ageCalls === 1, `${voiceCalls}/${ageCalls}`);
    await open(); await page.waitForSelector(".rx-vb", { timeout: 8000 }); await page.waitForSelector(".rx-age", { timeout: 8000 });
    check("on the next page the answers come from the tab cache (no new requests)", voiceCalls === 1 && ageCalls === 1, `${voiceCalls}/${ageCalls}`);
  });

  await part("game lists", async () => {
    // ── game lists ──
    await setSettings({ "list.cardSize": "compact", "list.lockScroll": true });
    await page.waitForFunction(() => document.querySelectorAll("[data-rx-gl]").length >= 5, null, { timeout: 8000 });
    const gl = await soon(() => page.evaluate(() => ({ rows: document.querySelectorAll("[data-rx-gl]").length, zoom: getComputedStyle(document.querySelector("[data-rx-gl]")).zoom,
      locked: [...document.querySelectorAll("[data-rx-lock]")].map((e) => e.className + ":" + getComputedStyle(e).overflowX), friendsTagged: !!document.querySelector(".friends-carousel-list-container[data-rx-gl]") })), (g) => g.locked.length === 3);
    check("compact: every game row zoomed, the friends row left alone", gl.rows >= 5 && Math.abs(parseFloat(gl.zoom) - 0.82) < 0.01 && !gl.friendsTagged, JSON.stringify(gl));
    check("lock scroll: the sideways scrollers (and only they) are locked", gl.locked.length === 3 && gl.locked.every((l) => l === "row-scroller:hidden"), JSON.stringify(gl.locked));
    const cs = await page.evaluate(() => { const r = document.querySelector(".row-scroller"); r.scrollLeft = 300; return r.scrollLeft; });
    check("locked rows still move by script (Roblox's arrows)", cs > 0, String(cs));
    await page.screenshot({ path: path.join(OUT, "bars-compact.png") });
  });

  await part("games you develop", async () => {
    // ── Home extras ──
    const dev = [...(await openDev()).matchAll(/My Obby|Tycoon Test|[\d.,]+K? visits/g)].map((m) => m[0]);
    // "Edit in Studio" is a button. The browser then asks before it opens Studio, and that question blocks its whole tab: so one tab per press, thrown away after
    const studio = [];
    for (let i = 0; i < 2; i++) {
      const tab = await ctx.newPage(), cdp = await ctx.newCDPSession(tab);
      try {
        await cdp.send("Page.enable"); cdp.on("Page.frameRequestedNavigation", (e) => { if (e.url.startsWith("roblox-studio:")) studio[i] ??= e.url; });
        await open(tab); await openDev(tab); await press(tab.locator("#rx-dev").getByRole("button", { name: /edit/i }).nth(i)); await soon(() => !!studio[i]);
      } catch (e) { studio[i] ??= String(e.message).split("\n")[0]; } finally { await tab.close(); }
    }
    await main.bringToFront();
    check("Games you develop: newest first, with visits", JSON.stringify(dev) === JSON.stringify(["My Obby", "12.3K visits", "Tycoon Test", "12 visits"]), JSON.stringify(dev));
    check("Games you develop: Edit in Studio goes to Studio's EditPlace", JSON.stringify(studio) === JSON.stringify(["roblox-studio:1+launchmode:edit+task:EditPlace+placeId:770+universeId:77", "roblox-studio:1+launchmode:edit+task:EditPlace+placeId:780+universeId:78"]), JSON.stringify(studio));
    await setSettings({ "home.quickEdit": false }); await page.waitForTimeout(300);
  });

  await part("friends row", async () => {
    await setSettings({ "home.friendsOrder": "game,studio,online,offline", "home.pinnedRow": true, "home.friendsWheel": true, "home.hideTitle": true, "home.width": "wide" });
    const fr = await soon(friendsNow, (f) => f.sorted && f.first[0] === 1 && f.pinIds.length === 2 && !f.pinnedInRow, 8000);
    check("friends ordered: in game, Studio, online, offline", fr.sorted && fr.first[0] === 1, JSON.stringify(fr));
    check("pinned friends in their own row above, gone from the row below, no duplicate ids", JSON.stringify(fr.pinIds) === "[1005,1009]" && !fr.pinnedInRow && fr.above && fr.dupIds === FRIENDS, JSON.stringify(fr));
  });

  await part("wheel", async () => {
    const overflow = () => page.$eval(".friends-carousel-list-container", (l) => getComputedStyle(l).overflowX);
    await soon(overflow, (v) => v === "auto"); // the wheel feature is a file of its own: its style and its listener come together, maybe after the pinned row
    const list = await page.locator(".friends-carousel-container").boundingBox(), wheels = () => page.evaluate(() => window.rootWheels);
    await page.mouse.move(list.x + 200, list.y + list.height / 2);
    const w0 = await wheels(); await page.mouse.wheel(0, 120); const scrolled = await soon(() => page.evaluate(() => scrollY)); await page.waitForTimeout(800); // the browser keeps one wheel target for half a second
    const w1 = await wheels(), reached = w1 > w0 ? await page.evaluate(() => window.lastWheel) : ""; await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(100);
    await page.mouse.wheel(120, 0); const w2 = await soon(wheels, (n) => n > w1);
    const wheel = { vertical: w1 - w0, sideways: w2 - w1, scrolled, scroll: await overflow(), reached };
    check("wheel over friends: a vertical wheel never reaches the row's handlers (page scrolls), sideways still does; scrollbar on", wheel.vertical === 0 && wheel.scrolled > 0 && wheel.sideways === 1 && wheel.scroll === "auto", JSON.stringify(wheel));
  });

  await part("title and width", async () => {
    const hw = await soon(() => page.evaluate(() => ({ h1: getComputedStyle(document.querySelector("#HomeContainer h1")).display, max: getComputedStyle(document.querySelector(".content")).maxWidth })), (h) => h.h1 === "none" && h.max === "1600px");
    check("Home heading hidden, Home width 1600 px", hw.h1 === "none" && hw.max === "1600px", JSON.stringify(hw));
    await page.screenshot({ path: path.join(OUT, "bars-home-light.png") });
  });

  await part("unpin", async () => {
    // unpin from the separate row
    await page.locator('#rx-pinrow a[href*="/users/1005/"]').first().hover(); // the pin shows on the tile under the pointer
    await press(page.locator("#rx-pinrow").getByRole("button", { name: /pin/i }).first());
    const pinsNow = await soon(() => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.friends.pins@10"))["roxtra.friends.pins@10"]), (p) => p?.length === 1);
    const left = (await soon(friendsNow, (f) => f.pinIds.length === 1)).pinIds;
    check("the pin in the pinned row unpins (same per-account store)", JSON.stringify(pinsNow) === "[1009]" && JSON.stringify(left) === "[1009]", JSON.stringify({ pinsNow, left }));
  });

  await part("redraws", async () => {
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
    const ourCss = await page.evaluate(() => rxDeep.css());
    check("no :has() in our styles on Home", !!ourCss && !ourCss.includes(":has("), ourCss.match(/[^\n{}]*:has\([^\n{]*/)?.[0] ?? "");
    const after = await soon(friendsNow, (f) => f.sorted && f.first[0] === 1, 3000);
    check("the friends order survives Roblox redrawing the row", after.sorted && after.first[0] === 1 && after.n >= FRIENDS - 2, JSON.stringify(after));
  });

  await part("dark theme", async () => {
    // ── dark theme ──
    theme = "dark"; await setSettings({ "bar.sidebarTiny": true, "home.quickEdit": true }); await open();
    await page.waitForSelector(".rx-vb", { timeout: 8000, state: "attached" }); await page.waitForSelector(".rx-age", { timeout: 8000 }); await openDev(); await page.waitForTimeout(400);
    const look = await page.evaluate(() => { const host = document.getElementById("rx-dev"), all = [document.querySelector(".rx-age"), host, ...rxDeep.all(host)].filter((e) => e.getClientRects().length);
      const cols = all.flatMap((e) => { const c = getComputedStyle(e); return [c.color, c.backgroundColor, c.borderTopColor]; });
      const panel = all.find((e) => e.offsetWidth >= host.offsetWidth / 2 && !/^rgba\(.*, 0\)$/.test(getComputedStyle(e).backgroundColor)); // the card itself, inside its shadow root
      return { n: all.length, cols: [...new Set(cols)], page: getComputedStyle(document.body).backgroundColor, panel: panel ? getComputedStyle(panel).backgroundColor : "" }; });
    look.blue = look.cols.filter((c) => blueish(overColour(c, look.page)));
    check("dark theme: theme tokens, no blue/purple", look.blue.length === 0 && look.n > 5 && look.panel !== "", JSON.stringify(look));
    await page.screenshot({ path: path.join(OUT, "bars-home-dark.png") });
  });

  await part("all off", async () => {
    // ── everything off again: Roblox untouched ──
    await setSettings({ "bar.sidebarTiny": false, "bar.hidePlus": false, "bar.ageGroup": false, "bar.voiceBan": false, "list.cardSize": "", "list.lockScroll": false, "home.friendsOrder": "", "home.pinnedRow": false, "home.friendsWheel": false, "home.hideTitle": false, "home.width": "", "home.develop": false });
    const clean = await soon(() => page.evaluate(() => { const css = rxDeep.css(); return { bars: css.includes("--left-nav-reserved-width"), lists: /data-rx-(gl|lock)/.test(css), vb: !!document.querySelector(".rx-vb"), age: !!document.querySelector(".rx-age"),
      pin: !!document.getElementById("rx-pinrow"), hiddenFriends: [...document.querySelectorAll(".friends-carousel-list-container > *")].filter((w) => !w.offsetWidth).length, dev: !!document.getElementById("rx-dev"), w: getComputedStyle(document.querySelector(".content")).maxWidth, margin: parseFloat(getComputedStyle(document.querySelector("main")).marginLeft) }; }), isClean);
    check("all off: no CSS left, no chips, no pinned row, card gone, every friend back in the row, Roblox's width and menu back", isClean(clean), JSON.stringify(clean));
  });

  check("no page errors", errs.length === 0, errs.join("|"));
  const stray = unexpected.filter((u) => !/games\.roblox\.com\/v1\/games\?universeIds=/.test(u));
  check("no other Roblox request was attempted", stray.length === 0, [...new Set(stray)].slice(0, 12).join(" "));
} catch (e) { console.log("FAIL  exception", e); results.push(false); }
await ctx.close();
const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
