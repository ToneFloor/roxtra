// MOCK ONLY: /my/avatar needs a login, so the page (markup copied from docs/port/specs/live-selectors.md) and every avatar API are stubbed.
// Phase A: default settings = read-only: summary, outfits (batched thumbs, details 10 at a time, diff), owned-item search (one page per click, auto cap).
// Phase B: all four state-changing settings ON: every action must send nothing before Confirm, and the exact payloads after it.
// Phase C: logged-out / failing avatar API shows a message. Anything not stubbed is aborted and fails the run (nothing reaches Roblox).
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { makeAvatarFixture } from "./fixtures/avatar3d/fixture.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const FX = makeAvatarFixture(); // synthetic but realistic 3D-thumbnail fixture (OBJ/MTL/textures) for the live preview
// swiftshader gives headless Chromium a WebGL context so the live 3D preview actually draws (same as e2e-view3d.mjs)
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-av-")), { channel: "chromium", headless: true, viewport: { width: 1100, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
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
};
const CAT = { // catalog details
  101: { price: 100, creatorName: "Roblox" }, 102: { price: 50, creatorName: "Bob" }, 103: { price: 0, priceStatus: "Free", creatorName: "Roblox" }, 104: {},
  105: { itemRestrictions: ["Limited"], lowestResalePrice: 5000, price: 10, isOffSale: true, creatorName: "Roblox" }, 106: { price: 200, creatorName: "Bobby" },
  201: { price: 80, creatorName: "Bob" }, 202: { price: 60, creatorName: "Bob" }, 203: { price: 10, creatorName: "Zed" }, 204: { price: 20, creatorName: "Zed" },
  301: { price: 30, creatorName: "Roblox" }, 302: { price: 40, creatorName: "Roblox" }, 303: { price: 50, creatorName: "Roblox" }, 304: { price: 55, creatorName: "Roblox" }, 305: { price: 5, creatorName: "Roblox" },
  401: { price: 70, creatorName: "Roblox" }, 402: { price: 75, creatorName: "Roblox" }, 501: { price: 15, creatorName: "Roblox" }, 502: { price: 25, creatorName: "Roblox" }, 503: { price: 35, creatorName: "Roblox" },
};
const NAMES = { 201: "Red Fedora", 202: "Blue Fedora", 203: "Fedora Wings Zed", 204: "Plain Hat", 301: "Glasses B", 302: "Glasses C", 303: "Glasses D", 304: "Glasses E", 305: "Glasses F", 401: "Waist Belt", 402: "Waist Chain", 501: "Hair A", 502: "Hair B", 503: "Hair C" };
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
  8: [[201, 202], [204]], 42: [[301, 302], [303, 304], [305]], 47: [[401, 402]], 41: [[501, 502, 503]], 46: [[203]],
};
const PAGE1 = [1, 2, 3], PAGE2 = [4];

const writes = []; // every request to a state-changing endpoint, challenges included
let csrfChallenges = 0, redraws = 0, renderCsrf = 0;
const reads = { avatar: 0, details: [], outfitThumbs: [], inventory: [], outfitLists: 0, catalog: 0, resale: [], render: [] };
const CDN_FILES = { mockjson: ["application/json", JSON.stringify(FX.manifest)], [FX.manifest.obj]: ["text/plain", FX.obj], [FX.manifest.mtl]: ["text/plain", FX.mtl], ...Object.fromEntries(Object.entries(FX.textures).map(([k, b]) => [k, ["image/png", b]])) };
const distinctRenders = () => new Set(reads.render).size; // one entry per csrf'd POST; two per definition (Pending, Completed)
let wearMode = "ok"; // "ok" | "invalid" -> set-wearing-assets answers with invalidAssetIds
const leaks = []; const errs = [];

const PAGE_HTML = `<!doctype html><title>Avatar</title><body style="font:16px sans-serif">
<div id="content"><div id="horizontal-tabs" class="rbx-tabs-horizontal"><ul class="nav nav-tabs"><li>Clothing</li><li>Body</li></ul></div>
<div class="redraw-avatar"><button id="redraw" onclick="window.__redraws=(window.__redraws||0)+1">Redraw</button></div>
<ul class="item-cards-stackable"><li class="list-item item-card seven-column"><div></div><div class="item-card-container remove-panel"><div class="item-card-link"><a class="item-card-thumb-container" data-item-name="Native Card" data-availability-status="Available"><div class="item-card-thumb" data-thumbnail-target-id="101" data-thumbnail-type="Asset"><span class="thumbnail-2d-container"><img alt=""></span></div></a><div class="item-card-caption"><a class="item-card-name-link"><div class="item-card-name">Native Card</div></a></div></div></div></li></ul></div></body>`;

