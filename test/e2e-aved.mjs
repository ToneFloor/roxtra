// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-aved.mjs
// MOCK ONLY: the staged avatar editor (avatar.aved, src/features/avatar/staged) on a stand-in /my/avatar that copies Roblox's REAL markup (captured
// live 2026-12-19: #avatar-react-container, .left-wrapper > .avatar-back > .avatar-thumbnail > #UserAvatar.thumbnail-holder, .section-sliders,
// .redraw-avatar; .right-wrapper > .tab-wrapper (ul#horizontal-tabs) + .tab-content (tab panes, item grid); Foundation tokens on the body
// theme class; left column 300 px, right 940 px at a 1280 px window). The 2026-12-19 live break (editor swallowed both columns) is checked
// by the bounds / tabs / grid / contrast checks in A and F. Every Roblox API and
// the CDN are stubbed (3D model: test/fixtures/avatar3d/fixture.mjs with two `g Handle<n>` accessory parts). Checks: it mounts in place of
// Roblox's picture, selecting an accessory opens its card + gizmo, sliders / gizmo drags / card clicks change ONLY the preview (no write),
// Undo / Redo / Discard send nothing, Save sends exactly ONE set-wearing-assets with the clamped meta, light + dark, nothing over the chat,
// fallbacks (setting off, avatar unreadable) leave Roblox's editor (and the Advanced button) as they were.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, shown, steps, until } from "./discover-chat/world.mjs";
import { press } from "./fixtures/profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { makeAvatarFixture } from "./fixtures/avatar3d/fixture.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-aved-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const step = steps(check, () => ctx.pages().at(-1)); // a step that stops is one FAIL, and the next one starts
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token,retry-after", "content-type": "application/json" };
const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx);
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
// Roblox's real /my/avatar markup (captured live 2026-12-19, tags/classes/nesting only) at Roblox's widths: left column 300 px, right 940 px.
const TABS = [["recent", "heading", "recent-dropdown", "Recent"], ["avatars", "label", "avatars-dropdown", "Avatars"], ["body", "heading", "body-dropdown", "Body"], ["makeup", "label", "makeup-dropdown", "Makeup"],
  ["clothing", "heading", "clothing-dropdown", "Clothing"], ["accessories", "heading", "accessories-dropdown", "Accessories"], ["backgrounds", "backgrounds", "title-dropdown", "Backgrounds"], ["animations", "heading", "animations-dropdown", "Animations"]];
