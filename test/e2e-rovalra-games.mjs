// MOCK ONLY: RoValra game-page ports of 2026-12-21 (lane "games"). Stand-in pages, every Roblox API and file stubbed, nothing reaches Roblox.
// Needs ffmpeg on PATH for the trailer playback check (skipped with a note otherwise).
import { launchTempContext } from "./temp-profile.mjs";
import { execFileSync } from "node:child_process";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
let webm = null;
try {
  const f = path.join(os.tmpdir(), `rx-rvg-${process.pid}.webm`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=15", "-f", "lavfi", "-i", "sine=r=48000", "-t", "2", "-c:v", "libvpx-vp9", "-b:v", "100k", "-c:a", "libopus", "-shortest", "-lag-in-frames", "0", "-muxpreload", "0", "-af", "asetpts=PTS+312", "-threads", "2", f]);
  webm = fs.readFileSync(f); fs.rmSync(f);
} catch { console.log("note: no ffmpeg, trailer playback not checked"); }

const ctx = await launchTempContext("rx-rvg-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true" };
const pre = { ...cors, "access-control-allow-headers": "content-type,x-csrf-token,x-bound-auth-token", "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS" };
const img = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='150' height='150'><rect width='150' height='150' fill='%23667'/></svg>";

const theme = (dark) => `rbx-body ${dark ? "dark-theme" : "light-theme"}`;
const bg = (dark) => (dark ? "background:#121215;color:#f7f7f8" : "background:#fff;color:#202227");
const head = `<meta name="user-data" data-userid="10" data-name="me"><style>.game-stat-container{display:flex}.tab-pane{display:none}.tab-pane.active{display:block}
#horizontal-tabs{display:flex;list-style:none;padding:0}#horizontal-tabs li{padding:8px 16px}.badge-row{display:flex;gap:8px;list-style:none}.stack-list{padding:0}.badge-image-container img{width:64px;height:64px}</style>`;
const badge = (i) => `<li class="stack-row badge-row"><div class="badge-image"><a href="/badges/${i}/b"><span class="thumbnail-2d-container badge-image-container"><img src="${img}"></span></a></div><div class="badge-content"><div class="badge-data-container"><div class="badge-name">Badge ${i}</div><p class="para-overflow">Do a thing</p></div><ul class="badge-stats-container"><li><div class="text-label">Rarity</div><div class="badge-stats-info">5%</div></li></ul></div></li>`;
const GAME = (dark) => `<!doctype html><html><head><title>game</title>${head}</head><body class="${theme(dark)}" style="margin:0;font:16px sans-serif;${bg(dark)}"><div id="content" style="width:970px;margin:auto">
<div id="game-detail-meta-data" data-universe-id="4242" data-place-id="1818" data-root-place-id="1818" data-place-name="Mock Game"></div>
<div class="game-main-content" style="display:flex;gap:16px"><div id="game-details-carousel-container" style="width:640px;height:360px;position:relative;background:#333"><div data-testid="carousel"><div class="carousel-item carousel-item-active"></div></div></div>
<div class="game-calls-to-action"><div class="game-title-container"><h1>Mock Game</h1></div><div id="game-details-play-button-container"><button class="btn-common-play-game-lg">Play</button></div></div></div>
<ul id="horizontal-tabs"><li id="tab-about" class="rbx-tab active"><a href="#!/about">About</a></li><li id="tab-store" class="rbx-tab"><a href="#!/store">Store</a></li></ul>
<div class="tab-content rbx-tab-content"><div id="about" class="tab-pane active"><div class="game-about-tab-container"><div class="game-badges-list"><div class="container-header"><h2>Badges</h2></div><ul class="stack-list">${[1, 2, 3, 4, 5, 6].map(badge).join("")}</ul></div></div></div>
<div id="store" class="tab-pane"><div id="rbx-game-passes"></div></div></div></div>
<script>document.getElementById("tab-store").onclick = () => { document.querySelectorAll(".tab-pane,.rbx-tab").forEach((e) => e.classList.remove("active")); document.getElementById("store").classList.add("active"); document.getElementById("tab-store").classList.add("active"); location.hash = "#!/store"; };
window.buyServer = () => { const x = new XMLHttpRequest(); x.open("POST", "https://games.roblox.com/v1/games/vip-servers/4242"); x.withCredentials = true; x.send("{}"); };</script></body></html>`;
const RESTRICTED = `<!doctype html><html><head><title>x</title>${head}</head><body class="${theme(false)}"><div id="game-detail-meta-data" data-universe-id="999" data-place-id="2020"></div><div id="game-details-unavailable-container"><div class="flex flex-col items-center"><p>Not available</p></div></div></body></html>`;
const PASSPAGE = `<!doctype html><html><head><title>x</title>${head}</head><body class="${theme(false)}"><div class="request-error-page-content">Page cannot be found</div></body></html>`;
const HOME = `<!doctype html><html><head><title>home</title>${head}</head><body class="${theme(false)}"><ul style="display:flex;padding:40px;list-style:none"><li class="game-card" style="width:150px"><a class="game-card-link" href="/games/1818/Mock"><span class="thumbnail-2d-container" style="display:block;width:150px;height:150px"><img style="width:150px;height:150px" src="${img}"></span><div class="game-card-name">Mock Game</div></a></li></ul></body></html>`;

const calls = [], posts = [];
let presenceN = 0;
const iso = (days) => new Date(Date.now() + days * 86_400_000).toISOString();
const event = (id, a, b) => ({ id, title: "Event " + id, subtitle: "Come along", eventTime: { startUtc: iso(a), endUtc: iso(b) }, eventCategories: [{ category: "newContent" }], thumbnails: [{ mediaId: 55 }], placeId: 1818 });
const asset = (id, name) => ({ id, name, assetType: { id: 8, name: "Hat" } });
const look = (assets) => ({ playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: {}, assets });

async function setup(page) {
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, async (r) => {
    const req = r.request(), u = req.url(), m = req.method();
    if (m === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const json = (b, s = 200) => r.fulfill({ status: s, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(b) });
    calls.push(`${m} ${u}`);
    if (m !== "GET") posts.push([m, u, req.postData()]);
    if (u === "https://users.roblox.com/v1/users/authenticated") return json({ id: 10, name: "me", displayName: "me" });
    if (u.startsWith("https://tr.rbxcdn.com/")) return r.fulfill({ status: 200, headers: { ...cors, "content-type": "image/svg+xml" }, body: "<svg xmlns='http://www.w3.org/2000/svg' width='150' height='150'><rect width='150' height='150' fill='#667'/></svg>" });
    if (u.startsWith("https://thumbnails.roblox.com/")) {
      const ids = new URL(u).searchParams; const list = [...ids.entries()].find(([k]) => /Ids$/.test(k))?.[1].split(",") ?? [];
      return json({ data: list.map((i) => ({ targetId: Number(i), state: "Completed", imageUrl: "https://tr.rbxcdn.com/x" })) });
    }
    if (/virtual-events\/v1\/universes\/4242\/virtual-events/.test(u)) return json({ data: [event("101", -1, 2), event("102", 3, 4)] });
    if (/virtual-events\/v2\/universes\/4242\/experience-events/.test(u)) return json({ data: [event("90", -9, -8)] });
    if (/rsvps\/counters/.test(u)) return json({ counters: { going: 1234 } });
    if (/virtual-events\/102\/rsvps$/.test(u)) return json({});
    if (u.startsWith("https://games.roblox.com/v2/games/4242/media")) return json({ data: [{ assetType: "Video", videoId: 7, approved: true }] });
    if (u === "https://assetdelivery.roblox.com/v1/assets/batch") return json([{ location: "https://c0.rbxcdn.com/m/master.m3u8" }]);
    if (u === "https://c0.rbxcdn.com/m/master.m3u8") return r.fulfill({ status: 200, headers: cors, body: "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=5\nv.m3u8\n" });
    if (u === "https://c0.rbxcdn.com/m/v.m3u8") return r.fulfill({ status: 200, headers: cors, body: "#EXTM3U\n#EXTINF:2,\ns0.webm\n" });
    if (u === "https://c0.rbxcdn.com/m/s0.webm") return r.fulfill({ status: 200, headers: { ...cors, "content-type": "video/webm" }, body: webm ?? Buffer.alloc(8) });
    if (u.startsWith("https://avatar.roblox.com/v2/avatar/users/10/outfits")) return json({ data: [{ id: 31, name: "Knight" }, { id: 32, name: "Chef" }], paginationToken: null });
    if (u === "https://avatar.roblox.com/v2/avatar/avatar") return json(look([asset(1, "Old hat")]));
    if (u === "https://avatar.roblox.com/v3/outfits/31/details") return json({ ...look([asset(2, "Knight helm")]), name: "Knight" });
    if (/avatar\.roblox\.com\/v\d\/avatar\/set-/.test(u)) return json({ success: true });
    if (u === "https://apis.roblox.com/checkout/v1/offers?featureKeys=ROBLOX_SHOP") return json({ offers: [{ offerStatus: "AVAILABLE", presentationData: [{ type: "BANNER", banner: { title: "20% off in games" } }] }] });
    if (u.startsWith("https://apis.roblox.com/marketplace-widgets/v1/widgets/shop-widgets")) return json({ categories: [{ id: 1, name: "Boosts", items: [{ type: "Product", id: 5 }] }, { id: 2, name: "VIP", items: [{ type: "GamePass", id: 6 }] }] });
    if (u.startsWith("https://apis.roblox.com/developer-products/v2/universes/4242/")) return json({ developerProducts: [{ ProductId: 5, Name: "100 Coins", PriceInRobux: 25 }] });
    if (/game-passes\/v1\/universes\/(4242|999)\/game-passes/.test(u)) return json({ gamePasses: [{ id: 6, displayName: "VIP", price: 100, isForSale: true, displayIconImageAssetId: 3 }] });
    if (u === "https://apis.roblox.com/game-passes/v1/game-passes/6/product-info") return json({ Name: "VIP", PriceInRobux: 100, IsForSale: true, IconImageAssetId: 3, Creator: { Name: "Maker", CreatorTargetId: 4, CreatorType: "User" } });
    if (u.startsWith("https://games.roblox.com/v1/games?universeIds=999")) return json({ data: [{ id: 999, name: "Hidden Place", creator: { id: 4, name: "Maker", type: "User" }, rootPlaceId: 2020 }] });
    if (u.startsWith("https://games.roblox.com/v1/games/1818/private-servers")) return json({ data: [{ vipServerId: 61, name: "Pals", playing: 2, maxPlayers: 10, owner: { id: 4, displayName: "Maker" }, accessCode: "code-1" }] });
    if (/v1\/games\/vip-servers\/4242$/.test(u)) return json({ vipServerId: 77 });
    if (u === "https://games.roblox.com/v1/vip-servers/77/permissions") return json({});
    if (u === "https://presence.roblox.com/v1/presence/users") return json({ userPresences: [presenceN++ ? { userPresenceType: 2, placeId: 1818, gameId: "abcdef01-2222-3333-4444-555555555555" } : { userPresenceType: 1 }] });
    return json({}, 404);
  });
  await page.route("https://www.roblox.com/**", (r) => {
    const u = r.request().url(), html = (body) => r.fulfill({ status: 200, contentType: "text/html", body });
    if (/\/games\/1818/.test(u)) return html(GAME(/dark/.test(u)));
    if (/\/games\/2020/.test(u)) return html(RESTRICTED);
    if (/\/game-pass\/6/.test(u)) return html(PASSPAGE);
    if (/\/home$/.test(u)) return html(HOME);
    return r.fulfill({ status: 404, body: "" });
  });
}
const errs = [];
async function open(url) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { if (!/rbxcdn/.test(e.stack ?? "")) errs.push(`${url}: ${e.message}`); });
  await setup(page); await page.goto(url, { waitUntil: "domcontentloaded" });
  return page;
}
const has = (re) => calls.some((c) => re.test(c));
const wait = (page, sel, t = 15000) => page.waitForSelector(sel, { timeout: t }).catch(() => {});

