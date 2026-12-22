// MOCK ONLY: the full ROXTRA Avatar Editor (setting avatar.studio, src/features/avatar/editor) on a stand-in /my/avatar. Every Roblox API is
// stubbed with context routes (they also catch the extension worker's fetches, where the editor's API calls go); anything not stubbed answers 404
// and is listed. The worn hat is a tiny XML accessory (a Head-mesh Handle + HatAttachment) so the real renderer draws it.
// Proves: the editor loads in place of Roblox's (hidden, not removed), wear / unwear in the editor sends nothing, accessory adjustment
// moves the hat in the live preview, Save sends exactly ONE PATCH v4/avatar with the adjusted meta (after the CSRF handshake),
// "Use Roblox's editor" brings Roblox's editor back at once, a failing editor falls back to Roblox's by itself, and with the setting off
// Roblox's editor is untouched. Light + dark screenshots go to test/shots.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-accadjust.mjs
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, steps } from "./discover-chat/world.mjs";
import { press } from "./fixtures/profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const TAG = process.env.RX_BROWSER === "brave" ? "brave" : "chromium";
const ctx = await launchTempContext("rx-avapp-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const step = steps(check, () => ctx.pages().at(-1)); // a step that stops is one FAIL, and the next one starts
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker", { timeout: 60_000 });
await closeWelcome(ctx);
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);

// ── mock world ──
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token" };
const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json", ...extra }, body: JSON.stringify(body) });
const ITEMS = { 101: [8, "Hat", "Cool Cap"], 201: [8, "Hat", "Red Fedora"], 104: [11, "Shirt", "Old Shirt"] };
const assetJson = (id, meta) => ({ id, name: ITEMS[id][2], assetType: { id: ITEMS[id][0], name: ITEMS[id][1] }, currentVersionId: id * 10, ...(meta ? { meta } : {}) });
const COLORS = { headColor3: "FFCC99", torsoColor3: "FFCC99", rightArmColor3: "FFCC99", leftArmColor3: "FFCC99", rightLegColor3: "1B2A35", leftLegColor3: "1B2A35" }; // other legs: on a body of one colour the engine puts default clothes, and one file it can't read takes the whole figure away
// what is worn, with a memory: the editor reads it back after a Save
const WORN = { playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: COLORS, assets: [assetJson(101)] };
const AVATAR = () => ({ avatarModel: WORN, avatarConfigurations: { emotes: [], profileFrame: null } });
const bound = (p, r, s) => ({ position: { xPosition: p, yPosition: p, zPosition: p }, rotation: { xRotation: r, yRotation: r, zRotation: r }, scale: { xScale: s, yScale: s, zScale: s } });
const RULES = { playerAvatarTypes: ["R6", "R15"], scales: {}, wearableAssetTypes: [[8, 10], [11, 1], [12, 1], [41, 1], [42, 1], [43, 1], [44, 1], [45, 1], [46, 1], [47, 1]].map(([id, maxNumber]) => ({ id, name: ITEMS[id === 8 ? 101 : 0]?.[1] ?? "T" + id, maxNumber })),
  bodyColorsPalette: [{ brickColorId: 125, hexColor: "#EAB892", name: "Light orange" }], basicBodyColorsPalette: [], minimumDeltaEBodyColorDifference: 11.4, proportionsAndBodyTypeEnabledForUser: true, defaultClothingAssetLists: { defaultShirtAssetIds: [], defaultPantAssetIds: [] }, bundlesEnabledForUser: true, emotesEnabledForUser: true,
  accessoryRefinementTypes: [8, 42, 43, 44, 45, 46], accessoryRefinementLowerBounds: { Hat: bound(-0.25, -30, 0.8) }, accessoryRefinementUpperBounds: { Hat: bound(0.25, 30, 1.2) } };
