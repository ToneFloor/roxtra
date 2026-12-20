// Home section manager + "Customize Home" + sidebar promo, on a BIG mocked logged-in Home (the live 2026-12-17 structure:
// docs/port/specs/live-selectors.md): an inner wrapper under .game-home-page-container holding, in DOM order, the friends row
// (160 friends), ROXTRA's host, the event banner (hero unit), a "Recommended For You" grid, Continue, Standout Games, a long
// "Recommended For You" feed (300 tiles), Favorites and sg-system-feedback. A `:has()` rule over this froze a real tab, so the
// test measures that the page stays responsive while sections and tiles change.
// Everything on roblox.com except the stand-in page is aborted and counted.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-hl-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const getSettings = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {});
const setLayout = (v) => sw.evaluate(async (v) => chrome.storage.local.set({ "roxtra.layout": v }), v);
const getLayout = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.layout"))["roxtra.layout"]);

const FRIENDS = 160, FEED = 300;
const friend = (i) => `<div><div class="friends-carousel-tile"><div><button id="friend-tile-button" class="options-dropdown" type="button"><div class="flex flex-col"><div class="avatar avatar-card-fullbody" data-testid="avatar-card-container"><a class="avatar-card-link" href="https://www.roblox.com/users/${1000 + i}/profile"><span class="thumbnail-2d-container avatar-card-image"><img alt=""></span></a><div class="avatar-status"></div></div><a data-testid="friends-carousel-tile-labels" href="https://www.roblox.com/users/${1000 + i}/profile"><div class="text-title-small"><span class="text-truncate-end">Friend ${i}</span></div></a></div></button></div></div></div>`;
const gtile = (i) => `<div id="collection-carousel-item"><div class="height-full"><div class="sdui-game-tile sdui-game-tile-wrapper"><a class="sdui-game-tile-primary" href="https://www.roblox.com/games/${5000 + i}/G?placeId=${5000 + i}&universeId=${9000 + i}"><div data-testid="sdui-tile-image-container"><span class="thumbnail-2d-container"><img alt=""></span></div><div data-sdui-text="true" class="text-title-medium">Game ${i}</div></a><div class="sdui-game-tile-footer-row"><div data-testid="tile-footer-left"><span class="icon-filled-thumb-up"></span><span data-sdui-text="true">9${i % 10}%</span></div><div data-testid="tile-footer-right"><span class="icon-filled-person-play"></span><span data-sdui-text="true">${i}K</span></div></div></div></div></div>`;
const tiles = (from, n) => Array.from({ length: n }, (_, i) => gtile(from + i)).join("");
const sort = (name, label, from) => `<div class="game-sort-carousel-wrapper"><div class="home-sort-header-container"><div data-testid="section-header"><a href="https://www.roblox.com/charts/v2/${name}?page=homePage" aria-label="${label}" data-testid="section-header-title-subtitle-container"><span class="section-title">${label}</span></a></div></div><div class="grow">${tiles(from, 8)}</div></div>`;
const grid = (label, from, n) => `<div data-testid="home-page-game-grid"><h2 class="section-title">${label}</h2><div class="grid">${tiles(from, n)}</div></div>`;
const NAV = [["/users/profile", "Me"], ["https://www.roblox.com/home", "Home"], ["https://www.roblox.com/users/friends", "Friends"], ["https://www.roblox.com/giftcards-us", "Buy Gift Cards"]]
  .map(([u, t]) => `<li><a class="flex items-center gap-small padding-small radius-medium text-body-medium" href="${u}"><span>${t}</span></a></li>`).join("");
