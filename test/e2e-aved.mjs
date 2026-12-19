// MOCK ONLY: the ROXTRA avatar editor (avatar.aved, src/content/aved.ts) on a stand-in /my/avatar laid out like Roblox's (left column with
// .thumbnail-holder + Redraw line, right column with #horizontal-tabs and the item grid; docs/port/specs/live-selectors.md). Every Roblox API and
// the CDN are stubbed (3D model: test/fixtures/avatar3d/fixture.mjs with two `g Handle<n>` accessory parts). Checks: it mounts in place of
// Roblox's picture, selecting an accessory opens its card + gizmo, sliders / gizmo drags / card clicks change ONLY the preview (no write),
// Undo / Redo / Discard send nothing, Save sends exactly ONE set-wearing-assets with the clamped meta, light + dark, nothing over the chat,
// fallbacks (setting off, avatar unreadable) leave Roblox's editor (and the Advanced button) as they were.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { makeAvatarFixture } from "./fixtures/avatar3d/fixture.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-aved-")), { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token,retry-after", "content-type": "application/json" };
const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);

// ── mock world ──
const FX = makeAvatarFixture({ handles: true, name: "aved" });
const TYPES = { 8: "Hat", 11: "Shirt", 42: "Face Accessory", 41: "Hair Accessory", 65: "Shirt Accessory", 51: "Idle Animation" };
const ITEMS = { 101: [8, "Cool Cap"], 203: [42, "Round Glasses"], 104: [11, "Old Shirt"], 106: [65, "Layered Tee"], 201: [8, "Red Fedora"], 301: [11, "New Shirt"], 401: [41, "Long Hair"], 9001: [0, "My Outfit"] };
const asset = (id, extra = {}) => ({ id, name: ITEMS[id][1], assetType: { id: ITEMS[id][0], name: TYPES[ITEMS[id][0]] }, currentVersionId: id * 10, ...extra });
const START = () => [asset(101), asset(203), asset(104), asset(106, { meta: { order: 10, version: 1 } })];
const AV = { playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: { headColor3: "FFCC99", torsoColor3: "FFCC99", rightArmColor3: "FFCC99", leftArmColor3: "FFCC99", rightLegColor3: "FFCC99", leftLegColor3: "FFCC99" }, assets: START(), emotes: [] };
const bound = (p, r, s) => ({ position: { xPosition: p, yPosition: p, zPosition: p }, rotation: { xRotation: r, yRotation: r, zRotation: r }, scale: { xScale: s, yScale: s, zScale: s } });
const RULES = { wearableAssetTypes: [[2, 1], [8, 3], [11, 1], [12, 1], [41, 1], [42, 1], [43, 1], [44, 1], [45, 1], [46, 1], [47, 1], [51, 1], [61, 0], [64, 1], [65, 1], [66, 1], [67, 1]].map(([id, maxNumber]) => ({ id, name: TYPES[id] ?? "T" + id, maxNumber })),
  accessoryRefinementTypes: [8, 42, 43, 44, 45, 46], accessoryRefinementLowerBounds: { Hat: bound(-0.25, -30, 0.8), FaceAccessory: bound(-0.25, -30, 0.8) }, accessoryRefinementUpperBounds: { Hat: bound(0.25, 30, 1.2), FaceAccessory: bound(0.25, 30, 1.2) } };