// a minimal Roblox accessory as rbxmx (Roblox's XML model format), drawn with the renderer's own head mesh (rbxasset://avatar/heads/head.mesh)
const cf = (x, y, z) => `<X>${x}</X><Y>${y}</Y><Z>${z}</Z><R00>1</R00><R01>0</R01><R02>0</R02><R10>0</R10><R11>1</R11><R12>0</R12><R20>0</R20><R21>0</R21><R22>1</R22>`;
const HAT_XML = (name, color) => `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" version="4"><Item class="Accessory" referent="RBX1"><Properties><string name="Name">${name}</string><CoordinateFrame name="AttachmentPoint">${cf(0, 0, 0)}</CoordinateFrame></Properties>
<Item class="Part" referent="RBX2"><Properties><string name="Name">Handle</string><CoordinateFrame name="CFrame">${cf(0, 5, 0)}</CoordinateFrame><Vector3 name="size"><X>1.2</X><Y>0.6</Y><Z>1.2</Z></Vector3><Color3uint8 name="Color3uint8">${color}</Color3uint8><bool name="CanCollide">false</bool></Properties>
<Item class="SpecialMesh" referent="RBX3"><Properties><string name="Name">Mesh</string><token name="MeshType">0</token><Content name="MeshId"><null></null></Content><Content name="TextureId"><null></null></Content><Vector3 name="Scale"><X>1.2</X><Y>0.6</Y><Z>1.2</Z></Vector3><Vector3 name="Offset"><X>0</X><Y>0</Y><Z>0</Z></Vector3><Vector3 name="VertexColor"><X>1</X><Y>1</Y><Z>1</Z></Vector3></Properties></Item>
<Item class="Attachment" referent="RBX4"><Properties><string name="Name">HatAttachment</string><CoordinateFrame name="CFrame">${cf(0, -0.3, 0)}</CoordinateFrame></Properties></Item></Item></Item></roblox>`;
const EMPTY_XML = `<roblox version="4"></roblox>`; // the default animations: nothing to play in the mock
// the default R15 animations the renderer asks for (Roblox's ids, from its rig setup); every other asset is a body-part mesh
const ANIM_IDS = new Set([507765000, 507765644, 507766388, 507766666, 507767968, 507768375, 855766176, 855781078, 913376220, 913384386, 913402848, 11600209531, 14366558676]);
const HEAD_MESH = fs.readFileSync(path.join(EXT, "avatar/assets/rbxasset/avatar/heads/head.mesh"));
const st = { writes: [], patches: [], others: new Set(), avatarStatus: 200, csrf: "tok-1" };
const PAGE = (dark) => `<!doctype html><html><head><meta charset="utf-8"><title>Avatar</title><meta name="user-data" data-userid="10" data-name="tester"><style>
body{margin:0;font:16px sans-serif;background:${dark ? "#121215" : "#fff"};color:${dark ? "#d5d7dd" : "#494d5a"}}#content{max-width:1260px;margin:0 auto;padding:0 0 60px}
#chat-container{position:fixed;right:6px;bottom:0;width:260px;height:40px;background:#ccc;z-index:1060}</style></head>
<body class="rbx-body ${dark ? "dark-theme" : "light-theme"}"><div id="header" style="height:56px"></div>
<div id="content"><div id="avatar-react-container"><div><h1 class="text-heading-large">Avatar Editor</h1>
 <div class="left-wrapper"><div class="avatar-back"><div class="avatar-thumbnail"><div id="UserAvatar"><canvas width="300" height="300"></canvas></div></div></div><div class="redraw-avatar"><span>Avatar isn't loading correctly?</span> <button type="button">Redraw</button></div></div>
 <div class="right-panel"><div class="tab-wrapper"><ul id="horizontal-tabs" class="nav nav-tabs"><li class="rbx-tab active"><button type="button" class="rbx-tab-heading"><span class="text-lead">Recent</span></button></li></ul></div>
 <ul class="hlist item-cards-stackable"><li class="list-item item-card" data-mock="roblox-card">Cool Cap</li></ul></div>
</div></div></div><div id="chat-container"></div></body></html>`;
let dark = false;
await ctx.route(/^https:\/\/[^/]*\.(roblox|rbxcdn)\.com\//, async (route) => {
  const r = route.request(), u = new URL(r.url()), m = r.method(), host = u.hostname, p = u.pathname;
  if (m === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  if (host === "www.roblox.com" && p === "/my/avatar") return route.fulfill({ status: 200, contentType: "text/html", body: PAGE(dark) });
  if (host === "users.roblox.com" && p === "/v1/users/authenticated") return json(route, { id: 10, name: "tester", displayName: "Tester" });
  if (host === "users.roblox.com" && /^\/v1\/users\/\d+$/.test(p)) return json(route, { id: 10, name: "tester", displayName: "Tester", hasVerifiedBadge: false });
  if (host === "avatar.roblox.com" && p === "/v2/avatar/avatar" && m === "GET") return st.avatarStatus === 200 ? json(route, WORN) : json(route, { errors: [{ code: 0 }] }, st.avatarStatus);
  if (host === "avatar.roblox.com" && p === "/v4/avatar" && m === "GET") return st.avatarStatus === 200 ? json(route, AVATAR()) : json(route, { errors: [{ code: 0 }] }, st.avatarStatus);
  if (host === "avatar.roblox.com" && p === "/v4/avatar" && m === "PATCH") {
    st.patches.push({ token: r.headers()["x-csrf-token"] ?? "", body: r.postData() ?? "" });
    if (r.headers()["x-csrf-token"] !== st.csrf) return json(route, { errors: [{ code: 0, message: "Token Validation Failed" }] }, 403, { "x-csrf-token": st.csrf });
    const sent = JSON.parse(r.postData() ?? "{}"); st.writes.push(sent);
    if (sent.updateTypes?.includes("UpdateAssets")) WORN.assets = sent.avatarDefinition.updateAvatarModel.assets.map((a) => assetJson(a.id, a.meta));
    return json(route, { success: true });
  }
  if (host === "avatar.roblox.com" && p === "/v1/avatar-rules") return json(route, RULES);
  if (host === "avatar.roblox.com" && p === "/v1/avatar/thumbnail-customizations") return json(route, { avatarThumbnailCustomizations: [] });
  if (host === "avatar.roblox.com" && p === "/v1/avatar-inventory") return json(route, { avatarInventoryItems: [101, 201].map((id) => ({ itemId: id, itemName: ITEMS[id][2], itemCategory: { itemType: 1, itemSubType: ITEMS[id][0] }, availabilityStatus: "Available", acquisitionTime: "2026-01-01T00:00:00Z" })), nextPageToken: null });
  if (host === "avatar.roblox.com" && p === "/v1/emotes") return json(route, []);
  if (host === "avatar.roblox.com" && /\/outfits/.test(p)) return json(route, { data: [], total: 0, filteredCount: 0 });
  if (host === "catalog.roblox.com" && p === "/v1/search/navigation-menu-items") return json(route, { categories: [], genres: [] });
  if (host === "catalog.roblox.com" && p === "/v1/catalog/items/details") { const ids = (JSON.parse(r.postData() ?? "{}").items ?? []).map((x) => x.id); return json(route, { data: ids.filter((id) => ITEMS[id]).map((id) => ({ id, itemType: "Asset", assetType: ITEMS[id][0], name: ITEMS[id][2], price: 0, isOffSale: false, creatorName: "Roblox", owned: true })) }); }
  if (host === "inventory.roblox.com" && /\/is-owned$/.test(p)) return json(route, true);
  if (host === "thumbnails.roblox.com") return json(route, { data: [] });
  if (host === "assetdelivery.roblox.com" && /\/v1\/asset\/?$/.test(p)) {
    const id = Number(u.searchParams.get("id"));
    if (id === 101) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/octet-stream" }, body: HAT_XML("Cool Cap", 4294901760) });
    if (id === 201) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/octet-stream" }, body: HAT_XML("Red Fedora", 4278190335) });
  }
  if (host === "assetdelivery.roblox.com" && p === "/v2/asset") { const id = Number(u.searchParams.get("id")); return json(route, { assetTypeId: ITEMS[id]?.[0] ?? 4, locations: [{ assetFormat: "source", location: `https://c0.rbxcdn.com/mock/${id}` }] }); }
  // Roblox's CDN (the renderer fetches it directly from the editor page; the real one answers Access-Control-Allow-Origin: *)
  if (host === "c0.rbxcdn.com" && p.startsWith("/mock/")) {
    const id = Number(p.slice(6)), body = id === 101 ? HAT_XML("Cool Cap", 4294901760) : id === 201 ? HAT_XML("Red Fedora", 4278190335) : ANIM_IDS.has(id) ? EMPTY_XML : HEAD_MESH;
    st.cdn = (st.cdn ?? 0) + 1;
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "application/octet-stream" }, body });
  }
  // every other model asset (the R15 rig's body-part meshes): the renderer's own head mesh, so the body draws without any real asset
  if (host === "assetdelivery.roblox.com" && /\/v1\/asset\/?$/.test(p)) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/octet-stream" }, body: HEAD_MESH });
  if (host === "cdn.foundation.roblox.com" && p.startsWith("/current/fonts/builder-sans/")) return route.fulfill({ status: 404 }); // the font of our own pages
  st.others.add(`${m} ${host}${p}${u.search}`);
  return json(route, { errors: [{ code: 0, message: "not mocked" }] }, 404);
});

