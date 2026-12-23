// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-navsuggest.mjs
// Top-bar search suggestions (search.navSuggest) and banned users in People search (search.bannedUsers).
// Stand-in pages copying Roblox's live markup (2026-12-17, logged out: the navbar search box with its fixed `ul.new-dropdown-menu`,
// and /search/users' `div.player-search-results-grid > article.player-search-card`). Every Roblox API is mocked; nothing goes live.
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, steps, until } from "./discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-nsd-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-expose-headers": "x-csrf-token" };
const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) });
const PX = (c) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='4' height='4'><rect width='4' height='4' fill='${c}'/></svg>`)}`;
const IMG = "https://tr.rbxcdn.com/30DAY-AvatarHeadshot-x/48/48/AvatarHeadshot/Webp/noFilter";

const ME = 10;
const head = (theme) => `<!doctype html><html><head><meta name="user-data" data-userid="${ME}" data-name="me" data-displayname="me"></head><body class="rbx-body ${theme}-theme">`;
// Roblox's navbar search (Navigation.js): the list is position:fixed, opened while the box has focus and text.
const navbar = `<div id="header" class="rbx-header" style="height:60px;display:flex;align-items:center;padding:0 20px;background:var(--color-surface-100,#f7f7f8)">
<div id="right-navigation-header"><div data-testid="navigation-search-input" class="navbar-left navbar-search col-xs-5" role="search" style="position:relative;width:420px">
<div class="input-group"><form name="search-form" action="/search" onsubmit="event.preventDefault();window.__submitted=(window.__submitted||0)+1"><div class="form-has-feedback">
<input id="navbar-search-input" type="search" name="search-bar" class="form-control input-field new-input-field" placeholder="Search" maxlength="120" autocomplete="off" style="width:400px;height:36px"></div></form></div>
<ul class="dropdown-menu new-dropdown-menu" role="menu" style="display:none;position:fixed;top:60px;left:20px;width:800px;z-index:1020;background:#fff;border:1px solid #ccc;margin:0;padding:6px 0;list-style:none">
<li class="navbar-search-option rbx-clickable-li"><a class="new-navbar-search-anchor" href="/discover/?keyword=x"><span class="navbar-list-option-text">x</span> <span class="navbar-list-option-suffix">in Games</span></a></li>
<li class="navbar-search-option rbx-clickable-li"><a class="new-navbar-search-anchor" href="/catalog?keyword=x"><span class="navbar-list-option-text">x</span> <span class="navbar-list-option-suffix">in Marketplace</span></a></li></ul></div></div></div>
<script>const i=document.getElementById('navbar-search-input'),u=document.querySelector('.new-dropdown-menu');const s=()=>{u.style.display=document.activeElement===i&&i.value?'block':'none'};i.addEventListener('input',s);i.addEventListener('focus',s);i.addEventListener('blur',()=>setTimeout(s,150));
window.__robloxKeys=[];document.addEventListener('keydown',(e)=>{if(e.target===i)window.__robloxKeys.push(e.key)});</script>`;
const searchPage = (cards) => `${head("light")}${navbar}<div id="content" class="content"><div id="react-player-search-web-app"><div class="margin-x-auto flex width-full max-width-[970px] flex-col gap-large">
<div class="flex width-full flex-col gap-medium">${cards ? `<div class="player-search-results-grid" data-testid="player-search-results">${cards}</div>` : `<p>No results</p>`}</div></div></div></div></body></html>`;
const nativeCard = (id, name) => `<article class="player-search-card relative flex width-full min-height-2000 flex-col bg-surface-100 radius-medium" data-testid="player-card-${id}"><div class="player-search-card-body"><a class="player-search-profile-link" href="https://www.roblox.com/users/${id}/profile">${name}</a><p>@${name}</p></div></article>`;

