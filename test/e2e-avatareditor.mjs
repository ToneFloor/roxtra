// MOCK ONLY: /my/avatar needs a login, so the page (markup copied from docs/port/specs/live-selectors.md) and every avatar API are stubbed.
// Phase A: default settings = read-only: summary, outfits (batched thumbs, details 10 at a time, diff), owned-item search (one page per click, auto cap).
// Phase B: all four state-changing settings ON: every action must send nothing before Confirm, and the exact payloads after it.
// Phase C: logged-out / failing avatar API shows a message. Anything not stubbed is aborted and fails the run (nothing reaches Roblox).
// Phase D (RoGold-derived additions, settings avatar.emotes / avatar.rotator / avatar.outfitPerGame): drag-to-add, layered order, emote slots,
// outfit rotator (timers: ~2 minutes of real waiting), outfit per game on a mocked game page. Every state-changing action: nothing before Confirm, exact payload after.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { makeAvatarFixture } from "./fixtures/avatar3d/fixture.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const FX = makeAvatarFixture(); // synthetic but realistic 3D-thumbnail fixture (OBJ/MTL/textures) for the live preview
// swiftshader gives headless Chromium a WebGL context so the live 3D preview actually draws (same as e2e-view3d.mjs)
const ctx = await launchTempContext("rx-av-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
// the confirm card fades out before it is removed: after Cancel/Close wait until it is gone (never read the next card while the old one is still leaving)
const cancelC = async (p, sel) => { await p.click(sel); await p.waitForSelector("[data-rx=confirm]", { state: "detached", timeout: 3000 }); };
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);

// ── mock world ──────────────────────────────────────────────────────────────
const HEX = { headColor3: "#F8F8F8", torsoColor3: "#1B2A35", leftArmColor3: "#F8F8F8", rightArmColor3: "#F8F8F8", leftLegColor3: "#1B2A35", rightLegColor3: "#1B2A35" };
const asset = (id, tid, tname, name, extra = {}) => ({ id, name, assetType: { id: tid, name: tname }, currentVersionId: id * 10, ...extra });
const AV = {
  playerAvatarType: 3, bodyColor3s: { ...HEX }, scales: { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 },
  assets: [asset(101, 8, "Hat", "Cool Cap"), asset(102, 42, "Face Accessory", "Round Glasses"), asset(103, 46, "Back Accessory", "Free Cape"), asset(104, 11, "Shirt", "Old Shirt"),
    asset(105, 8, "Hat", "Golden Crown"), asset(106, 65, "Shirt Accessory", "Layered Tee", { meta: { order: 10, version: 1 } })],
  emotes: [{ assetId: 901, assetName: "Wave", position: 1 }, { assetId: 902, assetName: "Dance", position: 2 }],
};
const CAT = { // catalog details
  101: { price: 100, creatorName: "Roblox" }, 102: { price: 50, creatorName: "Bob" }, 103: { price: 0, priceStatus: "Free", creatorName: "Roblox" }, 104: {},
  105: { itemRestrictions: ["Limited"], lowestResalePrice: 5000, price: 10, isOffSale: true, creatorName: "Roblox" }, 106: { price: 200, creatorName: "Bobby" },
  201: { price: 80, creatorName: "Bob" }, 202: { price: 60, creatorName: "Bob" }, 203: { price: 10, creatorName: "Zed" }, 204: { price: 20, creatorName: "Zed" },
  301: { price: 30, creatorName: "Roblox" }, 302: { price: 40, creatorName: "Roblox" }, 303: { price: 50, creatorName: "Roblox" }, 304: { price: 55, creatorName: "Roblox" }, 305: { price: 5, creatorName: "Roblox" },
  401: { price: 70, creatorName: "Roblox" }, 402: { price: 75, creatorName: "Roblox" }, 501: { price: 15, creatorName: "Roblox" }, 502: { price: 25, creatorName: "Roblox" }, 503: { price: 35, creatorName: "Roblox" },
};
const NAMES = { 901: "Wave", 902: "Dance", 903: "Skate", 904: "Flip", 201: "Red Fedora", 202: "Blue Fedora", 203: "Fedora Wings Zed", 204: "Plain Hat", 301: "Glasses B", 302: "Glasses C", 303: "Glasses D", 304: "Glasses E", 305: "Glasses F", 401: "Waist Belt", 402: "Waist Chain", 501: "Hair A", 502: "Hair B", 503: "Hair C" };
const OUTFITS = {
  1: { id: 1, name: "Casual Day", playerAvatarType: "R6", assets: [asset(101, 8, "Hat", "Cool Cap"), asset(104, 11, "Shirt", "Old Shirt"), asset(201, 8, "Hat", "Red Fedora")], bodyColor3s: { ...HEX, headColor3: "#FF0000" }, scale: { height: 0.95, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 } },
  2: { id: 2, name: "Same As Now", playerAvatarType: "R15", assets: AV.assets.map((a) => ({ ...a })), bodyColor3s: { ...HEX }, scale: { ...AV.scales } },
  3: { id: 3, name: "Fancy", playerAvatarType: "R15", assets: [asset(105, 8, "Hat", "Golden Crown"), asset(202, 8, "Hat", "Blue Fedora")], bodyColor3s: { ...HEX }, scale: { ...AV.scales } },
  4: { id: 4, name: "Page Two Outfit", playerAvatarType: "R15", assets: [asset(103, 46, "Back Accessory", "Free Cape")], bodyColor3s: { ...HEX }, scale: { ...AV.scales } },
};
const RULES = {
  playerAvatarTypes: ["R6", "R15"], scales: { height: { min: 0.9, max: 1.05, increment: 0.01 }, width: { min: 0.7, max: 1, increment: 0.01 }, head: { min: 0.95, max: 1, increment: 0.01 }, proportion: { min: 0, max: 1, increment: 0.01 }, bodyType: { min: 0, max: 1, increment: 0.01 } },
  wearableAssetTypes: [[2, "T-Shirt", 1], [8, "Hat", 3], [11, "Shirt", 1], [12, "Pants", 1], [41, "Hair Accessory", 1], [42, "Face Accessory", 1], [43, "Neck Accessory", 1], [46, "Back Accessory", 1], [47, "Waist Accessory", 1], [61, "Emote Animation", 0], [65, "Shirt Accessory", 1]].map(([id, name, maxNumber]) => ({ id, name, maxNumber })),
  bodyColorsPalette: [{ brickColorId: 194, hexColor: "#A3A2A5", name: "Medium stone grey" }, { brickColorId: 1004, hexColor: "#FF0000", name: "Really red" }],
};
const INV = { // avatar-inventory pages per asset type
  8: [[201, 202], [204]], 42: [[301, 302], [303, 304], [305]], 47: [[401, 402]], 41: [[501, 502, 503]], 46: [[203]], 61: [[901, 902, 903], [904]],
};
const PAGE1 = [1, 2, 3], PAGE2 = [4];

const writes = []; // every request to a state-changing endpoint, challenges included
let csrfChallenges = 0, redraws = 0, renderCsrf = 0;
const reads = { avatar: 0, details: [], outfitThumbs: [], inventory: [], outfitLists: 0, catalog: 0, resale: [], render: [], gameStart: [], placeDetails: [] };
const CDN_FILES = { mockjson: ["application/json", JSON.stringify(FX.manifest)], [FX.manifest.obj]: ["text/plain", FX.obj], [FX.manifest.mtl]: ["text/plain", FX.mtl], ...Object.fromEntries(Object.entries(FX.textures).map(([k, b]) => [k, ["image/png", b]])) };
const distinctRenders = () => new Set(reads.render).size; // one entry per csrf'd POST; two per definition (Pending, Completed)
let wearMode = "ok"; // "ok" | "invalid" -> set-wearing-assets answers with invalidAssetIds
let emoteMode = "ok", gameType = "PlayerChoice"; // emoteMode "invalid": the v4 emote PATCH refuses; gameType: what game-start-info says
const PLACE_NAMES = { 1818: "Classic Game", 2020: "Second Game" };
const leaks = []; const errs = [];
// thumbnail customizations Roblox has (GET /v4/avatar?selectionTypes=4); full body starts customised with an emote pose
const THUMBS = [{ thumbnailType: 2, emoteAssetId: 902, camera: { fieldOfViewDeg: 25, yRotDeg: 10, distanceScale: 1 } }];
let thumbReads = 0, userThumbReads = 0;

const PAGE_HTML = `<!doctype html><title>Avatar</title><body style="font:16px sans-serif">
<div id="content"><div id="horizontal-tabs" class="rbx-tabs-horizontal"><ul class="nav nav-tabs"><li>Clothing</li><li>Body</li></ul></div>
<div class="redraw-avatar"><button id="redraw" onclick="window.__redraws=(window.__redraws||0)+1">Redraw</button></div>
<div id="chat-container" class="chat-container" style="position:fixed;right:6px;bottom:0;width:260px;height:40px;background:#ccc">Chat</div>
<ul class="item-cards-stackable"><li class="list-item item-card seven-column"><div></div><div class="item-card-container remove-panel"><div class="item-card-link"><a class="item-card-thumb-container" data-item-name="Native Card" data-availability-status="Available"><div class="item-card-thumb" data-thumbnail-target-id="101" data-thumbnail-type="Asset"><span class="thumbnail-2d-container"><img alt=""></span></div></a><div class="item-card-caption"><a class="item-card-name-link"><div class="item-card-name">Native Card</div></a></div></div></div></li></ul></div></body>`;