const HOME = (theme) => `<!doctype html><html><head><meta charset="utf-8"><title>Home (mock)</title>
<meta name="user-data" data-userid="10" data-name="bob_builds" data-displayname="Builder Bob">
<style>body{margin:0;font:14px/1.4 Arial,sans-serif;background:var(--color-surface-0);color:var(--color-content-default)}
body.light-theme{--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-surface-200:#fff;--color-content-default:#494d5a;--color-content-emphasis:#202227;--color-content-muted:#5d6275;--color-stroke-default:rgba(0,0,0,.12)}
body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#bcbec8;--color-stroke-default:rgba(255,255,255,.14)}
#header{height:56px;background:var(--color-surface-100)}#left-navigation-container{position:fixed;left:0;top:56px;width:170px}#left-navigation-container ul{display:flex;flex-direction:column;gap:6px;list-style:none;margin:0;padding:8px}
#left-navigation-container img{display:block;height:120px;background:#c33}#HomeContainer{max-width:980px;margin:0 auto;padding:12px 12px 12px 190px}
.section-title{font-size:20px;font-weight:700;margin:14px 0 8px;display:block}.friends-carousel-container{display:flex}.friends-carousel-list-container{display:flex;gap:12px;overflow-x:auto;padding:4px;flex:1}
.friends-carousel-tile{flex:0 0 auto;width:90px;text-align:center}.avatar-card-image img{width:90px;height:90px;border-radius:50%;display:block;background:#ccc}
.flex{display:flex}.flex-col{flex-direction:column}button.options-dropdown{all:unset;display:block}.text-truncate-end{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}a{color:inherit;text-decoration:none}
.grow{display:flex;gap:10px;overflow:hidden}.grid{display:grid;grid-template-columns:repeat(6,1fr);gap:10px}.sdui-game-tile img{display:block;width:100%;aspect-ratio:1;background:#dfe2e5;border-radius:8px}
.sdui-game-tile-footer-row{display:flex;gap:8px;font-size:12px}</style></head>
<body class="rbx-body ${theme}-theme"><div id="header" class="rbx-header"></div>
<div id="left-navigation-container"><div class="left-nav"><div><div><div><nav><ul class="flex flex-col gap-small">${NAV}<li><a href="https://www.roblox.com/giftsplosion" class="flex"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Giftsplosion" class="width-full radius-medium"></a></li></ul></nav></div></div></div></div></div>
<div id="HomeContainer"><div class="section"><h1>Home</h1></div><div class="place-list-container"><div class="game-home-page-container" data-testid="HomePageContainerTestId"><div id="sections">
<div class="friend-carousel-container"><div><div class="react-friends-carousel-container"><h2 class="section-title">Friends (${FRIENDS})</h2><div class="friends-carousel-container"><div class="friends-carousel-list-container">${Array.from({ length: FRIENDS }, (_, i) => friend(i)).join("")}</div></div></div></div></div>
<div class="sdui-feed-item-container"><div><a data-testid="hero-unit" href="#" style="display:block;height:280px;border-radius:12px;background:#7a1f1f;color:#fff;padding:24px;box-sizing:border-box">Giftsplosion</a></div></div>
${grid("Recommended For You", 0, 12)}${sort("Continue", "Continue", 100)}${sort("StandoutGames", "Standout Games", 200)}<div data-testid="home-feed">${grid("Recommended For You", 1000, FEED)}</div>${sort("Favorites", "Favorites", 300)}<sg-system-feedback style="display:block;height:40px"></sg-system-feedback>
</div></div></div></div></body></html>`;

