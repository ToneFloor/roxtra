// The five looks on Roblox's main pages, the menu along the top, the banner on Home, and the neighbours that win over a look:
// node build.mjs --test && RX_OUT=dist-test node test/look/looks.browser.mjs (pictures: SHOTS, or test/shots)
// Breaks if: a page scrolls sideways at 1280, something accented can't be read, the banner stays without its row or starts nothing, a pack or the
// user's own choice loses, or switching off leaves something behind.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { openBrowser } from "../browser.mjs";
import { load } from "../kit.mjs";
import { checks, closeWelcome, sitePage, store, style, until } from "./page.mjs";

const T = await load("features/look/pack/pack.shared.ts"), { ACCENTS: COLOURS } = await load("features/look/looks/looks.ts"), b = await openBrowser(), out = process.env.SHOTS ?? path.resolve("test/shots");
fs.mkdirSync(out, { recursive: true });
b.ctx.setDefaultTimeout(8000);
// Roblox's own names and measures, as on its public pages (2026-12-21); trades, friends and inventory from signed-in notes. Words invented
const CSS = `body.rbx-body{background:var(--color-surface-0);color:var(--color-content-default);font:14px/20px "Builder Sans",Arial}h1,h2,h3{color:var(--color-content-emphasis)}h1{font-size:28px;line-height:34px}
.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-surface-300:#272930;--color-content-emphasis:#f7f7f8;--color-content-default:#d5d7dd;--color-content-muted:#bcbec8;--color-content-link:#528bff;--color-common-navigation-bar:#191a1f}
.light-theme{--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-surface-200:#fff;--color-surface-300:#f7f7f8;--color-content-emphasis:#202227;--color-content-default:#494d5a;--color-content-muted:#6a6f81;--color-content-link:#1446ff;--color-common-navigation-bar:#fff}
*{box-sizing:border-box}#header{height:40px!important;align-items:center;padding:0 12px;z-index:9}#header a{color:inherit;text-decoration:none}.icon-logo{width:118px;height:28px;border-radius:4px;background:var(--color-content-emphasis)}.navbar-search{width:240px;height:28px;background:#8883}
#left-navigation-container{top:40px!important;height:auto!important;z-index:8}.left-nav{position:fixed;top:40px;left:0;width:289px;height:calc(100vh - 40px);background:var(--color-surface-0)}#left-navigation-container li{height:auto!important}#left-navigation-container li>a{display:flex;align-items:center;gap:8px;height:40px;padding:0 8px;color:inherit;text-decoration:none}#left-navigation-container .icon{width:20px;height:20px;border-radius:5px;background:var(--color-content-emphasis)}
.no-gutter-ads.logged-in{--left-nav-reserved-width:289px}.container-main{margin:40px 0 0}.no-gutter-ads main.container-main{margin-left:var(--left-nav-reserved-width)}.content{max-width:970px;margin:0 auto!important;min-height:800px!important;padding-top:16px}.muted{color:var(--color-content-muted)}.lnk{color:var(--color-content-link)}
.btn-cta-md{height:40px;padding:0 24px;border:1px solid #335fff;border-radius:8px;background:#335fff;color:#fff;font:600 16px Arial}.row{display:flex;gap:12px;overflow:hidden}.pic{display:block;background:#5a7;background:repeating-linear-gradient(45deg,#5a7 0 20px,#486 20px 40px)}
.game-card-thumb-container,.item-card-thumb-container{width:150px;height:150px}.game-card-thumb-container .pic,.item-card-thumb-container .pic{width:100%;height:100%}.game-card-name{font-size:14px;font-weight:600;color:var(--color-content-emphasis)}.game-card-link,.item-card-link{display:block;width:150px;color:inherit;text-decoration:none}
.game-main-content{height:360px;padding:12px;background:var(--color-surface-300)}.game-main-content::before,.game-main-content::after,.trades-react::after{content:" ";display:table;clear:both}#game-details-carousel-container{float:left;width:640px;height:360px}#game-details-carousel-container .pic{width:640px;height:360px}.game-calls-to-action{float:left;position:relative;width:300px;height:360px;padding-left:12px}.game-name{font-size:28px}.game-buttons-container{position:absolute;bottom:0;width:100%}
.nav-tabs{list-style:none;margin:0;padding:0;background:var(--color-surface-300);overflow:hidden}.rbx-tab{float:left;width:33.33%}.rbx-tab-heading{display:block;padding:12px;text-align:center;color:var(--color-content-emphasis);text-decoration:none}.rbx-tab.active .rbx-tab-heading,.rbx-tab-heading.active{box-shadow:inset 0 -4px 0 0 var(--color-content-emphasis)}
.trade-row-list{float:left;width:300px;border:1px solid #8885}.trades-list-detail{float:left;width:620px;margin-left:20px}.trade-row{padding:10px;border-bottom:1px solid #8883}.trade-list-detail-offer .row{flex-wrap:wrap}.item-cards{display:flex;flex-wrap:wrap;gap:12px}
.assets-explorer-main-content{width:780px;display:flex}.menu-vertical{width:170px;flex:none}.avatar-card-container{width:300px;padding:12px;background:var(--color-surface-300)}`;
const card = (kind, n, name) => `<a class="${kind}-card-link" href="/${kind === "game" ? `games/${n}` : `catalog/${n}`}/x"><span class="${kind}-card-thumb-container" style="display:block"><span class="pic"></span></span><div class="${kind}-card-name game-card-name">${name}</div><div class="muted">87%, 1.2K</div></a>`;
const row = (sort, title, games) => `<div class="game-sort-carousel-wrapper"><div class="container-header"><a data-testid="section-header-title-subtitle-container" href="/charts/v2/${sort}" aria-label="${title}"><h2>${title}</h2></a></div><div class="row">${games.map(([n, t]) => card("game", n, t)).join("")}</div></div>`;
const GAMES = [[11, "Tower Climb"], [12, "Pet Harbour"], [13, "Night Shift"], [14, "Speed Run 4"], [15, "Cafe Tycoon"], [16, "Sky Wars"]], items = (n) => Array.from({ length: n }, (_, i) => card("item", 100 + i, `Hat number ${i + 1}`)).join("");
const PLAY = '<button class="btn-cta-md">Play</button>', heads = (names, wrap) => names.map((t, i) => wrap ? `<li class="rbx-tab${i ? "" : " active"}"><a class="rbx-tab-heading" href="#${t}">${t}</a></li>` : `<a class="rbx-tab-heading${i ? "" : " active"}" href="#${t}">${t}</a>`).join("");
const PAGES = {
  home: ["/home", `<div id="HomeContainer"><div class="section"><h1>Home</h1></div><div class="game-home-page-container"><div class="wrap"><div class="friend-carousel-container"><h2>Friends (3)</h2><div class="row"><span class="muted">Mika, Noor, Sam</span></div></div>${row("Continue", "Continue", GAMES)}${row("Recommended", "Recommended For You", [...GAMES].reverse())}</div></div></div>`],
  game: ["/games/11/tower", `<div id="game-detail-page" class="row page-content" style="display:block"><div id="game-detail-meta-data" data-universe-id="111" data-place-id="11" data-root-place-id="11" data-place-name="Tower Climb"></div><div class="section-content game-main-content remove-panel"><div id="game-details-carousel-container"><div><div class="carousel-item"><span class="pic"></span></div></div></div>
<div class="game-calls-to-action"><div class="game-title-container"><h1 class="game-name">Tower Climb</h1><div class="game-creator">By <a class="lnk" href="/users/9/profile">Builders</a></div></div><div class="game-buttons-container"><div id="game-details-play-button-container">${PLAY}</div></div></div></div><div class="rbx-tabs-horizontal"><ul id="horizontal-tabs" class="nav nav-tabs">${heads(["About", "Store", "Servers"], true)}</ul><p>A tower with a hundred floors. <a class="lnk" href="/x">Read more</a></p><p class="muted">1.2K playing</p></div></div>`],
  trades: ["/trades", `<div id="trades-web-app"><h1>Trades</h1><div class="trades-react"><div class="trade-row-list">${["Mika", "Noor", "Sam"].map((n) => `<div class="trade-row"><b>${n}</b> <span class="muted">2 days ago</span></div>`).join("")}</div><div class="trades-list-detail"><h2>Trade with Mika</h2><div>${["Items you gave", "Items you received"].map((t) => `<div class="trade-list-detail-offer"><h3>${t}</h3><div class="item-cards">${items(2)}</div><p class="muted">Total value: 12,000</p></div>`).join("")}</div>${PLAY}</div></div></div>`],
  profile: ["/users/7/profile", `<div class="profile-platform-container"><h1 id="profile-header-title-container-name">Mika</h1><p class="muted">@mika</p><p>Building towers. <a class="lnk" href="/x">More</a></p><div class="currently-wearing-avatar-with-background"><div class="profile-avatar-left pic" style="height:260px"></div></div><div class="container-header"><h2>Favorites</h2></div><div class="row">${GAMES.map(([n, t]) => card("game", n, t)).join("")}</div>${PLAY}</div>`],
  inventory: ["/users/7/inventory", `<div id="inventory-container"><h1>Mika's inventory</h1><div class="assets-explorer-main-content"><ul class="menu-vertical"><li>Hats</li><li>Shirts</li></ul><div class="rbx-tab-content"><p class="muted">Showing 8</p><div class="item-cards">${items(8)}</div></div></div></div>`],
  catalog: ["/catalog", `<h1>Marketplace</h1><p class="muted">Everything on sale</p><div class="item-cards">${items(10)}</div><p><a class="lnk" href="/x">See all</a></p>${PLAY}`],
};
const LINKS = [["/users/7/inventory", "Inventory"], ["/communities", "Communities"], ["/feed", "Blog"], ["/catalog", "Marketplace"], ["/charts", "Charts"], ["/giftcards", "Gift Cards"], ["/shop", "Official Store"], ["/my/messages", "Messages"]];
const doc = (name, mode = "dark") => sitePage({ mode, css: CSS, content: PAGES[name][1] })
  .replace('<div id="header" class="rbx-header">', '<div id="wrap" class="wrap no-gutter-ads logged-in"><div id="header" class="rbx-header"><span class="icon-logo"></span><div class="navbar-search"></div>')
  .replace('<ul><li id="navbar-robux">', '<ul class="rbx-navbar-icon-group"><li id="navbar-robux">')
  .replace("</ul></nav>", LINKS.map(([to, t]) => `<li><a href="${to}"><span class="icon"></span><span>${t}</span></a></li>`).join("") + "</ul></nav>")
  .replace('<div class="content">', '<main class="container-main" id="container-main"><div class="content" id="content">').replace("</body>", "</div></main></div></body>");
