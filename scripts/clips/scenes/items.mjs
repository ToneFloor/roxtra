// Clips for item pages and the Marketplace. What a scene can do: ../studio.mjs. The items are Roblox's own, with their real names, pictures and
// prices. What Milo and his friends own is made up, and so is what Roblox tells only to who is signed in. Nothing is bought: a clip stops at the question.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { FRIENDS, HOME, ME } from "../people.mjs";
import { hours } from "../answers.mjs";
import { download } from "../studio.mjs";

const real = async (url, body) => JSON.parse((await download(url, body)).body);
const HELM = 1365767, CAP = 607702162, HOOD = 139610147, SANTA = 136776051, ASTRA = 162067148, GLOSSY = 12803855954, TORCH = 31839337, DEATHSPEAKER = 192;
const days = (n) => hours(-24 * n);

/** Roblox's details of items, with changes by id: { 5: { owned: true } }. */
const details = (change = {}) => {
  const with_ = (x) => ({ ...x, ...change[x.id] });
  return {
    "https://catalog.roblox.com/v1/catalog/items/details": async ({ url, body }) => { const r = await real(url, body); return { ...r, data: r.data.map(with_) }; },
    "https://catalog.roblox.com/v1/catalog/items/*/details?itemType=*": async ({ url }) => with_(await real(url)),
    "https://inventory.roblox.com/v1/users/*/items/*/is-owned": ({ url }) => { const [, who, id] = /users\/(\d+)\/items\/\w+\/(\d+)/.exec(url); return Number(who) === ME.id ? change[id]?.owned === true : OWNERS.includes(Number(who)); },
  };
};
const OWNERS = [FRIENDS[0], FRIENDS[2], FRIENDS[4], FRIENDS[7]].map((p) => p.id);
/** What every item page asks and only an account gets. */
const PAGE = {
  "https://itemconfiguration.roblox.com/v1/items/price-floor?*": { priceFloor: 60 },
  "https://catalog.roblox.com/v1/favorites/users/*/favorite": null,
  "https://catalog.roblox.com/v1/catalog/sponsored-items?*": { data: [] },
  "https://itemconfiguration.roblox.com/v1/collectibles/check-item-configuration-access?*": { isAllowed: false, deniedReason: 1 },
  "https://apis.roblox.com/marketplace-sales/v1/item/*/resellable-instances?*": { itemInstances: [], previousPageCursor: null, nextPageCursor: null },
  "https://apis.roblox.com/marketplace-sales/v1/item/*/resale-data": ({ url }) => real(url),
  "https://apis.roblox.com/marketplace-items/v1/items/details": () => [{}],
  "https://assetdelivery.roblox.com/v2/assetId/*": ({ url }) => real(url),
};
const CSS = "#chat-container{display:none!important}";
/** One browser films many clips and keeps what the one before switched: every scene says all of it. */
const BASE = { "catalog.ownedMarker": true, "catalog.quickBuy": true, "items.hover": true, "items.hidden": true, "items.previousPrice": true, "item.updatedSales": true, "item.attributes": true, "items.extras": true, "item.insights": true, "item.rolimons": true, "items.wear": false, "items.recent": false, "items.recentChanges": true, "items.saleTimer": true, "items.ownedPrice": true, "items.rapAfter": true, "items.friendsOwn": true, "items.friendsOwnSince": true, "items.soldIn": true, "items.priceFloor": true, "items.fee": true, "items.owned": true, "items.bundles": true, "items.bundleIds": true,
  "item3d.enabled": true, "item3d.on": "click", "catalog.heroUnits": false, "catalog.hideOwned": true, "catalog.leftCount": true, "discover.hide": false, "peek.enabled": false, "buy.balanceAfter": true, "buy.plusPrice": true, "plus.showFor": "member" };
const page = (id, name, change, more = {}) => ({ page: `/catalog/${id}/${name}`, css: CSS, answers: { ...more.answers, ...details(change), ...PAGE }, settings: { ...BASE, ...more.settings } });

