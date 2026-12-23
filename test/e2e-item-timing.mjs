// Late answers, second presses and settings that change halfway, on the pages where that once went wrong. The real extension, everything mocked.
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-item-timing.mjs     ONLY=<section> runs one part, SHOTS=<dir> saves pictures.
// Sections: tabs game switch rotation inventory avatar early pending item block stock copy details watch target
import fs from "node:fs";
import path from "node:path";
import { makeAvatarFixture } from "./fixtures/avatar3d/fixture.mjs";
import { asset, avatarPage, colors, SHOP, world } from "./avatar/mocks.mjs";
import { browser, doc, gate, hasFocus, held, inExtension, ME, roblox, soon, words } from "./items/old.mjs";
import { profilePage, profileRoutes } from "./profile/mocks.mjs";

const only = process.env.ONLY, b = await browser({ width: 360, height: 700 }), failed = [];
const check = (ok, name, more = "") => { console.log(ok ? "PASS" : "FAIL", name, ok ? "" : more); if (!ok) failed.push(name); };
const capture = async (page, name) => { if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await page.screenshot({ path: path.join(process.env.SHOTS, `timing-${name}.png`) }); } };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** One part: its own settings, its own page; a part that breaks does not stop the next one. */
async function section(name, run) {
  if (only && only !== name) return;
  console.log(`── ${name}`);
  try { await run(); } catch (e) { check(false, `${name} ran to its end`, e.stack); }
  for (const p of b.ctx.pages().slice(1)) await p.close();
}
/** Inside a part: what the rest of it does not need. */
const step = async (name, run) => { try { await run(); } catch (e) { check(false, `${name} ran to its end`, e.stack); } };
/** The kit's question before a change. Its yes button wakes up after half a second; Playwright waits for that. */
const asked = (page) => page.getByRole("alertdialog"), cancel = (page) => asked(page).getByRole("button", { name: "Cancel", exact: true }).click();
const answerYes = (page) => asked(page).getByRole("button").filter({ hasNotText: "Cancel" }).last().click();
const fits = (at) => at.evaluate((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth; });
const avatarOff = { "avatar.studio": false }; // the tools around Roblox's own editor
const setups = () => world({ me: ME }), writes = (w) => w.sent.map(([k]) => k);

await section("tabs", async () => {
  await b.fresh({ "profile.inventory": true, "profile.prices": false });
  await b.worker.evaluate(() => { globalThis.opened = []; chrome.tabs.create = async (o) => { opened.push(o.url); return { id: 1 }; }; });
  const look = { id: 5, name: "Studio outfit", playerAvatarType: "R15", bodyColor3s: colors(), scale: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, assets: Array.from({ length: 40 }, (_, i) => asset(i + 1, 8, "Hat", `Hat ${i}`)) };
  const page = await b.page("/users/42/profile#rx-outfit-5", profilePage(), profileRoutes([], { "https://avatar.roblox.com/v3/outfits/5/details": look }));
  const button = page.getByRole("button", { name: /^Open \d+ items/ }), opened = () => b.worker.evaluate(() => globalThis.opened);
  await button.waitFor(); const label = (await button.innerText()).trim();
  await capture(page, "profile-tabs");
  await button.click(); await asked(page).waitFor(); const question = await words(page, "[role=alertdialog]");
  await cancel(page); await pause(300);
  check((await opened()).length === 0 && question.includes("25"), "cancel opens no outfit tabs", question);
  await button.click(); await answerYes(page); await soon(async () => (await opened()).length > 0); await pause(300);
  const sent = await opened();
  check(sent.length === 25 && label.startsWith(`Open ${sent.length} items`), `40 assets: ${label} matches ${sent.length} requested tabs`);
});