const st = { writes: [], outfits: [], renders: [], otherWrites: [], others: new Set(), avatarFail: false };
const TABS = ["Recent", "Avatars", "Body", "Makeup", "Clothing", "Special", "Accessories", "Animations", "Emotes", "Backgrounds"];
const card = (id, type = "Asset") => `<li class="list-item item-card seven-column"><div></div><div class="item-card-container remove-panel"><div class="item-card-link"><a class="item-card-thumb-container" data-item-name="${ITEMS[id][1]}" data-availability-status="Available" onclick="(window.__native=window.__native||[]).push(${id})"><div class="item-card-thumb" data-thumbnail-target-id="${id}" data-thumbnail-type="${type}"><span class="thumbnail-2d-container"><img alt="" style="width:92px;height:92px;background:#ccc"></span></div></a><div class="item-card-caption"><a class="item-card-name-link"><div class="item-card-name">${ITEMS[id][1]}</div></a></div></div></div></li>`;
const THEME = (dark) => `:root{--color-surface-0:${dark ? "#121215" : "#fff"};--color-surface-100:${dark ? "#191a1f" : "#f7f7f8"};--color-surface-200:${dark ? "#202227" : "#fff"};--color-content-default:${dark ? "#d5d7dd" : "#393b3d"};--color-content-emphasis:${dark ? "#f7f7f8" : "#202227"}}`;
const PAGE_HTML = `<!doctype html><html><head><title>Avatar</title><meta name="user-data" data-userid="10" data-name="me"><style id="theme">${THEME(false)}</style></head>
<body class="rbx-body light-theme" style="margin:0;font:16px sans-serif;background:var(--color-surface-0);color:var(--color-content-default)">
<div id="header" style="height:56px"></div>
<div id="content" style="max-width:1080px;margin:0 auto;padding:12px;display:flex;gap:18px;align-items:flex-start">
 <div class="left-wrapper" style="width:340px;flex:none">
  <div class="avatar-preview"><div class="thumbnail-holder" style="width:300px;height:300px;background:#eee"></div>
   <div class="redraw-line text-secondary">Avatar isn't loading correctly? <a class="text-link" onclick="window.__redraws=(window.__redraws||0)+1">Redraw</a></div></div>
  <div class="avatar-type-toggle"><button type="button">R6</button><button type="button">R15</button></div>
 </div>
 <div class="right-wrapper" style="flex:1;min-width:0">
  <div id="horizontal-tabs" class="rbx-tabs-horizontal"><ul class="nav nav-tabs" style="display:flex;flex-wrap:wrap;gap:4px;list-style:none;padding:0">${TABS.map((t) => `<li class="rbx-tab"><a class="rbx-tab-heading"><span class="text-lead">${t}</span></a></li>`).join("")}</ul></div>
  <ul class="item-cards-stackable" id="recent" style="display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0">${[201, 301, 401].map((id) => card(id)).join("")}${card(9001, "Outfit")}</ul>
 </div>
</div>
<div id="chat-container" class="chat-container" style="position:fixed;right:6px;bottom:0;width:260px;height:40px;background:#ccc">Chat</div></body></html>`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const files = { mockjson: ["application/json", JSON.stringify(FX.manifest)], thumbpng: ["image/png", PNG], [FX.manifest.obj]: ["text/plain", FX.obj], [FX.manifest.mtl]: ["text/plain", FX.mtl], ...Object.fromEntries(Object.entries(FX.textures).map(([k, b]) => [k, ["image/png", b]])) };

