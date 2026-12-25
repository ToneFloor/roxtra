// Clips for trades, the inventory and item files. What a scene can do: ../studio.mjs. All trades here are made up; the items and their prices are public.
import fs from "node:fs";
import { answer, hours } from "../answers.mjs";
import { ME, OTHERS } from "../people.mjs";
import { download } from "../studio.mjs";

const [MARLO, TESS, BO] = OTHERS;
// asset id: [name, RAP, Rolimons value, demand, trend, projected, copies (Limited U)]
const ITEMS = {
  1365767: ["Valkyrie Helm", 276_828, 285_000, 3, 2], 4390891467: ["Ice Valkyrie", 386_063, 400_000, 3, 3], 1744060292: ["Poisoned Horns of the Toxic Wasteland", 1_334_847, 1_350_000, 4, 3],
  215718515: ["Fiery Horns of the Netherworld", 1_833_861, 1_900_000, 3, 2], 11748356: ["Clockwork's Shades", 1_250_671, 1_300_000, 3, 2], 1285307: ["Sparkle Time Fedora", 1_556_591, 1_600_000, 2, 2],
  439945661: ["Silver King of the Night", 478_949, 480_000, 2, 2, 0, 10_000], 628771505: ["Black Iron Horns", 191_366, 195_000, 2, 2, 0, 10_000], 1029025: ["The Classic ROBLOX Fedora", 402_448, 420_000, 3, 3],
  169444030: ["Sorcus' Lightning Fedora", 90_201, 0, 0, 1, 1], 20573078: ["Shaggy", 2_550, 0, 2, 2], 9910420: ["Helm of the Great Tree", 144_619, 150_000, 1, 0],
};
const VALK = 1365767, ICE = 4390891467, POISON = 1744060292, FIERY = 215718515, SHADES = 11748356, SPARKLE = 1285307, KING = 439945661, IRON = 628771505, FEDORA = 1029025, SORCUS = 169444030, TREE = 9910420, SHAGGY = 20573078;
const rolimons = () => ({
  "rx.rol.items": Object.fromEntries(Object.entries(ITEMS).map(([id, [name, rap, value, demand, trend, projected = 0, copies]]) => [id, [name, "", rap, value || -1, value || rap, demand, trend, projected || -1, -1, -1, copies ? 2 : 1]])),
  "rx.rol.meta": { etag: null, fetchedAt: Date.now() - 120_000, lastAttempt: Date.now(), backoffUntil: 0, failed: false },
});
let copy = 0;
const thing = (x) => { const [id, serial] = [x].flat(), [name, rap, , , , , stock] = ITEMS[id]; return { collectibleItemInstanceId: `00000000-0000-4000-8000-${String(++copy).padStart(12, "0")}`, itemTarget: { itemType: "Asset", targetId: String(id) }, itemName: name, serialNumber: serial ?? null, originalPrice: null, recentAveragePrice: rap, assetStock: stock ?? null, isOnHold: false }; };
const user = (p) => ({ id: p.id, name: p.name, displayName: p.display });
const trade = (id, who, ago, give, get, { status = "Open", gives = 0, gets = 0 } = {}) => ({
  row: { id, user: user(who), created: hours(ago), expiration: hours(ago - 120), isActive: status === "Open", status },
  detail: { tradeId: id, status, created: hours(ago), expiration: hours(ago - 120), isActive: status === "Open", participantAOffer: { user: user(ME), robux: gives, items: give.map(thing) }, participantBOffer: { user: user(who), robux: gets, items: get.map(thing) } },
});
const LISTS = {
  Inbound: [
    trade(900105, MARLO, 2, [[KING, 4127], [IRON, 812]], [ICE, FEDORA]),
    trade(900104, TESS, 5, [ICE], [VALK], { gets: 50_000 }),
    trade(900103, BO, 9, [SHADES], [POISON]),
    trade(900102, TESS, 26, [[IRON, 812]], [SORCUS, SORCUS]),
    trade(900101, BO, 31, [SPARKLE], [SHADES, TREE]),
  ],
  Outbound: [trade(900092, MARLO, 20, [VALK], [[IRON, 2210], TREE]), trade(900091, BO, 44, [ICE], [[KING, 88]])],
  Completed: [
    trade(900085, MARLO, 70, [VALK], [ICE], { status: "Completed" }), trade(900084, TESS, 150, [TREE, [IRON, 340]], [FEDORA], { status: "Completed" }), trade(900083, BO, 260, [FEDORA], [VALK], { status: "Completed" }),
    trade(900082, MARLO, 420, [SHADES], [POISON], { status: "Completed" }), trade(900081, TESS, 700, [[KING, 5120], FEDORA], [SPARKLE], { status: "Completed" }),
  ],
  Inactive: [trade(900071, BO, 300, [ICE], [IRON], { status: "Declined" })],
};
const ALL = Object.values(LISTS).flat();
const publicly = async ({ url, method, body }) => JSON.parse((await download(url, method === "POST" ? body : undefined)).body);
const answers = {
  "https://trades.roblox.com/v1/trades/inbound/count": { count: LISTS.Inbound.length },
  "https://trades.roblox.com/v1/trades/expire-outdated": {},
  "https://trades.roblox.com/v1/trades/*": ({ url }) => ({ previousPageCursor: null, nextPageCursor: null, data: (LISTS[/trades\/(\w+)\?/.exec(url)?.[1]] ?? []).map((t) => t.row) }),
  "https://trades.roblox.com/v2/users/me/can-trade": { userId: ME.id, canTrade: true, tradeEligibility: "Eligible", freeTradesAllowance: { limit: 100, remaining: 96, window: "Month" }, currencyTransferEligibility: { canSend: true, canRequest: false } },
  "https://trades.roblox.com/v2/users/*/tradableItems*": { items: [], nextPageCursor: null, previousPageCursor: null },
  "https://trades.roblox.com/v2/trades/*": ({ url }) => ALL.find((t) => url.endsWith(`/${t.row.id}`))?.detail,
  "https://apis.roblox.com/user-settings-api/v1/user-settings": {},
  "https://privatemessages.roblox.com/v1/messages?*": () => inbox(),
  "https://economy.roblox.com/v2/users/*/transactions*": { previousPageCursor: null, nextPageCursor: null, data: [] },
  "https://apis.roblox.com/marketplace-sales/v1/item/*": publicly,
};
// Roblox's own message about each end of a trade, for the dates
const ended = (t, i) => new Date(Date.parse(t.row.created) + (3 + i * 7) * 3_600_000).toISOString();
const inbox = () => ({ pageNumber: 0, totalPages: 1, totalCollectionSize: LISTS.Completed.length, collection: LISTS.Completed.map((t, i) => ({ id: 5000 - i, sender: { id: 1, name: "Roblox", displayName: "Roblox" }, recipient: user(ME), subject: `Trade with ${t.row.user.name} completed!`, body: "", created: ended(t, i), updated: ended(t, i), isRead: true, isSystemMessage: true, isReportAbuseDisplayed: false })) });
// one browser films many clips and keeps its settings: each starts from these
const START = { "trades.insights": true, "trades.fairBand": 5, "trades.rules": false, "trades.live": false, "trades.blockUser": false, "trades.filter": true, "trades.risk": true, "trades.pills": true, "trades.completedDate": true, "trades.recentItems": true, "trades.rolimons": true,
  "trades.valueBasis": "value", "trades.level": "advanced", "trades.showSerials": true, "trades.robuxAfterTax": true, "trades.check": true, "trades.native": true, "trades.confirm": true, "trades.proof": true, "trades.preview": true, "trades.quick": true,
  "inventory.panel": true, "inventory.archive": true, "inventory.unfavorite": false, "inventory.values": true, "inventory.redesign": false, "inventory.bulkBadges": false, "item.assetTools": true, "item.versions": true, "item.placeVersions": true, "item.storeFavorite": false, "item.offSalePage": true };