const game = doc(`<div id="content"><div id="game-detail-meta-data" data-universe-id="77" data-place-id="555"></div><div id="game-details-play-button-container"><button id="play" type="button" onclick="window.plays=(window.plays||0)+1">Play</button></div></div>`);
const perGame = { ...avatarOff, "avatar.tools": true, "avatar.outfitPerGame": true }, start = { "https://avatar.roblox.com/v1/game-start-info*": { gameAvatarType: "PlayerChoice" } };
const plays = (page) => page.evaluate(() => window.plays ?? 0);
await section("game", async () => {
  await b.fresh(perGame, { "roxtra.gameOutfits@42": { 555: { default: 2002 } } }); // 2002 is what is worn already: a late answer would start the game
  const w = setups(), g = gate(), waiting = [], page = await b.page("/games/555/Demo", game, held(w.routes(start), /avatar\.roblox\.com/, g.shut, waiting));
  await pause(500); const at = await page.locator("#play").boundingBox();
  await page.click("#play"); await soon(() => waiting.length > 0);
  const card = page.locator("dialog").first(); await card.waitFor();
  await capture(page, "game");
  check(await fits(card), "outfit dialog fits 360px");
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  const prior = await plays(page);
  check(prior === 0, "a second Play cannot bypass a pending outfit check");
  await page.keyboard.press("Escape"); g.open(); await pause(800);
  check(await plays(page) === prior && w.sent.length === 0, "Escape cancels Play even when the late outfit matches", writes(w));
});
await section("switch", async () => {
  await b.fresh({ "inventory.unfavorite": true });
  const calls = [], fav = await b.page("/users/42/favorites", doc('<div id="content"><h1>me\'s Favorites</h1></div>'), roblox((p) => p.endsWith("/authenticated") ? { id: 99, name: "other", displayName: "other" } : { data: [{ id: 5, itemType: "Asset", name: "Headphones", price: 30, itemRestrictions: [], creatorName: "Roblox", itemCreatedUtc: "2020-01-01T00:00:00Z" }], nextPageCursor: null }, calls));
  await fav.getByRole("button", { name: "Browse favorites" }).click(); await fav.getByRole("button", { name: "Remove from favorites" }).first().click();
  await capture(fav, "favorites");
  const before = calls.length;
  await asked(fav).getByRole("button", { name: "Remove", exact: true }).click(); await soon(() => calls.length > before, 3000); await pause(500);
  check(!calls.some((c) => c.startsWith("DELETE") || /\/favorite(\?|$)/.test(c)), "changed viewer blocks unfavorite", calls);
  await fav.close();

  await b.fresh(perGame, { "roxtra.gameOutfits@42": { 555: { default: 2001 } } });
  const w = setups(), page = await b.page("/games/555/Demo", game, w.routes(start));
  await pause(500); await page.click("#play"); const wear = page.getByRole("button", { name: "Wear it and play" }); await wear.waitFor();
  await capture(page, "wear");
  w.me = 99; await wear.click(); await pause(1500);
  check(w.sent.length === 0, "changed viewer blocks wear", writes(w));
});
await section("rotation", async () => {
  await b.fresh({ ...avatarOff, "avatar.tools": true, "avatar.rotator": true }, { "roxtra.outfitRotator@42": { enabled: true, userId: 42, outfitIds: [2001, 2002], intervalMinutes: 5, lastRotatedAt: 1, lastOutfitId: null, lastOutfitName: null, lastResult: null, claim: null } });
  const w = setups(), g = gate(), waiting = [], page = await b.page("/home", doc('<div id="content"><h1>Home</h1></div>'), held(w.routes(), /\/outfits\/\d+\/details|\/v2\/avatar\/avatar/, g.shut, waiting));
  check(await soon(() => waiting.length > 0, 60_000), "a due rotation starts planning"); // a page has to be open for 20 seconds first
  await capture(page, "rotation");
  await b.set({ "avatar.rotator": false }); await pause(300); g.open(); await pause(1500);
  check(w.sent.length === 0 && !(await b.stored("roxtra.outfitRotator@42")).claim, "disabling rotation during planning releases the claim without sending wear", writes(w));
});

