// Copy outfit (profile.copyOutfit): header button, "..." item, per-outfit button in View outfits, the panel, Wear what I own, Buy missing.
// MOCK ONLY: stand-in profile (fixtures/profile.mjs). EVERY Roblox API is mocked here, including every purchase and avatar write;
// any unmocked request is recorded as a leak and refused. Nothing real is ever bought or worn.
// Run: RX_OUT=dist-copyfit npm run build && RX_OUT=dist-copyfit node test/e2e-copyoutfit.mjs   (SHOTS=<dir> for screenshots)
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
import { routeProfiles } from "./fixtures/profile.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-co-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,OPTIONS", "access-control-expose-headers": "x-csrf-token" };
const json = (r, body, status = 200, extra = {}) => r.fulfill({ status, contentType: "application/json", headers: { ...cors, ...extra }, body: JSON.stringify(body) });
const PX = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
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

const state = { owned: new Set([1001]), balance: 1000, econPrice: {}, failPurchase: null, slow: 0 };
const calls = { userAvatar: 0, catalogPost: [], purchase: [], resale: [], resellers: 0, writes: [], leaks: [] };
const reset = () => { state.owned = new Set([1001]); state.balance = 1000; state.econPrice = {}; state.failPurchase = null; state.slow = 0; for (const k of ["catalogPost", "purchase", "resale", "writes", "leaks"]) calls[k] = []; calls.userAvatar = 0; calls.resellers = 0; };
const pathId = (u, re) => Number(re.exec(u)[1]);