const errs = [];
async function open(opts = {}) {
  dark = !!opts.dark;
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(e.message + (process.env.RX_DEBUG ? " " + e.stack : "")));
  page.on("console", (m) => { if (process.env.RX_DEBUG) console.log("  console", m.type(), m.text().slice(0, 300)); });
  await page.goto("https://www.roblox.com/my/avatar");
  return page;
}
const appFrame = (page) => page.frames().find((f) => f.url().includes("/avatar/page/index.html"));
const waitReady = (page, ms = 40000) => page.waitForFunction(() => document.getElementById("rx-avapp")?.dataset.state === "ready", null, { timeout: ms }).then(() => true, () => false);
const waitFor = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(250); } return false; };
/** The avatar has been read too. */
const loaded = async (page) => await waitReady(page) && await waitFor(() => appFrame(page)?.getByText("Everything is saved").isVisible().catch(() => false), 20000);
const robloxVisible = (page) => page.evaluate(() => { const e = document.getElementById("avatar-react-container"); return !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().height > 0; });
let page, f, btn, save, card, worn, adjust, pick, place, openAdjust, back, fedora1, cap1;

// ── A: setting off → Roblox's editor untouched ──
await step("A: setting off → Roblox's editor untouched", async () => {
await setSettings({ "avatar.studio": false });
{
  const page = await open();
  await sleep(2500);
  check("A1 setting off: no ROXTRA editor, no frame", await page.evaluate(() => !document.getElementById("rx-avapp") && !document.documentElement.hasAttribute("data-rx-avapp")) && !appFrame(page));
  check("A2 setting off: Roblox's editor shown as it was", await robloxVisible(page) && await page.evaluate(() => document.querySelector("[data-mock=roblox-card]")?.textContent === "Cool Cap"));
  check("A3 setting off: no write", st.patches.length === 0);
  await page.close();
}
});

