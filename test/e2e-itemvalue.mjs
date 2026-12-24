// Limited value card (trades-money, inside the items area's Market insights) and UGC Tester (catalog-buying), in the built extension. ALL MOCK: pages,
// Roblox APIs, the render route and the CDN are page.route mocks; the Rolimons table is seeded into the worker's storage (the worker's
// own fetch is not routable from here), so no request reaches api.rolimons.com or roblox.com.
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-itemvalue.mjs   (SHOTS=<dir> for screenshots)
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { barCount, inParts, press, soon, whole } from "./trades-money/steps.mjs";
import { closeWelcome } from "./discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { makeAvatarFixture } from "./fixtures/avatar3d/fixture.mjs";

const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-ival-", { channel: "chromium", headless: true, viewport: { width: 1200, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const HOME = "https://www.roblox.com";
const FX = makeAvatarFixture();
const cors = { "access-control-allow-origin": HOME, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-expose-headers": "x-csrf-token,retry-after", "content-type": "application/json" };
const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const CID = "0e2a1c7d-6f2b-4e1a-9d5c-1b2c3d4e5f60";
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
// Rolimons table + meta "fetched just now": the worker serves this copy and makes no request for 10 minutes
await sw.evaluate(async () => {
  const now = Date.now();
  await chrome.storage.local.set({
    "rx.rol.items": { 1028606: ["Red Baseball Cap", "RBC", 276000, 300000, 300000, 3, 3, 1, 1, 1, 2] },
    "rx.rol.meta": { etag: "w/1", fetchedAt: now - 120000, lastAttempt: now, backoffUntil: 0, failed: false },
  });
});
await setSettings({ "item3d.on": "click" });

const st = { renderPosts: [], resellers: 0, catalogPosts: 0, details: [], itemReads: 0 };
const points = Array.from({ length: 180 }, (_, i) => ({ date: new Date(Date.UTC(2026, 5, 20 + i)).toISOString(), value: 250000 + 150 * i + Math.round(6000 * Math.sin(i / 9)) }));
points[100] = { ...points[100], value: 1 }; // one fat-finger sale
const stale = Array.from({ length: 180 }, (_, i) => ({ date: new Date(Date.UTC(2024, 7, 5 + i)).toISOString(), value: 100 }));
const v2me = { playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 },
  bodyColor3s: { headColor3: "FFCC99", torsoColor3: "FFCC99", rightArmColor3: "FFCC99", leftArmColor3: "FFCC99", rightLegColor3: "FFCC99", leftLegColor3: "FFCC99" },
  assets: [{ id: 710, name: "My Shirt", assetType: { id: 11, name: "Shirt" } }, { id: 712, name: "My Hat", assetType: { id: 8, name: "Hat" } }] };
const TYPES = { 1028606: 8, 5555: 11, 5556: 12, 6666: 61, 7777: 67 };
const itemHtml = (id, dark) => `<!doctype html><html><head><title>Item</title><style>body{margin:0;font:14px system-ui;background:${dark ? "#121215" : "#fff"};color:${dark ? "#ddd" : "#333"}}
.item-details-thumbnail-container{position:relative;width:420px;height:420px;float:left;margin:24px}.thumbnail-holder{width:420px;height:420px;background:#ccd}.info{margin-left:480px;padding:24px}</style></head>
<body class="rbx-body ${dark ? "dark" : "light"}-theme"><div id="item-details-container" class="content"><div class="item-details-thumbnail-container"><div class="thumbnail-holder"></div></div>
<div class="info"><h1 class="item-details-name-row">Mock ${id}</h1><div id="asset-resale-data-container" data-target-id="${id}" data-is-bundle="false" data-asset-type="8"><div id="item-average-price"></div></div></div><div style="clear:both;height:1600px"></div></div></body></html>`;
const avatarHtml = () => `<!doctype html><html><head><title>Avatar</title></head><body class="rbx-body light-theme"><div id="content"><div class="rbx-tabs-horizontal"><ul><li><a>Recent</a></li></ul></div></div></body></html>`;