const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const extFiles = [];
async function setup(page) {
  page.on("request", (r) => { if (r.url().startsWith("chrome-extension://")) extFiles.push(r.url().replace(/^chrome-extension:\/\/[^/]+\//, "")); });
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => { leaks.push(r.request().url()); r.abort(); });
  // 3D live preview: the render route (CSRF handshake, Pending->Completed) and the CDN model/textures (the fixture)
  await page.route("https://avatar.roblox.com/v1/avatar/render", (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (!req.headers()["x-csrf-token"]) { renderCsrf++; return json(r, { errors: [{ code: 0, message: "Token Validation Failed" }] }, 403, { "x-csrf-token": "tok-render" }); }
    const key = JSON.stringify(req.postDataJSON()); const seen = reads.render.filter((b) => b === key).length; reads.render.push(key);
    json(r, seen === 0 ? { targetId: 0, state: "Pending" } : { targetId: 0, state: "Completed", imageUrl: "https://t1.rbxcdn.com/mockjson", version: "1" });
  });
  await page.route("https://*.rbxcdn.com/*", (r) => {
    const k = new URL(r.request().url()).pathname.slice(1); const hit = CDN_FILES[k];
    if (!hit) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": hit[0] }, body: hit[1] });
  });
  await page.route("https://t0.rbxcdn.com/mock.png", (r) => r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: png }));
  await page.route("https://www.roblox.com/my/avatar**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: PAGE_HTML }));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "me" }));
  await page.route("https://avatar.roblox.com/v1/avatar-rules", (r) => json(r, RULES));
  await page.route("https://avatar.roblox.com/v2/avatar/avatar", (r) => { reads.avatar++; if (AV.__fail) return json(r, { errors: [{ code: 0, message: "Authorization has been denied for this request." }] }, 401); json(r, AV); });
  await page.route(/avatar\.roblox\.com\/v2\/avatar\/users\/10\/outfits\?/, (r) => {
    reads.outfitLists++;
    const tok = new URL(r.request().url()).searchParams.get("paginationToken");
    const ids = tok ? PAGE2 : PAGE1;
    json(r, { data: ids.map((id) => ({ id, name: OUTFITS[id].name, isEditable: true, outfitType: "Avatar" })), paginationToken: tok ? "" : "p2" });
  });
  await page.route(/avatar\.roblox\.com\/v3\/outfits\/(\d+)\/details/, (r) => { const id = Number(/outfits\/(\d+)\//.exec(r.request().url())[1]); reads.details.push(id); json(r, OUTFITS[id]); });
  await page.route(/thumbnails\.roblox\.com\/v1\/users\/outfits\?/, (r) => { const ids = new URL(r.request().url()).searchParams.get("userOutfitIds").split(",").map(Number); reads.outfitThumbs.push(ids); json(r, { data: ids.map((id) => ({ targetId: id, state: "Completed", imageUrl: "https://t0.rbxcdn.com/mock.png" })) }); });
  await page.route(/thumbnails\.roblox\.com\/v1\/assets\?/, (r) => { const ids = new URL(r.request().url()).searchParams.get("assetIds").split(",").map(Number); json(r, { data: ids.map((id) => ({ targetId: id, state: "Completed", imageUrl: "https://t0.rbxcdn.com/mock.png" })) }); });
  await page.route("https://catalog.roblox.com/v1/catalog/items/details", (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (!req.headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok-catalog" });
    reads.catalog++;
    json(r, { data: req.postDataJSON().items.map((i) => ({ id: i.id, name: NAMES[i.id] ?? AV.assets.find((a) => a.id === i.id)?.name ?? "Item " + i.id, ...(CAT[i.id] ?? {}) })) });
  });
  await page.route(/economy\.roblox\.com\/v1\/assets\/(\d+)\/resale-data/, (r) => { const id = Number(/assets\/(\d+)\//.exec(r.request().url())[1]); reads.resale.push(id); json(r, { recentAveragePrice: 4800, originalPrice: null, sales: 9, assetStock: null, numberRemaining: null, priceDataPoints: [], volumeDataPoints: [] }); });
  await page.route(/avatar\.roblox\.com\/v1\/avatar-inventory\?/, (r) => {
    const u = new URL(r.request().url()); const type = Number(u.searchParams.get("itemCategories[0].ItemSubType")); const tok = u.searchParams.get("pageToken");
    const pages = INV[type] ?? [[]]; const n = tok ? Number(tok) : 0; reads.inventory.push({ type, n, limit: u.searchParams.get("pageLimit") });
    json(r, { avatarInventoryItems: pages[n].map((id) => ({ itemId: id, itemName: NAMES[id] })), nextPageToken: n + 1 < pages.length ? String(n + 1) : null });
  });
  // state-changing endpoints: record everything, apply the effect to the mock avatar so the panel can refresh
  const write = (pattern, effect) => page.route(pattern, (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const rec = { method: req.method(), url: req.url().replace("https://avatar.roblox.com", ""), csrf: !!req.headers()["x-csrf-token"], body: req.postDataJSON() };
    writes.push(rec);
    if (!rec.csrf) { csrfChallenges++; return json(r, {}, 403, { "x-csrf-token": "tok-avatar" }); }
    effect(rec.body, r, rec);
  });
  write("https://avatar.roblox.com/v2/avatar/set-wearing-assets", (b, r) => {
    if (wearMode === "invalid") return json(r, { invalidAssets: [], invalidAssetIds: [b.assets[0].id], success: false });
    AV.assets = b.assets.map((a) => ({ ...a, name: NAMES[a.id] ?? AV.assets.find((x) => x.id === a.id)?.name ?? "Item " + a.id })); json(r, { invalidAssets: [], invalidAssetIds: [], success: true });
  });
  write("https://avatar.roblox.com/v2/avatar/set-body-colors", (b, r) => { AV.bodyColor3s = b; json(r, { success: true }); });
  write("https://avatar.roblox.com/v1/avatar/set-scales", (b, r) => { AV.scales = b; json(r, { success: true }); });
  write("https://avatar.roblox.com/v1/avatar/set-player-avatar-type", (b, r) => { AV.playerAvatarType = b.playerAvatarType; json(r, { success: true }); });
  write("https://avatar.roblox.com/v3/outfits/create", (b, r) => { OUTFITS[5] = { id: 5, name: b.name, playerAvatarType: b.playerAvatarType, assets: b.assets, bodyColor3s: b.bodyColor3s, scale: b.scale }; PAGE1.push(5); json(r, {}); });
  write("https://avatar.roblox.com/v4/avatar", (b, r) => {
    if (b.updateTypes?.includes("UpdateThumbnailCustomizations")) {
      for (const m of b.avatarDefinition.updateAvatarConfig.thumbnailCustomizationModels) { THUMBS.splice(0, THUMBS.length, ...THUMBS.filter((t) => t.thumbnailType !== m.thumbnailType)); if (!(m.emoteAssetId === 0 && m.camera.distanceScale === -1)) THUMBS.push(m); }
      return json(r, { success: true, invalidAssets: [], validation: { invalidThumbnailCustomizations: [] } });
    }
    const em = b.avatarDefinition?.updateAvatarConfig?.emoteRequestModels ?? [];
    if (emoteMode === "invalid") return json(r, { success: false, invalidAssets: [], validation: { invalidEmotes: [{ assetId: em[0]?.assetId ?? 0, position: em[0]?.position ?? 1, error: "Not owned" }] } });
    AV.emotes = em.map((x) => ({ assetId: x.assetId, assetName: NAMES[x.assetId] ?? "Emote " + x.assetId, position: x.position }));
    json(r, { success: true, invalidAssets: [], validation: { invalidEmotes: [] } });
  });
  await page.route("https://avatar.roblox.com/v4/avatar?selectionTypes=4", (r) => { thumbReads++; json(r, { avatarConfigurations: { thumbnailCustomizations: THUMBS } }); });
  await page.route(/thumbnails\.roblox\.com\/v1\/users\/avatar(-headshot)?\?/, (r) => { userThumbReads++; json(r, { data: [{ targetId: 10, state: "Completed", imageUrl: "https://t0.rbxcdn.com/mock.png" }] }); });
  await page.route(/avatar\.roblox\.com\/v1\/game-start-info/, (r) => { reads.gameStart.push(new URL(r.request().url()).searchParams.get("universeId")); json(r, { gameAvatarType: gameType }); });
  await page.route(/games\.roblox\.com\/v1\/games\/multiget-place-details/, (r) => { const ids = new URL(r.request().url()).searchParams.getAll("placeIds").map(Number); reads.placeDetails.push(ids); json(r, ids.map((id) => ({ placeId: id, name: PLACE_NAMES[id] ?? "Place " + id, universeId: 777 }))); });
  write(/avatar\.roblox\.com\/v3\/outfits\/\d+$/, (b, r, rec) => { const id = Number(rec.url.split("/").pop()); OUTFITS[id] = { ...OUTFITS[id], ...b, bodyColor3s: b.bodyColor3s, scale: b.scale }; json(r, {}); });
}
// the entry is a ROXTRA tab in Roblox's own tab row (no floating launcher); the studio opens in the page flow under that row
const open = async (page) => { await page.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#horizontal-tabs [data-rx=studio-tab]", { timeout: 15000 }); };
const openPanel = async (page) => { await page.click("[data-rx=studio-tab]"); await page.waitForSelector("#rx-av [data-rx=cost]", { timeout: 15000 }); await page.waitForSelector("#rx-av [data-rx=limited-value]"); };
const tab = (page, id) => page.click(`#rx-av [data-tab=${id}]`);
const txt = (page, sel) => page.$eval(sel, (e) => e.innerText.replace(/\s+/g, " "));
const settle = (page, ms = 700) => page.waitForTimeout(ms);
const lastWrites = (n) => writes.filter((w) => w.csrf).slice(-n);
const realWrites = () => writes.filter((w) => w.csrf).length;
const payloadOf = (id) => ({ id, assetType: { id: AVT[id][0], name: AVT[id][1] }, currentVersionId: id * 10 });
const AVT = { 101: [8, "Hat"], 102: [42, "Face Accessory"], 103: [46, "Back Accessory"], 104: [11, "Shirt"], 105: [8, "Hat"], 106: [65, "Shirt Accessory"] };

try {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { if (!/rbxcdn\.com/.test(e.stack || "")) errs.push(e.message); });
  await setup(page);

  // ── Phase A: defaults (read-only) ─────────────────────────────────────────
  await open(page);
  check("A: the studio module is not fetched before the pointer reaches the ROXTRA tab", !extFiles.some((u) => /avatar-studio|view3d|plus-ui/.test(u)), extFiles.join());
  check("A: nothing is requested before the button is clicked", thumbReads === 0 && userThumbReads === 0 && reads.avatar === 0 && reads.catalog === 0 && reads.outfitLists === 0 && reads.render.length === 0 && writes.length === 0);
  check("A: native editor card is untouched (no Roxtra price added)", (await page.$$eval(".item-card-container", (e) => e.map((x) => x.innerText.trim()))).join("|") === "Native Card");
  await openPanel(page); await settle(page, 900);
  const chips = await txt(page, "#rx-av .rx-chips");
  check("A summary: R15, 6 items", /R15/.test(chips) && /6 worn items/.test(chips), chips);
  check("A summary: outfit cost = 100 + 50 + 0 + 5000 (cheapest listing, not list price 10) + 200 = R$ 5,350", /Outfit cost R\$ 5,350/.test(chips), chips);
  check("A summary: Limited value uses RAP 4800 (1 limited)", /Limited value R\$ 4,800 \(1 limited\)/.test(chips), chips);
  check("A summary: RAP was asked only for the limited item", reads.resale.join() === "105", reads.resale.join());
  const sum = await txt(page, "#rx-av [data-pane=summary]");
  check("A summary: groups, off-sale count, colours, scales", /Accessories \(4\)/.test(sum) && /Layered clothing \(1\)/.test(sum) && /Clothing \(1\)/.test(sum) && /1 off sale/.test(sum) && /height 1 · width 0.9 · head 1 · depth 0.9/.test(sum), sum.slice(0, 400));
  const tiles = await page.$$eval("#rx-av [data-pane=summary] .rx-tile", (e) => e.map((x) => x.innerText.replace(/\s+/g, " ")));
  check("A summary: tiles show prices (Limited tile = cheapest listing 5,000, off-sale shirt = Off sale, free cape = Free)", tiles.join("|") === "Cool Cap R$ 100|Round Glasses R$ 50|Free Cape Free|Golden Crown Limited · R$ 5,000|Old Shirt Off sale|Layered Tee R$ 200", tiles.join("|"));
  check("A summary: 6 body colour swatches with hex", (await page.$$("#rx-av [data-rx=colors] .rx-swatch")).length === 6 && /#1B2A35/.test(await txt(page, "#rx-av [data-rx=colors]")));
  check("A: only the read-only tabs exist (three + Thumbnail + UGC Tester)", (await page.$$eval("#rx-av .rx-tab", (e) => e.map((x) => x.dataset.tab))).join() === "summary,outfits,items,thumb,ugc");
  const lay = await page.evaluate(() => {
    const root = document.getElementById("rx-av"), tabs = document.getElementById("horizontal-tabs"), chat = document.getElementById("chat-container").getBoundingClientRect();
    const fixed = [...document.querySelectorAll("[id^=rx-], [class*=rx-]")].filter((e) => ["fixed", "sticky"].includes(getComputedStyle(e).position) && !e.closest("#rx-av .rx-panel"));
    const r = root.getBoundingClientRect();
    return { after: tabs.nextElementSibling === root, pos: getComputedStyle(root).position, fixed: fixed.map((e) => e.id || e.className), overChat: r.right > chat.left && r.left < chat.right && r.bottom > chat.top && r.top < chat.bottom && getComputedStyle(root).position === "fixed",
      tabInRow: !!document.querySelector("#horizontal-tabs ul > li.rx-studio-tab [data-rx=studio-tab], #horizontal-tabs ul > li.rx-studio-tab[data-rx=studio-tab]"), expanded: document.querySelector("[data-rx=studio-tab]").getAttribute("aria-expanded") };
  });
  check("A layout: the ROXTRA tab sits in Roblox's tab row and the studio opens in the page flow right under it (no fixed layer, nothing over the chat)", lay.tabInRow && lay.after && lay.pos === "static" && !lay.fixed.length && !lay.overChat && lay.expanded === "true", JSON.stringify(lay));
  check("A: native editor was not redrawn", (await page.evaluate(() => window.__redraws ?? 0)) === 0);
  await page.screenshot({ path: path.join(OUT, "avatared-summary.png") });

  // ── Avatar Studio: live 3D preview + copy tools + shareable look code (read-only) ──
  await page.waitForSelector("#rx-av [data-rx=preview] canvas[data-frames]", { timeout: 20000 });
  check("A studio: 'Preview only' banner always shown", (await page.$("#rx-av [data-rx=previewonly]")) !== null);
  check("A studio: current avatar rendered once via the 3D route (one definition, 2 polls, no writes; CSRF token reused from the shared session)", distinctRenders() === 1 && reads.render.length === 2 && writes.length === 0, `defs=${distinctRenders()} posts=${reads.render.length} csrf=${renderCsrf}`);
  const rb0 = JSON.parse(reads.render[0]);
  check("A studio: render body = 3d config, the 6 worn items, hex body colours", rb0.thumbnailConfig.thumbnailType === "3d" && rb0.avatarDefinition.assets.map((a) => a.id).sort((a, b) => a - b).join() === "101,102,103,104,105,106" && rb0.avatarDefinition.bodyColors.headColor === "#F8F8F8", JSON.stringify(rb0.avatarDefinition.bodyColors));
  check("A studio: canvas drew the fixture's triangles", (await page.$eval("#rx-av [data-rx=preview] canvas", (c) => Number(c.dataset.tris))) === FX.tris);
  await page.screenshot({ path: path.join(OUT, "avatared-studio-preview.png") });
  await page.click("#rx-av [data-rx=copy-ids]"); await settle(page, 120);
  check("A studio: Copy asset ids = the worn ids", (await page.getAttribute("#rx-av [data-rx=copy-ids]", "data-copy")) === "101, 102, 103, 104, 105, 106");
  await page.click("#rx-av [data-rx=copy-list]"); await settle(page, 120);
  check("A studio: Copy item list has names and ids", /Cool Cap \(Hat\) #101/.test(await page.getAttribute("#rx-av [data-rx=copy-list]", "data-copy") ?? ""));
  check("A studio: a look code is offered for the current look", (await page.$eval("#rx-av [data-rx=lookcode-out]", (e) => e.value)).startsWith("RXA1~"));
  await page.fill("#rx-av [data-rx=lookcode-in]", "not-a-code"); await page.click("#rx-av [data-rx=lookcode-import]");
  check("A studio: a bad look code is refused, no import banner", /not a valid/i.test(await txt(page, "#rx-av [data-rx=lookcode-status]")) && (await page.$("#rx-av [data-rx=import-banner]")) === null);
  const importCode = "RXA1~" + Buffer.from(JSON.stringify({ v: 1, t: 0, a: [[201, 8], [202, 8]], c: null, s: null })).toString("base64url");
  const wBeforeImport = writes.length;
  await page.fill("#rx-av [data-rx=lookcode-in]", importCode); await page.click("#rx-av [data-rx=lookcode-import]");
  await page.waitForSelector("#rx-av [data-rx=import-banner]"); await settle(page, 1600);
  check("A studio: importing a look code PREVIEWS it (banner, 2 items, ids) and writes NOTHING", /2 items/.test(await txt(page, "#rx-av [data-rx=import-banner]")) && /201, 202/.test(await txt(page, "#rx-av [data-rx=import-banner]")) && writes.length === wBeforeImport);
  check("A studio: importing a different look built a 2nd render definition", distinctRenders() === 2, `defs=${distinctRenders()}`);
  await page.click("#rx-av [data-rx=lookcode-back]"); await settle(page, 1000);
  check("A studio: 'Show my avatar' returns from cache (no 3rd render definition)", distinctRenders() === 2, `defs=${distinctRenders()}`);

  await tab(page, "outfits"); await page.waitForSelector("#rx-av [data-outfit]"); await settle(page);
  check("A outfits: 3 listed, one batched thumbnail request", (await page.$$("#rx-av [data-outfit]")).length === 3 && reads.outfitThumbs.length === 1 && reads.outfitThumbs[0].join() === "1,2,3", JSON.stringify(reads.outfitThumbs));
  check("A outfits: no details fetched yet", reads.details.length === 0 && /not loaded yet/.test(await txt(page, "[data-outfit='1']")));
  check("A outfits: no Wear / Replace / Save buttons with the settings off", (await page.$$("#rx-av [data-rx=outfit-wear], #rx-av [data-rx=outfit-replace], #rx-av [data-rx=outfit-save]")).length === 0);
  await page.fill("#rx-av [data-rx=outfit-search]", "fancy");
  check("A outfits: search filters by name without any request", (await page.$$("#rx-av [data-outfit]")).length === 1 && reads.details.length === 0);
  await page.fill("#rx-av [data-rx=outfit-search]", "");
  await page.click("#rx-av [data-rx=outfits-details]"); await settle(page, 900);
  check("A outfits: details for exactly the 3 outfits, one catalog batch more", reads.details.sort().join() === "1,2,3");
  const o1 = await txt(page, "[data-outfit='1'] [data-rx=outfit-meta]"), o2 = await txt(page, "[data-outfit='2'] [data-rx=outfit-meta]"), o3 = await txt(page, "[data-outfit='3'] [data-rx=outfit-meta]");
  check("A outfits: item count + cost + type per outfit (1: 3 items R$ 180 R6; 2: 6 items R$ 5,350; 3: 2 items R$ 5,060)", /3 items · R\$ 180 · R6/.test(o1) && /6 items · R\$ 5,350 · R15/.test(o2) && /2 items · R\$ 5,060 · R15/.test(o3), [o1, o2, o3].join(" || "));
  check("A outfits: diff chips: 1 differs, 2 'same as your avatar now'", /to put on/.test(o1) && /R15 to R6/.test(o1) && /same as your avatar now/.test(o2), o1 + " || " + o2);
  await page.click("[data-outfit='1'] [data-rx=outfit-details]"); await settle(page, 300);
  const d1 = await txt(page, "[data-outfit='1'] [data-rx=outfit-diff]");
  check("A outfits: 'what would change' lists exact items, type, colour, scale", /Take off \(4\): .*Round Glasses.*Free Cape.*Golden Crown.*Layered Tee/.test(d1) && /Put on \(1\): Red Fedora/.test(d1) && /Avatar type: R15 to R6/.test(d1) && /Head #F8F8F8 to #FF0000/.test(d1) && /height 1 to 0.95/.test(d1), d1);
  await page.screenshot({ path: path.join(OUT, "avatared-outfits.png") });
  await page.click("#rx-av [data-rx=outfits-more]"); await settle(page, 600);
  check("A outfits: Load more adds page 2 (4 outfits), second list request only after the click", (await page.$$("#rx-av [data-outfit]")).length === 4 && reads.outfitLists === 2);

  await tab(page, "items");
  check("A items: nothing loaded until a category is picked", reads.inventory.length === 0);
  await page.selectOption("#rx-av [data-rx=item-category]", "8"); await settle(page, 800);
  check("A items: category click = one page (limit 50)", reads.inventory.length === 1 && reads.inventory[0].limit === "50" && (await page.$$("#rx-av [data-item]")).length === 2);
  await page.fill("#rx-av [data-rx=item-q]", "fedora");
  check("A items: name filter", (await page.$$eval("#rx-av [data-item]", (e) => e.map((x) => x.dataset.item))).join() === "201,202");
  await page.fill("#rx-av [data-rx=item-creator]", "bob");
  check("A items: creator filter (Bob owns 202 only among fedoras? 201 is Bob too)", (await page.$$("#rx-av [data-item]")).length === 2);
  await page.fill("#rx-av [data-rx=item-creator]", "");
  await page.fill("#rx-av [data-rx=item-q]", "");
  await page.click("#rx-av [data-rx=items-more]"); await settle(page, 600);
  check("A items: Load more fetches the 2nd page only on click", reads.inventory.length === 2 && (await page.$$("#rx-av [data-item]")).length === 3);
  await page.fill("#rx-av [data-rx=item-q]", "zzz-no-match");
  await page.selectOption("#rx-av [data-rx=item-category]", "42"); await settle(page, 1200);
  const n42 = reads.inventory.filter((r) => r.type === 42).length;
  check("A items: search with no hit auto-loads at most 2 pages (category 42 has 3)", n42 === 2, String(n42));
  await page.fill("#rx-av [data-rx=item-q]", "");
  await page.selectOption("#rx-av [data-rx=item-type]", "42"); await settle(page, 300);
  check("A items: 'Load more' offered for the 3rd page, and it loads it only on click", (await page.$eval("#rx-av [data-rx=items-more]", (e) => e.style.display)) !== "none" && reads.inventory.filter((r) => r.type === 42).length === 2);
  await page.click("#rx-av [data-rx=items-more]"); await settle(page, 600);
  check("A items: 3rd page after the click (5 items, no more button)", reads.inventory.filter((r) => r.type === 42).length === 3 && (await page.$$("#rx-av [data-item]")).length === 5 && (await page.$eval("#rx-av [data-rx=items-more]", (e) => e.style.display)) === "none");
  await page.screenshot({ path: path.join(OUT, "avatared-items.png") });
  check("A items: no 'Wear plan' buttons with the setting off", (await page.$$("#rx-av [data-rx=plan-add]")).length === 0);
  check("A: ZERO state-changing requests in the read-only phase", writes.length === 0, JSON.stringify(writes));

  // ── Phase B: all state-changing settings ON ────────────────────────────────
  await setSettings({ "avatar.wearOutfit": true, "avatar.multiEquip": true, "avatar.saveOutfit": true, "avatar.bodyAdvanced": true });
  await open(page); await openPanel(page); await settle(page, 700);
  check("B: extra tabs Wear plan, Roller and Body exist", (await page.$$eval("#rx-av .rx-tab", (e) => e.map((x) => x.dataset.tab))).join() === "summary,outfits,items,thumb,plan,roller,body,ugc");
  await tab(page, "outfits"); await page.waitForSelector("#rx-av [data-outfit]");
  check("B: Wear / Replace / Save buttons present", (await page.$$("#rx-av [data-rx=outfit-wear]")).length === 3 && (await page.$$("#rx-av [data-rx=outfit-replace]")).length === 3 && (await page.$$("#rx-av [data-rx=outfit-save]")).length === 1);

  // a button whose avatar read fails must say so (guards: a dead button with no message)
  AV.__fail = true; await page.click("[data-outfit='1'] [data-rx=outfit-wear]");
  await page.waitForFunction(() => /Could not load your avatar/.test(document.querySelector("#rx-av [data-rx=read-error]")?.textContent ?? ""), null, { timeout: 8000 }).catch(() => {});
  check("B: Wear with a failing avatar API shows why, no confirm card", /Could not load your avatar/.test(await txt(page, "#rx-av [data-rx=read-error]")) && (await page.$$("#rx-av [data-rx=confirm]")).length === 0);
  AV.__fail = false;

  // B1 wear outfit 1: cancel, then confirm
  await page.click("[data-outfit='1'] [data-rx=outfit-wear]"); await page.waitForSelector("#rx-av [data-rx=confirm]");
  const c1 = await txt(page, "#rx-av [data-rx=confirm]");
  check("B1 wear: confirm card lists exact changes and the four requests; nothing sent yet", /Take off \(4\)/.test(c1) && /Put on \(1\): Red Fedora/.test(c1) && /R15 to R6/.test(c1) && /set-player-avatar-type/.test(c1) && /set-body-colors/.test(c1) && /set-wearing-assets/.test(c1) && /set-scales/.test(c1) && writes.length === 0, c1);
  check("B1 wear: the read error is gone once the read works", (await txt(page, "#rx-av [data-rx=read-error]")) === "");
  await page.screenshot({ path: path.join(OUT, "avatared-confirm-wear.png") });
  await cancelC(page, "#rx-av [data-rx=confirm-no]");
  check("B1 wear: Cancel sends nothing and closes the card", writes.length === 0 && (await page.$$("#rx-av [data-rx=confirm]")).length === 0);
  await page.click("[data-outfit='1'] [data-rx=outfit-wear]"); await page.waitForSelector("#rx-av [data-rx=confirm-yes]");
  check("B1 wear: still nothing sent while the card is open", writes.length === 0);
  await page.click("#rx-av [data-rx=confirm-yes]"); await page.waitForSelector("#rx-av [data-rx=step-ok]"); await settle(page, 900);
  const w1 = writes.filter((w) => w.csrf);
  check("B1 wear: exact requests in order (type, colours, items, scales)", w1.map((w) => w.url).join() === "/v1/avatar/set-player-avatar-type,/v2/avatar/set-body-colors,/v2/avatar/set-wearing-assets,/v1/avatar/set-scales", w1.map((w) => w.url).join());
  check("B1 wear: type payload is the documented integer", JSON.stringify(w1[0].body) === JSON.stringify({ playerAvatarType: 1 }));
  check("B1 wear: colours payload", JSON.stringify(w1[1].body) === JSON.stringify({ ...HEX, headColor3: "#FF0000" }), JSON.stringify(w1[1].body));
  check("B1 wear: items payload = the outfit's three items with type + version id", JSON.stringify(w1[2].body) === JSON.stringify({ assets: [101, 104, 201].map((id) => ({ id, assetType: id === 101 ? { id: 8, name: "Hat" } : id === 104 ? { id: 11, name: "Shirt" } : { id: 8, name: "Hat" }, currentVersionId: id * 10 })) }), JSON.stringify(w1[2].body));
  check("B1 wear: scales payload has all six keys", JSON.stringify(w1[3].body) === JSON.stringify({ height: 0.95, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 }), JSON.stringify(w1[3].body));
  check("B1 wear: every write carried the CSRF token, native editor redrawn once", writes.every((w) => w.csrf) && (await page.evaluate(() => window.__redraws ?? 0)) === 1);
  await cancelC(page, "#rx-av [data-rx=confirm-no]");
  await tab(page, "summary"); await settle(page, 600);
  check("B1 wear: summary refreshed to the new avatar (R6, 3 items)", /R6/.test(await txt(page, "#rx-av .rx-chips")) && /3 worn items/.test(await txt(page, "#rx-av .rx-chips")));

  // B2 save as new outfit
  const before2 = realWrites();
  await tab(page, "outfits"); await page.click("#rx-av [data-rx=outfit-save]");
  await page.fill("#rx-av [data-rx=save-name]", "   "); await page.click("#rx-av [data-rx=save-review]");
  check("B2 save: empty name is refused with a message and no card", (await page.$$("#rx-av [data-rx=confirm]")).length === 0 && /name/i.test(await txt(page, "#rx-av [data-pane=outfits]")));
  await page.fill("#rx-av [data-rx=save-name]", "Roxtra Test"); await page.click("#rx-av [data-rx=save-review]"); await page.waitForSelector("#rx-av [data-rx=confirm]");
  check("B2 save: card names the outfit and its items, nothing sent", /Roxtra Test/.test(await txt(page, "#rx-av [data-rx=confirm]")) && /3 items: Cool Cap, Old Shirt, Red Fedora/.test(await txt(page, "#rx-av [data-rx=confirm]")) && realWrites() === before2);
  await page.click("#rx-av [data-rx=confirm-yes]"); await page.waitForSelector("#rx-av [data-rx=step-ok]"); await settle(page, 800);
  const cr = lastWrites(1)[0]; await cancelC(page, "#rx-av [data-rx=confirm-no]");
  check("B2 save: exact create payload", cr.method === "POST" && cr.url === "/v3/outfits/create" && JSON.stringify(cr.body) === JSON.stringify({ name: "Roxtra Test", bodyColor3s: { ...HEX, headColor3: "#FF0000" }, assets: [101, 104, 201].map((id) => ({ id, assetType: { id: id === 104 ? 11 : 8, name: id === 104 ? "Shirt" : "Hat" }, ...(id < 200 ? { currentVersionId: id * 10 } : { currentVersionId: id * 10 }) })), scale: { height: 0.95, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 }, playerAvatarType: "R6", outfitType: 1 }), JSON.stringify(cr.body));
  check("B2 save: outfit list reloaded and shows the new outfit", await page.waitForSelector("[data-outfit='5']", { timeout: 5000 }).then(() => true).catch(() => false));

  // B3 replace outfit 3 with current look (after more-load the list may need the button)
  const before3 = realWrites();
  await page.click("[data-outfit='3'] [data-rx=outfit-replace]"); await page.waitForSelector("#rx-av [data-rx=confirm]");
  const c3 = await txt(page, "#rx-av [data-rx=confirm]");
  check("B3 replace: card says old contents are lost, lists added/removed, nothing sent", /Replace the outfit "Fancy"/.test(c3) && /Removed from the outfit \(2\): Golden Crown/.test(c3) && /Added to the outfit \(3\)/.test(c3) && /old contents/.test(c3) && realWrites() === before3, c3);
  await page.screenshot({ path: path.join(OUT, "avatared-confirm-replace.png") });
  await page.click("#rx-av [data-rx=confirm-yes]"); await page.waitForSelector("#rx-av [data-rx=step-ok]"); await settle(page, 600);
  const ow = lastWrites(1)[0]; await cancelC(page, "#rx-av [data-rx=confirm-no]");
  check("B3 replace: PATCH /v3/outfits/3 keeps the name, sends the current avatar", ow.method === "PATCH" && ow.url === "/v3/outfits/3" && ow.body.name === "Fancy" && ow.body.assets.map((a) => a.id).join() === "101,104,201" && ow.body.playerAvatarType === "R6" && ow.body.outfitType === 1, JSON.stringify(ow));

  // B4 wear plan: put the avatar into a known state first through the mock, then plan
  AV.playerAvatarType = 3; AV.assets = [asset(102, 42, "Face Accessory", "Round Glasses"), asset(103, 46, "Back Accessory", "Free Cape"), asset(104, 11, "Shirt", "Old Shirt")];
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "items");
  await page.selectOption("#rx-av [data-rx=item-category]", "47"); await page.waitForSelector("[data-item='401']");
  await page.click("[data-item='401'] [data-rx=plan-add]"); await page.click("[data-item='402'] [data-rx=plan-add]");
  await page.selectOption("#rx-av [data-rx=item-category]", "41"); await page.waitForSelector("[data-item='501']"); await page.selectOption("#rx-av [data-rx=item-type]", "41");
  await page.click("[data-item='501'] [data-rx=plan-add]");
  await tab(page, "plan"); await page.waitForSelector("[data-pane=plan] [data-rx=preview] canvas[data-frames]", { timeout: 20000 }); await settle(page, 300);
  const beforePlan = realWrites();
  check("B4 plan: counts against the configurable cap (default 20), two Waist accessories flagged beyond the editor's per-type rule", /Accessories 5\/20/.test(await txt(page, "[data-rx=limit-acc]")) && /Waist Accessory 2 \(editor 1\)/.test(await txt(page, "[data-rx=beyond]")), await txt(page, "[data-pane=plan]"));
  // live 3D draft preview: SIX rapid edits in one tick must collapse (debounce) to far fewer renders than edits — never one render per edit
  const rBefore = distinctRenders();
  await page.evaluate(() => { for (const id of ["102", "103", "102", "103", "102", "103"]) { const cb = document.querySelector(`[data-rx=plan-remove][data-asset='${id}']`); cb.checked = !cb.checked; cb.dispatchEvent(new Event("change", { bubbles: true })); } });
  await settle(page, 1800);
  check("B4 plan: a live draft preview exists and 6 rapid edits coalesce to <=2 renders (debounced, never one-per-edit)", (await page.$("[data-pane=plan] [data-rx=preview] canvas")) !== null && distinctRenders() - rBefore <= 2, `renders +${distinctRenders() - rBefore} for 6 edits`);
  // 6 toggles (102,103 x3 each) leaves both removed; restore them so the review below sees 102,103,104 worn
  await page.evaluate(() => { for (const id of ["102", "103"]) { const cb = document.querySelector(`[data-rx=plan-remove][data-asset='${id}']`); if (cb.checked) { cb.checked = false; cb.dispatchEvent(new Event("change", { bubbles: true })); } } });
  await settle(page, 400);
  await page.check("[data-rx=plan-remove][data-asset='104']"); await settle(page, 200);
  await page.screenshot({ path: path.join(OUT, "avatared-plan.png") });
  await page.click("#rx-av [data-rx=plan-review]"); await page.waitForSelector("#rx-av [data-rx=confirm]");
  const c4 = await txt(page, "#rx-av [data-rx=confirm]");
  check("B4 plan: confirm lists take off Old Shirt, put on 3 items, totals, beyond-editor note; nothing sent", /Take off \(1\): Old Shirt/.test(c4) && /Put on \(3\): /.test(c4) && /Waist Belt/.test(c4) && /Waist Chain/.test(c4) && /Hair A/.test(c4) && /After this you wear 5 items/.test(c4) && /More Waist Accessory than the editor allows/.test(c4) && realWrites() === beforePlan, c4);
  await page.click("#rx-av [data-rx=confirm-yes]"); await page.waitForSelector("#rx-av [data-rx=step-ok]"); await settle(page, 600);
  const pw = lastWrites(1)[0];
  const ids = pw.body.assets.map((a) => a.id).sort((a, b) => a - b);
  check("B4 plan: ONE set-wearing-assets with the complete list (102,103,401,402,501), shirt gone", pw.url === "/v2/avatar/set-wearing-assets" && ids.join() === "102,103,401,402,501" && realWrites() === beforePlan + 1, JSON.stringify(pw.body));
  check("B4 plan: hair got the required layer order 13, version 1; others have no meta", pw.body.assets.find((a) => a.id === 501).meta.order === 13 && pw.body.assets.find((a) => a.id === 501).meta.version === 1 && !pw.body.assets.find((a) => a.id === 102).meta, JSON.stringify(pw.body));
  check("B4 plan: plan cleared after a successful apply", (await page.$$("[data-rx=plan-add-row]")).length === 0);

  // B4b plan: the configurable cap is enforced (set it to 10 here) — 10 worn + 1 more is skipped; a server refusal (invalidAssetIds) is reported
  await cancelC(page, "#rx-av [data-rx=confirm-no]").catch(() => undefined);
  await setSettings({ "avatar.accessoryCap": 10 });
  AV.assets = Array.from({ length: 10 }, (_, i) => asset(700 + i, 8, "Hat", "H" + i));
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "items");
  await page.selectOption("#rx-av [data-rx=item-category]", "8"); await page.waitForSelector("[data-item='201'] [data-rx=plan-add]"); await page.click("[data-item='201'] [data-rx=plan-add]");
  await tab(page, "plan"); await settle(page, 400);
  const sk = await txt(page, "[data-pane=plan]");
  check("B4b plan: 10 worn + 1 more is skipped with the reason (limit 10), counter shown as full", /Skipped: Red Fedora: accessory limit reached \(10\)/.test(sk) && (await page.$eval("[data-rx=limit-acc]", (e) => e.className)).includes("rx-full") && /Accessories 10\/10/.test(sk), sk.slice(0, 500));
  const beforeSwap = realWrites();
  await page.check("[data-rx=plan-remove][data-asset='700']"); wearMode = "invalid";
  await page.click("#rx-av [data-rx=plan-review]"); await page.waitForSelector("#rx-av [data-rx=confirm-yes]");
  check("B4b plan: swapping one off for the extra makes room (card: take off H0, put on Red Fedora, 10 items)", /Take off \(1\): H0/.test(await txt(page, "[data-rx=confirm]")) && /After this you wear 10 items/.test(await txt(page, "[data-rx=confirm]")) && realWrites() === beforeSwap);
  await page.click("#rx-av [data-rx=confirm-yes]"); await page.waitForSelector("#rx-av [data-rx=step-fail]"); wearMode = "ok";
  check("B4b plan: Roblox refusing an item (invalidAssetIds) is shown as a failure naming it", /did not wear (Red Fedora|H1)/.test(await txt(page, "[data-rx=confirm-result]")), await txt(page, "[data-rx=confirm-result]"));
  await cancelC(page, "#rx-av [data-rx=confirm-no]");

  // B5 body
  AV.playerAvatarType = 3; AV.assets = [asset(102, 42, "Face Accessory", "Round Glasses")]; AV.bodyColor3s = { ...HEX }; AV.scales = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "body"); await settle(page, 300);
  // body studio: live preview, R6/R15 toggle, scale sliders
  await page.waitForSelector("[data-pane=body] [data-rx=preview] canvas[data-frames]", { timeout: 20000 });
  check("B5 body: live preview + R6/R15 toggle + a slider per editable scale are present, R15 pressed", (await page.$("[data-rx=type-R6]")) !== null && (await page.getAttribute("[data-rx=type-R15]", "aria-pressed")) === "true" && (await page.$$("[data-pane=body] input[type=range]")).length >= 4);
  const wType = realWrites();
  await page.click("[data-rx=type-R6]"); await page.waitForSelector("#rx-av [data-rx=confirm]");
  check("B5 body: switching to R6 opens a confirm (set-player-avatar-type) and sends nothing yet", /Switch your avatar to R6/.test(await txt(page, "#rx-av [data-rx=confirm]")) && /set-player-avatar-type/.test(await txt(page, "#rx-av [data-rx=confirm]")) && realWrites() === wType);
  await cancelC(page, "#rx-av [data-rx=confirm-no]");
  check("B5 body: cancelling the type switch sends nothing", realWrites() === wType);
  const beforeBody = realWrites();
  await page.fill("[data-rx=scale-height]", "1.2"); await page.click("[data-rx=scales-review]");
  check("B5 scales: out-of-range value is refused (no clamp), no card, nothing sent", /height: 1.2 is outside 0.9 to 1.05/.test(await txt(page, "[data-rx=scales-error]")) && (await page.$$("[data-rx=confirm]")).length === 0 && realWrites() === beforeBody);
  await page.fill("[data-rx=scale-height]", "1.03"); await page.fill("[data-rx=scale-width]", "0.8"); await page.click("[data-rx=scales-review]"); await page.waitForSelector("[data-rx=confirm]");
  const c5 = await txt(page, "[data-rx=confirm]");
  check("B5 scales: card shows before/after for the two changed scales; nothing sent", /height: 1 to 1.03/.test(c5) && /width: 0.9 to 0.8/.test(c5) && !/head:/.test(c5) && realWrites() === beforeBody, c5);
  await page.screenshot({ path: path.join(OUT, "avatared-body.png") });
  await page.click("[data-rx=confirm-yes]"); await page.waitForSelector("[data-rx=step-ok]"); await settle(page, 600);
  await cancelC(page, "[data-rx=confirm-no]");
  check("B5 scales: exact set-scales payload with all six keys, depth unchanged", JSON.stringify(lastWrites(1)[0].body) === JSON.stringify({ height: 1.03, width: 0.8, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 }) && lastWrites(1)[0].url === "/v1/avatar/set-scales", JSON.stringify(lastWrites(1)[0]));
  await tab(page, "body"); await settle(page, 400);
  const nb = realWrites();
  await page.fill("[data-rx=color-all]", "999"); await page.click("[data-rx=colors-review]");
  check("B5 colours: BrickColor outside the palette refused, nothing sent", /not in Roblox's allowed palette/.test(await txt(page, "[data-rx=colors-error]")) && realWrites() === nb);
  await page.fill("[data-rx=color-all]", ""); await page.fill("[data-rx=color-headColor3]", "194"); await page.fill("[data-rx=color-torsoColor3]", "#ff8800");
  await page.click("[data-rx=colors-review]"); await page.waitForSelector("[data-rx=confirm]");
  const c6 = await txt(page, "[data-rx=confirm]");
  check("B5 colours: card lists Head -> #A3A2A5 (BrickColor 194) and Torso -> #FF8800 only; nothing sent", /Head: #F8F8F8 to #A3A2A5/.test(c6) && /Torso: #1B2A35 to #FF8800/.test(c6) && !/Left arm/.test(c6) && /BrickColor 194 Medium stone grey/.test(c6) && realWrites() === nb, c6);
  await page.click("[data-rx=confirm-yes]"); await page.waitForSelector("[data-rx=step-ok]"); await settle(page, 500);
  check("B5 colours: exact set-body-colors payload (six keys, hex)", lastWrites(1)[0].url === "/v2/avatar/set-body-colors" && JSON.stringify(lastWrites(1)[0].body) === JSON.stringify({ headColor3: "#A3A2A5", torsoColor3: "#FF8800", leftArmColor3: "#F8F8F8", rightArmColor3: "#F8F8F8", leftLegColor3: "#1B2A35", rightLegColor3: "#1B2A35" }), JSON.stringify(lastWrites(1)[0]));
  await tab(page, "body"); await settle(page, 300);
  await page.fill("[data-rx=color-all]", "#123456"); await page.click("[data-rx=colors-review]"); await page.waitForSelector("[data-rx=confirm]");
  await page.click("[data-rx=confirm-yes]"); await page.waitForSelector("[data-rx=step-ok]");
  check("B5 colours: 'all parts' sets all six to the hex", Object.values(lastWrites(1)[0].body).every((v) => v === "#123456") && Object.keys(lastWrites(1)[0].body).length === 6);

  // ── B6 Roller (RoGold-derived): spin loaded items per slot, lock, apply — preview-only until confirm ──
  AV.playerAvatarType = 3; AV.assets = [asset(104, 11, "Shirt", "Keep Shirt")]; AV.bodyColor3s = { ...HEX }; AV.scales = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
  await setSettings({ "avatar.accessoryCap": 20 });
  await open(page); await openPanel(page); await settle(page, 500);
  await tab(page, "items");
  await page.selectOption("#rx-av [data-rx=item-category]", "8"); await page.waitForSelector("[data-item='201']");
  await page.selectOption("#rx-av [data-rx=item-category]", "47"); await page.waitForSelector("[data-item='401']");
  await tab(page, "roller"); await settle(page, 400);
  check("B6 roller: slots built from the loaded items (Hat + Waist), nothing rolled yet", (await page.$$("[data-roll-slot]")).length === 2 && (await page.$("[data-rx=roller-empty]")) === null);
  const rBeforeRoll = realWrites();
  await page.click("[data-rx=roll-all]"); await page.waitForSelector("[data-pane=roller] [data-rx=preview] canvas[data-frames]", { timeout: 20000 }); await settle(page, 400);
  const win8 = await txt(page, "[data-roll-slot='8'] [data-rx=roll-winner]");
  check("B6 roller: Roll fills every slot with a winner and renders a 3D preview, writing nothing", win8 !== "— not rolled —" && realWrites() === rBeforeRoll, win8);
  await page.screenshot({ path: path.join(OUT, "avatared-roller.png") });
  await page.click("[data-roll-slot='8'] [data-rx=roll-lock]"); await settle(page, 150);
  let lockedHeld = true;
  for (let i = 0; i < 4; i++) { await page.click("[data-rx=roll-all]"); await settle(page, 120); if ((await txt(page, "[data-roll-slot='8'] [data-rx=roll-winner]")) !== win8) lockedHeld = false; }
  check("B6 roller: a locked slot keeps its winner across rerolls", lockedHeld && (await txt(page, "[data-roll-slot='8'] [data-rx=roll-winner]")) === win8, win8);
  const rBeforeApply = realWrites();
  await page.click("[data-rx=roll-apply]"); await page.waitForSelector("#rx-av [data-rx=confirm]");
  check("B6 roller: Apply opens a confirm and sends nothing before it", realWrites() === rBeforeApply && /Wear this rolled look/.test(await txt(page, "#rx-av [data-rx=confirm]")));
  await page.click("#rx-av [data-rx=confirm-yes]"); await page.waitForSelector("#rx-av [data-rx=step-ok]"); await settle(page, 500);
  const rw = lastWrites(1)[0]; await cancelC(page, "#rx-av [data-rx=confirm-no]");
  const rwIds = rw.body.assets.map((a) => a.id);
  check("B6 roller: exactly ONE set-wearing-assets, keeps the non-slot shirt (104) and both rolled slot winners", rw.url === "/v2/avatar/set-wearing-assets" && rwIds.includes(104) && rwIds.length === 3 && realWrites() === rBeforeApply + 1, JSON.stringify(rwIds));

  // every write we saw was one of the six allowed endpoints
  check("B: every state-changing request went to the six whitelisted endpoints", writes.every((w) => /^\/(v2\/avatar\/set-wearing-assets|v2\/avatar\/set-body-colors|v1\/avatar\/set-scales|v1\/avatar\/set-player-avatar-type|v3\/outfits\/create|v3\/outfits\/\d+)$/.test(w.url)));
  check("B: total confirmed writes = 4 (wear) + 1 (save) + 1 (replace) + 1 (plan) + 1 (swap) + 1 (scales) + 2 (colours) + 1 (roller) = 12", realWrites() === 12, String(realWrites()));

  // ── Phase D: RoGold-derived additions ───────────────────────────────────────
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rotState = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.outfitRotator@10"))["roxtra.outfitRotator@10"] ?? null);
  const setRot = (v) => sw.evaluate(async (x) => { await chrome.storage.local.set({ "roxtra.outfitRotator@10": x }); }, v);
  const gameMap = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.gameOutfits@10"))["roxtra.gameOutfits@10"] ?? null);
  const setGames = (v) => sw.evaluate(async (x) => { await chrome.storage.local.set({ "roxtra.gameOutfits@10": x }); }, v);
  const LAYERED_AV = () => [asset(102, 42, "Face Accessory", "Round Glasses"), asset(103, 46, "Back Accessory", "Free Cape"),
    asset(106, 65, "Shirt Accessory", "Layered Tee", { meta: { order: 10, version: 1 } }), asset(107, 68, "Sweater Accessory", "Layered Sweater", { meta: { order: 11, version: 1 } }), asset(108, 67, "Jacket Accessory", "Layered Jacket", { meta: { order: 12, version: 1 } })];
  const resetAvatar = () => { AV.playerAvatarType = 3; AV.assets = LAYERED_AV(); AV.bodyColor3s = { ...HEX }; AV.scales = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 }; };
  RULES.wearableAssetTypes.push({ id: 67, name: "Jacket Accessory", maxNumber: 1 }, { id: 68, name: "Sweater Accessory", maxNumber: 1 });
  const dark = (pg, on) => pg.emulateMedia({ colorScheme: on ? "dark" : "light" });
  const shot = async (pg, name) => { await dark(pg, false); await settle(pg, 350); await pg.screenshot({ path: path.join(OUT, `${name}-light.png`) }); await dark(pg, true); await settle(pg, 350); await pg.screenshot({ path: path.join(OUT, `${name}-dark.png`) }); await dark(pg, false); await settle(pg, 350); }; // the 350 ms lets the colour transitions finish, or the shot catches them half-way
  const drag = async (pg, from, to, { drop = true, shotName = null } = {}) => {
    const a = await (await pg.$(from)).boundingBox(), b = await (await pg.$(to)).boundingBox();
    await pg.mouse.move(a.x + 40, a.y + a.height / 2); await pg.mouse.down();
    await pg.mouse.move(a.x + 60, a.y + a.height / 2 + 14, { steps: 3 });
    await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
    if (shotName) { await settle(pg, 150); await shot(pg, shotName); }
    if (drop) await pg.mouse.up(); else { await pg.keyboard.press("Escape"); await pg.mouse.up(); }
  };
  await setSettings({ "avatar.emotes": true, "avatar.rotator": true, "avatar.outfitPerGame": true, "avatar.accessoryCap": 2 });

  // D1 drag-to-add: refused over the cap (reason shown, nothing added), accepted under it, keyboard button still works
  resetAvatar();
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "items");
  await page.selectOption("#rx-av [data-rx=item-category]", "47"); await page.waitForSelector("[data-item='401'] .rx-grip");
  check("D1 drag: rows have a drag grip AND the keyboard '+ Wear plan' button; plan strip + preview are the drop zones", (await page.$$("[data-item] .rx-grip")).length === 2 && (await page.$$("[data-item] [data-rx=plan-add]")).length === 2 && (await page.$("[data-pane=items] [data-rx=plan-strip]")) !== null && (await page.$("[data-pane=items] [data-rx=preview]")) !== null);
  const wD = realWrites();
  await drag(page, "[data-item='401']", "[data-pane=items] [data-rx=plan-strip]", { drop: false });
  check("D1 drag: Escape mid-drag cancels (nothing added, ghost removed)", (await page.$$("[data-rx=plan-chip]")).length === 0 && await page.waitForFunction(() => !document.querySelector(".rx-ghost"), null, { timeout: 2000 }).then(() => true).catch(() => false));
  await drag(page, "[data-item='401']", "[data-pane=items] [data-rx=plan-strip]");
  await settle(page, 600);
  check("D1 drag: dropping over the accessory cap (2) is refused with the reason; the plan stays empty", /accessory limit reached \(2\)/.test(await txt(page, "[data-rx=drop-status]")) && (await page.$$("[data-rx=plan-chip]")).length === 0, await txt(page, "[data-rx=drop-status]"));
  await drag(page, "[data-item='401']", "#rx-av h3");
  await settle(page, 600);
  check("D1 drag: dropping outside any zone adds nothing and the ghost glides away", (await page.$$("[data-rx=plan-chip]")).length === 0 && (await page.$(".rx-ghost")) === null);
  await setSettings({ "avatar.accessoryCap": 20 });
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "items");
  await page.selectOption("#rx-av [data-rx=item-category]", "47"); await page.waitForSelector("[data-item='401'] .rx-grip"); await page.waitForSelector("[data-pane=items] [data-rx=preview] canvas[data-frames]", { timeout: 20000 });
  // pointer path onto the plan strip, with the in-flight screenshots (cancelled with Escape)
  await drag(page, "[data-item='401']", "[data-pane=items] [data-rx=plan-strip]", { drop: false, shotName: "avatared-drag-inflight" });
  { const a = await (await page.$("[data-item='401']")).boundingBox(), b = await (await page.$("[data-pane=items] [data-rx=plan-strip]")).boundingBox();
    await page.mouse.move(a.x + 40, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(a.x + 70, a.y + a.height / 2 + 12, { steps: 3 }); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    check("D1 drag: while over the strip it is marked as an OK drop and a ghost follows the pointer", (await page.getAttribute("[data-rx=plan-strip]", "data-drop")) === "ok" && (await page.$(".rx-ghost")) !== null);
    await page.mouse.up();
    check("D1 drag: on release the ghost flies in (still present just after the drop), the chip appears at once", (await page.$(".rx-ghost")) !== null && (await page.$("[data-rx=plan-chip][data-asset='401']")) !== null);
    await page.waitForFunction(() => !document.querySelector(".rx-ghost"), null, { timeout: 2000 });
    check("D1 drag: the drop animation finishes and cleans up (no ghost left)", (await page.$(".rx-ghost")) === null); }
  await drag(page, "[data-item='402']", "[data-pane=items] [data-rx=preview]"); await settle(page, 400);
  check("D1 drag: dropping on the 3D preview adds to the same plan; the row now shows 'In plan' and has no grip", (await page.$("[data-rx=plan-chip][data-asset='402']")) !== null && /In plan/.test(await txt(page, "[data-item='402']")) && (await page.$("[data-item='402'] .rx-grip")) === null);
  check("D1 drag: the keyboard button adds too (category 41, + Wear plan)", await (async () => { await page.selectOption("#rx-av [data-rx=item-category]", "41"); await page.waitForSelector("[data-item='501'] [data-rx=plan-add]"); await page.click("[data-item='501'] [data-rx=plan-add]"); return (await page.$("[data-rx=plan-chip][data-asset='501']")) !== null; })());
  check("D1 drag: all of it wrote NOTHING", realWrites() === wD);
  await tab(page, "plan"); await settle(page, 400);
  check("D1 drag: the Wear plan tab lists the 3 dropped/added items to put on", (await page.$$("[data-pane=plan] [data-rx=plan-add-row]")).length === 3);

  // D1b layered clothing order: outermost first; one step; payload carries meta.order + puffiness + version; nothing before confirm
  await page.click("[data-rx=plan-clear]");
  const layerRows = () => page.$$eval("[data-rx=layer-row]", (e) => e.map((x) => x.dataset.asset));
  check("D1b layers: 3 layered items listed outermost first (108 jacket, 107 sweater, 106 tee)", (await layerRows()).join() === "108,107,106", (await layerRows()).join());
  check("D1b layers: the outermost can't go further out, the innermost not further in", (await page.$eval("[data-rx=layer-row][data-asset='108'] [data-rx=layer-out]", (e) => e.disabled)) && (await page.$eval("[data-rx=layer-row][data-asset='106'] [data-rx=layer-in]", (e) => e.disabled)));
  const wLay = realWrites();
  await page.click("[data-rx=layer-row][data-asset='108'] [data-rx=layer-in]"); await settle(page, 200);
  check("D1b layers: moving the jacket inward re-sorts the list (107, 108, 106) and sends nothing", (await layerRows()).join() === "107,108,106" && realWrites() === wLay, (await layerRows()).join());
  await page.evaluate(() => { const p = document.querySelector("#rx-av .rx-panel"); p.scrollTop = p.scrollHeight; }); await shot(page, "avatared-layers");
  await page.click("[data-rx=plan-review]"); await page.waitForSelector("#rx-av [data-rx=confirm]");
  const cL = await txt(page, "#rx-av [data-rx=confirm]");
  check("D1b layers: confirm states the new layer order (innermost > outermost); still nothing sent", /Layer order, innermost to outermost: Layered Tee > Layered Jacket > Layered Sweater/.test(cL) && realWrites() === wLay, cL);
  await cancelC(page, "#rx-av [data-rx=confirm-no]"); check("D1b layers: Cancel sends nothing", realWrites() === wLay);
  await page.click("[data-rx=plan-review]"); await page.waitForSelector("#rx-av [data-rx=confirm-yes]"); await page.click("#rx-av [data-rx=confirm-yes]"); await page.waitForSelector("#rx-av [data-rx=step-ok]"); await settle(page, 500);
  const lw = lastWrites(1)[0]; await cancelC(page, "#rx-av [data-rx=confirm-no]");
  const meta = (id) => lw.body.assets.find((a) => a.id === id)?.meta;
  check("D1b layers: ONE set-wearing-assets; layered items carry {version, order, puffiness}: tee 10, jacket 11, sweater 12", lw.url === "/v2/avatar/set-wearing-assets" && realWrites() === wLay + 1 && JSON.stringify(meta(106)) === JSON.stringify({ version: 1, order: 10, puffiness: 1 }) && JSON.stringify(meta(108)) === JSON.stringify({ version: 1, order: 11, puffiness: 1 }) && JSON.stringify(meta(107)) === JSON.stringify({ version: 1, order: 12, puffiness: 1 }) && lw.body.assets.find((a) => a.id === 102).meta === undefined, JSON.stringify(lw.body));

  // D2 emote slots
  resetAvatar(); AV.emotes = [{ assetId: 901, assetName: "Wave", position: 1 }, { assetId: 902, assetName: "Dance", position: 2 }];
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "emotes"); await page.waitForSelector("[data-emote='901']"); await settle(page, 500);
  const slotNames = () => page.$$eval("[data-rx=emote-slots] .rx-slot", (e) => e.map((x) => x.querySelector("[data-rx=emote-name]").textContent));
  check("D2 emotes: 8 slots from your avatar (Wave, Dance, 6 empty); 3 owned emotes on the first page, one inventory request (type 61)", (await slotNames()).join() === "Wave,Dance,Empty,Empty,Empty,Empty,Empty,Empty" && (await page.$$("[data-emote]")).length === 3 && reads.inventory.filter((r) => r.type === 61).length === 1, (await slotNames()).join());
  const wE = realWrites();
  await page.click("[data-slot='3']"); await page.click("[data-emote='903'] [data-rx=emote-assign]");
  check("D2 emotes: pick slot 3 + Put in slot assigns Skate to slot 3 (draft only)", (await slotNames())[2] === "Skate" && realWrites() === wE);
  await page.click("[data-rx=emotes-more]"); await page.waitForSelector("[data-emote='904']"); await settle(page, 300);
  check("D2 emotes: Load more fetches page 2 on the click only", reads.inventory.filter((r) => r.type === 61).length === 2 && (await page.$$("[data-emote]")).length === 4);
  { const a = await (await page.$("[data-emote='904']")).boundingBox(), b = await (await page.$("[data-slot='8']")).boundingBox();
    await page.mouse.move(a.x + 40, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(a.x + 60, a.y + a.height / 2 + 10, { steps: 3 }); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
    check("D2 emotes: dragging an emote over a slot marks it as an OK drop", (await page.getAttribute("[data-slot='8']", "data-drop")) === "ok");
    await page.mouse.up(); await settle(page, 400); }
  check("D2 emotes: dropping Flip on slot 8 fills it", (await slotNames())[7] === "Flip");
  await page.click("[data-slot='1'] [data-rx=emote-clear]");
  check("D2 emotes: Clear empties slot 1; the draft summary lists the three changes; nothing sent", (await slotNames())[0] === "Empty" && /Slot 1: Wave to empty/.test(await txt(page, "[data-rx=emote-changes]")) && /Slot 3: empty to Skate/.test(await txt(page, "[data-rx=emote-changes]")) && /Slot 8: empty to Flip/.test(await txt(page, "[data-rx=emote-changes]")) && realWrites() === wE);
  await page.mouse.move(5, 5); await settle(page, 300); await shot(page, "avatared-emotes");
  await page.click("[data-rx=emote-review]"); await page.waitForSelector("#rx-av [data-rx=confirm]");
  const cE = await txt(page, "#rx-av [data-rx=confirm]");
  check("D2 emotes: confirm lists the slot changes and the PATCH /v4/avatar request; nothing sent yet", /Slot 1: Wave to empty/.test(cE) && /PATCH \/v4\/avatar/.test(cE) && realWrites() === wE, cE);
  await cancelC(page, "#rx-av [data-rx=confirm-no]"); check("D2 emotes: Cancel sends nothing", realWrites() === wE);
  emoteMode = "invalid";
  await page.click("[data-rx=emote-review]"); await page.waitForSelector("#rx-av [data-rx=confirm-yes]"); await page.click("#rx-av [data-rx=confirm-yes]"); await page.waitForSelector("#rx-av [data-rx=step-fail]");
  check("D2 emotes: a refused emote (success:false) is shown as a failure naming the emote", /did not accept/.test(await txt(page, "[data-rx=confirm-result]")), await txt(page, "[data-rx=confirm-result]")); emoteMode = "ok";
  await cancelC(page, "#rx-av [data-rx=confirm-no]");
  await page.click("[data-rx=emote-review]"); await page.waitForSelector("#rx-av [data-rx=confirm-yes]"); await page.click("#rx-av [data-rx=confirm-yes]"); await page.waitForSelector("#rx-av [data-rx=step-ok]"); await settle(page, 600);
  const ew = lastWrites(1)[0]; await cancelC(page, "#rx-av [data-rx=confirm-no]");
  check("D2 emotes: exact v4 payload: UpdateEmotes with the filled slots 2,3,8 and nothing else", ew.method === "PATCH" && ew.url === "/v4/avatar" && JSON.stringify(ew.body) === JSON.stringify({ updateTypes: ["UpdateEmotes"], avatarDefinition: { updateAvatarConfig: { emoteRequestModels: [{ assetId: 902, position: 2 }, { assetId: 903, position: 3 }, { assetId: 904, position: 8 }] } } }), JSON.stringify(ew));
  await settle(page, 400);
  check("D2 emotes: after applying, the slots follow the new avatar and the draft is clean", (await slotNames()).join() === "Empty,Dance,Skate,Empty,Empty,Empty,Empty,Flip" && (await page.$eval("[data-rx=emote-review]", (e) => e.disabled)), (await slotNames()).join());

  // D3 outfit rotator: UI + confirm
  resetAvatar();
  await setRot(null);
  await open(page); await openPanel(page); await settle(page, 400); await tab(page, "rotator"); await page.waitForSelector("[data-rot-outfit='1']"); await settle(page, 300);
  check("D3 rotator: starts STOPPED, nothing running, no badge, Start disabled until 2 outfits are picked", /Stopped/.test(await txt(page, "[data-rx=rot-status]")) && (await page.$("#rx-rot")) === null && (await page.$eval("[data-rx=rot-start]", (e) => e.disabled)) && (await rotState())?.enabled !== true);
  await page.click("[data-rot-outfit='1']"); check("D3 rotator: one outfit is not enough", (await page.$eval("[data-rx=rot-start]", (e) => e.disabled)));
  await page.click("[data-rot-outfit='2']"); await page.selectOption("[data-rx=rot-interval]", "5"); await settle(page, 300);
  check("D3 rotator: two outfits + interval enable Start; the selection is saved but the rotator is still off", !(await page.$eval("[data-rx=rot-start]", (e) => e.disabled)) && /2 chosen/.test(await txt(page, "[data-rx=rot-count]")) && (await rotState())?.enabled === false && (await rotState())?.outfitIds.join() === "1,2" && (await rotState())?.intervalMinutes === 5, JSON.stringify(await rotState()));
  const wR = realWrites();
  await page.click("[data-rx=rot-start]"); await page.waitForSelector("[data-rx=rot-confirm]");
  const cR = await txt(page, "[data-rx=rot-confirm]");
  check("D3 rotator: Start opens a confirm that says it will change your avatar every 5 minutes, names the outfits, the first change time and how to stop", /change your Roblox avatar every 5 minutes/.test(cR) && /Casual Day, Same As Now/.test(cR) && /Nothing changes right now/.test(cR) && /Stop it any time/.test(cR), cR);
  check("D3 rotator: while the confirm is open nothing is enabled and nothing is written", (await rotState())?.enabled === false && realWrites() === wR);
  await shot(page, "avatared-rotator-confirm");
  await page.click("[data-rx=rot-confirm-no]"); check("D3 rotator: Cancel leaves it off", (await rotState())?.enabled === false && (await page.$("#rx-rot")) === null);
  await page.click("[data-rx=rot-start]"); await page.waitForSelector("[data-rx=rot-confirm-yes]"); const tStart = Date.now(); await page.click("[data-rx=rot-confirm-yes]"); await page.waitForSelector("#rx-rot[data-rx=rot-badge]");
  const rs = await rotState();
  check("D3 rotator: confirmed Start saves {enabled, user 10, outfits 1,2, 5 min, first change one interval from now} and writes NOTHING now", rs.enabled === true && rs.userId === 10 && rs.outfitIds.join() === "1,2" && rs.intervalMinutes === 5 && Math.abs(rs.lastRotatedAt - tStart) < 5000 && rs.lastOutfitId === null && realWrites() === wR, JSON.stringify(rs));
  check("D3 rotator: a visible running badge with a Stop button is on the page, and the tab shows Running", /Outfit rotator running/.test(await txt(page, "#rx-rot")) && (await page.$("#rx-rot [data-rx=rot-badge-stop]")) !== null && /Running/.test(await txt(page, "[data-rx=rot-status]")));
  await shot(page, "avatared-rotator-running");
  await page.click("#rx-rot [data-rx=rot-badge-stop]"); await settle(page, 500);
  check("D3 rotator: Stop on the badge turns it off (state, badge, tab status)", (await rotState())?.enabled === false && (await page.$("#rx-rot")) === null && /Stopped/.test(await txt(page, "[data-rx=rot-status]")));

  // D3b the timers: tab closed -> nothing; tab open and due -> exactly one outfit worn; Stop before it fires -> nothing
  await page.goto("about:blank");
  const seed = (extra = {}) => setRot({ enabled: true, userId: 10, outfitIds: [1, 2], intervalMinutes: 5, lastRotatedAt: Date.now() - 6 * 60_000, lastOutfitId: null, lastOutfitName: null, lastResult: null, claim: null, ...extra });
  const newTab = async () => { const p = await ctx.newPage(); p.on("pageerror", (e) => { if (/outfitrotator|outfitpergame|avatarwear|avatarstore|avatareditor|page-avatar|page-game/.test(e.stack || "")) errs.push(e.message); }); await setup(p); return p; };
  AV.assets = [asset(104, 11, "Shirt", "Keep Shirt")];
  const wClose = realWrites(); const seeded = Date.now() - 6 * 60_000; await seed({ lastRotatedAt: seeded });
  let rp = await newTab(); await rp.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await rp.waitForSelector("#rx-rot", { timeout: 15000 });
  check("D3b rotator: an overdue, running rotator shows its badge (timer armed) but does NOT wear the moment the page opens", realWrites() === wClose);
  await rp.close();
  console.log("  ... waiting 28 s with no Roblox tab open (the runner's longest wait is 25 s)"); await sleep(28_000);
  check("D3b rotator: the Roblox tab was CLOSED before the timer fired: nothing was worn, state untouched (it only runs while a Roblox tab is open)", realWrites() === wClose && (await rotState()).lastRotatedAt === seeded && (await rotState()).claim === null, JSON.stringify(await rotState()));
  rp = await newTab(); await rp.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await rp.waitForSelector("#rx-rot", { timeout: 15000 });
  const tOpen = Date.now(); while (realWrites() === wClose && Date.now() - tOpen < 45_000) await sleep(400);
  await sleep(2500);
  const rotW = writes.filter((w) => w.csrf).slice(wClose);
  check("D3b rotator: tab open + due: after the 20-25 s wait it wears the FIRST chosen outfit (1, Casual Day) with the exact four requests", rotW.map((w) => w.url).join() === "/v1/avatar/set-player-avatar-type,/v2/avatar/set-body-colors,/v2/avatar/set-wearing-assets,/v1/avatar/set-scales" && JSON.stringify(rotW[0].body) === JSON.stringify({ playerAvatarType: 1 }) && rotW[2].body.assets.map((a) => a.id).join() === "101,104,201" && Date.now() - tOpen >= 19_000, rotW.map((w) => w.url).join() + ` after ${Date.now() - tOpen} ms`);
  const afterRot = await rotState();
  check("D3b rotator: state records the result (worn, Casual Day, next in line = 2), claim released, interval restarted", afterRot.lastResult === "worn" && afterRot.lastOutfitId === 1 && afterRot.lastOutfitName === "Casual Day" && afterRot.claim === null && Date.now() - afterRot.lastRotatedAt < 60_000 && afterRot.enabled === true, JSON.stringify(afterRot));
  await settle(rp, 400); check("D3b rotator: the badge now reports the last outfit; exactly one rotation happened", /last: Casual Day/.test(await txt(rp, "#rx-rot")) && realWrites() === wClose + 4);
  await rp.close();
  // The account is switched while the tab stays open: Roblox now answers 11, the rotator belongs to 10 -> it stops itself and wears nothing
  await seed({ lastRotatedAt: Date.now() - 6 * 60_000, lastOutfitId: 1 }); const wSwitch = realWrites();
  // the tab loads as 10, then Roblox answers 11: the account was switched under the open tab. Switched by time (once the badge
  // is armed), not by call count: other features also ask who is signed in while the page loads
  rp = await newTab(); let switched = false;
  await rp.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, switched ? { id: 11, name: "someone-else" } : { id: 10, name: "me" }));
  await rp.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await rp.waitForSelector("#rx-rot", { timeout: 15000 });
  await settle(rp, 1500); switched = true;
  const tSwitch = Date.now(); while ((await rotState()).enabled && Date.now() - tSwitch < 45_000) await sleep(400);
  await settle(rp, 400);
  check("D3b rotator: a DIFFERENT account is signed in when the timer fires: the rotation switches itself off and wears nothing", (await rotState()).enabled === false && (await rotState()).claim === null && realWrites() === wSwitch && (await rp.$("#rx-rot")) === null, JSON.stringify(await rotState()));
  await rp.close();
  // Stop before the timer fires
  await seed({ lastOutfitId: 1, lastRotatedAt: Date.now() - 6 * 60_000 }); const wStop = realWrites();
  rp = await newTab(); await rp.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await rp.waitForSelector("#rx-rot [data-rx=rot-badge-stop]", { timeout: 15000 });
  await rp.click("#rx-rot [data-rx=rot-badge-stop]"); await settle(rp, 300);
  check("D3b rotator: Stop pressed on the badge before the timer fires: badge gone, state off", (await rotState()).enabled === false && (await rp.$("#rx-rot")) === null);
  await setRot({ ...(await rotState()), enabled: false, lastRotatedAt: Date.now() - 6 * 60_000 }); // still overdue, still stopped
  console.log("  ... waiting 28 s with the tab open and the rotator stopped"); await sleep(28_000);
  check("D3b rotator: after Stop nothing is ever worn, even with the tab open and the state overdue", realWrites() === wStop && (await rotState()).enabled === false);
  await rp.close(); await setRot(null);
  await setSettings({ "avatar.rotator": false });

  // D4 outfit per game: assign in the Studio, then the Play prompt on the (mocked) game page
  OUTFITS[6] = { id: 6, name: "Game Fit", playerAvatarType: "R15", assets: [asset(105, 8, "Hat", "Golden Crown"), asset(202, 8, "Hat", "Blue Fedora")], bodyColor3s: { ...HEX }, scale: { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 } }; PAGE1.push(6);
  const J = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x)); // chrome.storage returns keys in its own order
  await setGames(null);
  await open(page); await openPanel(page); await settle(page, 400); await tab(page, "games"); await page.waitForSelector("[data-rx=game-input]"); await settle(page, 300);
  check("D4 games: empty list at first; the game-outfit map in storage is empty", /No game outfits assigned/.test(await txt(page, "[data-pane=games]")) && (await gameMap()) === null);
  await page.fill("[data-rx=game-input]", "https://evil.example.com/games/123"); await page.click("[data-rx=game-add]");
  check("D4 games: a link that is not a Roblox game is refused", /not a Roblox game link/.test(await txt(page, "[data-rx=game-note]")) && (await page.$$("[data-game]")).length === 0);
  await page.fill("[data-rx=game-input]", "https://www.roblox.com/games/1818/Classic-Game"); await page.click("[data-rx=game-add]"); await page.waitForSelector("[data-game='1818']"); await settle(page, 400);
  check("D4 games: a game link adds a row named from multiget-place-details (one batched request)", /Classic Game/.test(await txt(page, "[data-game='1818']")) && reads.placeDetails.length >= 1 && reads.placeDetails.flat().includes(1818));
  check("D4 games: adding a row alone saves nothing (an assignment exists only once an outfit is picked)", (await gameMap()) === null);
  await page.selectOption("[data-game='1818'] [data-rx=game-default]", "6"); await settle(page, 300);
  await page.selectOption("[data-game='1818'] [data-rx=game-R6]", "1"); await settle(page, 300);
  check("D4 games: picking outfits saves {1818: {default: 6, R6: 1}} in this browser", J(await gameMap()) === J({ 1818: { default: 6, R6: 1 } }), J(await gameMap()));
  await page.fill("[data-rx=game-input]", "2020"); await page.click("[data-rx=game-add]"); await page.waitForSelector("[data-game='2020']"); await page.selectOption("[data-game='2020'] [data-rx=game-default]", "2"); await settle(page, 300);
  check("D4 games: a second game by place id", J(await gameMap()) === J({ 1818: { default: 6, R6: 1 }, 2020: { default: 2 } }), J(await gameMap()));
  await page.click("[data-game='2020'] [data-rx=game-remove]"); await settle(page, 500);
  check("D4 games: Remove clears that game only", J(await gameMap()) === J({ 1818: { default: 6, R6: 1 } }) && (await page.$("[data-game='2020']")) === null, JSON.stringify(await gameMap()));
  await shot(page, "avatared-games");
  await page.goto("about:blank");

  // D4b the prompt on the game page
  const GAME_HTML = (pid) => `<!doctype html><title>Game</title><body style="font:16px sans-serif"><meta name="user-data" data-userid="10"><div id="game-detail-meta-data" data-universe-id="777"></div><div id="game-details-play-button-container"><button class="btn-common-play-game-lg" id="play" onclick="window.__plays=(window.__plays||0)+1">Play</button></div><p>Game ${pid}</p></body>`;
  const gameTab = async () => { const p = await newTab(); await p.route(/^https:\/\/www\.roblox\.com\/games\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: GAME_HTML(new URL(r.request().url()).pathname.split("/")[2]) })); return p; };
  await setSettings({ "avatar.outfitPerGame": true });
  AV.playerAvatarType = 3; AV.assets = [asset(104, 11, "Shirt", "Keep Shirt")]; AV.bodyColor3s = { ...HEX }; AV.scales = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
  const plays = (p) => p.evaluate(() => window.__plays ?? 0);
  const leakMark = leaks.length;
  let gp = await gameTab(); await gp.goto("https://www.roblox.com/games/1818/Classic-Game", { waitUntil: "domcontentloaded" }); await settle(gp, 800);
  const wG = realWrites();
  await gp.click("#play"); await gp.waitForSelector("[data-rx=opg] [data-rx=opg-wear]"); await settle(gp, 400);
  const pr = await txt(gp, "[data-rx=opg]");
  check("D4b prompt: Play is HELD and asks 'Wear \"Game Fit\" for this game?' with what would change; the game did not start; nothing was written", /Wear "Game Fit" for this game\?/.test(pr) && /Take off \(1\): Keep Shirt/.test(pr) && /Put on \(2\): Golden Crown \(Hat\), Blue Fedora \(Hat\)/.test(pr) && (await plays(gp)) === 0 && realWrites() === wG, pr);
  check("D4b prompt: the avatar type was only looked up because an R6 slot exists (one game-start-info read for universe 777)", reads.gameStart.join() === "777");
  await shot(gp, "avatared-playprompt");
  await gp.click("[data-rx=opg-cancel]"); await gp.waitForSelector("[data-rx=opg]", { state: "detached", timeout: 3000 }); // the card fades out first
  check("D4b prompt: Cancel closes it; the game does NOT start; nothing written", (await plays(gp)) === 0 && (await gp.$("[data-rx=opg]")) === null && realWrites() === wG);
  await gp.click("#play"); await gp.waitForSelector("[data-rx=opg-skip]"); await gp.click("[data-rx=opg-skip]"); await settle(gp, 300);
  check("D4b prompt: 'Play without changing' starts the game (1 play) and writes nothing", (await plays(gp)) === 1 && realWrites() === wG);
  await gp.click("#play"); await gp.waitForSelector("[data-rx=opg-wear]"); await gp.click("[data-rx=opg-wear]"); await gp.waitForFunction(() => (window.__plays ?? 0) === 2, null, { timeout: 8000 }); await settle(gp, 300);
  const gw = writes.filter((w) => w.csrf).slice(wG);
  check("D4b prompt: 'Wear it and play' sends exactly the outfit's requests (colours, items, scales: avatar already R15), then the game starts", gw.map((w) => w.url).join() === "/v2/avatar/set-body-colors,/v2/avatar/set-wearing-assets,/v1/avatar/set-scales" && gw[1].body.assets.map((a) => a.id).join() === "105,202" && (await plays(gp)) === 2, gw.map((w) => w.url).join());
  await gp.click("#play"); await settle(gp, 800);
  check("D4b prompt: already wearing that outfit: no prompt, the game just starts", (await plays(gp)) === 3 && (await gp.$("[data-rx=opg]")) === null && realWrites() === wG + 3);
  gameType = "MorphToR6"; AV.assets = [asset(104, 11, "Shirt", "Keep Shirt")]; AV.playerAvatarType = 3;
  await gp.reload({ waitUntil: "domcontentloaded" }); await settle(gp, 800); await gp.click("#play"); await gp.waitForSelector("[data-rx=opg-wear]");
  check("D4b prompt: a game that forces R6 uses the R6 slot (outfit 1, Casual Day) instead of the default", /Wear "Casual Day" for this game\?/.test(await txt(gp, "[data-rx=opg]")) && (await plays(gp)) === 0, await txt(gp, "[data-rx=opg]")); gameType = "PlayerChoice";
  await gp.keyboard.press("Escape"); await gp.waitForSelector("[data-rx=opg]", { state: "detached", timeout: 3000 }); check("D4b prompt: Escape closes the prompt without starting the game", (await gp.$("[data-rx=opg]")) === null && (await plays(gp)) === 0);
  await gp.goto("https://www.roblox.com/games/999/Other-Game", { waitUntil: "domcontentloaded" }); await settle(gp, 800); const rdOther = reads.details.length; await gp.click("#play"); await settle(gp, 600);
  check("D4b prompt: a game with no assigned outfit starts at once, no prompt, no outfit read", (await plays(gp)) === 1 && (await gp.$("[data-rx=opg]")) === null && reads.details.length === rdOther);
  await setSettings({ "avatar.outfitPerGame": false });
  await gp.goto("https://www.roblox.com/games/1818/Classic-Game", { waitUntil: "domcontentloaded" }); await settle(gp, 800); await gp.click("#play"); await settle(gp, 500);
  check("D4b prompt: with the setting OFF the Play button is untouched (starts at once)", (await plays(gp)) === 1 && (await gp.$("[data-rx=opg]")) === null);
  await gp.close(); await setGames(null);
  leaks.splice(leakMark); // the other game-page bundles (servers, gameextras, ...) probe their own APIs on this mocked game page; not this feature's
  await setSettings({ "avatar.emotes": false, "avatar.rotator": false, "avatar.outfitPerGame": false, "avatar.accessoryCap": 20 });
  check("D: every state-changing request in phase D went to the whitelisted endpoints (the six + the v4 emote PATCH)", writes.every((w) => /^\/(v2\/avatar\/set-wearing-assets|v2\/avatar\/set-body-colors|v1\/avatar\/set-scales|v1\/avatar\/set-player-avatar-type|v3\/outfits\/create|v3\/outfits\/\d+|v4\/avatar)$/.test(w.url)));

  // ── Phase T: profile thumbnail camera + pose (RoGold-derived; GET /v4/avatar?selectionTypes=4, PATCH /v4/avatar UpdateThumbnailCustomizations) ──
  const thumbVal = (k) => page.$eval(`#rx-av [data-rx=thumb-${k}-value]`, (e) => e.value);
  const canvasData = () => page.$eval("#rx-av [data-rx=thumb-preview] canvas", (c) => ({ ...c.dataset }));
  const setRange = (k, v) => page.$eval(`#rx-av [data-rx=thumb-${k}]`, (e, v) => { e.value = String(v); e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, v);
  const wT0 = writes.length, tr0 = thumbReads;
  await page.bringToFront(); // phase D opened other tabs: a background tab is document.hidden, and the viewer only draws while visible
  await open(page); await openPanel(page); await settle(page, 400);
  check("T: the thumbnail settings are not read before the Thumbnail tab opens", thumbReads === tr0);
  await tab(page, "thumb"); await page.waitForSelector("#rx-av [data-rx=thumb-changes]"); await page.waitForSelector("#rx-av [data-rx=thumb-now] img", { timeout: 8000 });
  check("T read: one GET of the thumbnail settings, current full-body thumbnail shown", thumbReads === tr0 + 1 && userThumbReads >= 1);
  check("T read: full body is custom on Roblox (fov 25, rotation 10, pose Dance from the equipped emotes)", /Custom on Roblox now/.test(await txt(page, "#rx-av [data-rx=thumb-saved]")) && await page.isChecked("#rx-av [data-rx=thumb-custom]") && await thumbVal("fieldOfView") === "25" && await thumbVal("yaw") === "10" && await page.$eval("#rx-av [data-rx=thumb-pose]", (e) => e.value === "902" && /Dance/.test(e.selectedOptions[0].textContent)));
  check("T default = preview only: no Apply / Reset, a hint says how to turn it on", (await page.$$("#rx-av [data-rx=thumb-apply], #rx-av [data-rx=thumb-reset]")).length === 0 && (await page.$("#rx-av [data-rx=thumb-preview-only]")) !== null);
  await page.waitForSelector("#rx-av [data-rx=thumb-preview] canvas[data-fov]", { timeout: 20000 });
  let cd = await canvasData();
  check("T preview: the 3D camera uses the saved full-body camera (fov 25, rotation 10, body framing)", cd.fov === "25" && cd.camYaw === "10" && cd.framing === "body", JSON.stringify(cd));
  await setRange("fieldOfView", 40); await settle(page, 300); cd = await canvasData();
  check("T preview: moving the field-of-view slider re-aims the preview at once and lists the draft change, nothing sent", cd.fov === "40" && /Full body field of view: 25° to 40°/.test(await txt(page, "#rx-av [data-rx=thumb-changes]")) && writes.length === wT0);
  await page.fill("#rx-av [data-rx=thumb-fieldOfView-value]", "99"); await page.press("#rx-av [data-rx=thumb-fieldOfView-value]", "Tab"); await settle(page, 200);
  check("T clamp: a typed 99 becomes the 45° maximum", await thumbVal("fieldOfView") === "45");
  await page.click("#rx-av [data-rx=thumb-kind-headshot]"); await settle(page, 300);
  check("T headshot: Roblox's default now, controls off until Custom is ticked", /default now/.test(await txt(page, "#rx-av [data-rx=thumb-saved]")) && !(await page.isChecked("#rx-av [data-rx=thumb-custom]")) && await page.$eval("#rx-av [data-rx=thumb-distanceScale]", (e) => e.disabled));
  await page.check("#rx-av [data-rx=thumb-custom]"); await settle(page, 200);
  await setRange("distanceScale", 2); await settle(page, 300); cd = await canvasData();
  check("T headshot: distance slider drives the preview (headshot framing, 2x)", cd.framing === "headshot" && cd.camDist === "2", JSON.stringify(cd));
  check("T: still nothing written in preview-only mode", writes.length === wT0);
  await page.screenshot({ path: path.join(OUT, "avatared-thumbnail.png") });

  await setSettings({ "avatar.thumbnailCamera": true });
  await open(page); await openPanel(page); await settle(page, 300); await tab(page, "thumb"); await page.waitForSelector("#rx-av [data-rx=thumb-apply]");
  await setRange("fieldOfView", 40); await settle(page, 200);
  await page.click("#rx-av [data-rx=thumb-apply]"); await page.waitForSelector("#rx-confirm");
  const cT = await txt(page, "#rx-confirm");
  check("T apply: the confirm dialog lists the exact change and the one request", /Full body field of view: 25° to 40°/.test(cT) && /PATCH \/v4\/avatar/.test(cT) && writes.length === wT0, cT);
  await page.click("#rx-confirm .rx-cf-no"); await page.waitForSelector("#rx-confirm-bg", { state: "detached", timeout: 3000 });
  check("T apply: Cancel sends nothing", writes.length === wT0);
  await page.click("#rx-av [data-rx=thumb-apply]"); await page.waitForSelector("#rx-confirm"); await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => /done/.test(document.querySelector("#rx-av [data-rx=thumb-result]")?.textContent ?? ""), null, { timeout: 8000 }).catch(() => {});
  const tw = lastWrites(1)[0];
  check("T apply: exactly one PATCH /v4/avatar with only the full-body model (fov 40, rotation 10, pose 902, distance 1)", tw?.method === "PATCH" && tw.url === "/v4/avatar" && JSON.stringify(tw.body) === JSON.stringify({ updateTypes: ["UpdateThumbnailCustomizations"], avatarDefinition: { updateAvatarConfig: { thumbnailCustomizationModels: [{ thumbnailType: 2, emoteAssetId: 902, camera: { fieldOfViewDeg: 40, yRotDeg: 10, distanceScale: 1 } }] } } }), JSON.stringify(tw?.body));
  check("T apply: re-read afterwards, no draft changes left", /No changes yet/.test(await txt(page, "#rx-av [data-rx=thumb-changes]")) && THUMBS.find((t) => t.thumbnailType === 2)?.camera.fieldOfViewDeg === 40);
  const wTR = realWrites();
  await page.click("#rx-av [data-rx=thumb-reset]"); await page.waitForSelector("#rx-confirm");
  check("T reset: confirm says both go back to Roblox's default", /Full body: back to Roblox's default/.test(await txt(page, "#rx-confirm")) && /Headshot: back to Roblox's default/.test(await txt(page, "#rx-confirm")));
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => /Roblox's default now/.test(document.querySelector("#rx-av [data-rx=thumb-saved]")?.textContent ?? ""), null, { timeout: 8000 }).catch(() => {});
  const trw = lastWrites(1)[0];
  const def = (t) => ({ thumbnailType: t, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: -1 } });
  check("T reset: one PATCH with Roblox's defaults for both thumbnails (emote 0, distance -1)", realWrites() === wTR + 1 && JSON.stringify(trw.body.avatarDefinition.updateAvatarConfig.thumbnailCustomizationModels) === JSON.stringify([def(2), def(1)]) && THUMBS.length === 0, JSON.stringify(trw?.body));
  await setSettings({ "avatar.thumbnailCamera": false });

  // ── Phase C: logged out ────────────────────────────────────────────────────
  AV.__fail = true; const wbefore = writes.length;
  await open(page); await page.click("[data-rx=studio-tab]"); await page.waitForSelector("#rx-av .rx-err", { timeout: 8000 });
  check("C: a failing avatar API shows a clear message instead of a broken panel", /Could not load your avatar/.test(await txt(page, "#rx-av .rx-panel")));
  check("C: nothing written while failing", writes.length === wbefore);
  AV.__fail = false;
  // master switch off -> no launcher
  await setSettings({ "avatar.tools": false }); await page.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await settle(page, 1200);
  check("master setting off: no launcher on the page", (await page.$$("#rx-av, [data-rx=studio-tab]")).length === 0);
  const ownLeaks = leaks.filter((u) => !/user-profile-api\/v1\/user\/profiles\/get-profiles/.test(u)); // that one is plus.ts (another bundle) probing Plus status on this page
  check("every Roblox request outside www was stubbed (nothing left the sandbox; plus.ts' own profile probe ignored)", ownLeaks.length === 0, ownLeaks.join(" "));
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
