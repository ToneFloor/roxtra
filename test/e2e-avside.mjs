// MOCK ONLY: "Quick tools under the avatar preview" (avatar.quick) + the outfit-picture fixes (avatar.repair) on a stand-in /my/avatar.
// Markup copies the live editor (2026-12-19): div.left-wrapper-placeholder > div.left-wrapper > div.section-content.remove-panel >
// div.avatar-back > div.avatar-thumbnail > #UserAvatar, then div.section-sliders, then div.redraw-avatar ("Avatar isn't loading correctly? Redraw");
// right: div.right-panel > div.right-wrapper > div.tab-wrapper > ul#horizontal-tabs > li.rbx-tab, then div.tab-content with the item grid.
// Roblox's chat bar is a fixed box bottom-right. Every Roblox API outside www is stubbed; anything else is aborted and fails the run.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-avside.mjs   (Brave: RX_BROWSER=brave node --import ./test/brave-preload.mjs test/e2e-avside.mjs)
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { answer, closeWelcome, shown, steps } from "./discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-avs-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
ctx.setDefaultTimeout(15_000); ctx.setDefaultNavigationTimeout(30_000);
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const step = steps(check, () => ctx.pages().at(-1)); // a step that stops is one FAIL, and the next one starts
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker", { timeout: 60_000 });
await closeWelcome(ctx);
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);

// ── mock world ──
const AV = { playerAvatarType: "R15", bodyColor3s: { headColor3: "FFCC99", torsoColor3: "FFCC99", leftArmColor3: "FFCC99", rightArmColor3: "FFCC99", leftLegColor3: "FFCC99", rightLegColor3: "FFCC99" },
  scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 },
  assets: [{ id: 101, name: "Cool Cap", assetType: { id: 8, name: "Hat" }, currentVersionId: 1 }, { id: 104, name: "Old Shirt", assetType: { id: 11, name: "Shirt" }, currentVersionId: 2 }], emotes: [] };
const OUTFITS = [{ id: 9001, name: "My Outfit", isEditable: true }, { id: 9002, name: "purp", isEditable: true }];
const DETAILS = { 9001: { id: 9001, name: "My Outfit", playerAvatarType: "R15", bodyColor3s: AV.bodyColor3s, scale: AV.scales, // "Replace" shows what is in it now
  assets: [{ id: 103, name: "Older Shirt", assetType: { id: 11, name: "Shirt" }, currentVersionId: 3 }] }, 9002: { id: 9002, name: "purp", playerAvatarType: "R6", bodyColor3s: AV.bodyColor3s, scale: AV.scales,
  assets: [{ id: 135067339151450, name: "F6 1.0 Classic - Torso", assetType: { id: 27, name: "Torso" }, currentVersionId: 5 }, { id: 101, name: "Cool Cap", assetType: { id: 8, name: "Hat" }, currentVersionId: 1 }] } };