const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function setup(page) {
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
  write(/avatar\.roblox\.com\/v3\/outfits\/\d+$/, (b, r, rec) => { const id = Number(rec.url.split("/").pop()); OUTFITS[id] = { ...OUTFITS[id], ...b, bodyColor3s: b.bodyColor3s, scale: b.scale }; json(r, {}); });
}
const open = async (page) => { await page.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#rx-av [data-rx=open]", { timeout: 15000 }); };
const openPanel = async (page) => { await page.click("#rx-av [data-rx=open]"); await page.waitForSelector("#rx-av [data-rx=cost]", { timeout: 15000 }); await page.waitForSelector("#rx-av [data-rx=limited-value]"); };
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
  check("A: nothing is requested before the button is clicked", reads.avatar === 0 && reads.catalog === 0 && reads.outfitLists === 0 && reads.render.length === 0 && writes.length === 0);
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
  check("A: only the three read-only tabs exist", (await page.$$eval("#rx-av .rx-tab", (e) => e.map((x) => x.dataset.tab))).join() === "summary,outfits,items");
  check("A: native editor was not redrawn", (await page.evaluate(() => window.__redraws ?? 0)) === 0);
  await page.screenshot({ path: path.join(OUT, "avatared-summary.png") });

  // ── Avatar Studio: live 3D preview + copy tools + shareable look code (read-only) ──
  await page.waitForSelector("#rx-av [data-rx=preview] canvas[data-frames]", { timeout: 20000 });
  check("A studio: 'Preview only' banner shown by default", (await page.$("#rx-av [data-rx=previewonly]")) !== null);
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
  check("B: extra tabs Wear plan, Roller and Body exist", (await page.$$eval("#rx-av .rx-tab", (e) => e.map((x) => x.dataset.tab))).join() === "summary,outfits,items,plan,roller,body");
  await tab(page, "outfits"); await page.waitForSelector("#rx-av [data-outfit]");
  check("B: Wear / Replace / Save buttons present", (await page.$$("#rx-av [data-rx=outfit-wear]")).length === 3 && (await page.$$("#rx-av [data-rx=outfit-replace]")).length === 3 && (await page.$$("#rx-av [data-rx=outfit-save]")).length === 1);

  // B1 wear outfit 1: cancel, then confirm
  await page.click("[data-outfit='1'] [data-rx=outfit-wear]"); await page.waitForSelector("#rx-av [data-rx=confirm]");
  const c1 = await txt(page, "#rx-av [data-rx=confirm]");
  check("B1 wear: confirm card lists exact changes and the four requests; nothing sent yet", /Take off \(4\)/.test(c1) && /Put on \(1\): Red Fedora/.test(c1) && /R15 to R6/.test(c1) && /set-player-avatar-type/.test(c1) && /set-body-colors/.test(c1) && /set-wearing-assets/.test(c1) && /set-scales/.test(c1) && writes.length === 0, c1);
  await page.screenshot({ path: path.join(OUT, "avatared-confirm-wear.png") });
  await page.click("#rx-av [data-rx=confirm-no]");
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
  await page.click("#rx-av [data-rx=confirm-no]");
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
  const cr = lastWrites(1)[0]; await page.click("#rx-av [data-rx=confirm-no]");
  check("B2 save: exact create payload", cr.method === "POST" && cr.url === "/v3/outfits/create" && JSON.stringify(cr.body) === JSON.stringify({ name: "Roxtra Test", bodyColor3s: { ...HEX, headColor3: "#FF0000" }, assets: [101, 104, 201].map((id) => ({ id, assetType: { id: id === 104 ? 11 : 8, name: id === 104 ? "Shirt" : "Hat" }, ...(id < 200 ? { currentVersionId: id * 10 } : { currentVersionId: id * 10 }) })), scale: { height: 0.95, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 }, playerAvatarType: "R6", outfitType: 1 }), JSON.stringify(cr.body));
  check("B2 save: outfit list reloaded and shows the new outfit", await page.waitForSelector("[data-outfit='5']", { timeout: 5000 }).then(() => true).catch(() => false));

  // B3 replace outfit 3 with current look (after more-load the list may need the button)
  const before3 = realWrites();
  await page.click("[data-outfit='3'] [data-rx=outfit-replace]"); await page.waitForSelector("#rx-av [data-rx=confirm]");
  const c3 = await txt(page, "#rx-av [data-rx=confirm]");
  check("B3 replace: card says old contents are lost, lists added/removed, nothing sent", /Replace the outfit "Fancy"/.test(c3) && /Removed from the outfit \(2\): Golden Crown/.test(c3) && /Added to the outfit \(3\)/.test(c3) && /old contents/.test(c3) && realWrites() === before3, c3);
  await page.screenshot({ path: path.join(OUT, "avatared-confirm-replace.png") });
  await page.click("#rx-av [data-rx=confirm-yes]"); await page.waitForSelector("#rx-av [data-rx=step-ok]"); await settle(page, 600);
  const ow = lastWrites(1)[0]; await page.click("#rx-av [data-rx=confirm-no]");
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
  await page.click("#rx-av [data-rx=confirm-no]").catch(() => undefined);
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
  await page.click("#rx-av [data-rx=confirm-no]");

  // B5 body
  AV.playerAvatarType = 3; AV.assets = [asset(102, 42, "Face Accessory", "Round Glasses")]; AV.bodyColor3s = { ...HEX }; AV.scales = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
  await open(page); await openPanel(page); await settle(page, 500); await tab(page, "body"); await settle(page, 300);
  // body studio: live preview, R6/R15 toggle, scale sliders
  await page.waitForSelector("[data-pane=body] [data-rx=preview] canvas[data-frames]", { timeout: 20000 });
  check("B5 body: live preview + R6/R15 toggle + a slider per editable scale are present, R15 pressed", (await page.$("[data-rx=type-R6]")) !== null && (await page.getAttribute("[data-rx=type-R15]", "aria-pressed")) === "true" && (await page.$$("[data-pane=body] input[type=range]")).length >= 4);
  const wType = realWrites();
  await page.click("[data-rx=type-R6]"); await page.waitForSelector("#rx-av [data-rx=confirm]");
  check("B5 body: switching to R6 opens a confirm (set-player-avatar-type) and sends nothing yet", /Switch your avatar to R6/.test(await txt(page, "#rx-av [data-rx=confirm]")) && /set-player-avatar-type/.test(await txt(page, "#rx-av [data-rx=confirm]")) && realWrites() === wType);
  await page.click("#rx-av [data-rx=confirm-no]");
  check("B5 body: cancelling the type switch sends nothing", realWrites() === wType);
  const beforeBody = realWrites();
  await page.fill("[data-rx=scale-height]", "1.2"); await page.click("[data-rx=scales-review]");
  check("B5 scales: out-of-range value is refused (no clamp), no card, nothing sent", /height: 1.2 is outside 0.9 to 1.05/.test(await txt(page, "[data-rx=scales-error]")) && (await page.$$("[data-rx=confirm]")).length === 0 && realWrites() === beforeBody);
  await page.fill("[data-rx=scale-height]", "1.03"); await page.fill("[data-rx=scale-width]", "0.8"); await page.click("[data-rx=scales-review]"); await page.waitForSelector("[data-rx=confirm]");
  const c5 = await txt(page, "[data-rx=confirm]");
  check("B5 scales: card shows before/after for the two changed scales; nothing sent", /height: 1 to 1.03/.test(c5) && /width: 0.9 to 0.8/.test(c5) && !/head:/.test(c5) && realWrites() === beforeBody, c5);
  await page.screenshot({ path: path.join(OUT, "avatared-body.png") });
  await page.click("[data-rx=confirm-yes]"); await page.waitForSelector("[data-rx=step-ok]"); await settle(page, 600);
  await page.click("[data-rx=confirm-no]");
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
  const rw = lastWrites(1)[0]; await page.click("#rx-av [data-rx=confirm-no]");
  const rwIds = rw.body.assets.map((a) => a.id);
  check("B6 roller: exactly ONE set-wearing-assets, keeps the non-slot shirt (104) and both rolled slot winners", rw.url === "/v2/avatar/set-wearing-assets" && rwIds.includes(104) && rwIds.length === 3 && realWrites() === rBeforeApply + 1, JSON.stringify(rwIds));

  // every write we saw was one of the six allowed endpoints
  check("B: every state-changing request went to the six whitelisted endpoints", writes.every((w) => /^\/(v2\/avatar\/set-wearing-assets|v2\/avatar\/set-body-colors|v1\/avatar\/set-scales|v1\/avatar\/set-player-avatar-type|v3\/outfits\/create|v3\/outfits\/\d+)$/.test(w.url)));
  check("B: total confirmed writes = 4 (wear) + 1 (save) + 1 (replace) + 1 (plan) + 1 (swap) + 1 (scales) + 2 (colours) + 1 (roller) = 12", realWrites() === 12, String(realWrites()));

  // ── Phase C: logged out ────────────────────────────────────────────────────
  AV.__fail = true; const wbefore = writes.length;
  await open(page); await page.click("#rx-av [data-rx=open]"); await page.waitForSelector("#rx-av .rx-err", { timeout: 8000 });
  check("C: a failing avatar API shows a clear message instead of a broken panel", /Could not load your avatar/.test(await txt(page, "#rx-av .rx-panel")));
  check("C: nothing written while failing", writes.length === wbefore);
  AV.__fail = false;
  // master switch off -> no launcher
  await setSettings({ "avatar.tools": false }); await page.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await settle(page, 1200);
  check("master setting off: no launcher on the page", (await page.$$("#rx-av")).length === 0);
  const ownLeaks = leaks.filter((u) => !/user-profile-api\/v1\/user\/profiles\/get-profiles/.test(u)); // that one is plus.ts (another bundle) probing Plus status on this page
  check("every Roblox request outside www was stubbed (nothing left the sandbox; plus.ts' own profile probe ignored)", ownLeaks.length === 0, ownLeaks.join(" "));
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
