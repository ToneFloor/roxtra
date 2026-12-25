// Clips for the game page. What a scene can do: ../studio.mjs.
import { GAMES, hours, wearing } from "../answers.mjs";
import { FRIENDS, ME, OTHERS } from "../people.mjs";
import { download } from "../studio.mjs";

const DOORS = 2440500124, PLACE = 6516141723, page = `/games/${PLACE}/DOORS`;
const text = async (url, body) => String((await download(url, body)).body), json = async (url, body) => JSON.parse(await text(url, body));
/** Asked from Roblox without an account, once. */
const open = ({ url, method, body }) => json(url, method === "POST" ? body ?? "" : undefined);

/** Everything the page of DOORS asks and answers.mjs does not know. Details, votes, media, badges, passes, places and servers download there. */
export const gamePage = {
  "https://games.roblox.com/v1/games/multiget-playability-status*": ({ url }) => new URL(url).searchParams.get("universeIds").split(",").map((id) => ({ playabilityStatus: "Playable", isPlayable: true, universeId: Number(id), unplayableDisplayText: null, playableUxTreatment: null, upsellUxTreatment: null, privatePlaytestInfo: null })),
  "https://apis.roblox.com/music-discovery/v1/experience-songs*": open,
  "https://avatar.roblox.com/v1/game-start-info*": open,
  "https://apis.roblox.com/experience-guidelines-api/experience-guidelines/get-age-recommendation": open,
  // a page of HTML, but a scene can only answer JSON: Roblox's reader makes text of it again
  "https://www.roblox.com/games/votingservice/*": async ({ url }) => (await text(url)).replace('data-user-authenticated="false"', 'data-user-authenticated="true"'),
  "https://games.roblox.com/v1/games/recommendations/game/*": async () => {
    const ids = GAMES.slice(2, 8).join(","), votes = (await json(`https://games.roblox.com/v1/games/votes?universeIds=${ids}`)).data;
    return { nextPaginationKey: null, games: (await json(`https://games.roblox.com/v1/games?universeIds=${ids}`)).data.map((g) => { const v = votes.find((x) => x.id === g.id); return { creatorId: g.creator.id, creatorName: g.creator.name, creatorType: g.creator.type, creatorHasVerifiedBadge: g.creator.hasVerifiedBadge, totalUpVotes: v?.upVotes ?? 0, totalDownVotes: v?.downVotes ?? 0, universeId: g.id, name: g.name, placeId: g.rootPlaceId, playerCount: g.playing, imageToken: "", isSponsored: false, nativeAdData: "", isShowSponsoredLabel: false, price: null, analyticsIdentifier: null, gameDescription: "", genre: "", minimumAge: 0, ageRecommendationDisplayName: "Mild", canonicalUrlPath: g.canonicalUrlPath }; }) };
  },
  "https://games.roblox.com/v1/games/*/social-links/list": { data: [] },
  "https://followings.roblox.com/v1/users/*/universes/*/status": { UniverseId: DOORS, UserId: ME.id, CanFollow: true, IsFollowing: false, FollowingCountByType: 3, FollowingLimitByType: 200 },
  "https://friends.roblox.com/v1/users/*/friendsWhoPlayed": { data: FRIENDS.slice(0, 7).map((p) => ({ friendUserId: p.id, lastPlayedTimestamp: null })) },
  "https://apis.roblox.com/asset-text-filter-settings/public/universe/*": { Profanity: false },
  "https://voice.roblox.com/v1/settings/universe/*": { isUniverseEnabledForVoice: true, isUniverseEnabledForAvatarVideo: false, isChatGroupsApiEnabled: false },
  "https://badges.roblox.com/v1/users/*/badges/awarded-dates*": { data: [] },
  "https://apis.roblox.com/parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe": { universeWeeklyScreentimes: [{ universeId: DOORS, weeklyMinutes: 384 }, { universeId: GAMES[0], weeklyMinutes: 145 }] },
  "https://develop.roblox.com/v1/universes/multiget/permissions*": ({ url }) => ({ data: new URL(url).searchParams.getAll("ids").map((id) => ({ universeId: Number(id), canManage: false, canCloudEdit: false })) }),
  // Roblox's own Store tab: needs an account, so it is put together from the two public lists
  "https://apis.roblox.com/experience-store/v2/universes/*/store": async ({ url }) => {
    const id = Number(/universes\/(\d+)/.exec(url)[1]), passes = (await json(`https://apis.roblox.com/game-passes/v1/universes/${id}/game-passes?pageSize=100&passView=Full`)).gamePasses, products = (await json(`https://apis.roblox.com/developer-products/v2/universes/${id}/developerproducts?limit=400`)).developerProducts;
    return { universeId: id, requestId: "clips", unavailableProductTypes: [], sections: [
      { id: "passes", title: "Passes", items: passes.filter((p) => p.isForSale).map((p) => ({ productType: "GamePass", id: p.id, productId: p.productId, name: p.displayName, description: p.displayDescription, iconImageAssetId: p.displayIconImageAssetId, priceInRobux: p.price, basePriceInRobux: p.userBasePriceInRobux, priceDiscountDetails: [], isOwned: false })) },
      { id: "products", title: "Developer Products", items: products.filter((p) => p.IsForSale).slice(0, 12).map((p) => ({ productType: "DeveloperProduct", id: p.DeveloperProductId, productId: p.ProductId, name: p.displayName, description: p.displayDescription, iconImageAssetId: p.displayIcon, priceInRobux: p.PriceInRobux, basePriceInRobux: p.UserBasePriceInRobux, priceDiscountDetails: [], isOwned: false })) },
    ] };
  },
  "https://apis.roblox.com/checkout/v1/offers*": { offers: [] },
  "https://apis.roblox.com/v1/subscriptions/metadata": {},
  "https://develop.roblox.com/v2/universes/*/places*": open,
  "https://apis.roblox.com/virtual-events/v1/universes/*": { nextPageCursor: "", previousPageCursor: "", data: [] },
  "https://apis.roblox.com/virtual-events/v2/universes/*": { nextPageCursor: "", previousPageCursor: "", data: [] },
};


