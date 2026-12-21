// MOCK ONLY: RoValra wave 2, lane misc. Stand-in login, account, Home and profile pages; every Roblox API is stubbed here, nothing
// reaches Roblox or Google. Waits about a minute once (the Continue refresh is limited to once a minute).
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
let failed = 0; const check = (n, ok, x = "") => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-rvm-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const set = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const setting = (id) => sw.evaluate(async (k) => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"]?.[k], id);
const rules = () => sw.evaluate(async () => (await chrome.declarativeNetRequest.getDynamicRules()).map((r) => r.condition.urlFilter));
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const nav = `<div id="header" class="rbx-header"><a class="icon-logo" style="display:inline-block;width:100px;height:28px;background:#ccc"></a><ul><li class="age-bracket-label"><span class="age-bracket-label-username">Me: </span>13+</li></ul></div>
<div id="left-navigation-container"><nav><ul><li><a href="/users/profile"><div><span>Me</span></div></a></li></ul></nav></div>`;
const page = (body, user = true) => `<!doctype html><html><head><title>t</title><link rel="icon" href="/favicon.ico">${user ? '<meta name="user-data" data-userid="10" data-name="me">' : ""}</head><body class="rbx-body light-theme" style="margin:0;font:14px sans-serif;background:#fff;color:#202227">${body}</body></html>`;
const LOGIN = page(`<div class="login-content-wrapper" style="width:360px;margin:40px auto"><input placeholder="Username"></div>`, false);
const ACCOUNT = page(`${nav}<div style="width:700px;margin:auto"><div class="setting-section"><h2 class="setting-section-header">Personal</h2><div class="section-content">birthday</div></div>
<div class="setting-section"><h2 class="setting-section-header">Login methods</h2><div class="section-content"><button id="account-change-password">Change password</button></div></div></div>`);
const PROFILE = page(`${nav}<div style="width:700px;margin:auto"><p class="about">Visit <a class="text-link" href="https://www.roblox.com/users/42/profile">https://www.roblox.com/users/42/profile</a> and <a class="text-link" href="https://www.roblox.com/communities/7/x">my group</a></p>
<img id="thumb" alt=""></div>`);
const sdui = ([u, p, name], i) => `<div id="collection-carousel-item" style="width:150px;flex:none"><div class="height-full"><div class="sdui-game-tile"><a class="sdui-game-tile-primary" href="https://www.roblox.com/games/${p}/g?placeId=${p}&universeId=${u}&position=${i}"><img alt="" width="150" height="100"><div data-sdui-text="true" class="text-title-medium">${name}</div></a></div></div></div>`;
const HOME = page(`${nav}<div id="HomeContainer" style="width:640px;margin:auto"><div class="react-friends-carousel-container"><div class="friends-carousel-container"><div class="friends-carousel-list-container" style="display:flex;gap:8px;overflow:hidden">${Array.from({ length: 14 }, (_, i) => `<div class="friends-carousel-tile" style="width:90px;height:110px;background:#e3e5ea">Friend ${i}</div>`).join("")}</div></div></div>
<div class="game-home-page-container"><div><h2>Continue</h2><div id="cont-row" style="display:flex;gap:12px;overflow:auto">${[[1, 100, "Alpha"], [2, 200, "Beta"], [3, 300, "Gamma"]].map(sdui).join("")}</div></div></div></div>`);

let recent = [3, 1, 2];
const calls = [], posts = [], thumbs = [];
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
await ctx.route(/^https:\/\/(?!www\.)[a-z0-9.-]+\.(roblox|rbxcdn|googleapis|gstatic)\.com\//, (r) => {
  const req = r.request(), u = req.url(), m = req.method();
  if (m === "OPTIONS") return r.fulfill({ status: 204, headers: { ...cors, "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH" } });
  const json = (b, s = 200) => r.fulfill({ status: s, headers: cors, body: JSON.stringify(b) });
  calls.push(`${m} ${u}`);
  if (u.startsWith("https://fonts.googleapis.com/")) return r.fulfill({ status: 200, contentType: "text/css", body: "" });
  if (u === "https://users.roblox.com/v1/users/10") return json({ id: 10, hasVerifiedBadge: true });
  if (u === "https://users.roblox.com/v1/users" && m === "POST") return json({ data: [{ id: 42, name: "target", displayName: "The Target", hasVerifiedBadge: true }] });
  if (u.startsWith("https://thumbnails.roblox.com/")) { thumbs.push(`${u} ${req.postData() ?? ""}`); return json({ data: [{ targetId: 42, state: "Completed", imageUrl: "https://tr.rbxcdn.com/x.png" }] }); }
  if (u.includes("player-hydration-service")) return json({ playerInfo: { isOriginalUser: true, originalAccountCreationTimestampMs: "1262304000000" } });
  if (u.includes("action-allowed-for-item-type")) return json({ isActionAllowed: false });
  if (u === "https://accountsettings.roblox.com/v1/themes/1/0") { if (m === "PATCH") posts.push(["theme", req.postData()]); return json({ themeType: "Light" }); }
  if (u.includes("user-heartbeats-api/pulse")) { posts.push(["pulse", req.postData()]); return json({}); }
  if (u.includes("search-landing-page-api")) return json({ sorts: [{ sortId: "RecentlyVisited", games: recent.map((id) => ({ universeId: id, rootPlaceId: id * 100, name: ["", "Alpha", "Beta", "Gamma"][id] })) }] });
  return json({}, 404);
});
await ctx.route("https://www.roblox.com/**", (r) => {
  const u = new URL(r.request().url()).pathname;
  const body = u === "/login" ? LOGIN : u.startsWith("/my/account") ? ACCOUNT : u === "/home" ? HOME : u.startsWith("/users/") ? PROFILE : null;
  return body ? r.fulfill({ status: 200, contentType: "text/html", body }) : r.fulfill({ status: 404, body: "" });
});
const visit = async (u) => { const p = await ctx.newPage(); p.on("pageerror", (e) => check("no page error", false, e.message)); await p.goto(u); return p; };
const has = (p, sel, ms = 8000) => p.waitForSelector(sel, { timeout: ms, state: "attached" }).then(() => true, () => false);
const count = (p, sel) => p.locator(sel).count();
const wait = (p, ms) => p.waitForTimeout(ms);