const ok = (json) => () => ({ json });
const API = {
  "https://games.roblox.com/v1/games/multiget-place-details*": (q) => ({ json: new URL(q.url()).searchParams.getAll("placeIds").map((p) => ({ placeId: Number(p), universeId: Number(p) * 10 + 1 })) }),
  "https://games.roblox.com/v1/games?*": (q) => ({ json: { data: new URL(q.url()).searchParams.get("universeIds").split(",").map((u) => ({ id: Number(u), name: GAMES.find(([n]) => n === (u - 1) / 10)?.[1] ?? "A game" })) } }),
  "https://friends.roblox.com/v1/user/friend-requests/count": ok({ count: 3 }), "https://privatemessages.roblox.com/v1/messages/unread/count": ok({ count: 12 }),
  "https://thumbnails.roblox.com/v1/games/multiget/thumbnails*": ok({ data: [{ universeId: 111, thumbnails: [{ state: "Completed", imageUrl: "https://tr.rbxcdn.com/big.png" }] }] }),
};
const LOOKS = ["stage", "ember", "black", "daylight", "block"], ACCENTS = ["red", "orange", "gold", "green", "pink"];
const open = (name, mode) => b.page(PAGES[name][0], doc(name, mode), API);
const sideways = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** Every accented or small text and the mark in the menu, with how well it reads on what is really behind it. */
const weak = (p) => p.evaluate(() => {
  const n = (c) => { const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; return [m[0], m[1], m[2], m[3] ?? 1]; }, l = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const back = (e) => { for (; e; e = e.parentElement) { const c = n(getComputedStyle(e).backgroundColor); if (c[3] === 1) return c; } return [255, 255, 255, 1]; }, r = (x, y) => { const a = l(x), c = l(y); return (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05); };
  const bad = [], see = (sel, need, colour, behind) => { for (const e of document.querySelectorAll(sel)) { const v = r(n(getComputedStyle(e)[colour]), back(behind(e))); if (v < need) bad.push(`${sel} ${v.toFixed(2)}`); } };
  see(".btn-cta-md,.lnk,.muted,.rbx-tab-heading,.game-card-name,#content h1,#content h2,[data-rx-here]", 4.5, "color", (e) => e); see("[data-rx-here] .icon", 3, "backgroundColor", (e) => e.parentElement);
  see(".rbx-tab.active .rbx-tab-heading", 3, "borderBottomColor", (e) => e.parentElement);
  return [...new Set(bad)];
});
const KEY = "roxtra.settings", OFF = { "look.style": "off", "look.accent": "red", "look.menu": "side", "look.hero": false };
const shot = (p, name) => p.screenshot({ path: `${out}/look-${name}.png` });
const drawn = async (p) => p.route("https://tr.rbxcdn.com/*", (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><path fill="#386" d="M0 0h16v9H0z"/><path fill="#fd8" d="m3 9 4-6 3 4 2-2 4 4z"/></svg>' }));
await closeWelcome(b.ctx);
const parts = {
  async "off: no sheet, no mark, Roblox's own mode"() {
    const p = await open("home"); await p.waitForTimeout(400);
    assert.equal(await p.locator('[id^="roxtra-look"],[data-rx-here],#rx-hero').count(), 0); assert.match(await p.locator("body").getAttribute("class"), /dark-theme/);
  },
};
LOOKS.forEach((look, i) => {
  parts[`${look}: six pages, no sideways scroll, everything reads`] = async () => {
    await b.set({ "look.style": look, "look.accent": ACCENTS[i] }); const wrong = [];
    const pages = await Promise.all(Object.keys(PAGES).map(async (name) => {
      const p = await open(name); await p.emulateMedia({ reducedMotion: "reduce" }); // colours land at once
      await until(() => p.locator("#roxtra-look").count(), 1, "the look"); await until(() => p.locator("body").getAttribute("class"), i > 2 ? /light-theme/ : /dark-theme/, "mode"); await until(() => p.evaluate(() => document.readyState), "complete", name);
      if (name === "game") { const [a, d] = await Promise.all(["#game-details-carousel-container", ".game-calls-to-action"].map((s) => p.locator(s).boundingBox())); if (!(a.x + a.width < d.x && a.y === d.y && a.width > d.width)) wrong.push(`game: picture ${JSON.stringify(a)}, details ${JSON.stringify(d)}`); }
      return [name, p];
    }));
    for (const a of [...ACCENTS.filter((x) => x !== ACCENTS[i]), ACCENTS[i]]) { // its own accent last: that one is on the pictures
      await b.set({ "look.accent": a });
      await Promise.all(pages.map(async ([name, p]) => { await until(() => p.locator("#roxtra-look").textContent(), (css) => css.includes(`--rx-accent:${COLOURS[a].fill}`), a); for (const w of await weak(p)) wrong.push(`${name} ${a}: ${w}`); }));
    }
    await Promise.all(pages.map(async ([name, p]) => { const over = await sideways(p); if (over > 0) wrong.push(`${name}: ${over} px sideways`); await shot(p, `${look}-${name}`); }));
    assert.deepEqual(wrong, []);
  };
});
Object.assign(parts, {
  async "menu along the top: every link fits at 1280 and 1920, beside your logo and the buttons in the top bar, and the page's link is marked"() {
    await b.set({ "look.style": "stage", "look.menu": "top", "bar.friendsButton": true, "bar.messagesButton": true, "theme.logo": "data:image/gif;base64,R0lGODlhAQABAAAAACw=" });
    for (const width of [1280, 1920]) {
      const p = await open("trades"); await p.setViewportSize({ width, height: 900 }); await until(() => p.locator("[data-rx-here]").innerText(), "Trade", "marked"); await until(() => p.locator("#header li.rx-bar").count(), 2, "friends and messages"); await until(() => style(p.locator(".icon-logo"), "background-image"), /image\/gif/, "your logo"); await p.waitForTimeout(400);
      assert.equal(await sideways(p), 0); const at = await p.evaluate(() => { const y = [...document.querySelectorAll("#left-navigation-container nav>ul>li>a")].filter((a) => a.offsetWidth).map((a) => Math.round(a.getBoundingClientRect().top)), r = (s) => document.querySelector(s).getBoundingClientRect(); return { cut: [...document.querySelectorAll("#left-navigation-container nav>ul>li>a")].filter((a) => a.offsetWidth && a.getBoundingClientRect().right > innerWidth).map((a) => a.innerText), rows: new Set(y).size, menu: r(".left-nav").height, content: r("#content").top, header: r("#header").bottom, head: [...document.querySelectorAll("#header>*,#header ul>li")].every((e) => e.getBoundingClientRect().right <= innerWidth) }; });
      assert.deepEqual(at.cut, [], `cut off at ${width}`); assert.equal(at.rows, 1); assert.equal(at.menu, 54); assert.ok(at.content >= at.header + 54, "the page starts below it"); assert.ok(at.head, "the top bar fits");
      if (width === 1920) assert.equal(new Set(await p.locator(".trade-list-detail-offer").evaluateAll((l) => l.map((e) => e.getBoundingClientRect().top))).size, 1, "both sides next to each other");
      await shot(p, `top-${width}`);
      if (width === 1280) { await b.set({ "bar.sidebarToggle": true, "bar.sidebarHidden": true }); await until(() => p.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".container-main")).paddingTop)), 0, "a closed menu keeps no room"); await b.set({ "bar.sidebarToggle": false, "bar.sidebarHidden": false }); }
      await p.close();
    }
  },
  async "the banner: the first game of Continue, one press starts it, gone with its row"() {
    await b.set({ "look.style": "ember", "look.hero": true }); const p = await open("home"); await drawn(p); const hero = p.locator("#rx-hero"), title = hero.locator("h2");
    let down = true; const NAMES = "https://games.roblox.com/v1/games?*", q = await b.page(PAGES.home[0], doc("home"), { ...API, [NAMES]: (r) => down ? { status: 500 } : API[NAMES](r) }), late = q.locator("#rx-hero"); // its second try comes 15 s later, meanwhile the rest is checked
    await until(() => title.innerText(), "Tower Climb", "the first game"); await until(() => hero.locator("img").count(), 1, "picture"); await p.waitForTimeout(500);
    const top = (s) => p.locator(s).evaluate((e) => e.getBoundingClientRect().top); assert.ok(await top("#rx-hero") < await top(".friend-carousel-container"), "first on the page"); assert.equal(await hero.count(), 1); assert.equal(await sideways(p), 0); await shot(p, "banner");
    b.leaks.length = 0; await hero.getByRole("button", { name: "Play" }).click(); await until(() => b.leaks.filter((u) => u.includes("authentication-ticket")).length, 1, "the shared join");
    await p.evaluate(() => { document.querySelector('[data-rx-hs="sort:continue"] a.game-card-link').href = "/games/13/x"; }); await until(() => title.innerText(), "Night Shift", "Roblox gave the row another first game");
    await store(b, { "roxtra.layout": { v: 1, sidebar: { order: [], hidden: [], links: [] }, topbar: { order: [], hidden: [], links: [] }, home: { order: ["friends"], hidden: ["sort:continue"], links: [] } } }); await until(() => hero.isVisible(), false, "hidden with its row");
    await b.worker.evaluate(() => chrome.storage.local.remove("roxtra.layout")); await until(() => hero.isVisible(), true, "back with it");
    await until(() => late.evaluate((e) => e.hidden), true, "no name, no banner", 15_000); down = false; await until(() => late.locator("h2").isVisible(), true, "a name that got lost comes by itself, and the banner with it", 30_000); await b.set({ "look.hero": false }); await until(() => hero.count(), 0, "off"); await p.close();
  },
  async "neighbours: a pack keeps its colours and mode, your own choices win, the look keeps its layout"() {
    const pack = T.validatePack({ roxtraTheme: 1, name: "Mine", author: "me", version: "1.0", mode: "light", colors: { background: "#ffeedd", accent: "#112299" } }, { svg: () => null }).pack;
    await b.set({ "look.style": "stage" }); await store(b, { "roxtra.themePack": { pack, source: "import", allowCss: false, revision: "m" }, "roxtra.themeCss": T.storedCss(pack, false) });
    const p = await open("game"), body = p.locator("body"), main = p.locator(".game-main-content"); await until(() => style(body, "--color-surface-0"), /ffeedd/i, "the pack's page"); await until(() => body.getAttribute("class"), /light-theme/, "the pack's mode"); await until(() => style(main, "display"), "grid", "the look's layout"); await shot(p, "pack-game");
    await b.worker.evaluate(() => chrome.storage.local.remove(["roxtra.themePack", "roxtra.themeCss"])); await until(() => style(body, "background-color"), "rgb(17, 17, 19)", "the look's page"); await until(() => body.getAttribute("class"), /dark-theme/, "the look's mode");
    await b.set({ "theme.accentOn": true, "theme.accent": "#00aaff", "theme.roundness": "square", "theme.font": "mono", "games.smallThumb": true });
    await until(() => style(p.locator(".btn-cta-md"), "background-color"), "rgb(0, 170, 255)", "your highlight"); assert.equal(await style(body, "--rx-radius"), "0px"); assert.match(await style(p.locator("h1"), "font-family"), /monospace/);
    await until(() => p.locator("#game-details-carousel-container").evaluate((e) => e.offsetWidth), 480, "your small picture"); assert.equal(await sideways(p), 0); await p.close();
  },
  async "off again, live: every trace goes"() {
    await b.set({ "look.style": "block", "look.menu": "top" }); const p = await open("game"); await until(() => p.locator("body").getAttribute("class"), /light-theme/, "on");
    await b.set(OFF); await until(() => p.locator('[id^="roxtra-look"],[data-rx-here]').count(), 0, "sheets and marks"); await until(() => p.locator("body").getAttribute("class"), /dark-theme/, "Roblox's mode"); assert.equal(await style(p.locator(".game-main-content"), "display"), "block"); await p.close();
  },
});
const start = await b.worker.evaluate((k) => chrome.storage.local.get(k), KEY);
await checks(() => b.close(), Object.fromEntries(Object.entries(parts).map(([name, run]) => [name, async () => {
  try { await run(); } finally {
    for (const p of b.ctx.pages().slice(1)) await p.close();
    await b.worker.evaluate(async ([k, s]) => { await chrome.storage.local.remove(["roxtra.themePack", "roxtra.themeCss", "roxtra.layout"]); await chrome.storage.local.set({ [k]: s[k] ?? {} }); }, [KEY, start]);
  }
}])));