try {
  // ── defaults ──
  let page = await open("https://www.roblox.com/games/1818/Mock-Game");
  await wait(page, "#tab-rx-events"); await wait(page, ".rx-blayout");
  await page.waitForTimeout(1200);
  check("defaults: Events tab and List/Grid switch; no trailer, no Quick outfits", await page.evaluate(() => !!document.querySelector("#tab-rx-events") && !!document.querySelector(".rx-blayout") && !document.querySelector(".rx-tr-btn,#rx-qo-btn")));
  check("defaults: nothing asked for events, shop, offers, media or outfits at load", !has(/virtual-events|marketplace-widgets|checkout\/v1|\/media|outfits/), calls.join("\n"));
  await page.click("#tab-rx-events"); await wait(page, ".rx-ev-card");
  await page.waitForFunction(() => /going/.test(document.querySelector(".rx-ev-going")?.textContent ?? ""), null, { timeout: 8000 }).catch(() => {});
  let R = await page.evaluate(() => ({ ids: [...document.querySelectorAll(".rx-ev-card")].map((c) => c.dataset.id), going: document.querySelector(".rx-ev-going")?.textContent, notify: !!document.querySelector("[data-rx=ev-notify]"), join: !!document.querySelector("[data-rx=ev-join]") }));
  check("events: upcoming (live first) with going count, Join on the live one, no Notify button by default", R.ids.join() === "101,102" && /1,234 going/.test(R.going) && R.join && !R.notify, JSON.stringify(R));
  await page.screenshot({ path: path.join(OUT, "rvg-events.png") });
  await page.click("[data-rx=ev-past]");
  check("events: Past shows the ended one", await page.evaluate(() => [...document.querySelectorAll(".rx-ev-card")].map((c) => c.dataset.id).join()) === "90");
  await page.click(".rx-blayout button:nth-child(2)").catch(() => {});
  await page.click("#tab-about a"); await page.evaluate(() => { document.querySelectorAll(".tab-pane").forEach((e) => e.classList.remove("active")); document.querySelector("#about").classList.add("active"); });
  await page.click(".rx-blayout button:nth-child(2)");
  R = await page.evaluate(() => ({ d: getComputedStyle(document.querySelector(".game-badges-list ul.stack-list")).display, v: localStorage.getItem("rx.badgeLayout") }));
  check("badges: Grid lays the rows out as a grid and is remembered", R.d === "grid" && R.v === "grid", JSON.stringify(R));
  await page.screenshot({ path: path.join(OUT, "rvg-badgegrid.png") });
  // store
  await page.click("#tab-store"); await wait(page, "#rx-shop [data-rx=shop-open]"); await wait(page, ".rx-sh-offer");
  check("store: discounts listed once the tab is open; shop not asked before its button", await page.evaluate(() => /20% off in games/.test(document.querySelector(".rx-sh-offer")?.textContent ?? "")) && !has(/marketplace-widgets/));
  await page.click("#rx-shop [data-rx=shop-open]"); await wait(page, ".rx-sh-card");
  R = await page.evaluate(() => ({ cats: [...document.querySelectorAll(".rx-sh-cats button")].map((b) => b.textContent), cards: [...document.querySelectorAll(".rx-sh-card")].map((c) => [c.textContent, c.getAttribute("href")]) }));
  check("store: All / Boosts / VIP with a product and a pass card", R.cats.join() === "All,Boosts,VIP" && R.cards.length === 2 && /100 CoinsR\$ 25 · Product/.test(R.cards[0][0]) && /\/game-pass\/6\//.test(R.cards[1][1]), JSON.stringify(R));
  await page.screenshot({ path: path.join(OUT, "rvg-shop.png") });
  check("store: nothing was written", !posts.some((p) => !/get-profiles/.test(p[1])), JSON.stringify(posts));
  await page.close();

  // ── everything on ──
  await setSettings({ "games.eventNotify": true, "games.trailer": true, "games.quickOutfits": true, "servers.psAutoFriends": true });
  calls.length = 0; posts.length = 0;
  page = await open("https://www.roblox.com/games/1818/dark");
  await wait(page, ".rx-tr-btn"); await wait(page, "#rx-qo-btn");
  check("trailer: button on the picture, no video file fetched before the click", await page.evaluate(() => !!document.querySelector(".rx-tr-btn")) && !has(/assetdelivery|master\.m3u8/));
  await page.click(".rx-tr-btn");
  if (webm) {
    await page.waitForFunction(() => (document.querySelector(".rx-tr video")?.currentTime ?? 0) > 0.3, null, { timeout: 15000 }).catch(() => {});
    R = await page.evaluate(() => { const v = document.querySelector(".rx-tr video"); return { t: v?.currentTime, w: v?.videoWidth, paused: v?.paused, rs: v?.readyState, muted: v?.muted, buf: v?.buffered.length ? [v.buffered.start(0), v.buffered.end(0)] : [], err: document.querySelector(".rx-tr-err")?.textContent ?? v?.error?.message }; });
    check("trailer: plays the streamed WebM inside the picture area", R.t > 0.3 && R.w === 320, JSON.stringify(R));
  }
  await page.screenshot({ path: path.join(OUT, "rvg-trailer-dark.png") });
  await page.click(".rx-tr-x");
  check("trailer: Close removes the video and brings the button back", await page.evaluate(() => !document.querySelector(".rx-tr") && !document.querySelector(".rx-tr-btn").hidden));
  // quick outfits
  await page.click("#rx-qo-btn"); await wait(page, ".rx-qo-tile");
  await page.screenshot({ path: path.join(OUT, "rvg-outfits-dark.png") });
  await page.click(".rx-qo-tile[data-id='31']"); await wait(page, "#rx-confirm");
  const dlg = await page.evaluate(() => document.querySelector("#rx-confirm")?.textContent);
  await page.click("#rx-confirm .rx-cf-no"); await page.waitForTimeout(500);
  check("outfits: confirm lists the change; Cancel sends nothing", /Knight helm/.test(dlg) && /Old hat/.test(dlg) && !posts.some((p) => /set-/.test(p[1])), JSON.stringify({ dlg, posts }));
  await page.click(".rx-qo-tile[data-id='31']"); await wait(page, "#rx-confirm"); await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => /Now wearing/.test(document.querySelector("#rx-qo .rx-qo-msg")?.textContent ?? ""), null, { timeout: 15000 }).catch(() => {});
  check("outfits: after confirm the outfit is worn", posts.some((p) => /set-wearing-assets/.test(p[1])), JSON.stringify(posts));
  await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  // notify me
  posts.length = 0;
  await page.click("#tab-rx-events"); await wait(page, "[data-rx=ev-notify]");
  await page.click("[data-rx=ev-notify]"); await wait(page, "#rx-confirm"); await page.click("#rx-confirm .rx-cf-no"); await page.waitForTimeout(300);
  const none = posts.length === 0;
  await page.click("[data-rx=ev-notify]"); await wait(page, "#rx-confirm"); await page.click("#rx-confirm .rx-cf-yes"); await page.waitForTimeout(800);
  check("events: Notify me asks first, then sends rsvpStatus going", none && posts.some((p) => /102\/rsvps$/.test(p[1]) && JSON.parse(p[2]).rsvpStatus === "going"), JSON.stringify(posts));
  // friends allowed on a new private server
  posts.length = 0;
  await page.waitForTimeout(500);
  await page.evaluate(() => window.buyServer()); await wait(page, "#rx-confirm", 10000);
  R = await page.evaluate(() => document.querySelector("#rx-confirm h2")?.textContent);
  check("private server: Roblox's create answer brings the confirm; nothing sent yet", /friends join/i.test(R ?? "") && !posts.some((p) => p[0] === "PATCH"), JSON.stringify({ R, posts }));
  await page.click("#rx-confirm .rx-cf-yes"); await wait(page, "[data-rx=psnew-note]", 8000);
  check("private server: confirm sends friendsAllowed for the new server", posts.some((p) => p[0] === "PATCH" && /vip-servers\/77\/permissions$/.test(p[1]) && JSON.parse(p[2]).friendsAllowed === true), JSON.stringify(posts));
  // join info in the launch notice
  await page.click("[data-rx=ev-join]"); await wait(page, "#rx-launch .rx-ln-info");
  await page.waitForFunction(() => /abcdef01/.test(document.querySelector("#rx-launch .rx-ln-info")?.textContent ?? ""), null, { timeout: 25000 }).catch(() => {});
  R = await page.evaluate(() => document.querySelector("#rx-launch .rx-ln-info")?.textContent);
  check("launch notice: public server, then the server ID from your presence", /Public server/.test(R ?? "") && /abcdef01-2222/.test(R ?? ""), String(R));
  check("launch notice: joining sends no gamejoin request", !has(/gamejoin/));
  await page.screenshot({ path: path.join(OUT, "rvg-joininfo-dark.png") });
  await page.close();

  // ── private games ──
  page = await open("https://www.roblox.com/games/2020/Hidden"); await wait(page, "#rx-pv-list");
  check("restricted page: passes listed under the public details", await page.evaluate(() => /VIP/.test(document.querySelector("#rx-pv-list")?.textContent ?? "") && !!document.querySelector("#rx-restricted #rx-pv-list")));
  await page.screenshot({ path: path.join(OUT, "rvg-restricted.png") }); await page.close();
  page = await open("https://www.roblox.com/game-pass/6/VIP"); await wait(page, "#rx-pv-one");
  check("pass error page: public record of the pass", await page.evaluate(() => /VIP.*Price: R\$ 100/s.test(document.querySelector("#rx-pv-one")?.textContent ?? "")));
  await page.close();

  // ── quick play private servers ──
  calls.length = 0;
  page = await open("https://www.roblox.com/home"); await page.waitForTimeout(1500);
  await page.hover("li.game-card .thumbnail-2d-container"); await wait(page, ".rx-pq", 8000);
  check("quick play: Private button on hover, no request yet", await page.evaluate(() => !!document.querySelector(".rx-pq")) && !has(/private-servers/));
  await page.click(".rx-pq"); await wait(page, "#rx-pq-pop button");
  R = await page.evaluate(() => document.querySelector("#rx-pq-pop")?.textContent);
  check("quick play: lists the private server with Join", /Pals.*Maker · 2\/10.*Join/s.test(R ?? ""), String(R));
  await page.screenshot({ path: path.join(OUT, "rvg-quickplay-private.png") });
  await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  check("quick play: Escape closes the list", await page.evaluate(() => !document.querySelector("#rx-pq-pop")));
  await page.close();
  check("no page errors", errs.length === 0, errs.join("\n"));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