const FRIENDS = [{ id: 11, name: "nodwick", displayName: "Noda" }, { id: 12, name: "zed", displayName: "Zed" }, ...Array.from({ length: 187 }, (_, i) => ({ id: 1000 + i, name: `pal${i}`, displayName: `Pal ${i}` }))];
const BANNED = new Set([66, 68]);
const ACCOUNTS = { nodwick: { id: 11, name: "nodwick", displayName: "Noda" }, bannedguy: { id: 66, name: "BannedGuy", displayName: "Banned Guy" }, okguy: { id: 67, name: "okguy", displayName: "Ok Guy" }, oldbanned: { id: 68, name: "OldBanned", displayName: "OldBanned" } };
const calls = { friends: 0, omni: [], omniAborted: 0, usernames: [], users: [], usersBatch: [], render: 0, live: [] };
await ctx.route(/^https:\/\/www\.roblox\.com\/(upgrades|search\/users|users\/\d+\/profile|banned-users)/, (r) => {
  const u = new URL(r.request().url());
  if (u.pathname.startsWith("/search/users")) {
    const kw = (u.searchParams.get("keyword") ?? "").toLowerCase();
    return r.fulfill({ contentType: "text/html", body: searchPage(kw === "nocards" || kw === "bannedguy-alone" ? "" : nativeCard(500, "SomeoneElse")) });
  }
  return r.fulfill({ contentType: "text/html", body: `${head(u.searchParams.get("theme") ?? "light")}${navbar}<div id="content" style="padding:40px">Page ${u.pathname}</div></body></html>` });
});
await ctx.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, async (r) => {
  const req = r.request(), u = new URL(req.url());
  if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  if (/\/v1\/users\/10\/friends$/.test(u.pathname)) { calls.friends++; return json(r, { data: FRIENDS.map((f) => ({ id: f.id, name: "", displayName: "" })) }); }
  if (u.hostname.startsWith("users.") && u.pathname === "/v1/users" && req.method() === "POST") {
    const ids = req.postDataJSON()?.userIds ?? []; if (ids.some((id) => FRIENDS.some((f) => f.id === id))) calls.usersBatch.push(ids.length);
    return json(r, { data: ids.map((id) => FRIENDS.find((f) => f.id === id) ?? Object.values(ACCOUNTS).find((a) => a.id === id)).filter(Boolean).map((a) => ({ id: a.id, name: a.name, displayName: a.displayName, hasVerifiedBadge: false })) });
  }
  if (u.pathname === "/search-api/omni-search") {
    const q = u.searchParams.get("searchQuery"), v = u.searchParams.get("verticalType");
    calls.omni.push(`${v}:${q}`);
    if (q === "slow") { await new Promise((res) => setTimeout(res, 1500)); return json(r, { searchResults: [] }).catch(() => {}); }
    if (v === "user") return json(r, { searchResults: [{ contents: [{ contentType: "User", contentId: 300, username: `${q}_fan`, displayName: "A Fan" }, { contentType: "User", contentId: 301, username: `${q}`, displayName: "Exact Person" }] }] });
    return json(r, { searchResults: [{ contents: [{ contentType: "Game", rootPlaceId: 920587237, universeId: 383310974, name: `${q} Simulator`, playerCount: 1200, totalUpVotes: 9, totalDownVotes: 1 }] }] });
  }
  if (u.pathname === "/v1/usernames/users") {
    const want = (req.postDataJSON()?.usernames ?? [])[0] ?? ""; calls.usernames.push(want);
    if (req.postDataJSON()?.excludeBannedUsers !== false) return json(r, { data: [] });
    const a = ACCOUNTS[want.toLowerCase()];
    return json(r, { data: a ? [{ requestedUsername: want, hasVerifiedBadge: false, ...a }] : [] });
  }
  const um = /^\/v1\/users\/(\d+)$/.exec(u.pathname);
  if (um && u.hostname.startsWith("users.")) { const id = Number(um[1]); calls.users.push(id); const a = Object.values(ACCOUNTS).find((x) => x.id === id) ?? { id, name: `u${id}`, displayName: `U${id}` }; return json(r, { ...a, isBanned: BANNED.has(id), created: "2015-01-01T00:00:00Z", hasVerifiedBadge: false }); }
  if (/\/v1\/groups\/search/.test(u.pathname)) return json(r, { data: [{ id: 7, name: "Nod Club", memberCount: 40 }] });
  if (/\/v1\/search\/items\/details/.test(u.pathname)) return json(r, { data: [{ id: 55, itemType: "Asset", name: "Nod Hat", creatorName: "Roblox", price: 50 }] });
  if (/\/v2\/avatar\/users\/68\/avatar/.test(u.pathname)) return json(r, { errors: [{ code: 0 }] }, 400);
  if (/\/v2\/avatar\/users\/66\/avatar/.test(u.pathname)) return json(r, { assets: [{ id: 1, name: "Hat", assetType: { id: 8, name: "Hat" }, currentVersionId: 1 }], bodyColor3s: Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((p) => [`${p}Color3`, "F8D95C"])), scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, playerAvatarType: "R15", emotes: [] });
  if (u.pathname === "/v1/avatar/render") { calls.render++; return json(r, { state: "Completed", imageUrl: "https://tr.rbxcdn.com/30DAY-Avatar-banned/420/420/Avatar/Webp/noFilter" }); }
  // the banned profile page opened by the Enter check (content/banned.ts): nothing to show
  if (/^\/v1\/users\/\d+\/avatar$|^\/v2\/users\/\d+\/games$|^\/v1\/users\/\d+\/(friends|groups)/.test(u.pathname) || /\/v1\/users\/\d+\/groups\/roles/.test(u.pathname)) return json(r, { data: [], assets: [] });
  if (u.hostname.startsWith("thumbnails.")) {
    const ids = (u.searchParams.get("userIds") ?? u.searchParams.get("universeIds") ?? u.searchParams.get("groupIds") ?? u.searchParams.get("assetIds") ?? "").split(",").filter(Boolean);
    return json(r, { data: ids.map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: `${IMG}?id=${id}` })) });
  }
  if (u.hostname.endsWith("rbxcdn.com")) return r.fulfill({ contentType: "image/svg+xml", body: decodeURIComponent(PX("#7a7").split(",")[1]) });
  calls.live.push(u.href);
  return json(r, {}, 404);
});

