// The stand-in pages of every area, each inside Roblox's top bar and left menu, with an answer for what all features together ask.
import { avatarPage, world as avatarWorld } from "../avatar/mocks.mjs";
import { answers, charts, market, world as shopWorld } from "../catalog-buying/world.mjs";
import { communityPage, configPage, listPage, routes as groupRoutes } from "../communities/mocks.mjs";
import { gamePage, PLACE, ROUTES } from "../games/page.mjs";
import { friendRoutes, homePage, homeRoutes, tabbedPage } from "../home-friends/mocks.mjs";
import { itemPage, limited, routes as itemRoutes } from "../items/world.mjs";
import { barPage } from "../look/bar.mjs";
import { ME as PME, profilePage, profileRoutes, THEM } from "../profile/mocks.mjs";
import { roblox } from "../servers/mock.mjs";
import { ACCOUNT } from "../settings-ui/account.mock.mjs";
import { html as tradesHtml, ME, usual, v2 } from "../trades-money/world.mjs";

const DAY = 86_400_000, at = (days) => new Date(Date.now() + days * DAY).toISOString(), options = (l) => l.map((optionValue) => ({ option: { optionValue } }));
const svg = () => ({ headers: { "content-type": "image/svg+xml" }, body: `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><rect width="150" height="150" fill="#4a6fa5"/></svg>` });

/** Roblox's real columns, read in its public style sheets (StyleGuide and Navigation, 2026-12-21): the logo and the links float, the right group is a row in which the search shrinks (the page itself, 2026-12-23). */
const BAR = `#header .container-fluid{display:block;padding:0}#header .rbx-navbar-header{float:left;margin:0 5px}#header .rbx-navbar{float:left;width:33.3333%;gap:0;margin:4px auto}#header .rbx-navbar li{flex:1;text-align:center;padding:6px 9px}#header .navbar-search{width:15vw;margin-top:6px}#header #right-navigation-header{display:flex;align-items:flex-start;column-gap:8px}#right-navigation-header>.navbar-search{flex:0 1 auto;min-width:0}#right-navigation-header>.navbar-right{flex:0 0 auto;margin-left:auto}
#header .rbx-navbar-right{margin-right:12px}@media(max-width:1199px){#header .rbx-navbar-header{margin:0}#header .rbx-navbar{width:41.6667%}#header .rbx-navbar-right{margin-right:3px}#header .age-bracket-label-username{display:none}}@media(min-width:1141px){#header .rbx-navbar-header{width:175px;box-sizing:border-box;margin:0;padding:0 12px}}@media(min-width:1521px){#header .navbar-search{width:25vw}}
/* measured on the signed-in page at 882 px, 2026-12-23: the menu is behind a button, the links stand in a second row */
@media(max-width:991px){#left-navigation-container{display:none}#header{height:82px}#header .rbx-navbar-header{width:74px;margin:0 5px}#header .age-bracket-label-username{display:inline}#header .rbx-navbar{float:none;position:absolute;top:44px;left:0;width:100%;margin:0}#header #right-navigation-header{position:absolute;left:100px;right:0}#header .navbar-search{width:313px}}`;
const TWO = /^two search boxes: #rx-gl-bar/; // Roblox's real list has its own search at that place, right under the one in the bar
/** `nav` false: the page has a list of its own where the menu stands (communities). */
function shell(html, { nav = true } = {}) {
  const css = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n").replace(/\.rbx-header[^{}]*\{[^}]*\}/g, "").replace(/([{;])width:970px/g, "$1max-width:970px").replace(/(^|[}\n])((?:ul|li)\{)/g, "$1.content $2"), user = /<meta name="user-data"[^>]*>/.exec(html)?.[0] ?? '<meta name="user-data" data-userid="10" data-name="me">';
  const body = (/<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1] ?? html).replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<div id="right-navigation-header"[\s\S]*?<\/div><\/div>/, "").replace(/<div id="header" class="rbx-header">[\s\S]*?<\/ul><\/div>/, "").replace(/"width:970px/g, '"max-width:970px');
  const extra = `${css}\n${BAR}\nhtml body.dark-theme{background:#121215;color:#d5d7dd}html body.light-theme{background:#fff;color:#202227}.left-nav{z-index:1001}.container-main{margin-left:300px}.content{margin:60px 0 0}.content .content{margin:0;min-height:0}.content{padding:0 20px 80px}#results{flex-wrap:wrap}.content #content{max-width:970px;margin-left:auto!important;margin-right:auto!important}@media(max-width:1140px){.container-main{margin-left:0}}@media(max-width:991px){.container-main>.content{margin-top:102px}.groups-list-sidebar{top:82px!important}}${nav ? "" : ".container-main{margin-left:0}.content #content{margin-left:340px!important}"}`;
  // the menu's room as on the site: the looks move the page when the menu goes along the top
  let page = barPage({ content: "@@" }).replace(/\}\.avatar\{/, "}#header .avatar{").replace(/<meta name="user-data"[^>]*>/, () => user).replace("</style>", () => `${extra}</style><meta name="csrf-token" data-token="t">`).replace('<div class="navbar-left navbar-search"></div>', '<div class="navbar-left navbar-search"><input id="navbar-search-input" style="width:90%;height:22px"></div>')
    .replace('<li id="navigation-robux-container">', '<li><a href="/create">Create</a></li>$&').replace('<li id="navbar-robux"', '<li id="navbar-stream" class="navbar-icon-item" style="width:42px"><button style="width:28px;height:28px">B</button></li>$&').replace("username\">Mika", "username\">BuilderMika");
  if (!nav) page = page.replace(/<div id="left-navigation-container">[\s\S]*?<\/nav><\/div><\/div><\/div><\/div>/, "");
  page = page.replace('<div class="content">@@</div>', () => `<main class="container-main"><div class="content">${body}</div></main>`);
  // every element that is Roblox's gets a mark, but nothing inside a script changes
  return page.split(/(<script[\s\S]*?<\/script>)/).map((x) => x.startsWith("<script") ? x.replace("<script", "<script data-native") : x.replace(/<([a-z][\w-]*)/g, "<$1 data-native")).join("");
}