const writes = [], leaks = [], errs = []; let assetThumbCalls = 0, avatarReads = 0;
const card = (id, type, name, blocked = false) => `<li class="list-item item-card seven-column"><div class="item-card-container remove-panel"><div class="item-card-link"><a class="item-card-thumb-container"><div class="item-card-thumb" data-thumbnail-target-id="${id}" data-thumbnail-type="${type}">${blocked ? `<span class="thumbnail-2d-container float-left overflow-hidden icon-blocked"></span>` : `<span class="thumbnail-2d-container"><img alt="" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==" style="width:150px;height:150px"></span>`}</div></a><div class="item-card-caption"><a class="item-card-name-link"><div class="item-card-name">${name}</div></a></div></div></div></li>`;
const PAGE_HTML = (theme) => `<!doctype html><title>Avatar</title><meta name="user-data" data-userid="10" data-name="me">
<body class="rbx-body ${theme}-theme" style="margin:0;font:14px sans-serif">
<div id="content" style="width:1100px;margin:0 auto;display:flex;gap:24px">
 <div class="left-wrapper-placeholder" style="flex:none;width:250px"><div class="left-wrapper" style="width:250px">
  <div class="section-content remove-panel"><div class="avatar-back"><div class="avatar-thumbnail"><div id="UserAvatar" style="width:250px;height:250px;background:#d9b38c"></div></div></div>
  <div class="section-sliders"><label>Body Type</label><input type="range" style="width:100%"></div>
  <div class="redraw-avatar text-secondary">Avatar isn't loading correctly? <button class="text-link" onclick="window.__redraws=(window.__redraws||0)+1">Redraw</button></div></div>
 </div></div>
 <div class="right-panel" style="flex:1;min-width:0"><div class="right-wrapper"><div class="tab-wrapper"><ul id="horizontal-tabs" class="nav nav-tabs" style="display:flex;list-style:none;gap:8px;padding:0">
  <li class="rbx-tab seven-tab"><a class="rbx-tab-heading"><span class="text-lead">Recent</span></a></li><li class="rbx-tab seven-tab" id="avatars-tab"><a class="rbx-tab-heading"><span class="text-lead">Avatars</span></a></li></ul></div>
  <div class="tab-content"><ul class="item-cards-stackable" id="recent" style="display:flex;flex-wrap:wrap;gap:6px;list-style:none;padding:0">${card(101, "Asset", "Cool Cap")}${card(9001, "Outfit", "My Outfit")}</ul></div></div></div>
</div>
<div id="chat-container" style="position:fixed;right:0;bottom:0;width:320px;height:40px;background:#444">Chat</div>
<script>
window.__leftW = document.querySelector(".left-wrapper").getBoundingClientRect().width;
// like Roblox: Avatars renders a NEW card list only after its fetch (~800 ms), no scroll
document.getElementById("avatars-tab").addEventListener("click", () => setTimeout(() => {
  document.querySelector(".tab-content").innerHTML = '<ul class="item-cards-stackable" id="outfits" style="display:flex;flex-wrap:wrap;gap:6px;list-style:none;padding:0">' + ${JSON.stringify(card(9001, "Outfit", "My Outfit") + card(9002, "Outfit", "purp", true))} + '</ul>';
}, 800));
</script></body>`;
const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const opt = (r) => r.request().method() === "OPTIONS" ? (r.fulfill({ status: 204, headers: cors }), true) : false;
/** A write endpoint with Roblox's CSRF handshake; only the token-bearing request counts as a write. */
const writer = (rec) => (r) => {
  if (opt(r)) return;
  const req = r.request();
  if (!req.headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok" });
  writes.push({ method: req.method(), url: req.url(), body: req.postDataJSON() });
  rec(r, req);
};
let theme = "light";
async function setup(page) {
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => { leaks.push(r.request().method() + " " + r.request().url()); r.abort(); });
  await page.route("https://www.roblox.com/my/avatar**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: PAGE_HTML(theme) }));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => opt(r) || json(r, { id: 10, name: "me" }));
  await page.route("https://avatar.roblox.com/v2/avatar/avatar", (r) => opt(r) || (avatarReads++, json(r, AV)));
  await page.route("https://avatar.roblox.com/v1/avatar-rules", (r) => opt(r) || json(r, { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 3 }, { id: 11, name: "Shirt", maxNumber: 1 }] }));
  await page.route(/^https:\/\/avatar\.roblox\.com\/v2\/avatar\/users\/10\/outfits\?/, (r) => opt(r) || json(r, { data: OUTFITS, paginationToken: null }));
  await page.route(/^https:\/\/avatar\.roblox\.com\/v3\/outfits\/(\d+)\/details$/, (r) => opt(r) || json(r, DETAILS[r.request().url().match(/(\d+)\/details/)[1]] ?? {}, DETAILS[r.request().url().match(/(\d+)\/details/)[1]] ? 200 : 404));
  await page.route("https://avatar.roblox.com/v3/outfits/create", writer((r) => json(r, { id: 9100, name: "x" })));
  await page.route(/^https:\/\/avatar\.roblox\.com\/v3\/outfits\/\d+$/, writer((r) => json(r, {})));
  await page.route("https://avatar.roblox.com/v1/avatar/set-player-avatar-type", writer((r, req) => { AV.playerAvatarType = req.postDataJSON().playerAvatarType === 1 ? "R6" : "R15"; json(r, { success: true }); }));
  await page.route("https://avatar.roblox.com/v1/avatar/render", (r) => opt(r) || json(r, { state: "Error", imageUrl: null }));
  await page.route(/thumbnails\.roblox\.com\/v1\/users\/outfits\?/, (r) => json(r, { data: [{ targetId: 9001, state: "Completed", imageUrl: "" }, { targetId: 9002, state: "Blocked", imageUrl: "" }] }));
  // live 2026-12-19: Roblox answers 429 to the asset-thumbnail batch now and then; here the first 4 answers (one whole rbx() with its 3 retries) are 429
  await page.route(/thumbnails\.roblox\.com\/v1\/assets\?/, (r) => ++assetThumbCalls <= 4 ? json(r, { errors: [{ code: 0, message: "" }] }, 429)
    : json(r, { data: [{ targetId: 135067339151450, state: "Blocked", imageUrl: "" }, { targetId: 101, state: "Completed", imageUrl: "" }] }));
}
const open = async (p) => { await p.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await p.waitForSelector("#rx-side", { timeout: 8000 }).catch(() => 0); };
const nW = (pred) => writes.filter(pred).length;
const waitFor = async (p, fn, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await p.waitForTimeout(100); } return false; };