/** A scene on Roblox's trades page. */
const SCREEN = { width: 1440, height: 1000 };
const quiet = `.chat-container,#chat-container{display:none!important}`;
const trades = (scene) => ({ page: "/trades", answers, css: quiet, screen: SCREEN, get store() { return { ...rolimons(), ...withRules }; }, ...scene, settings: { ...START, ...scene.settings } });


// ── inventory and favorites ──
/** Hats that Roblox made: [asset id, days ago Milo got it]. */
const HATS = [[607702162, 3], [417457461, 8], [376527115, 12], [2646473721, 15], [1772336109, 19], [48474313, 30], [607700713, 41], [376527500, 52], [18112476810, 60], [3403874988, 71], [376526673, 85], [4047554959, 99], [3033910400, 120], [3438342658, 140], [4391384843, 160], [3033908130, 175]];
const details = async (ids) => (await publicly({ url: "https://catalog.roblox.com/v1/catalog/items/details", method: "POST", body: JSON.stringify({ items: ids.map((id) => ({ id, itemType: "Asset" })) }) })).data;
const inOrder = async (ids) => { const all = await details(ids); return ids.map((id) => all.find((x) => x.id === id)).filter(Boolean); };
/** What Milo owns that is limited: [asset id, serial, days ago]. */
const OWNED = [[SPARKLE, null, 12], [SHADES, null, 40], [KING, 4127, 55], [ICE, null, 70], [FEDORA, null, 90], [VALK, null, 130], [IRON, 812, 200], [TREE, null, 260], [SORCUS, null, 300], [SHAGGY, null, 420], [SHAGGY, null, 421]];
const owner = { userId: ME.id, username: ME.name, buildersClubMembershipType: "None" };
const GAMES_WITH_BADGES = [[245662005, "Jailbreak", 606849621], [703124385, "Tower of Hell", 1962086868], [2440500124, "DOORS", 6516141723]];
const badges = async () => (await Promise.all(GAMES_WITH_BADGES.map(async ([id, name, rootPlaceId]) => (await publicly({ url: `https://badges.roblox.com/v1/universes/${id}/badges?limit=10`, method: "GET" })).data.map((b) => ({ ...b, creator: { id: 1, name: "Roblox", type: "User" }, awarder: { id: rootPlaceId, type: "Place" }, awardingUniverse: { id, name, rootPlaceId } }))))).flat();
const stuff = {
  "https://inventory.roblox.com/v1/users/*/can-view-inventory": { canView: true },
  "https://inventory.roblox.com/v1/users/*/assets/collectibles*": () => ({ previousPageCursor: null, nextPageCursor: null, data: OWNED.map(([assetId, serialNumber, days], i) => ({ userAssetId: 70_000 + i, assetId, name: ITEMS[assetId][0], serialNumber, recentAveragePrice: ITEMS[assetId][1], originalPrice: null, assetStock: ITEMS[assetId][6] ?? null, buildersClubMembershipType: 0, isOnHold: false, created: hours(days * 24), updated: hours(days * 24) })) }),
  "https://inventory.roblox.com/v2/users/*/inventory/8?*": async () => { const all = await inOrder(HATS.map(([id]) => id)); return { previousPageCursor: null, nextPageCursor: null, data: all.map((x, i) => ({ userAssetId: 80_000 + i, assetId: x.id, assetName: x.name, collectibleItemId: null, collectibleItemInstanceId: null, serialNumber: null, owner, created: hours(HATS[i][1] * 24), updated: hours(HATS[i][1] * 24) })) }; },
  "https://catalog.roblox.com/v1/favorites/users/*/favorites/8/assets*": async () => ({ previousPageCursor: null, nextPageCursor: null, data: await inOrder([ICE, 607702162, 48474313, VALK, 1772336109, 2646473721, FEDORA, 376527115, 417457461, 3403874988, 4391384843, 3438342658]) }),
  "https://catalog.roblox.com/v2/recommendations/user-inventory*": { data: [] },
  "https://badges.roblox.com/v1/users/*/badges?*": async () => ({ previousPageCursor: null, nextPageCursor: null, data: await badges() }),
};
const inventory = (scene) => ({ page: `/users/${ME.id}/inventory`, answers: stuff, get store() { return { ...rolimons(), "roxtra.inventory.archive": {} }; }, css: quiet, screen: SCREEN, ...scene, settings: { ...START, ...scene.settings } });