/** What the top bar and features of every page ask. `https://*` answers the rest with an empty list. */
const common = {
  "https://users.roblox.com/v1/users/authenticated/age-bracket": { ageBracket: 0 }, "https://users.roblox.com/v1/users/authenticated": { id: ME, name: "me", displayName: "Me" },
  "https://users.roblox.com/v1/users": (q) => ({ json: { data: (JSON.parse(q.postData() ?? "{}").userIds ?? []).map((id) => ({ id, name: `user${id}`, displayName: `Person ${id}`, hasVerifiedBadge: true })) } }),
  "https://friends.roblox.com/v1/user/friend-requests/count": { count: 3 }, "https://privatemessages.roblox.com/v1/messages/unread/count": { count: 128 },
  "https://apis.roblox.com/user-settings-api/v1/user-settings/settings-and-options": { whoCanJoinMeInExperiences: { currentValue: "Friends", options: options(["All", "Friends", "NoOne"]) }, whoCanSeeMyOnlineStatus: { currentValue: "Friends", options: options(["AllUsers", "Friends", "NoOne"]) } },
  "https://apis.roblox.com/test-pilot-api/v1/beta-programs": { betaPrograms: [{ id: "p1", displayName: "New player", description: "The next version." }] }, "https://apis.roblox.com/test-pilot-api/v1/opt-in": { optIn: { programId: "" } },
  "https://accountsettings.roblox.com/v1/themes/User/*": { themeType: "Dark" }, "https://apis.roblox.com/player-hydration-service/v1/players/signed": { playerInfo: { isOriginalUser: false, originalAccountCreationTimestampMs: "1262304000000" } },
  "https://itemconfiguration.roblox.com/v1/permissions/*": { isActionAllowed: true }, "https://apis.roblox.com/user-heartbeats-api/pulse": {},
  "https://groups.roblox.com/v1/users/*/groups/roles*": { data: [{ group: { id: 609, name: "Redwing Works", memberCount: 5, owner: { userId: ME } }, role: { id: 609, name: "Owner", rank: 255 } }] }, "https://economy.roblox.com/v1/groups/*/currency": { robux: 7000 },
  "https://presence.roblox.com/v1/presence/users": { userPresences: [] }, "https://voice.roblox.com/*": { isBanned: false }, "https://premiumfeatures.roblox.com/*": true,
  ...usual, "https://thumbnails.roblox.com/v1/batch*": { data: [] }, "https://tr.rbxcdn.com/*": svg, "https://t0.rbxcdn.com/*": svg, "https://t1.rbxcdn.com/*": svg,
  "https://cdn.foundation.roblox.com/*": () => ({ status: 404 }), // the font of our own pages
  "https://*": () => ({ json: { data: [], nextPageCursor: null } }),
};
/** First match answers: the page's own, then the common ones, "https://*" last. */
const mix = (...lists) => { const out = {}; for (const l of [...lists, common]) for (const [k, v] of Object.entries(l)) if (!(k in out)) out[k] = v; return out; };
const page = (name, address, html, routes, more = {}) => ({ name, at: address, html: shell(html, more), routes: mix(routes), ...more });
const click = (sel) => async (p) => { await p.locator(sel).first().click(); }, hover = (sel) => async (p) => { await p.locator(sel).first().hover(); };

