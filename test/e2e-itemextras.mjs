// The ROXTRA card on item pages: facts, calculator, bundles, history, friends and Wear.
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-itemextras.mjs   (SHOTS=<dir> for screenshots)
// Phase A: live roblox.com, logged out (public APIs): placement, fee maths, calculator, bundles, recently viewed, no price floor / owned.
// Phase B: logged-in features are MOCKED (price floor, owned-since / last-equipped, recent price change): stubbed APIs + injected user-data meta.
import { live, shows, signIn, soon, words } from "./items/old.mjs";
import { rows } from "./items/world.mjs";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist-test", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-ix-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const { check, step, part, go, results, errs } = live(ctx);
// Roblox answers 429 to a computer that opens a few pages in a row, and this script opens the same four pages thirteen times.
// So each page comes live once and is given again from here after that, like the game page in e2e-servers.mjs. Its scripts and all data stay live.
const kept = new Map(), PAGES = /^https:\/\/www\.roblox\.com\/(catalog|bundles)\b/;
ctx.on("response", async (r) => { if (r.status() === 200 && !kept.has(r.url()) && PAGES.test(r.url()) && r.request().isNavigationRequest()) { const html = await r.text().catch(() => ""); if (html) kept.set(r.url(), html); } });
await ctx.route(PAGES, (r) => { const html = r.request().isNavigationRequest() && kept.get(r.request().url()); return html ? r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html }) : r.fallback(); });
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-expose-headers": "x-csrf-token", "content-type": "application/json" };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const getRecent = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.recentItems"))["roxtra.recentItems"]);
const setRecent = (v) => sw.evaluate(async (x) => { await chrome.storage.local.set({ "roxtra.recentItems": x }); }, v);
// the card: rows are its light children (slot = market, details, wear, file, watch, history), each with a root of its own; Playwright sees inside a --test build's roots
const CARD = "#rx-item", FACT = `${CARD} .facts .fact`;
const strip = (page) => page.locator(CARD), button = (page, name) => strip(page).getByRole("button", { name });
/** Every fact as one line. A fact that fades over is there twice for a moment: wait for what you want to read first. */
const facts = async (page) => { await page.waitForTimeout(400); return page.locator(FACT).evaluateAll((all) => all.map((c) => c.innerText.replace(/\s+/g, " ").trim())); };
/** The calculator's line as a screen reader says it: the rolling digits are there a second time, one by one. */
const sell = (page) => page.locator(`${CARD} .sell`).evaluate((e) => { const out = [], go = (n) => n.nodeType === 3 ? void out.push(n.data) : n.nodeType === 1 && (n.hidden || n.getAttribute("aria-hidden") === "true") ? undefined : void n.childNodes.forEach(go); go(e); return out.join(" ").replace(/\s+/g, " ").trim(); });
/** Roblox's own login dialog covers the page under the made-up user-data. Our buttons take real presses only. */
const clear = (page) => page.evaluate(() => document.querySelectorAll(".foundation-web-dialog-overlay").forEach((e) => e.remove()));
const press = async (page, at) => { await clear(page); await shows(page, at, CARD); await at.click(); };
/** The kit's confirm. Its yes button wakes up after half a second; Playwright waits for that. */
const asked = (page) => page.getByRole("alertdialog"), yes = (page) => asked(page).getByRole("button").filter({ hasNotText: "Cancel" }).last();
// on a timeout, say what the page did have: the block needs #asset-resale-data-container (or the details container) to mount under
// waits for the cells of the ROXTRA block; on a timeout prints what the block held, so the next run shows what was there
const cellsIn = async (page, timeout = 25000) => {
  try { await page.waitForSelector(`${FACT}, ${CARD} .sell`, { timeout }); }
  catch (e) { console.log("   no cells on", page.url(), "the card says:", await words(page, CARD).catch(() => "(no card)")); throw e; }
};
const reveal = async (page) => {
  try { await page.waitForSelector(CARD, { state: "attached", timeout: 30000 }); }
  catch (e) { console.log("   reveal failed on", page.url(), JSON.stringify(await page.evaluate(() => Object.fromEntries(["#rx-item", "#asset-resale-data-container", "#item-details-container", "#item-container"].map((s) => [s, document.querySelectorAll(s).length]))).catch(() => "page gone"))); throw e; }
  await page.locator(CARD).evaluate((e) => e.scrollIntoView({ block: "center" }));
};
// ── Phase A: live, logged out ──
await part("a Limited, signed out", async (page) => {
  await go(page, "/catalog/1028606/Red-Baseball-Cap");
  await reveal(page);
  await cellsIn(page);
  await page.waitForSelector(`${CARD} > [slot=market] .four .f`, { timeout: 25000 });
  // the block mounts at once and moves under Roblox's price chart when the chart is drawn; the File row needs Roblox's info rows and one
  // more request. Both come later than the first cell, so wait for them before judging the order.
  await page.waitForFunction(() => { const s = document.getElementById("rx-item"), c = document.getElementById("asset-resale-data-container"); return !!s && !!c && (c.nextElementSibling === s || c.contains(s)); }, null, { timeout: 30000 })
    .catch(async () => console.log("   card never reached the price chart:", JSON.stringify(await page.evaluate(() => { const s = document.getElementById("rx-item"); return { parent: s?.parentElement?.id || s?.parentElement?.className, prev: s?.previousElementSibling?.id || s?.previousElementSibling?.className, container: !!document.getElementById("asset-resale-data-container") }; }))));
  await page.locator(`${CARD} > [slot=file]`).getByRole("button").first().waitFor({ timeout: 30000 }).catch(() => {});
  const order = await page.evaluate(() => { const m = document.getElementById("rx-item"); return { blocks: document.querySelectorAll("#rx-item").length, markets: m.querySelectorAll(":scope > [slot=market]").length, prev: m.previousElementSibling?.id, inChart: !!document.getElementById("asset-resale-data-container")?.contains(m), width: Math.round(m.getBoundingClientRect().width) }; });
  order.rows = await rows(page); order.head = await page.locator(`${CARD} h2`).filter({ visible: true }).first().innerText();
  check("one ROXTRA block in the item stack, full width, market chart inside it, stack right after Roblox's price chart (or just before its reseller list)", order.blocks === 1 && order.markets === 1 && (order.prev === "asset-resale-data-container" || order.inChart) && order.width > 700 && order.head.startsWith("Market insights"), JSON.stringify(order));
  check("optional Details precedes File, no Wear or History logged out", order.rows.includes("File") && order.rows.indexOf("Details") >= 0 && order.rows.indexOf("Details") < order.rows.indexOf("File") && !order.rows.includes("Avatar") && !order.rows.includes("History"), JSON.stringify(order.rows));
  const cells = await facts(page);
  console.log("   ", JSON.stringify(cells));
  // the lowest listing is said by Roblox's own price; our tip behind More has the number the calculator must start from
  const market = page.locator(`${CARD} > [slot=market]`); await press(page, market.getByRole("button", { name: "More" }));
  const line = market.locator(".line > .num"); await line.getByText(/Lowest resale/).waitFor({ timeout: 15000 });
  const tip = page.getByRole("tooltip").filter({ hasText: "lowest resale price" }); await clear(page); await line.hover(); await tip.waitFor({ timeout: 5000 });
  const base = Number((await tip.innerText()).replace(/\D/g, ""));
  const amounts = (await sell(page)).match(/R\$ [\d,]+/g).map(v => Number(v.replace(/\D/g, "")));
  const [net, fee] = amounts.slice(-2);
  check("fee calculator floors proceeds and adds back to lowest resale", base > 0 && net === Math.floor(base * 70 / 100) && net + fee === base, amounts);
  const price = page.locator(`${CARD} .sell input`);
  await price.fill("1,584");
  check("calculator: 1,584 -> R$ 1,108", await soon(async () => (await sell(page)).includes("You receive R$ 1,108"), 3000), await sell(page));
  await price.fill("1");
  check("calculator: 1 -> R$ 0 (floors, not rounds)", await soon(async () => /You receive R\$ 0\b/.test(await sell(page)), 3000), await sell(page));
  check("logged out: no price floor, no owned button", !cells.some((c) => c.startsWith("Price floor")) && (await button(page, "When did I get it?").count()) === 0);
  await page.waitForTimeout(1500); await strip(page).screenshot({ path: path.join(OUT, "itemextras-limited.png") });

});
await part("an item that comes in a bundle, signed out", async (page) => {
  await sw.evaluate(() => chrome.storage.local.remove("roxtra.recentItems"));
  await go(page, "/catalog/139610147/Korblox-Deathspeaker-Hood");
  await reveal(page);
  const bundle = page.locator(`${CARD} .links a[href^="/bundles/"]`).first(); await bundle.waitFor({ timeout: 25000 });
  const link = await bundle.evaluate((a) => ({ href: a.getAttribute("href"), text: a.textContent }));
  check("bundles: Korblox Deathspeaker Hood lists bundle 192 with a link", /^\/bundles\/192\//.test(link.href) && /Korblox Deathspeaker/.test(link.text), JSON.stringify(link));
  // recently viewed is per account: logged out there is no section and nothing is stored (no "anon" entry any more)
  check("logged out: no recently viewed section on item pages", (await button(page, "Recently viewed").count()) === 0);
  check("logged out: nothing stored for recently viewed (no anon entry)", (await getRecent()) === undefined);
});
// Signed in as 10 by the page's head (the pages stay public; login-only calls just fail quietly).
// Account 77 and an old "anon" entry sit in the same object: they must never be listed, changed or removed.
await part("recently viewed", async (pr) => {
  await setRecent({ 77: [{ id: 9001, type: "Asset", name: "Secret77 Hat", price: 1, at: 5 }], anon: [{ id: 9002, type: "Asset", name: "Old Anon Hat", price: 1, at: 6 }] });
  await signIn(pr);
  await pr.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = "#navigation-container{display:none!important}"; document.head.append(st); }));
  await go(pr, "/catalog/1028606/Red-Baseball-Cap");
  await reveal(pr); await button(pr, "Recently viewed").waitFor({ timeout: 25000 });
  for (let i = 0; i < 40 && !((await getRecent())?.["10"]?.length >= 1); i++) await pr.waitForTimeout(250);
  await go(pr, "/catalog/139610147/Korblox-Deathspeaker-Hood");
  await reveal(pr);
  await press(pr, button(pr, "Recently viewed"));
  const seen = pr.locator(`${CARD} .rec > li`); await seen.first().waitFor({ timeout: 15000 });
  // this page's own visit is saved when Roblox has drawn the heading, up to 6 s later: then it joins the open list
  await soon(async () => await seen.count() >= 2, 10_000);
  const recs = (await seen.locator("a").allTextContents()).map((t) => t.trim());
  check("recently viewed lists both items, newest first (not account 77's or the old anon entry)", recs.length === 2 && /Korblox/.test(recs[0]) && /Baseball/.test(recs[1]), JSON.stringify(recs));
  await pr.waitForTimeout(2500); await strip(pr).screenshot({ path: path.join(OUT, "itemextras-bundles-recent.png") });
  await step("Remove and Clear", async () => {
  await press(pr, button(pr, /^Remove from the list$/).first());
  check("remove button drops an entry from the list and from storage", await soon(async () => (await seen.count()) === 1 && ((await getRecent())["10"] ?? []).length === 1, 3000));
  await press(pr, button(pr, "Clear history")); await yes(pr).click();
  await soon(async () => ((await getRecent())["10"] ?? []).length === 0, 3000);
  const after = await getRecent();
  check("clear history empties account 10's storage only (77 and anon untouched)", (after["10"] ?? []).length === 0 && after["77"]?.[0]?.name === "Secret77 Hat" && after.anon?.[0]?.name === "Old Anon Hat", JSON.stringify(after));
  });
  await go(pr, "/catalog");
  check("catalog landing page shows the recently viewed section (signed in)", await pr.locator("#rx-recent").getByRole("button", { name: "Recently viewed" }).waitFor({ timeout: 20000 }).then(() => true).catch(() => false));
});
await part("a bundle", async (page) => {
  await go(page, "/bundles/192/Korblox-Deathspeaker");
  await reveal(page);
  // RoGold "Bundle Item IDs" (shared/bundleids.ts): every item with its asset id, Copy all IDs
  const ids = button(page, /^Items in this bundle \(\d+\)$/), bidOk = await ids.waitFor({ timeout: 25000 }).then(() => true).catch(() => false);
  // not a Limited, so not resellable: no "If you sell at" calculator (owner 2026-12-19)
  check("bundle page: no sell calculator, no 'You receive', no 'comes in' row", bidOk && (await strip(page).getByText(/^Comes in \d+ bundle|You receive/).count()) === 0 && (await page.locator(`${CARD} input`).count()) === 0);
  if (bidOk) {
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
    await press(page, button(page, "Copy all IDs")); await strip(page).getByText("Copied", { exact: true }).waitFor({ timeout: 3000 }).catch(() => {});
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
    check("bundle page: Copy all IDs copies the asset IDs, list stays shut", /^\d+(, \d+)+$/.test(clip) && (await ids.getAttribute("aria-expanded")) === "false", clip);
    await press(page, ids); await page.locator(`${CARD} .ids > li`).first().waitFor({ timeout: 5000 }).catch(() => {});
    await strip(page).screenshot({ path: path.join(OUT, "itemextras-bundle-ids.png") });
  }
  const bidIds = await page.locator(`${CARD} .ids > li .num`).allTextContents(); // the list is drawn when it opens
  check("bundle page: Items in this bundle lists each item with its ID", bidOk && bidIds.length >= 5 && bidIds.every((x) => /^\d+$/.test(x)), JSON.stringify(bidIds));

});
await part("the catalog, signed out", async (page) => {
  // catalog landing (selector .catalog-results is unverified logged in)
  await go(page, "/catalog");
  await page.waitForTimeout(4000);
  check("catalog landing page (logged out): no recently viewed section", (await page.locator("#rx-recent").count()) === 0);

});
await part("the card switched off", async (page) => {
  // setting off -> nothing mounted
  await setSettings({ "items.extras": false });
  await go(page, "/catalog/1028606/Red-Baseball-Cap");
  await page.waitForSelector("#asset-resale-data-container", { state: "attached", timeout: 25000 });
  await page.locator(`${CARD} > [slot=file]`).waitFor({ timeout: 30000 }); await page.waitForTimeout(2500);
  check("items.extras off: no Details row (the File row has its own switch)", (await page.locator(`${CARD} > [slot=details]`).count()) === 0 && (await page.locator(`${CARD} > [slot=file]`).count()) === 1);

});
await setSettings({ "items.extras": true });