// ── what the scenes share ──
const on = Object.fromEntries("overview liveStats friendsPlayed updatedAgo statTips events subplaces altText avatarNote restricted restrictedPasses allAges creatorMore".split(" ").map((k) => [`games.${k}`, true]));
const off = Object.fromEntries("trailer trailerAutoplay quickOutfits smallThumb tabOrder botDetector aiThumbNotice".split(" ").map((k) => [`games.${k}`, false]));
/** All clips of a file are filmed in one browser: every scene starts from the defaults. */
const defaults = { ...on, ...off, "playtime.chip": true, "playtime.track": false, "store.spent": true, "store.passes": true };
const scene = (id, x) => ({ page, answers: { ...gamePage, ...x.more }, ...x, settings: { ...defaults, [id]: true, ...x.settings },
  // on a busy PC the film can miss the last picture of an animation: something small moves at the end, so that it comes
  async play(s) { await x.play(s); for (const o of [0.999, 1]) { await s.page.evaluate((v) => { document.documentElement.style.opacity = v; }, o); await s.wait(120); } } });
const games = (change) => ({ "https://games.roblox.com/v1/games?universeIds=*": async (q) => { const r = await open(q); return { data: r.data.map((g) => (g.id === DOORS ? { ...g, ...change(g) } : g)) }; } });
const media = (rows) => ({ "https://games.roblox.com/v2/games/*/media*": async (q) => { const { data } = await open(q); return { data: rows(data) }; } });
/** A trailer that Roblox has and its page does not show: only the extension's question gets it. */
const trailer = { "https://assetdelivery.roblox.com/v1/assets/batch": open, "https://games.roblox.com/v2/games/*/media*": async (q) => { const r = await open(q); return q.url.includes("fetchAll") ? r : { data: r.data.filter((m) => m.assetType === "Image") }; } };
const HIDE_CHAT = "#chat-container,#footer-container,.footer-container,footer{display:none!important}";
const seen = (s, sel, ms = 9000) => s.page.locator(sel).first().waitFor({ state: "visible", timeout: ms });
const loaded = (s) => s.page.waitForFunction(() => [...document.images].filter((i) => { const r = i.getBoundingClientRect(); return r.width && r.top < innerHeight && r.bottom > 0; }).every((i) => i.complete && i.naturalWidth), null, { timeout: 9000 }).catch(() => {});
/** A page of another game in the place of DOORS: Roblox's page, with this game's ids and names. */
async function visit(s, { universe, place, name, by, extra = (html) => html }) {
  await s.page.route(/^https:\/\/www\.roblox\.com\/games\/\d+\/[^/]*$/, async (r) => { const { readFileSync } = await import("node:fs"), { HOME } = await import("../people.mjs"); await r.fulfill({ contentType: "text/html; charset=utf-8", body: extra(readFileSync(`${HOME}/pages/game.html`, "utf8").replaceAll(String(DOORS), String(universe)).replaceAll(String(PLACE), String(place)).replaceAll("DOORS &#x1F441;&#xFE0F;", name).replaceAll("LSPLASH", by)) }); });
  await s.page.goto(`https://www.roblox.com/games/${place}/clip`, { waitUntil: "load" });
  await s.page.addStyleTag({ content: HIDE_CHAT });
}
/** The browser draws hover texts (`title`) outside the page, where no film sees them: the same text, drawn where it would be. */
async function hoverText(s, target) {
  await s.page.locator(target).first().evaluate((el) => {
    const r = el.getBoundingClientRect(), t = document.createElement("div");
    t.id = "clip-title"; t.textContent = el.closest("[title]").title;
    t.style.cssText = `position:fixed;z-index:99999;max-width:340px;left:${r.x + r.width / 2 + 8}px;top:${r.y + r.height / 2 + 22}px;padding:6px 9px;border:1px solid #5b5e66;border-radius:5px;background:#2b2b2b;color:#fff;font:14px/19px "Segoe UI",Arial,sans-serif;white-space:pre-line;box-shadow:0 3px 10px #0008`;
    document.getElementById("clip-title")?.remove(); document.body.append(t);
  });
}
/** Scrolls it to the middle of the window. */
const middle = async (s, sel) => { await seen(s, sel); await s.page.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: "center" })); await s.wait(400); };
const stat = (n) => `.game-stat-container .game-stat:nth-child(${n})`;
/** Plays the trailer once unseen, so its files are here when it is filmed. */
const trailerLoaded = async (s) => { await visit(s, RIVALS); await seen(s, ".rx-trailer", 15000); await loaded(s); await s.frame(PICTURE); if (s.id === "games.trailer") await s.page.getByRole("button", { name: "Play trailer" }).click(); await s.page.locator(".rx-trailer video").evaluate((v) => new Promise((ok, no) => { const t0 = Date.now(), look = () => (v.currentTime > 6 ? ok() : Date.now() - t0 > 25_000 ? no(new Error(`the trailer does not play: ${v.readyState} ${v.error?.message}`)) : setTimeout(look, 200)); v.muted = true; look(); })); await s.page.getByRole("button", { name: "Close" }).first().click(); await s.wait(700); };
/** Our own windows open inside a shadow root, where the studio does not see them: pointer and label come back on top. */
const raise = async (s) => { await s.wait(250); await s.page.evaluate(() => window.__clip.raise()); };
const switched = (a = 1100, b = 1900) => async (s) => { await s.wait(a); await s.on(); await s.wait(b); };
const TITLE = ".game-title-container", STATS = ".game-stat-container", PICTURE = "#game-details-carousel-container";

