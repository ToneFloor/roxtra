// MOCK ONLY: the RoValra profile/friends ports of 2026-12-21. Stand-in profile, home, friends and inventory pages, every Roblox API
// stubbed, nothing reaches Roblox.
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-rvprof-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 }, acceptDownloads: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const pre = { ...cors, "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS" };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const page_ = (dark, inner, extra = "") => `<!doctype html><html><head><title>mock</title><meta name="user-data" data-userid="10" data-name="me">${extra}</head>
<body class="rbx-body ${dark ? "dark-theme" : "light-theme"}" style="margin:0;font:16px sans-serif;${dark ? "background:#121215;color:#f7f7f8" : "background:#fff;color:#202227"}">${inner}</body></html>`;
const tile = (id, name) => `<div id="collection-carousel-item" style="flex:none;width:152px"><div class="base-tile"><a href="/communities/${id}/${name}"><span style="display:block;width:152px;height:100px;background:#99a"></span><div class="base-tile-metadata"><div><span>${name}</span></div></div></a></div></div>`;
const profile = (dark, id) => page_(dark, `<div class="profile-platform-container" style="width:970px;margin:auto">
<div class="user-profile-header"><div class="user-profile-header-details-avatar-container"><div class="avatar avatar-card-fullbody" style="width:100px;height:100px;background:#667;border-radius:50%"></div></div>
<div class="user-profile-header-info"><h1>Target</h1><div><span class="stylistic-alts-username">@target</span></div></div><p>No bio yet</p><button class="more-btn" aria-label="more" type="button">more</button></div>
<div class="profile-communities"><h2>Communities</h2><div style="display:flex;gap:12px">${tile(1, "Bravo")}${tile(2, "Charlie")}${tile(3, "Alpha")}</div></div></div>
<script>document.querySelector(".more-btn").onclick = () => { const d = document.createElement("div"); d.className = "foundation-web-dialog-content"; d.style.cssText = "position:fixed;top:60px;left:300px;width:480px;padding:24px;z-index:9;background:#888";
 d.innerHTML = '<div class="body"><div><span class="group-description-dialog-body-header">Bio</span><p>x</p></div></div>'; document.body.append(d); };</script>`);
const HOME = page_(false, `<div id="HomeContainer" style="padding:120px"><div class="friends-carousel-list" style="display:flex;gap:8px"><div class="friends-carousel-tile" style="width:90px;height:100px;background:#ccc"><a class="avatar-card-link" href="/users/42/profile">Target</a></div></div></div>`);
const card = (id) => `<li class="list-item avatar-card" id="${id}" style="width:300px"><div class="avatar-card-container"><div class="avatar-card-caption"><a class="text-overflow avatar-name" href="https://www.roblox.com/users/${id}/profile">Friend ${id}</a></div></div></li>`;
const FRIENDS = page_(false, `<div id="content"><div class="friends-content section"><ul class="hlist avatar-cards">${card(7)}${card(8)}</ul></div></div>`);
const INV = page_(true, `<div id="content" style="width:970px;margin:auto"><h1>My Inventory</h1><div id="assetsItems"></div></div>`);