// ── B: setting on → the editor loads ──
await step("B: setting on → the editor loads", async () => {
await setSettings({ "avatar.studio": true });
page = await open(); page.setDefaultTimeout(15000);
const t0 = Date.now();
const ready = await loaded(page);
check("B1 editor says ready", ready, `state=${await page.evaluate(() => document.getElementById("rx-avapp")?.dataset.state)}`);
console.log(`      (ready after ${Date.now() - t0} ms)`);
check("B2 Roblox's editor hidden, not removed", !(await robloxVisible(page)) && await page.evaluate(() => !!document.querySelector("[data-mock=roblox-card]")));
f = appFrame(page);
check("B3 the editor frame is the extension page", !!f);
btn = (where, name) => where.getByRole("button", { name, exact: true });
save = btn(f, "Save"), card = (name) => f.locator("button.main").filter({ has: f.getByText(name, { exact: true }) });
worn = () => f.getByRole("group", { name: "What this avatar wears" }).locator("button.mini").evaluateAll((l) => l.map((e) => e.getAttribute("aria-label")).filter((t) => t.includes(", ")).map((t) => t.slice(0, t.lastIndexOf(", "))).sort().join());
// The handles of the adjust tool sit on the chosen accessory's own part in the 3D scene; an accessory the renderer has not built has none.
adjust = f.locator('[data-view="adjust"]');
const spot = () => f.locator("svg.handles").evaluate((s) => { const m = [...s.querySelectorAll("path:not(.hit)")].map((x) => /^M(-?[\d.]+) (-?[\d.]+)L/.exec(x.getAttribute("d") ?? "")).filter(Boolean)[0]; return m ? [Number(m[1]), Number(m[2])] : null; });
pick = async (name) => { await press(btn(adjust, name)); await adjust.getByRole("heading", { name, exact: true }).waitFor(); };
/** Where an accessory stands on the screen, once the camera and the figure are still. null: not drawn. */
place = async function place(name, ms = 20000) {
  await pick(name);
  let was = null, now = null;
  const still = await waitFor(async () => { await page.mouse.move(400 + Math.random() * 20, 300); was = now; now = await spot(); return was && now && Math.abs(was[0] - now[0]) < 0.3 && Math.abs(was[1] - now[1]) < 0.3; }, ms);
  return still ? now : null;
};
openAdjust = async () => { await press(btn(f, "Move, turn, resize")); await adjust.getByRole("heading", { level: 3 }).waitFor(); };
back = () => press(btn(f, "Back to your items"));
await openAdjust();
const m0 = await place("Cool Cap", 45000);
check("B4 the worn hat is drawn in the 3D preview", !!m0 && await f.locator(".stage canvas").first().isVisible(), JSON.stringify(m0));
await back();
const chat = await page.locator("#chat-container").boundingBox(), bar = f.locator(".bar button"), covered = [];
for (const b of await bar.all()) { const r = await b.boundingBox(); if (r && r.x + r.width > chat.x && r.y + r.height > chat.y && r.x < chat.x + chat.width) covered.push(await b.innerText() || await b.getAttribute("aria-label")); }
check("B5 the editor stays clear of the chat bar (bottom right): it covers no button of the editor's bar, and lies on top", await bar.count() >= 5 && covered.length === 0
  && await page.evaluate(() => { const c = document.getElementById("chat-container"), r = c.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === c; }), JSON.stringify({ chat, covered, n: await bar.count() }));
await page.screenshot({ path: path.join(OUT, `avapp-light-${TAG}.png`) });
check("B6 no write on open", st.patches.length === 0);
});

