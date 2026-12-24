// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-avatargrid.mjs
// MOCK ONLY: "Equip multiple accessories in the editor" (avatar.gridMulti) and the "Advanced" panel (avatar.advanced) on a stand-in /my/avatar.
// The page copies Roblox's card markup (live 2026-12-19: li.item-card > ... > a.item-card-thumb-container > .item-card-thumb + .item-card-caption >
// a.item-card-name-link) and runs a small React-like stand-in for Roblox's editor: it reads v2/avatar/avatar once, keeps its OWN worn list,
// and on any click on a card (picture or name) swaps the same-type item and POSTs its whole list to v2 set-wearing-assets (CSRF handshake),
// over XHR (or fetch with ?io=fetch). Its own check marks are .item-card-equipped. ROXTRA's page-world fixer (content/avatar-main.js) must keep
// the other accessories. Every avatar API is stubbed; anything else outside www is aborted and fails the run.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { answer, closeWelcome, steps } from "./discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-avg-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
ctx.setDefaultTimeout(15_000); ctx.setDefaultNavigationTimeout(30_000);
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const step = steps(check, () => ctx.pages().at(-1)); // a step that stops is one FAIL, and the next one starts
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx);
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);

// ── mock world ──
const TYPES = { 8: "Hat", 11: "Shirt", 41: "Hair Accessory", 42: "Face Accessory", 43: "Neck Accessory", 44: "Shoulder Accessory", 45: "Front Accessory", 46: "Back Accessory", 47: "Waist Accessory", 61: "Emote Animation", 65: "Shirt Accessory", 67: "Jacket Accessory" };
const ITEMS = { 101: [8, "Cool Cap"], 201: [8, "Red Fedora"], 202: [8, "Top Hat"], 203: [42, "Round Glasses"], 104: [11, "Old Shirt"], 301: [11, "New Shirt"], 106: [65, "Layered Tee"], 107: [67, "Jacket"], 108: [67, "Second Jacket"],
  ...Object.fromEntries([41, 42, 43, 44, 45, 46, 47, 8, 8].map((t, i) => [401 + i, [t, "Filler " + (i + 1)]])), 500: [43, "Eleventh Scarf"], 601: [8, "Ears"], 602: [8, "Traffic Cone"] };
const asset = (id, extra = {}) => ({ id, name: ITEMS[id][1], assetType: { id: ITEMS[id][0], name: TYPES[ITEMS[id][0]] }, currentVersionId: id * 10, ...extra });
const START = () => [asset(101), asset(104), asset(106, { meta: { order: 10, version: 1 } }), asset(107, { meta: { order: 12, version: 1 } })];
// whole, as Roblox answers: half an avatar is an error to the new build, never "no colours" (DECISIONS.md, decision 40)
const AV = { playerAvatarType: "R15", bodyColor3s: Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((p) => [p + "Color3", "FFCC99"])), scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, assets: START(), emotes: [] };
const bound = (p, r, s) => ({ position: { xPosition: p, yPosition: p, zPosition: p }, rotation: { xRotation: r, yRotation: r, zRotation: r }, scale: { xScale: s, yScale: s, zScale: s } });
const RULES = { wearableAssetTypes: [[2, 1], [8, 3], [11, 1], [12, 1], [41, 1], [42, 1], [43, 1], [44, 1], [45, 1], [46, 1], [47, 1], [61, 0], [64, 1], [65, 1], [66, 1], [67, 1], [68, 1], [69, 1], [70, 1], [71, 1], [72, 1]].map(([id, maxNumber]) => ({ id, name: TYPES[id] ?? "T" + id, maxNumber })),
  accessoryRefinementTypes: [8, 42, 43, 44, 45, 46], accessoryRefinementLowerBounds: { Hat: bound(-0.25, -30, 0.8) }, accessoryRefinementUpperBounds: { Hat: bound(0.25, 30, 1.2) } };