await section("inventory", async () => {
  await b.fresh();
  const g = gate(), calls = [], page = await b.page("/users/42/inventory", doc('<div id="content"><h1>me\'s Inventory</h1></div>'), roblox(async (p, q) => {
    if (p.endsWith("/authenticated")) return { id: 42, name: "me", displayName: "Me" };
    if (p.endsWith("/can-view-inventory")) return { canView: true };
    if (p.endsWith("/items/details")) return { data: [{ id: 5, itemType: "Asset", price: 120, itemRestrictions: ["Limited"], lowestResalePrice: 120 }] };
    if (!p.endsWith("/collectibles")) return { data: [] };
    const asc = q.includes("Asc"); if (!asc) await g.shut;
    return { data: [{ assetId: 5, userAssetId: 1, name: asc ? "Oldest hat" : "Newest hat", assetName: asc ? "Oldest hat" : "Newest hat", recentAveragePrice: 120 }], nextPageCursor: null };
  }, calls));
  const open = page.getByRole("button", { name: "Browse inventory" }); await open.click();
  await soon(() => calls.some((c) => c.includes("/collectibles")));
  const box = page.getByRole("dialog").first(), cards = box.locator(".card"); await box.waitFor();
  check(await soon(() => hasFocus(box), 2000), "focus enters the inventory");
  await box.getByLabel("Sort").click(); await page.getByRole("option", { name: /^Oldest/ }).click(); await pause(200); g.open();
  await cards.first().waitFor();
  await capture(page, "inventory");
  check((await cards.first().locator(".nm").innerText()).trim() === "Oldest hat" && await cards.count() === 1, "reversing the sort before page one arrives uses a new cursor", await cards.allInnerTexts());
  await box.getByRole("button", { name: "Hide on this device" }).click();
  check(await soon(async () => await cards.count() === 0), "archiving hides that item");
  await box.getByRole("checkbox", { name: "Show hidden items" }).click(); await box.getByRole("button", { name: "Unhide", exact: true }).click();
  const left = () => cards.evaluateAll((all) => all.map((c) => `${c.className}${c.closest("[data-rx-leaving]") ? " (leaving)" : ""}: ${c.innerText.replace(/\s+/g, " ")}`));
  check(await soon(() => box.locator(".card:not(.off)").filter({ has: page.getByRole("button", { name: "Hide on this device" }) }).first().isVisible()), "restore returns the card", await left());
  check(await soon(async () => await cards.count() === 1), "and it is there once, with nothing left of the old one", await left());
  await page.keyboard.press("Escape"); await box.waitFor({ state: "detached" });
  check(await soon(() => hasFocus(open), 2000), "Escape returns focus to inventory launcher");
});