// ── C: wear / unwear in the editor (preview only, nothing sent) ──
await step("C: wear / unwear in the editor (preview only, nothing sent)", async () => {
const primary = await save.evaluate((e) => { const x = document.createElement("i"); x.style.background = "var(--rx-primary)"; e.parentElement.append(x); const want = getComputedStyle(x).backgroundColor, is = getComputedStyle(e).backgroundColor; x.remove(); return { want, is }; });
const words = await f.evaluate(() => { const out = []; const go = (r) => { for (const e of r.querySelectorAll("*")) { if (!/^(STYLE|SCRIPT)$/.test(e.tagName)) for (const n of e.childNodes) if (n.nodeType === 3) out.push(n.textContent); if (e.shadowRoot) go(e.shadowRoot); } }; go(document.body); return out.join(" "); });
check("C0 Save has the main button's colour, no RoAvatar name in the editor", primary.is === primary.want && primary.is !== "rgba(0, 0, 0, 0)" && words.includes("Save") && !/roavatar/i.test(words), JSON.stringify(primary) + words.slice(0, 200));
await press(card("Red Fedora"));
check("C1 click Red Fedora: worn next to Cool Cap (2 hats)", await waitFor(async () => await worn() === "Cool Cap,Red Fedora"), await worn());
await openAdjust();
const fedora0 = await place("Red Fedora"), cap0 = await place("Cool Cap");
check("C2 both hats drawn", !!fedora0 && !!cap0, JSON.stringify([fedora0, cap0]));
await back();
await press(card("Red Fedora"));
const off = await waitFor(async () => await worn() === "Cool Cap");
await openAdjust();
check("C3 click again: Red Fedora off, Cool Cap still drawn", off && await btn(adjust, "Red Fedora").count() === 0 && !!await place("Cool Cap"), await worn());
await back();
await press(card("Red Fedora"));
const on = await waitFor(async () => await worn() === "Cool Cap,Red Fedora");
await openAdjust();
fedora1 = await place("Red Fedora"), cap1 = await place("Cool Cap");
check("C4 and on again (2 hats)", on && !!fedora1 && !!cap1, await worn());
check("C5 wear / unwear sent nothing", st.patches.length === 0 && ![...st.others].some((x) => !x.startsWith("GET")), JSON.stringify(st.patches));
});