try {
  await setSettings({ "avatar.studio": false, "avatar.aved": false }); // the full editor would hide Roblox's
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errs.push(e.message));
  await setup(page);
  await open(page);
  const side = page.locator("#rx-side"), btn = (name) => side.getByRole("button", { name, exact: true }), status = async () => (await side.getByRole("status").allInnerTexts()).join(" "); // innerText of the host itself is empty: its text is in our root
  let bad;

  // ── placement ──
  await step("placement", async () => {
  const pos = await page.evaluate(() => {
    const s = document.getElementById("rx-side"), red = document.querySelector(".redraw-avatar"), left = document.querySelector(".left-wrapper");
    const r = s?.getBoundingClientRect(), chat = document.getElementById("chat-container").getBoundingClientRect();
    return { after: red?.nextElementSibling === s, inLeft: !!s && left.contains(s), leftW: left.getBoundingClientRect().width, leftW0: window.__leftW,
      sideW: r?.width, overflow: s ? s.scrollWidth - s.clientWidth : -1, pageX: document.scrollingElement.scrollWidth - innerWidth,
      chatHit: !!r && !(r.right <= chat.left || r.left >= chat.right || r.bottom <= chat.top || r.top >= chat.bottom), advBtn: !!document.getElementById("rx-adv") };
  });
  check("mounts right after .redraw-avatar inside the left column", pos.after && pos.inLeft, JSON.stringify(pos));
  check("left column width unchanged; panel fits it", pos.leftW === pos.leftW0 && pos.sideW <= pos.leftW && pos.overflow <= 0, JSON.stringify(pos));
  check("no horizontal page scroll", pos.pageX <= 0, String(pos.pageX));
  check("chat bar not covered", !pos.chatHit);
  check("the separate Advanced link is folded into the panel (no duplicate)", !pos.advBtn);
  check("load: no avatar read before the pointer reaches the block", avatarReads === 0, String(avatarReads));
  await btn("Save as outfit").hover();
  check("R15 shown as the current avatar type (one read on hover)", await waitFor(page, async () => await side.getByRole("radio", { name: "R15" }).getAttribute("aria-checked") === "true"));
  check("load: nothing written", writes.length === 0, JSON.stringify(writes));
  await page.screenshot({ path: path.join(OUT, "avside-light.png") });
  });

  // ── Save as outfit ──
  await step("Save as outfit", async () => {
  await btn("Save as outfit").click();
  const nameField = side.getByRole("textbox"); await nameField.waitFor(); await shown(btn("Save"));
  check("Save as outfit opens an inline name field (no write yet, no alert)", await nameField.count() === 1 && writes.length === 0);
  await btn("Save").click();
  check("empty name is refused inline", await waitFor(page, async () => /name/i.test((await side.getByRole("alert").allInnerTexts()).join(" "))) && writes.length === 0);
  await nameField.fill("ROXTRA test");
  check("untrusted click on Save writes nothing", await btn("Save").evaluate(async (b) => { b.click(); await new Promise((r) => setTimeout(r, 600)); return true; }) && writes.length === 0);
  await btn("Save").click();
  await waitFor(page, () => nW((w) => w.url.endsWith("/v3/outfits/create")) >= 1);
  await page.waitForTimeout(500);
  const cr = writes.filter((w) => w.url.endsWith("/v3/outfits/create"));
  check("Save sends exactly ONE create with the name and the worn look", cr.length === 1 && cr[0].body.name === "ROXTRA test" && cr[0].body.assets.map((a) => a.id).join() === "101,104" && cr[0].body.outfitType === 1, JSON.stringify(cr));
  check("Save reports success", await waitFor(page, async () => /Saved "ROXTRA test"/.test(await status())));
  });

  // ── Update outfit: pick, press, then a yes in our window ──
  await step("Update outfit: pick, press, then a yes in our window", async () => {
  const ask = page.getByRole("alertdialog");
  await btn("Update outfit").click();
  await side.locator("button[aria-haspopup=listbox]").click(); await page.getByRole("option", { name: "My Outfit" }).click();
  await side.getByRole("button", { name: /^Replace/ }).click(); await ask.waitFor();
  check("Update: first click only asks to confirm", nW((w) => w.method === "PATCH") === 0 && /Replace "My Outfit"\?/.test(await ask.innerText()) && /Older Shirt/.test(await ask.innerText()), await ask.innerText());
  await answer(ask, "Replace");
  await waitFor(page, () => nW((w) => w.method === "PATCH") >= 1);
  const up = writes.filter((w) => w.method === "PATCH");
  check("Update: one PATCH v3/outfits/9001 keeping its name", up.length === 1 && up[0].url.endsWith("/v3/outfits/9001") && up[0].body.name === "My Outfit", JSON.stringify(up));
  });

  // ── Copy IDs ──
  await step("Copy IDs", async () => {
  await waitFor(page, async () => /is now what you wear/.test(await status())); // one thing at a time
  await btn("Copy IDs").click();
  await btn("Copied").waitFor();
  check("Copy IDs copies what you wear", (await page.evaluate(() => navigator.clipboard.readText().catch(() => ""))) === "101, 104", await page.evaluate(() => navigator.clipboard.readText().catch((e) => String(e))));
  });

  // ── R6 ──
  await step("R6", async () => {
  const r0 = await page.evaluate(() => window.__redraws ?? 0);
  await side.getByRole("radio", { name: "R6" }).click();
  await waitFor(page, () => nW((w) => w.url.endsWith("set-player-avatar-type")) >= 1);
  await waitFor(page, async () => await page.evaluate(() => window.__redraws ?? 0) > r0); // once Roblox has answered
  const ty = writes.filter((w) => w.url.endsWith("set-player-avatar-type"));
  check("R6: one set-player-avatar-type {1}, Redraw pressed, R6 shown", ty.length === 1 && ty[0].body.playerAvatarType === 1 && (await page.evaluate(() => window.__redraws ?? 0)) > r0
    && await waitFor(page, async () => await side.getByRole("radio", { name: "R6" }).getAttribute("aria-checked") === "true"), JSON.stringify(ty));
  });

  // ── Wear by ID folds open the Advanced panel inside the block ──
  await step("Wear by ID folds open the Advanced panel inside the block", async () => {
  await side.getByRole("button", { name: /^Wear by ID/ }).click();
  check("Wear by ID opens the Advanced panel inside the quick tools", await waitFor(page, () => side.locator("[data-rx=advanced]").getByLabel("Item links or IDs").isVisible()));
  check("worn list loads in it", await waitFor(page, () => side.locator("[data-rx=advanced] [data-rx=adv-item][data-id='101']").isVisible()));
  check("Open ROXTRA avatar tools button present", await btn("Open ROXTRA avatar tools").isVisible());
  });

  // ── Avatars tab: the block stays; the new outfit list is checked without a scroll; a 429 is retried ──
  await step("Avatars tab: the block stays; the new outfit list is checked without a", async () => {
  await page.click("#avatars-tab");
  check("Avatars tab: quick tools still visible", await btn("Save as outfit").isVisible());
  const badged = await waitFor(page, () => page.$("#outfits [data-rx=outfit-unavailable]").then(Boolean), 30000);
  check("blocked outfit in a list drawn after a tab click gets its badge without any scroll, after a 429", badged && assetThumbCalls >= 5,
    `calls=${assetThumbCalls} ${await page.$eval("#outfits", (u) => u.innerHTML.slice(0, 300)).catch(() => "")}`);
  check("healthy outfit left alone", !(await page.$("#outfits li:first-child [data-rx=outfit-unavailable]")));
  await page.screenshot({ path: path.join(OUT, "avside-outfits.png") });
  });

  // ── dark theme ──
  await step("dark theme", async () => {
  theme = "dark"; await open(page);
  // the block has no box of its own any more: a button on it shows the surface and the text colour
  const look = () => btn("Update outfit").evaluate((b) => { const cs = getComputedStyle(b); return { bg: cs.backgroundColor, fg: cs.color, x: document.scrollingElement.scrollWidth - innerWidth }; });
  const dark = await look();
  theme = "light"; await open(page);
  const light = await look();
  check("light and dark use the page theme (different surfaces, no horizontal scroll)", dark.bg !== light.bg && dark.fg !== light.fg && dark.x <= 0, JSON.stringify({ dark, light }));
  theme = "dark"; await open(page); await page.screenshot({ path: path.join(OUT, "avside-dark.png") }); theme = "light";
  });

  // ── BREAK TEST: quick tools off -> no block, the old Advanced link comes back ──
  await step("BREAK TEST: quick tools off -> no block, the old Advanced link comes b", async () => {
  await setSettings({ "avatar.quick": false });
  await open(page); await page.waitForTimeout(1500);
  check("BREAK: avatar.quick off -> no quick tools (so the checks above can fail)", !(await page.$("#rx-side")));
  check("off: the Advanced link is back", await waitFor(page, () => page.locator("#rx-adv").getByRole("button", { name: "Advanced" }).isVisible()));
  await setSettings({ "avatar.quick": true });

  bad = leaks.filter((l) => !/rbxcdn/.test(l));
  });
  check("every Roblox request outside www was stubbed", bad.length === 0, bad.join(" "));
  check("only the clicked writes were sent (1 create, 1 PATCH, 1 type)", writes.length === 3, JSON.stringify(writes.map((w) => w.url)));
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