const writes = []; let catalogPosts = 0, wearMode = "ok", outfitWears = 0;
const leaks = [], errs = [];
const card = (id, type = "Asset", name = ITEMS[id]?.[1] ?? "Outfit " + id) => `<li class="list-item item-card seven-column"><div></div><div class="item-card-container remove-panel"><div class="item-card-link"><a class="item-card-thumb-container" data-item-name="${name}" data-availability-status="Available"><div class="item-card-thumb" data-thumbnail-target-id="${id}" data-thumbnail-type="${type}"><span class="thumbnail-2d-container"><img alt="" style="width:92px;height:92px;background:#ccc"></span></div></a><div class="item-card-caption"><a class="item-card-name-link"><div class="item-card-name">${name}</div></a></div></div></div></li>`;
// the stand-in for Roblox's React editor (stale by design: it only ever trusts its own list, one item per type)
const EDITOR = `<script>
const ITEMS = ${JSON.stringify(ITEMS)}, LAY = [64,65,66,67,68,69,70,71,72], IO = (/io=(\\w+)/.exec(location.search) || [])[1] || "v4", FETCH = IO !== "xhr";
let state = [], token = "";
async function io(method, url, body) {
  if (FETCH) { const r = await fetch(url, { method, credentials: "include", headers: { "content-type": "application/json", ...(token ? { "x-csrf-token": token } : {}) }, body }); return { status: r.status, csrf: r.headers.get("x-csrf-token"), text: await r.text() }; }
  return new Promise((res) => { const x = new XMLHttpRequest(); x.open(method, url); x.withCredentials = true; x.setRequestHeader("content-type", "application/json"); if (token) x.setRequestHeader("x-csrf-token", token);
    x.onloadend = () => res({ status: x.status, csrf: x.getResponseHeader("x-csrf-token"), text: x.responseText }); x.send(body ?? null); });
}
async function post(url, body, method = "POST") { let r = await io(method, url, JSON.stringify(body)); if (r.status === 403 && r.csrf) { token = r.csrf; r = await io(method, url, JSON.stringify(body)); } return r; }
// like Roblox's: the grid's item list (avatar-inventory, itemSubType = asset type); 500 is left out so the type-from-swap inference is exercised
io("GET", "https://avatar.roblox.com/v1/avatar-inventory?sortOption=1&pageLimit=50");
async function load() { const r = await io("GET", "https://avatar.roblox.com/" + (IO === "v4" ? "v4/avatar" : "v2/avatar/avatar")); const j = JSON.parse(r.text); state = (j.avatarModel ? j.avatarModel.assets : j.assets).map((a) => ({ id: a.id, assetType: a.assetType, ...(a.meta ? { meta: a.meta } : {}) })); paint(); }
function paint() { for (const li of document.querySelectorAll("li.item-card")) { const id = +li.querySelector("[data-thumbnail-target-id]").dataset.thumbnailTargetId; li.querySelector(".item-card-equipped")?.remove();
  if (state.some((a) => a.id === id)) li.querySelector(".item-card-thumb").append(Object.assign(document.createElement("span"), { className: "item-card-equipped" })); } }
document.getElementById("content").addEventListener("click", async (e) => {
  const li = e.target.closest("li.item-card"); if (!li || !e.target.closest(".item-card-link,.item-card-caption")) return;
  const th = li.querySelector("[data-thumbnail-target-id]"), id = +th.dataset.thumbnailTargetId;
  (window.__native = window.__native || []).push(id);
  if (th.dataset.thumbnailType === "Outfit") { await post("https://avatar.roblox.com/v1/outfits/" + id + "/wear", {}); await load(); return; }
  const t = ITEMS[id][0]; let next;
  const hats = state.filter((a) => a.assetType.id === 8);
  // live quirk 2026-12-19: over its 3-hat cap Roblox's editor answers a take-off click with its own capped list (last 3 hats, clicked one kept)
  if (/quirk/.test(location.search) && hats.length > 3 && state.some((a) => a.id === id)) next = state.filter((a) => a.assetType.id !== 8 || hats.slice(-3).includes(a));
  else if (state.some((a) => a.id === id)) next = state.filter((a) => a.id !== id);
  else { const max = t === 8 && /hats=3/.test(location.search) ? 3 : 1, same = state.filter((a) => a.assetType.id === t), drop = new Set(same.slice(max - 1).map((a) => a.id));
    next = state.filter((a) => !drop.has(a.id)); const it = { id, assetType: { id: t, name: "" } };
    if (LAY.includes(t)) it.meta = { order: Math.max(0, ...next.filter((a) => a.meta).map((a) => a.meta.order)) + 1, version: 1 }; next.push(it); }
  state = next; paint();
  // live 2026-12-19: Roblox's editor sends PATCH v4/avatar with ids only
  const r = IO === "v4" ? await post("https://avatar.roblox.com/v4/avatar", { updateTypes: ["UpdateAssets"], avatarDefinition: { updateAvatarModel: { assets: next.map((a) => ({ id: a.id, ...(a.meta ? { meta: a.meta } : {}) })) } } }, "PATCH")
    : await post("https://avatar.roblox.com/v2/avatar/set-wearing-assets", { assets: next });
  window.__lastStatus = r.status;
});
load();
// like Roblox: Redraw re-reads the avatar, but the editor keeps its own worn list
document.querySelector(".redraw-line a").addEventListener("click", () => io("GET", "https://avatar.roblox.com/" + (IO === "v4" ? "v4/avatar" : "v2/avatar/avatar")));
</` + `script>`;
const PAGE_HTML = `<!doctype html><title>Avatar</title><meta name="user-data" data-userid="10" data-name="me" data-displayname="me"><body style="font:16px sans-serif">
<div id="content"><div class="avatar-preview"><div class="thumbnail-holder" style="width:300px;height:300px;background:#eee"></div>
<div class="redraw-line text-secondary">Avatar isn't loading correctly? <a class="text-link" onclick="window.__redraws=(window.__redraws||0)+1">Redraw</a></div></div>
<div id="horizontal-tabs" class="rbx-tabs-horizontal"><ul class="nav nav-tabs"><li>Recent</li><li>Accessories</li></ul></div>
<ul class="item-cards-stackable" id="recent" style="display:flex;flex-wrap:wrap;gap:6px;list-style:none;padding:0">${[101, 201, 202, 104, 301, 108, 500].map((id) => card(id)).join("")}${card(9001, "Outfit", "My Outfit")}</ul><ul class="item-cards-stackable" id="more" style="display:flex;list-style:none;padding:0">${card(602)}</ul></div>${EDITOR}</body>`;
const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });

