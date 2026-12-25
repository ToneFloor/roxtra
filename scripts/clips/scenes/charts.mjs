// Clips for the game rows of Charts, and for badges and passes on a game's page. What a scene can do: ../studio.mjs.
import { FRIENDS, ME } from "../people.mjs";
import { download } from "../studio.mjs";
import { gamePage } from "./game.mjs";

const json = async (url, body) => JSON.parse((await download(url, body)).body);

// ── Charts ──
const item = (universeId, rootPlaceId, name, note = "") => ({ universeId, rootPlaceId, name, note, addedAt: 1_790_000_000_000 });
const LISTS = { [`roxtra.playlists@${ME.id}`]: { version: 1, bookmarksMigrated: true, lists: [
  { id: "bookmarks", name: "Bookmarks", createdAt: 1, items: [item(994732206, 2753915549, "Blox Fruits"), item(601130232, 1537690962, "Bee Swarm Simulator")] },
  { id: "p1", name: "With friends", createdAt: 2, items: [item(2440500124, 6516141723, "DOORS", "Juno wants to try the Mines"), item(245662005, 606849621, "Jailbreak", "Saturday heists"), item(66654135, 142823291, "Murder Mystery 2"), item(703124385, 1962086868, "Tower of Hell", "Race Theo to the top")] },
  { id: "p2", name: "Chill evening", createdAt: 3, items: [item(1686885941, 4924922222, "Brookhaven RP"), item(88070565, 185655149, "Welcome to Bloxburg"), item(383310974, 920587237, "Adopt Me!")] },
] } };

/** Roblox's own rows, the named ones first. One fixed address: the page's own has the computer and a new session in it each time. */
const rows = (...first) => async ({ url }) => {
  const next = new URL(url).searchParams.get("sortsPageToken"), get = (token) => json(`https://apis.roblox.com/explore-api/v1/get-sorts?sessionId=clips${token ? `&sortsPageToken=${encodeURIComponent(token)}` : ""}`), page = await get(next);
  if (next) return page;
  const all = [...page.sorts, ...(await get(page.nextSortsPageToken)).sorts], top = first.map((id) => all.find((s) => s.sortId === id)), games = page.sorts.filter((s) => s.contentType === "Games" && !top.includes(s));
  return { ...page, sorts: [...page.sorts.filter((s) => s.contentType !== "Games"), ...top, ...games] };
};
const PAID = { "https://games.roblox.com/v1/games/multiget-playability-status*": ({ url }) => new URL(url).searchParams.get("universeIds").split(",").map((id) => ({ playabilityStatus: "PurchaseRequired", isPlayable: false, universeId: Number(id) })) };
/** All clips of a file are filmed in one browser: every scene starts from the same settings and lists. */
const DEFAULTS = { "discover.quickPlay": true, "discover.quickPlayPrivate": true, "discover.tileButtons": true, "discover.tilePlay": true, "discover.tileInfo": false, "discover.tilePlaylist": false, "discover.tileHide": false, "discover.tileServers": false, "discover.tileRandom": false, "discover.tileFriends": false,
  "discover.likeRatio": true, "discover.chartTools": true, "discover.hide": true, "discover.playlists": true, "discover.roulette": true, "discover.simple": false, "games.paidPrice": true,
  "games.badges": true, "games.badgeTab": false, "games.hiddenBadges": true, "games.badgeSort": true, "games.badgeDate": true, "games.badgeOwnership": true, "games.badgeGrid": true, "games.compactBadges": true, "games.badgeQuota": false,
  "store.passes": true, "store.saleFilter": true, "store.shopWidgets": true, "store.offers": true, "store.spent": false };