// ── D: accessory adjustment moves Cool Cap in the live preview ──
await step("D: accessory adjustment moves Cool Cap in the live preview", async () => {
const exact = adjust.getByRole("textbox"), up = adjust.getByLabel("Up and down, exact", { exact: true }), upNow = async () => Number(await adjust.locator("input[type=range]").nth(1).inputValue());
check("D1 the adjust panel opens for Cool Cap with X / Y / Z", await exact.count() === 3 && await adjust.getByRole("heading", { level: 3 }).innerText() === "Cool Cap", String(await exact.count()));
await up.fill("0.2"); await up.press("Enter");
check("D2 Cool Cap: position Y 0.2 in the draft", await waitFor(async () => await upNow() === 0.2 && await f.getByText("2 changes not saved").isVisible()), String(await upNow()));
const cap2 = await place("Cool Cap"), fedora2 = await place("Red Fedora");
check("D3 exactly one hat moved in the 3D preview, upwards", !!cap1 && !!cap2 && !!fedora1 && !!fedora2 && cap2[1] < cap1[1] - 1 && Math.abs(cap2[0] - cap1[0]) < 1 && Math.abs(fedora2[1] - fedora1[1]) < 1 && Math.abs(fedora2[0] - fedora1[0]) < 1, JSON.stringify({ cap1, cap2, fedora1, fedora2 }));
await pick("Cool Cap");
await up.fill("9"); await up.press("Enter"); // beyond Roblox's limit
check("D4 an out-of-range value never gets past Roblox's limit (0.25), and the limits are named", await waitFor(async () => await upNow() === 0.25) && await waitFor(() => adjust.getByRole("alert").filter({ hasText: "-0.25 to 0.25" }).isVisible(), 3000), String(await upNow()));
await up.fill("0.2"); await up.press("Enter"); await waitFor(async () => await upNow() === 0.2);
await press(adjust.getByRole("radio", { name: "Resize", exact: true }));
await page.screenshot({ path: path.join(OUT, `avapp-adjust-${TAG}.png`) });
check("D5 adjusting sent nothing", st.patches.length === 0);
await back();
});

// ── E: Save = one PATCH v4/avatar ──
await step("E: Save = one PATCH v4/avatar", async () => {
await press(save);
const said = new Set(), told = f.getByText(/covered or moved this button|Nothing was sent|nothing was (sent|changed)|Try again|Reload the page/i);
check("E1 Save went through", await waitFor(async () => { for (const t of await told.allInnerTexts().catch(() => [])) said.add(t); return st.writes.length >= 1; }, 10000), JSON.stringify([...said]));
if (!st.writes.length) { // still a FAIL. Once more without Roblox's chat bar, to know if that is why, and so that the steps below have a saved avatar
  await page.evaluate(() => { document.getElementById("chat-container").style.display = "none"; }); await sleep(1500);
  await press(save); console.log(`      without the chat bar over the frame's corner, Save goes out: ${await waitFor(() => st.writes.length >= 1, 10000)}`);
}
check("E1 and the editor says so", await waitFor(() => f.getByText("Your avatar is saved.").isVisible().catch(() => false)));
await sleep(1500);
const w = st.writes[0] ?? {};
check("E2 exactly ONE write (after Roblox's CSRF handshake)", st.writes.length === 1 && st.patches.length === 2 && st.patches[0].token !== st.csrf && st.patches[1].token === st.csrf, JSON.stringify(st.patches.map((x) => x.token)));
check("E3 only UpdateAssets is sent (nothing else changed)", JSON.stringify(w.updateTypes) === '["UpdateAssets"]', JSON.stringify(w.updateTypes));
const sent = w.avatarDefinition?.updateAvatarModel?.assets ?? [];
const cap = sent.find((a) => a.id === 101);
check("E4 both hats sent, Cool Cap with its adjusted position (v4 meta: position {X,Y,Z}, as RoAvatar sends it)", sent.length === 2 && sent.some((a) => a.id === 201) && cap?.meta?.position?.Y === 0.2, JSON.stringify(sent));
check("E5 no other write anywhere", ![...st.others].some((x) => !x.startsWith("GET")), [...st.others].join(","));
await save.click({ force: true, timeout: 3000 }).catch(() => {});
await sleep(800);
check("E6 Save again with nothing changed sends nothing (Save is off)", await save.isDisabled() && st.writes.length === 1 && st.patches.length === 2);
console.log("      sent body:", JSON.stringify(w).slice(0, 400));
});