// ── item files ──
const files = { "https://apis.roblox.com/marketplace-items/v1/items/details": publicly, "https://assetdelivery.roblox.com/v2/assetId/*": publicly };
const item = (scene) => ({ page: "/catalog/607702162/Roblox-Baseball-Cap", answers: files, css: quiet, screen: SCREEN, ...scene, settings: { ...START, "items.bundles": false, "items.priceFloor": false, ...scene.settings } });

// ── create.roblox.com ──
// The studio keeps no page of it: the page opens on Home, then this loads the public store page and answers what it asks, without an account.
const FROM_CREATE = { "access-control-allow-origin": "https://create.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "*,content-type,x-csrf-token,authorization,x-api-key", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE" };
export async function openCreate(s, path, own = {}) {
  await s.page.route(/^https?:/, async (route) => {
    const q = route.request(), url = q.url(), method = q.method(), body = q.postData() ?? undefined, json = (o, status = 200) => route.fulfill({ status, headers: { ...FROM_CREATE, "content-type": "application/json" }, body: JSON.stringify(o) }).catch(() => {});
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: FROM_CREATE }).catch(() => {});
    if (url.includes("rbxcdn.com/clips/")) return route.fallback(); // our people
    try {
      const mine = Object.entries(own).find(([part]) => url.includes(part));
      if (mine) { const a = typeof mine[1] === "function" ? await mine[1]({ url, method, body }) : mine[1]; return Buffer.isBuffer(a) ? route.fulfill({ status: 200, headers: { ...FROM_CREATE, "content-type": "image/png" }, body: a }) : json(a); }
      const a = q.resourceType() === "document" ? undefined : await answer({ url, method, body, download });
      if (a !== undefined) return json(a);
      if (!/roblox\.com|rbxcdn\.com/.test(new URL(url).hostname) || url.includes(String(ME.id))) { if (process.env.CREATE_LOG) console.log(`create - ${method} ${url.slice(0, 200)}`); return route.abort().catch(() => {}); }
      const r = await download(url, method === "GET" ? undefined : body ?? "");
      if (process.env.CREATE_LOG && r.status !== 200) console.log(`create ${r.status} ${method} ${url.slice(0, 200)}`);
      // 401 would send the page to the login
      return route.fulfill({ status: r.status === 401 ? 404 : r.status, headers: { ...FROM_CREATE, "content-type": r.type }, body: r.body }).catch(() => {});
    } catch (e) { if (process.env.CREATE_LOG) console.log(`create ! ${url.slice(0, 160)} ${e}`); return route.abort().catch(() => {}); }
  });
  await s.page.goto(`https://create.roblox.com${path}`, { waitUntil: "load", timeout: 25_000 });
}