// ── game ──
const pass = (id, name, price, over = {}) => ({ id, name, displayName: name, displayDescription: "", displayIconImageAssetId: 0, isForSale: price !== null, price, isOwned: false, ...over });
const event = (id, from, to) => ({ id, title: `Event ${id}`, subtitle: "Two weeks of new maps.", eventTime: { startUtc: at(from), endUtc: at(to) }, eventCategories: [{ category: "newContent" }], thumbnails: [{ mediaId: 55 }], placeId: PLACE, userRsvpStatus: "none" });
const EV = "https://apis.roblox.com/virtual-events", place = (id, name) => ({ id, universeId: 7, name, isRootPlace: id === PLACE, created: at(-300), updated: at(-id / 10) });
const CARDS = `<ul class="store-cards" style="display:flex;gap:12px">${[[11, "Zebra"], [12, "Apple"]].map(([id, n]) => `<li class="list-item"><a href="https://www.roblox.com/game-pass/${id}/x"><span>${n}</span></a></li>`).join("")}</ul>`;
const priv = (id, name, owner, code) => ({ vipServerId: id, name, playing: 2, maxPlayers: 10, owner: { id: owner, name: owner === 1 ? "me" : "zoe" }, ...(code ? { accessCode: code } : {}) });
const game = gamePage({ store: CARDS }).replace("</style>", "#horizontal-tabs{display:flex;gap:16px}#horizontal-tabs>li{padding:10px 0}#pad{height:40px!important}.stack-row{display:flex;gap:12px}.badge-stats-container{display:flex;gap:16px}.badge-image a{display:block;width:80px;height:80px;background:#567}.game-calls-to-action{margin-top:12px}</style>")
  .replace('<div class="game-about-tab-container">', '$&<div class="virtual-event-game-details-container"><h2>Events</h2><a href="/events/101">Event 101</a></div>') // Roblox's own, first in About (GameDetails bundle, 2026-12-21)
  .replace('class="tab-pane">Servers</div>', 'class="tab-pane"><div id="rbx-public-running-games"><div class="container-header"><h2>Other Servers</h2></div><p>Roblox\'s own list</p></div></div>');
const thumbs = (q) => ({ json: { data: (([...new URL(q.url()).searchParams].find(([k]) => /Ids$/.test(k)) ?? [])[1] ?? "").split(",").filter(Boolean).map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: `https://tr.rbxcdn.com/${id}` })) } });
const gameRoutes = { ...ROUTES, "https://thumbnails.roblox.com/*": thumbs, ...Object.fromEntries(Object.entries(roblox().routes).filter(([k]) => /servers\/|batch|ticket|assertion/.test(k))),
  "https://games.roblox.com/v1/games/*/private-servers*": { data: [priv(91, "My base", 1, "code-mine-1234"), priv(92, "Zoe's place", 40, "code-zoe-12345")], nextPageCursor: null },
  "https://games.roblox.com/v2/games/7/media*": { data: [{ assetType: "Video", videoId: 7, approved: true }] }, "https://assetdelivery.roblox.com/v1/assets/batch": [{ location: "https://c0.rbxcdn.com/m/master" }],
  [`${EV}/v1/virtual-events/*/rsvps/counters`]: { counters: { going: 1234 } }, "https://apis.roblox.com/universes/v1/places/*/universe": { universeId: 7 }, [`${EV}/v1/universes/7/virtual-events*`]: { data: [event("102", 3, 4), event("101", -1, 2)] }, [`${EV}/v2/universes/7/experience-events*`]: { data: [event("90", -9, -8)] },
  "https://apis.roblox.com/game-passes/v1/universes/7/game-passes*": { gamePasses: [pass(11, "Zebra", 50), pass(12, "Apple", 300), pass(14, "Mine", 80, { isOwned: true })], nextPageToken: "" },
  "https://apis.roblox.com/checkout/v1/offers*": { offers: [{ offerStatus: "AVAILABLE", expirationTimeInUTC: at(3), presentationData: [{ type: "BANNER", banner: { title: "20% off your next purchase", modal: { body: "For developer products and passes." } } }] }] },
  "https://develop.roblox.com/v2/universes/7/places*": { data: [place(PLACE, "Lobby"), place(501, "Arena")], nextPageCursor: null }, "https://develop.roblox.com/v1/assets/latest-versions": { results: [{ assetId: 500, versionNumber: 42 }] },
  "https://games.roblox.com/v2/users/9/games*": { data: [{ id: 61, name: "Second game", rootPlace: { id: 610 }, placeVisits: 100 }, { id: 62, name: "Third game", rootPlace: { id: 620 }, placeVisits: 90 }], nextPageCursor: null },
  "https://apis.roblox.com/music-discovery/*": { songs: [{ assetId: 5, title: "Night drive", artist: "Someone", duration: 90 }] },
  "https://friends.roblox.com/v1/users/1/friendsWhoPlayed": { data: [{ id: 15 }] } };