// ── the ROXTRA tab on the avatar page ──
const narrow = () => avatarPage({ me: ME }).replaceAll("width:970px", "max-width:970px").replaceAll("width:600px", "max-width:600px");
await section("avatar", async () => {
  await b.fresh({ ...avatarOff, "avatar.tools": true, "avatar.multiEquip": true, "avatar.bodyAdvanced": true, "avatar.studio3d": true });
  const w = setups(), g = gate(), fx = makeAvatarFixture(), built = []; w.worn.assets = [];
  const page = await b.page("/my/avatar", narrow(), held({ ...w.routes(), "https://avatar.roblox.com/v1/avatar/render": (q) => { built.push(q.postDataJSON()); return { json: { state: "Completed", imageUrl: "https://t1.rbxcdn.com/model" } }; } }, /ItemSubType=8(&|$)/, g.shut));
  const files = { model: JSON.stringify(fx.manifest), [fx.manifest.obj]: fx.obj, [fx.manifest.mtl]: fx.mtl, ...fx.textures };
  await page.route("https://*.rbxcdn.com/*", (r) => { const f = files[new URL(r.request().url()).pathname.slice(1)]; return f ? r.fulfill({ headers: { "access-control-allow-origin": "*" }, body: f }) : r.fallback(); });
  const tab = page.locator("[data-rx=studio-tab]"), box = page.locator("#rx-av"), go = (name) => box.getByRole("tab", { name }).click(); await tab.click();
  const nothingYet = box.getByText("Nothing to roll yet"), ROLLER = "Outfit roller";
  await box.getByText(/look code/i).first().waitFor();
  await soon(async () => await page.locator("canvas[data-frames]").count() > 0, 20_000); await pause(500);
  await capture(page, "avatar");
  check(await page.locator("#rx-av canvas").count() === 1 && await page.locator("#rx-av canvas[data-frames]").isVisible() && built.length === 1, "only the visible avatar preview mounts", `${await page.locator("canvas").count()} canvases, ${built.length} built`);
  await step("the panel", async () => {
    await go(ROLLER); await nothingYet.waitFor();
    await capture(page, "roller");
    check(await box.getByRole("tab", { name: ROLLER }).getAttribute("aria-selected") === "true", "active avatar pane is announced");
    check(await box.evaluate((e) => e.getBoundingClientRect().left >= 0), "avatar panel fits 360px");
  });
  await step("a late category", async () => {
    // a kit select: the button says "Kind: Hat", an option says "Hat" and its group, and the list needs a moment to go away
    const kind = box.getByRole("button", { name: /^Kind/ }), lists = page.getByRole("listbox");
    const pick = async (name) => { await kind.click(); await lists.last().getByRole("option").filter({ has: page.getByText(name, { exact: true }) }).click(); await soon(async () => await lists.count() === 0, 3000); };
    await go("Owned items"); await pick("Hat"); await pick("Shirt"); await box.locator('[data-item="50"]').waitFor(); g.open(); await pause(500);
    await capture(page, "owned");
    check(/Shirt/.test(await kind.innerText()) && await box.locator('[data-item="13"]').count() === 0 && await box.locator('[data-item="50"]').isVisible(), "late category cannot change selection");
  });
  g.open(); // also when the step above stopped early
  await step("the roller", async () => {
    await go(ROLLER); const slots = box.locator("[data-slot]"), before = built.length; await slots.first().getByRole("button", { name: "Roll this" }).click();
    const apply = box.getByRole("button", { name: "Wear this look" }), owned = new Set(SHOP.map((a) => a.id));
    await soon(() => built.length > before); await apply.scrollIntoViewIfNeeded();
    await capture(page, "rolled");
    check(built.slice(before).some((x) => x.avatarDefinition.assets.some((a) => owned.has(a.id))), "single-slot roll updates preview", built.slice(before));
    check(await soon(() => apply.isEnabled(), 2000), "single-slot roll is actionable");
    await slots.first().getByRole("button", { name: "Lock", exact: true }).click();
    const names = () => slots.locator(".what > :first-child").allTextContents(), locked = (await names())[0], seen = [];
    for (let n = 0; n < 6; n++) { await box.getByRole("button", { name: /^Roll( again)?$/ }).click(); await pause(100); seen.push(await names()); } // six times: one roll could give the same item by chance
    check(locked !== "Not rolled yet" && seen.every((x) => x[0] === locked), "locked winner stays across rolls", [locked, seen]);
    check(seen.at(-1).length > 1 && !seen.at(-1).includes("Not rolled yet"), "and the other slots are rolled", seen.at(-1));
  });
  await box.getByRole("tab", { name: ROLLER }).focus(); await page.keyboard.press("Escape");
  check(await soon(async () => !await box.isVisible(), 2000) && await tab.isVisible() && w.sent.length === 0, "Escape closes avatar tools (the ROXTRA tab stays)");
});
await section("early", async () => {
  await b.fresh({ ...avatarOff, "avatar.tools": true, "avatar.multiEquip": true, "avatar.studio3d": false, "avatar.rotator": true, "avatar.outfitPerGame": true });
  const w = setups(), g = gate(), page = await b.page("/my/avatar", narrow(), held(w.routes(), /\/v2\/avatar\/avatar$/, g.shut)), box = page.locator("#rx-av");
  await page.locator("[data-rx=studio-tab]").click(); await box.getByRole("tab", { name: "Outfit roller" }).click(); g.open();
  check(await soon(() => box.getByText("Nothing to roll yet").isVisible()), "opening Roller while loading settles");
  await capture(page, "early");
  check(!w.reads.includes("outfits"), "hidden tabs do not fetch outfits", w.reads);
});