/** A hat of Milo's own, for its versions. */
const OWN = 376527115, OWN_NAME = "Sea Shell Necklace";
const byMilo = {
  "https://catalog.roblox.com/v1/catalog/items/details": async (q) => { const r = await publicly(q); return { ...r, data: r.data.map((x) => (x.id === OWN ? { ...x, name: OWN_NAME, creatorName: ME.name, creatorTargetId: ME.id, creatorType: "User", creatorHasVerifiedBadge: false } : x)) }; },
  [`https://economy.roblox.com/v2/assets/${OWN}/details`]: async (q) => ({ ...await publicly(q), Name: OWN_NAME, Creator: { Id: ME.id, Name: ME.name, CreatorType: "User", CreatorTargetId: ME.id, HasVerifiedBadge: false } }),
  [`https://develop.roblox.com/v1/assets/${OWN}/saved-versions*`]: () => ({ previousPageCursor: null, nextPageCursor: null, data: [1, 9, 26, 51, 80].map((days, n) => ({ Id: 9000 - n, assetId: OWN, assetVersionNumber: 5 - n, creatorType: "User", creatorTargetId: ME.id, creatingUniverseId: null, created: hours(days * 24), isPublished: !n })) }),
};
const PLACE = 90000000778, UNIVERSE = 90000000777;
/** Milo's own experience on the Creator Hub. */
const milosPlace = {
  [`/v1/assets/${PLACE}/saved-versions`]: () => ({ previousPageCursor: null, nextPageCursor: null, data: [0.2, 1, 3, 4, 8, 13, 21, 30].map((days, n) => ({ Id: 8000 - n, assetId: PLACE, assetVersionNumber: 48 - n, creatorType: "User", creatorTargetId: ME.id, creatingUniverseId: null, created: hours(days * 24), isPublished: [0, 2, 5].includes(n) })) }),
  "develop.roblox.com/v1/assets?": { data: [{ id: PLACE, type: "Place", typeId: 9, name: "Sky Obby", description: "", creator: { type: "User", typeId: 1, targetId: ME.id }, genres: ["All"], created: hours(2000), updated: hours(5), enableComments: false, isCopyingAllowed: false, isPublicDomainEnabled: false, isModerated: false, isVersioningEnabled: true, isArchivable: false, canHaveThumbnail: true }] },
  [`/places/${PLACE}/universe`]: { universeId: UNIVERSE },
  [`develop.roblox.com/v1/universes/${UNIVERSE}/permissions`]: { canManage: true, canCloudEdit: true },
  [`develop.roblox.com/v1/universes/${UNIVERSE}/configuration`]: { id: UNIVERSE, name: "Sky Obby", universeAvatarType: "MorphToR15", genre: "All", isForSale: false, price: 0, studioAccessToApisAllowed: false, privacyType: "Public" },
  [`develop.roblox.com/v1/universes/${UNIVERSE}`]: { id: UNIVERSE, name: "Sky Obby", description: "", isArchived: false, rootPlaceId: PLACE, isActive: true, privacyType: "Public", creatorType: "User", creatorTargetId: ME.id, creatorName: ME.name, created: hours(2000), updated: hours(5) },
  "/v1/games?universeIds": { data: [{ id: UNIVERSE, rootPlaceId: PLACE, name: "Sky Obby", description: "", creator: { id: ME.id, name: ME.name, type: "User", isRNVAccount: false, hasVerifiedBadge: false }, price: null, playing: 3, visits: 5210, maxPlayers: 20, created: hours(2000), updated: hours(5), genre: "All" }] },
  "service-efficiency-api": { isAllowed: true },
};
const create = (path, own, scene) => ({ page: "/home", screen: SCREEN, hold: 700, ...scene, settings: { ...START, ...scene.settings }, async before(s) { await openCreate(s, path, typeof own === "function" ? await own(s) : own); await scene.ready(s); } });