const BLOCK = "#rx-item", part = (s, text) => s.page.locator(BLOCK).getByText(text, { exact: false }).first(), key = (s, name) => s.page.locator(BLOCK).getByRole("button", { name }).first();
/** The item's picture is there, not its grey stand-in. */
const drawn = (s) => s.page.waitForFunction(() => { const i = document.querySelector(".item-details-thumbnail-container .thumbnail-2d-container img"); return i?.complete && i.naturalWidth > 0; }, null, { timeout: 20_000 }).then(() => s.wait(2000));
/** The ROXTRA block, from `down` pixels below its top, and as much under it as fits. */
const block = (wide, down = 0, ready) => async (s) => {
  await s.page.locator(BLOCK).waitFor({ state: "attached" });
  let was = 0; // Roblox's chart and lists above it come late, one by one
  for (let same = 0; same < 6;) { const y = await s.page.evaluate((id) => { const r = document.querySelector(id).getBoundingClientRect(); if (Math.abs(r.top - 190) > 2) scrollBy({ top: r.top - 190, behavior: "instant" }); return Math.round(scrollY + r.top) + r.height; }, BLOCK); same = y === was ? same + 1 : 0; was = y; await s.wait(350); }
  if (ready) await part(s, ready).waitFor();
  const b = await s.page.locator(BLOCK).boundingBox();
  await s.frame({ x: b.x - 16, y: b.y + down, width: wide, height: wide / 1.6 }, { pad: 0, wide });
};
/** Off, then on. */
const flip = async (s, first = 1100, then = 2000) => { await s.wait(first); await s.on(); await s.wait(then); };
/** The same, and light on what came: the small part of the block with this label. */
const fact = (label) => async (s) => { await s.wait(1000); await s.on(); await part(s, label).waitFor(); await s.wait(500); await s.spot(part(s, label).locator("xpath=.."), 12); await s.wait(1700); };
/** Only this part of the block (and what else is named), so that it is big enough to read. */
const PARTS = ["items.saleTimer", "items.ownedPrice", "items.rapAfter", "items.friendsOwn", "items.friendsOwnSince", "items.soldIn", "items.wear", "items.priceFloor", "items.fee", "items.owned", "items.bundles", "items.bundleIds", "items.recent"];
const only = (...ids) => Object.fromEntries(PARTS.map((id) => [id, ids.includes(id)]));

// what somebody sells the helm for: made-up people
const SELLERS = { data: [[314_999, 1], [315_000, 2], [318_500, 3], [324_000, 5], [329_999, 6], [335_000, 8]].map(([price, i]) => ({ collectibleProductId: `00000000-0000-4000-8000-00000000000${i}`, collectibleItemInstanceId: `00000000-0000-4000-9000-00000000000${i}`, seller: { hasVerifiedBadge: false, sellerId: FRIENDS[i].id, sellerType: "User", name: FRIENDS[i].name }, price, serialNumber: null, errorMessage: null })), previousPageCursor: null, nextPageCursor: null };
PAGE["https://apis.roblox.com/marketplace-sales/v1/item/*/resellers?*"] = SELLERS;
PAGE["https://api.rolimons.com/items/v2/itemdetails"] = async ({ url }) => { const { items } = await real(url); return { success: true, item_count: 1, items: { [HELM]: items[HELM] } }; };
const helm = (settings, more) => page(HELM, "Valkyrie-Helm", {}, { settings, ...more }), cap = (settings, change, more) => page(CAP, "Roblox-Baseball-Cap", { [CAP]: change }, { settings, ...more });