async function setup(page) {
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => { leaks.push(r.request().url()); r.abort(); });
  await page.route("https://www.roblox.com/my/avatar**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: PAGE_HTML }));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "me" }));
  await page.route(/thumbnails\.roblox\.com\/v1\/users\/outfits\?/, (r) => json(r, { data: [{ targetId: 9001, state: "Completed", imageUrl: "https://t0.rbxcdn.com/x.png" }] }));
  await page.route("https://avatar.roblox.com/v1/avatar-rules", (r) => json(r, RULES));
  await page.route("https://avatar.roblox.com/v2/avatar/avatar", (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: cors }) : json(r, AV));
  await page.route("https://avatar.roblox.com/v1/outfits/9001/wear", (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); if (!r.request().headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok-avatar" }); outfitWears++; AV.assets = [asset(203), asset(301)]; json(r, { success: true }); });
  await page.route("https://catalog.roblox.com/v1/catalog/items/details", (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (!req.headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok-catalog" });
    catalogPosts++;
    json(r, { data: req.postDataJSON().items.filter((i) => ITEMS[i.id]).map((i) => ({ id: i.id, itemType: "Asset", assetType: ITEMS[i.id][0], name: ITEMS[i.id][1] })) });
  });
  await page.route(/^https:\/\/avatar\.roblox\.com\/v1\/avatar-inventory\?/, (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: cors })
    : json(r, { avatarInventoryItems: Object.entries(ITEMS).filter(([id]) => id !== "500").map(([id, [t, n]]) => ({ itemId: +id, itemName: n, itemCategory: { itemType: 1, itemSubType: t } })), nextPageToken: null }));
  await page.route("https://avatar.roblox.com/v4/avatar", (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (req.method() === "GET") return json(r, { avatarModel: { scales: {}, playerAvatarType: "R15", bodyColors: {}, assets: AV.assets }, avatarConfigurations: null });
    if (req.method() !== "PATCH") return r.abort();
    const body = req.postDataJSON(), rec = { csrf: !!req.headers()["x-csrf-token"], v4: true, body: { assets: body.avatarDefinition.updateAvatarModel.assets } };
    writes.push(rec);
    if (!rec.csrf) return json(r, {}, 403, { "x-csrf-token": "tok-avatar" });
    if (wearMode === "invalid") return json(r, { errors: [{ code: 1, message: "invalid" }] }, 400);
    AV.assets = rec.body.assets.map((a) => ({ ...a, name: ITEMS[a.id]?.[1] ?? "Item " + a.id, assetType: { id: ITEMS[a.id]?.[0] ?? 1, name: TYPES[ITEMS[a.id]?.[0]] ?? "T" } }));
    json(r, {});
  });
  await page.route("https://avatar.roblox.com/v2/avatar/set-wearing-assets", (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const rec = { csrf: !!req.headers()["x-csrf-token"], body: req.postDataJSON() };
    writes.push(rec);
    if (!rec.csrf) return json(r, {}, 403, { "x-csrf-token": "tok-avatar" });
    if (wearMode === "invalid") return json(r, { invalidAssets: [], invalidAssetIds: rec.body.assets.filter((a) => a.id === 202).map((a) => a.id), success: false });
    AV.assets = rec.body.assets.map((a) => ({ ...a, name: ITEMS[a.id]?.[1] ?? "Item " + a.id, assetType: { id: ITEMS[a.id]?.[0] ?? 1, name: TYPES[ITEMS[a.id]?.[0]] ?? "T" } }));
    json(r, { invalidAssets: [], invalidAssetIds: [], success: true });
  });
}
const real = () => writes.filter((w) => w.csrf);
const lastIds = () => real().at(-1)?.body.assets.map((a) => a.id).sort((a, b) => a - b).join();
const serverIds = () => AV.assets.map((a) => a.id).sort((a, b) => a - b).join();
const native = (p) => p.evaluate(() => (window.__native ?? []).join());
const clickCard = (p, id) => p.click(`#recent .item-card-thumb[data-thumbnail-target-id="${id}"] img`);
const clickName = (p, id) => p.click(`#recent li.item-card:has(.item-card-thumb[data-thumbnail-target-id="${id}"]) a.item-card-name-link`);
const waitWrites = (p, n) => new Promise((res) => { const t0 = Date.now(); const tick = () => (real().length >= n || Date.now() - t0 > 6000 ? setTimeout(res, 250) : setTimeout(tick, 50)); tick(); });
const open = async (p, q = "") => { await p.goto("https://www.roblox.com/my/avatar" + q, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(700); };
const marks = (p) => p.$$eval("#recent li.item-card", (l) => l.map((x) => x.dataset.rxWorn ?? "-").join());
const accCount = () => AV.assets.filter((a) => [8, 41, 42, 43, 44, 45, 46, 47].includes(ITEMS[a.id]?.[0])).length;

try {
  await setSettings({ "avatar.studio": false, "avatar.aved": false, "avatar.quick": false }); // avatar.quick has its own suite (e2e-avside.mjs); this file tests Roblox's own grid + the Advanced panel; the staged ROXTRA editor is test/e2e-aved.mjs
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(e.message));
  await setup(page);
  let w1, panel, adv, ask, press, n3;

  // the three ways Roblox sends it
  await step("the three ways Roblox sends it", async () => {
  for (const io of ["v4", "xhr", "fetch"]) await step(`[${io}] hats and a shirt`, async () => { // v4 = Roblox's live transport (fetch PATCH v4/avatar, ids only); xhr / fetch = v2 set-wearing-assets
    AV.assets = START(); const w0 = real().length;
    await open(page, "?io=" + io);
    check(`[${io}] load: nothing written, no catalog lookups`, real().length === w0 && catalogPosts === 0);
    // 1. 2nd hat (picture click): Roblox's editor swaps 101 out; the fixer keeps it
    await clickCard(page, 201); await waitWrites(page, w0 + 1);
    check(`[${io}] 2nd hat: server wears BOTH hats + everything else`, serverIds() === "101,104,106,107,201", serverIds());
    check(`[${io}] 2nd hat: Roblox's own handler did the click (one native click, one corrected request)`, (await native(page)) === "201" && real().length === w0 + 1, await native(page));
    // 2. 3rd hat via the NAME link (Roblox's editor still thinks only 201 is worn)
    await clickName(page, 202); await waitWrites(page, w0 + 2);
    check(`[${io}] 3rd hat (name click): three hats worn`, serverIds() === "101,104,106,107,201,202", serverIds());
    // 3. Roblox's later own change (a shirt) from its stale list does not drop the extra hats
    await clickCard(page, 301); await waitWrites(page, w0 + 3);
    check(`[${io}] shirt from Roblox's stale list: shirt replaced, all three hats kept`, serverIds() === "101,106,107,201,202,301", serverIds());
    await page.waitForTimeout(450);
    const m = await marks(page);
    check(`[${io}] check marks from the real list: 101,201,202 worn, old shirt off, new shirt on, outfit untouched`, m === "1,1,1,0,1,0,0,-", m);
    check(`[${io}] Roblox's stale check mark hidden on ROXTRA-marked cards`, await page.evaluate(() => { const e = document.querySelector('li.item-card[data-rx-worn] .item-card-equipped'); return !e || getComputedStyle(e).display === "none"; }));
    check(`[${io}] Roblox's Redraw pressed after corrected writes`, (await page.evaluate(() => window.__redraws ?? 0)) >= 1);
    // 4. unequip a worn extra Roblox thinks is off (its editor "adds" it): it comes off, nothing else
    await clickCard(page, 101); await waitWrites(page, w0 + 4);
    check(`[${io}] unequip an extra hat Roblox thinks is off: only it comes off`, serverIds() === "106,107,201,202,301", serverIds());
    // 5. unequip one Roblox knows about
    await clickCard(page, 202); await waitWrites(page, w0 + 5);
    check(`[${io}] unequip a hat Roblox knows: only it comes off`, serverIds() === "106,107,201,301", serverIds());
    await page.waitForTimeout(450);
    const m2 = await marks(page);
    check(`[${io}] marks follow (201 + shirt only)`, /^0,1,0,0,1,/.test(m2) || m2.startsWith("-,1,-"), m2);
  });
  });

  // 5b. two quick clicks (the second is sent before the first is answered): both hats stay
  await step("5b. two quick clicks (the second is sent before the first is answered)", async () => {
  AV.assets = START(); await open(page); w1 = real().length;
  await clickCard(page, 201); await clickName(page, 202); await waitWrites(page, w1 + 2);
  check("quick double click: all three hats worn", serverIds() === "101,104,106,107,201,202", serverIds());
  });

  // 5c. live 2026-12-19 (owner's Brave): Roblox's editor keeps 3 hats. 4 hats + waist worn, add a 5th, Redraw (Roblox re-reads, keeps its own
  //     list), take the 5th off again -> the other 4 hats must stay
  await step("5c. live 2026-12-19 (owner's Brave): Roblox's editor keeps 3 hats. 4 h", async () => {
  AV.assets = [asset(101), asset(201), asset(202), asset(601), asset(407)]; await open(page, "?hats=3"); w1 = real().length;
  await page.click('#more .item-card-thumb[data-thumbnail-target-id="602"] img'); await waitWrites(page, w1 + 1); await page.waitForTimeout(500);
  check("live seq: 5th hat added, all five worn", serverIds() === "101,201,202,407,601,602", serverIds());
  check("live seq: the 5th hat card is ticked", (await page.$eval('#more li.item-card', (li) => li.dataset.rxWorn)) === "1");
  await page.click('#more .item-card-thumb[data-thumbnail-target-id="602"] img'); await waitWrites(page, w1 + 2);
  check("live seq: taking the 5th off leaves the other four hats + waist", serverIds() === "101,201,202,407,601", serverIds());
  });
  // and a later stale write from Roblox (a shirt) keeps them too
  await step("and a later stale write from Roblox (a shirt) keeps them too", async () => {
  await clickCard(page, 301); await waitWrites(page, w1 + 3);
  check("live seq: a later shirt click keeps all four hats", serverIds() === "101,201,202,301,407,601", serverIds());
  });

  // 5d. live 2026-12-19 (coordinator retest): 7 hats worn, a take-off click on the cone; Roblox sends its capped 3-hat list still holding the cone
  await step("5d. live 2026-12-19 (coordinator retest): 7 hats worn, a take-off clic", async () => {
  AV.assets = [101, 201, 202, 601, 408, 409, 602].map((id) => asset(id)).concat(asset(407)); await open(page, "?hats=3&quirk=1"); w1 = real().length;
  await page.click('#more .item-card-thumb[data-thumbnail-target-id="602"] img'); await waitWrites(page, w1 + 1);
  check("7 hats, take-off click on one: only it comes off, the six others stay", serverIds() === "101,201,202,407,408,409,601", serverIds());
  await page.waitForTimeout(450);
  check("7 hats: the cone card is no longer ticked", (await page.$eval('#more li.item-card', (li) => li.dataset.rxWorn)) === "0");
  });

  // 6. layered: a second jacket stacks on top of the first (Roblox's editor would swap)
  await step("6. layered: a second jacket stacks on top of the first (Roblox's edito", async () => {
  AV.assets = START(); await open(page); w1 = real().length;
  await clickCard(page, 108); await waitWrites(page, w1 + 1);
  const lw = real().at(-1).body.assets; const ord = (id) => lw.find((a) => a.id === id)?.meta?.order;
  check("layered: both jackets worn, the new one drawn outermost, kept meta", serverIds() === "101,104,106,107,108" && ord(108) > ord(107) && ord(107) === 12 && ord(106) === 10, JSON.stringify(lw));
  });

  // 7. limits: ten accessories worn; Roblox's swap of the same-type scarf is honoured (never 11)
  await step("7. limits: ten accessories worn; Roblox's swap of the same-type scarf ", async () => {
  AV.assets = [401, 402, 403, 404, 405, 406, 407, 408, 409].map((id) => asset(id)).concat(asset(201));
  await open(page); w1 = real().length;
  await clickCard(page, 500); await waitWrites(page, w1 + 1);
  check("limit: still 10 accessories, the neck slot swapped as Roblox asked", accCount() === 10 && AV.assets.some((a) => a.id === 500) && !AV.assets.some((a) => a.id === 403), serverIds());
  });

  // 8. outfit card: Roblox's own wear-outfit route, its list is then the truth; the next hat goes on top of the OUTFIT
  await step("8. outfit card: Roblox's own wear-outfit route, its list is then the t", async () => {
  AV.assets = START(); await open(page); w1 = real().length;
  await page.click('#recent .item-card-thumb[data-thumbnail-target-id="9001"] img'); await page.waitForTimeout(700);
  check("outfit: Roblox's handler wore it, no set-wearing-assets", outfitWears === 1 && real().length === w1);
  await clickCard(page, 201); await waitWrites(page, w1 + 1);
  check("after the outfit: a hat is added to the outfit's items only (nothing from before comes back)", serverIds() === "201,203,301", serverIds());
  });

  // 9. Roblox refuses: nothing breaks, the fixer re-reads
  await step("9. Roblox refuses: nothing breaks, the fixer re-reads", async () => {
  AV.assets = START(); await open(page); w1 = real().length; wearMode = "invalid";
  await clickCard(page, 202); await waitWrites(page, w1 + 1); wearMode = "ok";
  check("refused write: server untouched", serverIds() === "101,104,106,107", serverIds());
  });

  // 10. a spoofed page event cannot inject marks
  await step("10. a spoofed page event cannot inject marks", async () => {
  const mk0 = await marks(page), rd0 = await page.evaluate(() => window.__redraws ?? 0);
  await page.evaluate(() => document.dispatchEvent(new CustomEvent("rx-gm-5c1e83-p", { detail: JSON.stringify({ t: "worn", ids: ["<img>"], div: true, fix: true }) })));
  await page.evaluate(() => document.dispatchEvent(new CustomEvent("rx-gm-5c1e83-p", { detail: { t: "worn", ids: [1], div: true, fix: true } })));
  await page.waitForTimeout(300);
  check("bad page messages ignored (no marks, no Redraw)", (await marks(page)) === mk0 && (await page.evaluate(() => window.__redraws ?? 0)) === rd0, await marks(page));
  await page.screenshot({ path: path.join(OUT, "avatargrid-cards.png") });
  });

  // 8. Advanced panel
  await step("8. Advanced panel", async () => {
  panel = page.locator("#rx-adv"), adv = panel.getByRole("button", { name: "Advanced", exact: true }), ask = page.getByRole("alertdialog"), press = (name) => panel.getByRole("button", { name, exact: true }).click();
  await adv.waitFor({ timeout: 8000 }).catch(() => null);
  const advPos = await page.evaluate(() => { const b = document.querySelector("#rx-adv"); return { after: b?.previousElementSibling?.classList.contains("redraw-line") }; });
  check("Advanced: button right under the Redraw line", await adv.isVisible() && advPos.after, JSON.stringify(advPos));
  AV.assets = START(); await open(page); n3 = real().length;
  await adv.click(); await page.waitForSelector("#rx-adv [data-rx=adv-item]", { timeout: 8000 }); await page.waitForTimeout(400);
  check("Advanced: worn list shows 4 items, opening sent nothing", (await page.$$("#rx-adv [data-rx=adv-item]")).length === 4 && real().length === n3);
  await panel.getByLabel("Item links or IDs").fill("202, https://www.roblox.com/catalog/203/Round-Glasses 999999 https://www.roblox.com/bundles/77/x");
  await panel.getByRole("button", { name: /^Wear/ }).click(); await ask.waitFor();
  check("Wear by ID: asks first and names both items, nothing sent yet", /Top Hat/.test(await ask.innerText()) && /Round Glasses/.test(await ask.innerText()) && real().length === n3, await ask.innerText());
  await answer(ask, /^Wear/); await waitWrites(page, n3 + 1);
  await panel.getByRole("status").filter({ hasText: "Round Glasses" }).waitFor({ timeout: 5000 }).catch(() => {});
  const st8 = [...await panel.getByRole("status").allInnerTexts(), ...await panel.getByRole("alert").allInnerTexts()].join(" ");
  check("Wear by ID: one write with both new items on top of the 4 worn", lastIds() === "101,104,106,107,202,203", lastIds());
  check("Wear by ID: names + errors for the unknown id and the bundle", /Top Hat/.test(st8) && /Round Glasses/.test(st8) && /#999999: not found/.test(st8) && /Bundle 77/.test(st8), st8);
  await page.waitForTimeout(300);
  check("Wear by ID: list refreshed (6 rows)", (await page.$$("#rx-adv [data-rx=adv-item]")).length === 6);
  });
  // remove
  await step("remove", async () => {
  await press("Take off Round Glasses"); await waitWrites(page, n3 + 2);
  check("Remove: only that item comes off", lastIds() === "101,104,106,107,202", lastIds());
  });
  // layered order: tee (inner) moves outward
  await step("layered order: tee (inner) moves outward", async () => {
  await page.waitForTimeout(300);
  await panel.getByRole("button", { name: "Move Layered Tee", exact: true }).focus(); for (const k of ["Space", "ArrowUp", "Space"]) { await page.keyboard.press(k); await page.waitForTimeout(250); } // the grip, with the keyboard. The outermost stands on top
   await waitWrites(page, n3 + 3);
  const lw2 = real().at(-1).body.assets; const ord2 = (id) => lw2.find((a) => a.id === id)?.meta?.order;
  check("Layer order: tee now drawn over the jacket, full layered meta", ord2(106) > ord2(107) && lw2.find((a) => a.id === 106).meta.puffiness === 1, JSON.stringify(lw2));
  });
  // accessory adjust: hat 101, values clamped to the avatar-rules bounds
  await step("accessory adjust: hat 101, values clamped to the avatar-rules bounds", async () => {
  await page.waitForTimeout(300);
  check("Adjust: offered for the hat, not for the shirt", await panel.getByRole("button", { name: "Adjust Cool Cap" }).count() === 1 && await panel.getByRole("button", { name: "Take off Old Shirt" }).count() === 1 && await panel.getByRole("button", { name: "Adjust Old Shirt" }).count() === 0);
  await press("Adjust Cool Cap"); await page.waitForTimeout(500);
  });
  // the sliders with the keyboard: `n` steps, or End for as far as it goes
  await step("the sliders with the keyboard: `n` steps, or End for as far as it goes", async () => {
  const slide = async (what, axis, key, n = 1) => { await panel.getByRole("radio", { name: what }).click(); await page.waitForTimeout(500); await panel.locator("input[type=range]").nth("XYZ".indexOf(axis)).focus(); for (let i = 0; i < n; i++) await page.keyboard.press(key); };
  await slide("Move", "Y", "ArrowRight", 10); await slide("Turn", "Z", "End"); await slide("Size", "X", "ArrowRight", 10);
  const n4 = real().length;
  await press("Apply"); await waitWrites(page, n4 + 1);
  const hat = real().at(-1).body.assets.find((a) => a.id === 101);
  check("Adjust: v2 set-wearing-assets meta position/rotation/scale, clamped (rotation ends at 30)", hat.meta.version === 1 && hat.meta.position.Y > 0 && hat.meta.position.Y <= 0.25 && hat.meta.scale.X > 1 && hat.meta.scale.X <= 1.2 && JSON.stringify([hat.meta.position.X, hat.meta.position.Z, hat.meta.rotation, hat.meta.scale.Y, hat.meta.scale.Z]) === JSON.stringify([0, 0, { X: 0, Y: 0, Z: 30 }, 1, 1]), JSON.stringify(hat));
  check("Advanced: no untrusted click can write (button.click() from the page)", await panel.getByRole("button", { name: /^Take off / }).evaluateAll(async (l) => { l[0].click(); await new Promise((r) => setTimeout(r, 600)); return l.length; }) > 0 && real().length === n4 + 1);
  await page.screenshot({ path: path.join(OUT, "avatargrid-advanced.png") });
  });

  // 11. BREAK TEST: the fix off (avatar.gridMulti false) -> Roblox's stale editor drops the first hat (this suite's checks would fail)
  await step("11. BREAK TEST: the fix off (avatar.gridMulti false) -> Roblox's stale", async () => {
  await setSettings({ "avatar.gridMulti": false, "avatar.advanced": false });
  AV.assets = START(); await open(page); const n5 = real().length;
  await clickCard(page, 201); await waitWrites(page, n5 + 1);
  check("BREAK: without the fixer the 2nd hat REPLACES the first (proves the checks above can fail)", serverIds() === "104,106,107,201", serverIds());
  check("off: no Advanced button, no ROXTRA marks", !(await page.$("#rx-adv")) && !(await page.$("#recent li.item-card[data-rx-worn]")));
  });

  check("every Roblox request outside www was stubbed", leaks.length === 0, leaks.join(" "));
  check("every write carried the whole list to the one endpoint", real().every((w) => Array.isArray(w.body.assets)));
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