// ── item ──
const PRICE = '<div class="price-row-container" style="padding:12px 0"><div class="price-container-text"><div class="item-price-value"><span class="icon-robux-16x16"></span><span class="text-robux-lg">900</span></div></div><button class="PurchaseButton">Buy</button></div><div id="item-details">';
const item = (o) => itemPage(o).replace('<div id="item-details">', PRICE).replace(">picture</span>", ' style="display:block;width:420px;height:420px;background:#345"></span>');
const WORN = { playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, assets: [], bodyColor3s: Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((k) => [`${k}Color3`, "FFCC99"])) };
const looks = { "https://avatar.roblox.com/v3/outfits/2/details": { ...WORN, id: 2, name: "Winter", scale: WORN.scales }, "https://catalog.roblox.com/v1/bundles/22/details": { id: 22, items: [{ id: 2, type: "UserOutfit", name: "Winter" }] }, "https://avatar.roblox.com/v1/avatar/render": () => ({ status: 500, json: {} }),  "https://avatar.roblox.com/v2/avatar/users/*/avatar": WORN, "https://avatar.roblox.com/v2/avatar/avatar*": WORN, "https://avatar.roblox.com/v1/avatar-rules": { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 3 }] }, "https://thumbnails.roblox.com/v1/assets-thumbnail-3d*": { state: "Pending" } };
const bundle = { id: 22, itemType: "Bundle", name: "Winter", bundleType: 1, price: 250, lowestPrice: 250, bundledItems: [{ id: 1, type: "Asset", name: "Arm", assetType: 28 }, { id: 2, type: "UserOutfit", name: "Winter" }] };

// ── trades ──
const me = { id: ME, name: "me", displayName: "me" }, asset = (n, rap) => ({ id: 700 + n, assetId: n, name: `Item ${n}`, serialNumber: 12, recentAveragePrice: rap, originalPrice: 0, assetStock: 0 });
const deal = (id, uid, name, mine, theirs) => ({ id, status: "Open", created: "2026-12-01T00:00:00Z", offers: [{ user: me, userAssets: mine, robux: 0 }, { user: { id: uid, name, displayName: name }, userAssets: theirs, robux: 0 }] });
const T = { 1: deal(1, 21, "Loser", [asset(1, 1100)], [asset(2, 900)]), 2: deal(2, 22, "Winner", [asset(2, 900)], [asset(4, 1000)]) };
const tcard = (a) => `<li><a href="https://www.roblox.com/catalog/${a.assetId}/x"><img width="92" height="92" alt=""></a><div>${a.name}</div><div><span class="icon-robux-16x16"></span><span>${a.recentAveragePrice}</span></div></li>`;
const side = (title, o) => `<section class="x-side"><h3>${title}</h3><ul class="x-cards">${o.userAssets.map(tcard).join("")}</ul><div><span>Total Value</span><span class="icon-robux-16x16"></span><span>${o.userAssets.reduce((s, a) => s + a.recentAveragePrice, 0)}</span></div></section>`;
const trow = (t) => { const u = t.offers[1].user; return `<div class="x-row" data-id="${t.id}"><a href="https://www.roblox.com/users/${u.id}/profile"><img width="40" height="40" alt=""></a><div><span>${u.displayName}</span><span>Pending</span></div><span>Dec 1, 2026</span></div>`; };
const trades = tradesHtml(`<h1>Trades</h1><div class="x-wrap"><div class="x-left"><div role="tablist">${["Inbound", "Outbound", "Completed", "Inactive"].map((t, i) => `<button role="tab" aria-selected="${!i}">${t}</button>`).join("")}</div><div>${Object.values(T).map(trow).join("")}</div></div><div>${side("Items you will give", T[1].offers[0])}${side("Items you will receive", T[1].offers[1])}</div></div>`,
  { css: ".x-wrap{display:flex;gap:24px}.x-left{width:340px;flex:none}.x-row{display:flex;gap:8px;padding:8px}.x-cards{display:flex;gap:12px;list-style:none;padding:0}.x-cards li{width:112px;min-height:150px}" });
