// Run against built scripts. The caller supplies an offline page, without extension workers.
import assert from "node:assert/strict";
import path from "node:path";
import { chromium } from "playwright";

export async function testItemTiming(page, capture = async () => {}, only) {
  const content = path.resolve(process.env.RX_OUT ?? "dist", "chrome/content");
  const errors = [];
  page.on("pageerror", e => { console.log(e.message); errors.push(e.message); });
  const check = (ok, name) => { console.log(ok ? "PASS" : "FAIL", name); if (!ok) errors.push(name); };
  await page.setViewportSize({ width: 360, height: 700 });
  await page.route(/^https?:/, r => r.request().isNavigationRequest() && new URL(r.request().url()).hostname === "fixture.invalid"
    ? r.fulfill({ contentType: "text/html", body: '<!doctype html><meta name="user-data" data-userid="42"><body class="light-theme">' })
    : r.abort());
  // lazily imported extension modules (pages/avatar.ts -> avatar-studio.js) are served (registered last: Playwright tries the newest route first) from the build under /ext/
  await page.route("https://fixture.invalid/ext/**", r => r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, path: path.join(content, "..", new URL(r.request().url()).pathname.slice(5)) }));
  async function open(script, route, html, setup) {
    await page.goto("https://fixture.invalid/" + route);
    await page.addStyleTag({ path: path.join(content, "theme.css") });
    await page.evaluate(html => {
      sessionStorage.clear();
      document.body.style.cssText = "font:14px Arial;background:#fff;color:#202227";
      document.body.innerHTML = html;
      const listeners = [];
      window.db = { "roxtra.settings": {} };
      window.chrome = window.chrome || {}; // a plain page in Playwright's headless Chromium has no `chrome` object (same guard as e2e-item-layout)
      chrome.storage = { onChanged: { addListener: f => listeners.push(f), removeListener() {} }, local: {
        get: async k => Object.fromEntries([k].flat().filter(x => x in db).map(x => [x, structuredClone(db[x])])),
        set: async patch => {
          Object.assign(db, patch);
          for (const f of listeners) f(Object.fromEntries(Object.entries(patch).map(([k, newValue]) => [k, { newValue }])), "local");
        }, remove: async () => {}
      } };
      window.calls = [];
      window.gate = new Promise(resolve => window.release = resolve);
      window.fetch = async (url, init) => {
        const { pathname, search } = new URL(url);
        calls.push(pathname + search);
        return Response.json(await window.reply(pathname, search, init));
      };
    }, html);
    await page.evaluate(setup);
    // core.js and the page scripts now lazy-load modules through chrome.runtime.getURL (gameOverview, itemValue, item3d, bars, ...):
    // stubs written before that get the build's /ext/ copies and a no-op sendMessage unless the section set its own.
    await page.evaluate(() => {
      chrome.runtime ??= {};
      chrome.runtime.getURL ??= f => "https://fixture.invalid/ext/" + f;
      chrome.runtime.sendMessage ??= async () => undefined;
    });
    await page.addScriptTag({ path: path.join(content, "core.js") });
    await page.addScriptTag({ path: path.join(content, script + ".js") });
    await page.mouse.click(1, 1);
  }
  const release = async () => { await page.evaluate(() => window.release()); await page.waitForTimeout(150); };
  if (!only || only === "tabs") {
    await open("page-profile", "users/42/profile#rx-outfit-5", '<div class="profile-content"></div>', () => {
      db["roxtra.settings"] = { "profile.inventory": true, "profile.prices": false };
      window.reply = p => p.endsWith("/outfits/5/details") ? {
        id: 5, name: "Studio outfit", playerAvatarType: "R15",
        assets: Array.from({ length: 40 }, (_, i) => ({ id: i + 1, name: "Hat " + i, assetType: { id: 8, name: "Hat" } }))
      } : { data: [] };
      window.sent = [];
      window.confirm = question => { window.promptText = question; return window.accept; };
      window.open = () => { throw Error("Unexpected window"); };
      chrome.runtime = { sendMessage: m => { if (m.type === "rx-open-tabs") sent.push(m.urls); } };
    });
    const button = page.locator("#rx-pinv .rx-dhead button", { hasText: /^Open / });
    const label = await button.innerText();
    await capture("profile-tabs");
    await button.click();
    check(await page.evaluate(() => !sent.length && promptText.includes("25")), "cancel opens no outfit tabs");
    await page.evaluate(() => window.accept = true);
    await button.click();
    const sent = await page.evaluate(() => window.sent);
    check(sent.length === 1 && sent[0].length === 25 && label === `Open ${sent[0].length} items`,
      `40 assets: ${label} matches ${sent[0]?.length} requested tabs`);
  }
  if (!only || only === "game") {
    await open("outfitpergame-ui", "games/555/Demo", '<div id="game-details-play-button-container"><button id="play">Play</button><button id="rx-quick-chev">Menu</button></div>', () => {
      db["roxtra.settings"] = { "avatar.tools": true, "avatar.outfitPerGame": true };
      db["roxtra.gameOutfits@42"] = { 555: { default: 11 } };
      window.plays = 0;
      document.querySelector("#play").onclick = () => plays++;
      window.reply = async () => { await gate; return { assets: [] }; };
    });
    await page.click("#play");
    await page.waitForSelector("#rx-opg");
    await capture("game");
    check(await page.evaluate(() => document.querySelector("#rx-opg").getBoundingClientRect().right <= innerWidth), "outfit dialog fits 360px");
    await page.click("#play");
    const prior = await page.evaluate(() => plays);
    check(await page.evaluate(() => plays === 0), "a second Play cannot bypass a pending outfit check");
    await page.keyboard.press("Escape");
    await release();
    check(await page.evaluate(() => plays) === prior, "Escape cancels Play even when the late outfit matches");
  }
  if (!only || only === "switch") {
    await open("inventory", "users/42/favorites", '<div id="content"><h1>Favorites</h1></div>', () => {
      db["roxtra.settings"] = { "inventory.unfavorite": true };
      window.reply = p => p.endsWith("/authenticated") ? { id: 99 } : { data: [{ id: 5, name: "Headphones" }] };
    });
    await page.click(".rx-inv-open");
    await page.click(".rx-mini");
    await capture("favorites");
    await page.click(".rx-danger");
    await page.waitForTimeout(120);
    check(await page.evaluate(() => !calls.some(x => x.endsWith("/favorite"))), "changed viewer blocks unfavorite");
    await open("outfitpergame-ui", "games/555/Demo", '<div id="game-details-play-button-container"><button id="play">Play</button></div>', () => {
      db["roxtra.settings"] = { "avatar.tools": true, "avatar.outfitPerGame": true };
      db["roxtra.gameOutfits@42"] = { 555: { default: 11 } };
      window.reply = p => p.endsWith("/authenticated") ? { id: 99 } :
        { assets: [], playerAvatarType: p.includes("/outfits/") ? "R6" : "R15" };
    });
    await page.click("#play");
    await page.waitForSelector("[data-rx=opg-wear]");
    await capture("wear");
    await page.click("[data-rx=opg-wear]");
    await page.waitForTimeout(150);
    check(await page.evaluate(() => !calls.some(x => x.includes("/set-"))), "changed viewer blocks wear");
  }
  if (!only || only === "rotation") {
    await open("outfitrotator-ui", "home", "<h1>Home</h1>", () => {
      db["roxtra.settings"] = { "avatar.tools": true, "avatar.rotator": true };
      db["roxtra.outfitRotator@42"] = { enabled: true, userId: 42, outfitIds: [11, 12], lastRotatedAt: 1 };
      const timeout = window.setTimeout;
      window.setTimeout = (f, ms, ...args) => timeout(f, ms >= 20000 && ms < 26000 || ms === 1500 ? 10 : ms, ...args);
      window.reply = async p => {
        if (p.endsWith("/authenticated")) return { id: 42 };
        await gate;
        return { assets: [] };
      };
    });
    await page.waitForFunction(() => calls.some(x => x.includes("/outfits/")));
    await capture("rotation");
    await page.evaluate(() => chrome.storage.local.set({ "roxtra.settings": { "avatar.rotator": false } }));
    await release();
    check(await page.evaluate(() => !calls.some(x => x.includes("/set-")) && !db["roxtra.outfitRotator@42"].claim),
      "disabling rotation during planning releases the claim without sending wear");
  }
  if (!only || only === "inventory") {
    await open("inventory", "users/42/inventory", '<div id="content"><h1>Inventory</h1></div>', () => {
      window.reply = async (p, q) => {
        if (p.endsWith("/can-view-inventory")) return { canView: true };
        if (p.endsWith("/details")) return { data: [{ id: 5, price: 120 }] };
        if (!p.endsWith("/collectibles")) return { data: [] };
        const asc = q.includes("Asc");
        if (!asc) await gate;
        return { data: [{ assetId: 5, userAssetId: 1, assetName: asc ? "Oldest hat" : "Newest hat" }] };
      };
    });
    await page.click(".rx-inv-open");
    await page.waitForFunction(() => calls.some(x => x.includes("/collectibles")));
    check(await page.evaluate(() => !!document.activeElement.closest("#rx-inv")), "focus enters the inventory");
    await page.selectOption('[aria-label="Sort"]', "oldest");
    await release();
    await page.waitForSelector(".rx-card");
    await capture("inventory");
    check(await page.innerText(".rx-name") === "Oldest hat", "reversing the sort before page one arrives uses a new cursor");
    await page.getByText("Archive", { exact: true }).click();
    check(!await page.isVisible(".rx-card"), "archiving hides that item");
    await page.getByLabel("Show archived").check();
    await page.getByText("Restore", { exact: true }).click();
    check(await page.isVisible(".rx-card:not(.rx-arch)"), "restore returns the card");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#rx-inv", { state: "detached" });
    check(await page.evaluate(() => document.activeElement.matches(".rx-inv-open")), "Escape returns focus to inventory launcher");
  }
  if (!only || only === "avatar") {
    await open("page-avatar", "my/avatar", '<h1>Avatar</h1><div id="horizontal-tabs"><ul><li>Body</li></ul></div>', () => {
      db["roxtra.settings"] = { "avatar.tools": true, "avatar.multiEquip": true, "avatar.bodyAdvanced": true, "avatar.studio3d": true };
      window.mounts = [];
      chrome.runtime = { getURL: (f) => !f.includes("view3d") ? "https://fixture.invalid/ext/" + f : "data:text/javascript," + encodeURIComponent(
        "export function mountViewer(box){ mounts.push(box.isConnected); box.dataset.preview=JSON.stringify(arguments[1]); return {ready:Promise.resolve(), setCamera(){}, destroy(){}} }") };
      window.reply = async (p, q) => {
        if (p.endsWith("avatar-inventory")) {
          const hat = new URLSearchParams(q).get("itemCategories[0].ItemSubType") === "8";
          if (hat) await gate;
          return { avatarInventoryItems: [{ itemId: hat ? 10 : 11, itemName: hat ? "Hat" : "Shirt" }] };
        }
        return { assets: [], playerAvatarType: "R15", wearableAssetTypes: [], data: [] };
      };
    });
    await page.click("[data-rx=studio-tab]");
    await page.locator("[data-rx=lookcode-out]").waitFor();
    await capture("avatar");
    console.log("viewer mounts", await page.evaluate(() => mounts));
    check(await page.evaluate(() => mounts.length === 1 && mounts[0]), "only the visible avatar preview mounts");
    await page.click("[data-tab=roller]");
    await page.waitForSelector("[data-rx=roller-empty]");
    await capture("roller");
    check(await page.evaluate(() => document.querySelector('[data-tab=roller]').getAttribute("aria-pressed") === "true"), "active avatar pane is announced");
    check(await page.evaluate(() => document.querySelector("#rx-av .rx-panel").getBoundingClientRect().left >= 0), "avatar panel fits 360px");
    await page.click("[data-tab=items]");
    await page.selectOption("[data-rx=item-category]", "8");
    await page.selectOption("[data-rx=item-category]", "11");
    await page.waitForSelector("[data-item='11']");
    await release();
    await capture("owned");
    check(await page.inputValue("[data-rx=item-type]") === "11", "late category cannot change selection");
    await page.click("[data-tab=roller]");
    await page.locator("[data-rx=roll-one]").first().click();
    await page.waitForTimeout(600);
    await page.locator("[data-rx=roll-apply]").scrollIntoViewIfNeeded();
    await capture("rolled");
    check(await page.evaluate(() => /\b1[01]\b/.test(document.querySelector("[data-rx=preview-stage]").dataset.preview)), "single-slot roll updates preview");
    check(await page.evaluate(() => document.querySelector("[data-rx=roll-apply]").disabled === false), "single-slot roll is actionable");
    await page.locator("[data-rx=roll-lock]").first().click();
    const winner = () => page.locator("[data-rx=roll-winner]").allTextContents();
    const locked = await winner();
    await page.click("[data-rx=roll-all]");
    check((await winner()).some((w, i) => w === locked[i] && w !== "— not rolled —"), "locked winner stays across rolls");
    await page.focus("[data-tab=roller]"); // the studio is part of the page now: Escape closes it while focus is inside it
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    check(!await page.isVisible("#rx-av") && await page.isVisible("[data-rx=studio-tab]"), "Escape closes avatar tools (the ROXTRA tab stays)");
  }
  if (!only || only === "early") {
    await open("page-avatar", "my/avatar", '<h1>Avatar</h1><div id="horizontal-tabs"><ul><li>Body</li></ul></div>', () => {
      db["roxtra.settings"] = { "avatar.tools": true, "avatar.multiEquip": true, "avatar.studio3d": false, "avatar.rotator": true, "avatar.outfitPerGame": true };
      chrome.runtime = { getURL: (f) => "https://fixture.invalid/ext/" + f };
      window.reply = async p => { if (p.endsWith("/avatar")) await gate; return { assets: [], data: [] }; };
    });
    await page.click("[data-rx=studio-tab]");
    await page.click("[data-tab=roller]");
    await release();
    await capture("early");
    check(await page.isVisible("[data-rx=roller-empty]"), "opening Roller while loading settles");
    check(!await page.evaluate(() => calls.some(x => x.includes("/outfits"))), "hidden tabs do not fetch outfits");
  }
  if (!only || only === "pending") {
    await open("page-item", "catalog/5/Test", '<div class="item-details-thumbnail-container" style="position:relative;height:320px"></div><div id="asset-resale-data-container" data-is-bundle="false" data-asset-type="8"></div>', () => {
      db["roxtra.settings"] = { "items.extras": false, "item.insights": false, "item3d.on": "click" };
      window.reply = p => p.includes("/v2/avatar/users/") ? { playerAvatarType: "R15", assets: [] } : { data: [] };
      // the 3D UI module comes from the build (/ext/), the viewer is a stand-in that never finishes
      chrome.runtime = { getURL: p => p.includes("view3d") ? "data:text/javascript," + encodeURIComponent(
        "export function mountViewer(){ window.pending=true; return {ready:gate, destroy(){window.pending=false}} }") : "https://fixture.invalid/ext/" + p };
    });
    await page.click(".rx-i3d-pill");
    await page.waitForFunction(() => window.pending);
    await page.click(".rx-i3d-top button");
    await page.waitForTimeout(300);
    check(await page.evaluate(() => !window.pending), "close stops a pending render before the response arrives");
    await release();
  }
  if (!only || only === "item") {
    await open("page-item", "catalog/5/Demo", '<div id="item-details-container"><h1>Studio headphones</h1><div class="item-details-thumbnail-container" style="position:relative;height:300px;background:#303238"></div></div>', () => {
      db["roxtra.settings"] = { "item.insights": false, "items.extras": false, "item.updatedSales": false, "item.assetTools": false, "item3d.enabled": true };
      window.reply = () => ({ data: [] });
      chrome.runtime = { ...chrome.runtime, getURL: p => "https://fixture.invalid/ext/" + p };
    });
    const pill = page.locator(".rx-i3d-pill");
    await pill.click();
    await page.evaluate(() => document.querySelector(".item-details-thumbnail-container").insertAdjacentHTML("beforeend", '<button class="enable-three-dee" style="float:right">3D</button>'));
    await page.click(".rx-i3d-top button");
    await capture("native");
    check(await pill.isHidden(), "late Roblox 3D wins after closing preview");
    await page.locator(".enable-three-dee").evaluate(el => el.remove());
    check(await pill.isVisible(), "fallback returns when Roblox removes 3D");
  }
  if (!only || only === "block") {
    await open("page-catalog", "catalog", '<div id="results"><div class="catalog-item-container"><a href="/catalog/5/Test"><span class="item-card-name">Hat</span></a></div></div>', () => {
      db["roxtra.settings"] = { "items.extras": false, "catalog.ownedMarker": false, "catalog.leftCount": false, "discover.hide": true };
      db["roxtra.hiddenGames@42"] = { creators: [{ id: 11, type: "User" }] };
      window.reply = (p, q, init) => ({ data: JSON.parse(init.body).items.map(i => ({ ...i, creatorTargetId: i.id === 5 ? 11 : 12 })) });
    });
    await page.waitForSelector("[data-rx-block]", { state: "attached" });
    await page.waitForTimeout(500);
    await page.locator("#results a").evaluate(a => a.href = "/catalog/6/New");
    await page.waitForTimeout(600);
    await capture("unblocked");
    check(await page.isVisible("#results a"), "creator block clears on a recycled link");
  }
  if (!only || only === "stock") {
    await open("page-catalog", "catalog", '<div id="results"><div class="catalog-item-container"><a href="/catalog/5/Test"><div class="item-card-thumb-container" style="height:180px;background:#303238"></div>Headphones</a></div></div>', () => {
      db["roxtra.settings"] = { "items.extras": false, "discover.hide": false };
      window.reply = () => ({ data: [{ id: 5, itemType: "Asset", owned: true, itemRestrictions: ["Collectible"], unitsAvailableForConsumption: 12, totalQuantity: 20 }] });
    });
    await page.waitForSelector(".rx-own");
    await page.locator(".item-card-thumb-container").evaluate(el => el.replaceWith(el.cloneNode(false)));
    await page.waitForTimeout(500);
    await capture("catalog");
    check(await page.isVisible(".rx-own") && await page.isVisible(".rx-left"), "replacing just the thumbnail restores both labels");
    check(await page.evaluate(() => calls.filter(x => x.includes("/catalog/items/details")).length === 1), "label repair reuses batch results");
  }
  if (!only || only === "copy") {
    await open("page-item", "catalog/5/Test", '<div id="item-details-container"><h1>Item</h1></div>', () => {
      db["roxtra.settings"] = { "items.extras": false, "item3d.enabled": false };
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => { throw Error("denied"); } } });
      window.reply = () => ({ priceDataPoints: [{ date: "2026-12-15", value: 200 }], volumeDataPoints: [] });
    });
    const copy = page.getByText("Copy ID 5");
    await copy.click();
    await capture("copy");
    check(await page.isVisible("text=Copy failed · ID 5"), "clipboard refusal is not reported as success");
  }
  if (!only || only === "details") {
    await open("page-item", "catalog/5/Test", '<div id="item-details-container"><div class="item-details-name-row"><h1>Blue hat</h1></div><div id="item-details"><div class="item-info-row-container"><span class="row-label">Created</span> <span>Dec 5</span></div></div></div>', () => {
      db["roxtra.settings"] = { "items.wear": true, "item3d.enabled": false, "plus.tier": "10", "plus.showFor": "always" };
      window.reply = p => {
        if (p.endsWith("/resale-data")) return { priceDataPoints: [], recentAveragePrice: 200 };
        if (p.includes("/v2/assets/")) return { AssetTypeId: 8, Sales: 420, Created: "2026-12-05", Updated: "2026-12-10", Creator: { CreatorType: "User", Id: 42 } };
        if (p.endsWith("/saved-versions")) return { data: [{ assetVersionNumber: 2, created: "2026-12-10" }], nextPageCursor: "another" };
        if (p.endsWith("/price-floor")) return { priceFloor: 70 };
        if (p.endsWith("/avatar-inventory")) return { avatarInventoryItems: [{ itemId: 5, acquisitionTime: "2023-04-05", lastEquipTime: "2026-12-03" }] };
        if (p.endsWith("/avatar-rules")) return { wearableAssetTypes: [{ id: 8, maxNumber: 5 }] };
        if (p.endsWith("/avatar")) return { assets: [], playerAvatarType: "R15" };
        if (p.endsWith("/bundles")) return { data: [{ id: 22, name: "Winter" }] };
        if (p.endsWith("/friends")) return { data: [{ id: 15, name: "Demo" }] };
        if (p.endsWith("/is-owned")) return true;
        if (p.endsWith("/games")) return { data: [{ id: 55, rootPlaceId: 88, name: "Demo" }] };
        if (p.endsWith("/5/details")) return { id: 5, name: "Blue hat", assetType: 8, owned: true, price: 100, lowestResalePrice: 100, itemRestrictions: ["Collectible"],
          offSaleDeadline: new Date(Date.now() + 172800000).toISOString(), saleLocation: { saleLocationType: "ExperiencesDevApiOnly", universeIds: [55] } };
        return { data: [] };
      };
    });
    await page.waitForSelector("[data-rx=wear-btn]");
    check(await page.evaluate(() => !calls.some(x => /friends|inventory|versions/.test(x))), "friends, inventory and versions wait for clicks");
    await page.getByText("When did I get it", { exact: false }).first().click();
    await page.getByText("Check which friends own this").click();
    await page.getByText("Versions", { exact: true }).click();
    await page.waitForSelector(".rx-bx-ver");
    await capture("details");
    const details = await page.innerText("body");
    check(details.split("R$ 100").length === 2, "one price on an owned limited");
    for (const word of ["Updated", "Sales", "Price floor", "Owned since", "Last equipped", "Price (you own this)", "Leaves sale in", "Winter", "Also sold", "friend owns", "190", "Recently viewed"]) check(details.includes(word), word);
    await page.getByText("Versions", { exact: true }).click();
    await capture("collapsed");
    check(!await page.getByText("Load more", { exact: true }).isVisible(), "collapsed versions hide pagination");
    await page.click("[data-rx=wear-btn]");
    await page.waitForSelector("#rx-wear"); // Wear re-reads the avatar (fresh) before the card opens, so the card arrives a moment after the click
    await capture("wear-item");
    check(await page.evaluate(() => document.querySelector("#rx-wear").getBoundingClientRect().right <= innerWidth), "Wear confirmation fits 360px");
    await page.click("[data-rx=wear-cancel]");
    check(await page.evaluate(() => !calls.some(x => x.includes("/set-"))), "cancel Wear sends no write");
    console.log("detail calls", await page.evaluate(() => calls));
  }
  if (!only || only === "watch") {
    await open("watch-ui", "catalog/5/Demo", "<h1>Headphones</h1>", () => {
      db["roxtra.settings"] = { "notify.items": true };
    });
    await page.waitForSelector("#rx-watch-style", { state: "attached" });
    await page.evaluate(async () => {
      await chrome.storage.local.set({ "roxtra.settings": { "notify.items": false } });
      document.body.insertAdjacentHTML("beforeend", '<div id="item-details-container"></div>');
    });
    await capture("watch");
    check(!await page.isVisible('[data-rx-row="watch"]'), "disabling item alerts while waiting for the native anchor removes Watch");
  }
  if (!only || only === "target") {
    await open("watch-ui", "bundles/5/Blue", '<div id="item-details-container"><h1>Blue</h1></div>', () => {
      db["roxtra.settings"] = { "notify.items": true };
      db["rx.nt.items@42"] = [{ id: 5, type: "Bundle", name: "Blue", target: 10, added: 1 }];
    });
    const target = page.locator("#rx-watch input");
    await target.fill("-1");
    await page.click("#rx-watch-save");
    await capture("target");
    check(await page.evaluate(() => db["rx.nt.items@42"][0].target === 10), "invalid target cannot change a watch to any drop");
    await target.fill("42");
    await page.click("#rx-watch-save");
    check(await page.evaluate(() => db["rx.nt.items@42"][0].target === 42), "valid whole price stays scoped");
    await page.click("#rx-watch-btn");
    await page.getByText("Watch this item").click();
    check(await page.evaluate(() => db["rx.nt.items@42"][0].target === null), "unwatch and watch use the scoped bundle");
  }
  assert.deepEqual(errors, []);
}

// Standalone run (added 2026-12-19: the suite had no entry point, so a sweep running it printed nothing). ONLY=<section> runs one part.
if (import.meta.main) {
  const browser = await chromium.launch({ headless: true });
  let ok = false;
  try { await testItemTiming(await browser.newPage({ locale: "en-US" }), undefined, process.env.ONLY); ok = true; }
  catch (e) { console.log("FAIL exception:", e.message); }
  finally { await browser.close(); }
  console.log(ok ? "\nALL PASS" : "\nSOME FAILED"); process.exit(ok ? 0 : 1);
}