// ── Phase B: signed in, everything that needs it is mocked. A new tab each time, so no answer is kept from the part before ──
async function signedIn(page) {
  const calls = { floor: [], inv: [], batch: [] };
  const st = { floor: 75, friendCalls: 0, posts: [], details: { id: 1028606, itemType: "Asset", name: "Red Baseball Cap", assetType: 8, owned: true, price: 100, lowestPrice: 100, lowestResalePrice: 100, itemRestrictions: [], taxonomy: [] } };
  const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
  await signIn(page);
  await page.route("https://catalog.roblox.com/v1/catalog/items/**", (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (r.request().method() === "POST") { const ids = (r.request().postDataJSON()?.items ?? []).map((i) => i.id); if (ids.includes(777)) calls.batch.push(ids.join()); return json(r, { data: [{ id: 777, itemType: "Asset", price: 40, lowestPrice: 40 }, { id: 888, itemType: "Asset", priceStatus: "Off Sale" }] }); }
    return json(r, st.details);
  });
  await page.route("https://itemconfiguration.roblox.com/**", (r) => { if (/\/v1\/items\/price-floor/.test(r.request().url())) calls.floor.push(r.request().url()); else return json(r, {});
     return json(r, { priceFloor: st.floor }); });
  await page.route("https://avatar.roblox.com/v1/avatar-inventory**", (r) => {
    const u = new URL(r.request().url()); calls.inv.push(u.search);
    const sort = u.searchParams.get("sortOption"), tok = u.searchParams.get("pageToken");
    if (sort === "recentAdded") return tok
      ? json(r, { avatarInventoryItems: [{ itemId: 1028606, acquisitionTime: "2023-04-05T00:00:00Z" }], nextPageToken: "" })
      : json(r, { avatarInventoryItems: [{ itemId: 5, acquisitionTime: "2024-01-01T00:00:00Z" }], nextPageToken: "t2" });
    return json(r, { avatarInventoryItems: [{ itemId: 1028606, lastEquipTime: new Date(Date.now() - 3 * 86400_000).toISOString() }], nextPageToken: "" });
  });
  const colors = Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((p) => [`${p}Color3`, "FFCC99"]));
  let worn = [{ id: 5, name: "Old Hat", assetType: { id: 8, name: "Hat" } }];
  await page.route("https://economy.roblox.com/v1/assets/1028606/resale-data", (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: cors }) : json(r, { recentAveragePrice: 200, priceDataPoints: [], volumeDataPoints: [] }));
  await page.route("https://friends.roblox.com/v1/users/10/friends", (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: cors }) : json(r, { data: [{ id: 21, name: "ann", displayName: "Ann" }, { id: 22, name: "bob", displayName: "Bob" }, { id: 23, name: "cy", displayName: "Cy" }] }));
  await page.route(/inventory\.roblox\.com\/v1\/users\/2\d\/items\/Asset\/1028606\/is-owned/, (r) => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors }); st.friendCalls++; return json(r, !/users\/23\//.test(r.request().url())); });
  await page.route("https://games.roblox.com/v1/games**", (r) => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: cors }) : json(r, { data: [{ id: 55, name: "Hat Hub", rootPlaceId: 555 }] }));
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 10, name: "me", displayName: "Me" }));
  await page.route("https://avatar.roblox.com/**", (r) => {
    const u = r.request().url(), m = r.request().method();
    if (m === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (/avatar-inventory/.test(u)) return r.fallback(); // answered above
    // the 3D try-on's render request is read only (it never changes the avatar): not a write, answered and not counted
    if (m === "POST" && new URL(u).pathname === "/v1/avatar/render") { return json(r, { targetId: 0, state: "Blocked", imageUrl: null }); }
    if (m === "POST") { st.posts.push([u, r.request().postData()]); if (/set-wearing-assets/.test(u)) worn = r.request().postDataJSON().assets.map((a) => ({ name: a.id === 5 ? "Old Hat" : "Red Baseball Cap", assetType: { id: 8, name: "Hat" }, ...a })); return json(r, { success: true }); }
    if (/avatar-rules/.test(u)) return json(r, { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 10 }] });
    return json(r, { playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: colors, emotes: [], assets: worn });
  });
  return { st, calls };
}
await part("price floor, owned since and the history", async (page) => {
  const { calls } = await signedIn(page);
  await setRecent({ 10: [{ id: 777, type: "Asset", name: "Cheaper Hat", price: 50, at: Date.now() - 3600_000 }, { id: 888, type: "Asset", name: "Gone Hat", price: 20, at: Date.now() - 7200_000 }] });

  await go(page, "/catalog/1028606/Red-Baseball-Cap");
  await reveal(page); await cellsIn(page);
  const txt = [];
  await step("price floor and fee", async () => {
  await strip(page).getByText("above the floor").first().waitFor({ timeout: 15000 });
  txt.push(...await facts(page));
  const pf = txt.find((c) => c.startsWith("Price floor"));
  check("price floor: R$ 75 and '25 above the floor' for a 100 price", /R\$ 75/.test(pf) && /R\$ 25 above the floor/.test(pf), pf);
  check("price floor request carries assetType=8 and collectibleItemType=2", calls.floor.length === 1 && /assetType=8/.test(calls.floor[0]) && /collectibleItemType=2/.test(calls.floor[0]), calls.floor[0]);
  check("fee for 100 -> R$ 70 (fee R$ 30)", /R\$ 70\s+after the 30% fee of R\$ 30/.test(await sell(page)));
  });
  await step("owned since", async () => {
  check("owned button shown when owned, and no inventory call yet (lazy)", (await button(page, "When did I get it?").count()) === 1 && calls.inv.length === 0);
  await press(page, button(page, "When did I get it?"));
  await strip(page).getByText(/Owned since/).first().waitFor({ timeout: 15000 });
  const own = await words(page, CARD);
  check("owned since shows the 2023-04-05 date (found on page 2)", /Owned since .*2023/.test(own), own.match(/Owned since[^\n]*/)?.[0]);
  check("last equipped shows '3d ago'", /Last equipped 3d ago/.test(own));
  check("inventory scan filtered by asset type 8 and followed the page token", calls.inv.length === 3 && calls.inv.every((q) => /ItemSubType=8/.test(q)) && calls.inv.some((q) => /pageToken=t2/.test(q)), JSON.stringify(calls.inv.map((q) => q.slice(0, 60))));

  });
  await step("the history", async () => {
  await press(page, button(page, "Recently viewed"));
  await strip(page).getByText(/down R\$ 10/).first().waitFor({ timeout: 15000 });
  const rec = await words(page, `${CARD} .rec`);
  check("recent price change: 50 -> 40 shows 'down R$ 10'; off-sale item flagged", /down R\$ 10/.test(rec) && /now off sale/.test(rec), rec.replace(/\s+/g, " "));
  check("recent list is one batched request", calls.batch.length === 1 && /\b888\b/.test(calls.batch[0]), calls.batch.join(" | "));
  await soon(async () => (await getRecent())["10"][0]?.price === 100, 3000);
  const stored = (await getRecent())["10"];
  check("history stored per user id, current item first, price saved", stored[0].id === 1028606 && stored[0].price === 100 && stored.length === 3, JSON.stringify(stored.map((e) => [e.id, e.price])));
  await page.evaluate(() => document.querySelectorAll(".foundation-web-dialog-overlay").forEach((e) => e.remove()));
  await page.waitForTimeout(2500); await strip(page).screenshot({ path: path.join(OUT, "itemextras-loggedin-mock.png") });

  });
});
await part("a price at the floor, and a full history", async (page) => {
  const { st } = await signedIn(page); st.floor = 100;
  await setRecent({ 10: Array.from({ length: 30 }, (_, i) => ({ id: 1000 + i, type: "Asset", name: "Seed " + i, price: 1, at: 1000 + i })) });
  await go(page, "/catalog/1028606/Red-Baseball-Cap");
  await reveal(page); await cellsIn(page);
  await strip(page).getByText("Sells at the floor").first().waitFor({ timeout: 20000 });
  check("price == floor says 'Sells at the floor'", true);
  // a visit is saved when Roblox has drawn the heading, up to 6 s later
  await soon(async () => (await getRecent())["10"][0].id === 1028606, 8000);
  const capped = (await getRecent())["10"];
  check("history capped at 30 with the new item first and the oldest dropped", capped.length === 30 && capped[0].id === 1028606 && capped[1].id === 1000 && !capped.some((e) => e.id === 1029), `${capped.length} ${capped[0].id}`);

});