const tradeRoutes = { "https://trades.roblox.com/v1/trades/Inbound?*": { data: Object.values(T).map((t) => ({ id: t.id, user: t.offers[1].user, created: t.created, status: "Open" })), nextPageCursor: null },
  "https://trades.roblox.com/v1/trades/*?*": { data: [], nextPageCursor: null }, "https://trades.roblox.com/v2/trades/*": (q) => { const t = T[Number(q.url().split("/").at(-1))]; return { json: t ? v2(t) : {} }; } };

// ── inventory, messages, profiles ──
const things = [[101, "Zeta Hat", 100], [102, "alpha Cap", 50], [104, "Beta Red", null]];
const inventoryRoutes = { "https://inventory.roblox.com/v1/users/*/can-view-inventory": { canView: true }, "https://inventory.roblox.com/v1/users/*/assets/collectibles*": { data: [{ userAssetId: 9001, assetId: 1, name: "Item 1", serialNumber: 42, recentAveragePrice: 1000, assetStock: 5000, isOnHold: false }], nextPageCursor: null },
  "https://inventory.roblox.com/v2/users/*/inventory/*": { data: things.map(([assetId, assetName]) => ({ userAssetId: 5000 + assetId, assetId, assetName, created: at(-90), updated: at(-60) })), nextPageCursor: null },
  "https://catalog.roblox.com/v1/catalog/items/details": (q) => ({ json: { data: JSON.parse(q.postData()).items.map(({ id }) => ({ id, itemType: "Asset", name: "x", price: things.find((x) => x[0] === id)?.[2] ?? 0, itemRestrictions: [], lowestResalePrice: 0 })) } }) };