const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker", { timeout: 60_000 });
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
try {
  await closeWelcome(ctx);
  const page = await ctx.newPage(); const errs = [];
  // our list: rows are found by where they lead
  const list = page.locator(".navbar-search [role=listbox]"), opts = list.getByRole("option"), to = (at) => list.locator(`[role=option][href*="${at}"]`), FRIEND = "/users/11/profile", BAN = "/banned-users/66/profile", ITEM = "/catalog/55", say = page.locator(".navbar-search .say"), power = list.getByRole("option", { name: /Open in Power Search/ });
  const kinds = () => opts.evaluateAll((l) => l.map((a) => a.getAttribute("href") ?? "")), pic = (at) => to(at).locator(".pic img"), soon = (at) => at.waitFor({ timeout: 9000 }).catch(() => {});
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("requestfailed", (r) => { if (r.url().includes("searchQuery=slow")) calls.omniAborted++; });
  const scripts = new Set(); page.on("request", (r) => { if (r.url().startsWith("chrome-extension://")) scripts.add(r.url().split("/").pop()); });
  /** Its own file, or a pack of the page that carries it. */
  const F = fs.readdirSync(EXT).find((d) => /^f\d/.test(d)), loaded = (name) => [...scripts].some((f) => f === `${name.replace("/", "-")}.js` || f.startsWith("pack-") && fs.readFileSync(path.join(EXT, F, f), "utf8").includes(`"${name}":`));
  const step = steps(check, () => page), box = page.locator("#navbar-search-input");
  await page.goto("https://www.roblox.com/upgrades/robux", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  check("lazy: the suggestions module is not loaded before the search box is used", scripts.size > 0 && !loaded("discover-chat/suggest") && !loaded("communities/banned-search"), [...scripts].join(","));

  await step("typing", async () => {
    await box.click(); // first use
    await box.pressSequentially("nod", { delay: 40 });
    await opts.first().waitFor({ timeout: 8000 });
    check("loaded on the first focus", loaded("discover-chat/suggest"), [...scripts].join(","));
    const first = (await until("a friend", async () => { const f = await opts.first().evaluate((a) => ({ href: a.getAttribute("href"), t: a.querySelector(".t")?.textContent, s: a.querySelector(".tx > .muted")?.textContent })); return f.href?.includes("/users/11/") && f; }, 8000).catch(() => null)) ?? {};
    check("typing 'nod' shows the friend nodwick first", first.href === "https://www.roblox.com/users/11/profile" && /Noda/.test(first.t) && /@nodwick · Friend/.test(first.s), JSON.stringify(first));
    await soon(pic(FRIEND));
    check("friend names resolved from the users API in batches of at most 100 (friends API rows have empty names)", calls.usersBatch.length === 2 && calls.usersBatch.every((n) => n <= 100) && calls.usersBatch.reduce((a, b) => a + b, 0) === FRIENDS.length, JSON.stringify(calls.usersBatch));
    check("friend has a headshot picture", (await pic(FRIEND).count()) === 1 && (await pic(FRIEND).getAttribute("src")).includes("AvatarHeadshot"));
    await soon(to("/games/920587237")); await soon(to(ITEM)); await soon(to("/communities/7")); await soon(to("/users/300/"));
    const heads = await list.locator(".hd").allTextContents();
    check("sections in order: Friends, People, Games, Communities, Marketplace", JSON.stringify(heads) === JSON.stringify(["Friends", "People", "Games", "Communities", "Marketplace"]), JSON.stringify(heads));
    const people = (await kinds()).filter((x) => /\/users\//.test(x));
    check("a friend is not repeated in People", people.length > 1 && people.filter((x) => x.includes(FRIEND)).length === 1, JSON.stringify(people));
    check("Friends is the first group and the friend is its first row", heads[0] === "Friends" && people[0].includes(FRIEND), JSON.stringify({ heads, people }));
    // Roblox's list glides down to its place under ours
    const measure = async () => { const p = await list.boundingBox(), u = await page.locator(".new-dropdown-menu").boundingBox(); return { pb: p.y + p.height, ut: u.y, pl: p.x, ul: u.x, pw: p.width, uw: u.width }; };
    await until("in place", async () => { const g = await measure(); return Math.abs(g.pb - g.ut) <= 1.5; }, 2000).catch(() => {});
    const geo = await measure();
    check("Roblox's own rows sit right below ours: nothing overlaps", Math.abs(geo.pb - geo.ut) <= 1.5 && Math.abs(geo.pl - geo.ul) <= 1 && Math.abs(geo.pw - geo.uw) <= 1, JSON.stringify(geo));
    check("Roblox's 'in Games / in Marketplace' rows are still there", await page.$$eval(".new-dropdown-menu li", (l) => l.length) === 2);
    await page.screenshot({ path: path.join(OUT, "navsuggest-light.png"), clip: { x: 0, y: 0, width: 860, height: 620 } });
  });
  await step("keyboard", async () => {
    // keyboard
    if (!(await list.isVisible())) { await box.click(); await box.fill(""); await box.pressSequentially("nod", { delay: 40 }); await opts.first().waitFor(); }
    await page.evaluate(() => { window.__robloxKeys = []; });
    await box.press("ArrowDown");
    check("ArrowDown selects our first row and Roblox does not see the key", await opts.first().getAttribute("aria-selected") === "true" && (await page.evaluate(() => window.__robloxKeys.length)) === 0);
    const said = await say.textContent(); // Roblox's box can't point at a row in our closed root, so a status line reads the row out
    check("a screen reader hears the picked row", (await say.getAttribute("role")) === "status" && said === `Noda, @nodwick · Friend, 1 of ${await opts.count()}`, said);
    await box.press("ArrowUp");
    check("ArrowUp from the first row hands the keys back (no selection)", await list.locator("[aria-selected=true]").count() === 0 && await say.textContent() === "");
    await box.press("Enter");
    check("Enter without a picked row is Roblox's normal search", await page.evaluate(() => window.__submitted) === 1 && page.url().includes("/upgrades/"));
  });
  await step("old answers", async () => {
    // stale requests are cancelled: "slow" is aborted by the next text
    calls.omni.length = 0;
    await box.fill(""); await box.pressSequentially("slow", { delay: 10 });
    await page.waitForTimeout(400);
    await box.fill(""); await box.pressSequentially("nodan", { delay: 10 });
    await soon(list.getByText("nodan_fan").first());
    await page.waitForTimeout(1600);
    check("an older search is aborted by a newer one", calls.omni.some((x) => x.endsWith(":slow")) && calls.omniAborted >= 1, JSON.stringify({ omni: calls.omni, aborted: calls.omniAborted }));
    check("the list shows the newest text only", await list.textContent().then((t) => t.includes("nodan") && !t.includes("slow")));
    check("debounced: no request per keystroke (n, no, nod... not sent)", !calls.omni.some((x) => /:(s|sl|slo|n|no|nod|noda)$/.test(x)), JSON.stringify(calls.omni));
  });
  await step("banned account", async () => {
    // banned exact username
    await box.fill(""); await box.pressSequentially("BannedGuy", { delay: 10 });
    await to(BAN).waitFor({ timeout: 8000 });
    const ban = { href: await to(BAN).getAttribute("href"), chip: await to(BAN).locator(".tag.bad").textContent(), first: (await kinds()).find((x) => /users\//.test(x))?.endsWith(BAN) && (await list.locator(".hd").first().textContent()) === "People" };
    check("exact banned username: first in People, Banned chip, links to the banned profile", ban.chip === "Banned" && ban.href.endsWith("/banned-users/66/profile") && ban.first, JSON.stringify(ban));
    check("the usernames lookup includes banned accounts", calls.usernames.includes("BannedGuy"));
    await soon(pic(BAN));
    check("banned account gets its rebuilt picture", (await pic(BAN).count()) === 1 && (await pic(BAN).getAttribute("src")).includes("banned"));
    await box.press("ArrowDown"); // friends section is empty for this text: first row is the banned account
    await Promise.all([page.waitForURL(/banned-users\/66\/profile/, { timeout: 8000 }).catch(() => {}), box.press("Enter")]);
    check("ArrowDown + Enter opens the picked row", /\/banned-users\/66\/profile/.test(page.url()), page.url());
    check("friends list read once for the whole tab", calls.friends === 1, String(calls.friends));
    check("friend names looked up once (not per keystroke)", calls.usersBatch.length === 2, JSON.stringify(calls.usersBatch));
  });
  await step("banned without a picture", async () => {
    // a banned exact match whose picture cannot be rebuilt (avatar endpoint fails): a neutral person icon, never an empty circle
    await page.goto("https://www.roblox.com/upgrades/robux", { waitUntil: "domcontentloaded" });
    await page.locator("#navbar-search-input").click(); await page.locator("#navbar-search-input").pressSequentially("OldBanned", { delay: 10 });
    await soon(to("/banned-users/68/profile"));
    await page.waitForTimeout(600);
    const ph = await to("/banned-users/68/profile").locator(".pic").evaluate((t) => { const g = t.querySelector("img,svg"); return g && { tag: g.tagName.toLowerCase(), w: g.getBoundingClientRect().width, fill: g.tagName === "svg" ? getComputedStyle(g).fill : "" }; }).catch(() => null);
    check("banned row without a rebuilt picture shows a neutral placeholder icon", ph?.tag === "svg" && ph.w >= 30 && !/rgb\(\d+, \d+, (2[0-9]{2})\)/.test(ph.fill), JSON.stringify(ph));
  });
  await step("dark theme", async () => {
    // dark theme
    await page.goto("https://www.roblox.com/upgrades/robux?theme=dark", { waitUntil: "domcontentloaded" });
    await page.locator("#navbar-search-input").click(); await page.locator("#navbar-search-input").pressSequentially("nod", { delay: 30 });
    await opts.first().waitFor({ timeout: 8000 });
    const dark = await list.evaluate((b) => getComputedStyle(b).backgroundColor);
    check("dark theme: dark panel", /rgb\((1[0-9]|2[0-9]|3[0-9]), /.test(dark), dark);
    check("friends list not fetched again after a page load (sessionStorage)", calls.friends === 1, String(calls.friends));
    await page.screenshot({ path: path.join(OUT, "navsuggest-dark.png"), clip: { x: 0, y: 0, width: 860, height: 620 } });
  });
  await step("Power Search", async () => {
    // "Open in Power Search" row (search.navPower, RoGold #59 Power Search Dropdown): last row, keyboard-reachable, opens Power Search with the text
    await soon(to(ITEM)); // the slowest source: the list is complete
    const foot = { last: (await power.count()) === 1 && (await kinds()).length > 1, text: await opts.last().textContent() };
    check("Power Search row is the last suggestion row", foot?.last && /Open in Power Search/.test(foot.text), JSON.stringify(foot));
    const nOpts = await opts.count();
    for (let k = 0; k < nOpts; k++) await page.locator("#navbar-search-input").press("ArrowDown");
    check("ArrowDown reaches the Power Search row", await power.getAttribute("aria-selected") === "true");
    await page.locator("#navbar-search-input").press("Enter");
    const search = page.getByRole("combobox", { name: "Search Roblox" }); await soon(search);
    await until("the window has the focus", () => search.evaluate((e) => e.getRootNode().activeElement === e)).catch(() => {});
    const psOpen = await page.evaluate(() => { let i = document.activeElement; while (i?.shadowRoot?.activeElement) i = i.shadowRoot.activeElement; return { v: i?.value, inNav: i?.id === "navbar-search-input", subm: window.__submitted ?? 0 }; });
    check("Enter on it opens Power Search with the typed text (Roblox's search not submitted)", psOpen.v === "nod" && !psOpen.inNav && psOpen.subm === 0, JSON.stringify(psOpen));
    check("the suggestion list is closed after opening Power Search", await list.waitFor({ state: "hidden", timeout: 2000 }).then(() => true, () => false));
    await page.keyboard.press("Escape"); await search.waitFor({ state: "hidden" }).catch(() => {});
    await setSettings({ "search.navPower": false });
    await page.goto("https://www.roblox.com/upgrades/robux", { waitUntil: "domcontentloaded" });
    await page.locator("#navbar-search-input").click(); await page.locator("#navbar-search-input").pressSequentially("nod", { delay: 30 });
    await opts.first().waitFor({ timeout: 8000 });
    check("search.navPower off: no Power Search row", (await soon(to(ITEM)), (await opts.count()) > 1 && (await power.count()) === 0));
    await setSettings({ "search.navPower": true });
  });
  await step("switched off", async () => {
    // switch off
    await setSettings({ "search.navSuggest": false });
    await page.goto("https://www.roblox.com/upgrades/robux", { waitUntil: "domcontentloaded" });
    scripts.clear();
    await page.locator("#navbar-search-input").click(); await page.locator("#navbar-search-input").pressSequentially("nod", { delay: 30 });
    await page.waitForTimeout(900);
    check("setting off: no module, no panel", !loaded("discover-chat/suggest") && (await list.count()) === 0);
    await setSettings({ "search.navSuggest": true });
  });
  await step("People search: banned", async () => {
    // ── People search: banned users ──
    calls.usernames.length = 0; calls.users.length = 0;
    await page.goto("https://www.roblox.com/search/users?keyword=BannedGuy", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#rx-sb-card", { timeout: 10000 }).catch(() => {});
    const sb = await page.evaluate(() => {
      const g = document.querySelector(".player-search-results-grid"), c = document.getElementById("rx-sb-card");
      return c && { first: g.firstElementChild === c, chip: c.querySelector(".rx-sb-chip")?.textContent, name: c.querySelector(".player-search-profile-link")?.textContent, href: c.querySelector(".player-search-profile-link")?.getAttribute("href"), at: c.querySelector("p")?.textContent, cls: c.className };
    });
    check("People search: its own code came with this page", loaded("communities/banned-search"), [...scripts].join(","));
    check("People search: banned exact match is the first card, Roblox's markup", sb?.first && sb.cls.includes("player-search-card") && sb.name === "Banned Guy" && sb.at === "@BannedGuy" && sb.chip === "Banned" && sb.href.endsWith("/banned-users/66/profile"), JSON.stringify(sb));
    await page.waitForFunction(() => document.querySelector("#rx-sb-card img")?.src.includes("banned"), null, { timeout: 8000 }).catch(() => {});
    check("People search: real picture rebuilt", await page.$eval("#rx-sb-card img", (i) => i.src.includes("banned")).catch(() => false));
    await page.evaluate(() => { const g = document.querySelector(".player-search-results-grid"); g.replaceChildren(...g.cloneNode(true).querySelectorAll("article:not(#rx-sb-card)")); });
    await page.waitForTimeout(300);
    check("People search: put back first after a React redraw", await page.evaluate(() => document.querySelector(".player-search-results-grid").firstElementChild?.id === "rx-sb-card"));
    await page.screenshot({ path: path.join(OUT, "search-banned.png"), clip: { x: 0, y: 60, width: 1000, height: 400 } });
  });
  await step("People search: others", async () => {
    await page.goto("https://www.roblox.com/search/users?keyword=okguy", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    check("People search: a normal (not banned) account adds nothing", !(await page.$("#rx-sb-card")) && calls.users.includes(67));
    await page.goto("https://www.roblox.com/search/users?keyword=66", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#rx-sb-card", { timeout: 8000 }).catch(() => {});
    check("People search: a banned user id works too", !!(await page.$("#rx-sb-card")));
    await page.goto("https://www.roblox.com/search/users?keyword=nocards", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1000);
    check("People search: no match, nothing added", !(await page.$("#rx-sb-card")));
    ACCOUNTS["bannedguy-alone"] = { id: 66, name: "BannedGuy-alone", displayName: "Banned Guy" };
    await setSettings({ "search.bannedUsers": false });
    await page.goto("https://www.roblox.com/search/users?keyword=BannedGuy", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1200);
    check("People search: setting off adds nothing", !(await page.$("#rx-sb-card")));
  });
  check("no page errors", errs.length === 0, errs.join(" | "));
  check("nothing unmocked was requested", calls.live.length === 0, calls.live.join(" "));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} FAILED of ${results.length}` : `\nALL ${results.length} PASSED`);
process.exit(failed ? 1 : 0);