// ── 3D: Roblox's finished models are only for who is signed in, so an item's model is built from its public mesh and picture ──
const CDN = "https://t0.rbxcdn.com/clips-";
/** Puts a file where download() looks first. */
const keep = (url, type, body) => { const file = path.join(HOME, "net", createHash("sha1").update(url).digest("hex")); fs.writeFileSync(file, body); fs.writeFileSync(`${file}.txt`, `200\n${type}`); return url; };
const file = async (id) => (await download((await real(`https://assetdelivery.roblox.com/v2/assetId/${id}`)).locations[0].location)).body;
/** shortcut: hats and tools with one old "version 1.00" mesh; any other kind throws and gets no model. */
async function model(id) {
  const src = (await file(id)).toString("latin1"), parts = await Promise.all([...new Set([...src.matchAll(/(?:rbxassetid:\/\/|asset\/?\?id=)\s*(\d+)/g)].map((m) => m[1]))].map(file));
  const mesh = parts.find((b) => b.subarray(0, 12).toString() === "version 1.00")?.toString(), picture = parts.find((b) => b[0] === 0x89 || b[0] === 0xff);
  if (!mesh || !picture) throw new Error(`${id}: no old mesh`);
  const n = [...mesh.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].split(",").map(Number)), out = [`mtllib m`, "usemtl m"], min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (let i = 0; i + 2 < n.length; i += 3) { const v = n[i].map((x) => x / 2); v.forEach((x, k) => { min[k] = Math.min(min[k], x); max[k] = Math.max(max[k], x); }); out.push(`v ${v.join(" ")}`, `vn ${n[i + 1].join(" ")}`, `vt ${n[i + 2][0]} ${n[i + 2][1]}`); }
  for (let i = 1; i <= n.length / 3; i += 3) out.push(`f ${[i, i + 1, i + 2].map((k) => `${k}/${k}/${k}`).join(" ")}`);
  const xyz = ([x, y, z]) => ({ x, y, z }), mid = min.map((x, k) => (x + max[k]) / 2), r = Math.hypot(...min.map((x, k) => max[k] - x)), eye = [-0.45, 0.3, -0.84];
  const obj = keep(`${CDN}${id}-obj`, "text/plain", out.join("\n")), png = keep(`${CDN}${id}-png`, "image/png", picture), mtl = keep(`${CDN}${id}-mtl`, "text/plain", `newmtl m\nKd 1 1 1\nd 1\nmap_Kd ${png}\n`);
  return { targetId: id, state: "Completed", version: "TN3", imageUrl: keep(`${CDN}${id}-model`, "application/json", JSON.stringify({ camera: { position: xyz(mid.map((x, k) => x + eye[k] * r * 1.1)), direction: xyz(eye), fov: 70 }, aabb: { min: xyz(min), max: xyz(max) }, obj, mtl, textures: [png] })) };
}
PAGE["https://thumbnails.roblox.com/v1/assets-thumbnail-3d?assetId=*"] = ({ url }) => model(Number(url.split("=")[1]));

/** Roblox's own question after Buy, already open. */
const checkout = (wide) => async (s) => { await drawn(s); await s.move(s.page.getByRole("button", { name: "Buy", exact: true }).first(), 300); await s.wait(900); await s.press(); await s.page.locator(".rx-after").waitFor(); await s.wait(1500); await s.frame({ x: 720 - wide / 2, y: 450 - wide / 3.2, width: wide, height: wide / 1.6 }, { pad: 0, wide }); };

// ── the Marketplace ──
const SHELF = [SANTA, 1241181117, 192557913, 12187348, 191101707, 139152472, 10472779, 6837506, 1192464705, 150381051, 3756389957, 100981923, 10476359, 10527433092, 16630147];
const market = (change = {}, more = {}) => ({ page: "/catalog?Category=11&salesTypeFilter=1", css: CSS, store: { "roxtra.catalog.hideOwned": false }, settings: { ...BASE, "items.extras": false, ...more.settings }, answers: { ...more.answers, ...details(change), ...PAGE,
  "https://catalog.roblox.com/v2/search/items/details?*": async () => { const r = await real("https://catalog.roblox.com/v1/catalog/items/details", JSON.stringify({ items: SHELF.map((id) => ({ itemType: "Asset", id })) })); return { keyword: null, previousPageCursor: null, nextPageCursor: null, data: SHELF.map((id) => ({ ...r.data.find((x) => x.id === id), ...change[id] })) }; } } });
PAGE["https://catalog.roblox.com/v2/recommendations/assets?*"] = { data: SHELF.slice(4, 11) }; // Roblox's own list names real creators
const cardOf = (id) => `.catalog-item-container:has(a[href*="/${id}/"])`;
/** 820 wide the pointer starts in the gap between two cards, so it opens nothing. */
const shelf = (wide = 820) => async (s) => { await s.page.locator(cardOf(SHELF[4])).waitFor(); await s.wait(2500); const b = await s.page.locator(cardOf(SHELF[0])).boundingBox(); await s.frame({ x: b.x - 16, y: b.y - 60, width: wide, height: wide / 1.6 }, { pad: 0, wide }); };
const MINE = { 1241181117: { owned: true }, 10472779: { owned: true }, 1192464705: { owned: true } };
const HERO = { widgets: { a: { type: "HeroUnitWidget", template: { title: "Holiday Favorites", localizedTitle: "Holiday Favorites", localizedDescription: "Lights, snow and candy canes for your avatar.", availableUntil: days(5.5) }, content: [1241181117, SANTA, 139152472, 100981923, 192557913, 191101707].map((id) => ({ id, type: "Asset" })) }, b: { type: "HeroUnitWidget", template: { title: "Classic Heroes", localizedTitle: "Classic Heroes", localizedDescription: "The gear everybody knows.", availableUntil: days(9) }, content: [12187348, 10472779, 6837506].map((id) => ({ id, type: "Asset" })) } } };