const card = (id, type = "Asset") => `<li class="list-item item-card seven-column"><div></div><div class="item-card-container remove-panel${type === "Outfit" ? " outfit-card" : ""}"><div class="item-card-link"><a class="item-card-thumb-container" data-item-name="${ITEMS[id][1]}" data-availability-status="Available" onclick="(window.__native=window.__native||[]).push(${id})"><div class="item-card-thumb" data-thumbnail-target-id="${id}" data-thumbnail-type="${type}"><span class="thumbnail-2d-container"><img alt="" style="width:110px;height:110px;background:#ccc"></span></div></a><div class="item-card-caption"><a class="item-card-name-link"><div class="item-card-name text-label">${ITEMS[id][1]}</div></a></div></div></div></li>`;
// Foundation tokens on the body theme class, values measured on the live site (docs/port/DESIGN.md, e2e-bars.mjs)
const TOKENS = `body.light-theme{--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-surface-200:#fff;--color-surface-300:#f7f7f8;--color-content-default:#494d5a;--color-content-emphasis:#202227;--color-content-muted:#5d6275;--color-stroke-default:rgba(0,0,0,.12);--color-stroke-emphasis:rgba(0,0,0,.2);--color-action-sub-emphasis-background:#202227;--color-action-sub-emphasis-foreground:#f7f7f8}
body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-surface-300:#272930;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#bcbec8;--color-stroke-default:rgba(255,255,255,.14);--color-stroke-emphasis:rgba(255,255,255,.2);--color-action-sub-emphasis-background:#f7f7f8;--color-action-sub-emphasis-foreground:#202227}`;
// Roblox-like layout CSS (class selectors only, like Roblox's own sheets)
const LAYOUT = `body{margin:0;font:16px sans-serif;background:var(--color-surface-0);color:var(--color-content-default)}
#content{max-width:1260px;margin:0 auto;padding:0 0 60px}
#avatar-react-container>div{display:flex;flex-wrap:wrap;align-items:flex-start;column-gap:20px}
.avatar-editor-header{flex:0 0 100%;height:56px}.text-heading-large{font-size:28px;margin:0}.gap-medium{gap:12px}.flex{display:flex}.items-center{align-items:center}.justify-between{justify-content:space-between}
.left-wrapper-placeholder{flex:0 0 300px;width:300px;align-self:stretch}
.left-wrapper{width:300px;position:sticky;top:56px}
.section-content{padding:0}
.avatar-back{position:relative;background:var(--color-surface-100);border-radius:8px}
.avatar-thumbnail{width:300px;position:relative}
#UserAvatar{width:300px;height:300px}#UserAvatar canvas{width:300px;height:300px;display:block;background:#ddd}
.avatar-back>.foundation-web-button{position:absolute;right:8px;bottom:8px}
.scale-container{display:flex;flex-wrap:wrap;gap:6px;padding:8px 0}.foundation-web-slider{display:block;width:100%;height:6px;background:#aaa}
.redraw-avatar{padding:8px 0;font-size:12px}
.right-panel.seven-column{flex:0 0 940px;width:940px;min-width:0}
.avatar-tabs-scroller{overflow:hidden;white-space:nowrap}
ul#horizontal-tabs{display:flex;margin:0;padding:0;list-style:none}
li.rbx-tab.seven-tab{flex:0 0 117px;width:117px}li.rbx-tab button.rbx-tab-heading{width:100%;height:44px;border:0;background:none;color:inherit;font:600 14px sans-serif;cursor:pointer}
li.rbx-tab.active button{box-shadow:inset 0 -2px 0 currentColor}
.tab-pane{display:none}.tab-pane.active{display:block}
ul.breadcrumb-container{list-style:none;margin:8px 0;padding:0}
ul.hlist.item-cards-stackable{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:0;padding:0}
li.item-card.seven-column{width:126px}
.bodycolors-list{display:flex;flex-wrap:wrap;gap:6px}.color-dot{width:24px;height:24px;border-radius:50%;background:#c96}
#chat-container{position:fixed;right:6px;bottom:0;width:260px;height:40px;background:#ccc;z-index:1060}`;
// missing: "thumb" (no .avatar-thumbnail) or "tabcontent" (no .tab-content): the editor must not mount
const PAGE = ({ dark = false, missing = "" } = {}) => `<!doctype html><html><head><meta charset="utf-8"><title>Avatar</title><meta name="user-data" data-userid="10" data-name="me"><style>${TOKENS}
${LAYOUT}</style></head>
<body class="rbx-body ${dark ? "dark-theme" : "light-theme"}">
<div id="header" style="height:56px"></div>
<div id="content"><div id="avatar-react-container"><div>
 <div class="avatar-editor-header flex items-center justify-between"><h1 class="text-heading-large">Avatar Editor</h1><div class="flex items-center gap-medium"><span>Explore the marketplace for more items</span><a class="foundation-web-button">Get More</a></div></div>
 <div class="left-wrapper-placeholder"><div class="left-wrapper"><div class="section-content remove-panel">
  <div class="avatar-back">${missing === "thumb" ? "" : `<div class="avatar-thumbnail"><div id="UserAvatar" class="3d-thumbs-enabled thumbnail-holder delayed-thumbnail-holder"><span id="thumbnail-3d-container-th1" class="thumbnail-3d-container"><canvas width="300" height="300"></canvas></span></div></div>`}<button type="button" class="foundation-web-button" data-mock="toggle2d3d">2D</button></div>
  <div class="section-sliders"><div class="scale-container"><div class="text-label">Body Type</div><div class="scale-label">0%</div><span class="foundation-web-slider"><span role="slider" aria-valuenow="0" tabindex="0"></span></span></div></div>
  <div class="redraw-avatar"><span>Avatar isn't loading correctly?</span> <button type="button" class="foundation-web-link" onclick="window.__redraws=(window.__redraws||0)+1">Redraw</button></div>
 </div></div></div>
 <div class="right-panel seven-column"><div class="right-wrapper-placeholder right-wrapper-placeholder-seven-column"><div class="right-wrapper right-wrapper-seven-column">
  <div class="tab-wrapper"><div class="rbx-tabs-horizontal rbx-tabs-horizontal-seven-column avatar-tabs-scroller"><ul id="horizontal-tabs" class="nav nav-tabs" role="tablist">${TABS.map(([pane, id, cls, label], i) => `<li class="rbx-tab seven-tab${i ? "" : " active"}" data-pane="${pane}"><button type="button" id="${id}" class="rbx-tab-heading ${cls}"><span class="text-lead">${label}</span></button></li>`).join("")}</ul></div></div>
  ${missing === "tabcontent" ? "" : `<div class="tab-content rbx-tab-content">
   <div id="tab-content-top"><ul class="breadcrumb-container"><li>Recent › Recently Added</li></ul></div>
   <div id="recent" class="tab-pane active"><div id="avatar-items-container"><div class="items-list avatar-item-list"><ul class="hlist item-cards-stackable">${[201, 301, 401].map((id) => card(id)).join("")}${card(9001, "Outfit")}</ul></div></div></div>
   <div id="clothing" class="tab-pane"><div class="items-list avatar-item-list"><ul class="hlist item-cards-stackable">${card(104)}${card(106)}</ul></div></div>
   <div id="bodyColors" class="tab-pane"><div class="section-content"><div class="bodycolors-list">${'<div class="color-dot"></div>'.repeat(14)}</div><button type="button" class="foundation-web-link">Advanced</button></div></div>
   <div id="scale" class="tab-pane scaling-tab"><div>Height</div></div>
   <div id="costumes" class="tab-pane"><button type="button">Create New Costume</button></div>
  </div>`}
 </div></div></div>
</div></div></div>
<div id="chat-container" class="chat-container">Chat</div>
<script>document.getElementById("horizontal-tabs").addEventListener("click",(e)=>{const li=e.target.closest("li.rbx-tab[data-pane]");if(!li)return;
for(const x of document.querySelectorAll("#horizontal-tabs>li"))x.classList.toggle("active",x===li);
for(const p of document.querySelectorAll(".tab-content>.tab-pane"))p.classList.toggle("active",p.id===li.dataset.pane);window.__tab=li.dataset.pane;});</script>
</body></html>`;
let pageOpts = {};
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
  await page.route("https://www.roblox.com/**", (r) => r.request().resourceType() === "document" ? r.fulfill({ status: 200, contentType: "text/html", body: PAGE(pageOpts) }) : json(r, { data: [] }));
  await page.route("https://*.rbxcdn.com/*", (r) => {
    const k = new URL(r.request().url()).pathname.slice(1), hit = files[k];
    if (!hit) return r.fulfill({ status: 404, body: "" });
    r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": hit[0] }, body: hit[1] });
  });
}
const real = () => st.writes.filter((w) => w.csrf);
const open = async (p) => { await p.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); };
const errs = [];
try {
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (e) => errs.push(e.message));
  // Roblox's page and our three blocks. Playwright looks into our open shadow roots (a --test build); page.evaluate has to go in by itself.
  const left = page.locator("#rx-aved-left"), right = page.locator("#rx-aved-right"), stage = page.locator("#rx-aved-view .stage"), canvas = stage.locator("canvas").first(), adjust = right.locator("section.adjust");
  const btn = (where, name) => where.getByRole("button", { name, exact: true });
  const save = btn(left, "Save"), discard = btn(left, "Discard"), undo = btn(left, "Undo"), redo = btn(left, "Redo"), axes = stage.locator("svg [data-axis]");
  const mounted = () => left.locator(".tiles .worn").first().waitFor({ timeout: 15000 }).then(() => true, () => false);
  const ok = (what, run, ms = 8000) => until(what, run, ms).then(() => true, () => false);
  const count = async () => Number.parseInt(await left.locator("[data-rx=aved-count]").innerText(), 10);
  const worn = () => left.locator(".tiles .worn").evaluateAll((l) => l.map((e) => e.dataset.id).sort().join());
  const status = () => left.locator("[role=status]").first().evaluate((e) => e.textContent);
  const number = (label) => adjust.getByLabel(`${label} number`, { exact: true }), val = (label) => number(label).inputValue();
  const fillNum = async (label, v) => { await number(label).fill(String(v)); await number(label).press("Tab"); await sleep(120); };
  const mode = async (name) => { await press(adjust.getByRole("radio", { name, exact: true })); };
  const changed = () => adjust.getByText("Changed", { exact: true }).isVisible();
  const gizmoO = () => stage.evaluate((s) => { const l = s.querySelector("svg line[stroke^='#']"); return l ? [Number(l.getAttribute("x1")), Number(l.getAttribute("y1"))] : null; });
  const view = async (item) => { await press(btn(left, "View")); await press(page.getByRole("menuitemcheckbox", { name: item, exact: true })); await sleep(300); };
  // the full editor hides the page this one lives in, so it is off here
  await setSettings({ "avatar.aved": true, "avatar.studio": false });
  await setup(page);
  await open(page);
  let o0, r0, said, w, body, hat, n1, name;

  // ── A. mount ──
  await step("A. mount", async () => {
  check("A mounts: Currently Wearing tiles appear", await mounted());
  await ok("tab icons", () => page.evaluate(() => document.querySelectorAll("ul#horizontal-tabs > li[data-rx-ico]").length === 8));
  const lay = await page.evaluate(() => {
    const q = (x) => document.querySelector(x), shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
    const V = q("#rx-aved-view"), L = q("#rx-aved-left"), R = q("#rx-aved-right"), inL = (x) => [...L.shadowRoot.querySelectorAll(x)];
    const room = R?.parentElement; // the room kept for it from the start, so the grid does not jump (staged.feature.ts `slot`)
    return { viewIn: V?.parentElement === q(".avatar-thumbnail"), leftAfterRedraw: q(".redraw-avatar").nextElementSibling === L, rightBeforeGrid: !!room?.matches("[data-rx-slot]") && room.nextElementSibling === q(".right-wrapper > .tab-content") && room.parentElement === q(".right-wrapper"),
      pic: shown(q("#UserAvatar")), toggle: shown(q("[data-mock=toggle2d3d]")), sliders: shown(q(".section-sliders")), redraw: shown(q(".redraw-avatar")), header: shown(q(".avatar-editor-header")),
      tabs: shown(q("ul#horizontal-tabs")), grid: shown(q("#recent ul.item-cards-stackable")), crumbs: shown(q("#tab-content-top")),
      hidden: [...document.querySelectorAll("[data-rx-aved-hide]")].map((e) => e.id || e.dataset.mock || e.className).join(","),
      icons: document.querySelectorAll("ul#horizontal-tabs > li[data-rx-ico]").length, count: inL("[data-rx=aved-count]")[0]?.textContent,
      groups: inL("section > h4").map((e) => e.textContent).join(","), gears: inL("button[aria-label^='Adjust ']").map((b) => b.closest("[data-id]").dataset.id).join(",") };
  });
  check("A placement: preview inside .avatar-thumbnail, toolbar right under .redraw-avatar, right panel inside .right-wrapper right above .tab-content", lay.viewIn && lay.leftAfterRedraw && lay.rightBeforeGrid, JSON.stringify(lay));
  check("A only Roblox's picture + its 2D/3D toggle hidden; header, sliders, Redraw, tabs, breadcrumb and grid all still shown", !lay.pic && !lay.toggle && lay.sliders && lay.redraw && lay.header && lay.tabs && lay.grid && lay.crumbs && lay.hidden === "UserAvatar,toggle2d3d", JSON.stringify(lay));
  check("A tabs: icons on all 8 of Roblox's tabs", lay.icons === 8, String(lay.icons));
  check("A Currently Wearing: count 4, grouped Clothing / Accessories, adjust only on the hat and the glasses", lay.count === "4 items" && lay.groups === "Clothing,Accessories" && lay.gears === "101,203", JSON.stringify(lay));
  const offSale = () => left.locator(".tiles .worn").filter({ has: page.getByText("Off sale", { exact: true }) }).evaluateAll((l) => l.map((e) => e.dataset.id).join());
  await ok("off sale", async () => (await offSale()) !== "", 6000);
  check("A Off Sale badge on the glasses only", (await offSale()) === "203", await offSale());
  await right.locator("button.press").first().waitFor({ timeout: 6000 }).catch(() => null);
  const q = await right.locator("button.press").evaluateAll((l) => l.map((b) => b.dataset.id + (b.getAttribute("aria-pressed") === "true" ? "w" : "")).join(","));
  check("A Recently Equipped: assets only (outfit left out), worn one checked", q === "201,401,101w", q);
  const s0 = async () => ({ frames: Number(await canvas.evaluate((c) => c.dataset.frames, null, { timeout: 500 }).catch(() => 0)), parts: await stage.evaluate((e) => e.dataset.parts) });
  await ok("the model", async () => { const s = await s0(); return s.frames > 0 && s.parts; }, 15000);
  const s1 = await s0();
  check("A 3D preview drawn, both Handle parts mapped to the hat and the glasses", s1.frames > 0 && s1.parts === "2", JSON.stringify(s1));
  check("A opening wrote nothing; one 3D model built", real().length === 0 && st.writes.length === 0 && st.renders.length === 1, `${st.writes.length} writes, ${st.renders.length} renders`);
  check("A Save / Discard / Undo / Redo disabled while nothing changed", (await Promise.all([save, discard, undo, redo].map((b) => b.isDisabled()))).every(Boolean));
  });

  // ── A2. inside Roblox's columns, Roblox's tabs + grid usable ──
  await step("A2. inside Roblox's columns, Roblox's tabs + grid usable", async () => {
  const b0 = await page.evaluate(() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect(), out = [], host = (id) => document.getElementById(id);
    const L = box(".left-wrapper"), R = box(".right-wrapper");
    const inside = (root, b) => { for (const e of [root, ...root.shadowRoot.querySelectorAll("*")]) { if (!e.getClientRects().length || e.closest("[hidden]")) continue; const r = e.getBoundingClientRect(); if (!r.width && !r.height) continue;
      if (r.left < b.left - 1 || r.right > b.right + 1) out.push(`${e.className?.baseVal || e.className || e.tagName}:${Math.round(r.left)}-${Math.round(r.right)} not in ${Math.round(b.left)}-${Math.round(b.right)}`); } };
    inside(host("rx-aved-view"), L); inside(host("rx-aved-left"), L); inside(host("rx-aved-right"), R);
    const w = (s) => Math.round(box(s).width), stage = host("rx-aved-view").shadowRoot.querySelector(".stage").getBoundingClientRect();
    return { out: out.slice(0, 6), n: out.length, lw: w(".left-wrapper"), lp: w(".left-wrapper-placeholder"), rw: w(".right-wrapper"), rp: w(".right-panel"), th: w(".avatar-thumbnail"), stage: [Math.round(stage.width), Math.round(stage.height)],
      search: Math.round(host("rx-aved-right").shadowRoot.querySelector("input[type=search]").closest("label").getBoundingClientRect().width), page: document.documentElement.scrollWidth <= innerWidth };
  });
  check("A2 Roblox's columns keep their widths (left 300, right 940), no sideways page scroll", b0.lw === 300 && b0.lp === 300 && b0.rw === 940 && b0.rp === 940 && b0.page, JSON.stringify(b0));
  check("A2 every ROXTRA element stays inside its column (.left-wrapper / .right-wrapper); preview = Roblox's picture box (300 x 300)", b0.n === 0 && b0.stage[0] === 300 && b0.stage[1] === 300 && b0.search > 0 && b0.search < 940, JSON.stringify(b0));
  const tabHit = await page.evaluate(() => [...document.querySelectorAll("ul#horizontal-tabs > li:not(.rx-studio-tab) button")].slice(0, 7).map((b) => { const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 40 && !!e && b.contains(e); }));
  check("A2 Roblox's first 7 tabs visible and on top (nothing of ours over them)", tabHit.every(Boolean) && tabHit.length === 7, JSON.stringify(tabHit));
  await page.click("ul#horizontal-tabs button.clothing-dropdown");
  const tabSw = await page.evaluate(() => ({ tab: window.__tab, clothing: document.getElementById("clothing").getClientRects().length > 0, recent: document.getElementById("recent").getClientRects().length > 0, right: !!document.querySelector("#rx-aved-right") }));
  await page.click("ul#horizontal-tabs button.recent-dropdown");
  check("A2 clicking Roblox's Clothing tab switches Roblox's pane (ours stays above it)", tabSw.tab === "clothing" && tabSw.clothing && !tabSw.recent && tabSw.right && await page.evaluate(() => window.__tab === "recent"), JSON.stringify(tabSw));
  const gridHit = await page.evaluate(() => [...document.querySelectorAll("#recent li.item-card .item-card-thumb")].map((t) => { t.scrollIntoView({ block: "center" }); const r = t.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 60 && !!e && t.contains(e); }));
  await page.evaluate(() => scrollTo(0, 0));
  check("A2 Roblox's item grid cards visible and on top", gridHit.length === 4 && gridHit.every(Boolean), JSON.stringify(gridHit));
  });

  // ── B. select an accessory: card + gizmo ──
  await step("B. select an accessory: card + gizmo", async () => {
  await press(btn(left, "Adjust Cool Cap"));
  await ok("three handles", async () => (await axes.count()) === 3);
  const c0 = { name: await adjust.locator(".what b").innerText(), type: await adjust.locator(".what span").innerText(), giz: await axes.count(),
    cols: await stage.locator("svg line[stroke^='#']").evaluateAll((l) => l.map((e) => e.getAttribute("stroke")).join(",")), modes: await adjust.getByRole("radio").allInnerTexts() };
  check("B card: 'Cool Cap / Hat' with move / turn / resize, Snap, sliders", c0.name === "Cool Cap" && c0.type === "Hat" && c0.modes.join() === "Move,Turn,Resize" && await adjust.getByRole("switch", { name: "Snap to steps" }).isVisible() && await adjust.getByRole("slider", { name: "Left and right", exact: false }).isVisible(), JSON.stringify(c0));
  check("B gizmo: three move arrows on the hat, X red / Y green / Z blue", c0.giz === 3 && c0.cols.split(",").map((c) => { const p = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return p.indexOf(Math.max(...p)); }).join() === "0,1,2", JSON.stringify(c0));

  await stage.evaluate((e) => e.scrollIntoView()); await sleep(200);
  await page.screenshot({ path: path.join(OUT, "aved-gizmo.png") });
  });
  // ── C. sliders: preview only ──
  await step("C. sliders: preview only", async () => {
  o0 = await gizmoO(), r0 = st.renders.length;
  await fillNum("Up and down", 0.2);
  await sleep(900);
  const o1 = await gizmoO();
  check("C slider Up/Down 0.2: the hat (gizmo origin) moved up in the preview", o0 && o1 && o1[1] < o0[1] - 2 && Math.abs(o1[0] - o0[0]) < 2, `${o0} -> ${o1}`);
  check("C slider: no write and no new 3D model (client-side transform)", st.writes.length === 0 && st.renders.length === r0, `${st.writes.length} writes, ${st.renders.length - r0} renders`);
  check("C position marked Changed + unsaved note, Save enabled", await changed() && await save.isEnabled() && await left.getByText("Not saved", { exact: true }).isVisible(), await status());
  await mode("Turn");
  await fillNum("Roll", 90);
  check("C rotation typed 90 is clamped to the avatar-rules bound (30)", (await val("Roll")) === "30°", await val("Roll"));
  await mode("Resize");
  check("C an untouched size is not marked Changed", !(await changed()) && (await val("Size")) === "100%", await val("Size"));
  await fillNum("Size", 110);
  check("C size 110 %: marked Changed", await changed() && (await val("Size")) === "110%", await val("Size"));
  await press(btn(adjust, "Reset this")); await sleep(150);
  check("C Reset this: back to 100 %, mark gone", (await val("Size")) === "100%" && !(await changed()), await val("Size"));
  await press(undo); await sleep(150);
  check("C Undo: size 110 % again", (await val("Size")) === "110%", await val("Size"));
  await press(redo); await sleep(150);
  check("C Redo: 100 % again", (await val("Size")) === "100%", await val("Size"));
  await fillNum("Size", 110);
  await mode("Move");
  });

  // ── D. gizmo drag (real mouse) ──
  await step("D. gizmo drag (real mouse)", async () => {
  await stage.evaluate((e) => e.scrollIntoView({ block: "center" })); await sleep(200);
  const hit = await stage.evaluate((s) => { const l = s.querySelector("svg line[stroke^='#']"), r = s.querySelector("svg").getBoundingClientRect();
    const [x1, y1, x2, y2] = ["x1", "y1", "x2", "y2"].map((k) => Number(l.getAttribute(k))); const len = Math.hypot(x2 - x1, y2 - y1);
    return { x: r.left + x1 + (x2 - x1) * 0.7, y: r.top + y1 + (y2 - y1) * 0.7, ux: (x2 - x1) / len, uy: (y2 - y1) / len }; });
  const yaw = () => canvas.evaluate((c) => c.dataset.yaw), x0 = Number(await val("Left and right")), yaw0 = await yaw();
  await page.mouse.move(hit.x, hit.y); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(hit.x + hit.ux * 6 * i, hit.y + hit.uy * 6 * i);
  await page.mouse.up(); await sleep(200);
  const x1 = Number(await val("Left and right")), yaw1 = await yaw();
  check("D dragging the red arrow moves the hat along X (within bounds) and the number goes the way the hat goes on the screen, the camera does not turn", x1 !== x0 && x1 > x0 === hit.ux > 0 && Math.abs(x1) <= 0.25 && yaw1 === yaw0, `${x0} -> ${x1}, arrow ${hit.ux}, yaw ${yaw0} -> ${yaw1}`);
  await press(undo); await sleep(150);
  check("D one Undo takes back the whole drag", Number(await val("Left and right")) === x0, await val("Left and right"));
  await press(redo);
  await mode("Turn");
  await ok("rings", async () => (await stage.locator("svg polygon[data-axis]").count()) === 3, 3000);
  check("D Turn: three rings", (await stage.locator("svg polygon[data-axis]").count()) === 3);
  await mode("Move");
  check("D still nothing written", st.writes.length === 0);
  });

  // ── E. staging from Roblox's grid and our list ──
  await step("E. staging from Roblox's grid and our list", async () => {
  await page.click('#recent .item-card-thumb[data-thumbnail-target-id="201"] img');
  await ok("5 items", async () => (await count()) === 5, 5000);
  check("E Roblox grid card (2nd hat): staged (count 5), Roblox's own handler did not run, nothing written", (await count()) === 5 && (await page.evaluate(() => (window.__native ?? []).join())) === "" && st.writes.length === 0);
  const mark = () => page.$eval("#recent li.item-card", (li) => li.dataset.rxStaged);
  await ok("mark", async () => (await mark()) === "1", 3000);
  check("E Roblox's card shows ROXTRA's worn mark", (await mark()) === "1", String(await mark()));
  await ok("a new model", () => st.renders.length > r0); await sleep(1500);
  check("E a changed worn list builds a new 3D model (read-only render)", st.renders.length === r0 + 1, String(st.renders.length - r0));
  await page.click('#recent .item-card-thumb[data-thumbnail-target-id="9001"] img'); await sleep(300);
  check("E outfit card: still Roblox's (its handler ran)", (await page.evaluate(() => (window.__native ?? []).join())) === "9001");
  check("E Facial animation switch disabled without a dynamic head", await left.getByRole("switch", { name: "Facial animation" }).isDisabled());
  });

  // ── F. light / dark contrast, chat ──
  // every visible text of ours (own text node, not disabled) against the colour actually behind it (alpha layers composited up the tree)
  await step("F. light / dark contrast, chat", async () => {
  const contrast = () => page.evaluate(() => {
    const parse = (c) => { const m = c.match(/^rgba?\(([^)]+)\)/), n = c.match(/^color\(srgb ([^)]+)\)/);
      if (m) { const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [r, g, b, a]; }
      if (n) { const [r, g, b, a = 1] = n[1].split(/[ /]+/).filter(Boolean).map(Number); return [r * 255, g * 255, b * 255, a]; } return null; };
    const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3])).concat(1);
    const bgOf = (e) => { const layers = []; for (let x = e; x; x = x.parentElement ?? x.getRootNode().host) { const c = parse(getComputedStyle(x).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } } let base = [255, 255, 255, 1]; for (const l of layers.reverse()) base = over(l, base); return base; };
    const L = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const bad = [], seen = [];
    for (const e of ["rx-aved-view", "rx-aved-left", "rx-aved-right"].flatMap((id) => [...document.getElementById(id).shadowRoot.querySelectorAll(".rx *")])) {
      if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !e.getClientRects().length || e.closest("[hidden], :disabled, svg")) continue;
      const cs = getComputedStyle(e), fg = parse(cs.color);
      if (!fg || fg[3] === 0 || parseFloat(cs.fontSize) < 9 || cs.visibility === "hidden") { bad.push(`${e.dataset.rx || e.className}: invisible (${cs.color}, ${cs.fontSize})`); continue; }
      const bg = bgOf(e), f = over(fg, bg), a = L(f), b = L(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      seen.push(ratio);
      if (ratio < 4.5) bad.push(`${e.dataset.rx || e.className || e.tagName} "${e.textContent.trim().slice(0, 20)}": ${ratio.toFixed(2)}`);
    }
    return { n: seen.length, min: Math.min(...seen).toFixed(2), bad: bad.slice(0, 8) };
  });
  await page.evaluate(() => scrollTo(0, 0));
  const cl = await contrast();
  await page.screenshot({ path: path.join(OUT, "aved-light.png"), fullPage: true });
  await page.evaluate(() => document.body.classList.replace("light-theme", "dark-theme"));
  await sleep(500);
  const cd = await contrast();
  await page.screenshot({ path: path.join(OUT, "aved-dark.png"), fullPage: true });
  check("F light: every ROXTRA text visible with contrast >= 4.5", cl.n > 20 && cl.bad.length === 0, JSON.stringify(cl));
  check("F dark: every ROXTRA text visible with contrast >= 4.5", cd.n > 20 && cd.bad.length === 0, JSON.stringify(cd));
  const chat = async () => page.evaluate(() => {
    const c = document.getElementById("chat-container"), cr = c.getBoundingClientRect();
    const ours = ["rx-aved-view", "rx-aved-left", "rx-aved-right"].flatMap((id) => { const e = document.getElementById(id); return [e, ...e.shadowRoot.querySelectorAll("*")]; });
    const fixed = ours.filter((e) => /fixed|sticky/.test(getComputedStyle(e).position)).length;
    const pts = [[0.1, 0.5], [0.5, 0.5], [0.9, 0.5]].map(([x, y]) => document.elementFromPoint(cr.left + cr.width * x, cr.top + cr.height * y)).every((e) => e && c.contains(e));
    const purple = ours.filter((e) => { const m = getComputedStyle(e).backgroundColor.match(/\d+/g); if (!m) return false; const [r, g, b] = m.map(Number); return b > 150 && b > r + 60 && b > g + 40 && !e.closest("svg"); }).length; // the handles are blue on purpose
    return { n: ours.length, fixed, chatOnTop: pts, purple };
  });
  const ch = [];
  for (const id of ["#rx-aved-right", "#rx-aved-left"]) { await page.$eval(id, (e) => { const r = e.getBoundingClientRect(); scrollBy(0, r.bottom - innerHeight + 10); }); await sleep(80); ch.push(await chat()); }
  await page.evaluate(() => scrollTo(0, 0));
  check("F in the page flow: no fixed layer of ours, the chat bar stays on top while our panels scroll under it, no blue/purple surfaces", ch.every((c) => c.n > 60 && c.fixed === 0 && c.chatOnTop && c.purple === 0), JSON.stringify(ch));
  });

  // ── G. Save ──
  await step("G. Save", async () => {
  const n0 = st.writes.length;
  await save.evaluate((b) => b.click()); await sleep(600);
  check("G an untrusted Save click (script) writes nothing", st.writes.length === n0);
  const said0 = await status();
  await press(save);
  await ok("saved", () => page.evaluate(() => window.__redraws === 1)); // pressed when Roblox has the new look
  said = await status(), w = real(), body = w[0]?.body, hat = body?.assets.find((a) => a.id === 101);
  check("G Save: exactly ONE set-wearing-assets (after the CSRF handshake) with the whole list", w.length === 1 && body.assets.map((a) => a.id).sort((a, b) => a - b).join() === "101,104,106,201,203", JSON.stringify(body?.assets.map((a) => a.id)));
  check("G Save: hat meta = staged position / rotation / scale, clamped (rotation 90 -> 30)", hat && hat.meta.position.Y === 0.2 && hat.meta.rotation.Z === 30 && hat.meta.scale.X === 1.1 && hat.meta.scale.Z === 1.1 && hat.meta.position.X > 0 && hat.meta.position.X <= 0.25, JSON.stringify(hat?.meta));
  check("G Save: layered tee keeps its order meta; status says saved; Save disabled again", body?.assets.find((a) => a.id === 106)?.meta?.order === 10 && said !== said0 && /saved/i.test(said) && await save.isDisabled(), said);
  check("G Roblox's Redraw pressed once after the save", (await page.evaluate(() => window.__redraws ?? 0)) === 1);
  check("G no other write route was hit", st.otherWrites.length === 0 && st.outfits.length === 0, st.otherWrites.join(" "));
  });

  // ── H. Discard sends nothing ──
  await step("H. Discard sends nothing", async () => {
  n1 = st.writes.length;
  await press(btn(left, "Take off Round Glasses"));
  await ok("4 items", async () => (await count()) === 4, 3000);
  check("H take off (preview): count 4", (await count()) === 4);
  await press(right.locator('button.press[data-id="401"]'));
  await ok("5 items", async () => (await count()) === 5, 3000);
  check("H Recently Equipped item staged: count 5", (await count()) === 5);
  await press(discard); await sleep(300);
  check("H Discard: back to the saved list, nothing sent", (await worn()) === "101,104,106,201,203" && st.writes.length === n1 && await discard.isDisabled(), await worn());
  });

  // ── I. Save as new outfit (menu) ──
  await step("I. Save as new outfit (menu)", async () => {
  await press(btn(left, "Take off Red Fedora"));
  await press(btn(left, "More ways to save"));
  name = page.getByLabel("Name of the new outfit");
  await shown(name); await name.fill("Test look");
  await press(page.getByRole("button", { name: "Save as outfit", exact: true }));
  await ok("outfit saved", async () => /Saved the outfit|refused|did not|couldn't/i.test(await status()), 10000);
  const of = st.outfits.filter((o) => o.csrf);
  check("I Save as new outfit: one v3/outfits/create with the preview's items; the avatar itself not written", of.length === 1 && of[0].body.name === "Test look" && of[0].body.assets.map((a) => a.id).sort().join() === "101,104,106,203" && st.writes.length === n1, `${JSON.stringify(of[0]?.body?.assets?.map((a) => a.id))} ${await status()}`);
  check("I it says the avatar itself is not saved yet", /Saved the outfit "Test look"\. Your avatar itself is not saved yet\./.test(await status()), await status());
  });

  // ── J. views (still without the second hat: the stand-in model has parts for two accessories) ──
  await step("J. views (still without the second hat: the stand-in model has parts f", async () => {
  await ok("handles", async () => (await axes.count()) === 3);
  check("J the handles are there before", (await axes.count()) === 3);
  await view("Saved 2D picture");
  check("J 2D: the saved picture is shown, gizmo hidden", await stage.getByRole("img", { name: "Your saved avatar" }).count() === 1 && (await stage.locator("svg *").count()) === 0 && await canvas.evaluate((c) => { let o = 1; for (let x = c; x; x = x.parentElement ?? x.getRootNode().host) o *= getComputedStyle(x).visibility === "hidden" ? 0 : Number(getComputedStyle(x).opacity); return o; }) === 0); // what is seen: a hidden box does not hide a kit root inside it
  await view("Saved 2D picture");
  await press(discard);
  await view("Backdrop and floor");
  check("J Backdrop and floor", await stage.evaluate((e) => e.classList.contains("scene")));
  await stage.evaluate((e) => e.scrollIntoView()); await sleep(200);
  await view("Framed like the thumbnail"); await ok("camera", () => canvas.evaluate((c) => !!c.dataset.fov), 5000);
  check("J Framed like the thumbnail sets the thumbnail camera on the viewer", await canvas.evaluate((c) => !!c.dataset.fov));
  await page.screenshot({ path: path.join(OUT, "aved-dark-views.png") });
  check("J still exactly one avatar write in the whole run", real().length === 1);
  });

  // ── K. fallbacks ──
  await step("K. fallbacks", async () => {
  const untouched = (p) => p.evaluate(() => ({ ed: !!document.querySelector("#rx-aved-view,#rx-aved-left,#rx-aved-right"), hid: document.querySelectorAll("[data-rx-aved-hide]").length,
    pic: !!document.querySelector(".thumbnail-holder") && getComputedStyle(document.querySelector(".thumbnail-holder")).display !== "none", adv: !!document.querySelector("#rx-adv, #rx-side") /* avatar.quick (default on) folds Advanced into the quick tools */,
    tabs: document.querySelector("ul#horizontal-tabs").getClientRects().length > 0 }));
  await setSettings({ "avatar.aved": false });
  await open(page); await sleep(2500);
  const off = await untouched(page);
  check("K setting off: Roblox's editor untouched, Advanced is offered under Redraw", !off.ed && off.hid === 0 && off.pic && off.adv && off.tabs, JSON.stringify(off));
  await setSettings({ "avatar.aved": true }); st.avatarFail = true;
  await open(page); await sleep(4000); for (let i = 0; i < 40 && !(await untouched(page)).adv; i++) await sleep(500); // a lost first answer is asked for again three times
  const fb = await untouched(page);
  check("K avatar unreadable: nothing mounted, Roblox's picture visible, Advanced offered", !fb.ed && fb.hid === 0 && fb.pic && fb.adv, JSON.stringify(fb));
  st.avatarFail = false;
  // Roblox's markup changed: a container the editor needs is missing -> it gives up (after 10 s of retries) and leaves the page as it was
  for (const missing of ["thumb", "tabcontent"]) {
    pageOpts = { missing };
    await open(page);
    await page.waitForSelector("#rx-adv, #rx-side", { timeout: 30000 }).catch(() => null);
    await sleep(12_000); // past the last retry
    const m = await untouched(page);
    if (missing === "thumb") await page.screenshot({ path: path.join(OUT, "aved-fallback.png") });
    check(`K no ${missing === "thumb" ? ".avatar-thumbnail" : ".tab-content"}: nothing mounted or hidden, Roblox's tabs as they were, Advanced offered instead`, !m.ed && m.hid === 0 && m.tabs && m.adv && (missing === "thumb" || m.pic), JSON.stringify(m));
  }
  pageOpts = {};
  });

  check("no page errors", errs.length === 0, errs.join(" | "));
  console.log("other (stubbed, read-only) requests:", [...st.others].join(" ") || "none");
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
