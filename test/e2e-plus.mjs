// Roblox Plus prices. Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-plus.mjs
// Words: "R$ 15,300 with Plus (10% off)". What it saves and where the percentage comes from is in the line's title (hover); "~" in the line itself: assumed.
// Phase A: live roblox.com, logged out, plus.showFor="always" (the Plus-subscriber path cannot be exercised live).
//          Only 4 live page loads: Roblox throttles its own item-details calls if the same page is reloaded many times.
// Settings/gating variations use a SYNTHETIC item page (DOM copied from the verified live structure) fulfilled through page.route.
// Phase B: MOCK ONLY: get-profiles -> hasRobloxSubscription true/false, discountInformation bodies, injected user-data meta,
//          and a synthetic /my/avatar page (the real one needs a login).
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome } from "./discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-plus-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-expose-headers": "x-csrf-token", "content-type": "application/json" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const errs = [], ignored = [];
// An error counts when it comes from ROXTRA (extension url in the stack) or from a synthetic page (no Roblox scripts there, so it can only be ours).
// A stackless error on a LIVE Roblox page is Roblox's own (it rejects promises with undefined); it is printed, not counted.
const noteErr = (pg, e) => {
  const stack = String(e.stack || ""), url = pg.url();
  if (/rbxcdn\.com/.test(stack)) return;
  const rec = `${e.name || "Error"}: ${e.message === undefined ? "(no message)" : e.message} @ ${url}${stack ? "\n" + stack.split("\n").slice(0, 4).join("\n") : " (no stack)"}`;
  const ours = /chrome-extension:\/\//.test(stack) || /\/Synthetic$|\/my\/avatar$/.test(url);
  (ours ? errs : ignored).push(rec);
  console.log(`   page error (${ours ? "COUNTED" : "ignored: live Roblox page, not ROXTRA"}): ${rec}`);
};
const n = (s) => Number(s.replace(/,/g, ""));
const said = (e) => `${e.innerText.replace(/\s+/g, " ").trim()} [${e.title}]`; // the line, then its source
const floor = (p, pct) => Math.floor(p * (100 - pct) / 100); // independent of src/shared/plus.ts
await closeWelcome(ctx); // a covered tab draws one frame a second
try {
  const page = await ctx.newPage();
  page.on("pageerror", e => noteErr(page, e));

  // ── Phase A: live, logged out ───────────────────────────────────────────────
  /** Live Roblox refuses GitHub's machines now and then: the page is asked again, never the assertion. */
  const live = async (url, ...wait) => { for (let a = 0; ; a++) { try { await page.goto(url, { waitUntil: "domcontentloaded" }); for (const w of wait) await page.waitForSelector(w, { timeout: 15000 }); return; } catch (e) { if (a >= 2) throw e; await page.waitForTimeout(5000); } } };
  await setSettings({ "plus.showFor": "always", "plus.tier": "auto" });
  await live("https://www.roblox.com/bundles/192/Korblox-Deathspeaker", "#rx-plus");
  const bundle = await page.$eval("#rx-plus", said);
  const bp = n(await page.textContent(".price-row-container .text-robux-lg"));
  const bm = /^~R\$ ([\d,]+) with Plus \((\d+)% off\) \[Saves R\$ ([\d,]+)\. (.*)\]$/.exec(bundle);
  check("bundle 192, always+auto: with-Plus = floor(90%), save = rest, 10%, assumed label", !!bm && n(bm[1]) === floor(bp, 10) && n(bm[1]) + n(bm[3]) === bp && bm[2] === "10" && /Plus \(10% assumed, set your tier in settings\)/.test(bm[4]), `${bp} -> ${bundle}`);
  await page.locator("#rx-plus").screenshot({ path: path.join(OUT, "plus-item.png") });
  await page.screenshot({ path: path.join(OUT, "plus-item-page.png"), clip: { x: 0, y: 150, width: 1280, height: 650 } });
  const place = await page.evaluate(() => { const p = document.getElementById("rx-plus"); const pr = document.querySelector(".price-row-container .text-robux-lg").getBoundingClientRect(); const r = p.getBoundingClientRect(); return { dy: Math.round(r.top - pr.bottom), dx: Math.round(r.left - pr.left) }; });
  console.log("    placement relative to price:", JSON.stringify(place));

  // Limited resale (Best Price / See More Resellers): excluded
  await live("https://www.roblox.com/catalog/1028606/Red-Baseball-Cap", ".price-row-container .text-robux-lg"); await page.waitForTimeout(2500);
  check("Limited item at a reseller price: no Plus line (resale excluded)", (await page.locator("#rx-plus").count()) === 0 && /Best Price|Resellers/i.test(await page.textContent(".price-row-container")));

  // grid: live /catalog
  await live("https://www.roblox.com/catalog", ".item-card-container .text-robux-tile", ".rx-plus-card");
  await page.waitForTimeout(800);
  const g1 = await page.evaluate(() => {
    const cards = [...document.querySelectorAll(".item-card-container")];
    const rows = cards.map((c) => ({ price: c.querySelector(".text-robux-tile")?.textContent ?? null, limited: !!c.querySelector('.restriction-icon[class*="limited"]'), plus: c.querySelector(".rx-plus-card")?.textContent ?? null }));
    return { total: cards.length, withLine: rows.filter((r) => r.plus).length, rows };
  });
  check("catalog grid is lazy: only cards near the viewport are priced", g1.withLine > 0 && g1.withLine < g1.total, `${g1.withLine} of ${g1.total}`);
  const wrong = g1.rows.filter((r) => r.plus && (r.limited || r.price === null || !/^~R\$ [\d,]+ with Plus$/.test(r.plus) || n(r.plus.replace(/[^\d,]/g, "")) !== floor(n(r.price), 10)));
  check("every card line = floor(90%) of its price, marked '~' (assumed tier)", wrong.length === 0, JSON.stringify(wrong.slice(0, 3)));
  await page.screenshot({ path: path.join(OUT, "plus-grid.png"), clip: { x: 0, y: 0, width: 1280, height: 1000 } });
  await page.evaluate(() => window.scrollBy(0, 4000)); await page.waitForTimeout(1200);
  const g2 = await page.evaluate(() => document.querySelectorAll(".rx-plus-card").length);
  check("scrolling prices more cards as they come into view", g2 > g1.withLine, `${g1.withLine} -> ${g2}`);

  await live("https://www.roblox.com/catalog?Keyword=korblox", ".item-card-container .restriction-icon[class*=limited]");
  await page.waitForTimeout(1500);
  const lim = await page.evaluate(() => { const l = [...document.querySelectorAll(".item-card-container")].filter((c) => c.querySelector('.restriction-icon[class*="limited"]')); return { limited: l.length, limitedWithLine: l.filter((c) => c.querySelector(".rx-plus-card")).length, others: document.querySelectorAll(".rx-plus-card").length }; });
  check("search page: Limited cards (reseller price) never get a Plus line, others do", lim.limited > 0 && lim.limitedWithLine === 0 && lim.others > 0, JSON.stringify(lim));

  // ── Settings gating on a SYNTHETIC item page (DOM copied from the live structure; no live load) ──
  const synthHtml = (price, label) => `<!doctype html><html><head><title>Synthetic</title></head><body class="light-theme"><div class="item-details-section"><div class="price-row-container"><div class="price-container-text"><div class="item-info-row-container"><div class="text-label">${label}</div><div class="price-info row-content"><div class="item-price-value icon-text-wrapper clearfix icon-robux-price-container"><span class="text-robux-lg">${price}</span></div><button>Buy</button></div></div></div></div></div></body></html>`;
  let synth = { price: "17,000", label: "Price" };
  await ctx.route("https://www.roblox.com/bundles/192/Synthetic", (r) => r.fulfill({ status: 200, contentType: "text/html", body: synthHtml(synth.price, synth.label) }));
  const SYN = "https://www.roblox.com/bundles/192/Synthetic";
  // the line now needs the item's details to be sure the price is not a reseller's: answered here, so that these pages stay off live Roblox
  await page.route("https://catalog.roblox.com/v1/catalog/items/192/details**", (r) => r.fulfill({ status: r.request().method() === "OPTIONS" ? 204 : 200, headers: cors, body: JSON.stringify({ id: 192, itemType: "Bundle", price: Number(synth.price.replace(/,/g, "")) || 0, itemRestrictions: [] }) }));
  const lines = async (pg) => { await pg.goto(SYN, { waitUntil: "domcontentloaded" }); await pg.waitForSelector(".price-row-container .text-robux-lg", { timeout: 15000 }); await pg.waitForSelector("#rx-plus", { timeout: 6000 }).catch(() => {}); await pg.waitForTimeout(400); return pg.$$eval("#rx-plus", (e) => e.map((x) => `${x.innerText.replace(/\s+/g, " ").trim()} [${x.title}]`)); };
  await setSettings({ "plus.showFor": "member", "plus.tier": "auto" });
  check("default (only when I have Plus), logged out: no Plus line", (await lines(page)).length === 0);
  await setSettings({ "plus.showFor": "always", "plus.tier": "20" });
  let L = await lines(page);
  check("always + tier 20: floor(80%), 20%, 'your setting' label", L.length === 1 && L[0].startsWith("R$ 13,600 with Plus (20% off) [Saves R$ 3,400. ") && /Plus 20% \(your setting\)/.test(L[0]), L[0]);
  await setSettings({ "plus.showFor": "always", "plus.tier": "off" });
  check("tier off: no line even with 'always'", (await lines(page)).length === 0);
  await setSettings({ "plus.showFor": "always", "plus.tier": "10" });
  synth = { price: "15", label: "Price" };
  L = await lines(page);
  check("odd price: 15 at 10% -> R$ 13 (floor of 13.5, not 14)", L[0]?.startsWith("R$ 13 with Plus (10% off) [Saves R$ 2. "), L[0]);
  synth = { price: "1,000,001", label: "Price" }; check("price over 1,000,000: no line", (await lines(page)).length === 0);
  synth = { price: "Free", label: "Price" }; check("free: no line", (await lines(page)).length === 0);
  synth = { price: "1,000,000", label: "Price" }; L = await lines(page);
  check("exactly 1,000,000 is still discounted (R$ 900,000)", L[0]?.startsWith("R$ 900,000 with Plus (10% off) [Saves R$ 100,000. "), L[0]);
  synth = { price: "1,584", label: "Best Price" }; check("'Best Price' (reseller) row: no line", (await lines(page)).length === 0);
  synth = { price: "17,000", label: "Price" };

  // ── Phase B: MOCK ONLY (Plus subscriber) ───────────────────────────────────
  await setSettings({ "plus.showFor": "member", "plus.tier": "auto" });
  const calls = { profiles: 0, details: 0 };
  let flag = true; let discount = null; let detailsPrice = 17000;
  const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
  const mp = await ctx.newPage();
  mp.on("pageerror", e => noteErr(mp, e));
  await mp.addInitScript(() => {
    const add = () => { if (!document.head) return false; const m = document.createElement("meta"); m.name = "user-data"; m.setAttribute("data-userid", "10"); document.head.append(m); return true; };
    if (!add()) { const o = new MutationObserver(() => { if (add()) o.disconnect(); }); o.observe(document, { childList: true, subtree: true }); }
  });
  await mp.route("https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    calls.profiles++; const body = JSON.parse(r.request().postData() ?? "{}");
    return json(r, { profileDetails: [{ userId: body.userIds[0], hasRobloxSubscription: flag }] });
  });
  await mp.route("https://catalog.roblox.com/v1/catalog/items/192/details**", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    calls.details++;
    return json(r, { id: 192, itemType: "Bundle", price: detailsPrice, itemRestrictions: [], ...(discount ? { discountInformation: discount } : {}) });
  });
  const di = (campaign, pct, original) => ({ originalPrice: original, totalDiscountPercentage: pct, totalDiscountAmount: original - Math.floor(original * (100 - pct) / 100), discounts: [{ robuxDiscountAmount: 0, robuxDiscountPercentage: pct, discountCampaign: campaign, localizedDiscountAttribution: /plus/i.test(campaign) ? "Roblox Plus" : "Summer Sale" }] });
  const lineAt = async () => { await mp.waitForSelector("#rx-plus", { timeout: 30000 }); return mp.$eval("#rx-plus", said); };
  const gotoItem = () => mp.goto(SYN, { waitUntil: "domcontentloaded" });

  await gotoItem();
  let t = await lineAt();
  check("MOCK member, auto, Roblox sends no discount: 10% assumed with the required label", t.startsWith("~R$ 15,300 with Plus (10% off) [Saves R$ 1,700. ") && t.includes("Plus (10% assumed, set your tier in settings)"), t);
  await mp.locator("#rx-plus").screenshot({ path: path.join(OUT, "plus-item-member-assumed.png") });

  discount = di("RobloxPlus", 20, 17000);
  await gotoItem(); t = await lineAt();
  check("MOCK auto + discountInformation 20% (price not yet discounted): 20% from Roblox", t.startsWith("R$ 13,600 with Plus (20% off) [Saves R$ 3,400. ") && t.includes("Plus 20% (from Roblox)"), t);

  discount = di("RobloxPlus", 20, 21250); // page shows 17,000 but Roblox says original was 21,250 => already discounted
  await gotoItem(); t = await lineAt();
  check("MOCK discount already applied by Roblox: price not discounted twice", t.startsWith("R$ 17,000 with Plus (20% off), the price shown [Saves R$ 4,250. "), t);

  discount = di("SummerSale", 30, 17000);
  await gotoItem(); t = await lineAt();
  check("MOCK a non-Plus sale campaign is ignored (10% assumed)", t.startsWith("~R$ 15,300") && t.includes("assumed"), t);

  await setSettings({ "plus.tier": "20" }); discount = null;
  await gotoItem(); t = await lineAt();
  check("MOCK manual 20%: used (manual tier wins)", t.startsWith("R$ 13,600 with Plus (20% off) [Saves R$ 3,400. ") && /Plus 20% \(your setting\)/.test(t), t);

  check("MOCK profile flag looked up once for the whole session (5 page loads)", calls.profiles === 1, `calls=${calls.profiles}`);

  // not a member: nothing (the details are asked for once by the item's own card, items/data.ts)
  flag = false; await mp.evaluate(() => sessionStorage.clear());
  await mp.goto("about:blank"); calls.profiles = 0; calls.details = 0; // left first: a page that is still open asks too when its setting changes
  await setSettings({ "plus.tier": "auto" });
  await gotoItem(); await mp.waitForSelector(".price-row-container .text-robux-lg", { timeout: 30000 }); await mp.waitForTimeout(2500);
  check("MOCK flag false: no Plus line, one profile lookup", (await mp.locator("#rx-plus").count()) === 0 && calls.profiles === 1, JSON.stringify(calls));
  // flag false but "always"
  await setSettings({ "plus.showFor": "always" });
  await gotoItem(); t = await lineAt();
  check("MOCK flag false + always: preview at 10% assumed", t.includes("R$ 15,300"), t);

  // synthetic /my/avatar (the real page needs a login; DOM below mirrors the verified catalog card)
  flag = true; await setSettings({ "plus.showFor": "member", "plus.tier": "10" }); await mp.evaluate(() => sessionStorage.clear());
  const card = (id, name, price, extra = "") => `<li class="list-item item-card"><div class="item-card-container"><a class="item-card-link" href="/catalog/${id}/x"><div class="item-card-thumb-container"><span class="restriction-icon ${extra}"></span></div><div class="item-card-caption"><div class="item-card-name">${name}</div>${price === null ? "" : `<div class="item-card-price"><span class="icon-robux-16x16"></span><span class="text-robux-tile">${price}</span></div>`}</div></a></div></li>`;
  await mp.route("https://www.roblox.com/my/avatar", (r) => r.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><html><head><title>Avatar</title></head><body class="light-theme"><ul class="hlist item-cards-stackable">${card(1, "Hat", "1,584")}${card(2, "Owned shirt", null)}${card(3, "Ltd", "9,000", "icon-limited-label")}${card(4, "Free", "Free")}${card(5, "Cheap", "15")}</ul><div style="height:3000px"></div></body></html>` }));
  await mp.goto("https://www.roblox.com/my/avatar", { waitUntil: "domcontentloaded" });
  await mp.waitForSelector(".rx-plus-card", { timeout: 20000 }); await mp.waitForTimeout(500);
  const av = await mp.$$eval(".item-card-container", (cs) => cs.map((c) => c.querySelector(".rx-plus-card")?.textContent ?? null));
  check("MOCK synthetic avatar editor: priced 1,584 -> 1,425; owned/limited/free get none; 15 -> 13 (floor)", JSON.stringify(av) === JSON.stringify(["R$ 1,425 with Plus", null, null, null, "R$ 13 with Plus"]), JSON.stringify(av));
  await mp.evaluate(() => { document.querySelector("ul").insertAdjacentHTML("beforeend", `<li class="list-item item-card"><div class="item-card-container"><a class="item-card-link" href="/catalog/6/x"><div class="item-card-caption"><div class="item-card-price"><span class="text-robux-tile">1,000</span></div></div></a></div></li>`); window.scrollBy(0, 10); });
  await mp.waitForFunction(() => document.querySelectorAll(".rx-plus-card").length === 3, null, { timeout: 8000 }).then(() => check("MOCK card added later (infinite scroll) is priced after the next scroll scan", true)).catch(() => check("MOCK card added later (infinite scroll) is priced after the next scroll scan", false));
  await mp.evaluate(() => { const c = document.querySelectorAll(".item-card-container")[0]; c.querySelector("a").setAttribute("href", "/catalog/99/y"); c.querySelector(".text-robux-tile").textContent = "500"; window.scrollBy(0, 5); });
  await mp.waitForFunction(() => document.querySelectorAll(".item-card-container")[0].querySelector(".rx-plus-card")?.textContent === "R$ 450 with Plus", null, { timeout: 8000 }).then(() => check("MOCK a card element reused for another item is re-priced (500 -> 450)", true)).catch(async () => check("MOCK a card element reused for another item is re-priced (500 -> 450)", false, await mp.$eval(".item-card-container", (c) => c.innerText)));
  await mp.screenshot({ path: path.join(OUT, "plus-avatar-mock.png"), clip: { x: 0, y: 0, width: 1280, height: 400 } });

  // no stray extra lines
  check("exactly one Plus line per priced card (no duplicates)", (await mp.$$eval(".item-card-container", (cs) => cs.every((c) => c.querySelectorAll(".rx-plus-card").length <= 1))));
  check("no page errors", errs.length === 0, errs.join(" | ") + (ignored.length ? `  (${ignored.length} ignored from live Roblox pages)` : ""));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); try { const pg = ctx.pages().at(-1); console.log("   url:", pg.url(), "title:", await pg.title()); await pg.screenshot({ path: path.join(OUT, "plus-failure.png") }); } catch {} }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