const INVENTORY = { avatarInventoryItems: [{ itemId: CAP, itemName: "Roblox Baseball Cap", itemType: 1, acquisitionTime: hours(24 * 1204), lastEquipTime: hours(24 * 3) }], nextPageToken: "" };
const GOT = Object.fromEntries(OWNERS.map((id, i) => [id, hours(24 * [2510, 1322, 760, 96][i])]));
const RECENT = [[SANTA, "Snowman Santa", 1200], [1241181117, "Crown of Festive Lights", 2500], [12187348, "Ronin Katana", 60], [192557913, "Sparkling Angel Wings", 800], [6837506, "Tin Pot", 95], [10476359, "Paper Hat", 120]].map(([id, name, price], i) => ({ id, type: "Asset", name, price, at: Date.now() - (i + 1) * 5_400_000 }));

/** Roblox's own "Page not found", what an item it took away gets. The kept page is of an item that is there, so it gets that one's answer and then this. */
const GONE = 1028604, NOT_FOUND = `<link rel="stylesheet" href="https://static.rbxcdn.com/css/page___b221c14a68353f7d2aa5773ad7dff104_m.css/fetch"><div class="request-error-page-content"><div class="default-error-page section-content"><img src="https://images.rbxcdn.com/db3312a56f2d4b12e4a5e55523e6320c.png" class="error-image light " alt=""><img src="https://images.rbxcdn.com/d8ff6ab6cc7b632e0377bdb206f69490.png" class="error-image dark " alt=""><div class="message-container"><h3 class="error-title">Something went wrong</h3><h4 class="error-message">404<span>|</span>Page Not found</h4></div><div class="action-buttons"><a class="btn-primary-md btn-min-width" href="#">Back</a> <a class="btn-control-md btn-min-width" href="#">Home</a></div></div></div>`;

