// BTRoblox-style extras: the item page's own rows, File row and Explorer (items), badge stats (games), ticks, stock and Hide owned (catalog-buying),
// player counts and the game link on Home (home-friends), the exact balance (trades-money), and the right-click menu (foundation, profile).
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-btrextras.mjs   (SHOTS=<dir> for screenshots)
// Phase A: live roblox.com, logged out (public APIs only): item Updated row + File row + Explorer/Content window + Download,
//          bundle page untouched, compact badge stats, settings off, catalog without ticks.
// Phase B: logged-in parts MOCKED: injected <meta name="user-data">, stubbed is-owned / versions / Home APIs, a stand-in Home page.
import { live, shows, signIn, soon } from "./items/old.mjs";
import { addCss, launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist-test", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-btr-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 }, acceptDownloads: true, locale: "en-US",
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const { check, step, part, go, results } = live(ctx), errs = [];
// not Roblox's own errors. When its answers are lost, its scripts end promises with nothing: "undefined", no stack, and only sometimes a place. The same ones come without ROXTRA
ctx.on("weberror", (w) => { const e = w.error(), at = w.location().url; if (!/rbxcdn\.com/.test(`${at} ${e.stack}`) && (at || e.message !== "undefined")) errs.push(`${e.message} (${at || "no place"})`); });
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "content-type": "application/json" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (p) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); self.__rxPing?.(["roxtra.settings"]); }, p); // a real save messages the worker
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
// The File row in the ROXTRA card; Playwright sees inside the open roots of a --test build. Our buttons take real presses only.
const FILE = "#rx-item > [slot=file]", fileButton = (pg, name) => pg.locator(FILE).getByRole("button", { name, exact: true });
/** Roblox's login dialog covers the page under the made-up user-data. */
const clear = (pg) => pg.evaluate(() => document.querySelectorAll(".foundation-web-dialog-overlay").forEach((e) => e.remove()));
const press = async (pg, at) => { await clear(pg); await at.click(); };
/** The cards of the catalog: their item, whether they are to be seen, and our marks on them. */
const cards = (pg) => pg.locator(".catalog-item-container").evaluateAll((all) => all.map((c) => ({ id: Number(/\/(?:catalog|bundles)\/(\d+)/.exec(c.querySelector("a[href]")?.href ?? "")?.[1]), shown: c.offsetParent !== null, own: !!c.querySelector(".rx-own"), left: c.querySelector(".rx-left")?.textContent.trim() ?? null })));
// ── Phase A: live, logged out ──
await part("an item's own rows, its file and the Explorer", async (page) => {
  await go(page, "/catalog/1028606/Red-Baseball-Cap");
  await shows(page, fileButton(page, "Download")); await page.waitForSelector('[data-rx-row="updated"]', { timeout: 15000 });
  const rows = await page.$$eval("#item-details .item-info-row-container", (rs) => rs.map((r) => (r.dataset.rxRow ? "rx:" + r.dataset.rxRow : r.querySelector(".row-label")?.textContent.trim())));
  check("Updated row sits right after Roblox's Created row; the File row is in the ROXTRA block, not in this list", rows.indexOf("rx:updated") === rows.indexOf("Created") + 1 && !rows.includes("rx:files"), JSON.stringify(rows));
  const upd = await page.$eval('[data-rx-row="updated"]', (r) => ({ t: r.innerText.replace(/\s+/g, " "), title: r.lastElementChild.title, cls: r.className }));
  check("Updated shows Nov 16, 2016 with an exact-time tooltip, in Roblox's row classes", /Updated Nov 16, 2016/.test(upd.t) && /2016/.test(upd.title) && /item-info-row-container/.test(upd.cls), JSON.stringify(upd));
  check("no Sales row when Roblox reports 0 sales", (await page.locator('[data-rx-row="sales"]').count()) === 0);
  const btns = (await page.locator(FILE).getByRole("button").allInnerTexts()).map((t) => t.trim());
  check("File row on a hat: Download, Texture, Mesh, Content, Explorer (no Versions logged out)", JSON.stringify(btns) === JSON.stringify(["Download", "Texture", "Mesh", "Content", "Explorer"]), JSON.stringify(btns));
  const createdTitle = await page.$eval("#item-details .item-info-row-container:not([data-rx-row])", () => [...document.querySelectorAll("#item-details .item-info-row-container")].find((r) => r.querySelector(".row-label")?.textContent.trim() === "Created")?.querySelector(".row-label + *")?.title ?? "");
  check("Roblox's Created value gets the exact time as a tooltip (text unchanged)", /2007/.test(createdTitle), createdTitle);
  // overlap: the File row stays inside the ROXTRA block (full width, under the price chart) and does not cover the next row
  const geo = await page.locator("#rx-item").evaluate((card) => { const rows = [...card.shadowRoot.querySelectorAll("section > div")].filter((d) => d.checkVisibility()), i = rows.findIndex((d) => d.querySelector("slot[name=file]")), f = rows[i].getBoundingClientRect(), n = rows[i + 1]?.getBoundingClientRect(), s = card.getBoundingClientRect(); return { inside: f.left >= s.left - 1 && f.right <= s.right + 1, noOverlap: !n || n.top >= f.bottom - 1 }; });
  check("File row inside the ROXTRA block, nothing overlapping", geo.inside && geo.noOverlap, JSON.stringify(geo));
  await page.locator('[data-rx-row="updated"]').evaluate((e) => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(600);
  await page.locator("#item-details").screenshot({ path: path.join(OUT, "btr-item-rows.png") });

  await step("Download", async () => {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), fileButton(page, "Download").click()]);
  check("Download saves Red Baseball Cap.rbxmx (XML file)", dl.suggestedFilename() === "Red Baseball Cap.rbxmx", dl.suggestedFilename());
  const dpath = await dl.path(); const head = fs.readFileSync(dpath).subarray(0, 8).toString();
  check("downloaded bytes are the model file", head === "<roblox ", head);
  });
  await step("Explorer", async () => {
  await fileButton(page, "Explorer").click();
  const box = page.locator("dialog").filter({ has: page.getByRole("tab", { name: "Explorer" }) }), node = box.getByRole("treeitem"); await node.first().waitFor({ timeout: 20000 });
  const tree = await node.locator("b").allTextContents();
  check("Explorer tree: RedBaseballCap > Handle > Mesh, HatAttachment", tree[0] === "RedBaseballCap" && tree.includes("Handle") && tree.includes("Mesh") && tree.includes("HatAttachment"), JSON.stringify(tree));
  await node.filter({ hasText: "Mesh" }).click(); await box.getByRole("link", { name: "Asset 1028604" }).waitFor({ timeout: 5000 }).catch(() => {});
  const props = (await box.locator("dl").innerText()).replace(/\s+/g, " ");
  check("selecting Mesh shows MeshId / TextureId as asset links", /MeshId Asset 1028604/.test(props) && /TextureId Asset 1028605/.test(props) && await box.locator("dl a").count() === 2, props);
  const foot = (await box.locator(".foot").innerText()).replace(/\s+/g, " ");
  check("footer: 4 instances, XML file", /4 instances · XML file/.test(foot), foot);
  await page.waitForTimeout(400); await box.screenshot({ path: path.join(OUT, "btr-explorer.png") });
  await box.getByRole("tab", { name: "Content" }).click(); await box.locator(".asset").first().waitFor({ timeout: 5000 });
  check("Content tab lists the mesh and the texture", (await box.locator(".asset").count()) === 2);
  await page.waitForTimeout(1200); await box.screenshot({ path: path.join(OUT, "btr-content.png") });
  // centred in the visible area: the window minus the strip of Roblox's scrollbar. clientWidth still counts that strip when it is only kept free, so
  // the browser is asked where a fixed element may go. `.k-wn` is the window itself, the dialog element around it fills the area
  const modalGeo = await box.locator(".k-wn").evaluate((e) => { const probe = document.createElement("div"); probe.style.cssText = "position:fixed;inset:0;visibility:hidden"; document.documentElement.append(probe); const a = probe.getBoundingClientRect(), r = e.getBoundingClientRect(); probe.remove(); return { cx: r.left + r.width / 2, left: a.left, right: a.right, w: innerWidth, client: document.documentElement.clientWidth, top: r.top, bottom: r.bottom, h: innerHeight }; });
  check("window centred and fully on screen", modalGeo.left === 0 && modalGeo.w - modalGeo.right <= 20 && Math.abs(modalGeo.cx - modalGeo.right / 2) <= 2 && modalGeo.top >= 0 && modalGeo.bottom <= modalGeo.h, JSON.stringify(modalGeo));
  await page.keyboard.press("Escape");
  await box.waitFor({ state: "detached", timeout: 3000 });
  check("Escape closes the window", true);
  });
});
await part("a bundle", async (page) => {
  await go(page, "/bundles/192/Korblox-Deathspeaker");
  await page.waitForSelector("#item-details .item-info-row-container", { timeout: 25000 });
  await page.waitForTimeout(3500);
  check("bundle page: no Updated / Sales / File rows", (await page.locator("#item-details :is([data-rx-row=updated],[data-rx-row=sales]), #rx-item > [slot=file]").count()) === 0);

});
await part("badge stats", async (page) => {
  await go(page, "/games/920587237/Adopt-Me");
  await page.waitForTimeout(5000);
  // the list is read when it comes near the screen, so go to it as a person would
  const there = page.locator(".game-badges-list .badge-row").first(), found = () => page.evaluate(() => JSON.stringify({ lists: document.querySelectorAll(".game-badges-list").length, rows: document.querySelectorAll(".badge-row").length, rowsInList: document.querySelectorAll(".game-badges-list .badge-row").length, stats: [...document.querySelectorAll(".badge-stats-info")].slice(0, 4).map((e) => [e.textContent, e.title, e.checkVisibility()]), y: scrollY, h: document.documentElement.scrollHeight }));
  await page.evaluate(() => window.scrollTo(0, 3000));
  try { await there.waitFor({ state: "attached", timeout: 25000 }); await there.scrollIntoViewIfNeeded(); await page.waitForSelector(".badge-stats-info[title]", { timeout: 15000 }); }
  catch (e) { console.log("   badges on", page.url(), await found().catch(() => "page gone")); throw e; }
  const stats = await page.$$eval(".badge-row", (rs) => rs.slice(0, 3).map((r) => [...r.querySelectorAll(".badge-stats-info")].map((e) => [e.textContent, e.title])));
  const rare = stats.map((s) => s[0]);
  check("rarity shows only the percent, the word moves to the tooltip", rare.every(([t, ti]) => /^\d+(\.\d+)?%$/.test(t) && /\(\d/.test(ti)), JSON.stringify(rare));
  check("big award counts get separators", stats.some((s) => s.some(([t]) => /^\d{1,3}(,\d{3})+$/.test(t))), JSON.stringify(stats));
  await page.locator(".badge-row").first().screenshot({ path: path.join(OUT, "btr-badges.png") });

});
await part("the catalog, logged out", async (page) => {
  await go(page, "/catalog?Category=11&Subcategory=19");
  await page.waitForSelector(".catalog-item-container", { timeout: 25000 }); await page.waitForTimeout(3000);
  check("catalog logged out: no owned ticks", (await page.locator(".rx-own").count()) === 0);

});
await part("switched off", async (page) => {
  await setSettings({ "item.assetTools": false, "item.updatedSales": false, "games.compactBadges": false });
  await go(page, "/catalog/1028606/Red-Baseball-Cap");
  await page.waitForSelector("#item-details .item-info-row-container", { timeout: 25000 }); await page.waitForTimeout(3500);
  check("settings off: no Updated / Sales / File rows on the item page", (await page.locator("#item-details :is([data-rx-row=updated],[data-rx-row=sales]), #rx-item > [slot=file]").count()) === 0);
});
await setSettings({ "item.assetTools": true, "item.updatedSales": true, "games.compactBadges": true });

// ── Phase B: signed in, what needs it is mocked ──
async function signedIn(pb) {
  await signIn(pb);
  await pb.route("https://users.roblox.com/v1/users/authenticated", (r) => json(r, { id: 10, name: "me", displayName: "Me" }));
}
await part("owned, stock and Hide owned on the catalog", async (pb) => {
  await signedIn(pb); await sw.evaluate(() => chrome.storage.local.remove("roxtra.catalog.hideOwned"));
  const owned = [], askedIds = []; let isOwnedCalls = 0;
  await pb.route(/inventory\.roblox\.com\/v1\/users\/10\/items\/(Asset|Bundle)\/(\d+)\/is-owned/, (r) => {
    isOwnedCalls++; const id = Number(/\/(\d+)\/is-owned/.exec(r.request().url())[1]); askedIds.push(id); const v = id % 2 === 0; if (v) owned.push(id); return json(r, v);
  });
  // the list of up to 120 cards usually says what you own. Only when Roblox leaves that out, as here, is each card asked about
  const LIST = "https://catalog.roblox.com/v1/catalog/items/details";
  await pb.route(LIST, (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: cors }) : json(r, { data: (r.request().postDataJSON()?.items ?? []).map((i) => ({ id: i.id, itemType: i.itemType })) }));
  const tidy = () => pb.evaluate(addCss, "#header,#navigation-container,#left-navigation-container,.left-nav,.foundation-web-dialog-overlay{visibility:hidden!important}"); // Roblox's login dialog and the stand-in sidebar cover the cards and Hide owned
  // the catalog is Roblox's live page, and now and then it never answers: ask once more
  const again = (load) => load().catch((e) => { if (e.name !== "TimeoutError") throw e; console.log("  (no answer from Roblox, asked again)"); return load(); });
  await step("owned ticks", async () => {
  await again(() => go(pb, "/catalog?Category=11&Subcategory=19"));
  await clear(pb);
  await pb.waitForSelector(".rx-own", { timeout: 25000 }).catch(() => {});
  await pb.waitForTimeout(2500);
  const marked = (await cards(pb)).filter((c) => c.own).map((c) => c.id);
  check("owned tick on cards Roblox says you own (even ids in this mock), never on others", marked.length > 0 && marked.every((id) => id % 2 === 0) && owned.every((id) => marked.includes(id)), `${marked.length} marked, ${owned.length} owned`);
  check("is-owned only for cards near the screen, within the 60 per page budget", isOwnedCalls > 0 && isOwnedCalls <= 60, String(isOwnedCalls));
  const badge = await pb.locator(".rx-own").first().evaluate((o) => { const r = o.getBoundingClientRect(), t = (o.closest(".item-card-thumb-container") ?? o.parentElement).getBoundingClientRect(); return { inside: r.left >= t.left && r.right <= t.right && r.top >= t.top, right: r.left + r.width / 2 > t.left + t.width / 2, text: o.textContent.trim() }; });
  check("tick sits inside the thumbnail's top-right corner", badge.inside && badge.right && badge.text === "Owned", JSON.stringify(badge));
  await tidy();
  await pb.locator(".catalog-item-container:has(.rx-own)").first().screenshot({ path: path.join(OUT, "btr-owned-card.png") });
  });
  await step("after a reload", async () => {
  const before = [...askedIds];
  await again(() => pb.reload({ waitUntil: "domcontentloaded" }));
  await pb.waitForSelector(".rx-own", { timeout: 25000 }).catch(() => {});
  await pb.waitForTimeout(2000);
  // Roblox may list other items now, and the one that was being asked at the reload has no answer yet
  const twice = askedIds.slice(before.length).filter((id) => before.includes(id));
  check("reload: answers come from the tab cache (no new is-owned calls for the same cards)", before.length > 1 && twice.length <= 1 && (await pb.locator(".rx-own").count()) > 0, `${twice.length} of ${before.length} asked again`);
  });
  await step("stock and Hide owned", async () => {
  // "12 left" and "Hide owned": the mocked batch answers owned (even ids) and a stock for limited items (ids divisible by 4)
  await pb.route("https://catalog.roblox.com/v1/catalog/items/details", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    const items = JSON.parse(r.request().postData() ?? "{}").items ?? [];
    return json(r, { data: items.map((i) => ({ id: i.id, itemType: i.itemType, owned: i.id % 2 === 0, ...(i.id % 4 === 0 ? { itemRestrictions: ["Collectible"], unitsAvailableForConsumption: 12, totalQuantity: 500 } : {}) })) });
  });
  await again(() => pb.reload({ waitUntil: "domcontentloaded" }));
  await pb.waitForSelector(".rx-left", { timeout: 25000 }).catch(() => {});
  const lefts = (await cards(pb)).filter((c) => c.left !== null).map((c) => [c.id, c.left]);
  check('"12 left" only on limited cards that report a stock', lefts.length > 0 && lefts.every(([id, t]) => id % 4 === 0 && t === "12 left"), JSON.stringify(lefts.slice(0, 3)));
  await pb.locator("#rx-hide-owned").waitFor({ timeout: 10000 }).catch(() => {}); // it waits for Roblox's filter row
  check("Hide owned switch sits above the results, off until pressed", (await pb.locator("#rx-hide-owned").count()) === 1 && (await pb.locator("#rx-hide-owned").getAttribute("aria-pressed")) === "false");
  const ticked = async () => (await cards(pb)).filter((c) => c.shown && c.own).length, shownBefore = await ticked(), hide = pb.locator("#rx-hide-owned");
  await tidy(); await press(pb, hide);
  await soon(async () => await ticked() === 0, 5000); const shownAfter = await ticked(); // they fade out
  check("pressing Hide owned hides every card with the Owned tick, others stay", shownBefore > 0 && shownAfter === 0 && (await cards(pb)).some((c) => c.shown), `${shownBefore} -> ${shownAfter}`);
  await again(() => pb.reload({ waitUntil: "domcontentloaded" }));
  await pb.waitForSelector("#rx-hide-owned", { timeout: 25000 });
  check("the choice is remembered after a reload", (await pb.locator("#rx-hide-owned").getAttribute("aria-pressed")) === "true");
  // after a reload the ticks come back a moment later (the answers are asked again, they are hidden while the switch is on): wait for them, then press
  await pb.waitForSelector(".rx-own", { state: "attached", timeout: 25000 });
  await tidy(); await press(pb, hide);
  check("pressing again shows them again", await soon(async () => await ticked() > 0, 5000) && (await pb.locator("#rx-hide-owned").getAttribute("aria-pressed")) === "false");
  });
});
await part("versions of your own item", async (pb) => {
  await signedIn(pb);
  let verCalls = 0;
  await pb.route(/economy\.roblox\.com\/v2\/assets\/1028606\/details/, (r) => json(r, { TargetId: 1028606, AssetId: 1028606, Name: "Red Baseball Cap", AssetTypeId: 8, Sales: 0, Created: "2007-05-30T07:25:25Z", Updated: "2016-11-16T20:10:01Z", Creator: { Id: 10, Name: "me", CreatorType: "User", CreatorTargetId: 10 } }));
  await pb.route(/develop\.roblox\.com\/v1\/assets\/1028606\/saved-versions/, (r) => { verCalls++; return json(r, { data: [{ assetVersionNumber: 1, created: "2007-05-30T07:25:25Z" }, { assetVersionNumber: 2, created: "2016-11-16T20:10:01Z", isPublished: true }], nextPageCursor: null }); });
  await go(pb, "/catalog/1028606/Red-Baseball-Cap");
  await shows(pb, fileButton(pb, "Download")); await pb.locator(FILE).scrollIntoViewIfNeeded(); // whose item it is, is asked when the row is on screen
  await shows(pb, fileButton(pb, "Versions"));
  check("Versions button only on your own item, nothing loaded before the click", verCalls === 0);
  const list = pb.locator(`${FILE} .vers`), saves = pb.locator(FILE).getByRole("button", { name: /^Download version \d+$/ });
  await press(pb, fileButton(pb, "Versions"));
  await list.locator("li b").first().waitFor({ timeout: 10000 });
  const vers = await list.locator("li b").allTextContents();
  check("versions listed newest first with a Download button each", JSON.stringify(vers) === '["v2","v1"]' && (await saves.count()) === 2, JSON.stringify(vers));
  check("no Load more without a next page", !(await fileButton(pb, "Load more").isVisible()));
  await pb.locator(FILE).screenshot({ path: path.join(OUT, "btr-versions.png") });
  await press(pb, fileButton(pb, "Versions"));
  await soon(async () => !(await list.isVisible()), 2000);
  check("Versions button toggles the list shut again (no second request)", !(await list.isVisible()) && verCalls === 1, `visible=${await list.isVisible()} calls=${verCalls}`);

});
// a stand-in Home page: player counts, presence link, exact Robux tooltip
const tile = (u, p, name, players) => `<div id="collection-carousel-item"><div class="height-full"><div class="sdui-game-tile"><a class="sdui-game-tile-primary" href="https://www.roblox.com/games/${p}/${name}?placeId=${p}&amp;universeId=${u}"><div data-testid="sdui-tile-image-container" style="width:150px;height:150px;background:#ccc;border-radius:8px"></div><div data-sdui-text="true" class="text-title-medium">${name}</div></a><div class="sdui-game-tile-footer-row"><div class="sdui-game-tile-footer" style="display:flex;gap:8px"><div data-testid="tile-footer-left"><span data-sdui-text="true">90%</span></div>${players ? `<div data-testid="tile-footer-right"><span data-sdui-text="true">${players}</span></div>` : ""}</div></div></div></div></div>`;
const HOME = `<!doctype html><html><head><meta charset="utf-8"><title>Home (mock)</title><meta name="user-data" data-userid="10"></head><body class="rbx-body light-theme" style="font:14px Arial;margin:0">
<div id="header"><span id="navbar-robux"><span id="nav-robux-amount">12K+</span></span></div>
<div id="HomeContainer"><div><div class="game-home-page-container">
<div class="friend-carousel-container"><div class="react-friends-carousel-container"><div class="friends-carousel-container"><div class="friends-carousel-list-container-not-full" style="display:flex;gap:12px">
<div><div class="friends-carousel-tile" style="width:110px"><div><button id="friend-tile-button" class="options-dropdown" type="button"><div class="flex flex-col"><div class="avatar avatar-card-fullbody"><a class="avatar-card-link" href="https://www.roblox.com/users/101/profile"><span class="thumbnail-2d-container avatar-card-image"></span></a></div><a data-testid="friends-carousel-tile-labels" href="https://www.roblox.com/users/101/profile"><div class="text-title-small"><span class="text-truncate-end">Zed</span></div></a></div></button></div></div></div>
</div></div></div></div>
<h2>Recommended</h2><div style="display:flex;gap:12px">${tile(77, 700, "NoCount", "")}${tile(88, 800, "HasCount", "5K")}</div>
</div></div></div></body></html>`;
await part("Home", async (pb) => {
  await signedIn(pb);
  await setSettings({ "money.mode": "off", "streamer.preset": "off" });
  let gamesCalls = [], currencyCalls = 0;
  await pb.route("https://www.roblox.com/home*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME }));
  await pb.route("https://www.roblox.com/games/10*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>game 10</title><p>game page</p>" }));
  await pb.route(/friends\.roblox\.com\/v1\/users\/10\/friends$/, (r) => json(r, { data: [{ id: 101, name: "zed", displayName: "Zed" }] }));
  await pb.route(/presence\.roblox\.com\/v1\/presence\/users$/, (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: cors }) : json(r, { userPresences: [{ userId: 101, userPresenceType: 2, lastLocation: "Adopt Me!", placeId: 11, rootPlaceId: 10, universeId: 99, gameId: null }] }));
  await pb.route(/games\.roblox\.com\/v1\/games\?universeIds=/, (r) => { gamesCalls.push(new URL(r.request().url()).searchParams.get("universeIds")); return json(r, { data: [{ id: 77, playing: 4213 }, { id: 88, playing: 5000 }] }); });
  await pb.route(/economy\.roblox\.com\/v1\/users\/10\/currency/, (r) => { currencyCalls++; return json(r, { robux: 12345 }); });
  // the tooltip part first with Roblox's own rounded balance (precision "default"); the precise top-bar balance is checked below
  await setSettings({ "ui.robuxPrecision": "default" }); await new Promise((r) => setTimeout(r, 400)); // let the write land before the page reads it
  await go(pb, "/home");
  const tip = pb.getByRole("tooltip"), tipText = async () => (await tip.count()) === 1 ? (await tip.innerText()).replace(/\s+/g, " ").trim() : "";
  await step("player counts", async () => {
  await pb.waitForSelector(".rx-pc", { timeout: 20000 });
  const pcs = await pb.$$eval(".sdui-game-tile", (ts) => ts.map((t) => ((c) => c && `${c.textContent}|${c.title}`)(t.querySelector(".rx-pc"))));
  check("player count added only to the tile that had none (4.2K, in words on hover)", pcs[0] === "4.2K|4,213 playing now" && pcs[1] === null, JSON.stringify(pcs));
  check("one batched games request for the tile without a count (the other call is the paid-price lookup of buyhelpers)", gamesCalls.filter((c) => c === "77").length === 1, JSON.stringify(gamesCalls));
  await pb.locator(".sdui-game-tile").first().screenshot({ path: path.join(OUT, "btr-home-count.png") });
  });
  await step("the exact balance", async () => {
  check("exact Robux: nothing requested before a hover", currencyCalls === 0);
  await pb.hover("#nav-robux-amount");
  await tip.waitFor({ timeout: 8000 }).catch(() => {}); await soon(async () => /12,345/.test(await tipText()), 5000);
  const balTip = await tipText();
  check("hovering the balance shows the exact Robux in the one ROXTRA tip (money mode off: no money line)", /^R\$ 12,345\.?$/.test(balTip) && currencyCalls === 1, balTip);
  });
  await step("the precise balance", async () => {
  // with the precise balance on, Roblox's rounded text is hidden behind #rx-navbal: the hover tip must still work there
  await setSettings({ "ui.robuxPrecision": "2" });
  await pb.mouse.move(0, 400);
  await pb.reload({ waitUntil: "domcontentloaded" });
  await pb.waitForSelector("#rx-navbal", { timeout: 15000 }).catch(() => {});
  const precise = await pb.$eval("#rx-navbal", (e) => e.textContent).catch(() => "");
  await pb.hover("#rx-navbal").catch(() => {});
  await tip.waitFor({ timeout: 8000 }).catch(() => {}); await soon(async () => /12,345/.test(await tipText()), 5000);
  const tip2 = await tipText();
  check("precise top-bar balance shown, and hovering it still gives the exact Robux tip", /^12[.,]3/.test(precise) && /^R\$ 12,345\.?$/.test(tip2), `${precise} / ${tip2}`);
  });
  await setSettings({ "ui.robuxPrecision": "default" }); await new Promise((r) => setTimeout(r, 400)); await pb.mouse.move(0, 400);
  await pb.reload({ waitUntil: "domcontentloaded" }); // the rest of this part hovers Roblox's own balance text
  await step("what it is worth", async () => {
  await setSettings({ "money.mode": "buy", "money.currency": "USD" });
  await pb.mouse.move(5, 300); await pb.waitForTimeout(300); await pb.hover("#nav-robux-amount");
  await soon(async () => /R\$ 12,345/.test(await tipText()) && /\$154\.31/.test(await tipText()), 8000);
  const balTip2 = await tipText();
  check("money mode on: the same tip adds the money line under the exact number (12,345 x $0.0125 = $154.31)", /R\$ 12,345/.test(balTip2) && /\$154\.31/.test(balTip2) && (await tip.count()) === 1, balTip2);
  await pb.mouse.move(5, 300); await tip.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  });
  await step("streamer mode", async () => {
  await setSettings({ "streamer.preset": "streaming" }); await pb.waitForTimeout(600); // the real switch
  await pb.hover("#navbar-robux", { force: true }); await pb.waitForTimeout(1200);
  check("streamer mode hides the balance tip", !/12,345|154\.31/.test(await tipText()) && (await tip.count()) === 0, await tipText());
  });
  await setSettings({ "streamer.preset": "off", "money.mode": "off" }); await pb.mouse.move(5, 300);
  await step("a friend in a game", async () => {
  const glink = pb.locator(".friends-carousel-tile").getByText(/Adopt Me!/).last(); await glink.waitFor({ timeout: 15000 });
  const gl = await glink.evaluate((e) => { const a = e.closest("a[href*='/games/'], [data-href]"); return { t: e.textContent, href: a?.dataset.href ?? a?.href }; });
  check("friend in a game: status text links to the root place page", gl.href === "https://www.roblox.com/games/10" && /Adopt Me/.test(gl.t), JSON.stringify(gl));
  await pb.locator(".friends-carousel-tile").first().screenshot({ path: path.join(OUT, "btr-home-presence.png") });
  await Promise.all([pb.waitForURL(/\/games\/10/, { timeout: 8000 }), glink.click()]);
  check("clicking it opens the game page (no join)", /\/games\/10$/.test(pb.url()), pb.url());
  });
});
await part("the right-click menu", async (pb) => {
  await signedIn(pb); await pb.route("https://www.roblox.com/home*", (r) => r.fulfill({ status: 200, contentType: "text/html", body: HOME }));
  // right-click menu: the items exist (contextMenus.update fails for unknown ids) and the copy path works
  const menuOk = await sw.evaluate(async () => { try { await chrome.contextMenus.update("rx-copy-id", {}); await chrome.contextMenus.update("rx-copy-page-id", {}); await chrome.contextMenus.update("rx-copy-universe", {}); await chrome.contextMenus.update("rx-copy-page-universe", {}); return true; } catch { return false; } });
  check("right-click items registered", menuOk);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
  await go(pb, "/home");
  await pb.waitForTimeout(1500);
  await pb.bringToFront(); await pb.click("body");
  // what Chrome tells the worker when somebody picks a line of the menu over a link to that page
  const pick = (id) => sw.evaluate(async (menuItemId) => { const [t] = await chrome.tabs.query({ url: "https://www.roblox.com/home*" }); chrome.contextMenus.onClicked.dispatch({ menuItemId, linkUrl: "https://www.roblox.com/games/920587237/Adopt-Me", pageUrl: t.url, editable: false }, t); }, id);
  await pick("rx-copy-id");
  const note = pb.getByText(/ID copied: \d+/).last(); await note.waitFor({ timeout: 5000 });
  const toast = await note.textContent();
  const clip = await pb.evaluate(() => navigator.clipboard.readText()).catch(() => "");
  check("copy message: clipboard holds the id and a toast confirms", clip === "920587237" && /ID copied: 920587237/.test(toast), `${clip} | ${toast}`);
  // Copy universe ID: the message carries a place id; one lookup, then the universe id is copied
  await pb.route(/apis\.roblox\.com\/universes\/v1\/places\/920587237\/universe/, (r) => json(r, { universeId: 383310974 }));
  await pick("rx-copy-universe");
  const said = await pb.getByText("Universe ID copied: 383310974").first().waitFor({ timeout: 5000 }).then(() => true, () => false);
  const uclip = await pb.evaluate(() => navigator.clipboard.readText()).catch(() => "");
  check("Copy universe ID: looks the place up and copies the universe id", said && uclip === "383310974", uclip);
  await setSettings({ "ui.contextMenu": false });
  await pb.waitForTimeout(800);
  const gone = await sw.evaluate(async () => { try { await chrome.contextMenus.update("rx-copy-id", {}); return false; } catch { return true; } });
  check("setting off removes the right-click items", gone);
  await setSettings({ "ui.contextMenu": true });

});
for (const e of errs) check(`page error: ${e}`, false);
await ctx.close();
console.log(results.every(Boolean) ? "\nALL PASS" : `\nSOME FAILED (${results.filter((x) => !x).length} of ${results.length})`); process.exit(results.every(Boolean) ? 0 : 1);
