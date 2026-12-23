// MOCK ONLY: /my/avatar needs a login, so the page (markup copied from docs/port/specs/live-selectors.md) and every avatar API are stubbed.
// Phase A: default settings = read-only: summary, outfits (batched thumbs, details 10 at a time, diff), owned-item search (one page per click, auto cap).
// Phase B: all four state-changing settings ON: every action must send nothing before Confirm, and the exact payloads after it.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-avatareditor.mjs   (about 4 minutes; SHOTS=<dir> for screenshots)
// Phase C: logged-out / failing avatar API shows a message. Anything not stubbed is aborted and fails the run (nothing reaches Roblox).
// Phase D (RoGold-derived additions, settings avatar.emotes / avatar.rotator / avatar.outfitPerGame): into the plan by button, layered order, emote slots,
// outfit rotator (timers: ~2 minutes of real waiting), outfit per game on a mocked game page. Every state-changing action: nothing before Confirm, exact payload after.
import { launchTempContext } from "./temp-profile.mjs";
import { press } from "./fixtures/profile.mjs";
import { answer, closeWelcome, steps, until } from "./discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs";
import { makeAvatarFixture } from "./fixtures/avatar3d/fixture.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const FX = makeAvatarFixture(); // synthetic but realistic 3D-thumbnail fixture (OBJ/MTL/textures) for the live preview
// swiftshader gives headless Chromium a WebGL context so the live 3D preview actually draws (same as e2e-view3d.mjs)
const ctx = await launchTempContext("rx-av-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 1600 /* the lists draw only the rows in view */ },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
ctx.setDefaultTimeout(15_000); ctx.setDefaultNavigationTimeout(30_000);
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const step = steps(check, () => ctx.pages().at(-1)); // a step that stops is one FAIL, and the next one starts
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker", { timeout: 60_000 });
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

const PAGE_HTML = `<!doctype html><title>Avatar</title><meta name="user-data" data-userid="10" data-name="me"><body style="font:16px sans-serif">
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
// The ROXTRA tab sits in Roblox's own tab row; its panel opens in the page flow under that row, in an open shadow root on a --test build.
const body = (page) => page.locator("#rx-av .rx").first(), box = (page) => page.locator("#rx-av");
const btn = (page, name) => box(page).getByRole("button", { name, exact: true });
const ask = (page) => page.getByRole("alertdialog");
const open = async (page) => { await page.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#horizontal-tabs [data-rx=studio-tab]", { timeout: 15000 }); };
const openPanel = async (page) => { await page.click("[data-rx=studio-tab]"); await box(page).locator(".cost b").first().waitFor({ timeout: 15000 }); };
const settle = (page, ms = 700) => page.waitForTimeout(ms);
const tab = async (page, name) => { await press(box(page).getByRole("tab", { name, exact: true })); await settle(page, 450); }; // the old pane has slid out
const txt = async (at) => (await at.innerText()).replace(/\s+/g, " ");
const seen = (page, re, ms = 8000) => body(page).filter({ hasText: re }).waitFor({ timeout: ms }).then(() => true, () => false);
const said = (page, re) => box(page).locator(".say").filter({ hasText: re }).waitFor({ timeout: 8000 }).then(() => true, () => false);
/** One of the kit's lists: press it, then the choice. */
const pick = async (page, label, choice, at = box(page)) => { await press(at.locator(`button[aria-haspopup=listbox][aria-label^="${label}: "]`)); await press(page.getByRole("option").filter({ has: page.locator(".k-tx", { hasText: new RegExp(`^${choice}$`) }) })); await settle(page, 250); };
const J = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x)); // keys in one order: storage and requests have their own
const lastWrites = (n) => writes.filter((w) => w.csrf).slice(-n);
const realWrites = () => writes.filter((w) => w.csrf).length;

try {
  await closeWelcome(ctx);
  await setSettings({ "avatar.studio": false }); // the full editor covers Roblox's page and hides the tab row (e2e of its own: test/avatar-editor)
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { if (!/rbxcdn\.com/.test(e.stack || "")) errs.push(e.message); });
  await setup(page);
  const preview = box(page).locator("[data-rx=preview] canvas[data-frames]"), clip = () => page.evaluate(() => navigator.clipboard.readText());
  let rows, row, rowBtn, meta, wearBtns, find, items, itemBtn, q, by, item, type, fit1, off, added, toPlan, beforePlan, p4, field, review, radio, alerts,
    sleep, rotState, setRot, gameMap, setGames, resetAvatar, shot, badge, badgeStop, seed, newTab, rp, wSwitch, plays, leakMark, gp, prompt, inPrompt, held,
    gone, wG, gw, ownLeaks;

  // ── Phase A: defaults (read-only) ─────────────────────────────────────────
  await step("Phase A: defaults (read-only)", async () => {
  await open(page);
  check("A: the studio module is not fetched before the pointer reaches the ROXTRA tab", !extFiles.some((u) => /avatar-(panel|pane-|preview|mount)/.test(u)), extFiles.join());
  check("A: nothing is requested before the button is clicked", thumbReads === 0 && userThumbReads === 0 && reads.avatar === 0 && reads.catalog === 0 && reads.outfitLists === 0 && reads.render.length === 0 && writes.length === 0);
  check("A: native editor card is untouched (no Roxtra price added)", (await page.$$eval(".item-card-container", (e) => e.map((x) => x.innerText.trim()))).join("|") === "Native Card");
  await openPanel(page); await seen(page, /Value of your/); await settle(page, 900);
  const sum = await txt(body(page));
  check("A summary: R15, 6 items", /R15 · 6 items/.test(sum), sum.slice(0, 300));
  check("A summary: outfit cost = 100 + 50 + 0 + 5000 (cheapest listing, not list price 10) + 200 = R$ 5,350", /R\$ 5,350/.test(await txt(box(page).locator(".cost b").first())), sum.slice(0, 300));
  check("A summary: Limited value uses RAP 4800 (1 limited)", /Value of your Limited: R\$ 4,800/.test(sum), sum.slice(0, 400));
  check("A summary: RAP was asked only for the limited item", reads.resale.join() === "105", reads.resale.join());
  check("A summary: groups, off-sale count, colours, scales", /Accessories \(4\)/.test(sum) && /Layered clothing \(1\)/.test(sum) && /Clothing \(1\)/.test(sum) && /1 off sale/.test(sum) && /height 100% · width 90% · head 100% · depth 90%/.test(sum), sum.slice(0, 600));
  const tiles = (await box(page).locator(".group .tile").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim());
  check("A summary: tiles show prices (Limited tile = cheapest listing 5,000, off-sale shirt = Off sale, free cape = Free)", tiles.sort().join("|") === ["Cool Cap R$ 100", "Round Glasses R$ 50", "Free Cape Free", "Golden Crown Limited · R$ 5,000", "Old Shirt Off sale", "Layered Tee R$ 200"].sort().join("|"), tiles.join("|"));
  check("A summary: 6 body colour swatches with hex", await box(page).locator("[data-color]").count() === 6 && /#1B2A35/.test((await box(page).locator("[data-color]").allInnerTexts()).join()));
  check("A: only the read-only tabs exist (three + Thumbnail), and the UGC Tester button", (await box(page).getByRole("tab").allInnerTexts()).join() === "My avatar,Outfits,Owned items,Thumbnail" && await btn(page, "UGC Tester").count() === 1);
  const lay = await page.evaluate(() => {
    const root = document.getElementById("rx-av"), tabs = document.getElementById("horizontal-tabs"), chat = document.getElementById("chat-container").getBoundingClientRect();
    const fixed = [...document.querySelectorAll("[id^=rx-], [class*=rx-]")].filter((e) => ["fixed", "sticky"].includes(getComputedStyle(e).position) && e.checkVisibility() && e.offsetHeight);
    const r = root.getBoundingClientRect();
    return { after: tabs.nextElementSibling === root, pos: getComputedStyle(root).position, fixed: fixed.map((e) => e.id || e.className), overChat: r.right > chat.left && r.left < chat.right && r.bottom > chat.top && r.top < chat.bottom && getComputedStyle(root).position === "fixed",
      tabInRow: !!document.querySelector("#horizontal-tabs ul > li.rx-studio-tab [data-rx=studio-tab], #horizontal-tabs ul > li.rx-studio-tab[data-rx=studio-tab]"), expanded: document.querySelector("[data-rx=studio-tab]").getAttribute("aria-expanded") };
  });
  check("A layout: the ROXTRA tab sits in Roblox's tab row and the studio opens in the page flow right under it (no fixed layer, nothing over the chat)", lay.tabInRow && lay.after && lay.pos === "static" && !lay.fixed.length && !lay.overChat && lay.expanded === "true", JSON.stringify(lay));
  check("A: native editor was not redrawn", (await page.evaluate(() => window.__redraws ?? 0)) === 0);
  await page.screenshot({ path: path.join(OUT, "avatared-summary.png") });
  });

  // ── Avatar Studio: live 3D preview + copy tools + shareable look code (read-only) ──
  await step("Avatar Studio: live 3D preview + copy tools + shareable look code (rea", async () => {
  await preview.waitFor({ timeout: 20000 });
  check("A studio: 'Preview only' is always shown", /Preview only/.test(await txt(box(page).locator("[data-rx=preview]"))));
  check("A studio: current avatar rendered once via the 3D route (one definition, 2 polls, no writes; CSRF token reused from the shared session)", distinctRenders() === 1 && reads.render.length === 2 && writes.length === 0, `defs=${distinctRenders()} posts=${reads.render.length} csrf=${renderCsrf}`);
  const rb0 = JSON.parse(reads.render[0]);
  check("A studio: render body = 3d config, the 6 worn items, hex body colours", rb0.thumbnailConfig.thumbnailType === "3d" && rb0.avatarDefinition.assets.map((a) => a.id).sort((a, b) => a - b).join() === "101,102,103,104,105,106" && rb0.avatarDefinition.bodyColors.headColor === "#F8F8F8", JSON.stringify(rb0.avatarDefinition.bodyColors));
  check("A studio: canvas drew the fixture's triangles", (await preview.evaluate((c) => Number(c.dataset.tris))) === FX.tris);
  await page.screenshot({ path: path.join(OUT, "avatared-studio-preview.png") });
  await press(btn(page, "Copy IDs")); await settle(page, 200);
  check("A studio: Copy asset ids = the worn ids", (await clip()) === "101, 102, 103, 104, 105, 106", await clip());
  await press(btn(page, "Copy list")); await settle(page, 200);
  check("A studio: Copy item list has names and ids", /Cool Cap \(Hat\) #101/.test(await clip()), await clip());
  await press(btn(page, "Copy look code")); await settle(page, 200);
  check("A studio: a look code is offered for the current look", (await clip()).startsWith("RXA1~"));
  const code = box(page).getByLabel("Look at a look code");
  await code.fill("not-a-code"); await press(btn(page, "Show it")); await settle(page, 300);
  check("A studio: a bad look code is refused, no import banner", /not a ROXTRA look code/i.test((await box(page).getByRole("alert").allInnerTexts()).join()) && !/look from the code/.test(await txt(body(page))));
  const importCode = "RXA1~" + Buffer.from(JSON.stringify({ v: 1, t: 0, a: [[201, 8], [202, 8]], c: null, s: null })).toString("base64url");
  const wBeforeImport = writes.length;
  await code.fill(importCode); await press(btn(page, "Show it"));
  await seen(page, /This is the look from the code/); await settle(page, 1600);
  check("A studio: importing a look code PREVIEWS it (banner, 2 items, ids) and writes NOTHING", /You don't wear it/.test(await txt(body(page))) && /2 items/.test(await txt(body(page))) && (await box(page).locator(".group .tile").evaluateAll((e) => e.map((x) => x.dataset.id))).join() === "201,202" && writes.length === wBeforeImport);
  check("A studio: importing a different look built a 2nd render definition", distinctRenders() === 2, `defs=${distinctRenders()}`);
  await press(btn(page, "Back to my avatar")); await settle(page, 1400);
  check("A studio: 'Back to my avatar' returns from cache (no 3rd render definition)", distinctRenders() === 2 && /6 items/.test(await txt(body(page))), `defs=${distinctRenders()}`);

  rows = box(page).locator("[data-outfit]"), row = (id) => box(page).locator(`[data-outfit='${id}']`), rowBtn = (id, name) => row(id).getByRole("button", { name, exact: true }), meta = (id) => txt(row(id).locator("[data-rx=outfit-meta]"));
  wearBtns = (name) => rows.getByRole("button", { name, exact: true }).count(), find = box(page).getByRole("searchbox", { name: "Search outfits" });
  await tab(page, "Outfits"); await rows.first().waitFor(); await settle(page);
  check("A outfits: 3 listed, one batched thumbnail request", await rows.count() === 3 && reads.outfitThumbs.length === 1 && [...reads.outfitThumbs[0]].sort().join() === "1,2,3", JSON.stringify(reads.outfitThumbs));
  check("A outfits: no details fetched yet", reads.details.length === 0 && /not loaded yet/.test(await meta(1)));
  check("A outfits: no Wear / Replace / Save buttons with the settings off", await wearBtns("Wear") === 0 && await wearBtns("Replace") === 0 && await btn(page, "Save as outfit").count() === 0);
  await find.fill("fancy"); await settle(page, 400);
  check("A outfits: search filters by name without any request", await rows.count() === 1 && reads.details.length === 0);
  await find.fill(""); await settle(page, 400);
  await press(btn(page, "Load items and costs")); await settle(page, 900);
  check("A outfits: details for exactly the 3 outfits, one catalog batch more", [...reads.details].sort().join() === "1,2,3");
  const o1 = await meta(1), o2 = await meta(2), o3 = await meta(3);
  check("A outfits: item count + cost + type per outfit (1: 3 items R$ 180 R6; 2: 6 items R$ 5,350; 3: 2 items R$ 5,060)", /3 items · R\$ 180\+? · R6/.test(o1) && /6 items · R\$ 5,350\+? · R15/.test(o2) && /2 items · R\$ 5,060 · R15/.test(o3), [o1, o2, o3].join(" || "));
  check("A outfits: diff chips: 1 differs, 2 'same as your avatar now'", /to put on/.test(o1) && /R15 to R6/.test(o1) && /same as your avatar now/.test(o2), o1 + " || " + o2);
  await press(rowBtn(1, "What would change")); const win = page.getByRole("dialog", { name: "Casual Day" }); await win.getByText(/Take off/).waitFor(); await settle(page, 300);
  const d1 = await txt(win);
  check("A outfits: 'what would change' lists exact items, type, colour, scale", /Take off \(4\): .*Round Glasses.*Free Cape.*Golden Crown.*Layered Tee/.test(d1) && /Put on \(1\): Red Fedora/.test(d1) && /Avatar type: R15 to R6/.test(d1) && /Head #F8F8F8 to #FF0000/.test(d1) && /height 1 to 0.95/.test(d1), d1);
  await page.screenshot({ path: path.join(OUT, "avatared-outfits.png") });
  await page.keyboard.press("Escape"); await win.waitFor({ state: "detached" });
  await press(btn(page, "Load more")); await settle(page, 600);
  check("A outfits: Load more adds page 2 (4 outfits), second list request only after the click", await rows.count() === 4 && reads.outfitLists === 2);

  items = box(page).locator("[data-item]"), itemBtn = (id, name) => box(page).locator(`[data-item='${id}']`).getByRole("button", { name, exact: true }), q = box(page).getByRole("searchbox", { name: "Name or ID" }), by = box(page).getByRole("searchbox", { name: "Creator" });
  item = (id) => box(page).locator(`[data-item='${id}']`).waitFor({ timeout: 10000 });
  type = async (field, text) => { await field.fill(text); await settle(page, 350); };
  await tab(page, "Owned items");
  check("A items: nothing loaded until a category is picked", reads.inventory.length === 0);
  await pick(page, "Kind", "Hat"); await settle(page, 800);
  check("A items: category click = one page (limit 50)", reads.inventory.length === 1 && reads.inventory[0].limit === "50" && await items.count() === 2);
  await type(q, "fedora");
  check("A items: name filter", (await items.evaluateAll((e) => e.map((x) => x.dataset.item))).join() === "201,202");
  await type(by, "bob");
  check("A items: creator filter (Bob owns 202 only among fedoras? 201 is Bob too)", await items.count() === 2);
  await type(by, "zed"); check("A items: creator filter leaves out the others", await items.count() === 0);
  await type(by, ""); await type(q, "");
  await press(btn(page, "Load more")); await settle(page, 600);
  check("A items: Load more fetches the 2nd page only on click", reads.inventory.length === 2 && await items.count() === 3);
  await type(q, "zzz-no-match");
  await pick(page, "Kind", "Face Accessory"); await settle(page, 1200);
  const n42 = reads.inventory.filter((r) => r.type === 42).length;
  check("A items: search with no hit auto-loads at most 2 pages (category 42 has 3)", n42 === 2, String(n42));
  await type(q, "");
  check("A items: 'Load more' offered for the 3rd page, and it loads it only on click", await btn(page, "Load more").count() === 1 && reads.inventory.filter((r) => r.type === 42).length === 2);
  await press(btn(page, "Load more")); await settle(page, 600);
  check("A items: 3rd page after the click (5 items, no more button)", reads.inventory.filter((r) => r.type === 42).length === 3 && await items.count() === 5 && await btn(page, "Load more").count() === 0);
  await page.screenshot({ path: path.join(OUT, "avatared-items.png") });
  check("A items: no 'Wear plan' buttons with the setting off", await items.getByRole("button", { name: /plan/ }).count() === 0);
  check("A: ZERO state-changing requests in the read-only phase", writes.length === 0, JSON.stringify(writes));
  });

  // ── Phase B: all state-changing settings ON ────────────────────────────────
  await step("Phase B: all state-changing settings ON", async () => {
  await setSettings({ "avatar.wearOutfit": true, "avatar.multiEquip": true, "avatar.saveOutfit": true, "avatar.bodyAdvanced": true });
  await open(page); await openPanel(page); await settle(page, 700);
  check("B: extra tabs Wear plan, Roller and Body exist", (await box(page).getByRole("tab").allInnerTexts()).join() === "My avatar,Outfits,Owned items,Wear plan,Outfit roller,Body,Thumbnail");
  await tab(page, "Outfits"); await rows.first().waitFor(); await settle(page, 300);
  check("B: Wear / Replace / Save buttons present", await wearBtns("Wear") === 3 && await wearBtns("Replace") === 3 && await btn(page, "Save as outfit").count() === 1);
  });

  // a button whose avatar read fails must say so (guards: a dead button with no message)
  await step("a button whose avatar read fails must say so (guards: a dead button wi", async () => {
  AV.__fail = true; await press(rowBtn(1, "Wear"));
  check("B: Wear with a failing avatar API shows why, no confirm card", await said(page, /Your avatar couldn't be read/) && await ask(page).count() === 0);
  AV.__fail = false;
  });

  // B1 wear outfit 1: cancel, then confirm
  await step("B1 wear outfit 1: cancel, then confirm", async () => {
  await press(rowBtn(1, "Wear")); await ask(page).waitFor();
  const c1 = await txt(ask(page));
  check("B1 wear: confirm card lists the exact changes; nothing sent yet", /Wear "Casual Day"\?/.test(c1) && /Take off \(4\)/.test(c1) && /Put on \(1\): Red Fedora/.test(c1) && /R15 to R6/.test(c1) && /height 1 to 0.95/.test(c1) && /Head #F8F8F8 to #FF0000/.test(c1) && writes.length === 0, c1);
  check("B1 wear: the read error is gone once the read works", (await txt(box(page).locator(".say"))).trim() === "");
  await page.screenshot({ path: path.join(OUT, "avatared-confirm-wear.png") });
  await answer(ask(page), "Cancel");
  check("B1 wear: Cancel sends nothing and closes the card", writes.length === 0 && await ask(page).count() === 0);
  await press(rowBtn(1, "Wear")); await ask(page).waitFor();
  check("B1 wear: still nothing sent while the card is open", writes.length === 0);
  await answer(ask(page), "Wear it"); await said(page, /You wear "Casual Day"/); await settle(page, 900);
  const w1 = writes.filter((w) => w.csrf);
  check("B1 wear: exact requests in order (type, colours, items, scales)", w1.map((w) => w.url).join() === "/v1/avatar/set-player-avatar-type,/v2/avatar/set-body-colors,/v2/avatar/set-wearing-assets,/v1/avatar/set-scales", w1.map((w) => w.url).join());
  check("B1 wear: type payload is the documented integer", J(w1[0]?.body) === J({ playerAvatarType: 1 }));
  check("B1 wear: colours payload", J(w1[1]?.body) === J({ ...HEX, headColor3: "#FF0000" }), J(w1[1]?.body));
  fit1 = [101, 104, 201].map((id) => ({ id, assetType: id === 104 ? { id: 11, name: "Shirt" } : { id: 8, name: "Hat" }, currentVersionId: id * 10 }));
  check("B1 wear: items payload = the outfit's three items with type + version id", J(w1[2]?.body) === J({ assets: fit1 }), J(w1[2]?.body));
  check("B1 wear: scales payload has all six keys", J(w1[3]?.body) === J({ height: 0.95, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 }), J(w1[3]?.body));
  check("B1 wear: every write carried the CSRF token, native editor redrawn once", writes.every((w) => w.csrf) && (await page.evaluate(() => window.__redraws ?? 0)) === 1);
  await tab(page, "My avatar"); await settle(page, 600);
  check("B1 wear: summary refreshed to the new avatar (R6, 3 items)", /R6 · 3 items/.test(await txt(body(page))));
  });

  // B2 save as new outfit
  await step("B2 save as new outfit", async () => {
  const before2 = realWrites(), saveName = box(page).getByLabel("Save what you wear as");
  await tab(page, "Outfits"); await rows.first().waitFor();
  await saveName.fill("   "); await press(btn(page, "Save as outfit")); await settle(page, 300);
  check("B2 save: empty name is refused with a message and no card", await ask(page).count() === 0 && /name/i.test((await box(page).getByRole("alert").allInnerTexts()).join()) && realWrites() === before2);
  await saveName.fill("Roxtra Test"); await press(btn(page, "Save as outfit")); await ask(page).waitFor();
  const c2 = await txt(ask(page));
  check("B2 save: card names the outfit and its items, nothing sent", /Roxtra Test/.test(c2) && /3 items: Cool Cap, Old Shirt, Red Fedora/.test(c2) && realWrites() === before2, c2);
  await answer(ask(page), "Save as outfit"); await said(page, /Saved "Roxtra Test"/); await settle(page, 800);
  const cr = lastWrites(1)[0];
  check("B2 save: exact create payload", realWrites() === before2 + 1 && cr.method === "POST" && cr.url === "/v3/outfits/create" && J(cr.body) === J({ name: "Roxtra Test", bodyColor3s: { ...HEX, headColor3: "#FF0000" }, assets: fit1, scale: { height: 0.95, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 }, playerAvatarType: "R6", outfitType: 1 }), J(cr.body));
  check("B2 save: outfit list reloaded and shows the new outfit", await row(5).waitFor({ timeout: 5000 }).then(() => true, () => false));
  });

  // B3 replace outfit 3 with current look (after more-load the list may need the button)
  await step("B3 replace outfit 3 with current look (after more-load the list may ne", async () => {
  const before3 = realWrites();
  await press(rowBtn(3, "Replace")); await ask(page).waitFor();
  const c3 = await txt(ask(page));
  check("B3 replace: card says old contents are lost, lists added/removed, nothing sent", /Replace "Fancy"\?/.test(c3) && /Gone from the outfit \(2\): Golden Crown/.test(c3) && /Added to the outfit \(3\)/.test(c3) && /What was saved in this outfit is gone/.test(c3) && realWrites() === before3, c3);
  await page.screenshot({ path: path.join(OUT, "avatared-confirm-replace.png") });
  await answer(ask(page), "Replace"); await said(page, /"Fancy" is now what you wear/); await settle(page, 600);
  const ow = lastWrites(1)[0];
  check("B3 replace: PATCH /v3/outfits/3 keeps the name, sends the current avatar", realWrites() === before3 + 1 && ow.method === "PATCH" && ow.url === "/v3/outfits/3" && ow.body.name === "Fancy" && ow.body.assets.map((a) => a.id).join() === "101,104,201" && ow.body.playerAvatarType === "R6" && ow.body.outfitType === 1, JSON.stringify(ow));
  });

  // B4 wear plan: put the avatar into a known state first through the mock, then plan
  await step("B4 wear plan: put the avatar into a known state first through the mock", async () => {
  AV.playerAvatarType = 3; AV.assets = [asset(102, 42, "Face Accessory", "Round Glasses"), asset(103, 46, "Back Accessory", "Free Cape"), asset(104, 11, "Shirt", "Old Shirt")];
  off = (name) => box(page).getByRole("checkbox", { name: `Take off ${name}`, exact: true }), added = box(page).locator("section.group", { has: page.getByRole("heading", { name: "To put on" }) }).locator("[data-asset]");
  toPlan = async (id) => { await item(id); await press(itemBtn(id, "Add to plan")); await settle(page, 200); };
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "Owned items");
  await pick(page, "Kind", "Waist Accessory"); await toPlan(401); await toPlan(402);
  await pick(page, "Kind", "Hair Accessory"); await toPlan(501);
  await tab(page, "Wear plan"); await preview.waitFor({ timeout: 20000 }); await settle(page, 900);
  beforePlan = realWrites(), p4 = await txt(body(page));
  check("B4 plan: counts against the configurable cap (default 20), two Waist accessories flagged beyond the editor's per-type rule", /Accessories 5 of 20/.test(p4) && /2 × Waist Accessory: Roblox's editor allows 1/.test(p4), p4);
  });
  // live 3D draft preview: SIX rapid edits must collapse (debounce) to far fewer renders than edits, never one render per edit
  await step("live 3D draft preview: SIX rapid edits must collapse (debounce) to far", async () => {
  const rBefore = distinctRenders();
  for (const n of ["Round Glasses", "Free Cape", "Round Glasses", "Free Cape", "Round Glasses", "Free Cape"]) await off(n).click();
  await settle(page, 1800);
  check("B4 plan: a live draft preview exists and 6 rapid edits coalesce to <=2 renders (debounced, never one-per-edit)", await preview.count() > 0 && distinctRenders() - rBefore <= 2, `renders +${distinctRenders() - rBefore} for 6 edits`);
  });
  // 6 toggles (102,103 x3 each) leaves both removed; restore them so the review below sees 102,103,104 worn
  await step("6 toggles (102,103 x3 each) leaves both removed; restore them so the r", async () => {
  for (const n of ["Round Glasses", "Free Cape"]) if (await off(n).getAttribute("aria-checked") === "true") await off(n).click();
  await settle(page, 400);
  await press(off("Old Shirt")); await settle(page, 200);
  await page.screenshot({ path: path.join(OUT, "avatared-plan.png") });
  await press(btn(page, "Review and wear")); await ask(page).waitFor();
  const c4 = await txt(ask(page));
  check("B4 plan: confirm lists take off Old Shirt, put on 3 items, totals, beyond-editor note; nothing sent", /Take off \(1\): Old Shirt/.test(c4) && /Put on \(3\): /.test(c4) && /Waist Belt/.test(c4) && /Waist Chain/.test(c4) && /Hair A/.test(c4) && /You then wear 5 items/.test(c4) && /2 × Waist Accessory: Roblox's editor allows 1/.test(c4) && realWrites() === beforePlan, c4);
  await answer(ask(page), "Wear these 5 items"); await said(page, /Your avatar is changed/); await settle(page, 600);
  const pw = lastWrites(1)[0];
  const ids = pw.body.assets.map((a) => a.id).sort((a, b) => a - b);
  check("B4 plan: ONE set-wearing-assets with the complete list (102,103,401,402,501), shirt gone", pw.url === "/v2/avatar/set-wearing-assets" && ids.join() === "102,103,401,402,501" && realWrites() === beforePlan + 1, JSON.stringify(pw.body));
  check("B4 plan: hair got the required layer order 13, version 1; others have no meta", pw.body.assets.find((a) => a.id === 501)?.meta?.order === 13 && pw.body.assets.find((a) => a.id === 501)?.meta?.version === 1 && !pw.body.assets.find((a) => a.id === 102)?.meta, JSON.stringify(pw.body));
  check("B4 plan: plan cleared after a successful apply", await added.count() === 0 && await btn(page, "Review and wear").isDisabled());
  });

  // B4b plan: the configurable cap is enforced (set it to 10 here): 10 worn + 1 more is left out; a server refusal (invalidAssetIds) is reported
  await step("B4b plan: the configurable cap is enforced (set it to 10 here): 10 wor", async () => {
  await setSettings({ "avatar.accessoryCap": 10 });
  AV.assets = Array.from({ length: 10 }, (_, i) => asset(700 + i, 8, "Hat", "H" + i));
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "Owned items");
  await pick(page, "Kind", "Hat"); await toPlan(201);
  check("B4b plan: adding one over the limit says so right there", await said(page, /Red Fedora: accessory limit reached \(10\)/));
  await tab(page, "Wear plan"); await settle(page, 400);
  const sk = await txt(body(page));
  check("B4b plan: 10 worn + 1 more is left out with the reason (limit 10), counter shown as full", /Left out: Red Fedora: accessory limit reached \(10\)/.test(sk) && (await box(page).locator("b.warn").allInnerTexts()).join() === "Accessories 10 of 10", sk.slice(0, 500));
  const beforeSwap = realWrites();
  await press(off("H0")); wearMode = "invalid"; await settle(page, 200);
  await press(btn(page, "Review and wear")); await ask(page).waitFor();
  const cs = await txt(ask(page));
  check("B4b plan: swapping one off for the extra makes room (card: take off H0, put on Red Fedora, 10 items)", /Take off \(1\): H0/.test(cs) && /Put on \(1\): Red Fedora/.test(cs) && /You then wear 10 items/.test(cs) && realWrites() === beforeSwap, cs);
  await answer(ask(page), "Wear these 10 items"); const refused = await said(page, /did not wear (Red Fedora|H1)/); wearMode = "ok";
  check("B4b plan: Roblox refusing an item (invalidAssetIds) is shown as a failure naming it", refused, await txt(box(page).locator(".say")));
  });

  // B5 body
  await step("B5 body", async () => {
  AV.playerAvatarType = 3; AV.assets = [asset(102, 42, "Face Accessory", "Round Glasses")]; AV.bodyColor3s = { ...HEX }; AV.scales = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
  field = (name) => box(page).getByRole("textbox", { name, exact: true }), review = btn(page, "Review and change"), radio = (name) => box(page).getByRole("radio", { name, exact: true }), alerts = async () => (await box(page).getByRole("alert").allInnerTexts()).join(" ");
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "Body"); await settle(page, 300);
  });
  // body studio: live preview, R6/R15 toggle, scale sliders
  await step("body studio: live preview, R6/R15 toggle, scale sliders", async () => {
  await preview.waitFor({ timeout: 20000 });
  check("B5 body: live preview + R6/R15 toggle + a slider per editable scale are present, R15 pressed", await radio("R6").count() === 1 && await radio("R15").getAttribute("aria-checked") === "true" && await box(page).getByRole("slider").count() >= 4);
  const wType = realWrites();
  await press(radio("R6")); await settle(page, 200); check("B5 body: choosing R6 alone sends nothing", realWrites() === wType);
  await press(review); await ask(page).waitFor();
  check("B5 body: switching to R6 opens a confirm and sends nothing yet", /Avatar type: R15 to R6/.test(await txt(ask(page))) && realWrites() === wType, await txt(ask(page)));
  await answer(ask(page), "Cancel");
  check("B5 body: cancelling the type switch sends nothing", realWrites() === wType);
  await press(btn(page, "Undo changes")); await settle(page, 300);
  const beforeBody = realWrites();
  await field("Height value").fill("1.2"); await settle(page, 200);
  check("B5 scales: out-of-range value is refused (no clamp), no card, nothing sent", /height: 1.2 is outside 0.9 to 1.05/.test(await alerts()) && await review.isDisabled() && await ask(page).count() === 0 && realWrites() === beforeBody, await alerts());
  await field("Height value").fill("1.03"); await field("Width value").fill("0.8"); await press(review); await ask(page).waitFor();
  const c5 = await txt(ask(page));
  check("B5 scales: card shows before/after for the two changed scales; nothing sent", /height 1 to 1.03/.test(c5) && /width 0.9 to 0.8/.test(c5) && !/head/i.test(c5) && realWrites() === beforeBody, c5);
  await page.screenshot({ path: path.join(OUT, "avatared-body.png") });
  await answer(ask(page), "Change it"); await said(page, /Your avatar is changed/); await settle(page, 600);
  check("B5 scales: exact set-scales payload with all six keys, depth unchanged", realWrites() === beforeBody + 1 && J(lastWrites(1)[0].body) === J({ height: 1.03, width: 0.8, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 }) && lastWrites(1)[0].url === "/v1/avatar/set-scales", JSON.stringify(lastWrites(1)[0]));
  const nb = realWrites();
  await field("All parts").fill("999"); await settle(page, 300);
  check("B5 colours: BrickColor outside the palette refused, nothing sent", /not in Roblox's allowed palette/.test(await alerts()) && await review.isDisabled() && realWrites() === nb, await alerts());
  await field("All parts").fill(""); await field("Head").fill("194"); await field("Torso").fill("#ff8800"); await settle(page, 200);
  check("B5 colours: BrickColor 194 is named next to its field", /Medium stone grey/.test(await txt(box(page).locator(".colorline").first())));
  await press(review); await ask(page).waitFor();
  const c6 = await txt(ask(page));
  check("B5 colours: card lists Head -> #A3A2A5 (BrickColor 194) and Torso -> #FF8800 only; nothing sent", /Head #F8F8F8 to #A3A2A5/.test(c6) && /Torso #1B2A35 to #FF8800/.test(c6) && !/Left arm/.test(c6) && realWrites() === nb, c6);
  await answer(ask(page), "Change it"); await until("the colours are sent", () => realWrites() === nb + 1); await settle(page, 900);
  check("B5 colours: exact set-body-colors payload (six keys, hex)", lastWrites(1)[0].url === "/v2/avatar/set-body-colors" && J(lastWrites(1)[0].body) === J({ headColor3: "#A3A2A5", torsoColor3: "#FF8800", leftArmColor3: "#F8F8F8", rightArmColor3: "#F8F8F8", leftLegColor3: "#1B2A35", rightLegColor3: "#1B2A35" }), JSON.stringify(lastWrites(1)[0]));
  await field("All parts").fill("#123456"); await settle(page, 200); await press(review); await answer(ask(page), "Change it"); await until("all parts are sent", () => realWrites() === nb + 2); await settle(page, 600);
  check("B5 colours: 'all parts' sets all six to the hex", Object.values(lastWrites(1)[0].body).every((v) => v === "#123456") && Object.keys(lastWrites(1)[0].body).length === 6);
  });

  // ── B6 Roller (RoGold-derived): spin loaded items per slot, lock, apply: preview-only until confirm ──
  await step("B6 Roller (RoGold-derived): spin loaded items per slot, lock, apply: p", async () => {
  AV.playerAvatarType = 3; AV.assets = [asset(104, 11, "Shirt", "Keep Shirt")]; AV.bodyColor3s = { ...HEX }; AV.scales = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
  await setSettings({ "avatar.accessoryCap": 20 });
  await open(page); await openPanel(page); await settle(page, 500);
  await tab(page, "Owned items");
  await pick(page, "Kind", "Hat"); await item(201);
  await pick(page, "Kind", "Waist Accessory"); await item(401);
  await tab(page, "Outfit roller"); await settle(page, 400);
  const roll = box(page).locator(".entry[data-slot]"), hat = box(page).locator(".entry[data-slot='8']"), winner = () => hat.locator(".what > span").first().innerText(), spin = box(page).getByRole("button", { name: /^Roll( again)?$/ });
  check("B6 roller: slots built from the loaded items (Hat + Waist), nothing rolled yet", await roll.count() === 2 && (await roll.locator(".what > span:first-child").allInnerTexts()).every((t) => t === "Not rolled yet"));
  const rBeforeRoll = realWrites();
  await press(spin); await preview.waitFor({ timeout: 20000 }); await settle(page, 1200);
  const win8 = await winner();
  check("B6 roller: Roll fills every slot with a winner and renders a 3D preview, writing nothing", (await roll.locator(".what > span:first-child").allInnerTexts()).every((t) => t !== "Not rolled yet") && realWrites() === rBeforeRoll, win8);
  await page.screenshot({ path: path.join(OUT, "avatared-roller.png") });
  await press(hat.getByRole("button", { name: "Lock", exact: true })); await settle(page, 150);
  let lockedHeld = true;
  for (let i = 0; i < 4; i++) { await press(spin); await settle(page, 120); if (await winner() !== win8) lockedHeld = false; }
  check("B6 roller: a locked slot keeps its winner across rerolls", lockedHeld && await winner() === win8, win8);
  const rBeforeApply = realWrites();
  await press(btn(page, "Wear this look")); await ask(page).waitFor();
  check("B6 roller: Apply opens a confirm and sends nothing before it", realWrites() === rBeforeApply && /Wear this look\?/.test(await txt(ask(page))));
  await answer(ask(page), "Wear it"); await said(page, /Your avatar is changed/); await settle(page, 500);
  const rw = lastWrites(1)[0];
  const rwIds = rw.body.assets.map((a) => a.id);
  check("B6 roller: exactly ONE set-wearing-assets, keeps the non-slot shirt (104) and both rolled slot winners", rw.url === "/v2/avatar/set-wearing-assets" && rwIds.includes(104) && rwIds.length === 3 && realWrites() === rBeforeApply + 1, JSON.stringify(rwIds));
  });

  // every write we saw was one of the six allowed endpoints
  await step("every write we saw was one of the six allowed endpoints", async () => {
  check("B: every state-changing request went to the six whitelisted endpoints", writes.every((w) => /^\/(v2\/avatar\/set-wearing-assets|v2\/avatar\/set-body-colors|v1\/avatar\/set-scales|v1\/avatar\/set-player-avatar-type|v3\/outfits\/create|v3\/outfits\/\d+)$/.test(w.url)));
  check("B: total confirmed writes = 4 (wear) + 1 (save) + 1 (replace) + 1 (plan) + 1 (swap) + 1 (scales) + 2 (colours) + 1 (roller) = 12", realWrites() === 12, String(realWrites()));
  });

  // ── Phase D: RoGold-derived additions ───────────────────────────────────────
  await step("Phase D: RoGold-derived additions", async () => {
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  rotState = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.outfitRotator@10"))["roxtra.outfitRotator@10"] ?? null);
  setRot = (v) => sw.evaluate(async (x) => { await chrome.storage.local.set({ "roxtra.outfitRotator@10": x }); }, v);
  gameMap = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.gameOutfits@10"))["roxtra.gameOutfits@10"] ?? null);
  setGames = (v) => sw.evaluate(async (x) => { await chrome.storage.local.set({ "roxtra.gameOutfits@10": x }); }, v);
  const LAYERED_AV = () => [asset(102, 42, "Face Accessory", "Round Glasses"), asset(103, 46, "Back Accessory", "Free Cape"),
    asset(106, 65, "Shirt Accessory", "Layered Tee", { meta: { order: 10, version: 1 } }), asset(107, 68, "Sweater Accessory", "Layered Sweater", { meta: { order: 11, version: 1 } }), asset(108, 67, "Jacket Accessory", "Layered Jacket", { meta: { order: 12, version: 1 } })];
  resetAvatar = () => { AV.playerAvatarType = 3; AV.assets = LAYERED_AV(); AV.bodyColor3s = { ...HEX }; AV.scales = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 }; };
  RULES.wearableAssetTypes.push({ id: 67, name: "Jacket Accessory", maxNumber: 1 }, { id: 68, name: "Sweater Accessory", maxNumber: 1 });
  const dark = (pg, on) => pg.emulateMedia({ colorScheme: on ? "dark" : "light" });
  shot = async (pg, name) => { await dark(pg, false); await settle(pg, 350); await pg.screenshot({ path: path.join(OUT, `${name}-light.png`) }); await dark(pg, true); await settle(pg, 350); await pg.screenshot({ path: path.join(OUT, `${name}-dark.png`) }); await dark(pg, false); await settle(pg, 350); }; // the 350 ms lets the colour transitions finish, or the shot catches them half-way
  await setSettings({ "avatar.emotes": true, "avatar.rotator": true, "avatar.outfitPerGame": true, "avatar.accessoryCap": 2 });
  });

  // D1 into the plan by button (docs/rewrite/DESIGN.md: a button in the row instead of dragging): left out over the cap with the reason, in under it
  await step("D1 into the plan by button (docs/rewrite/DESIGN.md: a button in the ro", async () => {
  resetAvatar();
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "Owned items");
  await pick(page, "Kind", "Waist Accessory"); await item(401);
  check("D1 plan: every row has its 'Add to plan' button, and the 3D preview shows the plan", await items.getByRole("button", { name: "Add to plan", exact: true }).count() === 2 && await box(page).locator("[data-rx=preview]").count() === 1);
  const wD = realWrites();
  await toPlan(401);
  check("D1 plan: an item over the accessory cap (2) is left out, with the reason", await said(page, /accessory limit reached \(2\)/), await txt(box(page).locator(".say")));
  await tab(page, "Wear plan"); await settle(page, 300);
  const over = await txt(body(page));
  check("D1 plan: the plan still wears 2 accessories", /Accessories 2 of 2/.test(over) && /Left out: Waist Belt/.test(over), over.slice(0, 400));
  await setSettings({ "avatar.accessoryCap": 20 });
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "Owned items");
  await pick(page, "Kind", "Waist Accessory"); await item(401); await preview.waitFor({ timeout: 20000 });
  await toPlan(401); await toPlan(402);
  check("D1 plan: the rows now say 'In the plan' and can't be added twice", await itemBtn(401, "In the plan").isDisabled() && await itemBtn(402, "In the plan").isDisabled());
  await shot(page, "avatared-plan-items");
  await pick(page, "Kind", "Hair Accessory"); await toPlan(501);
  check("D1 plan: works from another category too", await itemBtn(501, "In the plan").count() === 1);
  check("D1 plan: all of it wrote NOTHING", realWrites() === wD);
  await tab(page, "Wear plan"); await settle(page, 400);
  check("D1 plan: the Wear plan tab lists the 3 added items to put on", await added.count() === 3);
  });

  // D1b layered clothing order: outermost first; one step; payload carries meta.order + puffiness + version; nothing before confirm
  await step("D1b layered clothing order: outermost first; one step; payload carries", async () => {
  await press(btn(page, "Clear plan")); await settle(page, 300);
  const layerRows = async () => (await box(page).locator("[role=listitem][data-asset]").evaluateAll((e) => e.map((x) => x.dataset.asset))).join();
  /** With the keyboard: take the grip, step, let go. */
  const nudge = async (name, key) => { const g = box(page).getByRole("button", { name: `Move ${name}`, exact: true }); await g.focus(); await page.keyboard.press("Space"); await settle(page, 250); await page.keyboard.press(key); await settle(page, 350); await page.keyboard.press("Space"); await settle(page, 500); };
  check("D1b layers: 3 layered items listed outermost first (108 jacket, 107 sweater, 106 tee)", await layerRows() === "108,107,106", await layerRows());
  const wLay = realWrites();
  await nudge("Layered Jacket", "ArrowUp"); await nudge("Layered Tee", "ArrowDown");
  check("D1b layers: the outermost can't go further out, the innermost not further in", await layerRows() === "108,107,106" && await btn(page, "Review and wear").isDisabled(), await layerRows());
  await nudge("Layered Jacket", "ArrowDown");
  check("D1b layers: moving the jacket inward re-sorts the list (107, 108, 106) and sends nothing", await layerRows() === "107,108,106" && realWrites() === wLay, await layerRows());
  await shot(page, "avatared-layers");
  await press(btn(page, "Review and wear")); await ask(page).waitFor();
  const cL = await txt(ask(page));
  check("D1b layers: confirm states the new layer order (innermost > outermost); still nothing sent", /Layers, from the inside out: Layered Tee, Layered Jacket, Layered Sweater/.test(cL) && realWrites() === wLay, cL);
  await answer(ask(page), "Cancel"); check("D1b layers: Cancel sends nothing", realWrites() === wLay);
  await press(btn(page, "Review and wear")); await answer(ask(page), "Wear these 5 items"); await said(page, /Your avatar is changed/); await settle(page, 500);
  const lw = lastWrites(1)[0];
  const layer = (id) => J(lw.body.assets?.find((a) => a.id === id)?.meta);
  check("D1b layers: ONE set-wearing-assets; layered items carry {version, order, puffiness}: tee 10, jacket 11, sweater 12", lw.url === "/v2/avatar/set-wearing-assets" && realWrites() === wLay + 1 && layer(106) === J({ version: 1, order: 10, puffiness: 1 }) && layer(108) === J({ version: 1, order: 11, puffiness: 1 }) && layer(107) === J({ version: 1, order: 12, puffiness: 1 }) && layer(102) === undefined, JSON.stringify(lw.body));
  });

  // D2 emote slots
  await step("D2 emote slots", async () => {
  resetAvatar(); AV.emotes = [{ assetId: 901, assetName: "Wave", position: 1 }, { assetId: 902, assetName: "Dance", position: 2 }];
  const emotes = box(page).locator("[data-emote]"), emoteBtn = (id, name) => box(page).locator(`[data-emote='${id}']`).getByRole("button", { name, exact: true }), slot = (n) => box(page).locator(`.slot[data-slot='${n}'] button`).first();
  const slotNames = async () => (await box(page).locator(".slot[data-slot]").evaluateAll((e) => e.map((x) => x.querySelector("button").textContent.trim().replace(/^\d+\. /, "")))).join();
  const owned61 = () => reads.inventory.filter((r) => r.type === 61).length;
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "Emotes"); await emotes.first().waitFor(); await settle(page, 500);
  check("D2 emotes: 8 slots from your avatar (Wave, Dance, 6 empty); 3 owned emotes on the first page, one inventory request (type 61)", await slotNames() === "Wave,Dance,Empty,Empty,Empty,Empty,Empty,Empty" && await emotes.count() === 3 && owned61() === 1, await slotNames());
  const wE = realWrites();
  await press(slot(3)); await press(emoteBtn(903, "Put in slot 3")); await settle(page, 200);
  check("D2 emotes: pick slot 3 + Put in slot assigns Skate to slot 3 (draft only)", (await slotNames()).split(",")[2] === "Skate" && realWrites() === wE);
  await press(btn(page, "Load more")); await box(page).locator("[data-emote='904']").waitFor(); await settle(page, 300);
  check("D2 emotes: Load more fetches page 2 on the click only", owned61() === 2 && await emotes.count() === 4);
  await press(slot(8)); await press(emoteBtn(904, "Put in slot 8")); await settle(page, 200);
  check("D2 emotes: Flip goes into slot 8, past the empty ones", (await slotNames()).split(",")[7] === "Flip");
  await press(btn(page, "Empty slot 1")); await settle(page, 200);
  const eDraft = await txt(body(page));
  check("D2 emotes: Clear empties slot 1; the draft summary lists the three changes; nothing sent", (await slotNames()).split(",")[0] === "Empty" && /Slot 1: Wave to empty/.test(eDraft) && /Slot 3: empty to Skate/.test(eDraft) && /Slot 8: empty to Flip/.test(eDraft) && realWrites() === wE, eDraft);
  await page.mouse.move(5, 5); await settle(page, 300); await shot(page, "avatared-emotes");
  await press(btn(page, "Review and save")); await ask(page).waitFor();
  const cE = await txt(ask(page));
  check("D2 emotes: confirm lists the slot changes; nothing sent yet", /Slot 1: Wave to empty/.test(cE) && /Slot 3: empty to Skate/.test(cE) && /Slot 8: empty to Flip/.test(cE) && realWrites() === wE, cE);
  await answer(ask(page), "Cancel"); check("D2 emotes: Cancel sends nothing", realWrites() === wE);
  emoteMode = "invalid";
  await press(btn(page, "Review and save")); await answer(ask(page), "Change them");
  check("D2 emotes: a refused emote (success:false) is shown as a failure naming the emote", await said(page, /did not accept Dance/), await txt(box(page).locator(".say"))); emoteMode = "ok";
  await settle(page, 400);
  await press(btn(page, "Review and save")); await answer(ask(page), "Change them"); await said(page, /Your emote slots are saved/); await settle(page, 600);
  const ew = lastWrites(1)[0];
  check("D2 emotes: exact v4 payload: UpdateEmotes with the filled slots 2,3,8 and nothing else", ew.method === "PATCH" && ew.url === "/v4/avatar" && J(ew.body) === J({ updateTypes: ["UpdateEmotes"], avatarDefinition: { updateAvatarConfig: { emoteRequestModels: [{ assetId: 902, position: 2 }, { assetId: 903, position: 3 }, { assetId: 904, position: 8 }] } } }), JSON.stringify(ew));
  check("D2 emotes: after applying, the slots follow the new avatar and the draft is clean", await slotNames() === "Empty,Dance,Skate,Empty,Empty,Empty,Empty,Flip" && await btn(page, "Review and save").isDisabled(), await slotNames());
  });

  // D3 outfit rotator: UI + confirm
  await step("D3 outfit rotator: UI + confirm", async () => {
  resetAvatar();
  await setRot(null);
  const rotTile = (name) => box(page).locator(".slot[data-outfit]").getByRole("button", { name, exact: true }), rotStatus = () => txt(box(page).locator("[data-rx=rot-status]")), start = btn(page, "Start rotating");
  badge = (p) => p.locator("#rx-rot"), badgeStop = (p) => badge(p).getByRole("button", { name: "Stop", exact: true });
  await open(page); await openPanel(page); await settle(page, 400); await tab(page, "Outfit rotator"); await rotTile("Casual Day").waitFor(); await settle(page, 300);
  check("D3 rotator: starts STOPPED, nothing running, no badge, Start disabled until 2 outfits are picked", /^Off/.test(await rotStatus()) && await badge(page).count() === 0 && await start.isDisabled() && (await rotState())?.enabled !== true);
  await press(rotTile("Casual Day")); await settle(page, 300); check("D3 rotator: one outfit is not enough", await start.isDisabled());
  await press(rotTile("Same As Now")); await settle(page, 300); await pick(page, "Change outfit", "every 5 minutes"); await settle(page, 300);
  check("D3 rotator: two outfits + interval enable Start; the selection is saved but the rotator is still off", !await start.isDisabled() && /2 outfits picked/.test(await txt(body(page))) && (await rotState())?.enabled === false && (await rotState())?.outfitIds.join() === "1,2" && (await rotState())?.intervalMinutes === 5, JSON.stringify(await rotState()));
  const wR = realWrites();
  await press(start); await ask(page).waitFor();
  const cR = await txt(ask(page));
  check("D3 rotator: Start opens a confirm that says it will change your avatar every 5 minutes, names the outfits, the first change time and how to stop", /change your Roblox avatar every 5 minutes/.test(cR) && /Casual Day, Same As Now/.test(cR) && /Nothing changes right now/.test(cR) && /Stop it any time/.test(cR), cR);
  check("D3 rotator: while the confirm is open nothing is enabled and nothing is written", (await rotState())?.enabled === false && realWrites() === wR);
  await shot(page, "avatared-rotator-confirm");
  await answer(ask(page), "Cancel"); check("D3 rotator: Cancel leaves it off", (await rotState())?.enabled === false && await badge(page).count() === 0);
  await press(start); const tStart = Date.now(); await answer(ask(page), "Start"); await badgeStop(page).waitFor();
  const rs = await rotState();
  check("D3 rotator: confirmed Start saves {enabled, user 10, outfits 1,2, 5 min, first change one interval from now} and writes NOTHING now", rs.enabled === true && rs.userId === 10 && rs.outfitIds.join() === "1,2" && rs.intervalMinutes === 5 && Math.abs(rs.lastRotatedAt - tStart) < 8000 && rs.lastOutfitId === null && realWrites() === wR, JSON.stringify(rs));
  await settle(page, 300);
  check("D3 rotator: a visible running badge with a Stop button is on the page, and the tab shows it is on", /Outfit rotator is on/.test(await txt(badge(page).locator("[data-rx=rot-badge-text]"))) && await badgeStop(page).isVisible() && /^On · every 5 minutes/.test(await rotStatus()), await rotStatus());
  await shot(page, "avatared-rotator-running");
  await press(badgeStop(page)); await settle(page, 700);
  check("D3 rotator: Stop on the badge turns it off (state, badge, tab status)", (await rotState())?.enabled === false && await badge(page).count() === 0 && /^Off/.test(await rotStatus()));
  });

  // D3b the timers: tab closed -> nothing; tab open and due -> exactly one outfit worn; Stop before it fires -> nothing
  await step("D3b the timers: tab closed -> nothing; tab open and due -> exactly one", async () => {
  await page.goto("about:blank");
  seed = (extra = {}) => setRot({ enabled: true, userId: 10, outfitIds: [1, 2], intervalMinutes: 5, lastRotatedAt: Date.now() - 6 * 60_000, lastOutfitId: null, lastOutfitName: null, lastResult: null, claim: null, ...extra });
  newTab = async () => { const p = await ctx.newPage(); p.on("pageerror", (e) => { if (/chrome-extension:/.test(e.stack || "")) errs.push(e.message); }); await setup(p); return p; };
  AV.assets = [asset(104, 11, "Shirt", "Keep Shirt")];
  const wClose = realWrites(); const seeded = Date.now() - 6 * 60_000; await seed({ lastRotatedAt: seeded });
  rp = await newTab(); await rp.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await badgeStop(rp).waitFor({ timeout: 15000 });
  check("D3b rotator: an overdue, running rotator shows its badge (timer armed) but does NOT wear the moment the page opens", realWrites() === wClose);
  await rp.close();
  console.log("  ... waiting 28 s with no Roblox tab open (the runner's longest wait is 25 s)"); await sleep(28_000);
  check("D3b rotator: the Roblox tab was CLOSED before the timer fired: nothing was worn, state untouched (it only runs while a Roblox tab is open)", realWrites() === wClose && (await rotState()).lastRotatedAt === seeded && (await rotState()).claim === null, JSON.stringify(await rotState()));
  rp = await newTab(); await rp.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await badgeStop(rp).waitFor({ timeout: 15000 });
  const tOpen = Date.now(); while (realWrites() === wClose && Date.now() - tOpen < 45_000) await sleep(400);
  await sleep(2500);
  const rotW = writes.filter((w) => w.csrf).slice(wClose);
  check("D3b rotator: tab open + due: after the 20-25 s wait it wears the FIRST chosen outfit (1, Casual Day) with the exact four requests", rotW.map((w) => w.url).join() === "/v1/avatar/set-player-avatar-type,/v2/avatar/set-body-colors,/v2/avatar/set-wearing-assets,/v1/avatar/set-scales" && J(rotW[0].body) === J({ playerAvatarType: 1 }) && rotW[2].body.assets.map((a) => a.id).join() === "101,104,201" && Date.now() - tOpen >= 19_000, rotW.map((w) => w.url).join() + ` after ${Date.now() - tOpen} ms`);
  const afterRot = await rotState();
  check("D3b rotator: state records the result (worn, Casual Day, next in line = 2), claim released, interval restarted", afterRot.lastResult === "worn" && afterRot.lastOutfitId === 1 && afterRot.lastOutfitName === "Casual Day" && afterRot.claim === null && Date.now() - afterRot.lastRotatedAt < 60_000 && afterRot.enabled === true, JSON.stringify(afterRot));
  await settle(rp, 400); check("D3b rotator: the badge now reports the last outfit; exactly one rotation happened", /now Casual Day/.test(await txt(badge(rp).locator("[data-rx=rot-badge-text]"))) && realWrites() === wClose + 4);
  await rp.close();
  });
  // The account is switched while the tab stays open: Roblox now answers 11, the rotator belongs to 10 -> it stops itself and wears nothing
  await step("The account is switched while the tab stays open: Roblox now answers 1", async () => {
  await seed({ lastRotatedAt: Date.now() - 6 * 60_000, lastOutfitId: 1 }); wSwitch = realWrites();
  });
  // the tab loads as 10, then Roblox answers 11: the account was switched under the open tab. Switched by time (once the badge
  // is armed), not by call count: other features also ask who is signed in while the page loads
  await step("the tab loads as 10, then Roblox answers 11: the account was switched ", async () => {
  rp = await newTab(); let switched = false;
  await rp.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, switched ? { id: 11, name: "someone-else" } : { id: 10, name: "me" }));
  await rp.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await badgeStop(rp).waitFor({ timeout: 15000 });
  await settle(rp, 1500); switched = true;
  const tSwitch = Date.now(); while ((await rotState()).enabled && Date.now() - tSwitch < 45_000) await sleep(400);
  await settle(rp, 700);
  check("D3b rotator: a DIFFERENT account is signed in when the timer fires: the rotation switches itself off and wears nothing", (await rotState()).enabled === false && (await rotState()).claim === null && realWrites() === wSwitch && await badge(rp).count() === 0, JSON.stringify(await rotState()));
  await rp.close();
  });
  // Stop before the timer fires
  await step("Stop before the timer fires", async () => {
  await seed({ lastOutfitId: 1, lastRotatedAt: Date.now() - 6 * 60_000 }); const wStop = realWrites();
  rp = await newTab(); await rp.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await badgeStop(rp).waitFor({ timeout: 15000 });
  await press(badgeStop(rp)); await settle(rp, 700);
  check("D3b rotator: Stop pressed on the badge before the timer fires: badge gone, state off", (await rotState()).enabled === false && await badge(rp).count() === 0);
  await setRot({ ...(await rotState()), enabled: false, lastRotatedAt: Date.now() - 6 * 60_000 }); // still overdue, still stopped
  console.log("  ... waiting 28 s with the tab open and the rotator stopped"); await sleep(28_000);
  check("D3b rotator: after Stop nothing is ever worn, even with the tab open and the state overdue", realWrites() === wStop && (await rotState()).enabled === false);
  await rp.close(); await setRot(null);
  await setSettings({ "avatar.rotator": false });
  });

  // D4 outfit per game: assign in the Studio, then the Play prompt on the (mocked) game page
  await step("D4 outfit per game: assign in the Studio, then the Play prompt on the ", async () => {
  OUTFITS[6] = { id: 6, name: "Game Fit", playerAvatarType: "R15", assets: [asset(105, 8, "Hat", "Golden Crown"), asset(202, 8, "Hat", "Blue Fedora")], bodyColor3s: { ...HEX }, scale: { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 } }; PAGE1.push(6);
  await setGames(null); await page.bringToFront();
  const link = box(page).getByLabel("Game link or place ID"), game = (id) => box(page).locator(`[data-game='${id}']`), add = async (text) => { await link.fill(text); await press(btn(page, "Add game")); await settle(page, 400); };
  await open(page); await openPanel(page); await settle(page, 400); await tab(page, "Game outfits"); await link.waitFor(); await settle(page, 600);
  check("D4 games: empty list at first; the game-outfit map in storage is empty", /No games yet/.test(await txt(body(page))) && (await gameMap()) === null);
  await add("https://evil.example.com/games/123");
  check("D4 games: a link that is not a Roblox game is refused", /not a Roblox game link/.test(await alerts()) && await box(page).locator("[data-game]").count() === 0);
  await add("https://www.roblox.com/games/1818/Classic-Game"); await game(1818).filter({ hasText: "Classic Game" }).waitFor({ timeout: 8000 }).catch(() => {});
  check("D4 games: a game link adds a row named from multiget-place-details (one batched request)", /Classic Game/.test(await txt(game(1818))) && reads.placeDetails.length >= 1 && reads.placeDetails.flat().includes(1818));
  check("D4 games: adding a row alone saves nothing (an assignment exists only once an outfit is picked)", (await gameMap()) === null);
  await pick(page, "Any body type", "Game Fit", game(1818)); await settle(page, 400);
  await pick(page, "If the game forces R6", "Casual Day", game(1818)); await settle(page, 400);
  check("D4 games: picking outfits saves {1818: {default: 6, R6: 1}} in this browser", J(await gameMap()) === J({ 1818: { default: 6, R6: 1 } }), J(await gameMap()));
  await add("2020"); await game(2020).waitFor(); await pick(page, "Any body type", "Same As Now", game(2020)); await settle(page, 400);
  check("D4 games: a second game by place id", J(await gameMap()) === J({ 1818: { default: 6, R6: 1 }, 2020: { default: 2 } }), J(await gameMap()));
  await press(game(2020).getByRole("button", { name: "Remove", exact: true })); await settle(page, 500);
  check("D4 games: Remove clears that game only", J(await gameMap()) === J({ 1818: { default: 6, R6: 1 } }) && await game(2020).count() === 0, JSON.stringify(await gameMap()));
  await shot(page, "avatared-games");
  await page.goto("about:blank");
  });

  // D4b the prompt on the game page
  await step("D4b the prompt on the game page", async () => {
  const GAME_HTML = (pid) => `<!doctype html><title>Game</title><meta name="user-data" data-userid="10" data-name="me"><body style="font:16px sans-serif"><div id="game-detail-meta-data" data-universe-id="777"></div><div id="game-details-play-button-container"><button class="btn-common-play-game-lg" id="play" onclick="window.__plays=(window.__plays||0)+1">Play</button></div><p>Game ${pid}</p></body>`;
  const gameTab = async () => { const p = await newTab(); await p.route(/^https:\/\/www\.roblox\.com\/games\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: GAME_HTML(new URL(r.request().url()).pathname.split("/")[2]) })); return p; };
  await setSettings({ "avatar.outfitPerGame": true });
  AV.playerAvatarType = 3; AV.assets = [asset(104, 11, "Shirt", "Keep Shirt")]; AV.bodyColor3s = { ...HEX }; AV.scales = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
  plays = (p) => p.evaluate(() => window.__plays ?? 0);
  leakMark = leaks.length;
  gp = await gameTab(); await gp.goto("https://www.roblox.com/games/1818/Classic-Game", { waitUntil: "domcontentloaded" }); await settle(gp, 1200);
  prompt = gp.getByRole("dialog", { name: "Outfit for this game" }), inPrompt = (name) => prompt.getByRole("button", { name, exact: true }), held = async () => { await gp.click("#play"); await prompt.getByText(/for this game\?/).waitFor({ timeout: 8000 }); await settle(gp, 400); }, gone = () => prompt.waitFor({ state: "detached", timeout: 3000 });
  wG = realWrites();
  await held();
  const pr = await txt(prompt);
  check("D4b prompt: Play is HELD and asks 'Wear \"Game Fit\" for this game?' with what would change; the game did not start; nothing was written", /Wear "Game Fit" for this game\?/.test(pr) && /Take off \(1\): Keep Shirt/.test(pr) && /Put on \(2\): Golden Crown \(Hat\), Blue Fedora \(Hat\)/.test(pr) && (await plays(gp)) === 0 && realWrites() === wG, pr);
  check("D4b prompt: the avatar type was only looked up because an R6 slot exists (one game-start-info read for universe 777)", reads.gameStart.join() === "777", reads.gameStart.join());
  await shot(gp, "avatared-playprompt");
  await press(inPrompt("Close")); await gone(); // the card fades out first
  check("D4b prompt: Close leaves it; the game does NOT start; nothing written", (await plays(gp)) === 0 && realWrites() === wG);
  await held(); await press(inPrompt("Play without changing")); await settle(gp, 400);
  check("D4b prompt: 'Play without changing' starts the game (1 play) and writes nothing", (await plays(gp)) === 1 && realWrites() === wG);
  await gone(); await held(); await press(inPrompt("Wear it and play")); await gp.waitForFunction(() => (window.__plays ?? 0) === 2, null, { timeout: 8000 }); await settle(gp, 400);
  gw = writes.filter((w) => w.csrf).slice(wG);
  });
  // colours and scales are the ones worn already, so only the items are sent (0.8.0 sent all three every time)
  await step("colours and scales are the ones worn already, so only the items are se", async () => {
  check("D4b prompt: 'Wear it and play' sends exactly what differs (the items: avatar already R15, same colours and scales), then the game starts", gw.map((w) => w.url).join() === "/v2/avatar/set-wearing-assets" && gw[0].body.assets.map((a) => a.id).join() === "105,202" && (await plays(gp)) === 2, gw.map((w) => w.url).join());
  await gone(); await gp.click("#play"); await until("the game starts", async () => await plays(gp) === 3).catch(() => {}); await settle(gp, 600);
  check("D4b prompt: already wearing that outfit: no prompt, the game just starts", (await plays(gp)) === 3 && await prompt.count() === 0 && realWrites() === wG + 1);
  gameType = "MorphToR6"; AV.assets = [asset(104, 11, "Shirt", "Keep Shirt")]; AV.playerAvatarType = 3;
  await gp.reload({ waitUntil: "domcontentloaded" }); await settle(gp, 1200); await held();
  check("D4b prompt: a game that forces R6 uses the R6 slot (outfit 1, Casual Day) instead of the default", /Wear "Casual Day" for this game\?/.test(await txt(prompt)) && (await plays(gp)) === 0, await txt(prompt)); gameType = "PlayerChoice";
  await gp.keyboard.press("Escape"); await gone(); check("D4b prompt: Escape closes the prompt without starting the game", await prompt.count() === 0 && (await plays(gp)) === 0);
  await gp.goto("https://www.roblox.com/games/999/Other-Game", { waitUntil: "domcontentloaded" }); await settle(gp, 1200); const rdOther = reads.details.length; await gp.click("#play"); await settle(gp, 600);
  check("D4b prompt: a game with no assigned outfit starts at once, no prompt, no outfit read", (await plays(gp)) === 1 && await prompt.count() === 0 && reads.details.length === rdOther);
  await setSettings({ "avatar.outfitPerGame": false });
  await gp.goto("https://www.roblox.com/games/1818/Classic-Game", { waitUntil: "domcontentloaded" }); await settle(gp, 1200); await gp.click("#play"); await settle(gp, 500);
  check("D4b prompt: with the setting OFF the Play button is untouched (starts at once)", (await plays(gp)) === 1 && await prompt.count() === 0);
  await gp.close(); await setGames(null);
  leaks.splice(leakMark); // the other areas' parts of a game page (servers, ...) probe their own APIs on this mocked page; not this feature's
  await setSettings({ "avatar.emotes": false, "avatar.rotator": false, "avatar.outfitPerGame": false, "avatar.accessoryCap": 20 });
  check("D: every state-changing request in phase D went to the whitelisted endpoints (the six + the v4 emote PATCH)", writes.every((w) => /^\/(v2\/avatar\/set-wearing-assets|v2\/avatar\/set-body-colors|v1\/avatar\/set-scales|v1\/avatar\/set-player-avatar-type|v3\/outfits\/create|v3\/outfits\/\d+|v4\/avatar)$/.test(w.url)));
  });

  // ── Phase T: profile thumbnail camera + pose (RoGold-derived; GET /v4/avatar?selectionTypes=4, PATCH /v4/avatar UpdateThumbnailCustomizations) ──
  await step("Phase T: profile thumbnail camera + pose (RoGold-derived; GET /v4/avat", async () => {
  const number = (label) => box(page).getByRole("textbox", { name: `${label} value`, exact: true }), bar = (label) => box(page).getByRole("slider", { name: label }), own = box(page).getByRole("switch", { name: "Own camera and pose" });
  const canvasData = () => box(page).locator("[data-rx=preview] canvas[data-fov]").last().evaluate((c) => ({ ...c.dataset }));
  /** With the keyboard, as a user would: to one end, then step by step. */
  const slide = async (label, end, key, times) => { await bar(label).focus(); await page.keyboard.press(end); for (let i = 0; i < times; i++) await page.keyboard.press(key); await settle(page, 300); };
  const drafts = async () => (await box(page).locator("ul.lines.small li").allInnerTexts()).join(" | "), isOwn = async () => await own.getAttribute("aria-checked") === "true";
  const thumbPane = async (kind) => { await tab(page, "Thumbnail"); await own.waitFor(); if (kind) { await press(radio(kind)); await settle(page, 400); } };
  const wT0 = writes.length, tr0 = thumbReads;
  await page.bringToFront(); // phase D opened other tabs: a background tab is document.hidden, and the viewer only draws while visible
  await open(page); await openPanel(page); await settle(page, 400);
  check("T: the thumbnail settings are not read before the Thumbnail tab opens", thumbReads === tr0);
  await thumbPane("Full body"); await box(page).getByAltText("Your full body on Roblox").waitFor({ timeout: 8000 });
  check("T read: one GET of the thumbnail settings, current full-body thumbnail shown", thumbReads === tr0 + 1 && userThumbReads >= 1);
  check("T read: full body is custom on Roblox (fov 25, rotation 10, pose Dance from the equipped emotes)", await isOwn() && await number("Field of view").inputValue() === "25" && await number("Rotation").inputValue() === "10" && await box(page).getByRole("button", { name: "Pose: Dance", exact: true }).count() === 1);
  check("T default = preview only: no Save / Reset, a hint says how to turn it on", await btn(page, "Review and save").count() === 0 && await btn(page, "Back to Roblox's default").count() === 0 && /only a preview\. To save it, turn on/.test(await txt(body(page))));
  await box(page).locator("[data-rx=preview] canvas[data-fov]").first().waitFor({ timeout: 20000 });
  let cd = await canvasData();
  check("T preview: the 3D camera uses the saved full-body camera (fov 25, rotation 10, body framing)", cd.fov === "25" && cd.camYaw === "10" && cd.framing === "body", JSON.stringify(cd));
  await slide("Field of view", "End", "ArrowLeft", 10); cd = await canvasData(); // 45 at the end, half a degree per step
  check("T preview: moving the field-of-view slider re-aims the preview at once and lists the draft change, nothing sent", cd.fov === "40" && /Full body field of view: 25° to 40°/.test(await drafts()) && writes.length === wT0, `${JSON.stringify(cd)} ${await drafts()}`);
  await number("Field of view").fill("99"); await number("Field of view").press("Tab"); await settle(page, 200);
  check("T clamp: a typed 99 becomes the 45° maximum", await number("Field of view").inputValue() === "45" && await bar("Field of view").inputValue() === "45");
  await press(radio("Headshot")); await settle(page, 400);
  check("T headshot: Roblox's default now, controls off until your own camera is switched on", !await isOwn() && await bar("Distance").isDisabled() && await number("Distance").isDisabled());
  await press(own); await settle(page, 300);
  await slide("Distance", "Home", "ArrowRight", 30); cd = await canvasData(); // 0.5 at the start, 0.05 per step
  check("T headshot: distance slider drives the preview (headshot framing, 2x)", cd.framing === "headshot" && cd.camDist === "2", JSON.stringify(cd));
  check("T: still nothing written in preview-only mode", writes.length === wT0);
  await page.screenshot({ path: path.join(OUT, "avatared-thumbnail.png") });

  await setSettings({ "avatar.thumbnailCamera": true });
  await open(page); await openPanel(page); await settle(page, 300); await thumbPane("Full body");
  await number("Field of view").fill("40"); await settle(page, 200);
  await press(btn(page, "Review and save")); await ask(page).waitFor();
  const cT = await txt(ask(page));
  check("T apply: the confirm dialog lists the exact change", /Full body field of view: 25° to 40°/.test(cT) && !/Headshot/.test(cT) && writes.length === wT0, cT);
  await answer(ask(page), "Cancel");
  check("T apply: Cancel sends nothing", writes.length === wT0);
  await press(btn(page, "Review and save")); await answer(ask(page), "Change them"); await said(page, /Your profile pictures are changed/); await settle(page, 600);
  const tw = lastWrites(1)[0];
  check("T apply: exactly one PATCH /v4/avatar with only the full-body model (fov 40, rotation 10, pose 902, distance 1)", writes.length === wT0 + 1 && tw?.method === "PATCH" && tw.url === "/v4/avatar" && J(tw.body) === J({ updateTypes: ["UpdateThumbnailCustomizations"], avatarDefinition: { updateAvatarConfig: { thumbnailCustomizationModels: [{ thumbnailType: 2, emoteAssetId: 902, camera: { fieldOfViewDeg: 40, yRotDeg: 10, distanceScale: 1 } }] } } }), JSON.stringify(tw?.body));
  check("T apply: re-read afterwards, no draft changes left", (await drafts()) === "" && await btn(page, "Review and save").isDisabled() && await number("Field of view").inputValue() === "40" && THUMBS.find((t) => t.thumbnailType === 2)?.camera.fieldOfViewDeg === 40);
  const wTR = realWrites();
  await press(btn(page, "Back to Roblox's default")); await ask(page).waitFor();
  const cTR = await txt(ask(page));
  check("T reset: confirm says both go back to Roblox's default", /Full body: back to Roblox's default/.test(cTR) && /Headshot: back to Roblox's default/.test(cTR), cTR);
  await answer(ask(page), "Go back"); await until("the reset is sent", () => realWrites() > wTR); await until("the pane shows the default", async () => !await isOwn()).catch(() => {});
  const trw = lastWrites(1)[0];
  const def = (t) => ({ thumbnailType: t, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: -1 } });
  check("T reset: one PATCH with Roblox's defaults for both thumbnails (emote 0, distance -1)", realWrites() === wTR + 1 && J(trw.body.avatarDefinition.updateAvatarConfig.thumbnailCustomizationModels) === J([def(2), def(1)]) && THUMBS.length === 0 && !await isOwn(), JSON.stringify(trw?.body));
  await setSettings({ "avatar.thumbnailCamera": false });
  });

  // ── Phase C: logged out ────────────────────────────────────────────────────
  await step("Phase C: logged out", async () => {
  AV.__fail = true; const wbefore = writes.length;
  await open(page); await page.click("[data-rx=studio-tab]");
  check("C: a failing avatar API shows a clear message instead of a broken panel", await seen(page, /Couldn't load your avatar/) && await btn(page, "Try again").count() === 1);
  check("C: nothing written while failing", writes.length === wbefore);
  AV.__fail = false;
  });
  // master switch off -> no launcher
  await step("master switch off -> no launcher", async () => {
  await setSettings({ "avatar.tools": false }); await page.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await settle(page, 1200);
  check("master setting off: no launcher on the page", (await page.$$("#rx-av, [data-rx=studio-tab]")).length === 0);
  ownLeaks = leaks.filter((u) => !/user-profile-api\/v1\/user\/profiles\/get-profiles/.test(u));
  }); // that one is the friends area asking for Plus badges on this page
  check("every Roblox request outside www was stubbed (nothing left the sandbox; the profile probe ignored)", ownLeaks.length === 0, [...new Set(ownLeaks)].join(" "));
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
