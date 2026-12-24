// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-friendcat.mjs
// E2E for friend categorizing (friends.categorize / friends.titles) and the banned-friend reveal on the native Friends page. MOCK ONLY.
// The Friends page copies the REAL logged-in markup (docs/port/specs/live-selectors.md "/users/friends", 2026-12-16): `div.friends-content.section >
// ul.hlist.avatar-cards > li#<id>.list-item.avatar-card`, normal cards with links, banned cards with NO link (name div "Account Deleted", labels
// "@Account Deleted" / "Inactive", span.icon-blocked placeholder, .avatar-card-container.disabled, Roblox's own .avatar-card-menu).
// Home copies the real friends-carousel tile markup ("/home"). The profile header is a minimal stand-in (.user-profile-header .stylistic-alts-username).
// Every Roblox host is stubbed or aborted; the signed-in account is 10 (meta user-data); account 77 shares the browser with its own data.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, shown as whole, until } from "./discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-fc-", { channel: "chromium", headless: true, viewport: { width: 1180, height: 820 }, acceptDownloads: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const extId = new URL(sw.url()).host;
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const getStore = (keys) => sw.evaluate(async (k) => chrome.storage.local.get(k), keys);
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const api = (re, fn) => ctx.route(re, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : fn(r)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PLACEHOLDER = "https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/150/150/UnapprovedImage/Webp/noFilter";
const BANNED = { 6: ["qa", "QA Dn"], 17: ["test", "Test Dn"] };
const KNOWN = { ...BANNED, 101: ["zed", "Zed Z"], 102: ["amy", "Amy A"], 103: ["bo", "bo"], 104: ["cy", "Cy"], 105: ["stranger", "Stranger"] }; // names come from the users service, as on the real site
const SVG = (c, t = "") => `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><rect width="150" height="150" fill="${c}"/><circle cx="75" cy="40" r="22" fill="#fff" opacity=".85"/><rect x="48" y="66" width="54" height="64" rx="10" fill="#fff" opacity=".7"/><text x="75" y="145" font-size="12" text-anchor="middle" fill="#fff">${t}</text></svg>`;
const FR = [[101, "Zed Z", "zed", "Offline"], [102, "Amy A", "amy", "Online"], [6], [103, "bo", "bo", "Offline"], [17], [104, "Cy", "cy", "Offline"]];
// exact real markup
const normal = ([id, dn, un, st]) => `<li id="${id}" class="list-item avatar-card"><div class="avatar-card-container"><div class="avatar-card-content"><div class="avatar avatar-card-fullbody" data-testid="avatar-card-container"><a class="avatar-card-link" href="/users/${id}/profile"><span class="thumbnail-2d-container avatar-card-image"><img src="https://mock.invalid/body${id % 5}.svg" alt=""></span></a><div class="avatar-status"></div></div><div class="avatar-card-caption"><span><div class="avatar-name-container"><a class="text-overflow avatar-name" href="/users/${id}/profile">${dn}</a></div><div class="avatar-card-label">@${un}</div><div class="avatar-card-label">${st}</div></span></div></div></div></li>`;
const banned = ([id]) => `<li id="${id}" class="list-item avatar-card"><div class="avatar-card-container disabled"><div class="avatar-card-content"><div class="avatar avatar-card-fullbody" data-testid="avatar-card-container"><span class="thumbnail-2d-container icon-blocked avatar-card-image"><img src="${PLACEHOLDER}" alt=""></span><div class="avatar-status"></div></div><div class="avatar-card-caption has-menu"><span><div class="avatar-name-container"><div class="text-overflow avatar-name">Account Deleted</div></div><div class="avatar-card-label">@Account Deleted</div><div class="avatar-card-label">Inactive</div></span><div class="avatar-card-menu"><button class="btn-generic-more-sm" type="button"><span class="icon-more"></span></button></div></div></div></div></li>`;
const LIS = FR.map((f) => (f.length === 1 ? banned(f) : normal(f))).join("");
const FOLLOWING = normal([301, "Followed Fay", "fay", "Offline"]) + normal([302, "Followed Gus", "gus", "Online"]);
const DARK_VARS = "body.dark-theme{background:#121215;color:#d5d7dd;--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#bcbec8;--color-stroke-default:rgba(255,255,255,.12);--color-stroke-emphasis:rgba(255,255,255,.2);--color-action-sub-emphasis-background:#f7f7f8;--color-action-sub-emphasis-foreground:#202227}";
const LIGHT_VARS = "body.light-theme{background:#f7f7f8;color:#393b3d;--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-surface-200:#fff;--color-content-default:#494d5a;--color-content-emphasis:#202227;--color-content-muted:#5d6275;--color-stroke-default:rgba(0,0,0,.12);--color-stroke-emphasis:rgba(0,0,0,.2);--color-action-sub-emphasis-background:#202227;--color-action-sub-emphasis-foreground:#f7f7f8}";
// Roblox-like styling of the classic avatar-card list: floated cards (not flex), so the extension has to make the list a flex container for CSS order
const FRIENDS_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Friends (mock)</title><meta name="user-data" data-userid="10" data-name="me"><style>
body{margin:0;font:16px/1.4 "Builder Sans",Arial,sans-serif}${LIGHT_VARS}${DARK_VARS}
#content{max-width:1000px;margin:0 auto;padding:16px 24px}h1{font-size:28px;margin:8px 0 12px}h2{font-size:20px;margin:0 0 10px}
.tabs{display:flex;gap:20px;margin:0 0 16px;border-bottom:1px solid var(--color-stroke-default)}.tabs a{padding:8px 0;color:inherit;text-decoration:none}.tabs a.on{border-bottom:2px solid currentColor;font-weight:600}
ul.hlist{list-style:none;margin:0;padding:0}ul.hlist::after{content:"";display:block;clear:both}
.avatar-cards .list-item{float:left;width:150px;margin:0 12px 20px 0}
.avatar-card-container{border-radius:8px}.avatar-card-container.disabled{opacity:.5}
.avatar-card-image img{width:150px;height:150px;display:block;border-radius:8px;background:var(--color-surface-200)}.icon-blocked img{filter:grayscale(1)}
.avatar-card-caption{padding-top:6px;text-align:left;position:relative}.text-overflow{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.avatar-name{display:block;font-weight:600;color:var(--color-content-emphasis);text-decoration:none}.avatar-card-label{font-size:12px;color:var(--color-content-muted)}
.avatar-card-menu{position:absolute;right:0;top:6px}.btn-generic-more-sm{width:24px;height:24px;border:0;background:none;color:inherit}.icon-more::before{content:"\\22EF"}
</style></head><body class="rbx-body light-theme"><div id="content"><h1>My Friends</h1><div class="tabs"><a class="on" href="#!/friends">Friends</a><a href="#!/following">Following</a><a href="#!/followers">Followers</a><a href="#!/friend-requests">Requests</a></div>
<div class="friends-content section"><h2>Friends (${FR.length})</h2><input type="search" placeholder="Search Friends" style="margin:0 0 12px"><ul class="hlist avatar-cards">${LIS}</ul></div></div></body></html>`;

const tile = (id, dn, src) => `<div><div class="friends-carousel-tile"><div><button id="friend-tile-button" class="options-dropdown" type="button"><div class="flex flex-col"><div class="avatar avatar-card-fullbody" data-testid="avatar-card-container"><a class="avatar-card-link" href="https://www.roblox.com/users/${id}/profile"><span class="thumbnail-2d-container avatar-card-image"><img src="${src}" alt=""></span></a><div class="avatar-status"></div></div><a data-testid="friends-carousel-tile-labels" href="https://www.roblox.com/users/${id}/profile"><div class="text-title-small"><span class="text-truncate-end">${dn}</span></div></a></div></button></div></div></div>`;
const HOME = `<!doctype html><html><head><meta charset="utf-8"><title>Home (mock)</title><meta name="user-data" data-userid="10" data-name="me"><style>body{margin:0;font:14px/1.4 Arial,sans-serif}${LIGHT_VARS}${DARK_VARS}#HomeContainer{max-width:760px;margin:0 auto;padding:12px}
.friends-carousel-container{display:flex}.friends-carousel-list-container-not-full{display:flex;gap:12px;overflow-x:auto;padding:4px;flex:1}
.friends-carousel-tile{flex:0 0 auto;width:90px;text-align:center}.avatar-card-image img{width:90px;height:90px;border-radius:50%;display:block;background:#bbb}
.flex{display:flex}.flex-col{flex-direction:column}button.options-dropdown{all:unset;cursor:pointer;display:block}.text-title-small{font-weight:600;margin-top:4px}.text-truncate-end{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}a{color:inherit;text-decoration:none}</style></head>
<body class="rbx-body light-theme"><div id="HomeContainer"><div><div class="game-home-page-container"><div class="friend-carousel-container"><div><div class="react-friends-carousel-container"><h2>Friends (4)</h2><div class="friends-carousel-container"><div class="friends-carousel-list-container-not-full" id="list">${[[101, "Zed Z"], [102, "Amy A"], [103, "bo"], [104, "Cy"]].map(([i, n]) => tile(i, n, `https://mock.invalid/head${i % 5}.svg`)).join("")}</div></div></div></div></div></div></div></div></body></html>`;
const PROFILE = (id, dn, un) => `<!doctype html><html><head><meta charset="utf-8"><title>Profile (mock)</title><meta name="user-data" data-userid="10" data-name="me"><style>body{margin:0;font:16px Arial,sans-serif}${LIGHT_VARS}${DARK_VARS}.user-profile-header{max-width:900px;margin:24px auto;padding:16px;border-radius:12px;background:var(--color-surface-100)}h1{margin:0;font-size:28px}.stylistic-alts-username{color:var(--color-content-muted)}</style></head>
<body class="rbx-body light-theme"><div class="profile-container"><div class="user-profile-header"><div class="user-profile-header-info"><div><h1>${dn}</h1><div><span class="stylistic-alts-username">@${un}</span></div></div></div></div></div></body></html>`;

let presenceCalls = [], usersPosts = [], renderPosts = 0, apiLog = [], fileSeen = false;
const renderTry = {};
try {
  await closeWelcome(ctx);
  await ctx.route(/(roblox\.com|rbxcdn\.com)/, (r) => { apiLog.push("ABORT " + r.request().method() + " " + r.request().url()); r.abort(); });
  await ctx.route("https://www.roblox.com/users/friends*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: FRIENDS_PAGE }));
  await ctx.route("https://www.roblox.com/home*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME }));
  await ctx.route(/www\.roblox\.com\/users\/(\d+)\/profile/, (r) => { const id = Number(/users\/(\d+)\//.exec(r.request().url())[1]); r.fulfill({ status: 200, contentType: "text/html", body: id === 102 ? PROFILE(102, "Amy A", "amy") : PROFILE(id, "Stranger", "stranger") }); });
  await ctx.route(/mock\.invalid\/(body|head)\d\.svg/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG(["#c9a0a0", "#8fb3d9", "#9cc79c", "#d9b98f", "#b9a0cf"][Number(/(\d)\.svg/.exec(r.request().url())[1])]) }));
  await ctx.route(/tr\.rbxcdn\.com\/180DAY-87249609/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#8a8d91", "?") }));
  await ctx.route(/tr\.rbxcdn\.com\/rv(\d+)\//, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG(({ 6: "#4f8a5b", 17: "#4f6f9a" })[/rv(\d+)\//.exec(r.request().url())[1]] ?? "#000") }));
  const track = (r) => apiLog.push(r.request().method() + " " + r.request().url().replace(/\?.*$/, ""));
  await api(/presence\.roblox\.com\/v1\/presence\/users$/, (r) => {
    track(r); const b = JSON.parse(r.request().postData()); presenceCalls.push(b.userIds);
    const type = { 101: 2, 102: 1, 104: 3 };
    json(r, { userPresences: b.userIds.map((id) => ({ userId: id, userPresenceType: type[id] ?? 0, lastLocation: type[id] === 2 ? "Obby" : "", placeId: null, rootPlaceId: null, gameId: null, universeId: null })) });
  });
  let trustedCalls = 0;
  await api(/friends\.roblox\.com\/v1\/users\/10\/friends\/find\?.*FindTrustedFriends$/, (r) => { track(r); trustedCalls++; json(r, { PageItems: [{ id: 102 }, { id: 103 }], NextCursor: null }); });
  await api(/friends\.roblox\.com\/v1\/users\/10\/friends$/, (r) => { track(r); json(r, { data: [{ id: 101, name: "zed", displayName: "Zed Z" }, { id: 102, name: "amy", displayName: "Amy A" }, { id: 103, name: "bo", displayName: "bo" }, { id: 104, name: "cy", displayName: "Cy" }] }); });
  await api(/users\.roblox\.com\/v1\/users$/, (r) => { track(r); const b = JSON.parse(r.request().postData()); usersPosts.push(b.userIds); json(r, { data: b.userIds.filter((i) => KNOWN[i]).map((i) => ({ id: i, name: KNOWN[i][0], displayName: KNOWN[i][1], hasVerifiedBadge: false })) }); });
  await api(/users\.roblox\.com\/v1\/users\/(\d+)$/, (r) => { track(r); const id = Number(/users\/(\d+)$/.exec(r.request().url())[1]); json(r, { id, name: "x", displayName: "X", isBanned: false, created: "2016-01-01T00:00:00Z" }); });
  await api(/avatar\.roblox\.com\/v2\/avatar\/users\/(\d+)\/avatar$/, (r) => { track(r); const id = Number(/users\/(\d+)\/avatar/.exec(r.request().url())[1]); json(r, { scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, playerAvatarType: "R15", bodyColor3s: { headColor3: "F2F3F3", torsoColor3: "635F62", rightArmColor3: "F2F3F3", leftArmColor3: "F2F3F3", rightLegColor3: "6E99CA", leftLegColor3: "6E99CA" }, assets: [{ id: 9000 + id, name: "Hat", assetType: { id: 8, name: "Hat" }, currentVersionId: 1 }] }); });
  await api(/avatar\.roblox\.com\/v1\/users\/\d+\/avatar$/, (r) => { track(r); json(r, { playerAvatarType: "R15", bodyColors: {}, scales: {}, assets: [] }); }); // the hover peek (existing feature)
  await api(/avatar\.roblox\.com\/v1\/avatar\/render$/, async (r) => { track(r); renderPosts++; const uid = JSON.parse(r.request().postData()).avatarDefinition.assets[0].id - 9000; renderTry[uid] = (renderTry[uid] ?? 0) + 1; json(r, { state: "Completed", imageUrl: `https://tr.rbxcdn.com/rv${uid}/420/420/Avatar/Png` }); });
  await api(/apis\.roblox\.com\/profile-platform-api\/v1\/profiles\/batch\/get/, (r) => { track(r); const id = JSON.parse(r.request().postData()).profileIds[0]; json(r, { profiles: { [id]: { components: { UserProfileHeader: { viewerRelationship: { friendshipStatus: id === "102" ? "Friends" : "NotFriends" }, counts: {} } } } } }); });
  await api(/apis\.roblox\.com\/search-landing-page-api\/v1/, (r) => { track(r); json(r, { sorts: [{ sortId: "RecentlyVisited", games: [] }] }); }); // Home asks this once at its start, for the Continue row (home/ask.feature.ts)
  await api(/apis\.roblox\.com\/user-profile-api|profile-insights-api|groups\.roblox\.com|thumbnails\.roblox\.com/, (r) => { track(r); json(r, { data: [], profileDetails: [] }); });

  await setSettings({ "peek.enabled": false }); // the hover preview asks who is online by itself; only the filters are counted here
  // account 77 shares this browser: its pins, Best friend and Title for the same people must never show for account 10
  await sw.evaluate(async () => chrome.storage.local.set({
    "roxtra.friends.pins@77": [104, 103],
    "roxtra.tags.cats@77": { defs: [{ id: "s77", name: "Secret77", color: "#be3455" }], assign: { 101: ["best", "s77"], 103: ["s77"] }, titles: { 101: "boss77" } },
  }));

  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message)); let consoleOn = true;
  page.on("console", (m) => { if (consoleOn && m.type() === "error" && !/Failed to load resource|ERR_FAILED/.test(m.text())) errs.push("console: " + m.text()); });
  const S = (id) => `ul.avatar-cards > li[id="${id}"]`;
  const grid = () => page.$$eval("ul.avatar-cards > li", (ls) => ls.map((l) => ({
    id: Number(l.id), order: l.style.order, hidden: getComputedStyle(l).display === "none", title: l.querySelector(".rx-fc-title")?.textContent ?? null,
    tags: [...l.querySelectorAll(".rx-fc-tags>span")].map((t) => t.textContent), star: !!l.querySelector(".rx-fc-star"), heart: !!l.querySelector(".rx-fc-heart"), btn: l.querySelectorAll(".rx-fc-btn").length })));
  const visible = async () => (await grid()).filter((c) => !c.hidden).sort((a, b) => Number(a.order) - Number(b.order)).map((c) => c.id);
  // the bar: one Filter button with a menu, and a Sort button. What stands in the menu, with its count and a * at the one in use
  const fcBar = page.locator("#rx-fc-bar"), filter = fcBar.getByRole("button", { name: /^Filter/ }), menu = page.getByRole("menu", { name: /^Filter/ });
  const openFilters = async () => { await whole(filter); await filter.click(); await whole(menu); };
  const chips = async () => { await openFilters(); const all = await menu.getByRole("menuitemcheckbox").evaluateAll((l) => l.map((e) => [...e.querySelectorAll("span")].map((s) => s.textContent).filter(Boolean).join(" ") + (e.getAttribute("aria-checked") === "true" ? "*" : ""))); await page.keyboard.press("Escape"); await menu.waitFor({ state: "detached" }); return all; };
  const offers = async (label) => (await chips()).some((c) => c.replace(/( \d+)?\*?$/, "") === label);
  // the Organize box: a popover in a layer of its own. `active` is the name of what has the focus, also inside our layers
  const pop = page.locator('[role=dialog][aria-label^="Organize "]'), box = (name) => pop.getByRole("checkbox", { name, exact: true }), title = pop.getByLabel(/^Title/), newName = pop.getByLabel("New category", { exact: true });
  const organize = async (id) => { await page.hover(`${S(id)} .avatar-card-image`); const b = page.locator(`${S(id)} .rx-fc-btn`); await whole(b); await b.click(); await whole(pop); };
  const checked = (name) => until(`${name} is ticked`, async () => (await box(name).getAttribute("aria-checked")) === "true" && !(await box(name).getAttribute("aria-busy")));
  /** The box and its card in one picture. */
  const popClip = async (id) => { const c = await page.$eval(S(id), (l) => { const r = l.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom }; }); return pop.evaluate((p, c) => { const r = p.getBoundingClientRect(), x = Math.max(0, Math.min(r.x, c.x) - 12), y = Math.max(0, Math.min(r.y, c.y) - 12); return { x, y, width: Math.max(r.right, c.right) - x + 12, height: Math.max(r.bottom, c.bottom) - y + 12 }; }, c); };
  const closed = () => pop.waitFor({ state: "detached" });
  /** Looks at every frame while the box is there: does it move in, and does it move out while nobody can use it any more? */
  const watchMotion = () => page.evaluate(() => {
    const m = window.__pop = { enter: false, exit: false }, look = () => {
      for (const host of document.body.children) { const p = host.shadowRoot?.querySelector('[role=dialog][aria-label^="Organize "]'); if (p && p.getAnimations().some((a) => a.playState === "running")) m[p.inert ? "exit" : "enter"] = true; }
      if (window.__pop === m) requestAnimationFrame(look);
    };
    look();
  });
  const motion = () => page.evaluate(() => window.__pop);
  const active = () => page.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a ? (a.getAttribute("aria-label") ?? a.labels?.[0]?.textContent ?? a.textContent ?? "").trim() : ""; });

  /** One run shows everything: when a wait throws, that step is counted as failed and the next one still runs. After the first failure nothing waits long. */
  const step = async (what, run) => {
    try { await run(); } catch (e) {
      check(`step "${what}" ran to its end`, false, e.message);
      ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30_000);
      for (const p of ctx.pages()) await p.keyboard.press("Escape").catch(() => {});
    }
  };
  let g, opa, store, pick, friendsLog; // set in one step, used in another
  await step("Friends page", async () => {
    // ════════ 1. Friends page: reveal of banned cards (NO links on those cards) ════════
    await page.goto("https://www.roblox.com/users/friends#!/friends", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(`${S(6)} a.rx-rv-link`, { timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll("ul.avatar-cards img.rx-rv-full").length === 2, null, { timeout: 15000 });
    const rv = (id) => page.$eval(S(id), (l) => ({
      link: l.querySelector("a.rx-rv-link")?.textContent ?? null, href: l.querySelector("a.rx-rv-link")?.getAttribute("href") ?? null,
      nameVisible: getComputedStyle(l.querySelector("div.avatar-name")).display !== "none", nameText: l.querySelector("div.avatar-name").textContent,
      // our "@name" stands right after Roblox's own label, which is hidden and never edited
      label1: [...l.querySelectorAll(".avatar-card-label")].find((e) => e.getClientRects().length)?.textContent ?? null,
      inactiveVisible: [...l.querySelectorAll(".avatar-card-label")].some((e) => e.textContent === "Inactive" && e.getClientRects().length), chip: l.querySelector(".rx-rv-chip")?.textContent ?? null,
      chipVisible: !!l.querySelector(".rx-rv-chip")?.getClientRects().length, blocked: !!l.querySelector(".icon-blocked"), disabled: !!l.querySelector(".avatar-card-container.disabled"),
      ...(() => { const i = [...l.querySelectorAll(".avatar-card-image img")].filter((e) => e.getClientRects().length); return { pictures: i.length, src: i[0]?.getAttribute("src"), fit: i[0] && getComputedStyle(i[0]).objectFit }; })(),
      opacity: getComputedStyle(l.querySelector(".avatar-card-container")).opacity, menu: !!l.querySelector(".avatar-card-menu .btn-generic-more-sm") }));
    const b6 = await rv(6), b17 = await rv(17);
    check("Friends page banned card: real display name as a link to /users/<id>/profile", b6.link === "QA Dn" && b6.href === "/users/6/profile" && b17.link === "Test Dn" && b17.href === "/users/17/profile", JSON.stringify([b6, b17]));
    check("...Roblox's 'Account Deleted' div hidden (not edited), '@username' in the first label", !b6.nameVisible && b6.nameText === "Account Deleted" && b6.label1 === "@qa" && b17.label1 === "@test", JSON.stringify(b6));
    check("...'Inactive' replaced by the Banned tag", !b6.inactiveVisible && b6.chip === "Banned" && b6.chipVisible, JSON.stringify(b6));
    check("...full-body picture rebuilt (no headshot crop), blocked/disabled look removed, Roblox's own menu kept", b6.pictures === 1 && b6.src === "https://tr.rbxcdn.com/rv6/420/420/Avatar/Png" && b6.fit === "contain" && !b6.blocked && !b6.disabled && b6.opacity === "1" && b6.menu, JSON.stringify(b6));
    check("...one users batch for exactly the two banned ids", usersPosts.length === 1 && JSON.stringify(usersPosts[0]) === "[6,17]", JSON.stringify(usersPosts));
    const n101 = await page.$eval(S(101), (l) => ({ name: l.querySelector("a.avatar-name").textContent, chip: !!l.querySelector(".rx-rv-chip"), link: !!l.querySelector(".rx-rv-link"), src: l.querySelector("img").getAttribute("src") }));
    check("normal cards untouched by the reveal", n101.name === "Zed Z" && !n101.chip && !n101.link && n101.src.startsWith("https://mock.invalid"), JSON.stringify(n101));
  });

  await step("Categorize", async () => {
    // ════════ 2. Categorize: bar, card controls, per-account start state ════════
    await filter.waitFor({ timeout: 8000 });
    const barPos = await page.evaluate(() => document.getElementById("rx-fc-bar").nextElementSibling?.matches("ul.hlist.avatar-cards"));
    check("filter/sort bar sits right above Roblox's grid", barPos);
    check("filters: Trusted, Online, In game, Banned 2 (nobody pinned yet: not offered; account 77's category and pins not shown)", JSON.stringify(await chips()) === JSON.stringify(["Trusted", "Online", "In game", "Banned 2"]), JSON.stringify(await chips()));
    g = await grid();
    check("every card has exactly one Organize button; nothing of account 77 (no star/heart/title/tag)", g.every((c) => c.btn === 1 && !c.star && !c.heart && c.title === null && !c.tags.length), JSON.stringify(g));
    check("no request for categorizing so far (no presence)", presenceCalls.length === 0, JSON.stringify(presenceCalls));
    opa = (sel) => page.$eval(sel, (b) => getComputedStyle(b).opacity);
    check("Organize button is quiet: invisible until the card is hovered", (await opa(`${S(102)} .rx-fc-btn`)) === "0");
    await page.hover(`${S(102)} .avatar-card-image`); await sleep(300);
    check("...and shows on hover", (await opa(`${S(102)} .rx-fc-btn`)) === "1");
    const geo = await page.$eval(`${S(102)} .rx-fc-btn`, (b) => { const r = b.getBoundingClientRect(), a = b.closest(".avatar").getBoundingClientRect(); return { w: r.width, h: r.height, inside: r.left >= a.left && r.right <= a.right && r.top >= a.top && r.bottom <= a.bottom }; });
    check("button is 28x28 and sits inside the avatar picture", geo.w === 28 && geo.h === 28 && geo.inside, JSON.stringify(geo));
    await page.mouse.move(5, 5);
  });

  await step("Popover keyboard flow", async () => {
    // ════════ 3. Popover keyboard flow ════════
    await page.focus(`${S(102)} .rx-fc-btn`); await sleep(300); // opacity transition (--rx-dur-1)
    check("keyboard focus shows the button", (await opa(`${S(102)} .rx-fc-btn`)) === "1");
    await watchMotion();
    await page.keyboard.press("Enter");
    await whole(pop);
    check("Enter opens the popover, aria-expanded set, focus on Pin", (await page.getAttribute(`${S(102)} .rx-fc-btn`, "aria-expanded")) === "true" && (await active()) === "Pin to top", await active());
    check("popover enters with the shared motion", (await motion()).enter, JSON.stringify(await motion()));
    await page.keyboard.press("Enter"); await checked("Pin to top");
    await page.keyboard.press("Tab"); check("Tab -> Best friend", (await active()) === "Best friend", await active());
    await page.keyboard.press("Space"); await checked("Best friend");
    await page.keyboard.press("Tab"); check("Tab -> Title field", (await active()).startsWith("Title"), await active());
    await page.keyboard.type("  duo   partner  ");
    await page.keyboard.press("Enter");
    await page.waitForFunction((s) => document.querySelector(s + " .rx-fc-title")?.textContent === "duo partner", S(102));
    await page.keyboard.press("Tab"); check("Tab -> Manage categories (no categories yet)", (await active()) === "Manage categories", await active());
    check("'No categories yet.' shown", (await pop.getByRole("group", { name: "Categories" }).innerText()).includes("No categories yet."));
    await page.keyboard.press("Tab"); check("focus is trapped: Tab from the last control wraps to Pin", (await active()) === "Pin to top", await active());
    await page.keyboard.press("Shift+Tab"); check("Shift+Tab wraps back to Manage", (await active()) === "Manage categories", await active());
    await page.keyboard.press("Enter");
    await newName.waitFor();
    check("Manage view: focus on Back", (await active()) === "Back", await active());
    await page.keyboard.press("Tab"); check("Tab -> new category name", (await active()) === "New category", await active());
    await whole(newName); // a key counts only in a field the user can see
    await page.keyboard.type("Best Friend"); await page.keyboard.press("Enter");
    const refused = pop.getByRole("status").filter({ hasText: /\S/ }); await refused.waitFor();
    check("the built-in name 'Best Friend' is refused with a message", /reserved/.test(await refused.innerText()));
    await newName.fill("Duo");
    await page.keyboard.press("Enter");
    await pop.getByLabel("Name of Duo", { exact: true }).waitFor(); await until("the name field is ready for the next one", async () => (await newName.inputValue()) === "" && (await active()) === "New category").catch(() => {});
    check("Enter adds the category; focus back in the name field for the next one", (await active()) === "New category", await active());
    await newName.fill("School");
    await pop.getByRole("radiogroup", { name: "Color of the new category" }).getByRole("radio", { name: "Rose" }).click();
    await pop.getByRole("button", { name: "Add", exact: true }).click();
    await pop.getByLabel("Name of School", { exact: true }).waitFor();
    const sch = await pop.getByRole("button", { name: "Color of School" }).evaluate((b) => getComputedStyle(b).backgroundColor);
    check("palette colour applied to the new category (Rose #be3455)", sch === "rgb(190, 52, 85)", sch);
    await sleep(300);
    await page.screenshot({ path: path.join(OUT, "fc-manage-light.png"), clip: await pop.evaluate((p) => { const r = p.getBoundingClientRect(); return { x: r.x - 12, y: r.y - 12, width: r.width + 24, height: r.height + 24 }; }) });
    await pop.getByRole("button", { name: "Back" }).focus(); await page.keyboard.press("Enter");
    await box("Duo").waitFor();
    check("Back returns to the main view, focus on Manage", (await active()) === "Manage categories", await active());
    await whole(box("Duo")); await box("Duo").focus(); await page.keyboard.press("Space");
    await page.waitForFunction((s) => [...document.querySelectorAll(s + " .rx-fc-tags>span")].some((t) => t.textContent === "Duo"), S(102));
    await sleep(300);
    await page.screenshot({ path: path.join(OUT, "fc-popover-light.png"), clip: await popClip(102) });
    await page.keyboard.press("Escape");
    await closed();
    check("Escape closes with the shared exit motion, out of reach while it leaves", (await motion()).exit, JSON.stringify(await motion()));
    await page.evaluate(() => { window.__pop = null; });
    check("...popover removed, focus back on the card's button, aria-expanded false", (await page.evaluate(() => document.activeElement?.classList.contains("rx-fc-btn") && document.activeElement.closest("li").id)) === "102" && (await page.getAttribute(`${S(102)} .rx-fc-btn`, "aria-expanded")) === "false");

    g = await grid(); const c102 = g.find((c) => c.id === 102);
    check("card shows star + heart, the Title under the name, the category tag", c102.star && c102.heart && c102.title === "duo partner" && JSON.stringify(c102.tags) === '["Duo"]', JSON.stringify(c102));
    const lay = await page.$eval(S(102), (l) => { const t = l.querySelector(".rx-fc-title"); return { afterName: t.previousElementSibling?.classList.contains("avatar-name-container"), tagsAfterLabels: l.querySelector(".rx-fc-tags").previousElementSibling?.classList.contains("avatar-card-label") }; });
    check("Title directly under the name, tags after Roblox's labels", lay.afterName && lay.tagsAfterLabels, JSON.stringify(lay));
    check("pinned-first (default sort): Amy (pinned) moves to the front via CSS order", (await visible())[0] === 102, (await visible()).join());
    const domOrder = await page.$$eval("ul.avatar-cards > li", (ls) => ls.map((l) => Number(l.id)));
    check("Roblox's list is never rebuilt: DOM order unchanged", domOrder.join() === "101,102,6,103,17,104", domOrder.join());
    store = await getStore(["roxtra.friends.pins@10", "roxtra.tags.cats@10", "roxtra.friends.pins@77", "roxtra.tags.cats@77", "roxtra.friends.pins", "roxtra.tags.cats"]);
    const my = store["roxtra.tags.cats@10"];
    check("saved per account @10: pins [102]; Best friend + Title + Duo for 102; categories Duo, School", JSON.stringify(store["roxtra.friends.pins@10"]) === "[102]" && my.titles?.[102] === "duo partner" && my.assign[102].includes("best") && my.defs.map((d) => d.name).join() === "Duo,School" && my.defs[1].color === "#be3455", JSON.stringify(store));
    check("account 77's data untouched; no unscoped keys", JSON.stringify(store["roxtra.friends.pins@77"]) === "[104,103]" && store["roxtra.tags.cats@77"].titles[101] === "boss77" && !("roxtra.friends.pins" in store) && !("roxtra.tags.cats" in store));
  });

  await step("Title is plain text", async () => {
    // ════════ 4. Title is plain text (HTML/script never becomes markup), capped ════════
    await organize(101);
    const evil = `<img src=x onerror="window.__pwned=1">`;
    await title.fill(evil); await title.press("Enter");
    await page.waitForFunction((s) => !!document.querySelector(s + " .rx-fc-title"), S(101));
    await sleep(300);
    const ev = await page.$eval(S(101), (l) => ({ text: l.querySelector(".rx-fc-title").textContent, kids: l.querySelector(".rx-fc-title").children.length, imgs: l.querySelectorAll(".rx-fc-title img").length, pwned: window.__pwned ?? null }));
    check("an HTML/script title is shown as text: no element created, nothing ran", ev.text === evil.slice(0, 24) && ev.kids === 0 && ev.imgs === 0 && ev.pwned === null, JSON.stringify(ev));
    await title.fill("x".repeat(40));
    check("title field caps at 24 characters as you type", (await title.inputValue()).length === 24);
    await title.fill("brother"); await title.press("Enter");
    await box("School").click(); await checked("School");
    await page.keyboard.press("Escape"); await closed();
    // a third person in Duo so the filters have something to tell apart
    await organize(104);
    await box("Duo").click(); await checked("Duo");
    await box("Pin to top").click(); await checked("Pin to top");
    await page.mouse.click(1100, 760); // outside click closes
    await closed();
    check("outside click closes the popover", true);
  });

  await step("Filters + sort", async () => {
    // ════════ 5. Filters + sort ════════
    pick = async (label) => {
      if (label === "All") { if ((await filter.innerText()).includes("(")) { await openFilters(); await menu.getByRole("menuitem", { name: "Clear filters" }).click(); await menu.waitFor({ state: "detached" }); } }
      else { await openFilters(); await menu.getByRole("menuitemcheckbox", { name: new RegExp(`^${label}\\b`) }).click(); await menu.waitFor({ state: "detached" }); }
      await sleep(120);
    };
    const sortBy = async (label) => { await page.locator("#rx-fc-bar").getByRole("button", { name: /^Sort: / }).click(); const it = page.getByRole("option", { name: label, exact: true }); await whole(it); await it.click(); await it.waitFor({ state: "detached" }); };
    // the button says how many filters are in use, the menu which one
    const pressed = (label) => until(`${label} is the filter in use`, async () => (await filter.innerText()) === "Filter (1)" && (await filter.getAttribute("aria-busy")) !== "true" && (await chips()).some((c) => c.startsWith(label) && c.endsWith("*")));
    check("filter counts follow the data", JSON.stringify(await chips()) === JSON.stringify(["Pinned 2", "Best friends 1", "Trusted", "Online", "In game", "Banned 2", "Duo 2", "School 1"]), JSON.stringify(await chips()));
    check("default sort: pinned first in pin order (Amy, Cy), then Roblox's order", (await visible()).join() === "102,104,101,6,103,17", (await visible()).join());
    const bar = fcBar, back = () => until("our Trusted is back", () => offers("Trusted"));
    const insertNative = () => bar.evaluate(el => el.insertAdjacentHTML("beforebegin",
      `<div id="native"><div class="container-header"><div class="chip-filters-container" style="display:flex;gap:8px;padding:12px 0">
      <button type="button" aria-pressed="true" style="border-radius:16px;padding:6px 12px;background:#222;color:white"><span>All</span></button>
      <button type="button" aria-pressed="false" style="border-radius:16px;padding:6px 12px"><span>Trusted</span></button>
    </div></div></div>`));
    const removeNative = () => page.locator("#native").evaluate(el => el.remove());
    await bar.evaluate(el => el.insertAdjacentHTML("beforebegin", '<button id="other" aria-pressed="false">Trusted</button>'));
    await sleep(120);
    check("unrelated Trusted button leaves the fallback available", await offers("Trusted"));
    await page.locator("#other").evaluate(el => el.remove());
    await insertNative(); await sleep(120);
    await page.locator(".friends-content").screenshot({ path: path.join(OUT, "trusted-native.png") });
    check("late native Trusted replaces just Roxtra Trusted without a request", !(await offers("Trusted")) && await page.locator("#native .chip-filters-container > button:visible").count() === 2 && trustedCalls === 0);
    await pick("School"); check("custom filter alongside native chips", (await visible()).join() === "101");
    await pick("All"); check("can clear custom filter with native chips present", (await visible()).length === 6);
    await removeNative(); await back();
    await pick("Pinned"); check("Pinned filter", (await visible()).join() === "102,104", (await visible()).join());
    await pick("Best friends"); check("Best friends filter", (await visible()).join() === "102", (await visible()).join());
    await pick("Duo"); check("category filter (Duo)", (await visible()).join() === "102,104", (await visible()).join());
    await pick("School"); check("category filter (School)", (await visible()).join() === "101", (await visible()).join());
    await pick("Banned"); check("Banned filter", (await visible()).join() === "6,17", (await visible()).join());
    check("filtering hides with CSS only: all 6 Roblox li still in the DOM", (await page.$$eval("ul.avatar-cards > li", (l) => l.length)) === 6);
    await pick("All");
    await sortBy("Name: A to Z");
    check("Sort by Name (A-Z, case-insensitive)", (await visible()).join() === "102,103,104,6,17,101", (await visible()).join());
    check("still no presence request", presenceCalls.length === 0);
    await pick("Online");
    await pressed("Online");
    check("Online: exactly ONE batched presence call for the ids on the page", presenceCalls.length === 1 && JSON.stringify([...presenceCalls[0]].sort((a, b) => a - b)) === "[6,17,101,102,103,104]", JSON.stringify(presenceCalls));
    check("Online filter (in game, Studio, online)", (await visible()).join() === "102,104,101", (await visible()).join());
    await pick("In game"); check("In game filter", (await visible()).join() === "101", (await visible()).join());
    // Trusted friends (WP3): one call the first time the chip is used, then a plain filter. The endpoint is a Guess (see trustedFriends in friends/lookups.ts), mocked here.
    check("no Trusted request before the chip is used", trustedCalls === 0);
    await pick("Trusted"); await pressed("Trusted");
    check("Trusted filter: ONE call, exactly the trusted friends", trustedCalls === 1 && (await visible()).join() === "102,103", trustedCalls + " " + (await visible()).join());
    check("Trusted now carries its count and is the one in use", (await chips()).includes("Trusted 2*"), JSON.stringify(await chips()));
    await pick("All"); await pick("Trusted");
    check("Trusted again: no second call (answer kept)", trustedCalls === 1);
    await insertNative(); await sleep(120);
    check("native Trusted clears the active fallback filter", !(await offers("Trusted")) && (await visible()).length === 6 && trustedCalls === 1);
    await removeNative(); await back();
    await pick("All"); await sortBy("Recently online");
    check("Recently online: in game, Studio, online, then offline in Roblox's order", (await visible()).join() === "101,104,102,6,103,17", (await visible()).join());
    check("...no second presence call", presenceCalls.length === 1);
    check("Online / In game now carry counts", (await chips()).join().includes("Online 3,In game 1,Banned 2"), JSON.stringify(await chips()));
    await sortBy("Pinned first");

    // screenshots of the grid, light + dark
    const gridShot = async (name) => { const r = await page.$eval(".friends-content", (e) => { const b = e.getBoundingClientRect(); return { x: b.x - 8, y: b.y - 8, width: b.width + 16, height: b.height + 16 }; }); await page.screenshot({ path: path.join(OUT, name), clip: r }); };
    await page.hover(`${S(103)} .avatar-card-image`); await sleep(250);
    await gridShot("fc-grid-light.png");
    await page.mouse.move(5, 5); await page.evaluate(() => { document.body.className = "rbx-body dark-theme"; }); await sleep(600);
    await gridShot("fc-grid-dark.png");
    await organize(102); await sleep(300);
    await page.screenshot({ path: path.join(OUT, "fc-popover-dark.png"), clip: await popClip(102) });
    await page.keyboard.press("Escape"); await closed();
    await page.evaluate(() => { document.body.className = "rbx-body light-theme"; });
  });

  await step("Roblox re-renders the list", async () => {
    // ════════ 6. Roblox re-renders the list ════════
    const before = { users: usersPosts.length, pres: presenceCalls.length, rn: renderPosts };
    await pick("Duo");
    await page.evaluate((html) => { document.querySelector("ul.avatar-cards").innerHTML = html; }, LIS);
    await page.waitForFunction(() => document.querySelectorAll("ul.avatar-cards .rx-fc-btn").length === 6 && document.querySelector('ul.avatar-cards > li[id="102"] .rx-fc-title')?.textContent === "duo partner" && document.querySelectorAll("ul.avatar-cards a.rx-rv-link").length === 2, null, { timeout: 8000 });
    check("after a full redraw: decorations, filter (Duo) and reveal are back", (await visible()).join() === "102,104" && (await grid()).find((c) => c.id === 102).heart, (await visible()).join());
    await page.evaluate((html) => { const li = document.querySelector('ul.avatar-cards > li[id="104"]'); const t = document.createElement("template"); t.innerHTML = html; li.replaceWith(t.content.firstChild); }, normal(FR[5]));
    await page.waitForFunction(() => !!document.querySelector('ul.avatar-cards > li[id="104"] .rx-fc-btn') && getComputedStyle(document.querySelector('ul.avatar-cards > li[id="104"]')).display !== "none");
    check("a single redrawn card is decorated and ordered again", (await visible()).join() === "102,104" && (await grid()).find((c) => c.id === 104).star);
    check("...with no new request", usersPosts.length === before.users && presenceCalls.length === before.pres && renderPosts === before.rn, JSON.stringify({ u: usersPosts.length, p: presenceCalls.length, r: renderPosts }));
    const once = await page.$$eval("ul.avatar-cards > li", (ls) => ls.every((l) => l.querySelectorAll(".rx-fc-btn").length === 1 && l.querySelectorAll(".rx-fc-title").length <= 1 && l.querySelectorAll(".rx-fc-tags").length <= 1 && l.querySelectorAll(".rx-rv-meta").length <= 1));
    check("never doubled", once);
    await pick("All");
  });

  await step("Other tabs", async () => {
    // ════════ 7. Other tabs: everything undone, observer gone ════════
    await page.evaluate((html) => { location.hash = "#!/following"; document.querySelector("ul.avatar-cards").innerHTML = html; }, FOLLOWING);
    await page.waitForFunction(() => !document.getElementById("rx-fc-bar"));
    await sleep(300);
    const fol = await page.evaluate(() => ({ btn: document.querySelectorAll(".rx-fc-btn,.rx-fc-title,.rx-fc-tags,.rx-fc-marks").length, order: [...document.querySelectorAll("ul.avatar-cards > li")].some((l) => l.style.order), hide: document.querySelectorAll("li[data-rx-out]").length, grid: document.querySelector("ul.avatar-cards").hasAttribute("data-rx-flex") }));
    check("Following tab: no bar, no card controls, no order/hide, list back to Roblox's layout", fol.btn === 0 && !fol.order && fol.hide === 0 && !fol.grid, JSON.stringify(fol));
    await page.evaluate(() => { const ul = document.querySelector("ul.avatar-cards"); ul.insertAdjacentHTML("beforeend", ul.firstElementChild.outerHTML.replace('id="301"', 'id="303"')); });
    await sleep(400);
    check("...and the observer is disconnected (a new card there stays untouched)", (await page.$$eval(".rx-fc-btn", (b) => b.length)) === 0);
    await page.evaluate((html) => { location.hash = "#!/friends"; document.querySelector("ul.avatar-cards").innerHTML = html; }, LIS);
    await page.waitForSelector("#rx-fc-bar"); await page.waitForFunction(() => document.querySelectorAll("ul.avatar-cards .rx-fc-btn").length === 6);
    check("back on Friends: bar and cards return (pinned first)", (await visible()).join() === "102,104,101,6,103,17", (await visible()).join());
  });

  await step("Reduced motion", async () => {
    // ════════ 8. Reduced motion: instant close ════════
    await page.emulateMedia({ reducedMotion: "reduce" });
    await organize(103);
    await page.keyboard.press("Escape");
    check("prefers-reduced-motion: the popover closes instantly", (await pop.count()) === 0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
  });

  await step("Home", async () => {
    // ════════ 9. Home: heart + Title on tiles (same store), live update, account separation ════════
    await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".friends-carousel-tile .rx-hm-title", { timeout: 10000 });
    const tileOf = (id) => page.$eval(`.friends-carousel-tile:has(a[href$="/users/${id}/profile"])`, (t) => ({
      heart: !!t.querySelector(".rx-hm-best"), title: t.querySelector(".rx-hm-title")?.textContent ?? null,
      afterLabels: t.querySelector(".rx-hm-title")?.previousElementSibling?.matches('[data-testid="friends-carousel-tile-labels"]') ?? null, order: t.parentElement.style.order }));
    const h102 = await tileOf(102), h101 = await tileOf(101), h103 = await tileOf(103);
    check("Home: Best friend heart + Title on Amy's tile, Title directly under the name", h102.heart && h102.title === "duo partner" && h102.afterLabels, JSON.stringify(h102));
    check("Home: Zed has his Title (brother) but no heart; account 77's 'boss77' and heart never shown", !h101.heart && h101.title === "brother" && !h103.heart && h103.title === null, JSON.stringify([h101, h103]));
    check("Home: pinned first (existing feature, same pins)", h102.order !== "" && Number(h102.order) < 0, JSON.stringify(h102));
    await sw.evaluate(async () => { const k = "roxtra.tags.cats@10"; const c = (await chrome.storage.local.get(k))[k]; c.titles[102] = "sis"; await chrome.storage.local.set({ [k]: c }); });
    await page.waitForFunction(() => document.querySelector('.friends-carousel-tile:has(a[href$="/users/102/profile"]) .rx-hm-title')?.textContent === "sis");
    check("Home follows a change made elsewhere without a reload", true);
    const homeShot = async (n) => { const el = await page.$(".react-friends-carousel-container"); await el.screenshot({ path: path.join(OUT, n) }); };
    await homeShot("fc-home-light.png");
    await page.evaluate(() => { document.body.className = "rbx-body dark-theme"; }); await sleep(400);
    await homeShot("fc-home-dark.png");

    friendsLog = apiLog.slice();
    check("no page errors on the Friends page and Home", errs.length === 0, errs.join(" | "));
    errs.length = 0; consoleOn = false; // the profile mock is a bare stand-in: other profile bundles log their aborted requests; only uncaught errors count there
  });

  await step("Profile", async () => {
    // ════════ 10. Profile: Best friend + Title beside the tags, changed in the same Organize box ════════
    const tags = page.locator("#rx-tags .row"), words = () => tags.locator(":scope > *").allInnerTexts().then((t) => t.map((x) => x.trim()));
    const says = (what, want) => until(what, async () => want(await words()));
    await page.goto("https://www.roblox.com/users/102/profile", { waitUntil: "domcontentloaded" });
    await tags.getByRole("button", { name: "Organize" }).waitFor({ timeout: 15000 });
    const prof = await words(), edit = tags.getByRole("button", { name: "Organize" }), openBox = async () => { await whole(edit); await edit.click(); await whole(pop); };
    await openBox();
    check("profile of a friend: the Title, Best friend (on), her category, then the button to change them", prof.join("|") === "sis|Best friend|Duo|Organize" && (await box("Best friend").getAttribute("aria-checked")) === "true", prof.join("|"));
    await box("Best friend").click();
    await says("the Best friend tag goes", (w) => !w.includes("Best friend"));
    await box("Best friend").focus(); await page.keyboard.press("Tab");
    check("Title edit: field focused", (await active()).startsWith("Title") && (await title.inputValue()) === "sis", await active());
    await title.fill("  big   sis "); await title.press("Enter");
    await says("the Title tag follows", (w) => w.includes("big sis"));
    store = await getStore(["roxtra.tags.cats@10"]);
    check("profile edits saved in the same per-account store (Best friend off, Title cleaned)", !store["roxtra.tags.cats@10"].assign[102]?.includes("best") && store["roxtra.tags.cats@10"].titles[102] === "big sis", JSON.stringify(store["roxtra.tags.cats@10"]));
    await box("Best friend").click(); await says("the Best friend tag is back", (w) => w.includes("Best friend"));
    await page.keyboard.press("Escape"); await closed();
    const pr = await tags.evaluate((r) => { const ks = [...r.children].map((c) => c.getBoundingClientRect()); const mid = (k) => k.top + k.height / 2; return { sameRow: ks.every((k) => Math.abs(mid(k) - mid(ks[0])) < 2), heights: ks.map((k) => Math.round(k.height)) }; });
    check("profile controls stand on one line with the tags, level with them, none taller than 28 px", pr.sameRow && Math.max(...pr.heights) <= 28, JSON.stringify(pr));
    await (await page.$(".user-profile-header")).screenshot({ path: path.join(OUT, "fc-profile-light.png") });
    await page.evaluate(() => { document.body.className = "rbx-body dark-theme"; }); await sleep(400);
    await (await page.$(".user-profile-header")).screenshot({ path: path.join(OUT, "fc-profile-dark.png") });
    await page.goto("https://www.roblox.com/users/105/profile", { waitUntil: "domcontentloaded" });
    const add = tags.getByRole("button", { name: "Category", exact: true });
    await add.waitFor({ timeout: 15000 }); await sleep(800);
    const strange = await words();
    await whole(add); await add.click(); await whole(pop);
    check("profile of someone who is not a friend: no Best friend / Title controls", strange.join("|") === "Category" && (await box("Duo").count()) === 1 && (await box("Best friend").count()) === 0 && (await box("Pin to top").count()) === 0 && (await title.count()) === 0, strange.join("|"));
    await page.keyboard.press("Escape"); await closed();
  });

  await step("Settings export / import carry the friend data, per account", async () => {
    // ════════ 11. Settings export / import carry the friend data, per account ════════
    const opt = await ctx.newPage();
    await opt.goto(`chrome-extension://${extId}/options/options.html#manage-settings`);
    await opt.waitForSelector("#export");
    const [dl] = await Promise.all([opt.waitForEvent("download"), opt.click("#export")]);
    const expPath = path.join(OUT, "fc-export.json"); await dl.saveAs(expPath); fileSeen = true;
    const exp = JSON.parse(fs.readFileSync(expPath, "utf8"));
    const fd = exp["roxtra.friendData"];
    check("export holds the settings AND the friend data of both accounts", typeof exp["friends.categorize"] === "boolean" && fd?.v === 1 && fd.accounts["10"].cats.titles["102"] === "big sis" && JSON.stringify(fd.accounts["10"].pins) === "[102,104]" && fd.accounts["77"].cats.titles["101"] === "boss77", JSON.stringify(fd));
    await sw.evaluate(async () => { await chrome.storage.local.remove(["roxtra.tags.cats@10", "roxtra.friends.pins@10"]); await chrome.storage.local.set({ "roxtra.friends.pins@10": [101] }); });
    await opt.setInputFiles("#file", expPath); await opt.waitForSelector("#imp[open]");
    const impText = await opt.textContent("#imp-body");
    store = await getStore(["roxtra.tags.cats@10", "roxtra.friends.pins@10", "roxtra.tags.cats@77"]);
    check("import merges it back: pins kept + added, categories, Best friend and Titles restored for account 10", JSON.stringify(store["roxtra.friends.pins@10"]) === "[101,102,104]" && store["roxtra.tags.cats@10"].titles["102"] === "big sis" && store["roxtra.tags.cats@10"].assign["102"].includes("best") && store["roxtra.tags.cats@10"].defs.length === 2, JSON.stringify(store));
    check("import summary mentions the friend data and does not count it as a skipped setting", /merged for 1 account/.test(impText) && !/skipped/.test(impText), impText);
    await opt.close();

    const bad = friendsLog.filter((l) => l.startsWith("ABORT") && /(presence|friends|users|avatar|thumbnails|apis)\.roblox\.com/.test(l) && !/\/v1\/users\/authenticated|\/home|catalog/.test(l));
    check("Friends page + Home: no Roblox API call was left unstubbed", bad.length === 0, bad.slice(0, 6).join(" | "));
    check("no uncaught page errors on the profile / options pages", errs.length === 0, errs.join(" | "));
  });
} catch (e) { console.log("FAIL  threw", e); results.push(false); }
finally { await ctx.close(); }
const badN = results.filter((x) => !x).length;
console.log(`\n${results.length - badN}/${results.length} passed`);
process.exit(badN ? 1 : 0);
