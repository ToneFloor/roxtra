// Run: node next/build.mjs --test, then RX_OUT=dist-next-test node test/e2e-avtabs.mjs
// MOCK ONLY: /my/avatar needs a login, so the page and every API are stubbed (nothing reaches Roblox; any unstubbed Roblox request fails the run).
// Markup mirrors the owner's live page (docs/port/specs/live-selectors.md, /my/avatar 2026-12-18): .avatar-tabs-scroller > .tab-wrapper >
// .right-wrapper > ul#horizontal-tabs (nine 134 px tabs in 938 px, overflow-x hidden, flex nowrap, a right-arrow scroller), item cards
// li.item-card.seven-column > .item-card-container > .item-card-thumb[data-thumbnail-target-id][data-thumbnail-type] > span.thumbnail-2d-container > img.
// The scroller-arrow class name, the dropdown markup and Roblox's "Outfit" thumbnail type are ASSUMED (not seen live).
// Part 1 "Show all avatar editor tabs": every tab visible without the scroller, no horizontal overflow, rows aligned, menus fit; with the
// setting off the same probe sees the hidden tabs (so the check can fail).
// Part 2 "Fix outfits with deleted items": the broken card on screen gets a picture + badge, the off-screen one is not looked at until it
// scrolls in, a healthy card keeps Roblox's own click, the broken one shows the unavailable items and wears the rest only after the confirm.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { answer, closeWelcome, steps } from "../next/test/discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const step = steps(check, () => ctx.pages().at(-1)); // a step that stops is one FAIL, and the next one starts
const ctx = await launchTempContext("rx-avt-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
ctx.setDefaultTimeout(15_000); ctx.setDefaultNavigationTimeout(30_000);
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx);
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token" };
const json = (route, body, status = 200, extra = {}) => route.fulfill({ status, headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const PLACEHOLDER = "https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/150/150/UnapprovedImage/Webp/noFilter";

// ── mock world ──
const HEX = "FFCC99";
const C3 = { headColor3: HEX, torsoColor3: HEX, rightArmColor3: HEX, leftArmColor3: HEX, rightLegColor3: HEX, leftLegColor3: HEX };
const SC = { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 };
const A = (id, t, tn, name) => ({ id, name, assetType: { id: t, name: tn }, currentVersionId: id * 10 });
const AV = { playerAvatarType: "R15", bodyColor3s: { ...C3 }, scales: { ...SC }, assets: [A(13, 8, "Hat", "Red Cap"), A(50, 11, "Shirt", "Now Shirt")], emotes: [] };
const OUTFITS = {
  2001: { id: 2001, name: "Old look", playerAvatarType: "R15", assets: [A(11, 11, "Shirt", "[ Content Deleted ]"), A(12, 12, "Pants", "Cool Pants"), A(13, 8, "Hat", "Red Cap"), A(14, 41, "HairAccessory", "Brown Hair")], bodyColor3s: { ...C3 }, scale: { ...SC } },
  2004: { id: 2004, name: "Far below", playerAvatarType: "R15", assets: [A(21, 2, "TShirt", "[ Content Deleted ]"), A(13, 8, "Hat", "Red Cap")], bodyColor3s: { ...C3 }, scale: { ...SC } },
};
const BLOCKED_OUTFITS = new Set([2001, 2004]), BLOCKED_ASSETS = new Set([11, 12, 21]);
const reads = { outfitStates: [], assetStates: [], details: [], render: [] }; const writes = []; const leaks = []; const errs = [];

const TABS = ["Recent", "Avatars", "Body", "Makeup", "Clothing", "Accessories", "Backgrounds", "Animations"];
const menu = (n) => `<div class="dropdown-menu">${Array.from({ length: 5 }, (_, c) => `<ul class="menu-column"><li class="menu-head">${n} ${c + 1}</li>${Array.from({ length: 4 }, (_, i) => `<li><a>Sub ${c + 1}.${i + 1}</a></li>`).join("")}</ul>`).join("")}</div>`;
const card = (id, name, img, type = "Outfit") => `<li class="list-item item-card seven-column" data-id="${id}" onclick="window.__robloxWear=(window.__robloxWear||[]).concat(${id})"><div></div><div class="item-card-container remove-panel"><div class="item-card-link"><a class="item-card-thumb-container" data-item-name="${name}"><div class="item-card-thumb" data-thumbnail-target-id="${id}" data-thumbnail-type="${type}"><span class="thumbnail-2d-container${img === PLACEHOLDER ? " icon-blocked" : ""}"><img alt="" src="${img}"></span></div></a><div class="item-card-caption"><a class="item-card-name-link"><div class="item-card-name">${name}</div></a></div></div></div></li>`;
// Roblox-like CSS for what matters: the scroller (fixed 134 px tabs, nowrap, hidden overflow, arrow), Bootstrap-style dropdowns, the active
// underline as an inset box-shadow on the heading (Roblox's real rule), 7-column cards.
const PAGE_HTML = (theme) => `<!doctype html><html><head><meta name="user-data" data-userid="10"><title>Avatar</title><style>
body{margin:0;font:16px/1.3 "Helvetica Neue",Arial,sans-serif} body.dark-theme{background:#121215;color:#d5d7dd} body.light-theme{background:#fff;color:#393b3d}
#content{width:970px;margin:0 auto;padding:12px 16px}
.avatar-tabs-scroller{position:relative;width:938px}
.tab-wrapper{display:flex;align-items:stretch}
.right-wrapper{overflow:hidden;width:938px;flex:none}
.scroller-arrow-right{position:absolute;right:0;top:0;height:48px;width:32px;z-index:3}
ul#horizontal-tabs{display:flex;flex-wrap:nowrap;overflow-x:hidden;width:938px;margin:0;padding:0;list-style:none}
ul#horizontal-tabs>li{width:134px;flex:none;position:relative}
.rbx-tab-heading{display:block;position:relative;height:48px;line-height:48px;text-align:left;padding:0 12px;cursor:pointer}
.icon-down-16x16{position:absolute;right:6px;top:16px;width:16px;height:16px;background:currentColor;opacity:.35;border-radius:3px}
.rbx-tab.active .rbx-tab-heading{box-shadow:0 -4px 0 0 currentColor inset}
.dropdown-menu{display:none;position:absolute;top:100%;left:0;z-index:10;padding:8px;background:#f2f4f5;flex-direction:row;flex-wrap:nowrap;overflow-x:auto}
body.dark-theme .dropdown-menu{background:#191a1f}
.rbx-tab.open .dropdown-menu{display:flex}
.menu-column{width:200px;flex:none;list-style:none;margin:0;padding:0 8px}
.item-cards-stackable{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0;margin:16px 0}
.item-card{width:126px}.item-card-thumb{width:126px;height:126px;background:#e3e5e8}.thumbnail-2d-container,.thumbnail-2d-container img{display:block;width:100%;height:100%}
#chat-container{position:fixed;right:6px;bottom:0;width:260px;height:40px;background:#888}
</style></head><body class="${theme}-theme rbx-body"><div id="content">
<div class="rbx-tabs-horizontal rbx-tabs-horizontal-seven-column avatar-tabs-scroller"><div class="tab-wrapper"><div class="right-wrapper right-wrapper-seven-column">
<ul id="horizontal-tabs" class="nav nav-tabs">${TABS.map((t, i) => `<li class="rbx-tab${i === 2 ? " active" : ""}"><a class="rbx-tab-heading" onclick="const li=this.parentElement;const o=li.classList.contains('open');document.querySelectorAll('#horizontal-tabs>li.open').forEach(x=>x.classList.remove('open'));if(!o)li.classList.add('open')"><span class="text-lead">${t}</span>${t === "Backgrounds" ? "" : `<span class="icon-down-16x16"></span>`}</a>${menu(t)}</li>`).join("")}</ul>
</div><button class="scroller-arrow-right" type="button">&rsaquo;</button></div></div>
<div class="redraw-avatar"><button onclick="window.__redraws=(window.__redraws||0)+1">Redraw</button></div>
<ul class="item-cards-stackable" id="outfits">${card(2001, "Old look", PLACEHOLDER)}${card(2002, "Fine look", "https://t0.rbxcdn.com/mock.png")}${card(3001, "A hat", "https://t0.rbxcdn.com/mock.png", "Asset")}</ul>
<div style="height:2400px"></div>
<ul class="item-cards-stackable" id="far">${card(2004, "Far below", PLACEHOLDER)}</ul>
</div><div id="chat-container">Chat</div></body></html>`;
let theme = "light";

async function setup(page) {
  page.on("pageerror", (e) => errs.push(e.message));
  await page.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => { leaks.push(r.request().url()); r.abort(); });
  await page.route("https://www.roblox.com/my/avatar**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: PAGE_HTML(theme) }));
  await page.route(/^https:\/\/t[r0-7]\.rbxcdn\.com\//, (r) => r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: png }));
  await page.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "me" }));
  await page.route(/thumbnails\.roblox\.com\/v1\/users\/outfits\?/, (r) => { const ids = new URL(r.request().url()).searchParams.get("userOutfitIds").split(",").map(Number); reads.outfitStates.push(ids);
    json(r, { data: ids.map((id) => BLOCKED_OUTFITS.has(id) ? { targetId: id, state: "Blocked", imageUrl: "", version: "TN3" } : { targetId: id, state: "Completed", imageUrl: "https://t0.rbxcdn.com/mock.png", version: "TN3" }) }); });
  await page.route(/thumbnails\.roblox\.com\/v1\/assets\?/, (r) => { const ids = new URL(r.request().url()).searchParams.get("assetIds").split(",").map(Number); reads.assetStates.push(ids);
    json(r, { data: ids.map((id) => ({ targetId: id, state: BLOCKED_ASSETS.has(id) ? "Blocked" : "Completed", imageUrl: BLOCKED_ASSETS.has(id) ? PLACEHOLDER : "https://t0.rbxcdn.com/mock.png", version: "TN3.5" })) }); });
  await page.route(/avatar\.roblox\.com\/v3\/outfits\/(\d+)\/details/, (r) => { const id = Number(/outfits\/(\d+)\//.exec(r.request().url())[1]); reads.details.push(id); OUTFITS[id] ? json(r, OUTFITS[id]) : json(r, { errors: [{ code: 1 }] }, 404); });
  await page.route("https://avatar.roblox.com/v2/avatar/avatar", (r) => json(r, AV));
  await page.route("https://avatar.roblox.com/v1/avatar/render", (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (!req.headers()["x-csrf-token"]) return json(r, { errors: [{ code: 0, message: "Token Validation Failed" }] }, 403, { "x-csrf-token": "tok-render" });
    const key = JSON.stringify(req.postDataJSON()); const seen = reads.render.filter((b) => b === key).length; reads.render.push(key);
    json(r, seen === 0 ? { targetId: 0, state: "Pending" } : { targetId: 0, state: "Completed", imageUrl: "https://t0.rbxcdn.com/repaired.png" });
  });
  for (const p of ["v2/avatar/set-wearing-assets", "v2/avatar/set-body-colors", "v1/avatar/set-scales", "v1/avatar/set-player-avatar-type"]) await page.route(`https://avatar.roblox.com/${p}`, (r) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (!req.headers()["x-csrf-token"]) return json(r, {}, 403, { "x-csrf-token": "tok-avatar" });
    writes.push({ url: p, body: req.postDataJSON() });
    if (p.endsWith("set-wearing-assets")) AV.assets = req.postDataJSON().assets.map((a) => ({ ...a, name: "x" }));
    // kept like Roblox does: what is worn is read back after the change
    if (p.endsWith("set-body-colors")) AV.bodyColor3s = req.postDataJSON();
    if (p.endsWith("set-scales")) AV.scales = req.postDataJSON();
    if (p.endsWith("set-player-avatar-type")) AV.playerAvatarType = req.postDataJSON().playerAvatarType;
    json(r, { success: true, invalidAssetIds: [] });
  });
}
const open = async (page) => { await page.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#horizontal-tabs > li.rx-studio-tab", { timeout: 15000 }); await page.waitForTimeout(400); };
const tabLayout = (page) => page.evaluate(() => {
  const ul = document.querySelector("ul#horizontal-tabs"), sc = document.querySelector(".avatar-tabs-scroller"), u = ul.getBoundingClientRect();
  // the visible content of a tab: its label and chevron boxes, plus a ::before mark (ROXTRA's dot) and the flex gap before the label
  const content = (hd) => {
    const rs = [...hd.children].map((c) => c.getBoundingClientRect()).filter((x) => x.width);
    let l = Math.min(...rs.map((x) => x.left)), r = Math.max(...rs.map((x) => x.right));
    const b = getComputedStyle(hd, "::before");
    if (b.content !== "none" && b.display !== "none") l -= parseFloat(b.width) + (parseFloat(getComputedStyle(hd).columnGap) || 0) + parseFloat(b.marginRight || 0);
    return { cl: l, cr: r };
  };
  const lis = [...ul.children].map((li) => { const r = li.getBoundingClientRect(), hd = li.querySelector(".rbx-tab-heading, a, span"), h = hd?.getBoundingClientRect(); return { t: li.innerText.trim(), l: r.left, r: r.right, top: Math.round(r.top), h: Math.round(r.height), hb: h ? Math.round(h.bottom) : 0, b: Math.round(r.bottom), ...(hd ? content(hd) : { cl: r.left, cr: r.right }),
    visible: (() => { const e = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return !!e && li.contains(e); })() }; });
  const arrow = document.querySelector(".scroller-arrow-right");
  const act = document.querySelector("#horizontal-tabs > li.active .rbx-tab-heading");
  return { lis, ulW: ul.clientWidth, ulSW: ul.scrollWidth, scSW: sc.scrollWidth, scW: sc.clientWidth, uL: u.left, uR: u.right, arrow: getComputedStyle(arrow).display, active: act ? getComputedStyle(act).boxShadow : "" };
});
const rowsOf = (lis) => [...new Set(lis.map((x) => x.top))];

try {
  let page, ask, L;
  // ── Part 1a: setting OFF (the probe must see the problem) ──
  await step("Part 1a: setting OFF (the probe must see the problem)", async () => {
  await setSettings({ "avatar.studio": false, "avatar.wrap": false, "avatar.repair": false }); // the full editor would hide Roblox's
  page = await ctx.newPage(), ask = page.getByRole("alertdialog"); await setup(page); await open(page);
  L = await tabLayout(page);
  check("off: 9 tabs incl. ROXTRA, and the probe sees tabs hidden behind the scroller", L.lis.length === 9 && L.lis.at(-1).t === "ROXTRA" && L.lis.some((x) => x.r > L.uR + 1 || !x.visible) && L.ulSW > L.ulW && L.arrow !== "none", JSON.stringify(L.lis.map((x) => [x.t, x.r, x.visible])));
  await page.close();
  });

  // ── Part 1b: setting ON (default) ──
  await step("Part 1b: setting ON (default)", async () => {
  await setSettings({ "avatar.wrap": true, "avatar.repair": true });
  page = await ctx.newPage(); ask = page.getByRole("alertdialog"); await setup(page); await open(page);
  L = await tabLayout(page);
  check("on: all 9 tabs (ROXTRA too) visible inside the 938 px row, nothing hidden", L.lis.length === 9 && L.lis.every((x) => x.visible && x.l >= L.uL - 0.5 && x.r <= L.uR + 0.5), JSON.stringify(L.lis.map((x) => [x.t, Math.round(x.l), Math.round(x.r), x.visible])));
  check("on: no horizontal overflow (tab row and scroller)", L.ulSW <= L.ulW && L.scSW <= L.scW, JSON.stringify({ ulSW: L.ulSW, ulW: L.ulW, scSW: L.scSW, scW: L.scW }));
  check("on: the scroller arrow is hidden", L.arrow === "none", L.arrow);
  check("on: rows aligned (each row one top, every tab the same height)", rowsOf(L.lis).every((top) => new Set(L.lis.filter((x) => x.top === top).map((x) => x.h)).size === 1) && new Set(L.lis.map((x) => x.h)).size === 1, JSON.stringify(L.lis.map((x) => [x.t, x.top, x.h])));
  check("on: the nine tabs fit ONE row at 938 px", rowsOf(L.lis).length === 1, JSON.stringify(L.lis.map((x) => [x.t, x.top])));
  const gaps = L.lis.slice(1).map((x, i) => x.cl - L.lis[i].cr);
  check("on: evenly spaced (gaps between neighbouring labels within 2 px)", Math.max(...gaps) - Math.min(...gaps) <= 2 && Math.min(...gaps) >= 16, JSON.stringify(gaps.map((g) => Math.round(g * 10) / 10)));
  check("on: every label (with its chevron or dot) centred in its tab within 2 px", L.lis.every((x) => Math.abs((x.cl - x.l) - (x.r - x.cr)) <= 2), JSON.stringify(L.lis.map((x) => [x.t, Math.round(x.cl - x.l), Math.round(x.r - x.cr)])));
  const chev = await page.evaluate(() => [...document.querySelectorAll("#horizontal-tabs .icon-down-16x16")].map((c) => Math.round(c.getBoundingClientRect().left - c.previousElementSibling.getBoundingClientRect().right)));
  check("on: chevrons sit the same distance after their label", chev.length === 7 && new Set(chev).size === 1, JSON.stringify(chev));
  const rx = await page.evaluate(() => { const a = document.querySelector("#horizontal-tabs > li.rx-studio-tab [data-rx=studio-tab]"), b = getComputedStyle(a, "::before"), o = document.querySelector("#horizontal-tabs > li:first-child .rbx-tab-heading");
    return { dot: b.content !== "none" && b.width === "6px", bg: b.backgroundColor, h: Math.round(a.getBoundingClientRect().height), oh: Math.round(o.getBoundingClientRect().height), font: getComputedStyle(a).fontSize === getComputedStyle(o).fontSize };
  });
  check("on: the ROXTRA tab looks like the others (same height and font) with a brand-red dot", rx.dot && /rgb\(200, 22, 29\)/.test(rx.bg) && rx.h === rx.oh && rx.font, JSON.stringify(rx));
  await page.screenshot({ path: path.join(OUT, "avtabs-row-light.png"), clip: { x: 140, y: 0, width: 960, height: 70 } });
  check("on: active underline is still on the active tab's heading, at its bottom", /inset/.test(L.active) && L.lis[2].hb === L.lis[2].b, `${L.active} ${L.lis[2].hb}/${L.lis[2].b}`);
  });
  // narrower row: wraps onto more rows, still nothing hidden
  await step("narrower row: wraps onto more rows, still nothing hidden", async () => {
  await page.evaluate(() => { document.querySelector(".avatar-tabs-scroller").style.width = "560px"; });
  const N = await tabLayout(page);
  check("narrow (560 px): tabs wrap onto 2+ rows, all visible, no overflow", rowsOf(N.lis).length >= 2 && N.lis.every((x) => x.visible && x.r <= N.uR + 0.5) && N.ulSW <= N.ulW, JSON.stringify(N.lis.map((x) => [x.t, x.top, Math.round(x.r)])));
  await page.screenshot({ path: path.join(OUT, "avtabs-narrow.png"), clip: { x: 0, y: 0, width: 1000, height: 260 } });
  await page.evaluate(() => { document.querySelector(".avatar-tabs-scroller").style.width = ""; });
  });
  // sub-category menu of a tab at the right end: columns wrap into a grid inside the tab block, no sideways scrolling
  await step("sub-category menu of a tab at the right end: columns wrap into a grid ", async () => {
  await page.click("#horizontal-tabs > li:nth-child(8) .rbx-tab-heading");
  await page.waitForTimeout(300);
  const M = await page.evaluate(() => {
    const m = document.querySelector("#horizontal-tabs > li.open .dropdown-menu"), b = document.querySelector(".avatar-tabs-scroller").getBoundingClientRect(), r = m.getBoundingClientRect();
    const cols = [...m.children].map((c) => Math.round(c.getBoundingClientRect().top));
    return { l: r.left, r: r.right, bl: b.left, br: b.right, sw: m.scrollWidth, cw: m.clientWidth, rows: new Set(cols).size, docSW: document.documentElement.scrollWidth, docW: document.documentElement.clientWidth };
  });
  check("menu: the Animations menu stays inside the tab block, columns stack into a grid, no horizontal scroll", M.l >= M.bl - 1 && M.r <= M.br + 1 && M.sw <= M.cw && M.docSW <= M.docW, JSON.stringify(M));
  await page.screenshot({ path: path.join(OUT, "avtabs-menu-light.png"), clip: { x: 0, y: 0, width: 1000, height: 420 } });
  await page.click("#horizontal-tabs > li:nth-child(8) .rbx-tab-heading");
  });
  // same menu in a 560 px block: the five 200 px columns no longer fit side by side, so they stack into rows
  await step("same menu in a 560 px block: the five 200 px columns no longer fit sid", async () => {
  await page.evaluate(() => { document.querySelector(".avatar-tabs-scroller").style.width = "560px"; });
  await page.click("#horizontal-tabs > li:nth-child(8) .rbx-tab-heading"); await page.waitForTimeout(300);
  const M2 = await page.evaluate(() => {
    const m = document.querySelector("#horizontal-tabs > li.open .dropdown-menu"), b = document.querySelector(".avatar-tabs-scroller").getBoundingClientRect(), r = m.getBoundingClientRect();
    return { l: r.left, r: r.right, bl: b.left, br: b.right, sw: m.scrollWidth, cw: m.clientWidth, rows: new Set([...m.children].map((c) => Math.round(c.getBoundingClientRect().top))).size };
  });
  check("menu (560 px block): columns stack into a grid of 2+ rows, inside the block, no horizontal scroll", M2.rows >= 2 && M2.l >= M2.bl - 1 && M2.r <= M2.br + 1 && M2.sw <= M2.cw, JSON.stringify(M2));
  await page.screenshot({ path: path.join(OUT, "avtabs-menu-narrow.png"), clip: { x: 0, y: 0, width: 1000, height: 600 } });
  await page.click("#horizontal-tabs > li:nth-child(8) .rbx-tab-heading");
  await page.evaluate(() => { document.querySelector(".avatar-tabs-scroller").style.width = ""; });
  });

  // ── Part 2: outfits with deleted items ──
  await step("Part 2: outfits with deleted items", async () => {
  await page.waitForSelector("[data-rx=outfit-unavailable]", { timeout: 15000 });
  await page.waitForSelector("img[data-rx=outfit-repaired]", { timeout: 15000 });
  const B = await page.evaluate(() => {
    const c = (id) => document.querySelector(`li[data-id="${id}"]`);
    const b = c(2001).querySelector("[data-rx=outfit-unavailable]"), pic = c(2001).querySelector("img[data-rx=outfit-repaired]"), th = c(2001).querySelector(".item-card-thumb").getBoundingClientRect(), br = b.getBoundingClientRect();
    return { badge: b.textContent, title: b.title, pic: pic.getAttribute("src"), inCard: br.left >= th.left && br.right <= th.right && br.bottom <= th.bottom, placeholderHidden: getComputedStyle(c(2001).querySelector("img:not(.rx-ob-pic)")).visibility,
      healthy: !c(2002).querySelector(".rx-ob-badge, .rx-ob-pic") && !c(2002).dataset.rxBroken, asset: !c(3001).dataset.rxBroken, far: !c(2004).dataset.rxBroken };
  });
  check("broken card on screen: badge '2 items unavailable' (deleted name + moderated), inside the picture", B.badge === "2 items unavailable" && /Deleted item \(Shirt\) #11/.test(B.title) && /Cool Pants \(Pants\) #12/.test(B.title) && B.inCard, JSON.stringify(B));
  check("broken card: a rendered picture replaces Roblox's placeholder", B.pic === "https://t0.rbxcdn.com/repaired.png" && B.placeholderHidden === "hidden", JSON.stringify(B));
  const bodies = [...new Set(reads.render)].map((k) => JSON.parse(k));
  check("render: one 2D render of the outfit without items 11 and 12", bodies.length === 1 && bodies[0].thumbnailConfig.thumbnailType === "2d" && bodies[0].avatarDefinition.assets.map((a) => a.id).join() === "13,14", JSON.stringify(bodies.map((b) => b.avatarDefinition.assets.map((a) => a.id))));
  check("healthy outfit and asset cards untouched; nothing asked for them (their picture is fine)", B.healthy && B.asset && !reads.outfitStates.flat().includes(2002) && !reads.outfitStates.flat().includes(3001), JSON.stringify(reads.outfitStates));
  check("off-screen broken card not looked at yet (no state, no details)", B.far && !reads.outfitStates.flat().includes(2004) && !reads.details.includes(2004), JSON.stringify({ s: reads.outfitStates, d: reads.details }));
  check("requests batched: 1 outfit-state GET, 1 asset-state GET, 1 details GET so far", reads.outfitStates.length === 1 && reads.assetStates.length === 1 && reads.details.join() === "2001", JSON.stringify(reads));
  });

  // a healthy card keeps Roblox's own click (wear)
  await step("a healthy card keeps Roblox's own click (wear)", async () => {
  await page.click('li[data-id="2002"] .item-card-thumb');
  check("healthy outfit: Roblox's own click still runs, no ROXTRA dialog", (await page.evaluate(() => window.__robloxWear ?? [])).join() === "2002" && await ask.count() === 0);
  });
  // broken card: Roblox's click is stopped, the dialog lists the unavailable items; Cancel sends nothing
  await step("broken card: Roblox's click is stopped, the dialog lists the unavailab", async () => {
  await page.click('li[data-id="2001"] .item-card-thumb');
  await ask.waitFor({ timeout: 10000 });
  const D = { t: await ask.innerText(), roblox: await page.evaluate(() => window.__robloxWear ?? []) };
  check("broken outfit click: Roblox's wear is stopped; the dialog names the unavailable items (name + id) and offers Wear the rest / Cancel",
    D.roblox.join() === "2002" && /Deleted item \(Shirt\) #11/.test(D.t) && /Cool Pants \(Pants\) #12/.test(D.t) && /Wear the rest/.test(D.t) && /Cancel/.test(D.t) && /Put on \(1\): Brown Hair/.test(D.t) && /Take off \(1\): Now Shirt/.test(D.t), D.t);
  await page.waitForTimeout(400); await page.screenshot({ path: path.join(OUT, "avoutfits-dialog-light.png") });
  check("nothing sent before the confirm", writes.length === 0, JSON.stringify(writes));
  await answer(ask, "Cancel");
  check("Cancel: nothing sent", writes.length === 0);
  await page.click('li[data-id="2001"] .item-card-name-link');
  await ask.waitFor({ timeout: 10000 });
  await answer(ask, "Wear the rest");
  await page.waitForFunction(() => document.querySelector('li[data-id="2001"] .rx-ob-badge')?.dataset.tone, null, { timeout: 10000 });
  const wear = writes.find((w) => w.url.endsWith("set-wearing-assets"));
  check("Wear the rest: set-wearing-assets with only the remaining items (13, 14), never 11 or 12", !!wear && wear.body.assets.map((a) => a.id).join() === "13,14" && !JSON.stringify(writes).match(/"id":1[12]\b/), JSON.stringify(writes));
  check("after wearing: badge says so, Roblox's preview redrawn", (await page.$eval('li[data-id="2001"] .rx-ob-badge', (e) => e.textContent)) === "Worn without them" && (await page.evaluate(() => window.__redraws)) === 1);
  });

  // scrolling the far card into view checks it then (IntersectionObserver)
  await step("scrolling the far card into view checks it then (IntersectionObserver)", async () => {
  await page.evaluate(() => document.querySelector('li[data-id="2004"]').scrollIntoView());
  await page.waitForSelector('li[data-id="2004"] [data-rx=outfit-unavailable]', { timeout: 15000 });
  check("off-screen card: looked at once it scrolls into view", reads.outfitStates.flat().includes(2004) && reads.details.includes(2004) && (await page.$eval('li[data-id="2004"] .rx-ob-badge', (e) => e.textContent)) === "1 item unavailable");
  const fixed = await page.evaluate(() => [...document.querySelectorAll("[class*=rx-]")].filter((e) => getComputedStyle(e).position === "fixed").map((e) => e.className));
  check("nothing fixed on the page (nothing can cover the chat bar)", fixed.length === 0, fixed.join());
  await page.close();
  });

  // reload (dark theme): the picture comes from the cache, no new render
  await step("reload (dark theme): the picture comes from the cache, no new render", async () => {
  theme = "dark"; const renders = new Set(reads.render).size;
  page = await ctx.newPage(); await setup(page); await open(page);
  await page.waitForSelector('li[data-id="2001"] img[data-rx=outfit-repaired]', { timeout: 15000 });
  check("reload: cached picture, no new render", new Set(reads.render).size === renders, String(new Set(reads.render).size));
  await page.screenshot({ path: path.join(OUT, "avoutfits-dark.png"), clip: { x: 0, y: 0, width: 1000, height: 420 } });
  const L2 = await tabLayout(page);
  check("dark: all tabs visible, no overflow", L2.lis.every((x) => x.visible) && L2.ulSW <= L2.ulW);
  await page.screenshot({ path: path.join(OUT, "avtabs-row-dark.png"), clip: { x: 140, y: 0, width: 960, height: 70 } });
  await page.close();

  check("no Roblox request escaped the mocks", leaks.length === 0, leaks.join(" "));
  });
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