// ── what the scenes do ──
/** Another window size than the file's: a small one puts a panel beside what it is about. */
const size = async (s, width, height) => { const c = await s.ctx.newCDPSession(s.page); await c.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1.5, mobile: false }); await s.wait(400); };
const pictures = (s) => s.page.waitForFunction(() => { const all = [...document.querySelectorAll(".trade-item-card img,.trade-row img")]; return all.length > 3 && all.every((i) => i.complete && i.naturalWidth); }, null, { timeout: 15_000 });
const row = (id) => `.trade-row[data-rx-trade="${id}"]`, CARD = "[data-rx-tn=res]";
/** Opens a trade on Roblox's page and waits until our values stand there. */
const open = async (s, id, tab) => {
  await s.page.locator(".trade-row").first().waitFor({ timeout: 20_000 });
  if (tab) { await s.page.locator(".trade-filter-chips button", { hasText: tab }).click(); await s.wait(1500); }
  await s.page.locator(row(id)).click({ timeout: 15_000 }); await s.page.mouse.move(1300, 160);
  await s.page.locator(CARD).waitFor({ timeout: 15_000 }); await pictures(s); await s.wait(1500);
};
/** Opens the Trade insights panel. */
const panel = async (s, tab) => {
  await s.page.locator(".trade-row").first().waitFor({ timeout: 20_000 }); await pictures(s);
  await s.page.locator("#rx-trades").click({ timeout: 15_000 }); await s.wait(3500);
  if (tab) { await s.page.getByRole("tab", { name: tab }).click(); await s.wait(2500); }
};
const mine = (id) => `[data-list] [data-trade="${id}"]`;
const view = (scene) => trades({ settle: 900, ...scene });

const withRules = { "roxtra.tradeRules@90000000001": { rules: { maxLossPct: 10, protectedAssetIds: [SHADES] }, audit: [], evaluated: [] }, "roxtra.tradeDates@90000000001": {} };
/** The panel fills the corner where "Off" and "On" stand: they go this many pixels to the right. */
const labelRight = (s, by) => s.page.evaluate((n) => { const was = window.__clip.label; window.__clip.label = (text, on, x, y) => was(text, on, x + n, y); }, by);
/** The insights panel, on the left of the window. `top`: where the picture begins. */
const beside = (scene) => view({ ...scene, async before(s) { await panel(s, scene.tab); await scene.ready?.(s); const w = scene.wide ?? 640; await s.frame({ x: 0, y: scene.top ?? 60, width: w, height: w / 1.6 }, { wide: w, pad: 0 }); await labelRight(s, 390); await s.spot(s.page.getByRole("dialog"), 0); } });
/** The opened trade on Roblox's page. */
const opened = (id, scene) => view({ pointer: false, ...scene, async before(s) {
  await open(s, id, scene.chips); await scene.ready?.(s);
  const at = scene.see ?? CARD, y = (await s.page.locator(at).last().boundingBox()).y; // the wheel takes it to `top`
  await s.page.mouse.move(900, 500); await s.page.mouse.wheel(0, y - (scene.top ?? 120)); await s.page.mouse.move(1390, 500); await s.wait(700);
  const b = await s.page.locator(at).last().boundingBox(), w = scene.wide ?? 656; // "Off" and "On" stand in the gap on the left
  await s.frame({ x: scene.left ?? b.x - 72, y: b.y - (scene.above ?? 14), width: w, height: w / 1.6 }, { wide: w, pad: 0 }); if (scene.label) await labelRight(s, scene.label);
} });