await routeProfiles(ctx);
await ctx.route(/^https:\/\/[a-z0-9-]+\.(roblox|rbxcdn)\.com\/(?!users\/\d+\/profile)/, async (r) => {
  const req = r.request(), u = new URL(req.url()), m = req.method(), p = u.pathname, host = u.hostname;
  if (m === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  if (host === "users.roblox.com" && p === "/v1/users/authenticated") return json(r, { id: 10, name: "viewer", displayName: "viewer" });
  if (host === "users.roblox.com" && /^\/v1\/users\/42$/.test(p)) return json(r, { id: 42, name: "target", displayName: "Target", hasVerifiedBadge: false, created: "2020-01-01" });
  if (host === "avatar.roblox.com" && p === "/v2/avatar/users/42/avatar") { calls.userAvatar++; return json(r, TARGET); }
  if (host === "avatar.roblox.com" && p === "/v1/users/42/avatar") return json(r, { ...TARGET, bodyColors: {} });
  if (host === "avatar.roblox.com" && /\/avatar\/users\/42\/outfits/.test(p)) return json(r, { data: [{ id: 5, name: "Beach Fit", isEditable: true, outfitType: "Avatar" }], paginationToken: "" });
  if (host === "avatar.roblox.com" && p === "/v3/outfits/5/details") return json(r, { id: 5, name: "Beach Fit", assets: [A(1001, "Owned Cap", 8, "Hat"), A(1002, "Plaid Shirt", 11, "Shirt")], bodyColor3s: TARGET.bodyColor3s, scale: TARGET.scales, playerAvatarType: "R15" });
  if (host === "avatar.roblox.com" && p === "/v2/avatar/avatar") return json(r, CUR);
  if (host === "avatar.roblox.com" && m !== "GET") { calls.writes.push({ m, p, body: JSON.parse(req.postData() || "null") }); return json(r, p.endsWith("/set-wearing-assets") ? { success: true, invalidAssetIds: [] } : p.endsWith("/create") ? { id: 77, name: "x" } : { success: true }); }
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
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("dialog", (d) => d.dismiss());
  const scripts = new Set(); page.on("request", (r) => { if (r.url().startsWith("chrome-extension://")) scripts.add(r.url().split("/").pop()); });
  await page.addInitScript(() => {
    const add = () => { if (!document.head) return false; const m = document.createElement("meta"); m.name = "user-data"; m.setAttribute("data-userid", "10"); m.setAttribute("data-name", "viewer"); document.head.append(m); return true; };
    if (!add()) { const o = new MutationObserver(() => { if (add()) o.disconnect(); }); o.observe(document, { childList: true, subtree: true }); }
  });
  // reset() makes the bought items "not owned" again: forget the finished purchases too (an unclear one stays)
  const forgetBought = () => sw.evaluate(async () => { const all = await chrome.storage.local.get(null); await chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith("rx.pay.") && all[k].done)); });
  const goProfile = async () => { await forgetBought(); await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" }); await page.waitForSelector("#rx-wear [data-rx=copy-outfit]", { timeout: 15000 }); await chat(page); };
  const openPanel = async () => { await page.click("#rx-wear [data-rx=copy-outfit]"); await page.waitForSelector("[data-rx=copy-outfit] [data-rx=co-totals]", { timeout: 15000 }); await page.waitForTimeout(300); };
  const closePanel = async () => { await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector(".rx-co-ov"), null, { timeout: 3000 }).catch(() => {}); };
  const totals = () => page.$eval("[data-rx=co-totals]", (d) => d.innerText.replace(/\s+/g, " "));

  // ── the button ──
  await goProfile();
  const b = await page.evaluate(() => {
    const c = document.querySelector("#rx-wear [data-rx=copy-outfit]"), v = document.querySelector("#rx-wear [data-rx=view-outfits]");
    const rc = c.getBoundingClientRect(), rv = v.getBoundingClientRect(), hd = c.parentElement.getBoundingClientRect();
    return { text: c.textContent, cls: c.className, afterView: v.nextElementSibling === c, overlap: rc.left < rv.right, inside: rc.right <= hd.right + 1 };
  });
  check("Copy outfit button sits right after View outfits in the Currently Wearing header, Roblox's control class, no overlap", b.text === "Copy outfit" && b.cls.includes("btn-control-xs") && b.afterView && !b.overlap && b.inside, JSON.stringify(b));
  await page.waitForTimeout(500);
  const isCopyPost = (b) => b.items?.some((i) => i.id === 1009 || i.itemType === "Bundle"); // Currently Wearing's own price POST (profile.prices) has no emote
  check("nothing loaded before the click (no panel module, no target look, no copy catalog POST)", !scripts.has("copyoutfit-ui.js") && calls.userAvatar === 0 && !calls.catalogPost.some(isCopyPost), JSON.stringify({ s: [...scripts], a: calls.userAvatar }));

  // ── the panel ──
  await openPanel();
  const tx = await totals();
  check("totals: own 1 of 7, 4 missing on sale R$ 238 (shirt 5 + pants 8 + emote 55 + Korblox bundle 170), Plus estimate, balance and after, 1 can't be bought",
    /You own 1 of 7/.test(tx) && /Missing on sale 4 items, R\$ 238/.test(tx) && /With Plus \(estimate\) ~R\$ 213/.test(tx) && /Your balance R\$ 1,000/.test(tx) && /Balance after R\$ 762/.test(tx) && /Can't be bought 1: Retired Scarf/.test(tx) && /Limiteds \(resale, optional\) 1/.test(tx), tx);
  const pn = await page.evaluate(() => {
    const st = (k) => document.querySelector(`.rx-co-row[data-key="${k}"] .rx-co-st`)?.textContent;
    return { groups: [...document.querySelectorAll(".rx-co-g")].map((g) => g.textContent), owned: st("Asset:1001"), shirt: st("Asset:1002"), valk: st("Asset:1004"), scarf: st("Asset:1005"), torso: st("Asset:1006"), bundle: st("Bundle:192"),
      meta: document.querySelector(".rx-co-meta").innerText, swatches: document.querySelectorAll(".rx-co-sw").length, buy: document.querySelector("[data-rx=co-buy]").textContent };
  });
  check("items grouped (Accessories, Clothing, Body, Emotes, Bundles) with a status each", pn.groups.join("|") === "Accessories (3)|Clothing (2)|Body (1)|Emotes (1)|Bundles (1)" && pn.owned === "✓ You own it" && pn.shirt === "R$ 5 · ~R$ 4 Plus" && pn.valk === "Limited · resale R$ 25,000" && pn.scarf === "Off sale" && pn.torso === "In bundle below" && pn.bundle === "R$ 170 · ~R$ 153 Plus", JSON.stringify(pn));
  check("avatar type, 6 body colours and scales shown; Buy button carries the total", /R15/.test(pn.meta) && /Height 105%/.test(pn.meta) && pn.swatches === 6 && pn.buy === "Buy missing (R$ 238)", JSON.stringify(pn));
  check("one batched catalog POST for the assets (+ one for the bundle), no purchase or avatar write on open", calls.catalogPost.filter(isCopyPost).length === 2 && calls.catalogPost.filter(isCopyPost)[0].items.length === 7 && calls.purchase.length + calls.resale.length + calls.writes.length === 0, JSON.stringify(calls.catalogPost));
  const look = await page.evaluate(() => {
    const box = document.querySelector(".rx-co-box").getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
    const btns = [...document.querySelectorAll(".rx-co-acts button")].map((b) => { const r = b.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return b === top || b.contains(top); });
    const hue = (c) => { const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/.exec(c); if (!m || m[4] === "0") return null; const [r, g, b] = [m[1], m[2], m[3]].map((x) => x / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d < 0.15) return null; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; return h; };
    const blue = [...document.querySelectorAll(".rx-co-box, .rx-co-box *")].flatMap((e) => { const cs = getComputedStyle(e); return [cs.color, cs.backgroundColor, cs.borderTopColor].map(hue).filter((h) => h !== null && h > 195 && h < 320).map((h) => e.className + ":" + Math.round(h)); });
    return { inView: box.left >= 0 && box.right <= vw && box.top >= 0 && box.bottom <= vh, btnsOnTop: btns.every(Boolean), blue: blue.slice(0, 5), ownedColor: getComputedStyle(document.querySelector('.rx-co-row[data-key="Asset:1001"] .rx-co-st')).color };
  });
  check("panel inside the viewport, every action button clickable on top (chat bar mock present), no blue/purple anywhere", look.inView && look.btnsOnTop && look.blue.length === 0, JSON.stringify(look));
  await page.screenshot({ path: path.join(OUT, "copyoutfit-light.png") });
  await page.evaluate(() => { document.body.classList.replace("light-theme", "dark-theme"); });
  await page.waitForTimeout(250);
  const darkOk = await page.evaluate(() => { const b = getComputedStyle(document.querySelector(".rx-co-box")).backgroundColor; const m = /(\d+), (\d+), (\d+)/.exec(b); return m && Number(m[1]) < 80; });
  check("dark theme follows Roblox's body class", darkOk);
  await page.screenshot({ path: path.join(OUT, "copyoutfit-dark.png") });
  await page.evaluate(() => { document.body.classList.replace("dark-theme", "light-theme"); });

  // ── Wear what I own ──
  await page.evaluate(() => document.querySelector("[data-rx=co-wear]").click()); // scripted click
  await page.waitForTimeout(600);
  check("a scripted click on Wear does nothing (no confirm, no request)", !(await page.$("#rx-confirm")) && calls.writes.length === 0);
  await page.check("[data-rx=co-save]");
  await page.click("[data-rx=co-wear]");
  await page.waitForSelector("#rx-confirm", { timeout: 8000 });
  const wc = await page.$eval("#rx-confirm", (d) => d.innerText.replace(/\s+/g, " "));
  check("wear confirm lists what changes, what is left out, what is kept, the save, and the requests", /Put on \(1\): Owned Cap/.test(wc) && /Take off \(1\): My Hat/.test(wc) && /Avatar type: R6 to R15/.test(wc) && /Left out, you don't own them \(5\)/.test(wc) && /Kept from your avatar for those slots: My Torso/.test(wc) && /saved as a new outfit/.test(wc) && /POST \/v2\/avatar\/set-wearing-assets/.test(wc), wc);
  await page.evaluate(() => document.querySelector("#rx-confirm .rx-cf-yes").click()); await page.waitForTimeout(400);
  check("no avatar write while the confirm is open / after a scripted confirm click", calls.writes.length === 0 && !!(await page.$("#rx-confirm")));
  await page.click("#rx-confirm .rx-cf-no"); await page.waitForTimeout(400);
  check("Cancel: no avatar write", calls.writes.length === 0);
  await page.click("[data-rx=co-wear]"); await page.waitForSelector("#rx-confirm");
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForSelector("[data-rx=co-wear-done]", { timeout: 8000 }).catch(() => {});
  const wear = calls.writes.find((w) => w.p.endsWith("/set-wearing-assets"));
  check("confirmed: type, colours, owned items (+ kept torso), scales, then Save as new outfit, in order; no emote, nothing unowned",
    calls.writes.map((w) => w.p).join(",") === "/v1/avatar/set-player-avatar-type,/v2/avatar/set-body-colors,/v2/avatar/set-wearing-assets,/v1/avatar/set-scales,/v3/outfits/create"
    && wear.body.assets.map((a) => a.id).join(",") === "1001,2027" && calls.writes[1].body.torsoColor3 === "#1B2A35", JSON.stringify(calls.writes.map((w) => [w.p, w.body?.assets?.map?.((a) => a.id)])));
  check("no purchase from wearing", calls.purchase.length + calls.resale.length === 0);

  // ── Buy missing ──
  calls.writes = [];
  await page.evaluate(() => document.querySelector("[data-rx=co-buy]").click());
  await page.waitForTimeout(500);
  check("a scripted click on Buy does nothing", !(await page.$("#rx-confirm")));
  await page.click("[data-rx=co-buy]");
  await page.waitForSelector("#rx-confirm [data-rx=co-pick]", { timeout: 8000 });
  const bc = await page.evaluate(() => ({ text: document.querySelector("#rx-confirm").innerText.replace(/\s+/g, " "), shop: [...document.querySelectorAll("#rx-confirm [data-rx=co-pick] input")].map((i) => i.dataset.key + ":" + i.checked), lim: [...document.querySelectorAll("#rx-confirm [data-rx=co-pick-limited] input")].map((i) => i.dataset.key + ":" + i.checked), yes: document.querySelector("#rx-confirm .rx-cf-yes").textContent }));
  check("buy confirm: every line ticked with its price, the Limited separate and NOT ticked, total and balance after, Buy 4 for R$ 238",
    bc.shop.join() === "Asset:1002:true,Asset:1003:true,Asset:1009:true,Bundle:192:true" && bc.lim.join() === "Asset:1004:false" && /resale R\$ 25,000/.test(bc.text) && /Total 4 items, R\$ 238/.test(bc.text) && /Balance after R\$ 762/.test(bc.text) && /Can't be bought \(1\): Retired Scarf/.test(bc.text) && bc.yes === "Buy 4 for R$ 238", JSON.stringify(bc));
  await page.waitForTimeout(300); await page.locator("#rx-confirm").screenshot({ path: path.join(OUT, "copyoutfit-buyconfirm.png") });
  check("no purchase request while the confirm is open", calls.purchase.length + calls.resale.length === 0);
  await page.uncheck('#rx-confirm input[data-key="Asset:1003"]');
  const yes2 = await page.textContent("#rx-confirm .rx-cf-yes");
  check("unticking a line updates the total", yes2 === "Buy 3 for R$ 230", yes2);
  await page.evaluate(() => document.querySelector("#rx-confirm .rx-cf-yes").click()); await page.waitForTimeout(400);
  check("scripted confirm click buys nothing", calls.purchase.length === 0);
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForSelector("[data-rx=co-wearnow]", { timeout: 15000 }).catch(() => {});
  const ids = calls.purchase.map((b) => b.collectibleItemId);
  check("confirmed: exactly ONE purchase request per ticked line (shirt, emote, bundle), none for the unticked pants, no resale",
    calls.purchase.length === 3 && ids.join() === [uuid(1002), uuid(1009), uuid(192)].join() && !ids.includes(uuid(1003)) && calls.resale.length === 0 && calls.resellers === 0, JSON.stringify(ids));
  check("each purchase: own idempotency key, expected price, purchaser = viewer", new Set(calls.purchase.map((b) => b.idempotencyKey)).size === 3 && calls.purchase.every((b) => b.expectedPurchaserId === "10") && calls.purchase.map((b) => b.expectedPrice).join() === "5,55,170");
  const pg = await page.$eval("[data-rx=co-progress]", (l) => [...l.querySelectorAll(".rx-co-st")].map((s) => s.dataset.s + ":" + s.textContent).join("|"));
  check("progress list shows each line bought, then Wear it now", /bought:Bought for R\$ 5\|bought:Bought for R\$ 55\|bought:Bought for R\$ 170/.test(pg) && !!(await page.$("[data-rx=co-wearnow]")), pg);
  check("buying wrote nothing to the avatar", calls.writes.length === 0);
  const after = await totals();
  check("panel totals refresh after buying (own 4 of 7, only the pants left, new balance)", /You own 4 of 7/.test(after) && /Missing on sale 1 item, R\$ 8/.test(after) && /Your balance R\$ 770/.test(after) && (await page.textContent("[data-rx=co-buy]")) === "Buy missing (R$ 8)", after);
  await page.locator(".rx-co-box").screenshot({ path: path.join(OUT, "copyoutfit-progress.png") });

  // ── resale only with its tick, and the big-purchase second confirm ──
  state.balance = 100000; reset(); state.balance = 100000;
  await closePanel(); await goProfile(); await openPanel();
  await page.click("[data-rx=co-buy]"); await page.waitForSelector("#rx-confirm [data-rx=co-pick-limited]");
  for (const k of ["Asset:1002", "Asset:1009", "Bundle:192"]) await page.uncheck(`#rx-confirm input[data-key="${k}"]`);
  await page.check('#rx-confirm input[data-key="Asset:1004"]');
  const yes3 = await page.textContent("#rx-confirm .rx-cf-yes");
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => document.querySelector("#rx-confirm-title")?.textContent === "That is a big purchase", null, { timeout: 5000 }).catch(() => {});
  const cap = await page.$eval("#rx-confirm", (d) => d.innerText.replace(/\s+/g, " "));
  check("ticked Limited: total includes its resale price, and over the R$ 1,000 limit a second confirm appears before anything is bought",
    yes3 === "Buy 2 for R$ 25,008" && /That is a big purchase/.test(cap) && /more than your limit of R\$ 1,000/.test(cap) && calls.purchase.length + calls.resale.length === 0, yes3 + " " + cap);
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForSelector("[data-rx=co-wearnow]", { timeout: 15000 }).catch(() => {});
  check("then: pants via purchase-item, the Limited via ONE purchase-resale at the cheapest listing", calls.purchase.length === 1 && calls.purchase[0].collectibleItemId === uuid(1003) && calls.resale.length === 1
    && calls.resale[0].expectedPrice === 25000 && calls.resale[0].collectibleItemInstanceId === uuid(8004) && calls.resale[0].expectedSellerId === 99 && calls.resale[0].collectibleItemId === uuid(1004), JSON.stringify(calls.resale));

  // ── price changed between the panel and the purchase: stop there ──
  reset();
  await closePanel(); await goProfile(); await openPanel();
  state.econPrice[1009] = 60; // emote went up from 55 after the panel loaded
  await page.click("[data-rx=co-buy]"); await page.waitForSelector("#rx-confirm [data-rx=co-pick]"); await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForSelector("[data-rx=co-wearnow]", { timeout: 15000 }).catch(() => {});
  const pc = await page.$eval("[data-rx=co-progress]", (l) => [...l.querySelectorAll(".rx-co-st")].map((s) => s.dataset.s).join(","));
  const head = await page.textContent(".rx-co-prog .rx-co-g");
  check("price change: lines before it bought, it is not bought, nothing after it sent", calls.purchase.map((b) => b.collectibleItemId).join() === [uuid(1002), uuid(1003)].join() && pc === "bought,bought,failed,notsent" && /price changed from R\$ 55 to R\$ 60/.test(head), pc + " " + head);

  // ── 5xx: never retried, stop ──
  reset();
  await closePanel(); await goProfile(); await openPanel();
  state.failPurchase = uuid(1003);
  await page.click("[data-rx=co-buy]"); await page.waitForSelector("#rx-confirm [data-rx=co-pick]"); await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForSelector("[data-rx=co-wearnow]", { timeout: 15000 }).catch(() => {});
  const fx = calls.purchase.map((b) => b.collectibleItemId);
  const head5 = await page.textContent(".rx-co-prog .rx-co-g");
  check("HTTP 500 on a purchase: sent once, never retried, nothing after it sent, says it may have gone through", fx.join() === [uuid(1002), uuid(1003)].join() && /may or may not have gone through/.test(head5), fx.join() + " " + head5);

  // ── Stop ──
  reset();
  await closePanel(); await goProfile(); await openPanel();
  state.slow = 1200;
  await page.click("[data-rx=co-buy]"); await page.waitForSelector("#rx-confirm [data-rx=co-pick]"); await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForSelector("[data-rx=co-stop]"); await page.waitForTimeout(300);
  await page.click("[data-rx=co-stop]");
  await page.waitForSelector("[data-rx=co-wearnow]", { timeout: 15000 }).catch(() => {});
  check("Stop: the item in flight finishes, nothing after it is sent", calls.purchase.length === 1, String(calls.purchase.length));

  // ── Buy missing + wear: buys, then the wear confirm (still asks) ──
  reset();
  await closePanel(); await goProfile(); await openPanel();
  // the pants' HTTP 500 above may still have been paid: not offered again until a read made 10 minutes later says "not owned"
  const unclear = await page.textContent('[data-rx=co-items] [data-key="Asset:1003"] .rx-co-st');
  check("after the HTTP 500: the pants are not offered again, even after a reload", unclear === "Payment unclear" && /Missing on sale 3 items, R\$ 230/.test(await totals()), `${unclear} ${await totals()}`);
  await sw.evaluate(async () => { const k = "rx.pay.10.Asset:1003", at = (await chrome.storage.local.get(k))[k]; await chrome.storage.local.set({ [k]: at - 11 * 60_000 }); });
  await closePanel(); await goProfile(); await openPanel();
  await page.click("[data-rx=co-buywear]"); await page.waitForSelector("#rx-confirm [data-rx=co-pick]"); await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForSelector("#rx-confirm [data-rx=co-wear-diff]", { timeout: 15000 }).catch(() => {});
  const bw = await page.evaluate(() => document.querySelector("#rx-confirm")?.innerText.replace(/\s+/g, " ") ?? "");
  check("Buy missing + wear: 4 bought, then the wear confirm lists the bought items, no avatar write yet", calls.purchase.length === 4 && /Put on \(\d\): .*Plaid Shirt/.test(bw) && /Korblox Torso/.test(bw) && calls.writes.length === 0, `${calls.purchase.length} ${bw}`);
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForSelector("[data-rx=co-wear-done]", { timeout: 8000 }).catch(() => {});
  const w2 = calls.writes.find((w) => w.p.endsWith("/set-wearing-assets"));
  check("then worn: every owned item now, the Limited still left out", !!w2 && w2.body.assets.map((a) => a.id).sort().join() === "1001,1002,1003,1006", JSON.stringify(w2?.body?.assets?.map((a) => a.id)));

  // ── per outfit in View outfits, and the "..." menu ──
  reset();
  await closePanel(); await goProfile();
  await page.click("[data-rx=view-outfits]");
  await page.waitForSelector("[data-rx=outfits-dialog] .rx-ocard", { timeout: 10000 });
  await page.click("[data-rx=outfits-dialog] .rx-ocard");
  await page.waitForSelector("[data-rx=outfits-dialog] .rx-co-open", { timeout: 8000 }).catch(() => {});
  check("View outfits: an outfit's detail view has Copy outfit", !!(await page.$("[data-rx=outfits-dialog] .rx-co-open")));
  await page.click("[data-rx=outfits-dialog] .rx-co-open");
  await page.waitForSelector("[data-rx=copy-outfit] [data-rx=co-totals]", { timeout: 10000 }).catch(() => {});
  const ot = await page.evaluate(() => ({ title: document.querySelector("#rx-co-title")?.textContent, tot: document.querySelector("[data-rx=co-totals]")?.innerText.replace(/\s+/g, " ") }));
  check("copying a saved outfit opens the panel on that outfit, above the Outfits dialog", ot.title === "Copy outfit: Beach Fit" && /You own 1 of 2/.test(ot.tot ?? ""), JSON.stringify(ot));
  await closePanel(); await page.keyboard.press("Escape");
  await addMenu(page); await page.click("#user-profile-header-contextual-menu-button");
  await page.waitForSelector("[data-rx=co-item]", { timeout: 4000 }).catch(() => {});
  const mi = await page.evaluate(() => [...document.querySelectorAll("#menu [role=menuitem]")].map((i) => i.textContent));
  check("'...' menu: View outfits and Copy outfit items", mi.join("|") === "Block|View outfits|Copy outfit", mi.join("|"));
  await page.click("[data-rx=co-item]");
  await page.waitForSelector("[data-rx=copy-outfit] [data-rx=co-totals]", { timeout: 10000 }).catch(() => {});
  check("menu item opens the panel", !!(await page.$("[data-rx=copy-outfit] [data-rx=co-totals]")));
  await closePanel();

  // ── setting off ──
  await setSettings({ "profile.copyOutfit": false });
  await page.goto("https://www.roblox.com/users/42/profile", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-wear [data-rx=view-outfits]", { timeout: 10000 });
  await addMenu(page); await page.click("#user-profile-header-contextual-menu-button"); await page.waitForTimeout(700);
  check("setting off: no button, no menu item", !(await page.$("[data-rx=copy-outfit]")) && !(await page.$("[data-rx=co-item]")));
  // other profile features (profile insights, the Limiteds card) read their own endpoints; none of them is a purchase or avatar write
  const leaks = calls.leaks.filter((l) => !/profile-insights-api|can-view-inventory|assets\/collectibles/.test(l));
  check("no unmocked requests from Copy outfit", leaks.length === 0, leaks.join(" | "));
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.error(e); results.push(false); }
await ctx.close();
const failed = results.filter((x) => !x).length;
console.log(failed ? `\n${failed} FAILED of ${results.length}` : `\nALL ${results.length} PASSED`);
process.exit(failed ? 1 : 0);