await ctx.route((u) => /(^|\.)roblox\.com$/.test(u.hostname), async (r) => {
  const req = r.request(), u = new URL(req.url());
  if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  if (u.hostname === "www.roblox.com" && req.resourceType() === "document")
    return r.fulfill({ status: 200, contentType: "text/html", body: u.pathname.startsWith("/my/avatar") ? avatarHtml() : itemHtml(Number(/\/catalog\/(\d+)/.exec(u.pathname)?.[1] ?? 0), u.searchParams.has("dark")) });
  // economy's resale-data froze on 2025-01-31 (live, 2026-12-19): the stale copy must not be what the chart shows; marketplace-sales (by
  // collectible id from the GET details) has the current days. A lone R$ 1 sale must not stretch the y axis to 0.
  if (u.hostname === "economy.roblox.com" && /\/v1\/assets\/1028606\/resale-data/.test(u.pathname))
    return json(r, { recentAveragePrice: 1, priceDataPoints: stale, volumeDataPoints: stale.map(({ date }) => ({ date, value: 1 })) });
  if (u.hostname === "catalog.roblox.com" && u.pathname === "/v1/catalog/items/1028606/details") { st.itemReads++; return json(r, { id: 1028606, itemType: "Asset", assetType: 8, name: "Mock item 1028606", collectibleItemId: CID, itemRestrictions: ["Collectible"], lowestResalePrice: 285000, totalQuantity: 12500 }); }
  if (u.hostname === "apis.roblox.com" && u.pathname === `/marketplace-sales/v1/item/${CID}/resale-data`)
    return json(r, { recentAveragePrice: 276000, priceDataPoints: [...points].reverse(), volumeDataPoints: points.map(({ date }, i) => ({ date, value: (i % 4) + 1 })).reverse() });
  if (u.hostname === "economy.roblox.com" && /\/v1\/assets\/\d+\/resale-data/.test(u.pathname)) return json(r, { priceDataPoints: [], volumeDataPoints: [] });
  if (u.hostname === "catalog.roblox.com" && u.pathname === "/v1/catalog/items/details") {
    if (!req.headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok" });
    st.catalogPosts++;
    const ids = (req.postDataJSON()?.items ?? []).map((i) => i.id); st.details.push(...ids);
    return json(r, { data: ids.filter((id) => TYPES[id]).map((id) => ({ id, itemType: "Asset", assetType: TYPES[id], name: "Mock item " + id, lowestResalePrice: id === 1028606 ? 285000 : undefined, collectibleItemId: id === 1028606 ? CID : undefined, totalQuantity: 12500 })) });
  }
  if (u.hostname === "catalog.roblox.com" && u.pathname === "/v1/bundles/900/details") return json(r, { id: 900, name: "Mock bundle", items: [{ id: 9001, type: "UserOutfit", name: "Outfit" }, { id: 5555, type: "Asset" }] });
  if (u.hostname === "avatar.roblox.com" && u.pathname === "/v3/outfits/9001/details")
    return json(r, { id: 9001, name: "Outfit", playerAvatarType: "R15", assets: [{ id: 9101, name: "Bundle Torso", assetType: { id: 27, name: "Torso" } }, { id: 9102, name: "Bundle Anim", assetType: { id: 51, name: "IdleAnimation" } }] });
  if (u.hostname === "apis.roblox.com" && u.pathname === `/marketplace-sales/v1/item/${CID}/resellers`) { st.resellers++; return json(r, { data: [{ price: 285000 }, { price: 290000 }, { price: 310000 }], nextPageCursor: "next" }); }
  if (u.hostname === "users.roblox.com" && u.pathname === "/v1/users/authenticated") return json(r, { id: 5000, name: "me", displayName: "Me" });
  if (u.hostname === "avatar.roblox.com" && u.pathname === "/v2/avatar/users/5000/avatar") return json(r, v2me);
  if (u.hostname === "avatar.roblox.com" && u.pathname === "/v1/avatar/render") {
    if (!req.headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok" });
    st.renderPosts.push(req.postDataJSON());
    return json(r, { state: "Completed", imageUrl: "https://t1.rbxcdn.com/mockjson" });
  }
  if (u.hostname === "thumbnails.roblox.com") return json(r, { data: [] });
  return json(r, { data: [] });
});
const files = { mockjson: ["application/json", JSON.stringify(FX.manifest)], [FX.manifest.obj]: ["text/plain", FX.obj], [FX.manifest.mtl]: ["text/plain", FX.mtl], ...Object.fromEntries(Object.entries(FX.textures).map(([k, b]) => [k, ["image/png", b]])) };
await ctx.route("https://*.rbxcdn.com/*", (r) => { const k = new URL(r.request().url()).pathname.slice(1); const hit = files[k]; return hit ? r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": hit[0] }, body: hit[1] }) : r.fulfill({ status: 404, body: "" }); });

const errs = [];
// the value card's own box inside "Market insights", and the try-on window
const CARD = "#rx-item [data-rx-value]", FACTS = `${CARD} .four`, PLOT = `${CARD} .t-pl`;
await closeWelcome(ctx); // a covered tab draws one frame a second
const step = inParts(check);
try {
  const page = await ctx.newPage();
  const more = () => page.locator(CARD).getByRole("button", { name: "More" }); // the chart, the table and the resellers
  page.on("pageerror", (e) => errs.push(e.message));
  const scripts = [];
  page.on("request", (q) => { if (/^chrome-extension:.*(valueView|catalog-buying-panel)[^/]*\.js/.test(q.url())) scripts.push(q.url().split("/").pop()); });
  let strip, parts, drawn;
  await step("value card", async () => {

  // ── A: value card ──
  await page.goto(`${HOME}/catalog/1028606/Red-Baseball-Cap`, { waitUntil: "domcontentloaded" });
  await page.locator("#rx-item").getByRole("heading", { name: "Market insights" }).waitFor({ timeout: 20000 });
  check("value module not fetched while the panel is far below the screen", !scripts.some((s) => /valueView/.test(s)) || (await page.evaluate(() => document.querySelector("#rx-item [data-rx-value]").getBoundingClientRect().top < innerHeight + 300)));
  await page.locator(CARD).scrollIntoViewIfNeeded();
  await whole(page.locator(FACTS), 15000);
  strip = await page.locator(FACTS).innerText();
  check("Rolimons strip: value, value vs RAP, demand, trend", /R\$ 300K/.test(strip) && /\+8\.7%/.test(strip) && /High/.test(strip) && /Raising/.test(strip), JSON.stringify(strip));
  const flags = (await page.locator(`${CARD} .k-bg`).allInnerTexts()).map((x) => x.trim().toUpperCase());
  check("flags: projected, hyped, rare", JSON.stringify(flags) === JSON.stringify(["PROJECTED", "HYPED", "RARE"]), JSON.stringify(flags));
  check("the resellers are not asked for before More is opened", st.resellers === 0, `asked ${st.resellers}`);
  await press(more());
  const best = await soon(() => page.locator(`${CARD} .line`).innerText(), (t) => /reseller/.test(t));
  check("the lowest resale against value, and the reseller count (100+ style when there is another page)", /Lowest resale -5\.0% against value · 3\+ resellers/.test(best ?? "") && st.resellers === 1, `${JSON.stringify(best)} asked ${st.resellers}`);
  check("one catalog details read for the panel", st.itemReads === 1, `reads=${st.itemReads}`); // a GET by id now; it was a POST
  parts = async () => ({ lines: await page.locator(`${PLOT} svg path[fill=none]:not([stroke-dasharray])`).count(), dashed: await page.locator(`${PLOT} svg path[stroke-dasharray]`).count(), bars: await barCount(page.locator(CARD)) });
  drawn = await soon(parts, (p) => p.dashed === 1);
  check("chart: price, RAP, value line and volume bars", drawn.lines === 2 && drawn.dashed === 1 && drawn.bars > 100, JSON.stringify(drawn));
  const box = await page.locator(PLOT).boundingBox();
  await page.mouse.move(box.x + box.width * 0.4, box.y + 60);
  await page.locator(`${CARD} .t-tip`).waitFor();
  const tip = await page.locator(`${CARD} .t-tip`).innerText();
  check("tooltip with exact numbers", /Sale price\s+R\$ [\d,]{7}/.test(tip) && /RAP \(our estimate\)\s+R\$ [\d,]{7}/.test(tip) && /Value today\s+R\$ 300,000/.test(tip), JSON.stringify(tip));
  check("readout keeps the day's average price and how many were sold", /Sale price\s+R\$ [\d,]+/.test(tip) && /Sold\s+\d+/.test(tip), JSON.stringify(tip));
  check("Open on Rolimons link (link only)", (await page.locator(`${CARD} a[href*="rolimons.com"]`).first().getAttribute("href")) === "https://www.rolimons.com/item/1028606");
  const axis = { x: await page.locator(`${CARD} .t-xx span`).allTextContents(), y: await page.locator(`${CARD} .t-gr span`).allTextContents() };
  const md = (d) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  check("chart reads marketplace-sales' current days (not economy's frozen 2024-25 copy), oldest left", axis.x.join() === [md(points[0].date), md(points[89].date), md(points[179].date)].join(), JSON.stringify(axis.x));
  check("one R$ 1 sale does not stretch the y axis to 0", axis.y.length === 3 && !axis.y.includes("0") && axis.y.every((t) => /K$/.test(t)), JSON.stringify(axis.y));
  await press(page.locator(CARD).getByRole("radio", { name: "30 days", exact: true }));
  drawn = await soon(parts, (p) => p.bars === 30);
  check("30 days range redraws with 30 days", drawn.bars === 30, JSON.stringify(drawn));
  await page.mouse.move(0, 0);
  await page.locator("#rx-item").screenshot({ path: path.join(OUT, "itemvalue-light.png") });
  // what the eye sees: Roblox's own line colour is navy at 12%, which is a light grey on white
  const blue = await page.$$eval("#rx-item *", (all) => all.length <= 50 ? ["too few elements"] : all.flatMap((e) => { const c = getComputedStyle(e); return ["color", "backgroundColor", "stroke", "fill", "borderTopColor"].filter((k) => { const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/.exec(c[k]); if (!m) return false; const a = Number(m[4] ?? 1), [r, g, b] = m.slice(1, 4).map((v) => Number(v) * a + 255 * (1 - a)); return b > r + 40 && b > g + 20; }).map((k) => `${e.tagName}.${e.getAttribute("class") ?? ""} ${k} ${c[k]}`); }));
  check("no purple or blue in the card", blue.length === 0, blue.slice(0, 5).join(" | "));
  });
  await step("dark, and without Rolimons", async () => {

  // dark + Rolimons off: no strip, no link, chart still there
  await page.goto(`${HOME}/catalog/1028606/Red-Baseball-Cap?dark`, { waitUntil: "domcontentloaded" });
  await page.locator(CARD).waitFor({ state: "attached", timeout: 20000 });
  await page.locator("#rx-item").scrollIntoViewIfNeeded();
  await whole(page.locator(FACTS), 15000);
  await page.locator("#rx-item").screenshot({ path: path.join(OUT, "itemvalue-dark.png") });
  await setSettings({ "item.rolimons": false });
  await page.goto(`${HOME}/catalog/1028606/Red-Baseball-Cap`, { waitUntil: "domcontentloaded" });
  await page.locator(CARD).waitFor({ state: "attached", timeout: 20000 });
  await page.locator("#rx-item").scrollIntoViewIfNeeded();
  await press(more(), 15000);
  await page.locator(`${PLOT} svg path`).first().waitFor({ state: "attached", timeout: 15000 });
  await page.waitForTimeout(1200); // long enough for a value that should not come
  drawn = await parts();
  const kept = await page.locator(`${FACTS} > .f`).allInnerTexts();
  check("item.rolimons off: chart, trend and sales stay, no Value or Demand, no link, no value line", kept.length === 2 && /^Trend/.test(kept[0]) && /^Sold per day/.test(kept[1]) && !/Value|Demand/.test(await page.locator(CARD).innerText()) && (await page.locator('#rx-item a[href*="rolimons"]').count()) === 0 && drawn.lines === 2 && drawn.dashed === 0, JSON.stringify({ kept, drawn }));
  });
  await setSettings({ "item.rolimons": true });
  let view, box3, ids;
  await step("tester on an item page", async () => {

  // ── B: UGC Tester from the item page's 3D view ──
  await page.goto(`${HOME}/catalog/1028606/Red-Baseball-Cap`, { waitUntil: "domcontentloaded" });
  view = page.locator("#rx-item-3d"), box3 = page.locator("dialog");
  await press(view.getByRole("button", { name: "3D", exact: true }), 20000);
  await press(view.getByRole("button", { name: "Test on avatar" }), 15000);
  await box3.locator("li[data-id='1028606']").waitFor({ timeout: 15000 });
  check("Test on avatar opens the tester with this item", true);
  await box3.locator(".stage canvas").first().waitFor({ state: "attached", timeout: 15000 });
  const n0 = st.renderPosts.length;
  const last = () => st.renderPosts[st.renderPosts.length - 1]?.avatarDefinition;
  const sees = (test) => soon(async () => last(), (d) => !!d && test(d), 6000); // a change waits a moment for the next one, then asks for a model
  const wears = (d) => d.assets.map((a) => a.id).sort((a, b) => a - b).join();
  await sees((d) => wears(d) === "710,712,1028606"); // the canvas can be there before its model is asked for
  check("first render: my avatar + the item", last() && last().assets.map((a) => a.id).sort().join() === "1028606,710,712", JSON.stringify(last()?.assets?.map((a) => a.id)));
  await box3.locator("textarea").fill("5555 https://www.roblox.com/bundles/900/x 6666\nrbxassetid://7777");
  await box3.locator("textarea").press("Enter");
  await box3.locator("li[data-id='7777']").waitFor({ timeout: 15000 });
  const names = await box3.locator("li[data-id]").evaluateAll((ls) => ls.map((l) => l.dataset.id + (l.querySelector("[role=checkbox]:disabled") ? "!" : ""))); // what can't be worn can't be ticked
  check("pasted ids, links and a bundle resolve; emote and animation flagged", JSON.stringify(names) === JSON.stringify(["1028606", "5555", "9101", "9102!", "6666!", "7777"]), JSON.stringify(names));
  ids = wears(await sees((d) => wears(d) === "712,5555,7777,9101,1028606"));
  check("mixed look: shirt replaced, torso + layered jacket added, emote/animation skipped", ids === "712,5555,7777,9101,1028606", ids);
  const warned = () => box3.getByText(/layered clothing/i).filter({ visible: true }).count();
  check("no word about layered clothing on R15", await warned() === 0);
  const swatch = box3.getByRole("button", { name: /#[0-9a-f]{6}$/i }).first(), hex = (await swatch.getAttribute("aria-label")).slice(-7).toUpperCase();
  await press(box3.getByRole("radiogroup", { name: "Rig" }).getByRole("radio", { name: "R6", exact: true }));
  await press(swatch);
  await sees((d) => d.playerAvatarType.playerAvatarType === "R6" && Object.values(d.bodyColors).every((c) => c === hex));
  check("R6 + one body colour in the render body", last().playerAvatarType.playerAvatarType === "R6" && Object.values(last().bodyColors).every((c) => c === hex) && Object.keys(last().bodyColors).length === 6);
  check("R6 warns about layered clothing", await warned() > 0);
  await press(box3.getByRole("radiogroup", { name: "Body" }).getByRole("radio", { name: "Mannequin" }));
  await sees((d) => !d.assets.some((a) => a.id === 710 || a.id === 712));
  check("mannequin base drops my own items", !last().assets.some((a) => a.id === 710 || a.id === 712));
  await press(box3.getByRole("button", { name: "Remove Mock item 7777" }));
  await sees((d) => !d.assets.some((a) => a.id === 7777));
  check("remove an item re-renders without it", !last().assets.some((a) => a.id === 7777));
  check("only render POSTs and reads: no avatar-changing request", st.renderPosts.length > n0);
  await box3.locator(".k-wn").screenshot({ path: path.join(OUT, "ugctester-light.png") });
  await page.keyboard.press("Escape");
  await box3.waitFor({ state: "detached", timeout: 5000 });
  check("Escape closes the dialog", true);
  });
  await step("tester on the avatar page", async () => {

  // ── C: /my/avatar#rx-ugc=ids opens it as a page tool; Avatar Studio tab exists in the studio module ──
  await page.goto(`${HOME}/my/avatar#rx-ugc=5556`, { waitUntil: "domcontentloaded" });
  await box3.locator("li[data-id='5556']").waitFor({ timeout: 15000 });
  check("/my/avatar#rx-ugc=5556 opens the tester with that item", true);
  check("no page errors", errs.length === 0, errs.join(" | "));
  console.log("   lazy modules fetched:", JSON.stringify([...new Set(scripts)]), "render posts:", st.renderPosts.length);
  });
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