// ── F: "Use Roblox's editor" (after a Save: reloads once so Roblox's editor shows the saved avatar) ──
await step("F: \"Use Roblox's editor\" (after a Save: reloads once so Roblox's edito", async () => {
await press(btn(f, "Settings"));
await Promise.all([page.waitForEvent("load", { timeout: 15000 }).catch(() => {}), press(btn(f, "Use Roblox's editor"))]);
await sleep(1500);
check("F1 after switching: Roblox's editor shown, ROXTRA editor gone", await robloxVisible(page) && !(await page.evaluate(() => !!document.getElementById("rx-avapp"))) && !appFrame(page));
await page.close();
{
  const p2 = await open();
  check("F2 the setting is still on: the next visit opens the ROXTRA editor", await loaded(p2));
  const f2 = appFrame(p2);
  await p2.evaluate(() => { window.__same = true; new MutationObserver((_, o) => { if (!document.getElementById("rx-avapp")) { window.__goneAt = Date.now(); o.disconnect(); } }).observe(document, { childList: true, subtree: true }); });
  await press(btn(f2, "Settings")); await btn(f2, "Use Roblox's editor").waitFor(); await sleep(600); // the tool has slid in
  const pressedAt = f2.evaluate(() => new Promise((r) => addEventListener("click", () => r(Date.now()), { capture: true, once: true })));
  await btn(f2, "Use Roblox's editor").click();
  const t = await pressedAt; await waitFor(() => robloxVisible(p2), 3000);
  check("F3 without a Save the switch is instant (no reload)", await robloxVisible(p2) && await p2.evaluate(() => window.__goneAt) - t < 1000 && await p2.evaluate(() => window.__same === true && !document.getElementById("rx-avapp")));
  check("F4 a note offers to open the ROXTRA editor again", await waitFor(() => p2.locator("[data-rx=avapp-reopen]").isVisible(), 5000)); // its code loads now
  await press(p2.locator("[data-rx=avapp-reopen]"));
  check("F5 …and it comes back", await waitReady(p2) && !(await robloxVisible(p2)));
  await p2.close();
}
});

// ── G: the editor fails (avatar unreadable) → Roblox's editor by itself ──
await step("G: the editor fails (avatar unreadable) → Roblox's editor by itself", async () => {
st.avatarStatus = 500; const sentBefore = st.writes.length;
{
  const p3 = await open();
  check("G1 failure: Roblox's editor shown again by itself", await waitFor(() => robloxVisible(p3), 32000) && await p3.evaluate(() => !document.getElementById("rx-avapp")));
  check("G2 with a short notice", /couldn't load/i.test(await p3.locator("[data-rx=avapp-note] .n").textContent({ timeout: 3000 }).catch(() => "")));
  await p3.screenshot({ path: path.join(OUT, `avapp-fallback-${TAG}.png`) });
  check("G3 nothing was sent for an avatar nobody could read", st.writes.length === sentBefore);
  await p3.close();
}
st.avatarStatus = 200;
{
  // the editor's page itself does not stay up: the frame starts again and again
  const p3 = await open();
  await waitReady(p3);
  for (let i = 0; i < 12 && await p3.locator("#rx-avapp").count(); i++) {
    await p3.evaluate(() => { const i = document.getElementById("rx-avapp")?.shadowRoot.querySelector("iframe"); i?.setAttribute("src", i.getAttribute("src")); });
    await sleep(700);
  }
  check("G4 a frame that keeps starting again: Roblox's editor by itself, with a notice", await waitFor(() => robloxVisible(p3), 10000) && /couldn't load/i.test(await p3.locator("[data-rx=avapp-note] .n").textContent({ timeout: 3000 }).catch(() => "")));
  await p3.close();
}
});

// ── H: dark theme ──
await step("H: dark theme", async () => {
{
  const p4 = await open({ dark: true });
  check("H1 dark: editor ready", await loaded(p4));
  const f4 = appFrame(p4);
  check("H2 dark: the editor page is dark", await f4.evaluate(() => {
    const deep = (r) => { for (const e of r.querySelectorAll("*")) { if (e.matches(".bar")) return e; const d = e.shadowRoot && deep(e.shadowRoot); if (d) return d; } return null; };
    const m = getComputedStyle(deep(document)).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [];
    return document.body.classList.contains("dark-theme") && m.length >= 3 && m.slice(0, 3).every((v) => v < 90);
  }));
  await sleep(3000);
  await p4.screenshot({ path: path.join(OUT, `avapp-dark-${TAG}.png`) });
  await p4.close();
}
});
check("Z no uncaught errors", errs.length === 0, errs.slice(0, 3).join(" | "));
check("Z only stubbed Roblox APIs were asked for", st.others.size === 0, [...st.others].join(", "));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await ctx.close();
process.exit(results.every(Boolean) ? 0 : 1);
