// Copy outfit (profile.copyOutfit): header button, "..." item, per-outfit button in View outfits, the panel, Wear what I own, Buy missing.
// MOCK ONLY: stand-in profile (fixtures/profile.mjs). EVERY Roblox API is mocked here, including every purchase and avatar write;
// any unmocked request is recorded as a leak and refused. Nothing real is ever bought or worn.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-copyoutfit.mjs   (SHOTS=<dir> for screenshots)
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { parts, press, routeProfiles, welcomed } from "./fixtures/profile.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-co-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const part = parts(results);
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token" };
const json = (r, body, status = 200, extra = {}) => r.fulfill({ status, contentType: "application/json", headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const PX = "https://tr.rbxcdn.com/px.gif"; // pictures come from Roblox's own servers only
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ── fixtures: the target wears 6 items + 1 emote ──
const A = (id, name, t, tn) => ({ id, name, assetType: { id: t, name: tn }, currentVersionId: id * 10 });
const TARGET = {
  scales: { height: 1.05, width: 0.9, head: 1, depth: 1, proportion: 0.2, bodyType: 0.3 }, playerAvatarType: "R15",
  bodyColor3s: { headColor3: "F8D95C", torsoColor3: "1B2A35", rightArmColor3: "F8D95C", leftArmColor3: "F8D95C", rightLegColor3: "1B2A35", leftLegColor3: "1B2A35" },
  assets: [A(1001, "Owned Cap", 8, "Hat"), A(1002, "Plaid Shirt", 11, "Shirt"), A(1003, "Cargo Pants", 12, "Pants"), A(1004, "Valkyrie Helm", 8, "Hat"), A(1005, "Retired Scarf", 46, "NeckAccessory"), A(1006, "Korblox Torso", 27, "Torso")],
  emotes: [{ assetId: 1009, assetName: "Groove", position: 1 }],
};
const SHOP = { 1001: 100, 1002: 5, 1003: 8, 1009: 55 };
const CAT = (id) => {
  const a = TARGET.assets.find((x) => x.id === id), name = a?.name ?? "Groove";
  if (id === 1004) return { id, itemType: "Asset", name, price: 0, priceStatus: "Off Sale", itemRestrictions: ["Limited"], lowestResalePrice: 25000 };
  if (id === 1005 || id === 1006) return { id, itemType: "Asset", name, priceStatus: "Off Sale" };
  return { id, itemType: "Asset", name, price: SHOP[id] };
};
const BUNDLE = { id: 192, name: "Korblox Deathspeaker", bundleType: "BodyParts", creator: { id: 1, name: "Roblox", type: "User" },
  product: { id: 4220707046826442, isForSale: true, priceInRobux: 170, isFree: false },
  collectibleItemDetail: { collectibleItemId: uuid(192), collectibleProductId: uuid(1192), price: 170, saleLocation: { saleLocationType: "ShopAndAllExperiences", saleLocationTypeId: 5 }, saleStatus: "OnSale", collectibleItemType: "NonLimited" } };
const econ = (id) => {
  const it = CAT(id), lim = id === 1004;
  return { TargetId: id, ProductType: "Collectible Item", AssetId: id, ProductId: 9000 + id, Name: it.name, AssetTypeId: 8, Creator: { Id: 1, Name: "Roblox", CreatorType: "User", CreatorTargetId: 1 },
    PriceInRobux: state.econPrice[id] ?? SHOP[id] ?? 0, IsForSale: !lim && id !== 1005 && id !== 1006, IsPublicDomain: false, IsLimited: lim, IsLimitedUnique: false, SaleLocation: { SaleLocationType: 5, UniverseIds: [] },
    CollectibleItemId: uuid(id), CollectibleProductId: uuid(5000 + id), CollectiblesItemDetails: { IsLimited: lim, CollectibleLowestResalePrice: lim ? 25000 : null } };
};
const CUR = { playerAvatarType: "R6", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 },
  bodyColor3s: { headColor3: "FFFFFF", torsoColor3: "FFFFFF", rightArmColor3: "FFFFFF", leftArmColor3: "FFFFFF", rightLegColor3: "FFFFFF", leftLegColor3: "FFFFFF" },
  assets: [A(2001, "My Hat", 8, "Hat"), A(2027, "My Torso", 27, "Torso")] };

const state = { owned: new Set([1001]), balance: 1000, econPrice: {}, failPurchase: null, slow: 0, now: CUR };
const calls = { userAvatar: 0, catalogPost: [], purchase: [], resale: [], resellers: 0, writes: [], leaks: [] };
const reset = () => { state.owned = new Set([1001]); state.balance = 1000; state.econPrice = {}; state.failPurchase = null; state.slow = 0; state.now = CUR; for (const k of ["catalogPost", "purchase", "resale", "writes", "leaks"]) calls[k] = []; calls.userAvatar = 0; calls.resellers = 0; };
const pathId = (u, re) => Number(re.exec(u)[1]);

await routeProfiles(ctx);
await ctx.route(/^https:\/\/[a-z0-9-]+\.(roblox|rbxcdn)\.com\/(?!users\/\d+\/profile)/, async (r) => {
  const req = r.request(), u = new URL(req.url()), m = req.method(), p = u.pathname, host = u.hostname;
  if (m === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  if (host === "tr.rbxcdn.com") return r.fulfill({ contentType: "image/gif", body: Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64") });
  if (host === "users.roblox.com" && p === "/v1/users/authenticated") return json(r, { id: 10, name: "viewer", displayName: "viewer" });
  if (host === "users.roblox.com" && /^\/v1\/users\/42$/.test(p)) return json(r, { id: 42, name: "target", displayName: "Target", hasVerifiedBadge: false, created: "2020-01-01" });
  if (host === "users.roblox.com" && p === "/v1/users" && m === "POST") return json(r, { data: (JSON.parse(req.postData() || "{}").userIds ?? []).filter((id) => id === 42).map((id) => ({ id, name: "target", displayName: "Target", hasVerifiedBadge: false })) });
  if (host === "avatar.roblox.com" && p === "/v2/avatar/users/42/avatar") { calls.userAvatar++; return json(r, TARGET); }
  if (host === "avatar.roblox.com" && p === "/v1/users/42/avatar") return json(r, { ...TARGET, bodyColors: {} });
  if (host === "avatar.roblox.com" && /\/avatar\/users\/42\/outfits/.test(p)) return json(r, { data: [{ id: 5, name: "Beach Fit", isEditable: true, outfitType: "Avatar" }], paginationToken: "" });
  if (host === "avatar.roblox.com" && p === "/v3/outfits/5/details") return json(r, { id: 5, name: "Beach Fit", assets: [A(1001, "Owned Cap", 8, "Hat"), A(1002, "Plaid Shirt", 11, "Shirt")], bodyColor3s: TARGET.bodyColor3s, scale: TARGET.scales, playerAvatarType: "R15" });
  if (host === "avatar.roblox.com" && p === "/v2/avatar/avatar") return json(r, state.now);
  if (host === "avatar.roblox.com" && m !== "GET") {
    const body = JSON.parse(req.postData() || "null"), known = [...TARGET.assets, ...CUR.assets];
    calls.writes.push({ m, p, body });
    // the avatar really changes: ROXTRA reads it back before it says "done"
    if (p.endsWith("/set-player-avatar-type")) state.now = { ...state.now, playerAvatarType: body.playerAvatarType === 1 || body.playerAvatarType === "R6" ? "R6" : "R15" };
    if (p.endsWith("/set-body-colors")) state.now = { ...state.now, bodyColor3s: body };
    if (p.endsWith("/set-scales")) state.now = { ...state.now, scales: body };
    if (p.endsWith("/set-wearing-assets")) state.now = { ...state.now, assets: body.assets.map((a) => ({ ...known.find((k) => k.id === a.id), ...(a.meta ? { meta: a.meta } : {}) })) };
    return json(r, p.endsWith("/set-wearing-assets") ? { success: true, invalidAssetIds: [] } : p.endsWith("/create") ? { id: 77, name: "x" } : { success: true });
  }
  if (host === "catalog.roblox.com" && p === "/v1/catalog/items/details") {
    const body = JSON.parse(req.postData() || "{}"); calls.catalogPost.push(body);
    return json(r, { data: (body.items ?? []).map((i) => i.itemType === "Bundle" ? { id: i.id, itemType: "Bundle", name: BUNDLE.name, price: 170 } : CAT(i.id)) });
  }
  if (host === "catalog.roblox.com" && /^\/v1\/assets\/\d+\/bundles$/.test(p)) return json(r, { data: pathId(p, /assets\/(\d+)/) === 1006 ? [{ id: 192, name: BUNDLE.name, bundleType: "BodyParts", items: [{ id: 1006, type: "Asset" }, { id: 1007, type: "Asset" }, { id: 555, type: "UserOutfit" }] }] : [] });
  if (host === "catalog.roblox.com" && p === "/v1/bundles/192/details") return json(r, BUNDLE);
  if (host === "inventory.roblox.com" && /^\/v1\/users\/10\/items\/(Asset|Bundle)\/\d+\/is-owned$/.test(p)) return json(r, state.owned.has(pathId(p, /\/(\d+)\/is-owned/)));
  if (host === "economy.roblox.com" && p === "/v1/users/10/currency") return json(r, { robux: state.balance });
  if (host === "economy.roblox.com" && /^\/v2\/assets\/\d+\/details$/.test(p)) return json(r, econ(pathId(p, /assets\/(\d+)/)));
  if (host === "apis.roblox.com" && p.includes("get-profiles")) return json(r, { profileDetails: [{ userId: 10, hasRobloxSubscription: false }] });
  if (host === "apis.roblox.com" && /\/resellers$/.test(p)) { calls.resellers++; return json(r, { data: [{ collectibleProductId: uuid(7004), collectibleItemInstanceId: uuid(8004), seller: { sellerId: 99, sellerType: "User", name: "s" }, price: 25000 }] }); }
  if (host === "apis.roblox.com" && /\/purchase-(item|resale)$/.test(p)) {
    const body = JSON.parse(req.postData() || "{}"), resale = p.endsWith("resale");
    (resale ? calls.resale : calls.purchase).push(body);
    if (state.slow) await new Promise((res) => setTimeout(res, state.slow));
    if (state.failPurchase === body.collectibleItemId) return json(r, { errors: [{ code: 0, message: "Internal" }] }, 500);
    const id = body.collectibleItemId === uuid(192) ? 192 : Number(body.collectibleItemId.slice(-12));
    state.owned.add(id); if (id === 192) state.owned.add(1006);
    state.balance -= body.expectedPrice;
    return json(r, { purchased: true, purchaseResult: "Purchase transaction success.", pending: false });
  }
  if (host === "economy.roblox.com" && p.startsWith("/v1/purchases/")) { calls.leaks.push("legacy purchase " + p); return r.abort(); }
  if (host === "groups.roblox.com" && m === "GET" && p === "/v1/users/42/groups/roles") return json(r, { data: [] }); // the profile asks this at its start (profile/ask.feature.ts), for the role under each community
  if (host === "thumbnails.roblox.com") return json(r, { data: (u.searchParams.get("assetIds") ?? u.searchParams.get("userOutfitIds") ?? u.searchParams.get("userIds") ?? "").split(",").filter(Boolean).map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: PX })) });
  calls.leaks.push(`${m} ${host}${p}`);
  return json(r, {}, 404);
});

const addMenu = (page) => page.evaluate(() => {
  const b = document.createElement("button"); b.id = "user-profile-header-contextual-menu-button"; b.textContent = "...";
  b.onclick = () => { if (document.getElementById("menu")) return; const m = document.createElement("div"); m.id = "menu"; m.setAttribute("role", "menu");
    m.innerHTML = '<div role="group"><a role="menuitem" class="foundation-web-menu-item" href="#">Block</a></div>'; document.body.append(m); };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.getElementById("menu")?.remove(); });
  document.body.prepend(b);
});
const chat = (page) => page.evaluate(() => { const c = document.createElement("div"); c.id = "chat-container"; c.style.cssText = "position:fixed;right:16px;bottom:0;width:286px;height:48px;background:#ccc;z-index:1000"; document.body.append(c); });