// ── Phase C (WP2): sale timer, owned price, RAP tip, friends who own it, sold-in games, Wear / Take off ──
// the countdown floors (unit-tested: 3d 4h 59 s -> "3d 4h"), so 30 minutes of margin: exactly 2d 1h read "2d 0h" a moment later
const inTwoDays = new Date(Date.now() + 2 * 86400_000 + 3600_000 + 30 * 60_000).toISOString();
const limited = (details) => ({ ...details, offSaleDeadline: inTwoDays, itemRestrictions: ["Collectible"], lowestResalePrice: 100, saleLocation: { saleLocationType: "ExperiencesDevApiOnly", universeIds: [55] } });
await part("facts that wait for a press", async (page) => {
  const { st } = await signedIn(page); st.details = limited(st.details);
  await go(page, "/catalog/1028606/Red-Baseball-Cap");
  await reveal(page);
  const friends = button(page, "Check friends"); await friends.waitFor({ timeout: 25000 });
  await page.waitForTimeout(2500);
  check("friends: a link is shown and NOTHING was asked about friends before the click", st.friendCalls === 0 && (await friends.count()) === 1, String(st.friendCalls));
  await press(page, friends);
  await strip(page).getByText("2 friends own this").first().waitFor({ timeout: 25000 });
  await strip(page).getByText("Estimated RAP if you buy").first().waitFor({ timeout: 15000 });
  const txt = await facts(page);
  check("sale timer: 'Leaves sale in 2d 1h' with the exact date underneath", txt.some((c) => /^Leaves sale in 2d 1h/.test(c)), JSON.stringify(txt));
  check("owned price: R$ 100 shown on an item you own", txt.some((c) => /^Price \(you own this\) R\$ 100/.test(c)));
  const tip = txt.find((c) => /RAP/.test(c)) ?? "";
  check("RAP 200 and lowest resale 100 -> estimated RAP 190", /R\$ 190/.test(tip) && /estimate/i.test(tip), tip);
  check("friends: after the click, 2 of 3 friends own it, names listed, one request per friend", txt.some((c) => /2 friends own this Ann, Bob\./.test(c)) && st.friendCalls === 3, String(st.friendCalls));
  check("sold in: link to the game's page", await soon(async () => (await page.locator(`${CARD} .links a[href^="/games/555/"]`).count()) === 1, 5000));
  // the answer is cached for 10 minutes in this tab: a reload shows it with no click and no new friend requests
  await page.reload({ waitUntil: "domcontentloaded" });
  await reveal(page);
  await strip(page).getByText("2 friends own this").first().waitFor({ timeout: 25000 });
  check("friends: cached answer shown on reload without a click, no new requests", st.friendCalls === 3 && (await friends.count()) === 0, String(st.friendCalls));
});
await setSettings({ "items.wear": true });
await part("Wear", async (page) => {
  const { st } = await signedIn(page); st.details = limited(st.details);
  await go(page, "/catalog/1028606/Red-Baseball-Cap");
  await reveal(page);
  const wear = page.locator(`${CARD} > [slot=wear]`).getByRole("button", { name: /^(Wear|Take off)$/ });
  await wear.waitFor({ timeout: 15000 });
  check("Wear button shown on an owned, wearable item; nothing posted yet", (await wear.innerText()).trim() === "Wear" && st.posts.length === 0);
  // a page script's .click() must not wear anything or even open the card; only a real click does
  await wear.evaluate((b) => b.click());
  await page.waitForTimeout(800);
  check("a script's click on Wear opens nothing and posts nothing", (await asked(page).count()) === 0 && st.posts.length === 0);
  await press(page, wear);
  await asked(page).waitFor({ timeout: 10000 }); await page.waitForTimeout(300);
  const lines = await words(page, "[role=alertdialog]");
  check("confirm card lists what changes and still nothing is posted", /Put on \(1\):?\s*Red Baseball Cap/.test(lines) && st.posts.length === 0, lines);
  await page.waitForTimeout(700); // the button is awake now: only the missing real press stops it
  await yes(page).evaluate((b) => b.click());
  await page.waitForTimeout(800);
  check("a script's click on the card's Wear it posts nothing", st.posts.length === 0 && (await asked(page).count()) === 1);
  await asked(page).getByRole("button", { name: "Cancel", exact: true }).click(); await asked(page).waitFor({ state: "detached", timeout: 5000 });
  check("Cancel sends nothing", st.posts.length === 0);
  await press(page, wear);
  await yes(page).click();
  const off = await soon(async () => (await wear.innerText()).trim() === "Take off", 10000);
  check("Wear it sends exactly one set-wearing-assets with the old hat and the new one", st.posts.length === 1 && /set-wearing-assets/.test(st.posts[0][0]) && /1028606/.test(st.posts[0][1]) && /"id":5\b/.test(st.posts[0][1]), JSON.stringify(st.posts));
  check("button now says Take off", off, await wear.innerText());
});
await part("Wear switched off", async (page) => {
  await signedIn(page);
  await setSettings({ "items.wear": false });
  await go(page, "/catalog/1028606/Red-Baseball-Cap");
  await reveal(page); await cellsIn(page); await page.waitForTimeout(2500);
  check("items.wear off: no Avatar row", (await page.locator(`${CARD} > [slot=wear]`).count()) === 0);
});
for (const e of errs) check(`page error: ${e}`, false);
await ctx.close();
console.log(results.every(Boolean) ? "\nALL PASS" : `\nSOME FAILED (${results.filter((x) => !x).length} of ${results.length})`); process.exit(results.every(Boolean) ? 0 : 1);