const chat = `<div id="chat-container" style="position:fixed;right:0;bottom:0;width:360px"><div class="min-height-[48px]" style="display:flex;height:48px;background:#333"><div><span class="text-title-medium">Chat</span><span class="foundation-web-badge">25</span></div><button>x</button></div></div>`;
const day = (back) => { const d = new Date(Date.now() - back * DAY); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** Stored before the pages open: half a year of play, for the calendar on your own profile. */
export const stored = {}; for (let i = 0; i < 150; i += 1 + (i % 3)) (stored[`rx.pt.m.${day(i).slice(0, 7)}@${PME}`] ??= {})[day(i)] = { 9001: 20 + (i * 37) % 200, 9002: 5 };
const header = (html) => html.replace(`<div class="user-profile-header">`, `<div class="user-profile-header"><div class="user-profile-header-details-avatar-container" style="padding:8px"><div class="avatar avatar-card-fullbody" style="width:96px;height:96px;border-radius:50%;background:#7a869a"></div></div>`);
/** Roblox's heading stands inside its carousel (ProfilePlatform bundle, 2026-12-21), so it goes with it. */
const worn = (html) => html.replace(/(<div class="profile-currently-wearing">)(<h2[\s\S]*?<\/h2>)(<div class="profile-carousel"[^>]*>)/, "$1$3$2");
const people = { [`https://users.roblox.com/v1/users/${THEM}`]: { id: THEM, name: "target", description: "I like cats\ns:building stuff", created: "2020-03-01T00:00:00Z" }, [`https://users.roblox.com/v1/users/${PME}`]: { id: PME, name: "me", description: "Hi\ns:old one" }, [`https://avatar.roblox.com/v1/users/${PME}/avatar`]: { assets: [] }, "https://users.roblox.com/v1/description": { description: "Hi\ns:old one" },
  [`https://trades.roblox.com/v1/users/${THEM}/can-trade-with`]: { canTrade: true, status: "CanTrade" } };

const NO3D = /^console: \[ROXTRA\] items\/view c: render error/; // no model is served here: said once, and the picture stays
const rows = (html) => html.replace(/style="display:flex;padding:8px"/g, "").replace("</style>", ".groups-list-item{display:flex;padding:8px}</style>");

/** The switches that hide or replace what others draw. */
export const HIDES = /^(hide\.|ui\.hide|bar\.sidebar(Hidden|Tiny)|bar\.hidePlus|home\.hideTitle|chat\.noBadges|discover\.simple|catalog\.hideOwned|inventory\.redesign|avatar\.studio$|theme\.amoled|perf\.|retro\.)/;
export const pages = [
  page("home", "/home", homePage().replace("</body>", () => `${chat}</body>`), homeRoutes(), { states: [["", null], ["tile", hover(".sdui-game-tile")]],
    known: [/button\.rx-qp "Play"/] }), // while the pointer is on a tile, Play stands over its line of numbers (servers.md)
  page("game", "/games/500/x", game, gameRoutes, { states: [["", null], ["store", click("#tab-store a")], ["servers", click("#tab-game-instances a")], ["badges", click("#tab-rx-badges a")], ["places", click("#tab-rx-subplaces a")]] }),
  page("item", "/catalog/5/x", item({ limited: true, three: true }), itemRoutes(limited, looks), { known: [NO3D] }),
  page("bundle", "/bundles/22/x", item({}).replaceAll("Blue hat", "Winter"), itemRoutes(bundle, looks), { known: [NO3D] }),
  page("marketplace", "/catalog", market().replace('<div class="catalog-search-options-filters"', '<div class="catalog-search-options-top-bar"><button class="filter-select">Clothing</button></div>$&'), answers(shopWorld()), { states: [["", null], ["card", hover(".catalog-item-container")]] }),
  page("profile", `/users/${THEM}/profile`, worn(header(profilePage({ friends: true, made: ["Store", "Games", "Favorites"] }))), profileRoutes([], people), { states: [["", null], ["about", click(".more-btn")]] }),
  page("own profile", `/users/${PME}/profile`, worn(header(profilePage({ friends: true }))), profileRoutes([], people)),
  page("friends", "/users/friends", tabbedPage(), { ...homeRoutes(), ...friendRoutes() }, { states: [["", null], ["requests", (p) => p.evaluate(() => { location.hash = "#!/friend-requests"; })]], back: (p) => p.evaluate(() => { location.hash = ""; }) }),
  page("inventory", `/users/${ME}/inventory`, tradesHtml(`<h1>me's Inventory</h1><p id="own">Roblox's list</p>`), inventoryRoutes),
  page("trades", "/trades", trades, tradeRoutes, { states: [["", null], ["row", hover('.x-row[data-id="2"] > span')]] }),
  page("community", "/communities/609/x", rows(communityPage), groupRoutes(), { nav: false, known: [TWO] }),
  page("communities list", "/communities/609/x", rows(listPage), groupRoutes(), { nav: false,
    known: [TWO, /^stays after switching off: html: data-rx-cab/] }), // the first paint marks <html>; what takes the mark off waits for the community's header, which this page has not
  page("community settings", "/communities/configure?id=609", configPage, groupRoutes()),
  page("charts", "/charts", charts(), { ...answers(shopWorld()), "https://games.roblox.com/v1/games/*/private-servers*": gameRoutes["https://games.roblox.com/v1/games/*/private-servers*"] }, { states: [["", null], ["tile", hover(".game-card-container")]] }),
  page("avatar", "/my/avatar", avatarPage().replace(/([{;])width:600px/g, "$1width:min(600px,100%)").replace(".right-wrapper{", ".right-wrapper{min-width:0;"), avatarWorld().routes(), {
    known: [/avatar editor ApiError: No answer/, /^Roblox says it already: .*(Accessories|Clothing|Cap)"/] }), // the full editor asks from its own frame, which nothing answers here: so Roblox's editor stands, with all our tools. The list of what you wear names items and kinds
  page("account", "/my/account", ACCOUNT, {}),
  page("messages", "/my/messages", `<body><main><div id="content"><h1>Messages</h1><div id="own">Roblox's own messages</div></div></main>${chat}</body>`, { "https://apis.roblox.com/platform-chat-api/v1/get-conversation-metadata": { global_unread_message_count: 25 } }),
];