export default {
  "items.extras": { ...helm({ "item.insights": false, "items.recent": false }), before: block(900), play: flip },
  "items.priceFloor": { ...page(SANTA, "Snowman-Santa", {}, { settings: only("items.priceFloor", "items.friendsOwn") }), before: block(560), play: fact("Price floor") },
  "items.saleTimer": { ...page(SANTA, "Snowman-Santa", { [SANTA]: { offSaleDeadline: days(3.4) } }, { settings: only("items.saleTimer", "items.friendsOwn") }), before: block(560), play: fact("Leaves sale in") },
  "items.ownedPrice": { ...page(SANTA, "Snowman-Santa", { [SANTA]: { owned: true } }, { settings: only("items.ownedPrice", "items.friendsOwn") }), before: block(560), play: fact("Price (you own this)") },
  "items.rapAfter": { ...helm({ ...only("items.rapAfter", "items.friendsOwn"), "item.insights": false }), before: block(560), play: fact("Estimated RAP if you buy") },
  "items.friendsOwn": { ...cap(only("items.friendsOwn")), off: false, before: block(560, 0, "Check friends"), async play(s) { await s.wait(500); await s.click(key(s, "Check friends"), 700); await part(s, "4 friends own this").waitFor(); await s.move({ x: 760, y: 520 }, 500); await s.wait(1800); } },
  "items.friendsOwnSince": { ...cap(only("items.friendsOwn", "items.friendsOwnSince"), {}, { answers: { "https://inventory.roblox.com/v2/users/*/inventory/8?*": ({ url }) => ({ data: [{ assetId: CAP, created: GOT[/users\/(\d+)/.exec(url)[1]], updated: GOT[/users\/(\d+)/.exec(url)[1]] }], nextPageCursor: null }) } }), off: false,
    async before(s) { await block(560, 0, "Check friends")(s); await key(s, "Check friends").click(); await key(s, "When did they get it?").waitFor(); },
    async play(s) { await s.wait(500); await s.click(key(s, "When did they get it?"), 700); await s.wait(2600); } },
  "items.owned": { ...cap(only("items.owned"), { owned: true }, { answers: { "https://avatar.roblox.com/v1/avatar-inventory?*": INVENTORY } }), off: false, before: block(560, 0, "When did I get it?"), async play(s) { await s.wait(500); await s.click(key(s, "When did I get it?"), 700); await part(s, "Owned since").waitFor(); await s.move({ x: 760, y: 520 }, 500); await s.wait(1800); } },
  "items.fee": { ...helm({ ...only("items.fee", "items.friendsOwn"), "item.insights": false }), off: false, before: block(900, 0, "Sell at"), async play(s) { await s.wait(500); await s.click(s.page.locator(BLOCK).getByLabel("Sell at"), 700); await s.type("350000", 190); await s.wait(1700); } },
  "items.soldIn": { ...page(GLOSSY, "Glossy-Red-Baseball-Cap", { [GLOSSY]: { saleLocation: { saleLocationType: "ShopAndExperiencesById", universeIds: [245662005, 2440500124, 703124385] } } }, { settings: { ...only("items.soldIn", "items.friendsOwn"), "item.insights": false } }), before: block(560), play: fact("Also sold in these games") },
  "items.bundles": { ...page(HOOD, "Korblox-Deathspeaker-Hood", {}, { settings: only("items.bundles", "items.friendsOwn") }), before: block(560), play: fact("Comes in") },
  "items.bundleIds": { ...page(DEATHSPEAKER, "Korblox-Deathspeaker", {}, { settings: only("items.bundleIds", "items.friendsOwn") }), page: "/bundles/192/Korblox-Deathspeaker", before: block(900), async play(s) { await s.wait(800); await s.on(); await part(s, "Item IDs").waitFor(); await s.wait(500); await s.click(part(s, "Item IDs"), 700); await s.wait(2300); } },
  "items.wear": { ...cap({ ...only("items.friendsOwn"), "items.wear": true }, { owned: true }), off: false, before: block(720, 0, "Wear"), async play(s) { await s.wait(500); await s.click(key(s, "Wear"), 700); await s.wait(2600); } },
  "items.recent": { ...cap(only("items.friendsOwn", "items.recent")), store: { "roxtra.recentItems": { [ME.id]: RECENT } }, before: block(900), async play(s) { await s.wait(800); await s.on(); await part(s, "Recently viewed").waitFor(); await s.wait(500); await s.click(part(s, "Recently viewed"), 700); await s.wait(2400); } },
  "items.recentChanges": { ...cap(only("items.friendsOwn", "items.recent", "items.recentChanges")), store: { "roxtra.recentItems": { [ME.id]: RECENT } }, async before(s) { await block(760, 60)(s); await part(s, "Recently viewed").click(); await part(s, "Paper Hat").waitFor(); await s.wait(1500); }, play: flip },
  "item.insights": { ...helm(only("items.friendsOwn")), before: block(960), async play(s) { await s.wait(800); await s.on(); await part(s, "More").waitFor(); await s.wait(900); await s.click(part(s, "More"), 700); await s.wait(2400); } },
  // the block reads this setting once, when it is drawn: it is drawn again with it
  "item.rolimons": { ...helm({ ...only("items.friendsOwn"), "item.rolimons": false }), before: block(760), async play(s) { await s.wait(1100); await s.set({ "item.insights": false }); await s.on({ "item.rolimons": true, "item.insights": true }); await part(s, "Demand").waitFor(); await s.wait(2300); } },
  "items.previousPrice": { ...page(ASTRA, "Dominus-Astra"), async before(s) { await drawn(s); await s.frame({ x: 660, y: 70, width: 680, height: 425 }, { pad: 0, wide: 680 }); }, play: flip },
  "item.updatedSales": { ...cap({}, {}, { answers: { "https://economy.roblox.com/v2/assets/607702162/details": async ({ url }) => ({ ...await real(url), Sales: 18_204 }) } }), async before(s) { await drawn(s); await s.frame({ x: 660, y: 200, width: 680, height: 425 }, { pad: 0, wide: 680 }); }, play: flip },
  "item.attributes": { ...page(TORCH, "Torch"), async before(s) { await drawn(s); await s.frame({ x: 660, y: 240, width: 680, height: 425 }, { pad: 0, wide: 680 }); }, play: flip },
  "item3d.enabled": { ...helm({ "item3d.on": "item" }), async before(s) { await drawn(s); await s.frame({ x: 370, y: 74, width: 720, height: 450 }, { pad: 0, wide: 720 }); }, async play(s) { await s.wait(900); await s.on(); await s.wait(1300); await s.move({ x: 500, y: 330 }, 400); await s.page.mouse.down(); await s.move({ x: 720, y: 310 }, 1300); await s.page.mouse.up(); await s.wait(300); } },
  "items.hidden": { ...page(GONE, "BaseballCap", {}, { answers: { [`https://catalog.roblox.com/v1/catalog/items/${GONE}/details?*`]: () => real(`https://catalog.roblox.com/v1/catalog/items/${CAP}/details?itemType=Asset`) } }),  css: `${CSS}#content{padding-bottom:500px!important}`, async before(s) { await s.wait(2500); await s.page.evaluate((h) => { document.querySelector("#content").innerHTML = h; }, NOT_FOUND); await s.wait(2500); await s.frame({ x: 537, y: 200, width: 640, height: 400 }, { pad: 0, wide: 640 }); }, async play(s) { await s.wait(900); await s.on(); await s.page.locator("#rx-hidden").waitFor(); await s.wait(400); const b = await s.page.locator("#rx-hidden").boundingBox(); await s.scroll(b.y + b.height / 2 - 390, 900); await s.wait(2300); } },
  "catalog.ownedMarker": { ...market(MINE, { settings: { "catalog.hideOwned": false } }), before: shelf(), play: flip },
  "catalog.hideOwned": { ...market(MINE), off: false, before: shelf(), async play(s) { await s.wait(600); await s.click("#rx-hide-owned", 800); await s.wait(2000); } },
  "catalog.leftCount": { ...market({ [SANTA]: { itemRestrictions: ["Collectible"], unitsAvailableForConsumption: 412, totalQuantity: 5000 }, 192557913: { itemRestrictions: ["Collectible"], unitsAvailableForConsumption: 38, totalQuantity: 1000 }, 1241181117: { itemRestrictions: ["Collectible"], unitsAvailableForConsumption: 0, totalQuantity: 2500 } }), before: shelf(), play: flip },
  "catalog.quickBuy": { ...market(), off: false, before: shelf(), async play(s) { await s.wait(300); await s.move(cardOf(1241181117), 700, 0.5, 0.35); await s.wait(700); await s.click(`${cardOf(1241181117)} .rx-qb-buy`, 400); await s.wait(2200); } },
  "items.hover": { ...market(), off: false, before: shelf(720), async play(s) { await s.wait(300); await s.move(cardOf(1241181117), 700, 0.5, 0.35); await s.wait(3200); } },
  "catalog.heroUnits": { ...market({}, { answers: { "https://apis.roblox.com/marketplace-widgets/v1/widgets?*": HERO } }), page: "/catalog", async before(s) { await s.page.locator(cardOf(SHELF[4])).waitFor(); await s.wait(2500); await s.frame({ x: 295, y: 60, width: 900, height: 562 }, { pad: 0, wide: 900 }); }, play: flip },
  "buy.plusPrice": { ...page(SANTA, "Snowman-Santa", {}, { settings: { "plus.showFor": "always" }, answers: { "https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles": ({ body }) => (body.includes("hasRobloxSubscription") ? { profileDetails: [{ userId: ME.id, hasRobloxSubscription: false }], errors: [] } : undefined) } }), before: checkout(860), play: flip },
  "buy.balanceAfter": { ...page(SANTA, "Snowman-Santa"), off: false, async before(s) { await drawn(s); await s.frame({ x: 370, y: 150, width: 860, height: 538 }, { pad: 0, wide: 860 }); }, async play(s) { await s.wait(300); await s.click(s.page.getByRole("button", { name: "Buy", exact: true }), 700); await s.page.locator(".rx-after").waitFor(); await s.wait(700); await s.spot(".rx-after", 8); await s.wait(2000); } },
};