const fresh = (scene) => ({ ...scene, settings: { ...DEFAULTS, ...scene.settings }, store: { ...LISTS, [`roxtra.hiddenGames@${ME.id}`]: { version: 1, items: {}, keywords: [], creators: [] } } });
const charts = (scene, ...first) => fresh({ page: "/charts", at: [0, 0], css: ".games-list-container~.games-list-container{pointer-events:none}" /* the pointer starts there */, crf: 42, ...scene, answers: { "https://apis.roblox.com/explore-api/v1/get-sorts*": rows(...(first.length ? first : ["top-playing-now", "top-revisited"])), ...PAID, ...scene.answers } });
const card = (n) => `li.game-card >> nth=${n - 1}`, tool = (name) => (s) => s.page.getByRole("button", { name }).first();
/** Every picture on the screen is there. */
const pictures = async (s) => { await s.page.waitForFunction(() => { const all = [...document.images].filter((i) => { const r = i.getBoundingClientRect(); return r.width > 30 && r.x > 300 && r.top < innerHeight && r.bottom > 0; }); return all.length > 2 && all.every((i) => i.complete && i.naturalWidth); }, null, { timeout: 12_000 }).catch(() => {}); await s.wait(1500); };
/** The cards of the first row are there. */
const loaded = async (s) => { await s.page.locator(card(6)).waitFor({ timeout: 20_000 }); await pictures(s); };
const ROW = { x: 322, y: 206, width: 10, height: 10 }, TOP = { x: 322, y: 140, width: 10, height: 10 };
const NO_TOOLS = { "discover.chartTools": false, "discover.playlists": false, "discover.hide": false, "discover.roulette": false };
const NO_TILE = { "discover.playlists": false, "discover.hide": false };
/** The browser draws hover texts (`title`) outside the page, where no film sees them: the same text, drawn where it would be. Nothing without a `title`. */
const hoverText = (s, target) => target.evaluate((el) => {
  document.getElementById("clip-title")?.remove();
  const text = el.closest("[title]")?.title, r = el.getBoundingClientRect();
  if (!text) return;
  const t = Object.assign(document.createElement("div"), { id: "clip-title", textContent: text });
  t.style.cssText = `position:fixed;z-index:99999;left:${r.x + r.width / 2 + 8}px;top:${r.y + r.height / 2 + 22}px;padding:6px 9px;border:1px solid #5b5e66;border-radius:5px;background:#2b2b2b;color:#fff;font:14px/19px "Segoe UI",Arial,sans-serif;box-shadow:0 2px 8px #0008`;
  document.body.append(t);
});
/** The label first: on a busy computer it would come after the change. */
const on = async (s) => { await s.label("On", true); await s.on(); };
const rating = (s, n) => s.page.locator(card(n)).locator(".vote-percentage-label");
/** Off: nothing on the first card. On: the buttons on the second and third. */
const hovers = async (s) => { await s.move(card(1), 700); await s.wait(800); await on(s); await s.move(card(2), 600); await s.wait(1000); await s.move(card(3), 500); await s.wait(800); };
/** Points at a card, then at the button on it. */
const reach = (n, label, press) => async (s) => { await s.move(card(n), 700); await s.wait(350); const b = s.page.locator(`.rx-tb [aria-label="${label}"]`).first(); if (press) await s.click(b, 400); else await s.move(b, 400); await s.wait(1700); };
const [JUNO, , NOVA] = FRIENDS;
const server = (vipServerId, name, p, playing) => ({ vipServerId, name, playing, maxPlayers: 12, playerTokens: [], players: [], accessCode: `clip-code-${vipServerId}`, owner: { id: p.id, name: p.name, displayName: p.display, hasVerifiedBadge: false } });
const PRIVATE = { "https://games.roblox.com/v1/games/*/private-servers*": { previousPageCursor: null, nextPageCursor: null, gameJoinRestricted: false, data: [server(7101, "Milo's sea crew", ME, 3), server(7102, "Juno's boss raids", JUNO, 5), server(7103, "Fruit trading", NOVA, 2)] } };