const calls = [], writes = [];
let description = "I like cats\ns:building <b>stuff</b>\nbye", filtered = false;
async function setup(page, dark = false) {
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, async (r) => {
    const req = r.request(), u = req.url(), m = req.method();
    if (m === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const json = (b, s = 200) => r.fulfill({ status: s, headers: cors, body: JSON.stringify(b) });
    const bare = u.replace(/\?.*$/, "");
    calls.push(`${m} ${u}`);
    const body = () => JSON.parse(req.postData() || "null");
    if (m !== "GET" && !/multiProfileInsights|filter|presence|profiles|following|users$/.test(bare)) writes.push([m, u, body()]);
    if (u.startsWith("https://tr.rbxcdn.com/pic")) return r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "image/png" }, body: PNG });
    if (u === "https://t1.rbxcdn.com/model") return json({ camera: { position: { x: 0, y: 1, z: -6 }, direction: { x: 0, y: 0, z: 1 }, fov: 70 }, aabb: { min: { x: -1, y: -1, z: -1 }, max: { x: 1, y: 1, z: 1 } }, obj: "https://t1.rbxcdn.com/obj", textures: [] });
    if (u === "https://t1.rbxcdn.com/obj") return r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, body: "v -1 -1 0\nv 1 -1 0\nv 0 1 0\nvn 0 0 1\ng a\nf 1//1 2//1 3//1\n" });
    if (/thumbnails\.roblox\.com\/v1\/users\/avatar-3d/.test(u)) return json({ targetId: 42, state: "Completed", imageUrl: "https://t1.rbxcdn.com/model" });
    if (/thumbnails\.roblox\.com\/v1\/users\/(avatar|avatar-bust|avatar-headshot)\?userIds=42.*format=Png/.test(u)) return json({ data: [{ targetId: 42, state: "Completed", imageUrl: "https://tr.rbxcdn.com/pic.png" }] });
    if (u === "https://users.roblox.com/v1/users/42") return json({ id: 42, name: "target", description, created: "2020-01-01T00:00:00Z" });
    if (u === "https://users.roblox.com/v1/users/10") return json({ id: 10, name: "me", description, created: "2020-01-01T00:00:00Z" });
    if (u === "https://users.roblox.com/v1/users/authenticated") return json({ id: 10, name: "me" });
    if (bare === "https://users.roblox.com/v1/description") { description = body().description; return json({}); }
    if (bare.endsWith("/game-update-notifications/v1/filter")) return json({ isFiltered: filtered });
    if (bare.endsWith("/multiProfileInsights")) return json({ userInsights: body().userIds.map((id) => ({ targetUser: id, profileInsights: id === "8" ? [] : [{ insightCase: 2, friendRequestOriginInsight: { friendRequestOriginSource: 2 } }] })) });
    if (/games\.roblox\.com\/v2\/users\/42\/games/.test(u)) return json({ data: [{ id: 100, name: "Public Place", rootPlace: { id: 1000 } }], nextPageCursor: null });
    if (/game-passes\/v1\/universes\/100\/game-passes/.test(u)) return json({ gamePasses: [{ id: 5, displayName: "VIP", price: 100, isForSale: true }, { id: 6, name: "Tip", price: 5, isForSale: true }, { id: 7, name: "Gone", price: 9, isForSale: false }] });
    if (bare.endsWith("/can-view-inventory")) return json({ canView: true });
    if (/places\/inventory/.test(u)) return json({ data: [{ universeId: 100, placeId: 1000, name: "Public Place" }, { universeId: 200, placeId: 2000, name: "Secret Place" }], nextPageCursor: null });
    if (/badges\.roblox\.com\/v1\/users\/10\/badges/.test(u)) return json({ data: [{ id: 901, name: "First" }, { id: 902, name: "Second" }], nextPageCursor: null });
    if (/badges\.roblox\.com\/v1\/user\/badges\/\d+/.test(u)) return json({});
    if (/my-private-servers/.test(u)) return json({ data: [{ privateServerId: 31, name: "Mine", universeName: "G", ownerId: 10, active: true }, { privateServerId: 32, name: "Also mine", ownerId: 10, active: false }, { privateServerId: 33, name: "Theirs", ownerId: 99, active: true }], nextPageCursor: null });
    if (/vip-servers\/\d+/.test(u)) return json({});
    return json({}, 404);
  });
  await page.route("https://www.roblox.com/**", (r) => {
    const u = r.request().url();
    const p = /\/users\/(\d+)\/profile/.exec(u);
    const body = p ? profile(dark, p[1]) : /\/home$/.test(u) ? HOME : /\/users\/friends/.test(u) ? FRIENDS : /\/inventory/.test(u) ? INV : null;
    return body ? r.fulfill({ status: 200, contentType: "text/html", body }) : r.fulfill({ status: 404, body: "" });
  });
}
const errs = [];
const open = async (url, dark = false) => {
  const page = await ctx.newPage(); page.on("pageerror", (e) => { if (!/rbxcdn/.test(e.stack ?? "")) errs.push(e.message); });
  await setup(page, dark); await page.goto(url, { waitUntil: "domcontentloaded" }); return page;
};