async function setup(page) {
  await page.route((u) => /(^|\.)roblox\.com$/.test(u.hostname) && u.hostname !== "www.roblox.com", (r) => {
    const req = r.request(), u = new URL(req.url());
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const key = u.hostname + u.pathname;
    if (req.method() !== "GET" && !/catalog\.roblox\.com\/v1\/catalog\/items\/details|avatar\.roblox\.com\/v1\/avatar\/render|set-wearing-assets|outfits\/create/.test(key)) st.otherWrites.push(req.method() + " " + key);
    if (key === "users.roblox.com/v1/users/authenticated") return json(r, { id: 10, name: "me", displayName: "me" });
    if (key === "avatar.roblox.com/v1/avatar-rules") return json(r, RULES);
    if (key === "avatar.roblox.com/v2/avatar/avatar") return st.avatarFail ? json(r, { errors: [{ code: 0, message: "down" }] }, 500) : json(r, AV);
    if (key === "avatar.roblox.com/v1/recent-items/all/list") return json(r, { data: [asset(201), asset(401), { id: 9001, name: "My Outfit", type: "Outfit" }, asset(101)].map((a) => ({ type: "Asset", ...a })), total: 4 });
    if (key === "avatar.roblox.com/v1/avatar-inventory") return json(r, { avatarInventoryItems: [301, 401].map((id) => ({ itemId: id, itemName: ITEMS[id][1], itemCategory: { itemType: 1, itemSubType: ITEMS[id][0] } })), nextPageToken: null });
    if (key === "catalog.roblox.com/v1/catalog/items/details") {
      if (!req.headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok" });
      return json(r, { data: req.postDataJSON().items.filter((i) => ITEMS[i.id]?.[0]).map((i) => ({ id: i.id, itemType: "Asset", assetType: ITEMS[i.id][0], name: ITEMS[i.id][1], priceStatus: i.id === 203 ? "Off Sale" : undefined, price: 10 })) });
    }
    if (u.hostname === "thumbnails.roblox.com") { const ids = [...u.searchParams.values()][0]?.split(",").map(Number).filter(Boolean) ?? []; return json(r, { data: ids.map((id) => ({ targetId: id, state: "Completed", imageUrl: "https://t2.rbxcdn.com/thumbpng" })) }); }
    if (key === "avatar.roblox.com/v1/avatar/render") {
      if (!req.headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok" });
      st.renders.push(req.postDataJSON()); return json(r, { targetId: 0, state: "Completed", imageUrl: "https://t1.rbxcdn.com/mockjson" });
    }
    if (key === "avatar.roblox.com/v2/avatar/set-wearing-assets") {
      const rec = { csrf: !!req.headers()["x-csrf-token"], body: req.postDataJSON() }; st.writes.push(rec);
      if (!rec.csrf) return json(r, {}, 403, { "x-csrf-token": "tok" });
      AV.assets = rec.body.assets.map((a) => ({ ...a, name: ITEMS[a.id]?.[1] ?? "Item " + a.id }));
      return json(r, { invalidAssets: [], invalidAssetIds: [], success: true });
    }
    if (key === "avatar.roblox.com/v3/outfits/create") {
      const rec = { csrf: !!req.headers()["x-csrf-token"], body: req.postDataJSON() }; st.outfits.push(rec);
      return rec.csrf ? json(r, { id: 777, name: rec.body.name }) : json(r, {}, 403, { "x-csrf-token": "tok" });
    }
    st.others.add(req.method() + " " + key);
    return json(r, { data: [] });
  });
  await page.route("https://www.roblox.com/**", (r) => r.request().resourceType() === "document" ? r.fulfill({ status: 200, contentType: "text/html", body: PAGE_HTML }) : json(r, { data: [] }));
  await page.route("https://*.rbxcdn.com/*", (r) => {
    const k = new URL(r.request().url()).pathname.slice(1), hit = files[k];
    if (!hit) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": hit[0] }, body: hit[1] });
  });
}
const real = () => st.writes.filter((w) => w.csrf);
const open = async (p) => { await p.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); };
const mounted = (p) => p.waitForSelector("#rx-aved-left [data-rx=aved-wearing] [data-rx=aved-worn]", { timeout: 15000 }).then(() => true, () => false);
const val = (p, sel) => p.$eval(sel, (e) => e.value);
const gizmoO = (p) => p.evaluate(() => { const l = document.querySelector("[data-rx=aved-gizmo] line"); return l ? [Number(l.getAttribute("x1")), Number(l.getAttribute("y1"))] : null; });
const status = (p) => p.$eval("[data-rx=aved-status]", (e) => e.textContent);
const fillNum = async (p, sel, v) => { await p.fill(sel, String(v)); await p.press(sel, "Tab"); await sleep(120); };

const errs = [];
try {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(e.message));
  const reqLog = [], T0 = Date.now(); page.on("request", (r) => reqLog.push((Date.now() - T0) + " " + r.method() + " " + r.url().slice(0, 90))); page.on("requestfinished", (r) => reqLog.push((Date.now() - T0) + " done " + r.url().slice(0, 60))); page.on("console", (m) => { if (m.type() === "error") reqLog.push("console: " + m.text().slice(0, 200)); });
  await setup(page);
  await open(page);

  // ── A. mount ──
  check("A mounts: Currently Wearing tiles appear", await mounted(page));
  const lay = await page.evaluate(() => {
    const L = document.getElementById("rx-aved-left"), R = document.getElementById("rx-aved-right");
    return { leftIn: !!L?.closest(".left-wrapper"), pic: document.querySelector(".thumbnail-holder").getClientRects().length ? "shown" : "none", picHidden: document.querySelector(".avatar-preview")?.hasAttribute("data-rx-aved-hide"),
      r6: getComputedStyle(document.querySelector(".avatar-type-toggle")).display, rightAfterTabs: document.getElementById("horizontal-tabs").nextElementSibling === R,
      icons: document.querySelectorAll("#horizontal-tabs li[data-rx-ico]").length, count: document.querySelector("[data-rx=aved-count]")?.textContent,
      groups: [...document.querySelectorAll("[data-rx=aved-wearing] .rx-ae-sub")].map((e) => e.textContent).join(","), gears: [...document.querySelectorAll("[data-rx=aved-adjust]")].map((b) => b.closest("[data-id]").dataset.id).join(",") };
  });
  check("A layout: editor in Roblox's left column, Roblox's picture + Redraw hidden, R6/R15 kept, right panel right under the tab row", lay.leftIn && lay.pic === "none" && lay.picHidden && lay.r6 !== "none" && lay.rightAfterTabs, JSON.stringify(lay));
  check("A tabs: icons on all 10 of Roblox's tabs", lay.icons === 10, String(lay.icons));
  check("A Currently Wearing: count 4, grouped Clothing / Accessories, adjust (⚙) only on the hat and the glasses", lay.count === "4" && lay.groups === "Clothing,Accessories" && lay.gears === "101,203", JSON.stringify(lay));
  await page.waitForSelector("[data-rx=aved-offsale]", { timeout: 6000 }).catch(() => null);
  check("A Off Sale badge on the glasses only", (await page.$$eval("[data-rx=aved-offsale]", (l) => l.map((b) => b.closest("[data-id]").dataset.id).join(","))) === "203");
  await page.waitForSelector("[data-rx=aved-quick] [data-rx=aved-quick-item]", { timeout: 6000 }).catch(() => null);
  const q = await page.$$eval("[data-rx=aved-quick] [data-rx=aved-quick-item]", (l) => l.map((b) => b.dataset.id + (b.hasAttribute("data-worn") ? "w" : "")).join(","));
  check("A Recently Equipped: assets only (outfit left out), worn one checked", q === "201,401,101w", q);
  await page.waitForFunction(() => Number(document.querySelector("[data-rx=aved-stage] canvas")?.dataset.frames) > 0 && document.querySelector("[data-rx=aved-stage]")?.dataset.parts, null, { timeout: 15000 }).catch(() => null);
  const s0 = await page.evaluate(() => ({ frames: Number(document.querySelector("[data-rx=aved-stage] canvas")?.dataset.frames), parts: document.querySelector("[data-rx=aved-stage]")?.dataset.parts }));
  check("A 3D preview drawn, both Handle parts mapped to the hat and the glasses", s0.frames > 0 && s0.parts === "2", JSON.stringify(s0));
  check("A opening wrote nothing; one 3D model built", real().length === 0 && st.writes.length === 0 && st.renders.length === 1, `${st.writes.length} writes, ${st.renders.length} renders`);
  check("A Save / Discard / Undo disabled while nothing changed", await page.evaluate(() => ["save", "discard", "undo", "redo"].every((k) => document.querySelector(`[data-rx=aved-${k}]`).disabled)));

  // ── B. select an accessory: card + gizmo ──
  await page.click('[data-rx=aved-worn][data-id="101"] [data-rx=aved-adjust]');
  await page.waitForSelector("[data-rx=aved-card]:not([hidden])", { timeout: 4000 }).catch(() => null);
  const c0 = await page.evaluate(() => ({ name: document.querySelector("[data-rx=aved-card-name]")?.textContent, type: document.querySelector("[data-rx=aved-card] .rx-ae-card-title span")?.textContent,
    giz: document.querySelectorAll("[data-rx=aved-gizmo] [data-axis]").length, cols: [...document.querySelectorAll("[data-rx=aved-gizmo] line[stroke^='#']")].map((l) => l.getAttribute("stroke")).join(",") }));
  check("B card: 'Cool Cap / Hat' with move / rotate / scale, Snap, sliders", c0.name === "Cool Cap" && c0.type === "Hat" && !!(await page.$("[data-rx=aved-mode-rotate]")) && !!(await page.$("[data-rx=aved-snap]")) && !!(await page.$("[data-rx=aved-pos-X]")), JSON.stringify(c0));
  check("B gizmo: three move arrows on the hat, X red / Y green / Z blue", c0.giz === 3 && c0.cols === "#e5484d,#30a46c,#3e7bfa", JSON.stringify(c0));

  await page.$eval("[data-rx=aved-stage]", (e) => e.scrollIntoView()); await sleep(200);
  await page.screenshot({ path: path.join(OUT, "aved-gizmo.png") });
  // ── C. sliders: preview only ──
  const o0 = await gizmoO(page), r0 = st.renders.length;
  await fillNum(page, "[data-rx=aved-pos-Y-num]", 0.2);
  await sleep(900);
  const o1 = await gizmoO(page);
  check("C slider Up/Down 0.2: the hat (gizmo origin) moved up in the preview", o0 && o1 && o1[1] < o0[1] - 2 && Math.abs(o1[0] - o0[0]) < 2, `${o0} -> ${o1}`);
  check("C slider: no write and no new 3D model (client-side transform)", st.writes.length === 0 && st.renders.length === r0, `${st.writes.length} writes, ${st.renders.length - r0} renders`);
  check("C Position MODIFIED badge + unsaved status, Save enabled", await page.evaluate(() => !document.querySelector("[data-rx=aved-modified-position]").hidden && !document.querySelector("[data-rx=aved-save]").disabled) && /Unsaved/.test(await status(page)), await status(page));
  await fillNum(page, "[data-rx=aved-rot-Z-num]", 90);
  check("C rotation typed 90 is clamped to the avatar-rules bound (30)", (await val(page, "[data-rx=aved-rot-Z-num]")) === "30", await val(page, "[data-rx=aved-rot-Z-num]"));
  await fillNum(page, "[data-rx=aved-scale-num]", 110);
  check("C scale 110 %: Scale MODIFIED badge", await page.evaluate(() => !document.querySelector("[data-rx=aved-modified-scale]").hidden));
  await page.click("[data-rx=aved-reset-scale]");
  check("C Reset Scale: back to 100 %, badge gone", (await val(page, "[data-rx=aved-scale-num]")) === "100" && await page.evaluate(() => document.querySelector("[data-rx=aved-modified-scale]").hidden));
  await page.click("[data-rx=aved-undo]");
  check("C Undo: scale 110 % again", (await val(page, "[data-rx=aved-scale-num]")) === "110", await val(page, "[data-rx=aved-scale-num]"));
  await page.click("[data-rx=aved-redo]");
  check("C Redo: 100 % again", (await val(page, "[data-rx=aved-scale-num]")) === "100");
  await fillNum(page, "[data-rx=aved-scale-num]", 110);

  // ── D. gizmo drag (real mouse) ──
  const hit = await page.evaluate(() => { const l = document.querySelector("[data-rx=aved-gizmo] line[stroke^='#']"), r = document.querySelector("[data-rx=aved-gizmo]").getBoundingClientRect();
    const [x1, y1, x2, y2] = ["x1", "y1", "x2", "y2"].map((k) => Number(l.getAttribute(k))); const len = Math.hypot(x2 - x1, y2 - y1);
    return { x: r.left + (x1 + x2) / 2, y: r.top + (y1 + y2) / 2, ux: (x2 - x1) / len, uy: (y2 - y1) / len }; });
  const x0 = Number(await val(page, "[data-rx=aved-pos-X-num]")), yaw0 = await page.$eval("[data-rx=aved-stage] canvas", (c) => c.dataset.yaw);
  await page.mouse.move(hit.x, hit.y); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(hit.x + hit.ux * 6 * i, hit.y + hit.uy * 6 * i);
  await page.mouse.up(); await sleep(200);
  const x1 = Number(await val(page, "[data-rx=aved-pos-X-num]")), yaw1 = await page.$eval("[data-rx=aved-stage] canvas", (c) => c.dataset.yaw);
  check("D dragging the red arrow moves the hat along X (within bounds), the camera does not turn", x1 > x0 && x1 <= 0.25 && yaw1 === yaw0, `${x0} -> ${x1}, yaw ${yaw0} -> ${yaw1}`);
  await page.click("[data-rx=aved-undo]");
  check("D one Undo takes back the whole drag", Number(await val(page, "[data-rx=aved-pos-X-num]")) === x0);
  await page.click("[data-rx=aved-redo]");
  await page.click("[data-rx=aved-mode-rotate]");
  check("D Rotate mode: three rings", (await page.$$("[data-rx=aved-gizmo] polygon[data-axis]")).length === 3);
  await page.click("[data-rx=aved-mode-move]");
  check("D still nothing written", st.writes.length === 0);

  // ── E. staging from Roblox's grid and our list ──
  await page.click('#recent .item-card-thumb[data-thumbnail-target-id="201"] img');
  await page.waitForFunction(() => document.querySelector("[data-rx=aved-count]")?.textContent === "5", null, { timeout: 5000 }).catch(() => null);
  check("E Roblox grid card (2nd hat): staged (count 5), Roblox's own handler did not run, nothing written", (await page.$eval("[data-rx=aved-count]", (e) => e.textContent)) === "5" && (await page.evaluate(() => (window.__native ?? []).join())) === "" && st.writes.length === 0);
  await page.waitForFunction(() => document.querySelector('#recent li.item-card:first-child')?.dataset.rxWorn === "1", null, { timeout: 3000 }).catch(() => null);
  check("E Roblox's card shows ROXTRA's worn mark", (await page.$eval("#recent li.item-card", (li) => li.dataset.rxWorn)) === "1");
  await page.waitForFunction((n) => true, r0); await sleep(1500);
  check("E a changed worn list builds a new 3D model (read-only render)", st.renders.length === r0 + 1, String(st.renders.length - r0));
  await page.click('#recent .item-card-thumb[data-thumbnail-target-id="9001"] img'); await sleep(300);
  check("E outfit card: still Roblox's (its handler ran)", (await page.evaluate(() => (window.__native ?? []).join())) === "9001");
  check("E Facial Animation switch disabled without a dynamic head", await page.$eval("[data-rx=aved-facial]", (e) => e.disabled));

  // ── F. light / dark, chat ──
  const look = async () => page.evaluate(() => { const p = document.querySelector("#rx-aved-left .rx-ae-panel"), cs = getComputedStyle(p); return { bg: cs.backgroundColor, fg: getComputedStyle(document.querySelector("#rx-aved-left .rx-ae-head")).color }; });
  const light = await look();
  await page.screenshot({ path: path.join(OUT, "aved-light.png") });
  await page.evaluate((css) => { document.body.classList.replace("light-theme", "dark-theme"); document.getElementById("theme").textContent = css; }, THEME(true));
  await sleep(150);
  const dark = await look();
  await page.screenshot({ path: path.join(OUT, "aved-dark.png") });
  const lum = (c) => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  check("F light: light panel, dark text; dark: dark panel, light text", lum(light.bg) > 200 && lum(light.fg) < 100 && lum(dark.bg) < 60 && lum(dark.fg) > 180, JSON.stringify({ light, dark }));
  const chat = await page.evaluate(() => {
    const c = document.getElementById("chat-container").getBoundingClientRect();
    const ours = [...document.querySelectorAll("#rx-aved-left, #rx-aved-right, #rx-aved-left *, #rx-aved-right *")];
    const fixed = ours.filter((e) => getComputedStyle(e).position === "fixed").length;
    const over = ["#rx-aved-left", "#rx-aved-right"].filter((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.right > c.left && r.left < c.right && r.bottom > c.top && r.top < c.bottom; });
    const purple = ours.filter((e) => { const m = getComputedStyle(e).backgroundColor.match(/\d+/g); if (!m) return false; const [r, g, b] = m.map(Number); return b > 150 && b > r + 60 && b > g + 40 && e.closest("[data-rx=aved-gizmo]") === null && !e.classList.contains("rx-ae-ax"); }).length; // axis badges are the gizmo colours
    return { fixed, over: over.join(), purple };
  });
  check("F in the page flow: no fixed layer, nothing over the chat, no blue/purple surfaces", chat.fixed === 0 && chat.over === "" && chat.purple === 0, JSON.stringify(chat));

  // ── G. Save ──
  const n0 = st.writes.length;
  await page.evaluate(() => document.querySelector("[data-rx=aved-save]").click()); await sleep(600);
  check("G an untrusted Save click (script) writes nothing", st.writes.length === n0);
  await page.click("[data-rx=aved-save]");
  await page.waitForFunction(() => /Saved/.test(document.querySelector("[data-rx=aved-status]")?.textContent ?? ""), null, { timeout: 8000 }).catch(() => null);
  const w = real(), body = w[0]?.body, hat = body?.assets.find((a) => a.id === 101);
  check("G Save: exactly ONE set-wearing-assets (after the CSRF handshake) with the whole list", w.length === 1 && body.assets.map((a) => a.id).sort((a, b) => a - b).join() === "101,104,106,201,203", JSON.stringify(body?.assets.map((a) => a.id)));
  check("G Save: hat meta = staged position / rotation / scale, clamped (rotation 90 -> 30)", hat && hat.meta.position.Y === 0.2 && hat.meta.rotation.Z === 30 && hat.meta.scale.X === 1.1 && hat.meta.scale.Z === 1.1 && hat.meta.position.X > 0 && hat.meta.position.X <= 0.25, JSON.stringify(hat?.meta));
  check("G Save: layered tee keeps its order meta; status says saved; Save disabled again", body?.assets.find((a) => a.id === 106).meta.order === 10 && await page.$eval("[data-rx=aved-save]", (b) => b.disabled), await status(page));
  check("G Roblox's (hidden) Redraw pressed once after the save", (await page.evaluate(() => window.__redraws ?? 0)) === 1);
  check("G no other write route was hit", st.otherWrites.length === 0 && st.outfits.length === 0, st.otherWrites.join(" "));

  // ── H. Discard sends nothing ──
  const n1 = st.writes.length;
  await page.click('[data-rx=aved-worn][data-id="203"] [data-rx=aved-takeoff]');
  check("H take off (preview): count 4", (await page.$eval("[data-rx=aved-count]", (e) => e.textContent)) === "4");
  await page.click("[data-rx=aved-quick] [data-rx=aved-quick-item][data-id='401']");
  check("H Recently Equipped item staged: count 5", (await page.$eval("[data-rx=aved-count]", (e) => e.textContent)) === "5");
  await page.click("[data-rx=aved-discard]"); await sleep(300);
  const ids = await page.$$eval("[data-rx=aved-worn]", (l) => l.map((e) => e.dataset.id).sort().join());
  check("H Discard: back to the saved list, nothing sent", ids === "101,104,106,201,203" && st.writes.length === n1 && await page.$eval("[data-rx=aved-discard]", (b) => b.disabled), ids);

  // ── I. Save as new outfit (menu) ──
  await page.click('[data-rx=aved-worn][data-id="201"] [data-rx=aved-takeoff]');
  await page.click("[data-rx=aved-save-menu]");
  await page.fill("[data-rx=aved-outfit-name]", "Test look");
  reqLog.push((Date.now() - T0) + " CLICK create"); await page.click("[data-rx=aved-outfit-create]");
  await page.waitForFunction(() => /Saved as the outfit|refused|Could not/.test(document.querySelector("[data-rx=aved-status]")?.textContent ?? ""), null, { timeout: 10000 }).catch(() => null);
  const of = st.outfits.filter((o) => o.csrf);
  if (of.length !== 1) { await sleep(8000); console.log("debug outfit:", st.outfits.length, await status(page), reqLog.slice(-30).join("\n")); }
  check("I Save as new outfit: one v3/outfits/create with the preview's items; the avatar itself not written", of.length === 1 && of[0].body.name === "Test look" && of[0].body.assets.map((a) => a.id).sort().join() === "101,104,106,203" && st.writes.length === n1, JSON.stringify(of[0]?.body?.assets?.map((a) => a.id)));
  await page.click("[data-rx=aved-discard]");

  // ── J. views ──
  await page.click("[data-rx=aved-view-2d]");
  check("J 2D: the saved picture is shown, gizmo hidden", !!(await page.$("[data-rx=aved-2d]")) && (await page.$$("[data-rx=aved-gizmo] *")).length === 0);
  await page.click("[data-rx=aved-view-2d]");
  await page.click("[data-rx=aved-view-scene]");
  check("J Scene and Thumbnail toggles", await page.$eval("[data-rx=aved-stage]", (e) => e.classList.contains("rx-ae-scene")));
  await page.$eval("[data-rx=aved-stage]", (e) => e.scrollIntoView()); await sleep(200);
  await page.click("[data-rx=aved-view-thumb]"); await page.waitForFunction(() => !!document.querySelector("[data-rx=aved-stage] canvas")?.dataset.fov, null, { timeout: 5000 }).catch(() => null);
  check("J Thumbnail view sets the thumbnail camera on the viewer", !!(await page.$eval("[data-rx=aved-stage] canvas", (c) => c.dataset.fov)));
  await page.screenshot({ path: path.join(OUT, "aved-dark-views.png") });
  check("J still exactly one avatar write in the whole run", real().length === 1);

  // ── K. fallbacks ──
  await setSettings({ "avatar.aved": false });
  await open(page); await sleep(2500);
  const off = await page.evaluate(() => ({ ed: !!document.getElementById("rx-aved-left"), pic: getComputedStyle(document.querySelector(".thumbnail-holder")).display, adv: !!document.querySelector("[data-rx=advanced-btn]") }));
  check("K setting off: Roblox's editor untouched, the Advanced button is back under Redraw", !off.ed && off.pic !== "none" && off.adv, JSON.stringify(off));
  await setSettings({ "avatar.aved": true }); st.avatarFail = true;
  await open(page); await sleep(4000);
  const fb = await page.evaluate(() => ({ ed: !!document.getElementById("rx-aved-left"), pic: getComputedStyle(document.querySelector(".thumbnail-holder")).display, adv: !!document.querySelector("[data-rx=advanced-btn]") }));
  check("K avatar unreadable: nothing mounted, Roblox's picture visible, Advanced offered", !fb.ed && fb.pic !== "none" && fb.adv, JSON.stringify(fb));
  st.avatarFail = false;

  check("no page errors", errs.length === 0, errs.join(" | "));
  console.log("other (stubbed, read-only) requests:", [...st.others].join(" ") || "none");
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