// ── badges and passes on the page of DOORS ──
const DOORS = 2440500124, page = "/games/6516141723/DOORS", open = ({ url }) => json(url);
/** Made up: what Milo has earned, and when. The badges are real ones. */
const EARNED = { 2127715318: "2025-08-02", 2127965664: "2025-08-03", 2127965819: "2025-08-09", 2127965852: "2025-08-02", 2127965866: "2025-10-18", 2127965932: "2025-08-02", 2127965951: "2025-08-05", 2127965976: "2025-08-05", 2127966009: "2025-09-14", 2127966055: "2025-08-03", 2127966064: "2025-08-03", 2133599061: "2025-08-16", 2133600691: "2025-08-16", 2133601267: "2026-01-11", 1381568812418413: "2026-07-25", 3037366308820165: "2026-07-19", 2151004643: "2026-03-28" };
/** Two that the game's list does not show in the clip of "Find hidden badges". */
const GONE = [2133601671, 2133601772];
const BADGES = { "https://badges.roblox.com/v1/users/*/badges/awarded-dates*": ({ url }) => ({ data: new URL(url).searchParams.get("badgeIds").split(",").filter((id) => EARNED[id] || GONE.includes(Number(id))).map((id) => ({ badgeId: Number(id), awardedDate: `${EARNED[id] ?? "2025-11-08"}T19:24:00Z` })) }), "https://badges.roblox.com/v1/universes/*/free-badges-quota": () => 4 };
const UNLISTED = {
  "https://badges.roblox.com/v1/universes/*/badges*": async (q) => { const r = await open(q); return { ...r, nextPageCursor: null, data: r.data.filter((b) => !GONE.includes(b.id)) }; },
  "https://badges.roblox.com/v1/users/*/badges?*": async () => ({ previousPageCursor: null, nextPageCursor: null, data: (await json(`https://badges.roblox.com/v1/universes/${DOORS}/badges?limit=100&sortOrder=Asc`)).data.filter((b) => EARNED[b.id] || GONE.includes(b.id)).map((b) => ({ ...b, awarder: { id: 6516141723, type: "Place" } })) }),
  "https://develop.roblox.com/v2/universes/*/places*": { previousPageCursor: null, nextPageCursor: null, data: [{ id: 6516141723, universeId: DOORS, name: "DOORS" }] },
};
const passes = async () => (await json(`https://apis.roblox.com/game-passes/v1/universes/${DOORS}/game-passes?pageSize=100&passView=Full`)).gamePasses;
const products = async () => (await json(`https://apis.roblox.com/developer-products/v2/universes/${DOORS}/developerproducts?limit=400`)).developerProducts;
const group = async (name, test) => ({ name, items: (await products()).filter((p) => test.test(p.Name)).map((p) => ({ id: p.ProductId, type: "Product" })) });
const STORE = {
  "https://apis.roblox.com/developer-products/v2/universes/*": open,
  // Roblox's own cards in the tab
  "https://apis.roblox.com/experience-store/v2/universes/*/store": async () => ({ unavailableProductTypes: [], sections: [{ id: "passes", title: "Passes", items: (await passes()).filter((p) => p.isForSale).map((p) => ({ id: String(p.id), productType: "GamePass", productId: String(p.productId), name: p.displayName, iconImageAssetId: p.displayIconImageAssetId, priceInRobux: p.price, basePriceInRobux: p.price, priceDiscountDetails: [], isOwned: false })) }] }),
  "https://apis.roblox.com/v1/subscriptions/metadata": {},
  "https://apis.roblox.com/checkout/v1/offers*": { offers: [] },
  "https://apis.roblox.com/marketplace-widgets/v1/widgets/shop-widgets*": async () => ({ categories: await Promise.all([group("Revives", /^(\d+ )?REVIVE/), group("Knobs", /^KNOBS \(\d/), group("Boosts", /KNOB.* BOOST/), group("Stardust", /^\d+ Stardust/), group("Gifts", /^GIFT/)]) }),
};
const OFFERS = { "https://apis.roblox.com/checkout/v1/offers*": () => ({ offers: [{ offerStatus: "AVAILABLE", expirationTimeInUTC: new Date(Date.now() + 5 * 86_400_000).toISOString(), presentationData: [{ type: "BANNER", banner: { title: "20% off your next purchase", modal: { body: "For passes and items inside games." } } }] }] }) };
/** The column as wide as in a smaller window, so that a whole row fits in the picture. */
const NARROW = ".game-badges-list,#rx-hb,#store{max-width:780px}#store{padding-bottom:700px}#chat-container{display:none!important}";
const game = (scene) => fresh({ page, css: NARROW, ...scene, answers: { ...gamePage, ...BADGES, ...STORE, ...scene.answers } });
/** Scrolls until `target` is `top` px below the top of the window. */
const under = async (s, target, top) => { const at = s.page.locator(target).first(); await at.waitFor({ state: "attached", timeout: 20_000 }); await at.evaluate((el, t) => scrollBy({ top: el.getBoundingClientRect().top - t, behavior: "instant" }), top); await s.wait(1500); await at.evaluate((el, t) => scrollBy({ top: el.getBoundingClientRect().top - t, behavior: "instant" }), top); };
const LIST = ".game-badges-list", badges = (scene) => game({ see: { x: 386, y: 98, width: 10, height: 10 }, at: [0, 0], wide: 836, async before(s) { await under(s, `${LIST} .badge-row`, 200); await under(s, LIST, 90); await pictures(s); }, ...scene });
const tab = (s, name) => s.page.locator(".rbx-tab").filter({ hasText: name }).first();
const openStore = async (s) => { await tab(s, "Store").waitFor({ timeout: 20_000 }); await s.wait(1500); await tab(s, "Store").click(); await s.page.locator("#store .store-card, #store .section-content-off").first().waitFor({ timeout: 20_000 }); await s.wait(1500); await under(s, "#store", 84); await pictures(s); };
/** Chooses in the menu "Sale filter" of the passes. */
const pickSale = async (s, name, click) => { await click(s.page.locator("#store").getByRole("button", { name: /^Sale filter/ }).first()); await s.wait(400); await click(s.page.getByRole("option", { name, exact: true })); };
const store = (scene) => game({ see: { x: 386, y: 98, width: 10, height: 10 }, at: [0, 0], wide: 836, off: false, before: openStore, ...scene });
/** Developer products are open and on top. */
const shop = (scene) => store({ ...scene, async before(s) { await tab(s, "Store").waitFor({ timeout: 20_000 }); await s.wait(1500); await tab(s, "Store").click(); await tool("Developer products")(s).click({ timeout: 20_000 }); await s.page.getByRole("region", { name: "Developer products" }).waitFor({ timeout: 20_000 }); await s.wait(3000); await under(s, 'section[aria-label="Developer products"]', 90); await pictures(s); } });
const switched = (a = 1200, b = 1900) => async (s) => { await s.wait(a); await on(s); await s.wait(b); };

export default {
  "discover.quickPlay": charts({ see: ROW, wide: 620, settings: { "discover.tileButtons": false, "discover.quickPlayPrivate": false, ...NO_TILE }, before: loaded, play: hovers }),
  "discover.quickPlayPrivate": charts({ see: TOP, wide: 760, off: false, settings: { "discover.quickPlayPrivate": true, ...NO_TILE }, answers: PRIVATE, before: loaded, play: reach(3, "Private servers", true) }),
  "discover.tileButtons": charts({ see: ROW, wide: 620, settings: { ...NO_TILE, "discover.quickPlay": false, "discover.tileInfo": true, "discover.tilePlaylist": true, "discover.tileHide": true, "discover.tileServers": true, "discover.tileRandom": true }, before: loaded, play: hovers }),
  "discover.tilePlay": charts({ see: ROW, wide: 620, settings: { "discover.quickPlayPrivate": false, ...NO_TILE }, before: loaded, play: hovers }),
  "discover.tileInfo": charts({ see: TOP, wide: 760, off: false, settings: { "discover.tileInfo": true, ...NO_TILE }, before: loaded, play: reach(3, "Game info", true) }),
  "discover.tilePlaylist": charts({ see: TOP, wide: 760, off: false, settings: { "discover.tilePlaylist": true, "discover.hide": false }, before: loaded, async play(s) { await reach(3, "Add to playlist", true)(s); await s.click(s.page.getByRole("checkbox", { name: "With friends" }), 500); await s.wait(700); } }),
  "discover.tileHide": charts({ see: ROW, wide: 760, off: false, settings: { "discover.tileHide": true, "discover.playlists": false }, before: loaded, play: reach(2, "Hide this game", true) }),
  "discover.tileServers": charts({ see: ROW, wide: 620, off: false, settings: { "discover.tileServers": true, ...NO_TILE }, before: loaded, play: reach(3, "View servers") }),
  "discover.tileRandom": charts({ see: ROW, wide: 620, off: false, settings: { "discover.tileRandom": true, ...NO_TILE }, before: loaded, play: reach(3, "Join a random server") }),
  "discover.likeRatio": charts({ see: ROW, wide: 620, settings: { ...NO_TILE, "discover.tileButtons": false, "discover.quickPlay": false }, before: loaded, async play(s) { await s.move(rating(s, 1), 700); await hoverText(s, rating(s, 1)); await s.wait(800); await on(s); await s.wait(600); await s.move(rating(s, 2), 500); await s.wait(300); await hoverText(s, rating(s, 2)); await s.wait(1600); } }),
  "discover.chartTools": charts({ see: TOP, wide: 860, off: false, before: loaded, async play(s) { await s.click(tool(/^Filter/)(s), 700); await s.wait(300); await s.click(s.page.getByLabel("Min rating (%)"), 500); await s.type("92", 120); await s.wait(700); await s.page.keyboard.press("Escape"); await s.wait(1500); } }),
  "discover.hide": charts({ see: TOP, wide: 760, off: false, settings: { "discover.playlists": false }, before: loaded, async play(s) { await s.move(card(2), 700); await s.wait(400); await s.click(tool(/^Hide .*Steal An Egg/)(s), 400); await s.wait(1600); } }),
  "discover.playlists": charts({ see: { x: 720, y: 450, width: 10, height: 10 }, at: [0.5, 0.5], wide: 1040, off: false, async before(s) { await loaded(s); await tool(/^Playlists/)(s).click(); for (const name of [/^Chill evening/, /^With friends/, /^Bookmarks/]) { await tool(name)(s).click(); await s.wait(2000); } }, async play(s) { await s.click(tool(/^With friends/)(s), 700); await s.wait(1500); await s.click(tool(/^Chill evening/)(s), 500); await s.wait(1000); } }),
  "discover.roulette": charts({ see: { x: 720, y: 400, width: 10, height: 10 }, at: [0.5, 0.5], wide: 900, off: false, before: loaded, async play(s) { await s.click(tool("Roulette")(s), 700); await s.wait(700); await s.click(tool("Spin")(s), 600); await s.wait(2200); } }),
  "discover.simple": charts({ see: { x: 322, y: 90, width: 10, height: 10 }, wide: 800, settings: NO_TOOLS, before: loaded, pointer: false, play: switched() }),
  "games.paidPrice": charts({ see: ROW, wide: 680, before: loaded, pointer: false, play: switched() }, "top-paid-access", "top-playing-now"),
  // Home: the friends row says who plays what
  "discover.tileFriends": fresh({ page: "/home", settings: { "discover.tileFriends": true }, off: false, wide: 620, at: [0.2, 0.5], async before(s) { const t = s.page.locator('li.game-card:has(a[id="245662005"])').first(); await t.waitFor({ timeout: 20_000 }); await t.scrollIntoViewIfNeeded(); await pictures(s); await s.frame(t); }, async play(s) { for (const id of [245662005, 2440500124]) { await s.move(`li.game-card:has(a[id="${id}"])`, 700); await s.wait(1200); } } }),

  "games.badges": badges({ pointer: false, play: switched(1400, 2200) }),
  "games.badgeTab": badges({ wide: 1000, see: { x: 386, y: 98, width: 10, height: 10 }, async before(s) { await under(s, `${LIST} .badge-row`, 200); await under(s, ".rbx-tab", 84); await pictures(s); }, async play(s) { await s.wait(1000); await on(s); await s.wait(700); await s.click(tab(s, "Badges"), 600); await s.wait(1600); } }),
  "games.hiddenBadges": badges({ off: false, answers: UNLISTED, async before(s) { await under(s, "#rx-hb", 500); await pictures(s); await under(s, "#rx-hb", 300); }, see: { x: 386, y: 230, width: 10, height: 10 }, wide: 620, async play(s) { await s.click(tool("Find hidden badges")(s), 700); await s.wait(2200); } }),
  "games.badgeSort": badges({ off: false, async play(s) { await s.click(s.page.locator(".rx-bsort").getByRole("button"), 700); await s.wait(500); await s.click(s.page.getByRole("option", { name: "Rarest" }), 600); await s.wait(1700); await s.page.evaluate(() => localStorage.removeItem("rx.badgeSort")); } }),
  "games.badgeDate": badges({ settings: { "games.badgeOwnership": false }, pointer: false, play: switched() }),
  "games.badgeOwnership": badges({ settings: { "games.badgeDate": false }, pointer: false, play: switched() }),
  "games.badgeGrid": badges({ off: false, async play(s) { await s.wait(500); await s.click(s.page.getByRole("radio", { name: "Grid" }).or(tool("Grid")(s)).first(), 700); await s.wait(1700); await s.page.evaluate(() => localStorage.removeItem("rx.badgeLayout")); } }),
  "games.compactBadges": badges({ wide: 790, settings: { "games.badgeOwnership": false, "games.badgeDate": false, "games.badgeSort": false, "games.badgeGrid": false }, pointer: false, play: switched() }),
  "games.badgeQuota": game({ css: "#chat-container{display:none!important}", wide: 560, at: [1, 0.5], spot: "ul.game-stat-container", async before(s) { await under(s, "ul.game-stat-container", 400); await pictures(s); await s.frame("ul.game-stat-container"); }, async play(s) { await s.wait(1100); await on(s); await s.wait(600); await s.spot(".rx-bq"); await s.wait(1500); }, pointer: false }),

  "store.passes": shop({ async play(s) { const part = s.page.getByRole("region", { name: "Developer products" }); await s.click(part.getByPlaceholder(/^Search/), 600); await s.type("revive", 90); await s.wait(1700); } }),
  "store.saleFilter": store({ async before(s) { await openStore(s); await pickSale(s, "Off sale", (t) => t.click()); await s.wait(2500); await pickSale(s, "On sale", (t) => t.click()); await s.wait(800); }, async play(s) { await pickSale(s, "All", (t) => s.click(t, 650)); await s.wait(1800); } }),
  "store.shopWidgets": shop({ async play(s) { await s.click(s.page.getByRole("group", { name: "In-game shop" }).getByRole("button", { name: /^Revives/ }), 700); await s.wait(1200); await s.click(s.page.getByRole("group", { name: "In-game shop" }).getByRole("button", { name: /^Stardust/ }), 500); await s.wait(1300); } }),
  "store.offers": store({ off: true, answers: OFFERS, pointer: false, play: switched() }),
};