const browse = async (s) => { await s.page.locator("#rx-inv-open").click({ timeout: 15_000 }); await s.wait(4000); };

export default {
  "trades.insights": view({ off: false, async before(s) { await open(s, 900105); await s.frame({ x: 0, y: 60, width: 900, height: 562 }, { wide: 900, pad: 0 }); }, async play(s) { await s.click("#rx-trades", 700); await s.wait(1300); await s.click(`${mine(900104)} .top`, 700); await s.wait(1900); } }),
  "trades.fairBand": view({ async before(s) { await open(s, 900105); await s.set({ "trades.fairBand": 2 }); await s.frame({ x: 300, y: 508, width: 680, height: 425 }, { wide: 680, pad: 0 }); await labelRight(s, 385); }, off: false, async play(s) { await s.label("2%", true); await s.wait(1100); await s.set({ "trades.fairBand": 5 }); await s.label("5%", true); await s.wait(1200); await s.set({ "trades.fairBand": 25 }); await s.label("25%", true); await s.wait(1000); } }),
  "trades.rules": beside({ top: 110, async play(s) { await s.wait(900); await s.on(); await s.wait(2200); } }),
  "trades.live": beside({ top: 110, settings: { "trades.rules": true }, async play(s) { await s.wait(900); await s.on(); await s.wait(2200); } }),
  "trades.blockUser": beside({ top: 440, async ready(s) { await s.page.locator(`${mine(900104)} .top`).click(); await s.wait(2500); }, async play(s) { await s.wait(900); await s.on(); await s.wait(2000); } }),
  "trades.filter": beside({ off: false, async play(s) { await s.click(s.page.getByPlaceholder("Player, item or ID"), 600); await s.type("valk", 130); await s.wait(1800); } }),
  "trades.pills": beside({ async play(s) { await s.wait(900); await s.on(); await s.wait(1800); } }),
  "trades.rolimons": beside({ top: 440, async ready(s) { await s.page.locator(`${mine(900102)} .top`).click(); await s.wait(2500); }, async play(s) { await s.wait(1000); await s.on(); await s.wait(2200); } }),
  "trades.completedDate": beside({ top: 320, tab: "Completed", off: false, async play(s) { await s.click(s.page.getByRole("button", { name: /Find completed dates/ }), 700); await s.page.getByText(/^Found \d/).first().waitFor({ timeout: 6000 }).catch(() => {}); await s.wait(1800); } }),
  "trades.recentItems": beside({ top: 380, tab: "Completed", off: false, async play(s) { await s.click(s.page.getByText("Recent trade items"), 600); await s.wait(1200); await s.click("button[data-asset='1365767']", 600); await s.wait(1500); } }),
  "trades.native": opened(900104, { see: ".trade-list-detail-offer", wide: 860, above: 6, settings: { "trades.risk": false }, async play(s) { await s.wait(1000); await s.on(); await s.wait(2300); } }),
  "trades.level": opened(900103, { off: false, wide: 820, left: 640, settings: { "trades.level": "beginner", "trades.risk": false }, async play(s) { for (const [v, name] of [["beginner", "Beginner"], ["advanced", "Advanced"], ["expert", "Expert"]]) { await s.set({ "trades.level": v }); await s.label(name, true); await s.wait(1500); } } }),
  "trades.valueBasis": opened(900103, { off: false, wide: 760, label: 330, async play(s) { for (const [v, name] of [["value", "Rolimons Value"], ["rap", "RAP"]]) { await s.set({ "trades.valueBasis": v }); await s.label(name, true); await s.wait(1900); } } }),
  "trades.showSerials": opened(900105, { settings: { "trades.risk": false, "trades.check": false }, async play(s) { await s.wait(1000); await s.on(); await s.wait(1900); } }),
  "trades.robuxAfterTax": opened(900104, { async play(s) { await s.wait(1100); await s.on(); await s.wait(1900); } }),
  "trades.check": opened(900105, { top: 190, async play(s) { await s.wait(900); await s.on(); await s.wait(1900); } }),
  "trades.risk": opened(900102, { settings: { "trades.check": false }, top: 190, wide: 730, async play(s) { await s.wait(900); await s.on(); await s.wait(2400); } }),
  "trades.preview": view({ off: false, async before(s) { await open(s, 900105); await s.frame({ x: 300, y: 498, width: 720, height: 450 }, { wide: 720, pad: 0 }); }, async play(s) { await s.move(row(900104), 800, 0.4); await s.wait(2600); } }),
  "trades.quick": view({ async before(s) { await open(s, 900105); await s.frame({ x: 300, y: 498, width: 720, height: 450 }, { wide: 720, pad: 0 }); }, async play(s) { await s.move(row(900104), 500, 0.4); await s.wait(1300); await s.move({ x: 480, y: 470 }, 350); await s.on(); await s.wait(500); await s.move(row(900104), 450, 0.4); await s.wait(1000); await s.move({ x: 745, y: 860 }, 600); await s.wait(700); } }),
  "trades.confirm": opened(900104, { off: false, pointer: true, see: ".trade-buttons", top: 660, above: 410, left: 460, wide: 840, async play(s) { await s.click(s.page.locator(".trade-buttons button").first(), 700); await s.wait(2600); } }),
  "trades.proof": opened(900085, { chips: "Completed", pointer: true, top: 200, async play(s) {
    await s.wait(700); await s.on(); await s.wait(700);
    const saved = s.page.waitForEvent("download"); await s.click(s.page.getByRole("button", { name: "Save proof picture" }), 600);
    const png = fs.readFileSync(await (await saved).path()).toString("base64"); await s.wait(500);
    // the file that was saved, as somebody sees it who opens it
    await s.page.evaluate((src) => { const i = document.createElement("img"); i.src = `data:image/png;base64,${src}`; i.style.cssText = "position:fixed;left:1000px;top:383px;translate:-50% -50%;max-width:560px;max-height:340px;border-radius:10px;box-shadow:0 0 0 2000px #000b,0 8px 40px #000;z-index:99999"; document.body.append(i); i.animate({ opacity: [0, 1] }, 250); }, png);
    await s.wait(2300); } }),
  "inventory.panel": inventory({ off: false, settings: { "inventory.values": false }, async before(s) { await s.page.locator("#rx-inv-open").waitFor(); await s.wait(2500); await s.frame({ x: 150, y: 20, width: 1130, height: 706 }, { wide: 1130, pad: 0 }); }, async play(s) { await s.click("#rx-inv-open", 600); await s.wait(1700); await s.click(s.page.getByPlaceholder("Search name, creator, ID or serial"), 500); await s.type("fedora", 90); await s.wait(1300); } }),
  "inventory.values": inventory({ off: false, async before(s) { await s.page.locator("#rx-inv-open").waitFor(); await s.wait(2500); await s.frame({ x: 150, y: 30, width: 900, height: 562 }, { wide: 900, pad: 0 }); }, async play(s) { await s.click("#rx-inv-open", 700); await s.wait(3300); } }),
  "inventory.archive": inventory({ off: false, settings: { "inventory.values": false }, async before(s) { await browse(s); const b = await s.page.getByRole("button", { name: "Hide", exact: true }).first().boundingBox(); await s.frame({ x: 150, y: b.y - 100, width: 800, height: 500 }, { wide: 800, pad: 0 }); }, async play(s) { await s.click(s.page.getByRole("button", { name: "Hide", exact: true }).nth(1), 700); await s.wait(2400); } }),
  "inventory.unfavorite": inventory({ page: `/users/${ME.id}/favorites`, settings: { "inventory.unfavorite": true }, off: false, async before(s) { await browse(s); await s.frame({ x: 155, y: 180, width: 920, height: 575 }, { wide: 920, pad: 0 }); }, async play(s) { await s.click(s.page.getByRole("button", { name: "Remove from favorites" }).nth(1), 700); await s.wait(2400); } }),
  "inventory.redesign": inventory({ pointer: false, async before(s) { await s.page.locator("#rx-inv-open").waitFor(); await s.wait(2500); await s.frame({ x: 330, y: 40, width: 1080, height: 675 }, { wide: 1080, pad: 0 }); }, async play(s) { await s.wait(1100); await s.on({ "inventory.redesign": true, "inventory.panel": false }); await s.set({ "inventory.panel": true }); await s.wait(3000); } }),
  "inventory.bulkBadges": inventory({ page: `/users/${ME.id}/inventory#!/badges`, settings: { "inventory.bulkBadges": true }, off: false, async before(s) { await size(s, 1440, 580); await s.page.locator("#rx-badges-remove").waitFor(); await s.wait(2500); await s.frame({ x: 330, y: 0, width: 900, height: 562 }, { wide: 900, pad: 0 }); }, async play(s) { await s.click("#rx-badges-remove", 600); await s.wait(1300); for (const y of [204, 260, 316]) await s.click({ x: 507, y }, 280); await s.wait(1300); } }),
  "item.assetTools": item({ async before(s) { await s.page.locator("#rx-item-tools").waitFor({ timeout: 15_000 }); await s.wait(3000); await s.frame({ x: 310, y: 198, width: 1060, height: 662 }, { wide: 1060, pad: 0 }); await labelRight(s, 480); }, async play(s) { await s.wait(700); await s.on(); await s.wait(1000); await s.click(s.page.getByRole("button", { name: "Explorer", exact: true }).last(), 700); await s.wait(900); await s.click(s.page.getByText("Handle", { exact: true }).last(), 500); await s.wait(1400); } }),
  "item.versions": item({ page: `/catalog/${OWN}/Sea-Shell-Necklace`, answers: { ...files, ...byMilo }, async before(s) { await s.page.getByRole("button", { name: "Versions" }).waitFor({ timeout: 15_000 }); await s.wait(2500); await s.page.mouse.move(900, 500); await s.page.mouse.wheel(0, 300); await s.wait(600); const b = await s.page.getByRole("button", { name: "Versions" }).boundingBox(); await s.frame({ x: 385, y: b.y - 26, width: 950, height: 594 }, { wide: 950, pad: 0 }); }, async play(s) { await s.wait(700); await s.on(); await s.wait(900); await s.click(s.page.getByRole("button", { name: "Versions" }), 700); await s.wait(2000); } }),
  "item.placeVersions": create(`/dashboard/creations/experiences/${UNIVERSE}/places/${PLACE}/version-history`, milosPlace, { async ready(s) { await s.page.locator("[data-testid^=version-history-]").first().waitFor({ timeout: 20_000 }); await s.wait(2000); await s.frame({ x: 560, y: 365, width: 860, height: 537 }, { wide: 860, pad: 0 }); await labelRight(s, 480); }, async play(s) { await s.wait(900); await s.on(); await s.wait(900); await s.move(s.page.getByRole("button", { name: "Download" }).nth(2), 700); await s.wait(1000); } }),
  "item.storeFavorite": create("/store/asset/6418230807/Police-Car", { "/count": 1840, "/favorite": {}, "/v1/saves": { isSaved: false }, "/is-owned": () => false, "check-permissions": { results: [{ value: { status: "HasPermission" } }] }, "creator-store-products": { purchasable: true, published: true, basePrice: { currencyCode: "USD", quantity: { significand: 0, exponent: 0 } } } }, { settings: { "item.storeFavorite": true }, async ready(s) { await s.page.locator("[data-rx=store-favorite]").waitFor({ timeout: 25_000 }); await s.wait(6000); await s.frame({ x: 710, y: 140, width: 700, height: 437 }, { wide: 700, pad: 0 }); }, async play(s) { await s.wait(1000); await s.on(); await s.wait(700); await s.move("[data-rx=store-favorite]", 700); await s.wait(1200); } }),
  // item.animPreview: Roblox plays Animated Images itself now, so the feature adds nothing to film
  "item.offSalePage": create("/store/asset/1818/Crossroads", {}, { settings: { "item.assetTools": false }, async ready(s) { await s.page.locator("#rx-offsale").waitFor({ timeout: 30_000 }); await s.wait(2500); await s.frame({ x: 460, y: 150, width: 960, height: 600 }, { wide: 960, pad: 0 }); }, async play(s) { await s.wait(1200); await s.on(); await s.wait(2400); } }),
};