// ── the 3D view on the item's picture ──
const VIEW = "#rx-item-3d", picture = '<div class="item-details-thumbnail-container" style="position:relative;height:320px;background:#303238"></div>';
const look = { playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: colors(), assets: [] }, hat = { id: 5, itemType: "Asset", name: "Test", assetType: 8 };
await section("pending", async () => {
  await b.fresh({ "items.extras": false, "item.insights": false, "item3d.on": "click" });
  const g = gate(); let sent = 0;
  const page = await b.page("/catalog/5/Test", doc(`<div id="content">${picture}<div id="asset-resale-data-container" data-is-bundle="false" data-asset-type="8"></div></div>`), roblox(async (p) => {
    if (p.endsWith("/avatar/render")) { sent++; await g.shut; return { targetId: 0, state: "Pending" }; }
    return p.endsWith("/avatar") ? look : p.endsWith("/items/5/details") ? hat : { data: [] };
  }));
  await page.locator(`${VIEW} .open3d`).click();
  check(await soon(() => sent === 1) && await page.locator(`${VIEW} .stage`).count() === 1, "the 3D view waits for Roblox");
  await page.locator(`${VIEW} .bar button`, { hasText: "2D" }).click(); await pause(300);
  check(await page.locator(`${VIEW} .stage`).count() === 0, "close stops a pending render before the response arrives");
  g.open(); await pause(3000);
  check(sent === 1, "and the late response starts no further question", sent);
});
await section("item", async () => {
  await b.fresh({ "item.insights": false, "items.extras": false, "item.updatedSales": false, "item.assetTools": false, "item3d.enabled": true, "item3d.on": "click" });
  const page = await b.page("/catalog/5/Demo", doc(`<div id="content"><div id="item-details-container"><h1>Studio headphones</h1>${picture}</div></div>`), roblox((p) => p.endsWith("/items/5/details") ? hat : { data: [] }));
  const pill = page.locator(`${VIEW} .open3d`); await pill.click();
  await page.evaluate(() => document.querySelector(".item-details-thumbnail-container").insertAdjacentHTML("beforeend", '<button class="enable-three-dee" style="float:right">3D</button>'));
  await page.locator(`${VIEW} .bar button`, { hasText: "2D" }).click(); await pause(400);
  await capture(page, "native");
  check(await pill.isHidden() && await page.locator(".enable-three-dee").isVisible(), "late Roblox 3D wins after closing preview");
  await page.locator(".enable-three-dee").evaluate((e) => e.remove());
  check(await soon(() => pill.isVisible(), 2000), "fallback returns when Roblox removes 3D");
});

// ── the Marketplace: Roblox uses a card again for another item ──
const market = doc(`<div id="content"><div class="catalog-search-options-filters"><button>Sort</button></div><ul id="results" class="results-container" style="list-style:none;padding:0"><li class="cell" style="width:170px"><div class="catalog-item-container"><a class="item-card-link" href="https://www.roblox.com/catalog/5/Test"><div class="item-card-thumb-container" style="position:relative;height:180px;background:#303238"></div></a>
  <div class="item-card-caption"><div class="item-card-name" title="Headphones">Headphones</div></div></div></li></ul></div>`, { title: "Marketplace" });
await section("block", async () => {
  await b.fresh({ "items.extras": false, "catalog.ownedMarker": false, "catalog.leftCount": false, "discover.hide": true }, { "roxtra.hiddenGames@42": { items: {}, keywords: [], creators: [{ id: 11, type: "User" }] } });
  const page = await b.page("/catalog", market, roblox((p, q, r) => ({ data: p.endsWith("/items/details") ? r.postDataJSON().items.map((i) => ({ ...i, name: "Headphones", creatorType: "User", creatorTargetId: i.id === 5 ? 11 : 12 })) : [] })));
  const link = page.locator("#results a");
  check(await soon(async () => !await link.isVisible()), "a blocked creator's card is hidden");
  await link.evaluate((a) => { a.href = "https://www.roblox.com/catalog/6/New"; });
  check(await soon(() => link.isVisible()), "creator block clears on a recycled link");
  await capture(page, "unblocked");
});
await section("stock", async () => {
  await b.fresh({ "items.extras": false, "discover.hide": false });
  const calls = [], page = await b.page("/catalog", market, roblox((p, q, r) => ({ data: p.endsWith("/items/details") ? r.postDataJSON().items.map((i) => ({ ...i, name: "Headphones", owned: true, itemRestrictions: ["Collectible"], unitsAvailableForConsumption: 12, totalQuantity: 20 })) : [] }), calls));
  await page.locator(".rx-own").first().waitFor(); await page.locator(".rx-left").first().waitFor();
  await page.locator(".item-card-thumb-container").evaluate((e) => e.replaceWith(e.cloneNode(false))); await pause(500);
  await capture(page, "catalog");
  check(await page.locator(".rx-own").isVisible() && await page.locator(".rx-left").isVisible(), "replacing just the thumbnail restores both labels");
  check(calls.filter((c) => c.startsWith("POST") && c.includes("/catalog/items/details")).length === 1, "label repair reuses batch results", calls);
});