/** For what no real game should be said to have: a made-up name, and a frame without the picture. */
const MADE_UP = { universe: DOORS, place: PLACE, name: "Sky Island Obby", by: "Cloudberry Games" }, SIDE = { x: 1012, y: 20, width: 424, height: 265 };
const RIVALS = { universe: 6035872082, place: 17625359962, name: "[&#x1F3C6;] RIVALS", by: "Nosniy Games" };
/** The numbers go up each time somebody asks. */
let asked = 0, askedAt = 0;
const counting = games((g) => { asked++; askedAt = Date.now(); return { playing: g.playing + 171 * asked, favoritedCount: g.favoritedCount + 1263 * asked, visits: g.visits + 1840 * asked }; });
const event = (n, title, subtitle, category, days, picture) => ({ id: `90000000000000000${n}`, title, displayTitle: null, subtitle, displaySubtitle: null, description: subtitle, displayDescription: null, eventTime: { startUtc: hours(24 * days + 72), endUtc: hours(24 * days) }, host: { hostName: "LSPLASH", hasVerifiedBadge: true, hostType: "group", hostId: 3049798 }, universeId: DOORS, placeId: PLACE, eventStatus: "active", eventVisibility: "public", createdUtc: hours(24 * days + 200), updatedUtc: hours(24 * days + 200), eventCategories: [{ category, rank: 0 }], thumbnails: [{ mediaId: picture, rank: 0 }], allThumbnailsCreated: true, userRsvpStatus: "none", featuringStatus: "enabled" });
const EVENTS = [event(1, "Double Knobs Weekend", "Every door pays twice, all weekend long.", "activity", 6, 82307083747021), event(2, "The Mines: New Floor", "A new floor with new entities waits below.", "newContent", 27, 140643348561742), event(3, "Community Speedrun Race", "Reach door 100 before everybody else does.", "activity", 48, 78212821102289), event(4, "Backdoor Update", "Find the hidden way in and race the clock.", "newContent", 90, 73648894081445)];
const WENT = { 1: 18_204, 2: 64_913, 3: 9_377, 4: 31_560 };
const bought = (n, name, amount, days, place = { placeId: PLACE, universeId: DOORS, name: "DOORS" }) => ({ id: 0, idHash: `clip-${n}`, transactionType: "Purchase", created: hours(24 * days), isPending: false, agent: { id: 3049798, type: "Group", name: "LSPLASH" }, details: { id: n, name, type: "DeveloperProduct", place }, currency: { amount: -amount, type: "Robux" }, purchaseToken: null });
const BOUGHT = [bought(1, "ADMIN PANEL", 499, 12), bought(2, "KITTY BUNDLE", 299, 30), bought(3, "5 REVIVES", 170, 41), bought(4, "5 REVIVES", 170, 77), bought(5, "1 REVIVE", 40, 90), bought(6, "1 REVIVE", 40, 121)];
const LOOKS = ["Skater", "Retro robot", "Fairy wings", "Jungle explorer", "Rock star", "Woodland archer"];
const looks = () => Promise.all(FRIENDS.slice(0, LOOKS.length).map(async (p, i) => ({ id: (await wearing(p, download)).outfit, name: LOOKS[i], p })));
const day = (ago) => { const d = new Date(Date.now() - ago * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** Half a year of play, the same every time. */
function played() {
  const out = {}, recent = [], ids = [DOORS, ...GAMES.slice(0, 1), ...GAMES.slice(2, 8)];
  for (let n = 180; n >= 0; n--) {
    const d = day(n), r = (k) => ((n * 7919 + k * 104_729) % 97) / 97;
    if (r(1) < 0.3) continue;
    const row = Object.fromEntries(ids.filter((_, i) => r(i + 2) < 0.55 - i * 0.05).map((id, i) => [id, Math.round(20 + r(i + 11) * 110 / (i + 1))]));
    ((out[`rx.pt.m.${d.slice(0, 7)}@${ME.id}`] ??= {})[d]) = row;
  }
  return { ...out, [`rx.pt.recent@${ME.id}`]: recent, [`rx.pt.games@${ME.id}`]: {} };
}
const servers = { previousPageCursor: null, nextPageCursor: null, data: Array.from({ length: 12 }, (_, i) => ({ id: `c11b0000-0000-4000-8000-0000000000${10 + i}`, maxPlayers: 12, playing: 10, playerTokens: Array.from({ length: 10 }, (_, k) => `clip-${i}-${k}`), players: [], fps: 59.9, ping: 60 + i })) };
/** Headshots of the players in those servers: six of twenty wear the same. */
const twins = { "https://games.roblox.com/v1/games/*/servers/Public*": servers, "https://thumbnails.roblox.com/v1/batch": ({ body }) => {
  const list = JSON.parse(body);
  if (!list[0]?.token?.startsWith("clip-")) return undefined;
  return { data: list.map((q, i) => ({ requestId: q.requestId, errorCode: 0, errorMessage: "", targetId: 0, state: "Completed", imageUrl: `https://tr.rbxcdn.com/clips/${i % 20 < 6 ? ME.look : [...FRIENDS, ...OTHERS][i % 20 - 6].look}-head.png`, version: "TN3" })) };
} };
/** Scrolls to a part at the end of About, with room below it: without that the page jumps when the part goes. */
const about = (sel) => async (s) => {
  await s.page.addStyleTag({ content: `${HIDE_CHAT}#container-main{padding-bottom:900px!important}*{overflow-anchor:none!important}` });
  await seen(s, STATS); await s.set({ [s.id]: true });
  for (let i = 0; i < 12; i++) { await s.page.mouse.wheel(0, 500); await s.wait(250); }
  await seen(s, sel); await s.page.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: "center" })); await s.wait(1000); await loaded(s); await s.frame(sel, { at: [0, 0.5] });
};