let theme = "light"; const unexpected = [];
await ctx.route(/(roblox\.com|rbxcdn\.com)/, (r) => { unexpected.push(r.request().url()); r.abort(); });
await ctx.route("https://www.roblox.com/home*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME(theme) }));
try {
  // network features off (this is about layout); pins stay on: they add a subtree observer on the friends row, like the real page
  await setSettings({ "home.usernames": false, "home.status": false, "home.privacy": false, "home.playtime": false, "home.continueAccurate": false, "home.continuePrivate": false, "home.playerCounts": false, "friends.revealBanned": false, "home.rows": "1", "home.develop": false }); // Games you develop (key "develop"): test/e2e-bars.mjs
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const open = async () => { await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" }); await page.waitForSelector("[data-rx-ho] > [data-rx-hs]", { timeout: 10000 }); await page.waitForTimeout(400); };
  const label = (e) => e.getAttribute("data-rx-hs") ?? e.tagName.toLowerCase();
  const order = () => page.$$eval("#sections>*", (es) => es.filter((e) => e.offsetHeight > 0).map((e) => [e.getBoundingClientRect().top, e.getAttribute("data-rx-hs") ?? e.tagName.toLowerCase()]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));
  const shown = (sel) => page.$eval(sel, (e) => e.offsetHeight > 0);
  const roundTrip = async () => { const t = Date.now(); await page.evaluate(() => 1); return Date.now() - t; };

  // ── defaults (no saved layout): banner hidden, Continue + Favorites under the friends; sidebar promo hidden ──
  await open();
  const o1 = await order();
  check("defaults: friends, Continue, Favorites, then Roblox's order", o1.slice(0, 3).join() === "friends,sort:continue,sort:favorites" && o1[3] === "text:recommended for you" && o1[4] === "sort:standoutgames", o1.join());
  check("defaults: the event banner is hidden", !(await shown(".sdui-feed-item-container")));
  // the owner keeps the sidebar event card: off by default, then switched on to test the hiding
  check("sidebar promo shown by default", await page.evaluate(() => getComputedStyle(document.querySelector('#left-navigation-container a[class="flex"]')).display !== "none"));
  await setSettings({ "ui.hideSidebarPromo": true }); await page.waitForTimeout(400);
  check("sidebar promo hidden when switched on, the menu links stay", await page.evaluate(() => { const a = document.querySelector('#left-navigation-container a[class="flex"]'); return getComputedStyle(a).display === "none" && [...document.querySelectorAll("#left-navigation-container li > a:not([class=flex])")].every((x) => x.offsetHeight > 0); }));
  check("all 300 feed tiles and 160 friends are on the page", await page.evaluate(() => document.querySelectorAll(".sdui-game-tile").length >= 300 + 12 + 24 && document.querySelectorAll(".friends-carousel-tile").length === 160));
  const ourCss = await page.evaluate(() => [...document.querySelectorAll("style[id^=rx],style[id^=roxtra]")].map((s) => s.id + ":" + s.textContent).join("\n"));
  check("no :has() in any ROXTRA style on Home", !ourCss.includes(":has("), ourCss.match(/[^\n]*:has\([^\n]*/)?.[0] ?? "");

  // ── Customize Home button: next to the title, native-looking, no overlap ──
  await page.waitForSelector("#rx-hl-btn", { timeout: 5000 });
  const btn = await page.evaluate(() => { const b = document.getElementById("rx-hl-btn").getBoundingClientRect(), h = document.querySelector("#HomeContainer h1").getBoundingClientRect();
    return { sameRow: Math.abs((b.top + b.bottom) / 2 - (h.top + h.bottom) / 2) < 12, right: b.left > h.right, h: b.height, inWrap: !!document.getElementById("rx-hl-btn").closest("[data-rx-ho]") }; });
  check("Customize Home sits on the title row, right of it, outside the sections", btn.sameRow && btn.right && btn.h <= 36 && !btn.inWrap, JSON.stringify(btn));
  await page.click("#rx-hl-btn");
  await page.waitForSelector("#rx-lay .rx-hl .rx-row[data-key]", { timeout: 8000 });
  const sel = await page.$eval("#rx-lay .rx-tab[aria-selected=true]", (t) => t.textContent);
  const rows = () => page.$$eval("#rx-lay .rx-hl .rx-row[data-key]", (rs) => rs.map((r) => r.querySelector(".rx-lbl").textContent));
  const r1 = await rows();
  check("the editor opens on its Home tab and lists the real sections by name", sel === "Home" && JSON.stringify(r1) === JSON.stringify(["Friends", "Continue", "Favorites", "Event banner", "Recommended For You", "Standout Games", "Recommended For You (2)"]), sel + " " + JSON.stringify(r1));
  check("the event banner row shows it hidden", await page.$eval('#rx-lay [aria-label="Show Event banner"]', (c) => !c.checked));
  await page.screenshot({ path: path.join(OUT, "homelayout-editor-light.png") });

  // ── arrange: Favorites to the top with the arrows, hide Standout Games ──
  for (let i = 0; i < 2; i++) { await page.click('#rx-lay [aria-label="Move Favorites up"]'); await page.waitForTimeout(150); }
  await page.uncheck('#rx-lay [aria-label="Show Standout Games"]');
  await page.waitForFunction(() => /standoutgames"\]\{display:none/.test(document.getElementById("rx-home-order")?.textContent ?? "") || /standoutgames"\][^{]*\{display:none/.test(document.getElementById("rx-home-order")?.textContent ?? ""), null, { timeout: 5000 });
  const o2 = await order();
  check("Favorites first, Standout Games hidden, the rest kept", o2[0] === "sort:favorites" && o2[1] === "friends" && o2[2] === "sort:continue" && !o2.includes("sort:standoutgames") && o2.includes("text:recommended for you#2"), o2.join());
  const saved = await getLayout();
  check("stored as roxtra.layout home (keys + hidden)", saved?.home?.order?.[0] === "sort:favorites" && saved.home.hidden.includes("sort:standoutgames") && !saved.home.hidden.includes("event"), JSON.stringify(saved?.home));
  check("Roblox's nodes were not moved", await page.evaluate(() => document.querySelector("#sections").firstElementChild.matches(".friend-carousel-container")));

  // drag: Recommended For You (2) onto the Friends row (lands just above it)
  const src = page.locator('#rx-lay .rx-row[data-key="text:recommended for you#2"]'), dst = page.locator('#rx-lay .rx-row[data-key="friends"]');
  await src.dragTo(dst);
  await page.waitForTimeout(300);
  const o3 = await order();
  check("drag a row: the long feed moves above the friends", o3[0] === "sort:favorites" && o3[1] === "text:recommended for you#2" && o3[2] === "friends", o3.join());

  // the banner row writes its own switch
  await page.check('#rx-lay [aria-label="Show Event banner"]');
  await page.waitForFunction(() => document.querySelector(".sdui-feed-item-container").offsetHeight > 0, null, { timeout: 5000 });
  check("showing the banner in the editor turns home.hideEvent off", (await getSettings())["home.hideEvent"] === false);
  await page.uncheck('#rx-lay [aria-label="Show Event banner"]');
  await page.waitForFunction(() => document.querySelector(".sdui-feed-item-container").offsetHeight === 0, null, { timeout: 5000 });

  // ── responsiveness on the big page: React-like churn in the sections, the feed and the friends row ──
  const churn = await page.evaluate(async () => {
    const wrap = document.getElementById("sections"), feed = document.querySelector('[data-testid="home-feed"] .grid'), friends = document.querySelector(".friends-carousel-list-container");
    const t0 = performance.now(); let worst = 0;
    for (let round = 0; round < 10; round++) {
      const a = performance.now();
      const c = wrap.querySelector(".game-sort-carousel-wrapper"); c.replaceWith(c.cloneNode(true));                 // a section redrawn
      for (let i = 0; i < 30; i++) feed.append(feed.firstElementChild.cloneNode(true));                               // tiles streaming in
      friends.append(friends.firstElementChild.cloneNode(true)); friends.firstElementChild.remove();                  // friends row churn
      document.body.offsetHeight;                                                                                      // force style + layout now
      worst = Math.max(worst, performance.now() - a);
      await new Promise((r) => setTimeout(r, 30));
    }
    return { worst: Math.round(worst), total: Math.round(performance.now() - t0), tiles: document.querySelectorAll(".sdui-game-tile").length };
  });
  await page.waitForTimeout(400);
  const rts = []; for (let i = 0; i < 5; i++) rts.push(await roundTrip());
  check("page stays responsive after mutations (each style+layout pass < 100 ms, evaluate round-trip < 200 ms)", churn.worst < 100 && Math.max(...rts) < 200, JSON.stringify({ churn, rts }));
  console.log(`    churn: worst pass ${churn.worst} ms, ${churn.tiles} tiles; round-trips ${rts.join("/")} ms`);
  const o4 = await order();
  check("the redrawn Continue row keeps its place", o4.indexOf("sort:continue") === 3, o4.join());

  // a new section Roblox adds later lands below the placed ones, in Roblox's order
  await page.evaluate(() => { const d = document.createElement("div"); d.className = "game-sort-carousel-wrapper"; d.innerHTML = '<div data-testid="section-header"><a data-testid="section-header-title-subtitle-container" aria-label="Today\'s Picks" href="https://www.roblox.com/charts/v2/TodaysPicks"><span class="section-title">Today\'s Picks</span></a></div><div style="height:60px"></div>'; document.getElementById("sections").prepend(d); });
  await page.waitForFunction(() => document.querySelector('[data-rx-hs="sort:todayspicks"]'), null, { timeout: 3000 });
  const o5 = await order();
  check("a new section goes after the placed ones (not on top although Roblox put it first)", o5.indexOf("sort:todayspicks") > o5.indexOf("sort:continue") && o5[0] === "sort:favorites", o5.join());
  await page.click("#rx-hl-btn"); await page.waitForTimeout(200); // pressing Customize Home again refreshes the open editor
  check("the editor lists the new section too", (await rows()).includes("Today's Picks"), JSON.stringify(await rows()));

  // ── dark theme look ──
  theme = "dark"; await open();
  await page.click("#rx-hl-btn"); await page.waitForSelector("#rx-lay .rx-hl .rx-row[data-key]", { timeout: 8000 });
  const look = await page.evaluate(() => { const b = getComputedStyle(document.getElementById("rx-hl-btn")), p = getComputedStyle(document.querySelector("#rx-lay .rx-lay-panel"));
    const blueish = (c) => { const m = c.match(/\d+/g)?.map(Number) ?? []; return m.length >= 3 && m[2] > m[0] + 40 && m[2] > m[1] + 20; };
    return { btnBg: b.backgroundColor, btnFg: b.color, panel: p.backgroundColor, blue: [b.backgroundColor, b.color, p.backgroundColor].some(blueish) }; });
  check("dark theme: button and panel use theme tokens, no blue/purple", !look.blue && look.btnBg !== "rgba(0, 0, 0, 0)" && look.panel !== "rgba(0, 0, 0, 0)", JSON.stringify(look));
  await page.screenshot({ path: path.join(OUT, "homelayout-editor-dark.png") });
  const pr = await page.evaluate(() => { const b = document.getElementById("rx-lay").getBoundingClientRect(), h = document.getElementById("rx-hl-btn").getBoundingClientRect(); return b.right <= innerWidth && b.bottom <= innerHeight && (b.bottom < h.top || b.top > h.bottom || b.right < h.left || b.left > h.right); });
  check("the editor panel stays in the window and does not cover the button", pr);

  // ── reset buttons ──
  await page.click("#rx-lay button:has-text(\"Reset to Roblox's order\")");
  await page.waitForFunction(() => !/order:1\}/.test(document.getElementById("rx-home-order")?.textContent ?? ""), null, { timeout: 5000 });
  const o6 = await order();
  check("Reset to Roblox's order: DOM order, layout cleared, banner switch untouched", o6[0] === "friends" && o6[1] === "text:recommended for you" && o6[2] === "sort:continue" && (await getSettings())["home.order"] === false && !(await getLayout()).home.order.length && !(await shown(".sdui-feed-item-container")), o6.join());
  await page.click("#rx-lay button:has-text(\"ROXTRA default\")");
  await page.waitForFunction(() => /sort:continue"\]\{order:\d+\}/.test(document.getElementById("rx-home-order")?.textContent ?? ""), null, { timeout: 5000 });
  check("ROXTRA default: Continue + Favorites under the friends again", (await order()).slice(0, 3).join() === "friends,sort:continue,sort:favorites", (await order()).join());

  // ── migration: a layout saved by the old editor (wrong level, "text:" keys) leaves the defaults in charge ──
  await setLayout({ v: 1, sidebar: { order: [], hidden: [], links: [] }, topbar: { order: [], hidden: [], links: [] }, home: { order: ["text:friends (160)"], hidden: ["text:friends (160)"], links: [] } });
  theme = "light"; await open();
  check("legacy Home layout ignored: defaults apply", (await order()).slice(0, 3).join() === "friends,sort:continue,sort:favorites" && !(await shown(".sdui-feed-item-container")));

  // ── switches ──
  await setSettings({ "home.customizeButton": false });
  await page.waitForFunction(() => !document.getElementById("rx-hl-btn"), null, { timeout: 5000 });
  check("home.customizeButton off removes the button (title row restored)", !(await page.evaluate(() => document.querySelector("[data-rx-hh]"))));
  await setSettings({ "home.customizeButton": true, "layout.editor": false }); await page.waitForTimeout(400);
  check("no button while the Layout editor is off", (await page.locator("#rx-hl-btn").count()) === 0);
  await setSettings({ "layout.editor": true, "ui.hideSidebarPromo": false }); await page.waitForTimeout(400);
  check("sidebar promo back when its switch is off", await page.$eval('#left-navigation-container a[class="flex"]', (a) => getComputedStyle(a).display !== "none"));
  await page.waitForSelector("#rx-hl-btn", { timeout: 5000 });
  check("button back when both switches are on", true);
  check("no page errors", errs.length === 0, errs.join("|"));
  // who-am-I (every bundle) and the paid-access badge lookup on game tiles (buyhelpers.ts) are other features' calls
  const stray = unexpected.filter((u) => !/users\.roblox\.com\/v1\/users\/authenticated|games\.roblox\.com\/v1\/games\?universeIds=/.test(u));
  check("no other Roblox request was attempted (nothing from the section manager)", stray.length === 0, stray.slice(0, 5).join(" "));
} catch (e) { console.log("FAIL  exception", e); results.push(false); }
await ctx.close();
const pass = results.filter(Boolean).length; console.log(`\n${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
