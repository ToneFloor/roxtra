// E2E for "show banned friends' real names and avatars" (setting friends.revealBanned). MOCK ONLY: no logged-in Roblox page was used.
// The Home page mirrors the REAL logged-in tile markup (docs/port/specs/live-selectors.md "/home", checked live 2026-12-16): label text "Account Deleted",
// the blocked placeholder picture (https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/150/150/UnapprovedImage/...) and both anchors to
// /users/<id>/profile. The native Friends page markup for a deleted friend is NOT verified (could not be loaded logged in): it uses a generic classic
// avatar-card list. Every Roblox host is stubbed; anything not stubbed is aborted and counted.
// Our name and picture stand NEXT to Roblox's own nodes, which are hidden. So every helper reads what is VISIBLE, never just the first match.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { parts, welcomed } from "./fixtures/profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-reveal-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 700 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const part = parts(results);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const api = (re, fn) => ctx.route(re, (r) => (r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: pre }) : fn(r)));
const OURS = "img[class*=rx-rv]"; // our picture on a card
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PLACEHOLDER = "https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/150/150/UnapprovedImage/Webp/noFilter";
const BANNED = { 6: ["qa", "QA Dn"], 17: ["test", "Test Dn"], 18: ["admin_old", "Admin Old"] };
// section 8: active (not banned) users behind "Unavailable" cards; 505 is an active user really named "Unavailable"
const ACTIVE = { 501: ["pal501", "Pal Five"], 505: ["Unavailable", "Unavailable"], 506: ["amy2", "Amy Two"], 507: ["late507", "Late Seven"], 511: ["five511", "Five Eleven"], 515: ["fifteen", "Fifteen"], 516: ["pal516", "Pal Sixteen"], 517: ["pal517", "Pal Seventeen"], 518: ["eighteen", "Eight Teen"], 521: ["Pal5", "Pal5"], 522: ["paltwo", "Pal Two2"] };
const BATCH_MISS = [518]; // the users batch leaves this one out
const UNRESOLVED = [502, 509, 510, 512]; // users GET answers 404
const SVG = (c, t = "") => `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><rect width="150" height="150" fill="${c}"/><text x="75" y="85" font-size="28" text-anchor="middle" fill="#fff">${t}</text></svg>`;
const NORMAL = Array.from({ length: 17 }, (_, i) => [i === 0 ? 101 : i === 1 ? 102 : 200 + i, ["Zed Z", "Amy"][i] ?? `Pal ${i}`]);

// Mirrors the real logged-in markup; the ONLY differences between a normal and a deleted tile are the label text and the picture src.
const tile = (id, dn, src) => `<div><div class="friends-carousel-tile"><div><button id="friend-tile-button" class="options-dropdown" type="button"><div class="flex flex-col"><div class="avatar avatar-card-fullbody" data-testid="avatar-card-container"><a class="avatar-card-link" href="https://www.roblox.com/users/${id}/profile"><span class="thumbnail-2d-container avatar-card-image"><img src="${src}" alt=""></span></a><div class="avatar-status"></div></div><a data-testid="friends-carousel-tile-labels" href="https://www.roblox.com/users/${id}/profile"><div class="text-title-small"><span class="text-truncate-end">${dn}</span></div></a></div></button></div></div></div>`;
const normalTile = ([id, dn]) => tile(id, dn, `https://mock.invalid/head${id % 5}.svg`);
const deletedTile = (id) => tile(id, "Account Deleted", PLACEHOLDER);
const ADD = `<div><div class="friends-carousel-tile"><div><div class="flex flex-col"><div class="add-friends-icon-container">+</div><a data-testid="friends-carousel-tile-labels" href="/users/friends"><div class="text-title-small"><span class="text-truncate-end">Add Friends</span></div></a></div></div></div></div>`;
const rowHtml = (banned) => ADD + normalTile(NORMAL[0]) + (banned ? deletedTile(6) + deletedTile(17) : "") + normalTile(NORMAL[1]) + NORMAL.slice(2).map(normalTile).join("") + (banned ? deletedTile(18) : "");
const HOME = (banned) => `<!doctype html><html><head><meta charset="utf-8"><title>Home (mock)</title><meta name="user-data" data-userid="10" data-name="me">
<style>body{margin:0;font:14px/1.4 Gotham,Arial,sans-serif;background:#f2f4f5;color:#393b3d}body.dark-theme{background:#191b1d;color:#e8e8e8}body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#bcbec8;--color-stroke-default:rgba(255,255,255,.12);--color-stroke-emphasis:rgba(255,255,255,.2);--color-action-sub-emphasis-background:#f7f7f8;--color-action-sub-emphasis-foreground:#202227}#HomeContainer{max-width:760px;margin:0 auto;padding:12px}
.section-title{font-size:20px;font-weight:700;margin:14px 0 8px}
.friends-carousel-container{display:flex}.friends-carousel-list-container-not-full{display:flex;gap:12px;overflow-x:auto;padding:4px;flex:1}
.friends-carousel-tile{flex:0 0 auto;width:90px;text-align:center}.avatar-card-image img{width:90px;height:90px;border-radius:50%;display:block;background:#bbb}
.flex{display:flex}.flex-col{flex-direction:column}button.options-dropdown{all:unset;cursor:pointer;display:block}.text-title-small{font-weight:600;margin-top:4px}.text-truncate-end{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}a{color:inherit;text-decoration:none}
.add-friends-icon-container{width:90px;height:90px;border-radius:50%;background:#d0d3d6;display:flex;align-items:center;justify-content:center;font-size:30px}</style></head>
<body class="rbx-body light-theme"><div id="HomeContainer"><div><div class="game-home-page-container"><div class="friend-carousel-container"><div><div class="react-friends-carousel-container"><h2 class="section-title">Friends (${NORMAL.length + (banned ? 3 : 0)})</h2><div class="friends-carousel-container"><div class="friends-carousel-list-container-not-full" id="list">${rowHtml(banned)}</div></div></div></div></div></div></div></div></body></html>`;