/** A game Roblox does not open: its page is only this notice. */
const NOTICE = "#game-details-unavailable-container", SHUT = { universe: DOORS, place: PLACE, name: "DOORS &#x1F441;&#xFE0F;", by: "LSPLASH", extra: (html) => html.replace(/(id="game-detail-page"[^>]*>)/, `$1<style>#game-detail-page>:not(${NOTICE}){display:none!important}</style><div id="game-details-unavailable-container"></div>`) };
const closed = { "https://games.roblox.com/v1/games/multiget-playability-status*": [{ playabilityStatus: "UniverseRootPlaceIsPrivate", isPlayable: false, universeId: DOORS, unplayableDisplayText: null, playableUxTreatment: null, upsellUxTreatment: null, privatePlaytestInfo: null }] };

export default {
  "games.overview": scene("games.overview", { see: TITLE, wide: 600, async play(s) { await s.wait(900); await s.on(); await seen(s, "#rx-ov-more"); await s.wait(500); await s.click("#rx-ov-more", 600); await s.page.getByRole("button", { name: "Copy place ID" }).waitFor(); await s.wait(1700); } }),
  "games.creatorMore": scene("games.creatorMore", { wide: 900, css: HIDE_CHAT, async before(s) { await visit(s, RIVALS); await about("#rx-ovm")(s); }, play: switched() }),
  // switched on a minute after the last answer, it asks at once: the numbers of a page that stood open against the ones of now
  "games.liveStats": scene("games.liveStats", { css: HIDE_CHAT, more: counting, wide: 460, async before(s) { await middle(s, STATS); await s.frame(stat(1), { at: [0, 0.5] }); await s.spot(STATS, 4); await s.set({ [s.id]: false }); while (Date.now() - askedAt < 57_000) await s.wait(100); }, async play(s) { await s.wait(1200); await s.on(); await s.wait(2200); } }),
  "games.friendsPlayed": scene("games.friendsPlayed", { wide: 900, more: { "https://friends.roblox.com/v1/users/*/friendsWhoPlayed": { data: FRIENDS.slice(0, 5).map((p, i) => ({ friendUserId: p.id, lastPlayedTimestamp: hours(5 + i * i * 31) })) } }, async before(s) { await seen(s, "#rx-gx-friends"); await s.frame({ x: 440, y: 66, width: 900, height: 562 }); }, async play(s) { await s.wait(800); await s.on(); await seen(s, "#rx-gx-friends"); await s.wait(500); await s.click("#rx-gx-friends", 600); await raise(s); await s.wait(2000); } }),
  "games.updatedAgo": scene("games.updatedAgo", { css: HIDE_CHAT, more: games(() => ({ updated: hours(0.2) })), wide: 560, async before(s) { await middle(s, STATS); await s.frame(stat(7)); await s.spot(stat(7), 4); }, play: switched() }),
  "games.statTips": scene("games.statTips", { css: HIDE_CHAT, wide: 560, off: false, settings: { "games.liveStats": false }, async before(s) { await middle(s, STATS); await s.frame(stat(3)); }, async play(s) { const b = `${stat(3)} .text-lead:not(.rx-hid)`; await s.move(b, 700); await s.page.waitForFunction(() => document.querySelector(".game-stat-container .game-stat:nth-child(3)").title); await s.wait(500); await hoverText(s, b); await s.wait(2200); } }),
  "games.trailer": scene("games.trailer", { wide: 760, width: 880, off: false, crf: 50, fps: 24, more: trailer, before: trailerLoaded, async play(s) { await s.wait(400); await s.move(PICTURE, 700, 0.9, 0.94); await s.wait(150); await s.press(); await s.wait(2600); } }),
  "games.events": scene("games.events", { wide: 900, crf: 43, css: HIDE_CHAT, more: { "https://apis.roblox.com/virtual-events/v2/universes/*": { nextPageCursor: "", previousPageCursor: "", data: EVENTS }, "https://apis.roblox.com/virtual-events/v1/virtual-events/*/rsvps/counters": ({ url }) => ({ counters: { going: WENT[/(\d)\/rsvps/.exec(url)[1]], maybeGoing: 0, notGoing: 0 } }) }, off: false, settings: { "games.creatorMore": false }, async before(s) { await about("#rx-pastevents")(s); await s.frame({ x: 270, y: 80, width: 900, height: 560 }); }, async play(s) { await s.wait(500); await s.click(s.page.getByRole("button", { name: "Past events" }), 800); await raise(s); await s.wait(2800); } }),
  "games.quickOutfits": scene("games.quickOutfits", { wide: 900, css: HIDE_CHAT, async before(s) { await seen(s, ".voting-panel"); await loaded(s); await s.frame({ x: 440, y: 150, width: 900, height: 560 }); }, more: { "https://avatar.roblox.com/v2/avatar/users/*/outfits*": async () => ({ data: (await looks()).map(({ id, name }) => ({ id, name, isEditable: true, outfitType: "Avatar" })), paginationToken: "" }), "https://avatar.roblox.com/v3/outfits/*/details": async ({ url }) => { const o = (await looks()).find((x) => url.includes(`/${x.id}/`)), w = await wearing(o.p, download); return { id: o.id, name: o.name, assets: w.assets, bodyColor3s: w.bodyColor3s, scale: w.scales, playerAvatarType: "R15", outfitType: "Avatar", isEditable: true }; } }, async play(s) { await s.wait(600); await s.on(); await s.wait(700); await s.click(s.page.getByRole("button", { name: "Quick outfits" }), 500); await raise(s); await s.wait(700); await s.move(s.page.getByRole("button", { name: "Wear Fairy wings" }), 600); await s.wait(900); } }),
  "playtime.track": scene("playtime.track", { wide: 960, settings: { "playtime.track": false }, store: { ...Object.fromEntries(Object.keys(played()).map((k) => [k, {}])), "rx.pt.meta": { status: "idle", statusAt: Date.now() } }, async before(s) { await s.page.goto(new URL("/options/playtime.html", s.worker.url()).href); await seen(s, "#pt-toggle"); await s.page.locator("[role=tablist]").last().evaluate((el) => { el.style.visibility = "hidden"; }); await s.wait(1500); await s.frame({ x: 268, y: 73, width: 904, height: 544 }); }, async play(s) { await s.wait(700); await s.click("#pt-toggle", 600); await s.label("On", true); await s.wait(900); await s.store(played()); await s.label("Half a year later", true); await s.wait(2600); } }),
  "playtime.chip": scene("playtime.chip", { see: TITLE, wide: 560, spot: "#rx-ov", play: switched() }),
  "store.spent": scene("store.spent", { page: `${page}#!/store`, wide: 1010, off: false, css: HIDE_CHAT, settings: { "store.passes": false }, more: { "https://apis.roblox.com/transaction-records/v1/users/*/transactions*": { data: BOUGHT, nextPageCursor: null, previousPageCursor: null } }, async before(s) { await middle(s, "#rx-store"); await s.page.mouse.wheel(0, 180); await s.wait(500); await loaded(s); await s.frame("#horizontal-tabs", { at: [0.5, 0] }); }, async play(s) { await s.wait(400); await s.click(s.page.getByRole("button", { name: "Total I spent in this game" }), 800); await s.wait(2800); } }),
  "games.tabOrder": scene("games.tabOrder", { wide: 1000, off: false, css: HIDE_CHAT, async before(s) { await seen(s, "#horizontal-tabs #tab-servers, #horizontal-tabs li:nth-child(3)"); await s.page.evaluate(() => localStorage.removeItem("rx.gameTabOrder")); await s.wait(800); await s.frame("#horizontal-tabs"); await s.spot("#horizontal-tabs", 4); }, async play(s) { const tab = s.page.locator("#horizontal-tabs > li", { hasText: "Servers" }).first(); await s.move(tab, 600); await s.page.mouse.down(); await s.wait(150); await s.move("#horizontal-tabs", 1300, 0.09, 0.5); await s.wait(250); await s.page.mouse.up(); await s.wait(1200); await s.page.evaluate(() => localStorage.removeItem("rx.gameTabOrder")); } }),
  "games.subplaces": scene("games.subplaces", { wide: 1010, css: HIDE_CHAT, more: { "https://develop.roblox.com/v1/assets/latest-versions": ({ body }) => ({ results: JSON.parse(body).assetIds.map((id, i) => ({ assetId: id, status: "Success", versionNumber: 1200 - i * 137 })) }) }, async before(s) { await seen(s, "#horizontal-tabs"); await s.wait(600); await s.page.mouse.wheel(0, 380); await s.wait(500); }, see: "#horizontal-tabs", at: [0.5, 0], async play(s) { await s.wait(800); await s.on(); await s.wait(500); await s.click(s.page.locator("#horizontal-tabs > li", { hasText: "Subplaces" }), 600); await s.wait(2300); } }),
  "games.smallThumb": scene("games.smallThumb", { wide: 1000, css: `${HIDE_CHAT}#about{visibility:hidden}`, see: ".game-main-content", async before(s) { await seen(s, ".voting-panel"); await loaded(s); }, play: switched() }),
  "games.altText": scene("games.altText", { wide: 760, off: false, more: media((d) => d.map((m) => ({ ...m, altText: "A dark hotel hallway. A tall shadow figure with one glowing eye steps out of door 0013." }))), async before(s) { await seen(s, ".rx-alt-btn"); await loaded(s); await s.frame(PICTURE); }, async play(s) { await s.wait(300); await s.click(".rx-alt-btn", 800); await s.wait(2200); } }),
  "games.avatarNote": scene("games.avatarNote", { see: TITLE, wide: 600, more: { "https://avatar.roblox.com/v1/users/*/avatar": async () => { const { outfit: _, ...look } = await wearing(ME, download); return { ...look, playerAvatarType: "R6" }; } }, settings: { "games.friendsPlayed": false }, async before(s) { await s.set({ "games.avatarNote": true }); await seen(s, "#rx-gx-avnote"); await s.frame(TITLE); }, async play(s) { await s.wait(900); await s.on(); await seen(s, "#rx-gx-avnote"); await s.move("#rx-gx-avnote", 600); await s.wait(400); await hoverText(s, "#rx-gx-avnote"); await s.wait(2200); } }),
  // it counts when the page opens: the trailer's own switch goes off and on, which is the same without the loading
  "games.trailerAutoplay": scene("games.trailerAutoplay", { wide: 760, width: 880, crf: 50, fps: 24, settings: { "games.trailer": true, "games.trailerAutoplay": true }, more: trailer, before: trailerLoaded, offPatch: { "games.trailerAutoplay": false }, async play(s) { await s.wait(1000); await s.on({ "games.trailerAutoplay": true, "games.trailer": false }); await s.wait(80); await s.set({ "games.trailer": true }); await s.wait(3000); } }),
  "games.restricted": scene("games.restricted", { wide: 800, css: HIDE_CHAT, more: closed, settings: { "games.restrictedPasses": false }, async before(s) { await visit(s, SHUT); await s.set({ "games.restricted": true }); await seen(s, "#rx-restricted"); await s.wait(900); await loaded(s); await s.frame(`${NOTICE} .flex.flex-col.items-center`); }, play: switched() }),
  "games.restrictedPasses": scene("games.restrictedPasses", { wide: 640, css: HIDE_CHAT, more: closed, async before(s) { await visit(s, SHUT); await s.set({ "games.restrictedPasses": true }); const list = s.page.getByRole("region", { name: "Passes" }); await list.waitFor({ timeout: 9000 }); await list.scrollIntoViewIfNeeded(); await s.wait(900); await loaded(s); await s.frame(list); }, play: switched() }),
  "games.allAges": scene("games.allAges", { see: TITLE, wide: 600, more: { "https://develop.roblox.com/v1/universes/multiget/permissions*": { data: [{ universeId: DOORS, canManage: true, canCloudEdit: true }] }, "https://apis.roblox.com/core-content/v1/universe-eligibility/batch": { universeEligibilities: { [DOORS]: { underReview: true } } } }, async before(s) { await s.set({ "games.allAges": true }); await seen(s, "#rx-allages"); await s.frame(TITLE); }, async play(s) { await s.wait(1000); await s.on(); await seen(s, "#rx-allages"); await s.spot("#rx-allages", 6); await s.wait(1900); } }),
  "games.botDetector": scene("games.botDetector", { wide: 424, more: twins, async before(s) { await visit(s, MADE_UP); await s.page.evaluate(() => Object.keys(localStorage).filter((k) => /bot/i.test(k)).forEach((k) => localStorage.removeItem(k))); await s.set({ "games.botDetector": true }); await seen(s, "#rx-gx-bots"); await s.frame(SIDE, { pad: 0 }); }, async play(s) { await s.wait(900); await s.on(); await seen(s, "#rx-gx-bots"); await s.wait(500); await s.move("#rx-gx-bots", 600, 0.3); await s.wait(300); await hoverText(s, "#rx-gx-bots"); await s.wait(2600); } }),
  "games.aiThumbNotice": scene("games.aiThumbNotice", { wide: 424, more: { "https://economy.roblox.com/v2/assets/*/details": async (q) => ({ ...await open(q), Name: "Creepy hotel door with red light", Created: "2026-10-02T12:00:00.100Z", Updated: "2026-10-02T12:00:00.140Z" }) }, async before(s) { await visit(s, MADE_UP); await s.set({ "games.aiThumbNotice": true }); await seen(s, `${TITLE} p[title^="A guess"]`); await s.frame(SIDE, { pad: 0 }); }, async play(s) { await s.wait(1000); await s.on(); await seen(s, `${TITLE} p[title^="A guess"]`); await s.spot(`${TITLE} p[title^="A guess"]`, 6); await s.wait(2000); } }),
};
