// MOCK ONLY: profile and game page features. Stand-in pages (class names of the live site and of the earlier ROXTRA fixtures), every Roblox API stubbed, nothing reaches Roblox.
//   profile: social links (profile.socialLinks), Follows you (profile.followsYou), ID verification in About (profile.idVerified),
//            roles on community tiles (profile.communityRoles); all off -> no element and no request
//   game:    ALT button (games.altText), free badge quota (games.badgeQuota), server restart/shutdown (games.serverControls, default OFF,
//            confirm first, only with canManage), the hide.* Cleanup sheet (Play in browser, sidebar counts, Download app)
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-profilegame.mjs   (SHOTS=<dir> for screenshots)
import { launchTempContext } from "./temp-profile.mjs";
import { closeInstallTab, report, until } from "./settings-ui/page.mjs";
import { load } from "./kit.mjs";
import path from "node:path"; import fs from "node:fs";
const ACTS = (await load("features/games/logic/manage.ts")).SERVER_ACTIONS; // the words may change
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const { check, part, end } = report();
const ctx = await launchTempContext("rx-rvp-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
ctx.setDefaultTimeout(10_000); ctx.setDefaultNavigationTimeout(30_000); // one step that stops costs 10 seconds, not 30
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeInstallTab(ctx);
/** The words of an element, also when we draw them in a root of our own. */
const words = (l) => l.evaluate((el) => { const read = (n) => n.nodeType === 3 ? n.data : n.nodeType !== 1 && n.nodeType !== 11 || /^(STYLE|SCRIPT)$/.test(n.nodeName) ? "" : [...(n.shadowRoot ?? n).childNodes].map(read).join(""); return read(el).trim(); }).catch(() => null);
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS" };

const theme = (dark) => dark ? "dark-theme" : "light-theme";
const bg = (dark) => dark ? "background:#121215;color:#f7f7f8" : "background:#fff;color:#202227";
const sidebar = `<div id="left-navigation-container" class="left-nav"><nav><ul style="list-style:none;padding:0">
<li><a href="/users/friends" class="nav-friends">Friends <span class="foundation-web-status-indicator" style="background:#e2231a;color:#fff;border-radius:9px;padding:0 6px">7</span></a></li>
<li><a href="/my/messages" class="nav-msg">Messages <span class="foundation-web-status-indicator" style="background:#e2231a;color:#fff;border-radius:9px;padding:0 6px">3</span></a></li>
<li class="download-app-nav-item"><a href="/download">Download the app</a></li></ul></nav></div>`;

// ── profile stand-in ──
const tile = (id, name) => `<div id="collection-carousel-item" style="flex:none;width:152px"><div class="base-tile"><a href="/communities/${id}/${name}"><span class="thumbnail-2d-container" style="display:block;width:152px;height:152px;background:#c9ccd3"></span><div class="base-tile-metadata"><div><span>${name}</span></div></div></a></div></div>`;
const PROFILE = (dark) => `<!doctype html><html><head><title>profile</title><meta name="user-data" data-userid="10" data-name="me"></head>
<body class="rbx-body ${theme(dark)}" style="margin:0;font:16px sans-serif;${bg(dark)}">${sidebar}<div class="profile-platform-container" data-profile-id="42" style="width:970px;margin:auto">
<div class="profile-header-overlay"><div class="user-profile-header"><div class="user-profile-header-info"><h1>Target</h1><div><span class="stylistic-alts-username">@target</span></div></div>
<p>No bio yet</p><button class="more-btn" aria-label="more" type="button">more</button></div></div>
<div class="profile-communities"><h2>Communities</h2><div class="profile-carousel" style="display:flex;gap:12px">${tile(1, "Owned-Club")}${tile(2, "Fan-Club")}${tile(3, "Not-In-Answer")}</div></div></div>
<script>document.querySelector(".more-btn").onclick = () => {
  const d = document.createElement("div"); d.className = "foundation-web-dialog-content"; d.style.cssText = "position:fixed;top:60px;left:300px;width:480px;padding:24px;z-index:9;background:inherit;border:1px solid #888";
  d.innerHTML = '<button id="close">Close</button><div class="body"><div><span class="group-description-dialog-body-header">Bio</span><p>No bio yet</p></div></div>';
  document.body.append(d); d.querySelector("#close").onclick = () => d.remove(); };</script></body></html>`;

// ── game stand-in ──
const stat = (l, v) => `<li class="game-stat"><p class="text-label text-overflow font-caption-header">${l}</p><p class="text-lead font-caption-body">${v}</p></li>`;
const GAME = (dark) => `<!doctype html><html><head><title>game</title><meta name="user-data" data-userid="10" data-name="me"><meta name="csrf-token" data-token="t">
<style>.game-stat-container{display:flex;list-style:none;padding:0}.game-stat{width:16%;text-align:center}.dropdown-menu{list-style:none;padding:8px;border:1px solid #888;width:220px}</style></head>
<body class="rbx-body ${theme(dark)}" style="margin:0;font:16px sans-serif;${bg(dark)}">${sidebar}<div id="content" style="width:970px;margin:auto">
<div id="game-detail-meta-data" data-universe-id="4242" data-place-id="1818" data-place-name="Mock Game"></div>
<div id="game-details-carousel-container" style="width:640px;height:360px;position:relative;background:#333"><div data-testid="carousel">
<div class="carousel-item carousel-item-active" style="position:relative;width:640px;height:360px"><img alt="A red castle on a hill at sunset" style="width:640px;height:360px" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='640' height='360'><rect width='640' height='360' fill='%23556'/></svg>"></div>
<div class="carousel-item" style="display:none"><img alt="Mock Game" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>"></div></div></div>
<div class="game-title-container"><h1>Mock Game</h1><div id="game-context-menu"><button>...</button><ul class="dropdown-menu"><li><a id="rbx-configure-game" href="#">Configure this Place</a></li><li><a href="#">Copy link</a></li></ul></div></div>
<div id="game-details-play-button-container" style="display:flex;gap:8px;width:400px"><div class="stacked-play-buttons-container" style="flex:0 0 200px"><button class="btn-common-play-game-lg" style="width:100%">Play</button></div><div class="play-on-web-button-container"><button>Play in browser</button></div></div>
<ul class="game-stat-container">${stat("Active", "1,234")}${stat("Favorites", "5,678")}${stat("Visits", "9.1M+")}${stat("Updated", "12/18/2026")}</ul>
</div></body></html>`;

// ── Home stand-in (friends row: Roblox's Add friends tile first, then friends) ──
const ftile = (inner) => `<div><div class="friends-carousel-tile" style="width:90px">${inner}</div></div>`;
const HOME = `<!doctype html><html><head><title>home</title><meta name="user-data" data-userid="10" data-name="me"></head><body class="rbx-body light-theme"><div id="HomeContainer">
<div class="react-friends-carousel-container"><div class="friends-carousel-list-container-not-full" style="display:flex;gap:8px">${ftile('<div class="add-friends-icon-container">+</div><span>Add friends</span>')}
${ftile('<a class="avatar-card-link" href="/users/7/profile">Amy</a>')}${ftile('<a class="avatar-card-link" href="/users/8/profile">Bo</a>')}</div></div></div></body></html>`;
const calls = []; let canManage = true;
const posts = [];
async function setup(page, dark = false) {
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, async (r) => {
    const req = r.request(), u = req.url(), m = req.method();
    if (m === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const json = (b, s = 200) => r.fulfill({ status: s, headers: cors, body: JSON.stringify(b) });
    calls.push(`${m} ${u.replace(/\?.*$/, "")}`);
    if (u === "https://apis.roblox.com/profile-platform-api/v1/profiles/get") {
      posts.push(["profile", JSON.parse(req.postData())]);
      return json({ profileType: "User", profileId: "42", components: { About: { socialLinks: {
        twitch: { url: "https://twitch.tv/target", target: "target" }, youtube: { url: "https://www.youtube.com/@target", target: "" },
        discord: { url: "javascript:alert(1)", target: "bad" } } } } });
    }
    if (u === "https://friends.roblox.com/v1/user/following-exists") { posts.push(["follow", JSON.parse(req.postData())]); return json({ followings: [{ userId: 42, isFollowing: false, isFollowed: true }] }); }
    if (u === "https://apis.roblox.com/talent/v1/users/verification?userIds=42") return json({ data: [{ userId: 42, isVerified: true }] });
    if (/groups\.roblox\.com\/v1\/users\/42\/groups\/roles/.test(u)) return json({ data: [{ group: { id: 1 }, role: { name: "Owner" } }, { group: { id: 2 }, role: { name: "Member" } }] });
    if (u === "https://badges.roblox.com/v1/universes/4242/free-badges-quota") return json(3);
    // the new page takes the game and its name from Roblox, not from the page around it, and asks who is signed in before it sends
    if (u === "https://apis.roblox.com/universes/v1/places/1818/universe") return json({ universeId: 4242 });
    if (u === "https://games.roblox.com/v1/games?universeIds=4242") return json({ data: [{ id: 4242, rootPlaceId: 1818, name: "Mock Game", creator: { id: 9, name: "Maker", type: "User" }, playing: 1234, visits: 9123456, favoritedCount: 5678, maxPlayers: 12, created: "2024-01-02T00:00:00Z", updated: "2026-12-18T00:00:00Z" }] });
    if (u === "https://users.roblox.com/v1/users/authenticated") return json({ id: 10, name: "me", displayName: "me" });
    if (u === "https://develop.roblox.com/v1/universes/multiget/permissions?ids=4242") return json({ data: [{ universeId: 4242, canManage }] });
    if (u === "https://apis.roblox.com/matchmaking-api/v1/game-instances/launch-update") { posts.push(["servers", JSON.parse(req.postData())]); return json({}); }
    return json({}, 404);
  });
  await page.route("https://www.roblox.com/**", (r) => {
    const u = r.request().url();
    if (/\/users\/42\/profile/.test(u)) return r.fulfill({ status: 200, contentType: "text/html", body: PROFILE(dark) });
    if (/\/games\/1818/.test(u)) return r.fulfill({ status: 200, contentType: "text/html", body: GAME(dark) });
    if (/\/home$/.test(u)) return r.fulfill({ status: 200, contentType: "text/html", body: HOME });
    return r.fulfill({ status: 404, body: "" });
  });
}
const ignore = (e) => /rbxcdn/.test(e.stack ?? "");

try {
  let page, R; const errs = [], gerrs = [], FOLLOWS = '[data-rx="follows"]';
  const shut = () => page?.close(); // every part opens a page of its own
  await part("profile, all on", async () => {
    // ── profile: everything on (defaults) ──
    page = await ctx.newPage(); page.on("pageerror", (e) => { if (!ignore(e)) errs.push(e.message); });
    await setup(page);
    await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".rx-social a", { timeout: 15000 }).catch(() => {});
    R = await page.evaluate(() => ({
      links: [...document.querySelectorAll(".rx-social a")].map((a) => [a.textContent.trim(), a.getAttribute("href"), a.target, a.rel]),
      afterMore: document.querySelector(".more-btn")?.nextElementSibling?.classList.contains("rx-social"),
    }));
    check("profile: social links under the bio, YouTube before Twitch, javascript: dropped, new tab + noopener", R.afterMore && JSON.stringify(R.links) === JSON.stringify([
      ["YouTube", "https://www.youtube.com/@target", "_blank", "noopener noreferrer nofollow"], ["target", "https://twitch.tv/target", "_blank", "noopener noreferrer nofollow"]]), JSON.stringify(R));
    check("profile: profile-platform asked once, for the About component and the header of user 42 together", posts.filter((p) => p[0] === "profile").length === 1 &&
      JSON.stringify(posts.find((p) => p[0] === "profile")[1]) === JSON.stringify({ profileId: "42", profileType: "User", components: [{ component: "About" }, { component: "UserProfileHeader" }], includeComponentOrdering: false }), JSON.stringify(posts));
    await page.waitForSelector(FOLLOWS, { timeout: 10000 }).catch(() => {});
    R = { t: await words(page.locator(FOLLOWS).first()), after: await page.evaluate((s) => document.querySelector(".stylistic-alts-username")?.nextElementSibling?.matches(s), FOLLOWS) };
    check("profile: 'Follows you' right after the @username", R.t === "Follows you" && R.after === true, JSON.stringify(R));
    check("profile: following-exists asked for [42]", JSON.stringify(posts.find((p) => p[0] === "follow")?.[1]) === JSON.stringify({ targetUserIds: [42] }), JSON.stringify(posts));
    await page.waitForSelector(".rx-crole", { timeout: 10000 }).catch(() => {});
    R = await page.evaluate(() => [...document.querySelectorAll("#collection-carousel-item")].map((t) => t.querySelector(".rx-crole")?.textContent ?? null));
    check("profile: role under community tiles (Owner, Member, none for a community not in the answer)", JSON.stringify(R) === JSON.stringify(["Owner", "Member", null]), JSON.stringify(R));
    check("profile: talent not asked before the About dialog opens", !calls.some((c) => c.includes("talent")), calls.join("\n"));
    await page.click(".more-btn");
    await page.waitForSelector("#rx-idv", { timeout: 8000 }).catch(() => {});
    R = await words(page.locator(".foundation-web-dialog-content #rx-idv").first());
    check("profile: About dialog says 'ID verified'", String(R).replace(/\s+/g, "") === "IDverificationIDverified", String(R));
    await page.screenshot({ path: path.join(OUT, "profilegame-profile-light.png") });
    check("profile: no page errors", errs.length === 0, errs.join("\n"));
    await page.close();
  }, shut);

  await part("profile, dark", async () => {
    // dark mode look
    page = await ctx.newPage(); await setup(page, true);
    await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".rx-social a", { timeout: 15000 }).catch(() => {});
    await page.waitForSelector(FOLLOWS, { timeout: 10000 }).catch(() => {});
    R = await page.getByText("Follows you", { exact: true }).first().evaluate((el) => { const c = getComputedStyle(el); return { color: c.color, bg: c.backgroundColor }; });
    check("profile dark: Follows you tag uses light text on a dark surface", /^rgb\((1[5-9]\d|2\d\d)/.test(R.color), JSON.stringify(R));
    await page.screenshot({ path: path.join(OUT, "profilegame-profile-dark.png") });
    await page.close();
  }, shut);

  await part("profile, all off", async () => {
    // ── profile: all four off -> nothing drawn, nothing asked ──
    await setSettings({ "profile.socialLinks": false, "profile.followsYou": false, "profile.idVerified": false, "profile.communityRoles": false, "friends.categorize": false });
    calls.length = 0; posts.length = 0;
    page = await ctx.newPage(); await setup(page);
    await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500); await page.click(".more-btn"); await page.waitForTimeout(1000);
    R = await page.locator('.rx-social,.rx-follows,[data-rx="follows"],.rx-crole,#rx-idv').count();
    const asked = calls.filter((c) => /profile-platform|following-exists|talent|groups\/roles/.test(c));
    check("profile off: no element", R === 0, String(R));
    // groups/roles (creator stats) belongs to another feature; profiles/get is shared with friends.categorize, which is off here too
    check("profile off: no social / follows / talent request", !asked.some((c) => /profiles\/get$|following-exists|talent/.test(c)), asked.join("\n"));
    await page.close();
  }, shut);

  await setSettings({ "profile.socialLinks": true, "profile.followsYou": true, "profile.idVerified": true, "profile.communityRoles": true, "friends.categorize": true });

  await part("game, as installed", async () => {
    // ── game: defaults (ALT on, quota off, server controls off) ──
    calls.length = 0; posts.length = 0;
    page = await ctx.newPage(); page.on("pageerror", (e) => { if (!ignore(e)) gerrs.push(e.message); });
    await setup(page);
    await page.goto("https://www.roblox.com/games/1818/Mock-Game", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".rx-alt-btn", { timeout: 15000 }).catch(() => {});
    R = { n: await page.locator(".rx-alt-btn").count(), hidden: await page.locator(".rx-alt-text:visible").count() === 0 };
    check("game: one ALT button (the picture whose alt is just the game name gets none), text hidden", R.n === 1 && R.hidden === true, JSON.stringify(R));
    await page.click(".rx-alt-btn"); // the description loads with the first press
    await page.locator(".rx-alt-text").first().waitFor({ timeout: 5000 }).catch(() => {});
    R = { shown: await page.locator(".rx-alt-text:visible").count() === 1, t: await words(page.locator(".rx-alt-text").first()), exp: await page.locator(".rx-alt-btn").first().getAttribute("aria-expanded") };
    check("game: ALT click shows the description over the picture", R.shown && R.t === "A red castle on a hill at sunset" && R.exp === "true", JSON.stringify(R));
    await page.waitForTimeout(1500);
    // (develop.roblox.com multiget/permissions is also read by the older All-ages notice, so only the quota read is checked here)
    check("game defaults: no quota stat, no server items, no quota request", await page.locator(".rx-bq,.rx-srvctl").count() === 0 &&
      !calls.some((c) => /free-badges-quota/.test(c)), calls.join("\n"));
    check("game defaults: Play in browser and sidebar counts untouched", await page.evaluate(() => getComputedStyle(document.querySelector(".play-on-web-button-container")).display !== "none" &&
      getComputedStyle(document.querySelector(".nav-friends .foundation-web-status-indicator")).display !== "none"));
    await page.screenshot({ path: path.join(OUT, "profilegame-game-alt.png"), clip: { x: 0, y: 0, width: 1000, height: 640 } });
    await page.close();
  }, shut);

  await part("game, all on", async () => {
    // ── game: quota + server controls + hide.* on ──
    await setSettings({ "games.badgeQuota": true, "games.serverControls": true, "hide.playInBrowser": true, "hide.friendCount": true, "hide.messageCount": true, "hide.appButton": true });
    calls.length = 0; posts.length = 0;
    page = await ctx.newPage(); page.on("pageerror", (e) => { if (!ignore(e)) gerrs.push(e.message); });
    await setup(page, true);
    await page.goto("https://www.roblox.com/games/1818/Mock-Game", { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".rx-bq", { timeout: 15000 }).catch(() => {});
    R = await page.locator(".rx-bq p").allTextContents();
    check("game: the free badges left today in the stats row", R.length === 2 && /badge/i.test(R[0]) && /\b3\b/.test(R[1]), JSON.stringify(R));
    await page.waitForSelector(".rx-srvctl", { timeout: 15000 }).catch(() => {});
    R = await Promise.all((await page.locator("#game-context-menu li").all()).map(words));
    check("game: restart + shutdown right after Configure, only after canManage", JSON.stringify(R) === JSON.stringify(["Configure this Place", ACTS.restart.label, ACTS.shutdown.label, "Copy link"]), JSON.stringify(R));
    // cancel sends nothing
    await page.click(".rx-srvctl[data-rx=shutdown] button");
    const ask = page.locator("dialog[role=alertdialog]"), press = (name) => ask.getByRole("button", { name, exact: true }).click(); // asleep for half a second: click() waits
    await ask.waitFor({ timeout: 5000 });
    const dlg = { t: await ask.locator("h2").innerText(), danger: await ask.locator("button.k-danger", { hasText: ACTS.shutdown.go }).count() === 1, body: await ask.innerText() };
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, "profilegame-game-confirm-dark.png") });
    await press("Cancel"); await ask.waitFor({ state: "detached" }); await page.waitForTimeout(500);
    check("game: shutdown asks first (danger button, names the game) and Cancel sends nothing", dlg.t === ACTS.shutdown.title && dlg.danger && dlg.body.includes("Mock Game") && !posts.some((p) => p[0] === "servers"), JSON.stringify({ dlg, posts }));
    // a page script clicking the confirm button cannot confirm
    await page.click(".rx-srvctl[data-rx=restart] button");
    await ask.waitFor({ timeout: 5000 });
    const go = ask.getByRole("button", { name: ACTS.restart.go, exact: true });
    await until(() => go.isEnabled()); // awake: from here on a real press counts
    await go.evaluate((b) => { b.click(); b.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, detail: 1 })); }); await page.waitForTimeout(400);
    check("game: a scripted (untrusted) click on Restart's confirm sends nothing", !posts.some((p) => p[0] === "servers"), JSON.stringify(posts));
    await press(ACTS.restart.go);
    const notice = page.locator(".k-ts").filter({ hasText: ACTS.restart.done });
    await notice.first().waitFor({ timeout: 8000 }).catch(() => {});
    R = await notice.count() === 1 ? await notice.locator(".k-tx").first().innerText() : `${await notice.count()} notices`;
    const sent = posts.filter((p) => p[0] === "servers");
    check("game: confirmed Restart sends ONE launch-update {universeId:4242, closeOldVersionsOnly:true} and says so", sent.length === 1 && JSON.stringify(sent[0][1]) === JSON.stringify({ universeId: 4242, closeOldVersionsOnly: true }) && R.trim() === ACTS.restart.done, JSON.stringify({ sent, R }));
    // All messages stand at the bottom in the middle now (the kit's one place for them). Roblox's chat bar is bottom right, about 300 wide.
    await page.waitForTimeout(400);
    const toastBox = await notice.first().evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: innerWidth, h: innerHeight }; });
    check("game: the notice is all in view, clear of the chat bar", toastBox.left >= 0 && toastBox.top >= 60 && toastBox.bottom <= toastBox.h && toastBox.right <= toastBox.w - 300, JSON.stringify(toastBox));
    R = await page.evaluate(() => ({
      pib: getComputedStyle(document.querySelector(".play-on-web-button-container")).display, friends: getComputedStyle(document.querySelector(".nav-friends .foundation-web-status-indicator")).display,
      msgs: getComputedStyle(document.querySelector(".nav-msg .foundation-web-status-indicator")).display, app: getComputedStyle(document.querySelector(".download-app-nav-item")).display,
      play: getComputedStyle(document.querySelector(".nav-friends")).display,
    }));
    check("hide.*: Play in browser, both sidebar counts and Download app hidden; the links themselves stay", R.pib === "none" && R.friends === "none" && R.msgs === "none" && R.app === "none" && R.play !== "none", JSON.stringify(R));
    await page.screenshot({ path: path.join(OUT, "profilegame-game-dark.png"), clip: { x: 0, y: 0, width: 1000, height: 700 } });
    // turning a switch off un-hides without a reload
    await setSettings({ "hide.friendCount": false });
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".nav-friends .foundation-web-status-indicator")).display !== "none", null, { timeout: 5000 }).catch(() => {});
    check("hide.*: switching friendCount off shows the count again without a reload", await page.evaluate(() => getComputedStyle(document.querySelector(".nav-friends .foundation-web-status-indicator")).display !== "none"));
    await page.close();
  }, shut);

  await part("Add friends on Home", async () => {
    // ── hide.addFriends on Home: only the Add friends tile goes, with its wrapper ──
    page = await ctx.newPage(); await setup(page);
    await page.goto("https://www.roblox.com/home", { waitUntil: "domcontentloaded" }); await page.waitForTimeout(800);
    const vis = () => page.evaluate(() => [...document.querySelectorAll(".friends-carousel-tile")].map((t) => t.checkVisibility()));
    const before = await vis();
    await setSettings({ "hide.addFriends": true });
    await page.waitForFunction(() => !document.querySelector(".friends-carousel-tile").checkVisibility(), null, { timeout: 5000 }).catch(() => {});
    const after = await vis();
    check("hide.addFriends: the Add friends tile goes, friend tiles stay", JSON.stringify(before) === "[true,true,true]" && JSON.stringify(after) === "[false,true,true]", JSON.stringify({ before, after }));
    await setSettings({ "hide.addFriends": false });
    await page.close();
  }, shut);

  await part("game, not the owner's", async () => {
    // ── server controls without manage permission: nothing added ──
    canManage = false; calls.length = 0;
    page = await ctx.newPage(); await setup(page);
    await page.goto("https://www.roblox.com/games/1818/Mock-Game", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3000);
    check("game: no manage permission -> no server items (one permission read on the page, shared)", await page.locator(".rx-srvctl").count() === 0 &&
      calls.filter((c) => c.includes("multiget/permissions")).length === 1, calls.join("\n"));
    await page.close();
  }, shut);

  check("game: no page errors", gerrs.length === 0, gerrs.join("\n"));
} catch (e) { check("the script itself", false, e.stack ?? e.message); }
await ctx.close();
process.exit(end());