// Native Friends page: GENERIC classic avatar-card list (UNVERIFIED for a deleted friend) + #content
const card = (id, dn, src) => `<li class="list-item avatar-card"><div class="avatar-card-container"><div class="avatar-container"><a class="avatar-card-link" href="https://www.roblox.com/users/${id}/profile"><span class="thumbnail-2d-container avatar-card-image"><img src="${src}" alt=""></span></a></div><div class="avatar-card-caption"><span><a class="avatar-name text-overflow" href="https://www.roblox.com/users/${id}/profile">${dn}</a></span></div></div></li>`;
const FRIENDS_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Friends (mock)</title><meta name="user-data" data-userid="10" data-name="me"><style>body{margin:0;font:14px Arial;background:#f2f4f5;color:#393b3d}body.dark-theme{background:#191b1d;color:#e8e8e8}body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#bcbec8;--color-stroke-default:rgba(255,255,255,.12);--color-stroke-emphasis:rgba(255,255,255,.2);--color-action-sub-emphasis-background:#f7f7f8;--color-action-sub-emphasis-foreground:#202227}#content{max-width:760px;margin:0 auto;padding:12px}ul.hlist{display:flex;flex-wrap:wrap;gap:14px;list-style:none;padding:0}li.avatar-card{width:110px;text-align:center}.avatar-card-image img{width:100px;height:100px;border-radius:50%;background:#bbb;display:block;margin:0 auto}a{color:inherit;text-decoration:none}</style></head>
<body class="rbx-body light-theme"><div id="content"><h1>Friends</h1><ul class="hlist" id="flist">${card(101, "Zed Z", "https://mock.invalid/head1.svg")}${card(6, "Account Deleted", PLACEHOLDER)}${card(17, "Account Deleted", PLACEHOLDER)}${card(102, "Amy", "https://mock.invalid/head2.svg")}</ul></div></body></html>`;

// ── counters ──
let usersPosts = [], avatarGets = [], renderPosts = [], inflight = 0, maxInflight = 0, thumbCalls = 0, unexpected = [], friendsListCalls = 0, userGets = [];
let homeBanned = true;
const renderTry = {};
try {
  await ctx.route(/(roblox\.com|rbxcdn\.com)/, (r) => { if (!/^https:\/\/cdn\.foundation\.roblox\.com\/current\/fonts\/builder-sans\//.test(r.request().url())) unexpected.push(r.request().method() + " " + r.request().url()); /* our own pages use Roblox's font */ r.abort(); });
  await ctx.route("https://www.roblox.com/home*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME(homeBanned) }));
  await ctx.route("https://www.roblox.com/users/friends*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: FRIENDS_PAGE }));
  await ctx.route(/mock\.invalid\/head\d\.svg/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG(["#e57373", "#64b5f6", "#81c784", "#ffb74d", "#ba68c8"][Number(/head(\d)/.exec(r.request().url())[1])]) }));
  await ctx.route(/tr\.rbxcdn\.com\/180DAY-87249609/, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#8a8d91", "?") }));
  await ctx.route(/tr\.rbxcdn\.com\/rv(\d+)\//, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG(({ 6: "#2e7d32", 17: "#1565c0", 18: "#6a1b9a" })[/rv(\d+)\//.exec(r.request().url())[1]] ?? "#000", /rv(\d+)\//.exec(r.request().url())[1]) }));
  await api(/friends\.roblox\.com\/v1\/users\/10\/friends$/, (r) => { friendsListCalls++; json(r, { data: [{ id: 101, name: "", displayName: "Zed Z" }, { id: 6, name: "", displayName: "" }, { id: 17, name: "", displayName: "Account Deleted" }, { id: 102, name: "", displayName: "Amy" }] }); });
  await api(/presence\.roblox\.com\/v1\/presence\/users$/, (r) => json(r, { userPresences: [] }));
  await api(/apis\.roblox\.com\/search-landing-page-api\/v1\?/, (r) => json(r, { sorts: [] })); // the games played last, asked at the start of every Home (home/ask.feature.ts): no list, so the Continue row stays as it is
  await api(/users\.roblox\.com\/v1\/users\/authenticated$/, (r) => json(r, { id: 10, name: "me" }));
  await api(/users\.roblox\.com\/v1\/users$/, (r) => {
    const b = JSON.parse(r.request().postData()); usersPosts.push(b);
    const pal = Object.fromEntries(NORMAL.map(([id, name]) => [id, [`pal${id}`, name]])); // Roblox knows the names of normal friends too
    json(r, { data: b.userIds.filter((i) => (BANNED[i] && b.excludeBannedUsers === false) || (ACTIVE[i] && !BATCH_MISS.includes(i)) || pal[i]).map((i) => { const [name, displayName] = BANNED[i] ?? ACTIVE[i] ?? pal[i]; return { hasVerifiedBadge: false, id: i, name, displayName }; }) });
  });
  await api(/users\.roblox\.com\/v1\/users\/(\d+)$/, async (r) => { const id = Number(/users\/(\d+)$/.exec(r.request().url())[1]); userGets.push(id);
    if (UNRESOLVED.includes(id)) return json(r, { errors: [{ code: 3, message: "The user id is invalid." }] }, 404);
    if (id === 513 || id === 514) return json(r, { errors: [{ code: 0, message: "denied" }] }, id === 513 ? 403 : 400);
    if (id === 503) return json(r, { id, name: "Unavailable", displayName: "Unavailable", isBanned: false, created: "2015-01-01T00:00:00Z" }); // placeholder answer
    if (id === 504) return json(r, { id, name: "real504", displayName: "Real 504", created: "2015-01-01T00:00:00Z" }); // no isBanned
    if (id === 508) return json(r, { id: 999, name: "other999", displayName: "Other", isBanned: false }); // wrong id
    if (id === 507) await sleep(1500); // answered late: the card is recycled meanwhile
    json(r, { id, name: BANNED[id]?.[0] ?? ACTIVE[id]?.[0] ?? "x", displayName: BANNED[id]?.[1] ?? ACTIVE[id]?.[1] ?? "X", isBanned: !!BANNED[id], created: "2015-01-01T00:00:00Z", hasVerifiedBadge: false }); });
  await api(/avatar\.roblox\.com\/v2\/avatar\/users\/(\d+)\/avatar$/, (r) => {
    const id = Number(/users\/(\d+)\/avatar/.exec(r.request().url())[1]); avatarGets.push(id);
    json(r, { scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, playerAvatarType: "R15", bodyColor3s: { headColor3: "F2F3F3", torsoColor3: "635F62", rightArmColor3: "F2F3F3", leftArmColor3: "F2F3F3", rightLegColor3: "6E99CA", leftLegColor3: "6E99CA" }, assets: [{ id: 9000 + id, name: "Hat", assetType: { id: 8, name: "Hat" }, currentVersionId: 1 }] });
  });
  await api(/avatar\.roblox\.com\/v1\/users\/\d+\/avatar$/, (r) => json(r, { playerAvatarType: "R15", bodyColors: {}, scales: {}, assets: [] }));
  await api(/avatar\.roblox\.com\/v1\/avatar\/render$/, async (r) => {
    const b = JSON.parse(r.request().postData()); const uid = b.avatarDefinition.assets[0].id - 9000;
    renderPosts.push({ uid, cfg: b.thumbnailConfig, at: Date.now() });
    inflight++; maxInflight = Math.max(maxInflight, inflight);
    await sleep(250);
    renderTry[uid] = (renderTry[uid] ?? 0) + 1;
    inflight--;
    json(r, renderTry[uid] === 1 ? { targetId: 0, state: "Pending" } : { targetId: 0, state: "Completed", imageUrl: `https://tr.rbxcdn.com/rv${uid}/420/420/Avatar/Png` });
  });
  await api(/thumbnails\.roblox\.com\//, (r) => { const all = (/userIds=([\d,]+)/.exec(r.request().url())?.[1] ?? "").split(",").map(Number), ids = all.filter((i) => ACTIVE[i]);
    if (all.some((i) => BANNED[i])) thumbCalls++; // pictures Roblox blocks. The hover card's item pictures come from the same service and are fine
    json(r, { data: ids.map((i) => ({ targetId: i, state: "Completed", imageUrl: `https://tr.rbxcdn.com/act${i}/150/150/Avatar/Png` })) }); });
  await ctx.route(/tr\.rbxcdn\.com\/act\d+\//, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: SVG("#00897b", "A") }));
  await ctx.route(/images\.rbxcdn\.com\/unavailable-mock|mock\.invalid\/missing/, (r) => r.abort()); // a placeholder at an unknown URL; a photo that never loads
  await api(/apis\.roblox\.com\/user-profile-api|profile-insights-api|groups\.roblox\.com/, (r) => json(r, {}));

  await welcomed(ctx);
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_FAILED/.test(m.text())) errs.push("console: " + m.text()); });
  const tileSnap = (id) => page.$eval(`.friends-carousel-tile:has(a[href$="/users/${id}/profile"])`, (t) => {
    const seen = (sel) => [...t.querySelectorAll(sel)].filter((e) => e.checkVisibility()), labels = seen("[data-testid=friends-carousel-tile-labels] span.text-truncate-end"), imgs = seen("img");
    return { label: labels.map((e) => e.textContent).join("+"), src: imgs.map((e) => e.getAttribute("src")).join("+"), chip: t.querySelector(".rx-rv-chip")?.textContent ?? null, user: t.querySelector(".rx-rv-user")?.textContent ?? null,
      mark: t.getAttribute("data-rx-rv"), cls: imgs[0]?.className ?? "", nMeta: t.querySelectorAll(".rx-rv-meta").length,
      href: [...t.querySelectorAll("a")].map((a) => a.getAttribute("href")) };
  });
  // The row's own @usernames come from the same names service now. Off, so the counts below are the reveal's alone; both together are checked in section 5.
  await setSettings({ "home.usernames": false });
  /** A home page or friends list as new, for the part after one that stopped. */
  const home = () => page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" }).catch(() => {});
  let ok = true;

  // ════════ 1. Home: two deleted tiles on screen + one far off screen, normal tiles around them ════════
  ok = await part("Home", async () => {
  const normalBefore = {};
  await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".rx-rv-meta", { timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll(".rx-rv-meta").length === 3, null, { timeout: 8000 });
  for (const id of [101, 102, 202]) normalBefore[id] = await tileSnap(id);
  check("one users batch for all three banned ids (excludeBannedUsers:false)", usersPosts.length === 1 && JSON.stringify(usersPosts[0]) === JSON.stringify({ userIds: [6, 17, 18], excludeBannedUsers: false }), JSON.stringify(usersPosts));
  const t6 = await tileSnap(6), t17 = await tileSnap(17);
  check("labels replaced with the real display name; Banned chip; @username under it", t6.label === "QA Dn" && t6.chip === "Banned" && t6.user === "@qa" && t17.label === "Test Dn" && t17.chip === "Banned" && t17.user === "@test", JSON.stringify([t6, t17]));
  check("tile links unchanged (both anchors still /users/<id>/profile)", t6.href.length === 2 && t6.href.every((h) => h === "https://www.roblox.com/users/6/profile"), t6.href.join(","));
  check("exactly one meta block per tile", t6.nMeta === 1 && t17.nMeta === 1);
  await page.waitForFunction(() => [...document.querySelectorAll(".friends-carousel-tile img")].filter((i) => /rbxcdn\.com\/rv/.test(i.getAttribute("src"))).length === 2, null, { timeout: 15000 });
  const s6 = await tileSnap(6), s17 = await tileSnap(17), s18 = await tileSnap(18);
  check("on-screen pictures swapped to the rendered avatars (size/shape untouched)", s6.src === "https://tr.rbxcdn.com/rv6/420/420/Avatar/Png" && s17.src === "https://tr.rbxcdn.com/rv17/420/420/Avatar/Png" && /rx-rv-img/.test(s6.cls), JSON.stringify([s6.src, s17.src]));
  const sz = await page.$eval(`.friends-carousel-tile:has(a[href$="/users/6/profile"]) ${OURS}`, (i) => [i.getBoundingClientRect().width, i.getBoundingClientRect().height, getComputedStyle(i).borderRadius]);
  check("picture box is still 90x90 and round", sz[0] === 90 && sz[1] === 90 && sz[2] === "50%", sz.join(","));
  check("off-screen deleted tile: name revealed but picture NOT rendered yet (placeholder kept, no render, no avatar request)", s18.label === "Admin Old" && s18.src === PLACEHOLDER && !renderPosts.some((p) => p.uid === 18) && !avatarGets.includes(18), JSON.stringify(s18));
  check("renders are serialized: never more than one in flight", maxInflight === 1, `max=${maxInflight}`);
  check("renders use the 2D config and poll Pending -> Completed (2 POSTs per picture)", renderPosts.every((p) => p.cfg.thumbnailType === "2d" && p.cfg.thumbnailId === 1 && p.cfg.size === "420x420") && renderPosts.filter((p) => p.uid === 6).length === 2 && renderPosts.filter((p) => p.uid === 17).length === 2, JSON.stringify(renderPosts.map((p) => p.uid + ":" + p.cfg.thumbnailType)));
  const gap = renderPosts.find((p, i) => i > 0 && p.uid === renderPosts[0].uid)?.at - renderPosts[0].at;
  check("poll gap is about 1.5 s", gap >= 1400 && gap < 2600, `${gap} ms`);
  const order = renderPosts.map((p) => p.uid).join(",");
  check("the second picture starts only after the first finished (6,6,17,17)", order === "6,6,17,17", order);
  check("normal tiles untouched (no marker, no meta, picture and label as served)", Object.entries(normalBefore).every(([id, b]) => b.chip === null && b.mark === null && b.nMeta === 0 && !/rx-rv-img/.test(b.cls) && b.src.startsWith("https://mock.invalid/head") && !["QA Dn", "Test Dn"].includes(b.label)), JSON.stringify(normalBefore));
  check("normal tile labels as served", normalBefore[101].label === "Zed Z" && normalBefore[102].label === "Amy");

  // light screenshot of the row
  const shot = async (name) => { const el = await page.$(".react-friends-carousel-container"); await el.screenshot({ path: path.join(OUT, name) }); };
  await page.evaluate(() => { document.getElementById("list").scrollLeft = 0; });
  await shot("reveal-home-light.png");
  await page.evaluate(() => { document.body.className = "rbx-body dark-theme"; });
  await page.waitForTimeout(500); // theme transitions
  await shot("reveal-home-dark.png");
  await page.evaluate(() => { document.body.className = "rbx-body light-theme"; });

  });
  ok = await part("Home: a picture further along", async () => {
  // scroll the off-screen tile into view: its picture is rendered then (and only then)
  await page.evaluate(() => { document.getElementById("list").scrollLeft = 99999; });
  await page.waitForSelector(`.friends-carousel-tile:has(a[href$="/users/18/profile"]) ${OURS}[src*="rbxcdn.com/rv18"]`, { timeout: 15000 });
  check("scrolled into view: that picture is now rendered (2 POSTs), still one at a time", renderPosts.filter((p) => p.uid === 18).length === 2 && maxInflight === 1 && usersPosts.length === 1);

  });
  if (!ok) await home();
  ok = await part("Home: Roblox draws the row again", async () => {
  // ── Roblox re-renders the whole row (React): fresh nodes, placeholder + "Account Deleted" again ──
  const before = { users: usersPosts.length, av: avatarGets.length, rn: renderPosts.length };
  await page.evaluate((html) => { document.getElementById("list").innerHTML = html; }, rowHtml(true));
  await page.waitForFunction(() => document.querySelectorAll(".rx-rv-meta").length === 3 && [...document.querySelectorAll(".friends-carousel-tile img")].filter((i) => /rbxcdn\.com\/rv/.test(i.getAttribute("src"))).length >= 1, null, { timeout: 8000 });
  await page.evaluate(() => { document.getElementById("list").scrollLeft = 0; });
  await page.waitForFunction(() => [...document.querySelectorAll(".friends-carousel-tile img")].filter((i) => /rbxcdn\.com\/rv/.test(i.getAttribute("src"))).length === 3, null, { timeout: 8000 });
  const r6 = await tileSnap(6);
  check("after Roblox redrew the whole row: names + pictures back from memory", r6.label === "QA Dn" && r6.src.includes("/rv6/") && r6.chip === "Banned", JSON.stringify(r6));
  check("...with no new users / avatar / render request", usersPosts.length === before.users && avatarGets.length === before.av && renderPosts.length === before.rn, `users ${usersPosts.length} av ${avatarGets.length} rn ${renderPosts.length}`);
  // React resets only the text and the picture of one tile (same nodes)
  await page.evaluate(() => { const t = document.querySelector('.friends-carousel-tile:has(a[href$="/users/17/profile"])'); t.querySelector("span.text-truncate-end").firstChild.data = "Account Deleted"; t.querySelector("img").setAttribute("src", "https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/150/150/UnapprovedImage/Webp/noFilter"); });
  await sleep(300);
  await page.waitForSelector(`.friends-carousel-tile:has(a[href$="/users/17/profile"]) ${OURS}[src*="/rv17/"]`, { timeout: 8000 });
  const r17 = await tileSnap(17);
  check("a tile whose text/picture React reset in place is painted again, one meta block", r17.label === "Test Dn" && /^[^+]*\/rv17\/[^+]*$/.test(r17.src) && r17.nMeta === 1 && usersPosts.length === before.users && renderPosts.length === before.rn);

  });
  if (!ok) await home();

  // ════════ 2. Hover peek on a deleted tile ════════
  ok = await part("Hover peek", async () => {
  const rn0 = renderPosts.length, av0 = avatarGets.length;
  await page.hover('.friends-carousel-tile:has(a[href$="/users/6/profile"]) a.avatar-card-link');
  const peek = page.locator("#rx-peek:popover-open"), said = (sel) => peek.locator(sel).first().textContent({ timeout: 1000 }).catch(() => null);
  await peek.locator('.pic img[src*="rv6"]').waitFor({ timeout: 10000 }).catch(() => {}); // the two checks say what is missing; the sections after this one still run
  const pk = { dn: await said(".name"), un: await said(".at"), chip: await peek.locator(".k-bg").allTextContents().then((t) => t.find((x) => x === "Banned") ?? null), src: await peek.locator(".pic img").first().getAttribute("src", { timeout: 1000 }).catch(() => null) };
  check("peek on a deleted friend: real name, @username, Banned chip, rendered avatar", pk.dn === "QA Dn" && pk.un === "@qa" && pk.chip === "Banned" && pk.src === "https://tr.rbxcdn.com/rv6/420/420/Avatar/Png", JSON.stringify(pk));
  check("peek reused the cached picture (no new render) and never asked the blocked thumbnail API", pk.src !== null && renderPosts.length === rn0 && thumbCalls === 0 && avatarGets.length === av0, `thumb ${thumbCalls}`);
  await page.screenshot({ path: path.join(OUT, "reveal-peek.png"), clip: { x: 0, y: 0, width: 1100, height: 520 } });
  await page.mouse.move(5, 650); await page.waitForTimeout(500);

  });
  if (!ok) await home();

  // ════════ 3. Reload: pictures come from the per-account cache, names from one new users lookup ════════
  ok = await part("Reload", async () => {
  const stored = await sw.evaluate(async () => (await chrome.storage.local.get(null)));
  const keys = Object.keys(stored).filter((k) => k.startsWith("roxtra.reveal.img"));
  check("picture cache is per account (roxtra.reveal.img@10) holding the three ids; no unscoped key", keys.join() === "roxtra.reveal.img@10" && Object.keys(stored["roxtra.reveal.img@10"]).sort().join() === "17,18,6", keys.join());
  const e6 = stored["roxtra.reveal.img@10"]["6"];
  check("entry = avatar definition hash + https CDN url + time", /^[0-9a-f]{16}$/.test(e6.k) && e6.u === "https://tr.rbxcdn.com/rv6/420/420/Avatar/Png" && Math.abs(e6.t - Date.now()) < 120000);
  const sess = await page.evaluate(() => JSON.stringify({ ...sessionStorage }));
  check("and nothing of it in the page's own storage: Roblox's scripts can read that (0.8.0 kept a copy per tab there)", !/rbxcdn|reveal/.test(sess), sess.slice(0, 200));
  const mark = { users: usersPosts.length, av: avatarGets.length, rn: renderPosts.length };
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll(".rx-rv-meta").length === 3 && [...document.querySelectorAll(".friends-carousel-tile img")].filter((i) => /rbxcdn\.com\/rv/.test(i.getAttribute("src"))).length === 2, null, { timeout: 10000 });
  check("reload: one more users batch (a page view), zero avatar definition fetches, zero renders", usersPosts.length === mark.users + 1 && avatarGets.length === mark.av && renderPosts.length === mark.rn, `users +${usersPosts.length - mark.users}, av +${avatarGets.length - mark.av}, render +${renderPosts.length - mark.rn}`);

  });

  // ════════ 4. Setting OFF: the page is left exactly as Roblox serves it, nothing requested ════════
  ok = await part("Setting off", async () => {
  await setSettings({ "friends.revealBanned": false });
  const m2 = { users: usersPosts.length, av: avatarGets.length, rn: renderPosts.length };
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-rx-tile]", { timeout: 10000 }); await page.waitForTimeout(1200);
  const off = await tileSnap(6);
  check("setting off: label and picture untouched, no chip", off.label === "Account Deleted" && off.src === PLACEHOLDER && off.chip === null && off.mark === null, JSON.stringify(off));
  check("setting off: zero users / avatar / render requests", usersPosts.length === m2.users && avatarGets.length === m2.av && renderPosts.length === m2.rn);
  // turning it back on while the page is open (live setting change)
  await setSettings({ "friends.revealBanned": true });
  await page.waitForFunction(() => document.querySelectorAll(".rx-rv-meta").length === 3, null, { timeout: 10000 });
  check("turning it on again takes effect without a reload", (await tileSnap(6)).label === "QA Dn");
  await setSettings({ "friends.revealBanned": false });
  await page.waitForFunction(() => document.querySelectorAll(".rx-rv-meta").length === 0, null, { timeout: 10000 });
  const back = await tileSnap(6);
  check("turning it off restores the original label and picture", back.label === "Account Deleted" && back.src === PLACEHOLDER && back.mark === null, JSON.stringify(back));
  await setSettings({ "friends.revealBanned": true });

  });
  if (!ok) await setSettings({ "friends.revealBanned": true });

  // ════════ 5. No banned friend on the page: zero extra requests ════════
  ok = await part("No banned friend", async () => {
  homeBanned = false;
  const m3 = { users: usersPosts.length, av: avatarGets.length, rn: renderPosts.length, th: thumbCalls };
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-rx-tile]", { timeout: 10000 }); await page.waitForTimeout(1500);
  check("only normal tiles: no users lookup, no avatar, no render", usersPosts.length === m3.users && avatarGets.length === m3.av && renderPosts.length === m3.rn && (await page.locator(".rx-rv-meta").count()) === 0);
  });
  homeBanned = true;

  // ── only the reveal is on (every other Home feature off): it still works and leaves the row alone ──
  await part("the reveal alone", async () => {
  await setSettings({ "home.usernames": false, "home.status": false, "home.pins": false, "home.privacy": false, "home.playtime": false, "home.continueAccurate": false, "home.continuePrivate": false, "friends.categorize": false });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll(".rx-rv-meta").length === 3, null, { timeout: 10000 });
  const decor = await page.$$eval("[data-rx-tile],.rx-pin,.rx-home-meta,#rx-home", (e) => e.map((n) => n.className || n.id));
  check("reveal alone: names revealed, but no Home decoration (no tile classes, pin buttons, panel)", decor.length === 0 && (await tileSnap(6)).label === "QA Dn", JSON.stringify(decor.slice(0, 5)));
  });
  await setSettings({ "home.usernames": true, "home.status": true, "home.pins": true, "home.playtime": true, "friends.categorize": true });
  // both features ask the names service: Roblox still gets one question per person, and the @username stands there once
  await part("the reveal with the usernames", async () => {
  const m5 = usersPosts.length;
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll(".rx-rv-meta").length === 3 && document.querySelectorAll(".rx-hm-user").length > 2, null, { timeout: 10000 });
  await sleep(500);
  const both = usersPosts.slice(m5).flatMap((b) => b.userIds), ats = await page.$eval('.friends-carousel-tile:has(a[href$="/users/6/profile"])', (t) => [...t.querySelectorAll("div")].filter((e) => !e.children.length && e.textContent === "@qa" && e.checkVisibility()).length);
  check("with the row's own @usernames on: every banned id is still asked for once, and @qa is shown once", [6, 17, 18].every((i) => both.filter((x) => x === i).length === 1) && usersPosts.slice(m5).every((b) => b.excludeBannedUsers === false) && ats === 1, JSON.stringify([both, ats]));

  });

  // ════════ 6. Native Friends page (generic markup, UNVERIFIED) ════════
  ok = await part("The Friends page", async () => {
  await sw.evaluate(async () => { const k = "roxtra.reveal.img@10"; await chrome.storage.local.remove(k); });
  const m4 = { users: usersPosts.length, rn: renderPosts.length, fl: friendsListCalls };
  await page.goto("https://www.roblox.com/users/friends", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll("#flist .rx-rv-meta").length === 2, null, { timeout: 10000 });
  const nat = await page.$$eval("#flist li", (ls) => ls.map((l) => { const seen = (sel) => [...l.querySelectorAll(sel)].filter((e) => e.checkVisibility()), names = seen("a.avatar-name");
    return { label: names.map((a) => a.textContent).join("+"), href: names[0]?.getAttribute("href") ?? null, src: seen("img")[0]?.getAttribute("src") ?? "", chip: l.querySelector(".rx-rv-chip")?.textContent ?? null, user: l.querySelector(".rx-rv-user")?.textContent ?? null }; }));
  check("native list: both deleted cards show the real name + chip + @username; normal cards untouched", nat[1].label === "QA Dn" && nat[1].href.endsWith("/users/6/profile") && nat[1].chip === "Banned" && nat[1].user === "@qa" && nat[2].label === "Test Dn" && nat[0].label === "Zed Z" && nat[0].chip === null && nat[3].label === "Amy" && nat[0].src.startsWith("https://mock.invalid"), JSON.stringify(nat));
  await page.waitForFunction(() => [...document.querySelectorAll("#flist img")].filter((i) => /rbxcdn\.com\/rv/.test(i.getAttribute("src"))).length === 2, null, { timeout: 20000 });
  check("native list: pictures rendered (cache cleared, so this was a real serialized render) with at most one in flight", maxInflight === 1 && renderPosts.length > m4.rn);
  check("native list: one users batch for the page", usersPosts.length === m4.users + 1 && JSON.stringify(usersPosts.at(-1).userIds) === "[6,17]");
  await page.screenshot({ path: path.join(OUT, "reveal-friends-light.png"), clip: { x: 0, y: 0, width: 1100, height: 330 } });
  await page.evaluate(() => { document.body.className = "rbx-body dark-theme"; });
  await page.waitForTimeout(500); // theme transitions
  await page.screenshot({ path: path.join(OUT, "reveal-friends-dark.png"), clip: { x: 0, y: 0, width: 1100, height: 330 } });
  await page.evaluate(() => { document.body.className = "rbx-body light-theme"; });
  // (the floating panel no longer lists friends: WP3 removed its Friends tab, so there is no second list to reveal here)

  });
  const list = async () => { await page.goto("https://www.roblox.com/users/friends", { waitUntil: "domcontentloaded" }).catch(() => {}); await page.evaluate((css) => document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`), FCSS).catch(() => {}); };

  // ════════ 7. Banned Friends/Requests card (REAL markup, live 2026-12-17: no link on the picture): same picture link as a normal friend ════════
  // The avatar box is left unpositioned here so the extension's own CSS is what keeps the link inside it (off Accept/Ignore); Accept/Ignore are mocked.
  const fcard = (id) => `<li id="${id}" class="list-item avatar-card"><div class="avatar-card-container disabled"><div class="avatar-card-content"><div class="avatar avatar-card-fullbody"><span class="thumbnail-2d-container icon-blocked avatar-card-image"><img src="${PLACEHOLDER}" alt=""></span><div class="avatar-status"></div></div><div class="avatar-card-caption"><span><div class="avatar-name-container"><div class="text-overflow avatar-name">Account Deleted</div></div><div class="avatar-card-label">@Account Deleted</div><div class="avatar-card-label">Inactive</div></span></div><div class="avatar-card-btns"><button type="button">Accept</button><button type="button">Ignore</button></div></div></div></li>`;
  const FCSS = ".avatar-card-fullbody{width:100px;height:100px;margin:0 auto}.avatar-card-container.disabled{pointer-events:none}.avatar-card-btns{display:flex;justify-content:center;gap:4px}";
  if (!ok) await list();
  ok = await part("Banned cards", async () => {
  await page.evaluate(([html, css]) => { document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`); document.getElementById("flist").insertAdjacentHTML("beforeend", html); }, [fcard(18), FCSS]);
  const pic = (id) => page.$eval(`li[id="${id}"]`, (l) => {
    l.scrollIntoView(); const a = l.querySelector("a.rx-rv-pic"), box = l.querySelector(".avatar-card-fullbody"), b = box.getBoundingClientRect();
    const seen = (sel) => [...l.querySelectorAll(sel)].find((e) => e.checkVisibility()), hit = (x, y) => document.elementFromPoint(x, y), cx = b.x + b.width / 2, cy = b.y + b.height / 2, r = b.width / 2 - 3;
    return { n: l.querySelectorAll("a.rx-rv-pic").length, href: a?.getAttribute("href") ?? null, name: l.querySelector("a.rx-rv-link")?.getAttribute("href") ?? null, label: a?.getAttribute("aria-label") ?? null,
      inBox: !!a && a.parentElement === box, tab: a?.tabIndex ?? null, meta: l.querySelectorAll(".rx-rv-meta").length, src: seen("img")?.getAttribute("src") ?? null, at: seen(".avatar-card-label")?.textContent ?? null,
      circle: [[cx, cy], [cx - r, cy], [cx + r, cy], [cx, cy - r], [cx, cy + r]].map(([x, y]) => hit(x, y)?.closest("a")?.className ?? null),
      btns: [...l.querySelectorAll(".avatar-card-btns button")].map((q) => { const s = q.getBoundingClientRect(); return hit(s.x + s.width / 2, s.y + s.height / 2) === q; }) };
  });
  const linked = (p, id) => p.n === 1 && p.inBox && p.href === `/users/${id}/profile` && p.name === p.href && p.circle.every((c) => c === "rx-rv-pic") && p.btns.length === 2 && p.btns.every(Boolean);
  await page.waitForSelector('li[id="18"] a.rx-rv-pic', { timeout: 10000 });
  const p18 = await pic(18);
  check("banned card picture: one link to the same /users/<id>/profile as the name, the whole circle clicks it, Accept/Ignore still hit themselves", linked(p18, 18) && p18.label === "Admin Old" && p18.tab === 0, JSON.stringify(p18));
  await page.$$eval('li[id="18"] img', (l) => { for (const i of l) i.style.display = "none"; });
  check("...the circle still clicks through with no picture loaded", linked(await pic(18), 18));
  await page.$$eval('li[id="18"] img', (l) => { for (const i of l) i.style.display = ""; });
  await page.evaluate(() => { window.__rxNav = null; document.getElementById("flist").addEventListener("click", (e) => { e.preventDefault(); window.__rxNav = { pic: e.target.matches("a.rx-rv-pic"), href: e.target.href }; }, { once: true }); });
  await page.focus('li[id="18"] a.rx-rv-pic');
  const ring = await page.$eval('li[id="18"] a.rx-rv-pic', (a) => { const c = getComputedStyle(a); return [document.activeElement === a, c.outlineStyle, c.outlineOffset, c.borderRadius]; });
  await page.keyboard.press("Enter");
  const nav = await page.evaluate(() => window.__rxNav);
  check("...keyboard: it takes focus with a round ring drawn inside the circle, and Enter opens the profile like a native link", nav?.pic && nav.href === "https://www.roblox.com/users/18/profile" && ring[0] && ring[1] !== "none" && ring[2] === "-2px" && ring[3] === "50%", JSON.stringify([nav, ring]));
  await page.$eval('li[id="18"] .avatar-card-container', (c) => c.classList.add("disabled")); // React puts the disabled look back
  const pd = await pic(18); // (the mock's disabled look also blocks the buttons, so only the circle is checked here)
  check("...still clickable when Roblox re-disables the card", pd.n === 1 && pd.circle.every((c) => c === "rx-rv-pic"), JSON.stringify(pd));
  await page.$eval('li[id="18"] .avatar-card-container', (c) => c.classList.remove("disabled"));
  await page.$eval('li[id="18"]', (l) => l.querySelector(".avatar-card-caption").append(l.querySelector("a.rx-rv-pic").cloneNode()));
  await page.waitForFunction(() => document.querySelectorAll('li[id="18"] a.rx-rv-pic').length === 1, null, { timeout: 5000 });
  // React redraws from its own data: the new nodes carry nothing of ours
  const redraw = (sel) => page.$eval(`li[id="18"] ${sel}`, (el, src) => {
    const n = el.cloneNode(true);
    for (const x of n.querySelectorAll("[class*=rx-rv]")) x.remove();
    for (const x of n.querySelectorAll("[data-rx-rv-was]")) x.removeAttribute("data-rx-rv-was");
    const box = n.matches(".avatar-card-image") ? n : n.querySelector(".avatar-card-image");
    box.className = "thumbnail-2d-container icon-blocked avatar-card-image"; box.querySelector("img").setAttribute("src", src);
    el.replaceWith(n);
  }, PLACEHOLDER);
  const whole18 = () => page.waitForFunction((o) => document.querySelector('li[id="18"] .avatar-card-fullbody > a.rx-rv-pic') && /rv18/.test(document.querySelector(`li[id="18"] ${o}`)?.getAttribute("src") ?? ""), OURS, { timeout: 5000 });
  await redraw(".avatar-card-image"); await whole18();
  await redraw(".avatar-card-fullbody"); await whole18();
  check("...an extra link, a replaced picture and a redrawn avatar box still leave exactly one link, in the box", linked(await pic(18), 18));
  // recycled for other banned users: React changes ONLY the li id (same placeholder, same text), so nothing of the old user may stay
  const recycle = (from, to) => page.$eval(`li[id="${from}"]`, (l, to) => { l.id = String(to); }, to);
  await recycle(18, 6);
  await page.waitForFunction(() => document.querySelector('li[id="6"] a.rx-rv-pic')?.getAttribute("href") === "/users/6/profile" && /rv6\//.test(document.querySelector('li[id="6"] img[class*=rx-rv]')?.getAttribute("src") ?? ""), null, { timeout: 5000 });
  const p6 = await pic(6);
  check("id-only recycle: picture link, name link, @username and picture all belong to the new user", linked(p6, 6) && p6.label === "QA Dn" && p6.at === "@qa" && p6.meta === 1, JSON.stringify(p6));
  await recycle(6, 19); // a user the lookup does not know: the card must fall back to Roblox's own look, not keep user 6
  await page.waitForFunction(() => !document.querySelector('li[id="19"] a.rx-rv-pic, li[id="19"] a.rx-rv-link'), null, { timeout: 5000 }); await sleep(1500);
  const p19 = await pic(19);
  check("id-only recycle to an unknown user: no link, picture, name or chip of the old user left", p19.n === 0 && p19.name === null && p19.meta === 0 && p19.src === PLACEHOLDER && p19.at === "@Account Deleted" && p19.circle.every((c) => c === null), JSON.stringify(p19));
  await recycle(19, 17);
  await page.waitForFunction(() => document.querySelector('li[id="17"] a.rx-rv-pic')?.getAttribute("href") === "/users/17/profile", null, { timeout: 5000 });
  check("...and revealed again when it becomes a known banned user", linked(await pic(17), 17));
  // recycled for a normal friend: React swaps in its own picture and name links
  await page.$eval('li[id="17"]', (l) => {
    l.id = "103"; const s = l.querySelector(".avatar-card-image"), a = Object.assign(document.createElement("a"), { className: "avatar-card-link", href: "/users/103/profile" });
    s.replaceWith(a); a.innerHTML = '<span class="thumbnail-2d-container avatar-card-image"><img src="https://mock.invalid/head3.svg" alt=""></span>'; // React cannot reparent: fresh nodes
    l.querySelector(".avatar-card-container").className = "avatar-card-container"; // not greyed out any more: React writes the whole class
    l.querySelector(".avatar-card-label").firstChild.data = "@bo"; // and the new @username into its own text node
    l.querySelector("div.avatar-name").replaceWith(Object.assign(document.createElement("a"), { className: "text-overflow avatar-name", href: "/users/103/profile", textContent: "bo" }));
  });
  await page.waitForFunction(() => !document.querySelector('li[id="103"] a.rx-rv-pic, li[id="103"] a.rx-rv-link'), null, { timeout: 5000 });
  const p103 = await pic(103);
  check("recycled for a normal friend: our links and chip are gone, Roblox's own link takes the clicks", p103.n === 0 && p103.meta === 0 && p103.src.startsWith("https://mock.invalid") && p103.at === "@bo" && !(await page.$('li[id="103"][data-rx-rv], li[id="103"] [data-rx-rv-was], li[id="103"] [class*="rx-rv"], li[id="103"] [class*="rx-was-"]')) && p103.circle.every((c) => c === "avatar-card-link") && p103.btns.every(Boolean), JSON.stringify(p103));

  });
  if (!ok) await list();

  // ════════ 8. "Unavailable" cards (someone else's Friends tab, owner's screenshot 2026-12-17): grey, no links, "Unavailable" / "@Unavailable" /
  // "Offline", a placeholder picture at a URL we do not know. Unavailable is NOT banned: only users GET isBanned === true earns the Banned tag.
  const UNAV = "https://images.rbxcdn.com/unavailable-mock.png";
  const ucard = (id, src = UNAV) => fcard(id).replace(/<div class="avatar-card-btns">.*?<\/div>/, "").replace(">Account Deleted<", ">Unavailable<")
    .replace("@Account Deleted", "@Unavailable").replace(">Inactive<", ">Offline<").replace(PLACEHOLDER, src);
  const ustate = (id) => page.$eval(typeof id === "number" ? `li[id="${id}"]` : id, (l) => {
    const vis = (e) => !!e && getComputedStyle(e).display !== "none", labs = [...l.querySelectorAll(".avatar-card-label")].filter(vis);
    return { name: vis(l.querySelector("div.avatar-name")) ? l.querySelector("div.avatar-name").textContent : null, link: l.querySelector("a.rx-rv-link")?.textContent ?? null,
      href: l.querySelector("a.rx-rv-link")?.getAttribute("href") ?? null, pic: l.querySelector("a.rx-rv-pic")?.getAttribute("href") ?? null, at: labs[0]?.textContent ?? null,
      second: labs[1]?.textContent ?? null, chip: l.querySelector(".rx-rv-chip")?.textContent ?? null, src: [...l.querySelectorAll("img")].filter(vis).map((i) => i.getAttribute("src")).join("+") || null, own: l.querySelectorAll("img[class*=rx-rv]").length, nimg: l.querySelectorAll("img").length,
      disabled: !!l.querySelector(".avatar-card-container.disabled"), mark: l.getAttribute("data-rx-rv") };
  });
  const intact = (u) => u.name === "Unavailable" && u.link === null && u.pic === null && u.at === "@Unavailable" && u.second === "Offline" && u.chip === null && u.src === UNAV && u.disabled && u.mark === null;
  ok = await part("Unavailable cards", async () => {
  const g0 = userGets.length;
  await page.evaluate((html) => document.getElementById("flist").insertAdjacentHTML("beforeend", html),
    ucard(501, PLACEHOLDER) + ucard(18) + [502, 503, 504, 508].map((id) => ucard(id)).join("") + ucard(511).replace(/<img[^>]*>/, "") + card(505, "Unavailable", "https://mock.invalid/head4.svg") + card(506, "Amy Two", "https://mock.invalid/missing.png"));
  for (const [id, src] of [[501, "act501"], [18, "/rv18/"], [511, "act511"]]) { // a picture is only made for a card you can see
    await page.$eval(`li[id="${id}"]`, (l) => l.scrollIntoView({ block: "center" }));
    await page.waitForSelector(`li[id="${id}"] ${OURS}[src*="${src}"]`, { timeout: 10000 }).catch(() => {});
  }
  await sleep(1200); // let any wrong late paint show up
  const u501 = await ustate(501), u18 = await ustate(18);
  check("Unavailable card of an ACTIVE user: real name + @username + normal picture and links, NO Banned tag, Roblox's own status kept", u501.link === "Pal Five" && u501.href === "/users/501/profile" && u501.pic === u501.href && u501.at === "@pal501" && u501.second === "Offline" && u501.chip === null && u501.src === "https://tr.rbxcdn.com/act501/150/150/Avatar/Png" && !u501.disabled && u501.name === null, JSON.stringify(u501));
  check("Unavailable card of a user Roblox reports isBanned: true: existing banned reveal (rebuilt avatar + Banned)", u18.link === "Admin Old" && u18.at === "@admin_old" && u18.chip === "Banned" && /rv18\//.test(u18.src) && u18.pic === "/users/18/profile", JSON.stringify(u18));
  const u511 = await ustate(511);
  check("Unavailable card with an empty picture box (no img): resolved the same way, our picture put in the box", u511.link === "Five Eleven" && u511.own === 1 && u511.nimg === 1 && u511.src === "https://tr.rbxcdn.com/act511/150/150/Avatar/Png" && u511.chip === null, JSON.stringify(u511));
  const left = await Promise.all([502, 503, 504, 508].map(ustate));
  check("unresolved Unavailable cards stay honest and intact (404, placeholder name, no isBanned, wrong id in the answer)", left.every(intact), JSON.stringify(left));
  const n505 = await page.$eval('#flist a.avatar-name[href$="/505/profile"]', (a) => ({ t: a.textContent, chip: !!a.closest("li").querySelector(".rx-rv-chip"), mark: a.closest("li").getAttribute("data-rx-rv") }));
  check("an active user really named Unavailable (normal linked card) and a normal card whose photo fails are not touched or looked up", n505.t === "Unavailable" && !n505.chip && n505.mark === null && !userGets.includes(505) && !userGets.includes(506), JSON.stringify([n505, userGets.slice(g0)]));
  // Roblox redraws: no new lookups (each unresolved id was asked once)
  await page.evaluate(() => { for (const id of [502, 503, 501]) document.querySelector(`li[id="${id}"] .avatar-card-label`).firstChild.data += ""; document.querySelector('li[id="502"] img').setAttribute("src", "https://images.rbxcdn.com/unavailable-mock.png"); });
  await sleep(1500);
  const asked = (id) => userGets.slice(g0).filter((x) => x === id).length;
  check("lookups are bounded: each Unavailable id asked once despite redraws", [501, 502, 503, 504, 508].every((id) => asked(id) === 1), JSON.stringify(userGets.slice(g0)));
  // recycled: the active card becomes an unresolved user (React changes only the id): nothing of Pal Five may stay
  await page.$eval('li[id="501"]', (l, src) => { l.id = "509"; l.querySelector("img").setAttribute("src", src); }, UNAV);
  await page.waitForFunction(() => !document.querySelector('li[id="509"] a.rx-rv-link'), null, { timeout: 5000 }).catch(() => {}); await sleep(800);
  await page.$eval('li[id="511"]', (l) => { l.id = "512"; });
  await page.waitForFunction(() => !document.querySelector('li[id="512"] img'), null, { timeout: 5000 }).catch(() => {});
  const u512 = await ustate(512);
  check("...recycled to an unresolved user: our added picture is removed, no picture is made up", u512.nimg === 0 && u512.link === null && u512.name === "Unavailable" && u512.at === "@Unavailable" && u512.disabled, JSON.stringify(u512));
  const u509 = await ustate(509);
  check("recycled active card -> unresolved user: back to Roblox's grey Unavailable card, no old name, link or picture", intact(u509), JSON.stringify(u509));
  // a late answer for a card that was recycled meanwhile must not paint the new user
  await page.evaluate((html) => document.getElementById("flist").insertAdjacentHTML("beforeend", html), ucard(507));
  await sleep(700); // the users GET for 507 is now in flight (answers after 1.5 s)
  await page.$eval('li[id="507"]', (l) => { l.id = "510"; });
  await sleep(2600);
  const u510 = await ustate(510);
  check("delayed stale answer: the late 507 result never lands on the recycled card (now 510, unresolved)", intact(u510) && !(await page.$('#flist [data-rx-rv="507"]')), JSON.stringify(u510));

  });
  if (!ok) await list();

  // ════════ 9. Review fixes for the Unavailable cards ════════
  const pcard = (id, name, label, src) => ucard(id, src).replace(">Unavailable<", `>${name}<`).replace("@Unavailable", label);
  const add = (html) => page.evaluate((h) => document.getElementById("flist").insertAdjacentHTML("beforeend", h), html);
  await part("Unavailable cards: more", async () => {
  const g9 = userGets.length;
  // (1) a users-batch hit (a normal linked card with a placeholder picture whose label is the real name: never revealed) is not a ban,
  // and a batch miss does not hold back the Unavailable card's own users GET
  await add(card(516, "Pal Sixteen", PLACEHOLDER) + card(518, "Eight Teen", PLACEHOLDER));
  await sleep(1500);
  await add(ucard(516) + ucard(518));
  await page.waitForFunction(() => document.querySelector('li[id="516"] a.rx-rv-link') && document.querySelector('li[id="518"] a.rx-rv-link'), null, { timeout: 8000 }).catch(() => {});
  const u516 = await ustate(516), u518 = await ustate(518);
  check("batch hit first: the Unavailable card still asks its own users GET and shows an active user without Banned", u516.link === "Pal Sixteen" && u516.chip === null && userGets.slice(g9).includes(516), JSON.stringify(u516));
  check("batch miss first: the Unavailable card is still resolved by its own users GET", u518.link === "Eight Teen" && u518.chip === null, JSON.stringify(u518));
  const n516 = await page.$eval('#flist a.avatar-name[href$="/516/profile"]', (a) => !a.closest("li").querySelector(".rx-rv-chip") && a.closest("li").getAttribute("data-rx-rv") === null);
  check("the normal card with a placeholder picture is not labelled", n516);
  await add(ucard(517)); await page.waitForSelector('li[id="517"] a.rx-rv-link', { timeout: 8000 }).catch(() => {});
  await add(card(517, "Pal Seventeen", PLACEHOLDER)); await sleep(1500);
  const u517 = await ustate(517);
  check("other order (Unavailable first, batch card after): still no Banned", u517.link === "Pal Seventeen" && u517.chip === null, JSON.stringify(u517));
  // (2) a revealed card that loses its id: nothing of the user stays; what React wrote meanwhile is kept
  await page.$eval('li[id="516"]', (l) => { l.querySelector(".avatar-card-label").firstChild.data = "@reactname"; l.querySelector("img").setAttribute("src", "https://images.rbxcdn.com/unavailable-mock.png?r=2"); l.removeAttribute("id"); l.dataset.t = "noid"; });
  await page.waitForFunction(() => !document.querySelector('li[data-t="noid"] a.rx-rv-link'), null, { timeout: 5000 }).catch(() => {});
  const nid = await ustate('li[data-t="noid"]');
  check("card lost its id: our name, links and status gone, Roblox's own name back, React's new @label and picture kept", nid.link === null && nid.pic === null && nid.chip === null && nid.mark === null && nid.name === "Unavailable" && nid.at === "@reactname" && nid.src === "https://images.rbxcdn.com/unavailable-mock.png?r=2", JSON.stringify(nid));
  // (3) a 403 and a 400 for single ids do not stop a later valid id; each is asked once
  await add(ucard(513) + ucard(514) + ucard(515));
  await page.waitForSelector('li[id="515"] a.rx-rv-link', { timeout: 6000 }).catch(() => {});
  const u515 = await ustate(515), u513 = await ustate(513), u514 = await ustate(514);
  check("403 / 400 on one id: that card stays intact, the next valid id is still resolved", u515.link === "Fifteen" && intact(u513) && intact(u514), JSON.stringify([u515, u513, u514]));
  await page.evaluate(() => { document.querySelector('li[id="513"] img').setAttribute("src", "https://images.rbxcdn.com/unavailable-mock.png"); }); await sleep(1200);
  check("...and the 403 / 400 ids are not asked again on a redraw", userGets.slice(g9).filter((x) => x === 513).length === 1 && userGets.slice(g9).filter((x) => x === 514).length === 1, JSON.stringify(userGets.slice(g9)));
  // (4) only the literal Unavailable stand-in or a placeholder picture whose label is not the real name; localized deleted still works
  await add(pcard(521, "Pal5", "@Pal5", UNAV) + pcard(522, "Pal Two2", "@paltwo", PLACEHOLDER) + pcard(17, "Konto gelöscht", "@Konto gelöscht", PLACEHOLDER));
  await page.waitForSelector('li[id="17"] a.rx-rv-link', { timeout: 8000 }).catch(() => {}); await sleep(800);
  const u521 = await ustate(521), u522 = await ustate(522), u17 = await ustate(17);
  check("a grey unlinked card with an ordinary name (Pal5 / @Pal5) is left alone and not looked up", u521.name === "Pal5" && u521.link === null && u521.mark === null && !userGets.slice(g9).includes(521), JSON.stringify(u521));
  check("a placeholder picture under the user's real name is not relabelled", u522.name === "Pal Two2" && u522.link === null && u522.mark === null, JSON.stringify(u522));
  check("localized deleted card with the placeholder picture: still revealed as banned (users GET isBanned true)", u17.link === "Test Dn" && u17.chip === "Banned", JSON.stringify(u17));

  });
  check("nothing unexpected requested from Roblox (anything not stubbed is aborted and listed)", unexpected.length === 0, unexpected.join(" | "));
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  threw", e); results.push(false); }
finally { await ctx.close(); }
const bad = results.filter((x) => !x).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