try {
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
  const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, p);
  await setSettings({ "plus.showFor": "always" }); // show the Plus estimate (assumed 10%) for a non-member
  await welcomed(ctx);
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("dialog", (d) => d.dismiss());
  const scripts = new Set(); page.on("request", (r) => { if (r.url().startsWith("chrome-extension://")) scripts.add(r.url().split("/").pop()); });
  await page.addInitScript(() => {
    const add = () => { if (!document.head) return false; const m = document.createElement("meta"); m.name = "user-data"; m.setAttribute("data-userid", "10"); m.setAttribute("data-name", "viewer"); document.head.append(m); return true; };
    if (!add()) { const o = new MutationObserver(() => { if (add()) o.disconnect(); }); o.observe(document, { childList: true, subtree: true }); }
  });
  const goProfile = async () => { await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#rx-wear [data-rx=copy-outfit]", { timeout: 15000 }); await chat(page); };
  // The window is a dialog in a shadow root, open in the --test build. It is ready when the balance is read: that comes last
  const win = page.locator("[data-rx=copy-window]"), buyBtn = win.locator("[data-rx=co-buy]"), wearBtn = win.locator("[data-rx=co-wear]");
  /** What the shown totals say, by their mark: "own:... buy:...". The words beside them are free. */
  const totals = async () => (await win.locator("[data-rx=co-totals] [data-sum]").evaluateAll((all) => all.filter((e) => e.checkVisibility()).map((e) => `${e.dataset.sum}:${e.innerText};`).join(" "))).replace(/\s+/g, " ");
  const until = async (test, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(50)) if (await test().catch(() => false)) return true; return false; };
  const ready = () => until(async () => /cash:R\$ [\d,]+/.test(await totals()));
  const openPanel = async () => { await press(page.locator("#rx-wear [data-rx=copy-outfit]")); await ready(); await page.waitForTimeout(400); };
  const closePanel = async () => { await page.keyboard.press("Escape"); await win.waitFor({ state: "detached", timeout: 3000 }).catch(() => {}); };
  // the kit's confirm: a dialog of its own above the window
  const ask = page.getByRole("alertdialog"), yes = ask.getByRole("button").last(), no = ask.getByRole("button", { name: "Cancel" });
  const asked = async () => (await ask.innerText()).replace(/\s+/g, " ");
  const tick = (key) => win.locator(`[data-key="${key}"] [role=checkbox]`);
  const chip = (key) => win.locator(`.rx-co-row[data-key="${key}"] .rx-co-st`);
  /** How each line of the plan ended: "bought:<its text>|...". */
  const progress = async (keys) => (await Promise.all(keys.map((k) => chip(k).evaluate((e) => `${e.dataset.s}:${e.textContent}`)))).join("|");
  const said = win.locator(".cp-said"), ended = () => until(async () => /^Bought \d+ of \d+/.test(await said.innerText()));
  const ALL = ["Asset:1002", "Asset:1003", "Asset:1009", "Bundle:192"];
  // ROXTRA keeps "no clear answer yet" payments so that they are never sent twice. Each part below starts as a new user
  const forget = () => sw.evaluate(() => chrome.storage.local.remove("mcp.jobs"));
  const fresh = async () => { reset(); await forget(); await closePanel(); await goProfile(); await openPanel(); };
  let ok = true;

  const isCopyPost = (b) => b.items?.some((i) => i.id === 1009 || i.itemType === "Bundle"); // Currently Wearing's own price POST (profile.prices) has no emote

  // ── the button ──
  await part("the button", async () => {
  await goProfile(); await page.waitForSelector("#rx-wear [data-rx=view-outfits]");
  const b = await page.evaluate(() => {
    const c = document.querySelector("#rx-wear [data-rx=copy-outfit]"), v = document.querySelector("#rx-wear [data-rx=view-outfits]");
    const rc = c.getBoundingClientRect(), rv = v.getBoundingClientRect(), hd = c.parentElement.getBoundingClientRect();
    return { afterView: v.nextElementSibling === c, overlap: rc.left < rv.right, inside: rc.right <= hd.right + 1 };
  });
  b.named = await page.locator("#rx-wear [data-rx=copy-outfit]").getByRole("button", { name: "Copy outfit", exact: true }).isVisible();
  check("Copy outfit button sits right after View outfits in the Currently Wearing header, no overlap", b.named && b.afterView && !b.overlap && b.inside, JSON.stringify(b));
  await page.waitForTimeout(500);
  check("nothing loaded before the click (no panel module, no target look, no copy catalog POST)", !scripts.has("profile-panel.js") && calls.userAvatar === 0 && !calls.catalogPost.some(isCopyPost), JSON.stringify({ s: [...scripts], a: calls.userAvatar }));

  });

  // ── the panel ──
  await part("the panel", async () => {
  await openPanel();
  const tx = await totals();
  const what = await win.locator(".cp-what").innerText();
  check("the window says whose look it is", what === "What Target wears now", what);
  const cant = await win.locator("[data-rx=co-cant]").innerText();
  check("totals: own 1 of 7, 4 missing on sale R$ 238 (shirt 5 + pants 8 + emote 55 + Korblox bundle 170), Plus estimate, balance and after, 1 can't be bought",
    /own:1\D+7;/.test(tx) && /buy:R\$ 238(?!\d)/.test(tx) && /plus:\D*215;/.test(tx) && /cash:R\$ 1,000;/.test(tx) && /after:R\$ 762;/.test(tx) && /Retired Scarf/.test(cant) && !/Valkyrie Helm/.test(cant) && /resale:1;/.test(tx), tx + " " + cant);
  const pn = await win.evaluate((w) => {
    const st = (k) => w.querySelector(`.rx-co-row[data-key="${k}"] .rx-co-st`)?.textContent;
    const is = (k) => w.querySelector(`.rx-co-row[data-key="${k}"] .rx-co-st`)?.dataset.s;
    return { groups: [...w.querySelectorAll(".cp-list h3")].map((g) => `${g.firstChild.textContent} (${g.querySelector("small").textContent})`), owned: is("Asset:1001"), tick: !!w.querySelector('[data-key="Asset:1001"] .rx-co-st svg'), shirt: st("Asset:1002"), valk: st("Asset:1004"), scarf: is("Asset:1005"), torso: is("Asset:1006"), bundle: st("Bundle:192"),
      meta: `${w.querySelector(".cp-look").innerText} ${w.querySelector("[data-rx=co-sizes]").innerText}`, swatches: w.querySelectorAll(".cp-look i").length, buy: w.querySelector("[data-rx=co-buy]").textContent };
  });
  check("items grouped (Accessories, Clothing, Body, Emotes, Bundles) with a status each", pn.groups.join("|") === "Accessories (3)|Clothing (2)|Body (1)|Emotes (1)|Bundles (1)" && pn.owned === "owned" && pn.tick && /^R\$ 5$/.test(pn.shirt) && /R\$ 25,000/.test(pn.valk) && pn.scarf === "offsale" && pn.torso === "inbundle" && /^R\$ 170\b.*R\$ 153\b/.test(pn.bundle), JSON.stringify(pn));
  check("avatar type, 6 body colours and scales shown; Buy button carries the total", /R15/.test(pn.meta) && /105%/.test(pn.meta) && pn.swatches === 6 && /\b4\b.*R\$ 238$/.test(pn.buy), JSON.stringify(pn));
  check("one batched catalog POST for the assets (+ one for the bundle), no purchase or avatar write on open", calls.catalogPost.filter(isCopyPost).length === 2 && calls.catalogPost.filter(isCopyPost)[0].items.length === 7 && calls.purchase.length + calls.resale.length + calls.writes.length === 0, JSON.stringify(calls.catalogPost));
  const look = await win.evaluate((w) => {
    const box = w.querySelector(".k-wn").getBoundingClientRect(), vw = innerWidth, vh = innerHeight, root = w.getRootNode();
    const all = [...w.querySelectorAll("[data-rx^=co-]:is(button)")].filter((b) => b.checkVisibility()), btns = all.map((b) => { const r = b.getBoundingClientRect(); const top = root.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return b === top || b.contains(top); });
    // as it is seen: the kit's hover and line colours are Roblox's navy at 8 to 12 percent, which is a light grey on white
    const hue = (c) => { const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/.exec(c); if (!m || m[4] === "0") return null; const a = Number(m[4] ?? 1), [r, g, b] = [m[1], m[2], m[3]].map((x) => (x * a + 255 * (1 - a)) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d < 0.15) return null; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; return h; };
    const blue = [w, ...w.querySelectorAll("*")].flatMap((e) => { const cs = getComputedStyle(e); return [cs.color, cs.backgroundColor, cs.borderTopColor].map(hue).filter((h) => h !== null && h > 195 && h < 320).map((h) => (e.getAttribute("class") ?? e.tagName) + ":" + Math.round(h)); });
    return { inView: box.left >= 0 && box.right <= vw && box.top >= 0 && box.bottom <= vh, buttons: all.map((b) => b.dataset.rx).join(), btnsOnTop: btns.every(Boolean), blue: blue.slice(0, 5) };
  });
  check("panel inside the viewport, every action button clickable on top (chat bar mock present), no blue/purple anywhere", look.inView && look.buttons === "co-save,co-wear,co-buywear,co-buy" && look.btnsOnTop && look.blue.length === 0, JSON.stringify(look));
  await page.screenshot({ path: path.join(OUT, "copyoutfit-light.png") });
  await page.evaluate(() => { document.body.classList.replace("light-theme", "dark-theme"); });
  await page.waitForTimeout(250);
  const darkOk = await win.locator(".k-wn>.k-sheet").evaluate((e) => { const b = getComputedStyle(e).backgroundColor; const m = /(\d+), (\d+), (\d+)/.exec(b); return m && Number(m[1]) < 80; });
  check("dark theme follows Roblox's body class", darkOk);
  await page.screenshot({ path: path.join(OUT, "copyoutfit-dark.png") });
  await page.evaluate(() => { document.body.classList.replace("dark-theme", "light-theme"); });

  });

  // ── Wear what I own ──
  ok = await part("Wear what I own", async () => {
  await wearBtn.evaluate((e) => e.click()); // scripted click
  await page.waitForTimeout(600);
  check("a scripted click on Wear does nothing (no confirm, no request)", await ask.count() === 0 && calls.writes.length === 0);
  const save = win.locator("[data-rx=co-save]");
  check("Save as new outfit is offered", await save.count() === 1);
  await save.click();
  await press(wearBtn);
  await ask.waitFor({ timeout: 8000 });
  const wc = await asked();
  check("wear confirm lists what changes, what is left out and what is kept", /Put on.*Owned Cap/.test(wc) && /Take off.*My Hat/.test(wc) && /R6.*R15/.test(wc) && ["Plaid Shirt", "Cargo Pants", "Valkyrie Helm", "Retired Scarf", "Korblox Torso", "My Torso"].every((n) => wc.includes(n)), wc);
  check("and that it is saved as a new outfit", /saved as a new outfit/.test(wc), wc);
  await yes.evaluate((e) => e.click()); await page.waitForTimeout(400);
  check("no avatar write while the confirm is open / after a scripted confirm click", calls.writes.length === 0 && await ask.isVisible());
  await no.click(); await ask.waitFor({ state: "detached" }); await page.waitForTimeout(400);
  check("Cancel: no avatar write", calls.writes.length === 0);
  await press(wearBtn); await ask.waitFor();
  await press(yes);
  const worn = await until(async () => !!(await said.innerText()).trim(), 8000) && !await win.locator(".cp-said.cp-bad").count();
  check("it says it is done", worn, await said.innerText());
  const wear = calls.writes.find((w) => w.p.endsWith("/set-wearing-assets"));
  check("confirmed: type, colours, owned items (+ kept torso), scales, then Save as new outfit, in order; no emote, nothing unowned",
    calls.writes.map((w) => w.p).join(",") === "/v1/avatar/set-player-avatar-type,/v2/avatar/set-body-colors,/v2/avatar/set-wearing-assets,/v1/avatar/set-scales,/v3/outfits/create"
    && wear.body.assets.map((a) => a.id).join(",") === "1001,2027" && calls.writes[1].body.torsoColor3 === "#1B2A35", JSON.stringify(calls.writes.map((w) => [w.p, w.body?.assets?.map?.((a) => a.id)])));
  check("no purchase from wearing", calls.purchase.length + calls.resale.length === 0);

  });

  // ── Buy missing ──
  if (!ok) await fresh().catch(() => {});
  await part("Buy missing", async () => {
  calls.writes = [];
  await buyBtn.evaluate((e) => e.click());
  await page.waitForTimeout(500);
  check("a scripted click on Buy does nothing", await ask.count() === 0);
  // the ticks are in the window now, next to each price; the confirm repeats exactly the ticked lines
  const ticks = async (keys) => (await Promise.all(keys.map(async (k) => `${k}:${await tick(k).getAttribute("aria-checked")}`))).join();
  const boxes = { all: await win.locator(".rx-co-row [role=checkbox]").count(), shop: await ticks(ALL), lim: await ticks(["Asset:1004"]), resale: await chip("Asset:1004").textContent() };
  await press(buyBtn);
  await ask.locator("[data-rx=co-pick]").waitFor({ timeout: 8000 });
  const bc = { ...boxes, text: await asked(), list: await ask.locator("[data-rx=co-pick] li").allInnerTexts(), limited: await ask.locator("[data-rx=co-pick-limited]").count(), yes: await yes.innerText() };
  check("buy confirm: every line ticked with its price, the Limited separate and NOT ticked, total and balance after, Buy 4 for R$ 238",
    bc.all === 5 && bc.shop === "Asset:1002:true,Asset:1003:true,Asset:1009:true,Bundle:192:true" && bc.lim === "Asset:1004:false" && bc.limited === 0 && /R\$ 25,000/.test(bc.resale)
    && bc.list.map((l) => l.replace(/\s+/g, " ").trim()).join("|") === "Plaid Shirt R$ 5|Cargo Pants R$ 8|Groove R$ 55|Korblox Deathspeaker R$ 170" && /R\$ 762/.test(bc.text) && /Retired Scarf/.test(bc.text) && /\b4\b.*R\$ 238$/.test(bc.yes), JSON.stringify(bc));
  await page.waitForTimeout(300); await ask.screenshot({ path: path.join(OUT, "copyoutfit-buyconfirm.png") });
  check("no purchase request while the confirm is open", calls.purchase.length + calls.resale.length === 0);
  await no.click(); await ask.waitFor({ state: "detached" });
  await tick("Asset:1003").click();
  const yes2 = await buyBtn.innerText();
  check("unticking a line updates the total", /\b3\b.*R\$ 230$/.test(yes2), yes2);
  await press(buyBtn); await ask.waitFor();
  await yes.evaluate((e) => e.click()); await page.waitForTimeout(400);
  check("scripted confirm click buys nothing", calls.purchase.length === 0);
  await press(yes);
  await ended();
  const ids = calls.purchase.map((b) => b.collectibleItemId);
  check("confirmed: exactly ONE purchase request per ticked line (shirt, emote, bundle), none for the unticked pants, no resale",
    calls.purchase.length === 3 && ids.join() === [uuid(1002), uuid(1009), uuid(192)].join() && !ids.includes(uuid(1003)) && calls.resale.length === 0 && calls.resellers === 0, JSON.stringify(ids));
  check("each purchase: own idempotency key, expected price, purchaser = viewer", new Set(calls.purchase.map((b) => b.idempotencyKey)).size === 3 && calls.purchase.every((b) => b.expectedPurchaserId === "10") && calls.purchase.map((b) => b.expectedPrice).join() === "5,55,170");
  const pg = await progress(["Asset:1002", "Asset:1009", "Bundle:192"]);
  check("each line shows it was bought, and what you own can be worn now", /^bought:Bought\b[^|]*R\$ 5\|bought:Bought\b[^|]*R\$ 55\|bought:Bought\b[^|]*R\$ 170$/.test(pg) && await wearBtn.isEnabled(), pg);
  check("buying wrote nothing to the avatar", calls.writes.length === 0);
  const kept = await tick("Asset:1003").getAttribute("aria-checked");
  await tick("Asset:1003").click(); await page.waitForTimeout(400); // it was unticked by hand above, and stays so
  const after = await totals(), left = await win.locator(".rx-co-row [role=checkbox]").count();
  check("panel totals refresh after buying (own 4 of 7, only the pants left, new balance)", kept === "false" && left === 2 && /own:4\D+7;/.test(after) && /buy:R\$ 8(?!\d)/.test(after) && /cash:R\$ 770;/.test(after) && /\b1\b.*R\$ 8$/.test(await buyBtn.innerText()), `${kept} ${left} ${after}`);
  await win.locator(".k-wn").screenshot({ path: path.join(OUT, "copyoutfit-progress.png") });

  });

  // ── resale only with its tick, and the big-purchase second confirm ──
  await part("resale and the second confirm", async () => {
  reset(); await closePanel(); await goProfile(); await openPanel();
  // Roblox says "not owned" again here. What ROXTRA bought a moment ago (shirt, emote, bundle) must not be for sale a second time
  await until(async () => /own:4\D+7;/.test(await totals()));
  const again = await totals(), offered = (await Promise.all(ALL.map(async (k) => await tick(k).count() ? k : ""))).filter(Boolean).join();
  check("bought a moment ago: owned, not offered again, though Roblox still says not owned", /own:4\D+7;/.test(again) && offered === "Asset:1003" && calls.purchase.length === 0, `${offered} ${again}`);
  await forget(); state.balance = 100000; // from here a new user, who bought nothing yet
  await closePanel(); await goProfile(); await openPanel();
  for (const k of ["Asset:1002", "Asset:1009", "Bundle:192"]) await tick(k).click();
  await tick("Asset:1004").click();
  await press(buyBtn); await ask.locator("[data-rx=co-pick-limited]").waitFor();
  const yes3 = await yes.innerText();
  await press(yes);
  const big = page.getByRole("alertdialog").filter({ has: page.locator("[data-rx=co-big]") });
  await big.waitFor({ timeout: 5000 }).catch(() => {});
  const cap = (await big.innerText()).replace(/\s+/g, " ");
  check("ticked Limited: total includes its resale price, and over the R$ 1,000 limit a second confirm appears before anything is bought",
    /\b2\b.*R\$ 25,008$/.test(yes3) && /R\$ 1,000/.test(cap) && calls.purchase.length + calls.resale.length === 0, yes3 + " " + cap);
  await press(big.getByRole("button").last());
  await ended();
  check("then: pants via purchase-item, the Limited via ONE purchase-resale at the cheapest listing", calls.purchase.length === 1 && calls.purchase[0].collectibleItemId === uuid(1003) && calls.resale.length === 1
    && calls.resale[0].expectedPrice === 25000 && calls.resale[0].collectibleItemInstanceId === uuid(8004) && calls.resale[0].expectedSellerId === 99 && calls.resale[0].collectibleItemId === uuid(1004), JSON.stringify(calls.resale));

  });

  // ── price changed between the panel and the purchase: stop there ──
  await part("a price that changed", async () => {
  reset(); await forget();
  await closePanel(); await goProfile(); await openPanel();
  state.econPrice[1009] = 60; // emote went up from 55 after the panel loaded
  await press(buyBtn); await ask.waitFor(); await press(yes);
  await ended();
  const pc = (await progress(ALL)).split("|").map((x) => x.split(":")[0]).join(","), head = await said.innerText();
  check("price change: lines before it bought, it is not bought, nothing after it sent", calls.purchase.map((b) => b.collectibleItemId).join() === [uuid(1002), uuid(1003)].join() && pc === "bought,bought,failed,notsent" && /R\$ 55\D+R\$ 60/.test(head), pc + " " + head);

  });

  // ── 5xx: never retried, stop ──
  await part("a purchase without a clear answer", async () => {
  reset(); await forget();
  await closePanel(); await goProfile(); await openPanel();
  state.failPurchase = uuid(1003);
  await press(buyBtn); await ask.waitFor(); await press(yes);
  await ended();
  const fx = calls.purchase.map((b) => b.collectibleItemId);
  const head5 = await said.innerText();
  check("HTTP 500 on a purchase: sent once, never retried, nothing after it sent, says it may have gone through", fx.join() === [uuid(1002), uuid(1003)].join() && /inventory/i.test(head5), fx.join() + " " + head5);

  });

  // ── Stop ──
  await part("Stop", async () => {
  reset(); await forget();
  await closePanel(); await goProfile(); await openPanel();
  state.slow = 1200;
  await press(buyBtn); await ask.waitFor(); await press(yes);
  await win.locator("[data-rx=co-stop]").waitFor(); await until(async () => calls.purchase.length === 1); await page.waitForTimeout(300);
  await win.locator("[data-rx=co-stop]").click();
  await ended();
  check("Stop: the item in flight finishes, nothing after it is sent", calls.purchase.length === 1, String(calls.purchase.length));

  });

  // ── Buy missing + wear: buys, then the wear confirm (still asks) ──
  await part("buy, then wear", async () => {
  reset(); await forget();
  await closePanel(); await goProfile(); await openPanel();
  await press(win.locator("[data-rx=co-buywear]")); await ask.locator("[data-rx=co-pick]").waitFor(); await press(yes);
  const wearAsk = ask.filter({ hasText: "This changes your Roblox avatar" });
  await wearAsk.waitFor({ timeout: 15000 }).catch(() => {});
  const bw = (await wearAsk.innerText().catch(() => "")).replace(/\s+/g, " ");
  check("Buy missing + wear: 4 bought, then the wear confirm lists the bought items, no avatar write yet", calls.purchase.length === 4 && /Put on \(\d\): .*Plaid Shirt/.test(bw) && /Korblox Torso/.test(bw) && calls.writes.length === 0, `${calls.purchase.length} ${bw}`);
  await press(wearAsk.getByRole("button", { name: "Wear it" }));
  await until(async () => calls.writes.some((w) => w.p.endsWith("/set-wearing-assets")), 8000);
  const w2 = calls.writes.find((w) => w.p.endsWith("/set-wearing-assets"));
  check("then worn: every owned item now, the Limited still left out", !!w2 && w2.body.assets.map((a) => a.id).sort().join() === "1001,1002,1003,1006", JSON.stringify(w2?.body?.assets?.map((a) => a.id)));

  });

  // ── per outfit in View outfits, and the "..." menu ──
  reset(); await forget();
  ok = await part("one saved outfit", async () => {
  await closePanel(); await goProfile();
  await press(page.locator("[data-rx=view-outfits]"));
  const fits = page.locator("[data-rx=outfits-dialog]");
  await fits.locator("button.tile[data-id]").first().waitFor({ timeout: 10000 });
  await fits.locator("button.tile[data-id]").first().click();
  const copyOne = fits.getByRole("button", { name: "Copy outfit" });
  await copyOne.waitFor({ timeout: 8000 }).catch(() => {});
  check("View outfits: an outfit's detail view has Copy outfit", await copyOne.count() === 1);
  await page.waitForTimeout(400); await copyOne.click();
  await win.waitFor({ timeout: 10000 }).catch(() => {}); await ready();
  const ot = { title: await win.getByRole("heading", { name: "Copy outfit" }).count(), what: await win.locator(".cp-what").innerText(), tot: await totals(), onTop: await buyBtn.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(e.getRootNode().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }) };
  check("copying a saved outfit opens the panel on that outfit, above the Outfits dialog", ot.title === 1 && ot.what === "Beach Fit" && ot.onTop && /own:1\D+2;/.test(ot.tot), JSON.stringify(ot));
  });
  await part("the menu", async () => {
  if (ok) { await closePanel(); await page.keyboard.press("Escape"); } else await goProfile();
  await addMenu(page); await page.click("#user-profile-header-contextual-menu-button");
  await page.waitForSelector("[data-rx=co-item]", { timeout: 4000 }).catch(() => {}); await page.waitForSelector("[data-rx=vo-item]", { timeout: 4000 }).catch(() => {});
  const mi = await page.evaluate(() => [...document.querySelectorAll("#menu [role=menuitem]")].map((i) => i.textContent));
  check("'...' menu: View outfits and Copy outfit items", mi.join("|") === "Block|View outfits|Copy outfit", mi.join("|"));
  await page.click("[data-rx=co-item]");
  await win.locator("[data-rx=co-totals]").waitFor({ timeout: 10000 }).catch(() => {});
  check("menu item opens the panel", await win.locator("[data-rx=co-totals]").isVisible());
  await closePanel();

  });

  // ── setting off ──
  await part("setting off", async () => {
  await setSettings({ "profile.copyOutfit": false });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-wear [data-rx=view-outfits]", { timeout: 10000 });
  await addMenu(page); await page.click("#user-profile-header-contextual-menu-button"); await page.waitForTimeout(700);
  check("setting off: no button, no menu item", !(await page.$("[data-rx=copy-outfit]")) && !(await page.$("[data-rx=co-item]")));
  });
  // other profile features (profile insights, the Limiteds card) read their own endpoints; none of them is a purchase or avatar write
  const leaks = calls.leaks.filter((l) => !/profile-insights-api|can-view-inventory|assets\/collectibles|profile-platform-api|following-exists|can-trade-with/.test(l));
  check("no unmocked requests from Copy outfit", leaks.length === 0, leaks.join(" | "));
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} FAILED of ${results.length}` : `\nALL ${results.length} PASSED`);
process.exit(failed ? 1 : 0);