try {
  // ── profile with defaults ──
  let page = await open("https://www.roblox.com/users/42/profile");
  await page.waitForSelector(".rx-ptools", { timeout: 15000 });
  await page.waitForSelector(".rx-gbar", { timeout: 10000 }).catch(() => {});
  await page.waitForSelector(".rx-status", { timeout: 10000 }).catch(() => {});
  let R = await page.evaluate(() => [...document.querySelectorAll(".rx-ptools button")].map((b) => b.textContent));
  check("profile: Copy ID and the four tool buttons", JSON.stringify(R) === JSON.stringify(["Copy ID", "Download picture", "3D avatar", "Passes", "Hidden experiences"]), JSON.stringify(R));
  R = await page.evaluate(() => [...document.querySelectorAll(".rx-ptools a")].map((x) => [x.textContent, x.getAttribute("href"), x.rel]));
  check("profile: quick links open the right pages for this player", JSON.stringify(R) === JSON.stringify([["Rolimons", "https://www.rolimons.com/player/42", "noopener noreferrer"], ["Inventory", "https://www.roblox.com/users/42/inventory", ""], ["Favorites", "https://www.roblox.com/users/42/favorites", ""]]), JSON.stringify(R));
  check("profile: nothing asked for passes / pictures / 3D / hidden before a click", !calls.some((c) => /game-passes|format=Png|avatar-3d|places\/inventory/.test(c)), calls.join("\n"));
  R = await page.evaluate(() => ({ t: document.querySelector(".rx-status")?.textContent, tag: document.querySelector(".rx-status")?.tagName, html: document.querySelector(".rx-status b") }));
  check("profile: status bubble shows the s: line as plain text, not a button", R.t === "building <b>stuff</b>" && R.tag === "DIV" && !R.html, JSON.stringify(R));
  check("profile: avatar framed, name colour off by default", await page.evaluate(() => getComputedStyle(document.querySelector(".avatar-card-fullbody")).boxShadow !== "none" && !document.querySelector(".stylistic-alts-username").style.color));
  const orders = () => page.evaluate(() => [...document.querySelectorAll("#collection-carousel-item")].map((t) => t.style.order));
  await page.click('.rx-gbar [data-sort="az"]');
  check("communities: A-Z sets CSS order, DOM order untouched", JSON.stringify(await orders()) === '["2","3","1"]', JSON.stringify(await orders()));
  await page.click('.rx-gbar [data-view="grid"]');
  check("communities: grid view", await page.evaluate(() => getComputedStyle(document.querySelector("#collection-carousel-item").parentElement).display === "grid"));
  await page.click('.rx-gbar [data-view="row"]');
  await page.click(".more-btn");
  await page.waitForSelector("#rx-origin", { timeout: 8000 }).catch(() => {});
  check("About: friended from", (await page.evaluate(() => document.querySelector("#rx-origin")?.textContent)) === "ConnectionFriended from an experience");
  await page.evaluate(() => document.querySelector(".foundation-web-dialog-content").remove());
  // download
  await page.click('[data-do="download"]');
  const dl = page.waitForEvent("download", { timeout: 10000 }).catch(() => null);
  await page.click('.rx-dlg [data-type="avatar-bust"]');
  const got = await dl;
  check("download: bust PNG saved with the username and size", got?.suggestedFilename() === "target_bust_420x420.png", got?.suggestedFilename());
  await page.keyboard.press("Escape");
  await page.click('[data-do="passes"]');
  await page.waitForSelector(".rx-dlg .rx-cell", { timeout: 8000 }).catch(() => {});
  R = await page.evaluate(() => [...document.querySelectorAll(".rx-dlg .rx-cell")].map((a) => [a.querySelector("b").textContent, a.href]));
  check("passes: only on sale, cheapest first, links to Roblox's pass page", JSON.stringify(R) === JSON.stringify([["Tip", "https://www.roblox.com/game-pass/6/-"], ["VIP", "https://www.roblox.com/game-pass/5/-"]]), JSON.stringify(R));
  await page.screenshot({ path: path.join(OUT, "rovalra-prof-passes.png") });
  await page.keyboard.press("Escape");
  await page.click('[data-do="hidden"]');
  await page.waitForSelector(".rx-dlg .rx-cell", { timeout: 8000 }).catch(() => {});
  R = await page.evaluate(() => [...document.querySelectorAll(".rx-dlg .rx-cell")].map((a) => a.textContent));
  check("hidden: only the unlisted place", JSON.stringify(R) === '["Secret Place"]', JSON.stringify(R));
  await page.keyboard.press("Escape");
  await page.click('[data-do="3d"]');
  await page.waitForSelector(".rx-p3d canvas", { timeout: 15000 }).catch(() => {});
  check("3D: viewer canvas in the page", await page.evaluate(() => !!document.querySelector(".rx-p3d canvas")), await page.evaluate(() => document.querySelector(".rx-p3d")?.textContent));
  await page.screenshot({ path: path.join(OUT, "rovalra-prof-profile.png") });
  await page.click('[data-do="3d"]');
  check("3D: second click closes it", await page.evaluate(() => !document.querySelector(".rx-p3d")));
  check("profile: nothing wrote to the account", writes.length === 0, JSON.stringify(writes));
  await page.close();

  // ── own profile: status edit is off by default, then on: confirm, keeps the rest of the About text ──
  page = await open("https://www.roblox.com/users/10/profile");
  await page.waitForSelector(".rx-status", { timeout: 15000 });
  check("own profile: editing is off by default", await page.evaluate(() => document.querySelector(".rx-status").tagName === "DIV"));
  await page.close();
  await setSettings({ "profile.statusEdit": true, "profile.usernameColor": true });
  page = await open("https://www.roblox.com/users/10/profile", true);
  await page.waitForSelector("button.rx-status", { timeout: 15000 });
  await page.waitForFunction(() => document.querySelector(".stylistic-alts-username").style.color, null, { timeout: 8000 }).catch(() => {});
  check("name colour on", await page.evaluate(() => !!document.querySelector(".stylistic-alts-username").style.color));
  await page.click("button.rx-status");
  await page.fill(".rx-dlg input", "gone fishing");
  await page.screenshot({ path: path.join(OUT, "rovalra-prof-status-dark.png") });
  await page.click(".rx-dlg .rx-dlg-body button");
  await page.click("#rx-confirm .rx-cf-no"); await page.waitForTimeout(300);
  check("status: Cancel writes nothing", writes.length === 0, JSON.stringify(writes));
  await page.click(".rx-dlg .rx-dlg-body button");
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => document.querySelector("button.rx-status")?.textContent === "gone fishing", null, { timeout: 8000 }).catch(() => {});
  check("status: one description POST that keeps the other lines", writes.length === 1 && writes[0][2].description === "I like cats\nbye\ns:gone fishing", JSON.stringify(writes));
  await page.close();
  writes.length = 0;

  // ── Home hover ──
  page = await open("https://www.roblox.com/home");
  await page.waitForTimeout(2000);
  await page.hover(".friends-carousel-tile");
  await page.waitForSelector(".rx-status-pop", { timeout: 8000 }).catch(() => {});
  check("home: hovering a friend shows their status", (await page.evaluate(() => document.querySelector(".rx-status-pop")?.textContent)) === "gone fishing");
  await page.close();

  // ── friends list ──
  page = await open("https://www.roblox.com/users/friends");
  await page.waitForSelector(".rx-origin", { timeout: 15000 }).catch(() => {});
  R = await page.evaluate(() => [...document.querySelectorAll(".avatar-card")].map((c) => c.querySelector(".rx-origin")?.textContent ?? null));
  check("friends: origin under the card Roblox names one for", JSON.stringify(R) === JSON.stringify(["Friended from an experience", null]), JSON.stringify(R));
  await page.close();

  // ── inventory: both off -> nothing; on -> confirm before each run ──
  page = await open("https://www.roblox.com/users/10/inventory/#!/badges");
  await page.waitForTimeout(2000);
  check("bulk off by default: no button", await page.evaluate(() => !document.querySelector('[data-rx^="bulk-"]')));
  await page.close();
  await setSettings({ "inventory.bulkBadges": true, "servers.privateBulk": true });
  page = await open("https://www.roblox.com/users/10/inventory/#!/badges", true);
  await page.click('[data-rx="bulk-badges"]', { timeout: 15000 });
  await page.waitForSelector(".rx-dlg .rx-row", { timeout: 8000 });
  await page.click('.rx-dlg [data-do="all"]');
  await page.screenshot({ path: path.join(OUT, "rovalra-prof-badges-dark.png") });
  await page.click(".rx-dlg button.rx-danger");
  await page.click("#rx-confirm .rx-cf-no"); await page.waitForTimeout(300);
  check("badges: Cancel removes nothing", writes.length === 0, JSON.stringify(writes));
  await page.click(".rx-dlg button.rx-danger");
  await page.evaluate(() => document.querySelector("#rx-confirm .rx-cf-yes").click()); await page.waitForTimeout(300);
  check("badges: a scripted confirm click does nothing", writes.length === 0, JSON.stringify(writes));
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => !document.querySelector(".rx-dlg .rx-row"), null, { timeout: 8000 }).catch(() => {});
  check("badges: one DELETE per selected badge", JSON.stringify(writes.map((w) => w[0] + " " + w[1])) === JSON.stringify(["DELETE https://badges.roblox.com/v1/user/badges/901", "DELETE https://badges.roblox.com/v1/user/badges/902"]), JSON.stringify(writes));
  await page.keyboard.press("Escape");
  writes.length = 0;
  await page.evaluate(() => (location.hash = "#!/private-servers"));
  await page.click('[data-rx="bulk-ps"]');
  await page.waitForSelector(".rx-dlg .rx-row", { timeout: 8000 });
  R = await page.evaluate(() => [...document.querySelectorAll(".rx-dlg .rx-row>span")].map((s) => s.textContent));
  check("private servers: only my own are listed", JSON.stringify(R) === '["Mine","Also mine"]', JSON.stringify(R));
  await page.click('.rx-dlg input[data-id="31"]');
  await page.click('.rx-dlg button:has-text("Turn off (1)")');
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => document.querySelectorAll(".rx-dlg .rx-row").length === 1, null, { timeout: 8000 }).catch(() => {});
  check("private servers: one PATCH {active:false} for the picked one", writes.length === 1 && writes[0][0] === "PATCH" && writes[0][1].endsWith("/vip-servers/31") && writes[0][2].active === false, JSON.stringify(writes));
  await page.close();
  check("no page errors", errs.length === 0, errs.join("\n"));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
