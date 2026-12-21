// MOCK ONLY: the RoValra wave 2 "avcr" ports. Stand-in /my/avatar, profile and create.roblox.com pages (create.roblox.com test ids
// read from the live logged-out store page 2026-12-21), every Roblox API stubbed, nothing reaches Roblox.
// Run: RX_OUT=dist-avcr node test/e2e-rovalra-avcr.mjs
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const ctx = await launchTempContext("rx-avcr-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 800 }, acceptDownloads: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const errs = [], seen = [];
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQv8BD/kD/YURmXYAAAAASUVORK5CYII=", "base64");

// ── pages ──
const img = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=";
const card = (id, name) => `<li class="list-item item-card" style="width:150px;list-style:none"><div class="item-card-container"><div class="item-card-thumb" data-thumbnail-target-id="${id}" data-thumbnail-type="Asset" style="height:150px;background:#888"></div><div class="item-card-name">${name}</div></div></li>`;
const ITEMS = [[1, "Red Valkyrie"], [2, "Blue Cap"], [3, "Red Scarf"], ...Array.from({ length: 40 }, (_, i) => [100 + i, "Filler " + i])];
const AVATAR = `<!doctype html><html><head><title>Avatar</title><meta name="user-data" data-userid="10" data-name="me">
<style>.toggle-three-dee{}.left-wrapper{width:300px;float:left}#right{margin-left:320px}ul.item-cards-stackable{display:flex;flex-wrap:wrap;gap:8px;padding:0}</style></head>
<body class="rbx-body light-theme" style="margin:0;font:14px sans-serif"><div id="content" style="width:1000px;margin:auto"><div class="row">
<div class="left-wrapper"><div class="avatar-back" style="height:300px;background:#d9b38c">preview</div>
<div class="avatar-type-toggle-scale"><button role="switch" id="r6sw">R6</button></div><button class="toggle-three-dee" id="d3">3D</button></div>
<div id="right"><div class="tab-content"><div class="tab-pane active"><ul class="item-cards-stackable">${ITEMS.map(([i, n]) => card(i, n)).join("")}</ul></div></div></div></div></div>
<script>window.__switched=0;window.__d3=0;
document.getElementById("d3").onclick=()=>{window.__d3++;const b=document.getElementById("d3");b.textContent=b.textContent==="3D"?"2D":"3D"};
document.getElementById("r6sw").onclick=()=>setTimeout(()=>{const d=document.createElement("div");d.className="foundation-web-dialog-overlay";d.innerHTML='<div>Switch to R6? Some items will not show.<button class="x">Cancel</button><button class="bg-action-emphasis">Switch</button></div>';d.querySelector(".bg-action-emphasis").onclick=()=>{window.__switched++;d.remove()};d.querySelector(".x").onclick=()=>d.remove();document.body.append(d)},60);
</script></body></html>`;
const PROFILE = `<!doctype html><html><head><title>profile</title><meta name="user-data" data-userid="10" data-name="me"></head><body class="rbx-body dark-theme" style="background:#121215;color:#eee">
<div class="profile-platform-container" style="width:970px;margin:auto"><div class="profile-header-overlay"><button class="more-btn" aria-label="more">more</button></div><div class="profile-content"></div></div>
<script>document.querySelector(".more-btn").onclick=()=>{const d=document.createElement("div");d.className="foundation-web-dialog-content";d.innerHTML='<div class="body"><div><span class="group-description-dialog-body-header">Bio</span></div></div>';document.body.append(d)};</script></body></html>`;
const HOME = `<!doctype html><html><head><title>home</title><meta name="user-data" data-userid="10" data-name="me"></head><body class="rbx-body light-theme"><div id="left-navigation-container"><nav><ul>
<li><a class="lnk" href="/users/friends"><span>i</span><span>Friends</span></a></li><li><a class="lnk" href="/communities"><span>i</span><span>Communities</span></a></li><li><a class="lnk" href="/x"><span>i</span><span>Blog</span></a></li></ul></nav></div></body></html>`;
const STORE = `<!doctype html><title>Anim - Creator Store</title><body><div data-testid="PLAYWRIGHT_thumbnailColumn"><div style="width:200px;height:200px"><img class="x-thumbnailImage" src="${img}" style="width:200px;height:200px"></div></div><div data-testid="assetButtonsTestId"><button>Get</button></div></body>`;
const NOTFOUND = `<!doctype html><title>Creator Store</title><body><main><div data-testid="errorPage"><p>We couldn't find the page you were looking for</p></div></main></body>`;
const VERSIONS = `<!doctype html><title>Version History</title><body><table><tbody><tr data-testid="version-history-0"><td>12</td><td>today</td><td></td></tr><tr data-testid="version-history-1"><td>11</td><td>yesterday</td><td></td></tr></tbody></table></body>`;

// ── stubs ──
const json = (r, body, origin, status = 200) => r.fulfill({ status, headers: { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS", "access-control-expose-headers": "x-csrf-token", "content-type": "application/json" }, body: JSON.stringify(body) });
const html = (r, body) => r.fulfill({ status: 200, contentType: "text/html", body });
let csrf = true;
await ctx.route(/^https:\/\/[a-z0-9.-]+\.(roblox|rbxcdn)\.com\//, (r) => {
  const req = r.request(), u = new URL(req.url()), p = u.pathname, host = u.hostname;
  const origin = req.headers().origin ?? (req.headers().referer?.includes("create.roblox") ? "https://create.roblox.com" : "https://www.roblox.com");
  if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS" } });
  if (host === "www.roblox.com") return html(r, p === "/my/avatar" ? AVATAR : p.startsWith("/users/10/profile") || p.startsWith("/users/42/profile") ? PROFILE : p === "/home" ? HOME : "<!doctype html>");
  if (host === "create.roblox.com") return html(r, p.startsWith("/store/asset/1") ? NOTFOUND : p.startsWith("/store/asset/") ? STORE : p.includes("version-history") ? VERSIONS : "<!doctype html>");
  seen.push(req.method() + " " + host + p);
  if (host === "users.roblox.com") return json(r, { id: 10, name: "me" }, origin);
  if (host === "catalog.roblox.com" && p === "/v1/catalog/items/details") {
    if (!req.headers()["x-csrf-token"]) return r.fulfill({ status: 403, headers: { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", "access-control-expose-headers": "x-csrf-token", "x-csrf-token": "t" }, body: "{}" });
    return json(r, { data: req.postDataJSON().items.map((i) => ({ id: i.id, itemType: "Asset", creatorName: i.id === 1 ? "Roblox" : "Bob", price: i.id === 1 ? 5000 : 10, itemRestrictions: i.id === 1 ? ["Limited"] : [], lowestPrice: i.id === 1 ? 5000 : undefined })) }, origin);
  }
  if (p.includes("/favorites/assets/")) return json(r, 41, origin);
  if (p.includes("/favorites/users/")) return json(r, null, origin);
  if (host === "economy.roblox.com") return json(r, p.includes("/1/") ? { Name: "Old Model", AssetTypeId: 10, Description: "gone but here", Created: "2015-01-02T00:00:00Z", Creator: { Name: "Bob" } } : { Name: "Anim", AssetTypeId: 95 }, origin);
  if (host === "assetdelivery.roblox.com") return json(r, { locations: [{ location: "https://c0.rbxcdn.com/" + (p.includes("/version/") ? "place" : p.endsWith("/555") ? "manifest" : "sheet") }] }, origin);
  if (host === "c0.rbxcdn.com") {
    const body = p === "/manifest" ? Buffer.from(JSON.stringify({ clips: [{ frames: [{ index: 0, duration: 50 }, { index: 1, duration: 50 }] }], frames: [{ asset: "rbxassetid://7", rect: [0, 0, 1, 1] }, { asset: "rbxassetid://7", rect: [1, 0, 2, 1] }] })) : p === "/sheet" ? PNG : Buffer.from("<roblox!binary-place");
    return r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, body });
  }
  if (host === "inventory.roblox.com" && p.includes("/is-owned")) return json(r, p.includes("119934643965525"), origin);
  if (host === "games.roblox.com" && p === "/v1/games") return json(r, { data: [{ id: 77, name: "Mock Game", rootPlaceId: 1818 }] }, origin);
  if (host === "thumbnails.roblox.com") return json(r, { data: [] }, origin);
  return json(r, {}, origin);
});
// the worker's own requests (favourite): answered inside the worker
await sw.evaluate(() => {
  globalThis.__fav = []; const real = globalThis.fetch;
  globalThis.fetch = async (u, o = {}) => {
    const url = String(u);
    if (url.includes("users.roblox.com/v1/users/authenticated")) return new Response('{"id":10}', { status: 200 });
    if (url.includes("/favorite")) {
      if (!o.headers?.["x-csrf-token"]) return new Response("", { status: 403, headers: { "x-csrf-token": "t" } });
      globalThis.__fav.push(o.method + " " + url); return new Response("", { status: 200 });
    }
    return real(u, o);
  };
});
const waitFor = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const visible = (p) => p.$$eval("li.item-card", (l) => l.filter((x) => x.offsetParent).length);

try {
  await setSettings({ "avatar.studio": false, "avatar.aved": false, "avatar.quick": false, "avatar.advanced": false, "bar.webClient": false });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(e.message));

  // ── Roblox's avatar editor ──
  await page.goto("https://www.roblox.com/my/avatar");
  check("search box appears above the grid", await waitFor(async () => !!(await page.$("[data-rx=grid-tools] + ul.item-cards-stackable"))));
  check("no item details read before a filter is used", !seen.some((s) => s.includes("items/details")));
  await page.fill("[data-rx=grid-search]", "red");
  check("search narrows to the two red items", await waitFor(async () => (await visible(page)) === 2), String(await visible(page)));
  await page.fill("[data-rx=grid-search]", "");
  await waitFor(async () => (await visible(page)) === 43);
  await page.click("[data-rx=grid-filters]");
  await page.fill("[data-rx=grid-min]", "1000");
  await page.press("[data-rx=grid-min]", "Enter");
  check("price filter leaves the expensive item", await waitFor(async () => (await visible(page)) === 1), String(await visible(page)));
  await page.screenshot({ path: path.join(OUT, "avcr-avatar.png") });
  await page.click("[data-rx=grid-tools] button:has-text('Clear')");
  check("Clear shows everything again", await waitFor(async () => (await visible(page)) === 43));
  await page.evaluate(() => scrollTo(0, 900));
  check("preview follows the scroll", await waitFor(async () => (await page.$eval(".avatar-back", (e) => e.getBoundingClientRect().top)) >= 0), String(await page.$eval(".avatar-back", (e) => e.getBoundingClientRect().top)));
  await page.evaluate(() => scrollTo(0, 0));
  await page.click("#r6sw");
  await page.waitForTimeout(600);
  check("R6 warning stays by default", (await page.evaluate(() => window.__switched)) === 0 && !!(await page.$(".foundation-web-dialog-overlay")));
  await setSettings({ "avatar.r6NoWarn": true });
  await page.reload();
  await page.waitForSelector("[data-rx=grid-tools]");
  await page.click("#r6sw");
  check("R6 warning answered once when turned on", await waitFor(async () => (await page.evaluate(() => window.__switched)) === 1 && !(await page.$(".foundation-web-dialog-overlay"))));

  // ── profile: age check + your playtime ──
  await sw.evaluate(async () => { const d = new Date(), pad = (n) => String(n).padStart(2, "0"), day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    await chrome.storage.local.set({ [`rx.pt.m.${day.slice(0, 7)}@10`]: { [day]: { "77": 95 } } }); });
  await page.goto("https://www.roblox.com/users/10/profile");
  check("own profile shows the local playtime section", await waitFor(async () => /Your playtime[\s\S]*Mock Game[\s\S]*1h 35m/.test(await page.textContent("[data-rx=profile-playtime]"))));
  await page.screenshot({ path: path.join(OUT, "avcr-profile.png") });
  check("no age check read before About opens", !seen.some((s) => s.includes("is-owned")));
  await page.click(".more-btn");
  check("About says Age checked", await waitFor(async () => /Age checked/.test(await page.textContent("#rx-age-check"))));
  await page.goto("https://www.roblox.com/users/42/profile");
  await page.waitForTimeout(1000);
  check("no playtime on someone else's profile", !(await page.$("[data-rx=profile-playtime]")));

  // ── web client link ──
  await page.goto("https://www.roblox.com/home");
  await page.waitForTimeout(600);
  check("no Web Client link by default", !(await page.$("[data-rx=webclient]")));
  await setSettings({ "bar.webClient": true });
  check("Web Client link sits after Communities", await waitFor(async () => (await page.$eval("[data-rx=webclient]", (li) => li.previousElementSibling.textContent.includes("Communities") && li.querySelector("a").href))) );
  await setSettings({ "bar.webClient": false });

  // ── Creator Hub ──
  await page.goto("https://create.roblox.com/store/asset/555");
  check("animated image plays over the blank picture", await waitFor(async () => !!(await page.$("canvas[data-rx=anim-preview]"))));
  check("no Favourite button by default", !(await page.$("[data-rx=favorite]")));
  await setSettings({ "item.storeFavorite": true });
  await page.reload();
  check("Favourite button shows the count", await waitFor(async () => /Favourite · 41/.test(await page.textContent("[data-rx=favorite]"))));
  await waitFor(async () => !(await page.$eval("[data-rx=favorite]", (b) => b.disabled)));
  await page.click("[data-rx=favorite]");
  await page.waitForTimeout(300);
  check("first click only asks", (await sw.evaluate(() => globalThis.__fav.length)) === 0 && /Click again/.test(await page.textContent("[data-rx=favorite-box]")));
  await page.click("[data-rx=favorite]");
  check("second click favourites once", await waitFor(async () => /Favourited · 42/.test(await page.textContent("[data-rx=favorite]"))) && (await sw.evaluate(() => globalThis.__fav.join())).startsWith("POST ") && (await sw.evaluate(() => globalThis.__fav.length)) === 1);
  await page.goto("https://create.roblox.com/store/asset/1");
  check("off-sale card on the not-found page", await waitFor(async () => /Old Model[\s\S]*By Bob[\s\S]*gone but here/.test(await page.textContent("[data-rx=offsale]"))));
  await page.screenshot({ path: path.join(OUT, "avcr-offsale.png") });
  await page.goto("https://create.roblox.com/dashboard/creations/experiences/1/places/23/version-history");
  check("a Download button per version row", await waitFor(async () => (await page.$$(".rx-ch-ver")).length === 2));
  check("no version fetched before a click", !seen.some((s) => s.includes("/version/")));
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 8000 }), page.click("tr:nth-child(2) .rx-ch-ver")]);
  check("downloads that version as .rbxl", dl.suggestedFilename() === "place-23-v11.rbxl" && seen.some((s) => s.endsWith("/v2/assetId/23/version/11")), dl.suggestedFilename());
  check("no page errors", !errs.length, errs.join(" | "));
} catch (e) { check("run", false, e.stack); }
await ctx.close();
console.log(`${results.filter(Boolean).length}/${results.length}`);
process.exit(results.every(Boolean) ? 0 : 1);