// ── the ROXTRA card ──
await section("copy", async () => {
  await b.fresh({ "items.extras": false, "item3d.enabled": false });
  const page = await b.page("/catalog/5/Test", doc('<div id="content"><div id="item-details-container"><h1>Item</h1></div><div id="asset-resale-data-container"></div></div>'),
    roblox((p) => p.endsWith("/items/5/details") ? { ...hat, itemRestrictions: ["Limited"], lowestResalePrice: 200 } : p.endsWith("/resale-data") ? { recentAveragePrice: 200, priceDataPoints: [{ date: "2026-12-15", value: 200 }], volumeDataPoints: [] } : { data: [] }));
  const copy = page.getByRole("button", { name: "Copy ID 5" }); await copy.waitFor();
  await inExtension(page, 'Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => { throw Error("denied"); } } }); document.execCommand = () => false; 1'); // both ways refused
  await copy.click();
  check(await soon(() => page.getByRole("button", { name: "Couldn't copy" }).isVisible(), 1400), "clipboard refusal is not reported as success");
  await capture(page, "copy");
});
await section("details", async () => {
  await b.fresh({ "items.wear": true, "item3d.enabled": false, "plus.tier": "10", "plus.showFor": "always" });
  const calls = [], page = await b.page("/catalog/5/Test", doc('<div id="content"><div id="item-details-container"><div class="item-details-name-row"><h1>Blue hat</h1></div><div id="item-details"><div class="clearfix item-info-row-container"><span class="row-label">Created</span> <span>Dec 5</span></div></div></div></div>'), roblox((p) => {
    if (p.endsWith("/authenticated")) return { id: 42, name: "me", displayName: "Me" };
    if (p.endsWith("/resale-data")) return { priceDataPoints: [], recentAveragePrice: 200 };
    if (p.includes("/v2/assets/")) return { AssetTypeId: 8, Name: "Blue hat", Sales: 420, Created: "2026-12-05", Updated: "2026-12-10", Creator: { CreatorType: "User", Id: 42, CreatorTargetId: 42 } };
    if (p.endsWith("/saved-versions")) return { data: [{ assetVersionNumber: 2, created: "2026-12-10" }], nextPageCursor: "another" };
    if (p.endsWith("/price-floor")) return { priceFloor: 70 };
    if (p.endsWith("/avatar-inventory")) return { avatarInventoryItems: [{ itemId: 5, acquisitionTime: "2023-04-05", lastEquipTime: "2026-12-03" }] };
    if (p.endsWith("/avatar-rules")) return { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 5 }] };
    if (p.endsWith("/avatar")) return look;
    if (p.endsWith("/bundles")) return { data: [{ id: 22, name: "Winter" }] };
    if (p.endsWith("/friends")) return { data: [{ id: 15, name: "Demo", displayName: "Demo" }] };
    if (p.endsWith("/is-owned")) return true;
    if (p.endsWith("/games")) return { data: [{ id: 55, rootPlaceId: 88, name: "Demo" }] };
    if (p.endsWith("/5/details")) return { ...hat, name: "Blue hat", owned: true, price: 100, lowestResalePrice: 100, itemRestrictions: ["Collectible"], offSaleDeadline: new Date(Date.now() + 172_800_000).toISOString(), saleLocation: { saleLocationType: "ExperiencesDevApiOnly", universeIds: [55] } };
    return { data: [] };
  }, calls));
  const card = page.locator("#rx-item"), wear = page.locator("#rx-item > [slot=wear]").getByRole("button", { name: "Wear", exact: true }); await wear.waitFor();
  check(!calls.some((x) => /friends|avatar-inventory|versions/.test(x)), "friends, inventory and versions wait for clicks", calls);
  await card.getByRole("button", { name: "When did I get it?" }).click(); await card.getByRole("button", { name: "Check friends" }).click();
  const versions = page.locator("#rx-item > [slot=file]").getByRole("button", { name: "Versions" }), more = page.locator("#rx-item > [slot=file]").getByRole("button", { name: "Load more" });
  await versions.click(); await card.getByText("v2", { exact: true }).waitFor(); await more.waitFor();
  await card.getByText(/Owned since/).waitFor(); await card.getByText(/friend owns/).waitFor(); await card.getByText("Winter").waitFor(); await pause(400); // a fact that fades over is there twice for a moment
  await capture(page, "details");
  const details = await words(page);
  check(details.split("R$ 100").length === 2, "one price on an owned limited", details);
  for (const word of ["Updated", "Sales", "Price floor", "Owned since", "Last equipped", "Price (you own this)", "Leaves sale in", "Winter", "Also sold", "friend owns", "190", "Recently viewed"]) check(details.includes(word), word, details);
  await versions.click();
  check(await soon(async () => !await more.isVisible(), 2000), "collapsed versions hide pagination");
  await capture(page, "collapsed");
  await wear.click(); await asked(page).waitFor(); await pause(300);
  await capture(page, "wear-item");
  check(await fits(asked(page)), "Wear confirmation fits 360px");
  await cancel(page); await pause(300);
  check(!calls.some((x) => x.includes("/set-")), "cancel Wear sends no write");
});
await section("watch", async () => {
  await b.fresh({ "notify.items": true });
  const page = await b.page("/catalog/5/Demo", doc('<div id="content"><h1>Headphones</h1></div>'), roblox((p) => p.endsWith("/items/5/details") ? hat : { data: [] }));
  await pause(800); await b.set({ "notify.items": false }); await pause(200);
  await page.evaluate(() => document.querySelector("#content").insertAdjacentHTML("beforeend", '<div id="item-details-container"></div>'));
  await page.locator("#rx-item").waitFor({ state: "attached" }); await pause(800); // the card came, so Watch had its chance
  await capture(page, "watch");
  check(await page.locator("#rx-item > [slot=watch]").count() === 0 && await page.getByRole("switch", { name: "Watch this item" }).count() === 0, "disabling item alerts while waiting for the native anchor removes Watch");
});
await section("target", async () => {
  await b.fresh({ "notify.items": true }, { "rx.nt.items@42": [{ id: 5, type: "Bundle", name: "Blue", target: 10, added: 1 }] });
  const page = await b.page("/bundles/5/Blue", doc('<div id="content"><div id="item-details-container"><h1>Blue</h1></div></div>', { title: "Blue" }), roblox((p) => p.endsWith("/items/5/details") ? { id: 5, itemType: "Bundle", bundleType: 1, name: "Blue" } : { data: [] }));
  const target = page.getByLabel("Alert at or below (R$)"), on = page.getByRole("switch", { name: "Watch this item" }), saved = async () => (await b.stored("rx.nt.items@42"))[0];
  await target.fill("-1"); await page.keyboard.press("Enter"); await pause(500);
  await capture(page, "target");
  check((await saved()).target === 10, "invalid target cannot change a watch to any drop", await saved());
  await target.fill("42"); await page.keyboard.press("Enter");
  check(await soon(async () => (await saved()).target === 42, 3000), "valid whole price stays scoped", await saved());
  await on.click(); await soon(async () => !await saved(), 3000); await on.click();
  check(await soon(async () => { const s = await saved(); return s?.target === null && s.type === "Bundle" && s.id === 5; }, 3000), "unwatch and watch use the scoped bundle", await saved());
});

for (const e of b.errors) check(false, `page error: ${e}`);
await b.close();
console.log(failed.length ? `\nSOME FAILED (${failed.length}): ${failed.join(" | ")}` : "\nALL PASS");
process.exit(failed.length ? 1 : 0);