try {
  // ── login ──
  let p = await visit("https://www.roblox.com/login");
  check("login: warning above the form", await has(p, ".login-content-wrapper > #rx-login-note:first-child"));
  await p.screenshot({ path: path.join(OUT, "rvm-login.png") });
  await set({ "ui.loginNotice": false }); await wait(p, 400);
  check("login: switch off removes it", (await count(p, "#rx-login-note")) === 0);
  await p.close(); calls.length = 0;

  // ── profile: links, badge, look settings ──
  p = await visit("https://www.roblox.com/users/42/profile");
  check("pasted link becomes a pill with name", await has(p, "a.rx-rl .rx-rl-pill") && (await p.locator(".rx-rl-pill").innerText()).includes("The Target"));
  check("a named link keeps its words", (await p.locator('a[href*="communities"]').innerText()) === "my group");
  check("verified mark beside your name (menu + top bar)", await has(p, "#left-navigation-container .rx-vmark") && await has(p, ".age-bracket-label-username .rx-vmark"));
  check("no Google request while the font is default", !calls.some((c) => c.includes("googleapis")));
  await set({ "theme.favicon": PNG, "theme.background": PNG, "theme.backgroundBlur": 3, "theme.logo": PNG, "theme.scrollbar": "custom", "theme.font": "google", "theme.googleFont": "Open Sans", "retro.page2016": true });
  await wait(p, 800);
  check("favicon replaced", (await p.locator("#rx-favicon").getAttribute("href")) === PNG && (await count(p, 'link[rel="icon"]')) === 1);
  const css = await p.locator("#rx-sitemisc").textContent();
  check("background, logo, scrollbar, 2016 page and fixes in the sheet", /body::before/.test(css) && /\.icon-logo/.test(css) && /::-webkit-scrollbar\{width:8px/.test(css) && /#e3e3e3/.test(css) && /notification-margins/.test(css), css.slice(0, 200));
  check("Google font: only fonts.googleapis.com is asked", calls.some((c) => c.startsWith("GET https://fonts.googleapis.com/css2?family=Open+Sans")));
  await p.screenshot({ path: path.join(OUT, "rvm-profile.png") });
  await set({ "theme.favicon": "https://example.com/i.png", "theme.background": "", "theme.logo": "", "theme.scrollbar": "default", "theme.font": "default", "retro.page2016": false, "ui.siteFixes": false, "ui.verifiedBadge": false });
  await wait(p, 600);
  check("another website's favicon is refused, Roblox's comes back", (await count(p, "#rx-favicon")) === 0 && (await count(p, 'link[href="/favicon.ico"]')) === 1);
  check("off: sheet empty, badge gone", ((await p.locator("#rx-sitemisc").textContent()) ?? "") === "" && (await count(p, ".rx-vmark")) === 0);

  // ── headshot backgrounds ──
  await set({ "theme.noThumbBackground": true, "theme.noProfileFrame": true }); await wait(p, 800);
  thumbs.length = 0;
  await p.evaluate(async () => {
    await fetch("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=42");
    await fetch("https://thumbnails.roblox.com/v1/batch", { method: "POST", headers: { "content-type": "application/json" }, body: '[{"targetId":42}]' });
    await new Promise((res) => { const x = new XMLHttpRequest(); x.open("GET", "https://thumbnails.roblox.com/v1/users/avatar?userIds=42"); x.onloadend = res; x.send(); });
  });
  check("page's own thumbnail requests ask for no background / frame", thumbs.length === 3 && /includeBackground=false&includeProfileFrame=false/.test(thumbs[0]) && /"includeBackground":false,"includeProfileFrame":false/.test(thumbs[1]) && /includeBackground=false/.test(thumbs[2]), JSON.stringify(thumbs));
  await set({ "theme.noThumbBackground": false, "theme.noProfileFrame": false });
  await p.close();

  // ── account page ──
  p = await visit("https://www.roblox.com/my/account");
  check("first account + trusted creator rows", await has(p, ".rx-ac-first") && await has(p, ".rx-ac-trust") && (await p.locator(".rx-ac-first dd").innerText()) === "Yes" && (await p.locator(".rx-ac-trust dd").innerText()) === "No");
  check("theme switcher is off by default", (await count(p, ".rx-ac-theme")) === 0);
  await set({ "account.themeSwitcher": true });
  check("theme switcher appears with the current theme", await has(p, ".rx-ac-theme select:not([disabled])"));
  await p.focus(".rx-ac-theme select"); await p.keyboard.press("d");
  check("changing it asks first, nothing sent", await has(p, "#rx-confirm") && !posts.length);
  await p.click("#rx-confirm .rx-cf-no"); await wait(p, 400);
  check("Cancel sends nothing", !posts.length);
  await p.focus(".rx-ac-theme select"); await p.keyboard.press("d"); await p.click("#rx-confirm .rx-cf-yes"); await wait(p, 600);
  check("confirm saves the theme", posts.some((x) => x[0] === "theme" && /Dark/.test(x[1])) && (await count(p, "body.dark-theme")) === 1);
  await p.screenshot({ path: path.join(OUT, "rvm-account.png") });
  await p.close(); posts.length = 0;

  // ── presence ──
  await set({ "presence.offline": true });
  p = await visit("https://www.roblox.com/users/42/profile");
  check("appear offline asks in the page first", await has(p, "#rx-confirm") && (await rules()).length === 0);
  await p.click("#rx-confirm .rx-cf-no"); await wait(p, 500);
  check("Not now: nothing blocked, not asked again in this tab", (await rules()).length === 0 && (await count(p, "#rx-confirm")) === 0);
  await set({ "presence.offline": false }); await wait(p, 500);
  await set({ "presence.offline": true });
  await has(p, "#rx-confirm"); await p.click("#rx-confirm .rx-cf-yes"); await wait(p, 800);
  check("approved: heartbeat block rule added", (await rules()).some((u) => u.includes("user-heartbeats-api/pulse")));
  await set({ "presence.offline": false }); await wait(p, 800);
  check("off: rule removed", (await rules()).length === 0);
  await set({ "presence.studio": true });
  check("studio asks too", await has(p, "#rx-confirm"));
  check("studio: nothing sent before approval", !posts.some((x) => x[0] === "pulse"));
  await p.click("#rx-confirm .rx-cf-yes"); await wait(p, 1200);
  check("approved: Studio heartbeat sent", posts.some((x) => x[0] === "pulse" && /studioLocationInfo/.test(x[1])), JSON.stringify(posts));
  await set({ "presence.studio": false }); await wait(p, 500);
  await p.close();

  // ── Home: friends arrows + Continue refresh ──
  await set({ "home.friendsArrows": true, "home.friendCats": false, "friends.categorize": false, "home.rows": "1", "home.continuePrivate": false });
  p = await visit("https://www.roblox.com/home");
  check("arrow buttons on the friends row", await has(p, ".rx-fa > .rx-fa-next") && (await count(p, ".rx-fa-btn")) === 2);
  await p.hover(".friends-carousel-container"); await wait(p, 300);
  await p.click(".rx-fa-next"); await wait(p, 900);
  check("Next scrolls the row", await p.evaluate(() => document.querySelector(".rx-fa-list").scrollLeft > 0));
  await p.screenshot({ path: path.join(OUT, "rvm-home.png") });
  const order = () => p.evaluate(() => [...document.querySelectorAll("#cont-row > *")].sort((a, b) => (+a.style.order || 0) - (+b.style.order || 0)).map((n) => n.textContent.trim()).join());
  await wait(p, 800);
  check("Continue: accurate order on load", (await order()) === "Gamma,Alpha,Beta", await order());
  recent = [2, 3, 1];
  await p.evaluate(() => window.dispatchEvent(new Event("focus"))); await wait(p, 500);
  check("Continue: no refresh within a minute", (await order()) === "Gamma,Alpha,Beta");
  await wait(p, 61_000);
  await p.evaluate(() => window.dispatchEvent(new Event("focus"))); await wait(p, 1500);
  check("Continue: coming back later reorders the row", (await order()) === "Beta,Gamma,Alpha", await order());
  await set({ "home.friendsArrows": false }); await wait(p, 500);
  check("arrows removed when switched off", (await count(p, ".rx-fa-btn,.rx-fa-list")) === 0);
} finally {
  await ctx.close();
}
console.log(failed ? `${failed} FAILED` : "all passed");
process.exit(failed ? 1 : 0);
