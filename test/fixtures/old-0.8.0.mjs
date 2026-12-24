// What a user's saved settings, lists and themes meant in ROXTRA 0.8.0: ids, defaults, choices, limits, risks and storage names, with the code that read them.
// The tests compare the new code with it. Never edit it, and never import it outside tests. No texts of settings: those may change.
var partKey = (id) => `streamer.p.${id}`;
var D = {
  "peek.delay": 350,
  "profile.copyOutfitCap": 1e3,
  "avatar.accessoryCap": 20,
  "servers.joinMode": "roblox",
  "item3d.on": "me",
  "plus.tier": "auto",
  "plus.showFor": "member",
  "trades.fairBand": 5,
  "trades.valueBasis": "value",
  "trades.level": "advanced",
  "money.mode": "off",
  "money.currency": "USD",
  "ui.robuxPrecision": "2",
  "home.rows": "1",
  "home.greetingSource": "builtin",
  "home.greetingMine": "",
  "home.friendsOrder": "",
  "home.width": "",
  "queueJoin.interval": 15,
  "search.shortcut": "ctrl+k",
  "theme.accent": "#7c5cff",
  "theme.roundness": "default",
  "theme.font": "default",
  "ui.dateFormat": "language",
  "theme.creatorMode": "visual",
  "layout.width": 100,
  "list.cardSize": "",
  "notify.friendEvents": "game",
  "notify.quietFrom": 22,
  "notify.quietTo": 8,
  "streamer.preset": "off",
  "adv.customCss": ""
};
for (const [v, s] of [[true, "peek:enabled,outfits,groups profile:wearing,prices,copyOutfit,socialLinks,followsYou,idVerified,communityRoles,rolimons,limiteds,friendsRow,viewOutfits,inventory outfits:cost banned:profile avatar:wrap,repair,gridMulti,advanced,quick,studio,tools,studio3d,ugcTester aved:gizmo,wear,recent servers:enabled,quick,randomButton,health,recent,friends,private,psFriends,regionAuto,privatePage games:psConfirm,paidPrice,restricted,subplaces,avatarNote,statTips,updatedAgo,overview,liveStats,creatorMore,topSongs,allAges,badgePaging,hiddenBadges,badges,badgeSort,badgeDate,badgeOwnership,friendsPlayed,altText,compactBadges playtime:chip items:extras,saleTimer,ownedPrice,rapAfter,friendsOwn,soldIn,priceFloor,fee,owned,bundles,bundleIds,recent,hidden,hover item:insights,rolimons,updatedSales,assetTools,versions item3d:enabled catalog:ownedMarker,hideOwned,quickBuy,leftCount inventory:panel,archive,values buy:balanceAfter,plusPrice discover:playlists,chartTools,hide,quickPlay,tileButtons,tilePlay,likeRatio,roulette store:passes,saleFilter,spent trades:insights,filter,risk,pills,completedDate,recentItems,rolimons,showSerials,robuxAfterTax,native transactions:panel,analytics creator:enabled,gearItem ui:robuxExact,contextMenu,hideAds friends:tools,unfriendNotice,revealBanned,categorize,titles,lastSeen,confirmUnfriend tags:profile,staff,star,verified,banned,new,veteran,mutual,custom home:usernames,status,pins,order,hideEvent,customizeButton,subplace,continueAccurate,continuePrivate,playtime,presenceLinks,playerCounts,greetingAvatar,develop,quickEdit groups:createdDate,placeVisits,fundsPill,hiddenGames,memberCheck,listTools,configTools,layout,folders profileExtras:enabled,friends,notes,creator,extras completion:enabled search:enabled,button,users,games,items,groups,mygames,docs,devforum,local,history,navSuggest,navPower,bannedUsers layout:editor perf:skipOffscreen chat:readAll notify:friendsPinned,newReleases messages:view accounts:enabled streamer:p.robux,p.ownName,p.friends,p.chat,p.groups,p.amounts,p.trades,p.servers,p.personal,p.roxtra,hotkey settings:inRoblox,gearItem"], [false, "avatar:aved,wearOutfit,multiEquip,saveOutfit,bodyAdvanced,emotes,thumbnailCamera,rotator,outfitPerGame servers:psRegen,psQuick,region,privateManage playtime:track items:wear inventory:unfavorite,redesign games:smallThumb,tabOrder,badgeTab,botDetector,badgeQuota,serverControls discover:tilePlaylist,tileHide,tileRandom,tileInfo,tileServers,tileFriends,simple trades:rules,live,blockUser friends:bulkUnfriend,cancelRequest,trusted home:privacy,greeting,greetingUsername,pinnedRow,friendsWheel,hideTitle groups:pendingRequests,configBulk,bulkLeave account:bulkUnblock queueJoin:enabled theme:amoled,accentOn ui:classicPlaceIcons,smoothMotion,hideUpsells,noVideoAutoplay,hideSidebarPromo,hideRobuxBonus,hideChat retro:header,flat,compact bar:sidebarTiny,sidebarToggle,sidebarHidden,sidebarPinned,ageGroup,voiceBan,hidePlus list:lockScroll perf:reduceMotion,lighter hide:playInBrowser,ignoreAll,friendCount,messageCount,appButton,addFriends chat:noBadges notify:friends,trades,messages,items,quiet messages:actions"]]) {
  for (const g of s.split(" ")) {
    const [p, ks] = g.split(":");
    for (const k of ks.split(",")) D[p + "." + k] = v;
  }
}
var DEFAULTS = D;
var CHOICES = { "servers.joinMode": ["roblox", "random", "smallest", "fullest", "closest"], "item3d.on": ["me", "item", "click"], "plus.tier": ["auto", "10", "20", "off"], "plus.showFor": ["member", "always"], "trades.valueBasis": ["value", "rap"], "trades.level": ["beginner", "advanced", "expert"], "money.mode": ["off", "buy", "premium", "devex"], "money.currency": ["USD", "EUR", "GBP", "CAD", "AUD", "NZD", "JPY", "CNY", "HKD", "KRW", "INR", "IDR", "PHP", "THB", "VND", "MYR", "SGD", "TWD", "BRL", "MXN", "ARS", "CLP", "COP", "PEN", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "TRY", "ILS", "AED", "SAR", "ZAR", "EGP", "NGN", "KES", "UAH", "RUB"], "ui.robuxPrecision": ["default", "1", "2", "3", "full"], "home.rows": ["1", "2", "wrap"], "home.greetingSource": ["builtin", "mine", "both", "none"], "home.friendsOrder": ["", "studio,game,online,offline", "game,studio,online,offline", "game,online,studio,offline", "online,game,studio,offline"], "home.width": ["", "wide", "wider", "fill"], "search.shortcut": ["ctrl+k", "alt+k", "ctrl+/", "off"], "theme.roundness": ["default", "sharp", "round", "square"], "theme.font": ["default", "system", "verdana", "mono"], "ui.dateFormat": ["language", "mm/dd/yyyy", "dd/mm/yyyy", "dd.mm.yyyy", "yyyy-mm-dd", "mmm d, yyyy", "d mmm yyyy", "mmmm d, yyyy", "d. mmmm yyyy"], "theme.creatorMode": ["visual", "classic"], "list.cardSize": ["", "compact", "large"], "notify.friendEvents": ["game", "both"], "streamer.preset": ["off", "streaming", "recording", "custom"] };
var RANGES = { "peek.delay": [100, 1e3], "profile.copyOutfitCap": [100, 5e4], "avatar.accessoryCap": [1, 64], "trades.fairBand": [1, 25], "queueJoin.interval": [5, 60], "layout.width": [80, 140], "notify.quietFrom": [0, 23], "notify.quietTo": [0, 23] };
var COLORS = ["theme.accent"];
var SHARED_VERSION = 3;
var local;
var fresh = () => ({
  v: SHARED_VERSION,
  cache: /* @__PURE__ */ new Map(),
  inflight: /* @__PURE__ */ new Map(),
  csrf: { token: "", wait: null },
  slots: { active: 0, waiters: [] },
  thumbCache: /* @__PURE__ */ new Map(),
  thumbQueue: /* @__PURE__ */ new Map(),
  settings: { read: null, subs: /* @__PURE__ */ new Set(), others: /* @__PURE__ */ new Set(), listening: false },
  facts: /* @__PURE__ */ new Map(),
  waits: { obs: null, list: /* @__PURE__ */ new Map() }
});
function shared() {
  if (local) return local;
  const g = globalThis;
  const cur = g.__roxtraShared;
  if (cur && cur.v === SHARED_VERSION) return local = cur;
  if (cur) return local = fresh();
  return local = g.__roxtraShared = fresh();
}
var KEY = "roxtra.settings";
var S = shared().settings;
var queue = Promise.resolve();
var locked = (fn) => {
  const locks = globalThis.navigator?.locks;
  if (locks) return locks.request(KEY, fn);
  const run = queue.then(fn, fn);
  queue = run.catch(() => {
  });
  return run;
};
var OLD_RISKY_DEFAULTS = { "friends.bulkUnfriend": true, "groups.pendingRequests": true };
var MERGED_INTO = {
  "retro.corners": ["theme.roundness", "square"],
  // Retro: square corners -> Corner roundness "Square"
  "retro.font": ["theme.font", "verdana"],
  // Retro: Verdana font -> Font "Verdana (classic)"
  "store.psRegen": ["servers.psRegen", true],
  // Regenerate invite link moved from Store tools to the server browser's Private servers block (it acts on the account: a saved "on" must stay on)
  "perf.lowPowerThumbs": null
  // Skip off-screen images: dropped (the image rule collapsed images sized by their own pixels); nothing carries over
};
function foldMerged(stored) {
  let changed = false;
  for (const [old, to] of Object.entries(MERGED_INTO)) {
    if (!(old in stored)) continue;
    if (to && stored[old] === true) stored[to[0]] = to[1];
    delete stored[old];
    changed = true;
  }
  return changed;
}
var MIGRATED = "roxtra.settingsMigrated";
function migrateSettings(risky = OLD_RISKY_DEFAULTS) {
  return locked(async () => {
    const got = await chrome.storage.local.get([KEY, MIGRATED]);
    const done = got[MIGRATED] === 1 ? ["friends.bulkUnfriend"] : got[MIGRATED] ?? [];
    const todo = Object.keys(risky).filter((k) => !done.includes(k));
    const stored = { ...got[KEY] ?? {} };
    const drop = todo.filter((k) => stored[k] === risky[k]);
    for (const k of drop) delete stored[k];
    const folded = foldMerged(stored);
    if (!todo.length && !folded) return;
    await chrome.storage.local.set({ ...drop.length || folded ? { [KEY]: stored } : {}, ...todo.length ? { [MIGRATED]: [...done, ...todo] } : {} });
    S.read = null;
  });
}
var GROUPS = ["Avatar", "Games", "Items", "Roblox Plus", "Trading", "Spending", "Friends", "Notifications", "Home", "Groups", "Profiles", "Search", "Appearance", "Layout", "Performance", "Cleanup", "Privacy", "Accounts", "Advanced"];
var OPTIONS = [
  { "id": "peek.enabled", "group": "Avatar", "type": "toggle", "default": true },
  { "id": "peek.delay", "group": "Avatar", "type": "range", "default": 350, "parent": "peek.enabled", "min": 100, "max": 1e3, "step": 50 },
  { "id": "profile.wearing", "group": "Avatar", "type": "toggle", "default": true },
  { "id": "profile.prices", "group": "Avatar", "type": "toggle", "default": true, "parent": "profile.wearing" },
  { "id": "outfits.cost", "group": "Avatar", "type": "toggle", "default": true, "parent": "profile.prices" },
  { "id": "profile.copyOutfit", "group": "Avatar", "type": "toggle", "default": true, "risk": "acts-on-account", "needs": "login", "label": "Copy outfit button" },
  { "id": "profile.copyOutfitCap", "group": "Avatar", "type": "range", "default": 1e3, "parent": "profile.copyOutfit", "min": 100, "max": 5e4, "step": 100, "safety": "keep-low", "label": "Ask again above this many Robux" },
  { "id": "peek.outfits", "group": "Avatar", "type": "toggle", "default": true, "parent": "peek.enabled" },
  { "id": "peek.groups", "group": "Avatar", "type": "toggle", "default": true, "parent": "peek.enabled" },
  { "id": "banned.profile", "group": "Avatar", "type": "toggle", "default": true },
  { "id": "avatar.wrap", "group": "Avatar", "type": "toggle", "default": true },
  { "id": "avatar.repair", "group": "Avatar", "type": "toggle", "default": true, "needs": "login" },
  { "id": "avatar.gridMulti", "group": "Avatar", "type": "toggle", "default": true, "risk": "acts-on-account", "needs": "login", "label": "Equip multiple accessories in the editor" },
  { "id": "avatar.advanced", "group": "Avatar", "type": "toggle", "default": true, "risk": "acts-on-account", "needs": "login", "label": '"Advanced" button under the avatar preview' },
  { "id": "avatar.quick", "group": "Avatar", "type": "toggle", "default": true, "risk": "acts-on-account", "needs": "login", "label": "Quick tools under the avatar preview" },
  { "id": "avatar.aved", "group": "Avatar", "type": "toggle", "default": false, "risk": "acts-on-account", "needs": "login", "label": "ROXTRA avatar editor" },
  { "id": "avatar.studio", "group": "Avatar", "type": "toggle", "default": true, "risk": "acts-on-account", "needs": "login", "label": "ROXTRA Avatar Editor (full editor)" },
  { "id": "aved.gizmo", "group": "Avatar", "type": "toggle", "default": true, "parent": "avatar.aved" },
  { "id": "aved.wear", "group": "Avatar", "type": "toggle", "default": true, "parent": "avatar.aved" },
  { "id": "aved.recent", "group": "Avatar", "type": "toggle", "default": true, "parent": "avatar.aved" },
  { "id": "avatar.tools", "group": "Avatar", "type": "toggle", "default": true, "needs": "login" },
  { "id": "avatar.wearOutfit", "group": "Avatar", "type": "toggle", "default": false, "parent": "avatar.tools", "risk": "acts-on-account", "needs": "login", "label": "Wear outfits from the avatar tools" },
  { "id": "avatar.multiEquip", "group": "Avatar", "type": "toggle", "default": false, "parent": "avatar.tools", "risk": "acts-on-account", "needs": "login", "label": "Equip multiple accessories (wear plan)" },
  { "id": "avatar.saveOutfit", "group": "Avatar", "type": "toggle", "default": false, "parent": "avatar.tools", "risk": "acts-on-account", "needs": "login", "label": "Save and overwrite outfits from the avatar tools" },
  { "id": "avatar.bodyAdvanced", "group": "Avatar", "type": "toggle", "default": false, "parent": "avatar.tools", "risk": "acts-on-account", "needs": "login", "label": "Exact body scales and colours" },
  { "id": "avatar.studio3d", "group": "Avatar", "type": "toggle", "default": true, "parent": "avatar.tools", "needs": "login" },
  { "id": "avatar.accessoryCap", "group": "Avatar", "type": "range", "default": 20, "parent": "avatar.tools", "min": 1, "max": 64, "step": 1 },
  { "id": "avatar.emotes", "group": "Avatar", "type": "toggle", "default": false, "parent": "avatar.tools", "risk": "acts-on-account", "needs": "login", "label": "Emote slots in the avatar tools" },
  { "id": "avatar.thumbnailCamera", "group": "Avatar", "type": "toggle", "default": false, "parent": "avatar.tools", "risk": "acts-on-account", "needs": "login", "label": "Change profile thumbnail camera and pose" },
  { "id": "avatar.rotator", "group": "Avatar", "type": "toggle", "default": false, "parent": "avatar.tools", "risk": "acts-on-account", "needs": "login", "label": "Outfit rotator" },
  { "id": "avatar.outfitPerGame", "group": "Avatar", "type": "toggle", "default": false, "parent": "avatar.tools", "risk": "acts-on-account", "needs": "login", "label": "Outfit per game" },
  { "id": "servers.enabled", "group": "Games", "type": "toggle", "default": true },
  { "id": "servers.quick", "group": "Games", "type": "toggle", "default": true },
  { "id": "servers.randomButton", "group": "Games", "type": "toggle", "default": true, "parent": "servers.quick" },
  { "id": "servers.joinMode", "group": "Games", "type": "select", "default": "roblox", "parent": "servers.quick", "risk": "launches", "needs": "login", "choices": [{ "value": "roblox" }, { "value": "random" }, { "value": "smallest" }, { "value": "fullest" }, { "value": "closest" }], "label": "What Play does" },
  { "id": "servers.health", "group": "Games", "type": "toggle", "default": true, "parent": "servers.enabled" },
  { "id": "servers.recent", "group": "Games", "type": "toggle", "default": true, "parent": "servers.enabled" },
  { "id": "servers.friends", "group": "Games", "type": "toggle", "default": true, "parent": "servers.enabled", "needs": "login" },
  { "id": "servers.private", "group": "Games", "type": "toggle", "default": true, "parent": "servers.enabled", "needs": "login" },
  { "id": "servers.psRegen", "group": "Games", "type": "toggle", "default": false, "parent": "servers.private", "risk": "acts-on-account", "needs": "login", "label": "Regenerate private-server invite link" },
  { "id": "servers.psQuick", "group": "Games", "type": "toggle", "default": false, "parent": "servers.private", "risk": "acts-on-account", "needs": "login", "label": "Private server quick options" },
  { "id": "servers.psFriends", "group": "Games", "type": "toggle", "default": true, "parent": "servers.private", "needs": "login" },
  { "id": "games.psConfirm", "group": "Games", "type": "toggle", "default": true, "safety": "keep-on", "needs": "login", "label": "Confirm before joining private server links" },
  { "id": "servers.region", "group": "Games", "type": "toggle", "default": false, "parent": "servers.enabled", "risk": "background", "needs": "login", "label": "Server region (city on each server, Join closest)" },
  { "id": "servers.regionAuto", "group": "Games", "type": "toggle", "default": true, "parent": "servers.region", "needs": "login" },
  { "id": "servers.privatePage", "group": "Games", "type": "toggle", "default": true, "needs": "login" },
  { "id": "servers.privateManage", "group": "Games", "type": "toggle", "default": false, "parent": "servers.privatePage", "risk": "acts-on-account", "needs": "login", "label": "Change private server settings from the overview" },
  { "id": "playtime.track", "group": "Games", "type": "toggle", "default": false, "risk": "background", "needs": "login", "label": "Track my playtime (local, background)" },
  { "id": "playtime.chip", "group": "Games", "type": "toggle", "default": true },
  { "id": "items.extras", "group": "Items", "type": "toggle", "default": true },
  { "id": "item.insights", "group": "Items", "type": "toggle", "default": true },
  { "id": "item.rolimons", "group": "Items", "type": "toggle", "default": true, "parent": "item.insights" },
  { "id": "items.saleTimer", "group": "Items", "type": "toggle", "default": true, "parent": "items.extras" },
  { "id": "items.ownedPrice", "group": "Items", "type": "toggle", "default": true, "parent": "items.extras", "needs": "login" },
  { "id": "items.rapAfter", "group": "Items", "type": "toggle", "default": true, "parent": "items.extras" },
  { "id": "items.friendsOwn", "group": "Items", "type": "toggle", "default": true, "parent": "items.extras", "needs": "login" },
  { "id": "items.soldIn", "group": "Items", "type": "toggle", "default": true, "parent": "items.extras" },
  { "id": "items.wear", "group": "Items", "type": "toggle", "default": false, "parent": "items.extras", "risk": "acts-on-account", "needs": "login", "label": "Wear / Take off from the item page" },
  { "id": "items.priceFloor", "group": "Items", "type": "toggle", "default": true, "parent": "items.extras", "needs": "login" },
  { "id": "items.fee", "group": "Items", "type": "toggle", "default": true, "parent": "items.extras" },
  { "id": "items.owned", "group": "Items", "type": "toggle", "default": true, "parent": "items.extras", "needs": "login" },
  { "id": "items.bundles", "group": "Items", "type": "toggle", "default": true, "parent": "items.extras" },
  { "id": "items.bundleIds", "group": "Items", "type": "toggle", "default": true, "parent": "items.extras" },
  { "id": "item3d.enabled", "group": "Items", "type": "toggle", "default": true, "needs": "login" },
  { "id": "item3d.on", "group": "Items", "type": "select", "default": "me", "parent": "item3d.enabled", "choices": [{ "value": "me" }, { "value": "item" }, { "value": "click" }] },
  { "id": "avatar.ugcTester", "group": "Avatar", "type": "toggle", "default": true, "needs": "login" },
  { "id": "items.recent", "group": "Items", "type": "toggle", "default": true, "parent": "items.extras" },
  { "id": "catalog.ownedMarker", "group": "Items", "type": "toggle", "default": true, "needs": "login" },
  { "id": "catalog.hideOwned", "group": "Items", "type": "toggle", "default": true, "parent": "catalog.ownedMarker", "needs": "login" },
  { "id": "catalog.quickBuy", "group": "Items", "type": "toggle", "default": true, "risk": "acts-on-account", "needs": "login", "label": "Buy button on Marketplace cards" },
  { "id": "catalog.leftCount", "group": "Items", "type": "toggle", "default": true },
  { "id": "item.updatedSales", "group": "Items", "type": "toggle", "default": true },
  { "id": "item.assetTools", "group": "Items", "type": "toggle", "default": true },
  { "id": "item.versions", "group": "Items", "type": "toggle", "default": true, "parent": "item.assetTools", "needs": "login" },
  { "id": "inventory.panel", "group": "Items", "type": "toggle", "default": true },
  { "id": "inventory.archive", "group": "Items", "type": "toggle", "default": true, "parent": "inventory.panel" },
  { "id": "inventory.unfavorite", "group": "Items", "type": "toggle", "default": false, "parent": "inventory.panel", "risk": "acts-on-account", "needs": "login", "label": "Unfavorite from the favorites grid" },
  { "id": "inventory.values", "group": "Items", "type": "toggle", "default": true, "parent": "inventory.panel" },
  { "id": "inventory.redesign", "group": "Items", "type": "toggle", "default": false, "parent": "inventory.panel" },
  { "id": "buy.balanceAfter", "group": "Items", "type": "toggle", "default": true, "safety": "keep-on", "label": "Balance after purchase" },
  { "id": "buy.plusPrice", "group": "Items", "type": "toggle", "default": true, "parent": "buy.balanceAfter" },
  { "id": "items.hidden", "group": "Items", "type": "toggle", "default": true },
  { "id": "games.paidPrice", "group": "Games", "type": "toggle", "default": true },
  { "id": "games.restricted", "group": "Games", "type": "toggle", "default": true },
  { "id": "plus.tier", "group": "Roblox Plus", "type": "select", "default": "auto", "choices": [{ "value": "auto" }, { "value": "10" }, { "value": "20" }, { "value": "off" }] },
  { "id": "plus.showFor", "group": "Roblox Plus", "type": "select", "default": "member", "choices": [{ "value": "member" }, { "value": "always" }] },
  { "id": "games.subplaces", "group": "Games", "type": "toggle", "default": true },
  { "id": "games.avatarNote", "group": "Games", "type": "toggle", "default": true, "needs": "login" },
  { "id": "games.statTips", "group": "Games", "type": "toggle", "default": true },
  { "id": "games.updatedAgo", "group": "Games", "type": "toggle", "default": true },
  { "id": "games.overview", "group": "Games", "type": "toggle", "default": true },
  { "id": "games.liveStats", "group": "Games", "type": "toggle", "default": true },
  { "id": "games.creatorMore", "group": "Games", "type": "toggle", "default": true, "parent": "games.overview" },
  { "id": "games.topSongs", "group": "Games", "type": "toggle", "default": true },
  { "id": "games.allAges", "group": "Games", "type": "toggle", "default": true, "needs": "login" },
  { "id": "games.smallThumb", "group": "Games", "type": "toggle", "default": false },
  { "id": "games.tabOrder", "group": "Games", "type": "toggle", "default": false },
  { "id": "games.badgeTab", "group": "Games", "type": "toggle", "default": false, "parent": "games.badges" },
  { "id": "games.badgePaging", "group": "Games", "type": "toggle", "default": true, "parent": "games.badgeSort" },
  { "id": "games.hiddenBadges", "group": "Games", "type": "toggle", "default": true, "parent": "games.badges", "needs": "login" },
  { "id": "games.badges", "group": "Games", "type": "toggle", "default": true },
  { "id": "games.badgeSort", "group": "Games", "type": "toggle", "default": true, "parent": "games.badges" },
  { "id": "games.badgeDate", "group": "Games", "type": "toggle", "default": true, "parent": "games.badges", "needs": "login" },
  { "id": "games.badgeOwnership", "group": "Games", "type": "toggle", "default": true, "parent": "games.badges", "needs": "login" },
  { "id": "games.botDetector", "group": "Games", "type": "toggle", "default": false },
  { "id": "games.friendsPlayed", "group": "Games", "type": "toggle", "default": true, "needs": "login" },
  { "id": "games.altText", "group": "Games", "type": "toggle", "default": true },
  { "id": "games.badgeQuota", "group": "Games", "type": "toggle", "default": false },
  { "id": "games.serverControls", "group": "Games", "type": "toggle", "default": false, "risk": "acts-on-account", "needs": "login", "label": "Restart or shut down servers from the game page" },
  { "id": "games.compactBadges", "group": "Games", "type": "toggle", "default": true, "parent": "games.badges" },
  { "id": "discover.playlists", "group": "Games", "type": "toggle", "default": true },
  { "id": "discover.chartTools", "group": "Games", "type": "toggle", "default": true },
  { "id": "discover.hide", "group": "Games", "type": "toggle", "default": true },
  { "id": "discover.quickPlay", "group": "Games", "type": "toggle", "default": true },
  { "id": "discover.tileButtons", "group": "Games", "type": "toggle", "default": true },
  { "id": "discover.tilePlaylist", "group": "Games", "type": "toggle", "default": false, "parent": "discover.tileButtons" },
  { "id": "discover.tileHide", "group": "Games", "type": "toggle", "default": false, "parent": "discover.tileButtons" },
  { "id": "discover.tileRandom", "group": "Games", "type": "toggle", "default": false, "parent": "discover.tileButtons" },
  { "id": "discover.tilePlay", "group": "Games", "type": "toggle", "default": true, "parent": "discover.tileButtons" },
  { "id": "discover.tileInfo", "group": "Games", "type": "toggle", "default": false, "parent": "discover.tileButtons" },
  { "id": "discover.tileServers", "group": "Games", "type": "toggle", "default": false, "parent": "discover.tileButtons" },
  { "id": "discover.tileFriends", "group": "Games", "type": "toggle", "default": false, "parent": "discover.tileButtons", "needs": "login" },
  { "id": "discover.likeRatio", "group": "Games", "type": "toggle", "default": true },
  { "id": "discover.roulette", "group": "Games", "type": "toggle", "default": true },
  { "id": "discover.simple", "group": "Games", "type": "toggle", "default": false },
  { "id": "store.passes", "group": "Games", "type": "toggle", "default": true },
  { "id": "store.saleFilter", "group": "Games", "type": "toggle", "default": true, "parent": "store.passes" },
  { "id": "store.spent", "group": "Games", "type": "toggle", "default": true, "needs": "login" },
  { "id": "trades.insights", "group": "Trading", "type": "toggle", "default": true, "needs": "login" },
  { "id": "trades.fairBand", "group": "Trading", "type": "range", "default": 5, "parent": "trades.insights", "min": 1, "max": 25, "step": 1 },
  { "id": "trades.rules", "group": "Trading", "type": "toggle", "default": false, "parent": "trades.insights", "needs": "login" },
  { "id": "trades.live", "group": "Trading", "type": "toggle", "default": false, "parent": "trades.rules", "risk": "acts-on-account", "needs": "login", "label": "Trade rules: allow confirmed declines and cancellations" },
  { "id": "trades.blockUser", "group": "Trading", "type": "toggle", "default": false, "parent": "trades.insights", "risk": "acts-on-account", "needs": "login", "label": "Block button on inbound trades" },
  { "id": "trades.filter", "group": "Trading", "type": "toggle", "default": true, "parent": "trades.insights" },
  { "id": "trades.risk", "group": "Trading", "type": "toggle", "default": true, "parent": "trades.insights" },
  { "id": "trades.pills", "group": "Trading", "type": "toggle", "default": true, "parent": "trades.insights" },
  { "id": "trades.completedDate", "group": "Trading", "type": "toggle", "default": true, "parent": "trades.insights" },
  { "id": "trades.recentItems", "group": "Trading", "type": "toggle", "default": true, "parent": "trades.insights" },
  { "id": "trades.rolimons", "group": "Trading", "type": "toggle", "default": true, "parent": "trades.insights" },
  { "id": "trades.valueBasis", "group": "Trading", "type": "select", "default": "value", "parent": "trades.rolimons", "choices": [{ "value": "value" }, { "value": "rap" }] },
  { "id": "trades.level", "group": "Trading", "type": "select", "default": "advanced", "parent": "trades.native", "choices": [{ "value": "beginner" }, { "value": "advanced" }, { "value": "expert" }] },
  { "id": "trades.showSerials", "group": "Trading", "type": "toggle", "default": true, "parent": "trades.level", "parentValue": ["advanced", "expert"] },
  { "id": "trades.robuxAfterTax", "group": "Trading", "type": "toggle", "default": true, "parent": "trades.native" },
  { "id": "trades.native", "group": "Trading", "type": "toggle", "default": true, "parent": "trades.rolimons", "needs": "login" },
  { "id": "transactions.panel", "group": "Spending", "type": "toggle", "default": true, "needs": "login" },
  { "id": "transactions.analytics", "group": "Spending", "type": "toggle", "default": true, "needs": "login" },
  { "id": "creator.enabled", "group": "Spending", "type": "toggle", "default": true, "needs": "login" },
  { "id": "creator.gearItem", "group": "Spending", "type": "toggle", "default": true, "parent": "creator.enabled" },
  { "id": "money.mode", "group": "Spending", "type": "select", "default": "off", "choices": [{ "value": "off" }, { "value": "buy" }, { "value": "premium" }, { "value": "devex" }] },
  { "id": "money.currency", "group": "Spending", "type": "select", "default": "USD", "parent": "money.mode", "parentValue": ["buy", "premium", "devex"], "choices": [{ "value": "USD" }, { "value": "EUR" }, { "value": "GBP" }, { "value": "CAD" }, { "value": "AUD" }, { "value": "NZD" }, { "value": "JPY" }, { "value": "CNY" }, { "value": "HKD" }, { "value": "KRW" }, { "value": "INR" }, { "value": "IDR" }, { "value": "PHP" }, { "value": "THB" }, { "value": "VND" }, { "value": "MYR" }, { "value": "SGD" }, { "value": "TWD" }, { "value": "BRL" }, { "value": "MXN" }, { "value": "ARS" }, { "value": "CLP" }, { "value": "COP" }, { "value": "PEN" }, { "value": "CHF" }, { "value": "SEK" }, { "value": "NOK" }, { "value": "DKK" }, { "value": "PLN" }, { "value": "CZK" }, { "value": "HUF" }, { "value": "RON" }, { "value": "TRY" }, { "value": "ILS" }, { "value": "AED" }, { "value": "SAR" }, { "value": "ZAR" }, { "value": "EGP" }, { "value": "NGN" }, { "value": "KES" }, { "value": "UAH" }, { "value": "RUB" }] },
  { "id": "ui.robuxExact", "group": "Spending", "type": "toggle", "default": true, "needs": "login" },
  { "id": "ui.robuxPrecision", "group": "Spending", "type": "select", "default": "2", "needs": "login", "choices": [{ "value": "default" }, { "value": "1" }, { "value": "2" }, { "value": "3" }, { "value": "full" }] },
  { "id": "friends.tools", "group": "Friends", "type": "toggle", "default": true, "needs": "login" },
  { "id": "friends.bulkUnfriend", "group": "Friends", "type": "toggle", "default": false, "parent": "friends.categorize", "risk": "acts-on-account", "needs": "login", "label": "Bulk unfriend" },
  { "id": "friends.unfriendNotice", "group": "Friends", "type": "toggle", "default": true, "parent": "friends.categorize", "needs": "login" },
  { "id": "friends.revealBanned", "group": "Friends", "type": "toggle", "default": true, "needs": "login" },
  { "id": "friends.categorize", "group": "Friends", "type": "toggle", "default": true, "needs": "login" },
  { "id": "friends.titles", "group": "Friends", "type": "toggle", "default": true, "parent": "friends.categorize", "needs": "login" },
  { "id": "friends.lastSeen", "group": "Friends", "type": "toggle", "default": true, "parent": "friends.categorize", "needs": "login" },
  { "id": "friends.confirmUnfriend", "group": "Friends", "type": "toggle", "default": true, "safety": "keep-on", "needs": "login", "label": "Ask before Unfriend on profiles" },
  { "id": "friends.cancelRequest", "group": "Friends", "type": "toggle", "default": false, "risk": "acts-on-account", "needs": "login", "label": "Cancel a friend request you sent" },
  { "id": "friends.trusted", "group": "Friends", "type": "toggle", "default": false, "risk": "acts-on-account", "needs": "login", "label": "Trusted friend actions on profiles" },
  { "id": "tags.profile", "group": "Friends", "type": "toggle", "default": true },
  { "id": "tags.staff", "group": "Friends", "type": "toggle", "default": true },
  { "id": "tags.star", "group": "Friends", "type": "toggle", "default": true },
  { "id": "tags.verified", "group": "Friends", "type": "toggle", "default": true },
  { "id": "tags.banned", "group": "Friends", "type": "toggle", "default": true },
  { "id": "tags.new", "group": "Friends", "type": "toggle", "default": true },
  { "id": "tags.veteran", "group": "Friends", "type": "toggle", "default": true },
  { "id": "tags.mutual", "group": "Friends", "type": "toggle", "default": true },
  { "id": "tags.custom", "group": "Friends", "type": "toggle", "default": true },
  { "id": "home.usernames", "group": "Home", "type": "toggle", "default": true },
  { "id": "home.status", "group": "Home", "type": "toggle", "default": true, "needs": "login" },
  { "id": "home.rows", "group": "Home", "type": "select", "default": "1", "choices": [{ "value": "1" }, { "value": "2" }, { "value": "wrap" }] },
  { "id": "home.pins", "group": "Home", "type": "toggle", "default": true },
  { "id": "home.order", "group": "Home", "type": "toggle", "default": true },
  { "id": "home.hideEvent", "group": "Home", "type": "toggle", "default": true },
  { "id": "home.customizeButton", "group": "Home", "type": "toggle", "default": true },
  { "id": "home.privacy", "group": "Home", "type": "toggle", "default": false, "risk": "acts-on-account", "needs": "login", "label": "Quick privacy buttons (changes your account settings)" },
  { "id": "home.subplace", "group": "Home", "type": "toggle", "default": true, "needs": "login" },
  { "id": "home.continueAccurate", "group": "Home", "type": "toggle", "default": true, "needs": "login" },
  { "id": "home.continuePrivate", "group": "Home", "type": "toggle", "default": true, "needs": "login" },
  { "id": "home.playtime", "group": "Home", "type": "toggle", "default": true },
  { "id": "home.presenceLinks", "group": "Home", "type": "toggle", "default": true, "parent": "home.status", "needs": "login" },
  { "id": "home.playerCounts", "group": "Home", "type": "toggle", "default": true, "needs": "login" },
  { "id": "home.greeting", "group": "Home", "type": "toggle", "default": false, "needs": "login" },
  { "id": "home.greetingAvatar", "group": "Home", "type": "toggle", "default": true, "parent": "home.greeting" },
  { "id": "home.greetingUsername", "group": "Home", "type": "toggle", "default": false, "parent": "home.greeting" },
  { "id": "home.greetingSource", "group": "Home", "type": "select", "default": "builtin", "parent": "home.greeting", "choices": [{ "value": "builtin" }, { "value": "mine" }, { "value": "both" }, { "value": "none" }] },
  { "id": "home.greetingMine", "group": "Home", "type": "textarea", "default": "", "parent": "home.greetingSource", "parentValue": ["mine", "both"] },
  { "id": "home.develop", "group": "Home", "type": "toggle", "default": true, "needs": "login" },
  { "id": "home.quickEdit", "group": "Home", "type": "toggle", "default": true, "parent": "home.develop", "needs": "login" },
  { "id": "home.friendsOrder", "group": "Home", "type": "select", "default": "", "needs": "login", "choices": [{ "value": "" }, { "value": "studio,game,online,offline" }, { "value": "game,studio,online,offline" }, { "value": "game,online,studio,offline" }, { "value": "online,game,studio,offline" }] },
  { "id": "home.pinnedRow", "group": "Home", "type": "toggle", "default": false, "parent": "home.pins" },
  { "id": "home.friendsWheel", "group": "Home", "type": "toggle", "default": false },
  { "id": "home.hideTitle", "group": "Home", "type": "toggle", "default": false },
  { "id": "home.width", "group": "Home", "type": "select", "default": "", "choices": [{ "value": "" }, { "value": "wide" }, { "value": "wider" }, { "value": "fill" }] },
  { "id": "groups.createdDate", "group": "Groups", "type": "toggle", "default": true },
  { "id": "groups.placeVisits", "group": "Groups", "type": "toggle", "default": true },
  { "id": "groups.fundsPill", "group": "Groups", "type": "toggle", "default": true, "needs": "login" },
  { "id": "groups.hiddenGames", "group": "Groups", "type": "toggle", "default": true },
  { "id": "groups.memberCheck", "group": "Groups", "type": "toggle", "default": true },
  { "id": "groups.pendingRequests", "group": "Groups", "type": "toggle", "default": false, "needs": "login" },
  { "id": "groups.listTools", "group": "Groups", "type": "toggle", "default": true, "needs": "login" },
  { "id": "groups.configTools", "group": "Groups", "type": "toggle", "default": true, "needs": "login" },
  { "id": "groups.configBulk", "group": "Groups", "type": "toggle", "default": false, "parent": "groups.configTools", "risk": "acts-on-account", "needs": "login", "label": "Bulk role change and exile" },
  { "id": "groups.layout", "group": "Groups", "type": "toggle", "default": true },
  { "id": "groups.folders", "group": "Groups", "type": "toggle", "default": true, "needs": "login" },
  { "id": "groups.bulkLeave", "group": "Groups", "type": "toggle", "default": false, "risk": "acts-on-account", "needs": "login", "label": "Bulk leave communities" },
  { "id": "account.bulkUnblock", "group": "Friends", "type": "toggle", "default": false, "risk": "acts-on-account", "needs": "login", "label": "Bulk unblock" },
  { "id": "profileExtras.enabled", "group": "Profiles", "type": "toggle", "default": true },
  { "id": "profileExtras.friends", "group": "Profiles", "type": "toggle", "default": true, "parent": "profileExtras.enabled" },
  { "id": "profileExtras.notes", "group": "Profiles", "type": "toggle", "default": true, "parent": "profileExtras.enabled" },
  { "id": "profileExtras.creator", "group": "Profiles", "type": "toggle", "default": true, "parent": "profileExtras.enabled" },
  { "id": "profileExtras.extras", "group": "Profiles", "type": "toggle", "default": true, "parent": "profileExtras.enabled" },
  { "id": "profile.socialLinks", "group": "Profiles", "type": "toggle", "default": true, "needs": "login" },
  { "id": "profile.followsYou", "group": "Profiles", "type": "toggle", "default": true, "needs": "login" },
  { "id": "profile.idVerified", "group": "Profiles", "type": "toggle", "default": true, "needs": "login" },
  { "id": "profile.communityRoles", "group": "Profiles", "type": "toggle", "default": true },
  { "id": "profile.rolimons", "group": "Profiles", "type": "toggle", "default": true, "parent": "profileExtras.enabled" },
  { "id": "profile.limiteds", "group": "Profiles", "type": "toggle", "default": true },
  { "id": "profile.friendsRow", "group": "Profiles", "type": "toggle", "default": true },
  { "id": "profile.viewOutfits", "group": "Profiles", "type": "toggle", "default": true },
  { "id": "queueJoin.enabled", "group": "Profiles", "type": "toggle", "default": false, "risk": "launches", "needs": "login", "label": "Queue to join on profiles" },
  { "id": "queueJoin.interval", "group": "Profiles", "type": "range", "default": 15, "parent": "queueJoin.enabled", "min": 5, "max": 60, "step": 5 },
  { "id": "profile.inventory", "group": "Profiles", "type": "toggle", "default": true },
  { "id": "completion.enabled", "group": "Profiles", "type": "toggle", "default": true },
  { "id": "search.enabled", "group": "Search", "type": "toggle", "default": true },
  { "id": "search.shortcut", "group": "Search", "type": "select", "default": "ctrl+k", "parent": "search.enabled", "choices": [{ "value": "ctrl+k" }, { "value": "alt+k" }, { "value": "ctrl+/" }, { "value": "off" }] },
  { "id": "search.button", "group": "Search", "type": "toggle", "default": true, "parent": "search.enabled" },
  { "id": "search.users", "group": "Search", "type": "toggle", "default": true, "parent": "search.enabled" },
  { "id": "search.games", "group": "Search", "type": "toggle", "default": true, "parent": "search.enabled" },
  { "id": "search.items", "group": "Search", "type": "toggle", "default": true, "parent": "search.enabled" },
  { "id": "search.groups", "group": "Search", "type": "toggle", "default": true, "parent": "search.enabled" },
  { "id": "search.mygames", "group": "Search", "type": "toggle", "default": true, "parent": "search.enabled" },
  { "id": "search.docs", "group": "Search", "type": "toggle", "default": true, "parent": "search.enabled" },
  { "id": "search.devforum", "group": "Search", "type": "toggle", "default": true, "parent": "search.enabled" },
  { "id": "search.local", "group": "Search", "type": "toggle", "default": true, "parent": "search.enabled" },
  { "id": "search.history", "group": "Search", "type": "toggle", "default": true, "parent": "search.enabled" },
  { "id": "search.navSuggest", "group": "Search", "type": "toggle", "default": true },
  { "id": "search.navPower", "group": "Search", "type": "toggle", "default": true, "parent": "search.navSuggest", "requires": "search.enabled" },
  { "id": "search.bannedUsers", "group": "Search", "type": "toggle", "default": true },
  { "id": "ui.contextMenu", "group": "Search", "type": "toggle", "default": true },
  { "id": "theme.amoled", "group": "Appearance", "type": "toggle", "default": false },
  { "id": "theme.accentOn", "group": "Appearance", "type": "toggle", "default": false },
  { "id": "theme.accent", "group": "Appearance", "type": "color", "default": "#7c5cff", "parent": "theme.accentOn" },
  { "id": "theme.roundness", "group": "Appearance", "type": "select", "default": "default", "choices": [{ "value": "default" }, { "value": "sharp" }, { "value": "round" }, { "value": "square" }] },
  { "id": "theme.font", "group": "Appearance", "type": "select", "default": "default", "choices": [{ "value": "default" }, { "value": "system" }, { "value": "verdana" }, { "value": "mono" }] },
  { "id": "ui.dateFormat", "group": "Appearance", "type": "select", "default": "language", "choices": [{ "value": "language" }, { "value": "mm/dd/yyyy" }, { "value": "dd/mm/yyyy" }, { "value": "dd.mm.yyyy" }, { "value": "yyyy-mm-dd" }, { "value": "mmm d, yyyy" }, { "value": "d mmm yyyy" }, { "value": "mmmm d, yyyy" }, { "value": "d. mmmm yyyy" }] },
  { "id": "ui.classicPlaceIcons", "group": "Appearance", "type": "toggle", "default": false },
  { "id": "theme.creatorMode", "group": "Appearance", "type": "select", "default": "visual", "choices": [{ "value": "visual" }, { "value": "classic" }] },
  { "id": "layout.width", "group": "Appearance", "type": "range", "default": 100, "min": 80, "max": 140, "step": 5 },
  { "id": "layout.editor", "group": "Layout", "type": "toggle", "default": true },
  { "id": "retro.header", "group": "Layout", "type": "toggle", "default": false },
  { "id": "retro.flat", "group": "Layout", "type": "toggle", "default": false },
  { "id": "retro.compact", "group": "Layout", "type": "toggle", "default": false },
  { "id": "bar.sidebarTiny", "group": "Layout", "type": "toggle", "default": false },
  { "id": "bar.sidebarToggle", "group": "Layout", "type": "toggle", "default": false },
  { "id": "bar.sidebarHidden", "group": "Layout", "type": "toggle", "default": false, "parent": "bar.sidebarToggle" },
  { "id": "bar.sidebarPinned", "group": "Layout", "type": "toggle", "default": false },
  { "id": "bar.ageGroup", "group": "Layout", "type": "toggle", "default": false, "needs": "login" },
  { "id": "bar.voiceBan", "group": "Layout", "type": "toggle", "default": false, "needs": "login" },
  { "id": "list.cardSize", "group": "Layout", "type": "select", "default": "", "choices": [{ "value": "" }, { "value": "compact" }, { "value": "large" }] },
  { "id": "list.lockScroll", "group": "Layout", "type": "toggle", "default": false },
  { "id": "ui.smoothMotion", "group": "Performance", "type": "toggle", "default": false },
  { "id": "perf.reduceMotion", "group": "Performance", "type": "toggle", "default": false },
  { "id": "perf.skipOffscreen", "group": "Performance", "type": "toggle", "default": true },
  { "id": "perf.lighter", "group": "Performance", "type": "toggle", "default": false },
  { "id": "ui.hideAds", "group": "Cleanup", "type": "toggle", "default": true },
  { "id": "ui.hideUpsells", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "ui.noVideoAutoplay", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "ui.hideSidebarPromo", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "bar.hidePlus", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "ui.hideRobuxBonus", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "hide.playInBrowser", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "hide.ignoreAll", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "hide.friendCount", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "hide.messageCount", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "hide.appButton", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "hide.addFriends", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "ui.hideChat", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "chat.readAll", "group": "Cleanup", "type": "toggle", "default": true, "risk": "acts-on-account", "needs": "login", "label": '"Mark all as read" in the chat' },
  { "id": "chat.noBadges", "group": "Cleanup", "type": "toggle", "default": false },
  { "id": "notify.friends", "group": "Notifications", "type": "toggle", "default": false, "risk": "background", "needs": "login", "label": "Friend activity notifications (background)" },
  { "id": "notify.friendsPinned", "group": "Notifications", "type": "toggle", "default": true, "parent": "notify.friends" },
  { "id": "notify.friendEvents", "group": "Notifications", "type": "select", "default": "game", "parent": "notify.friends", "choices": [{ "value": "game" }, { "value": "both" }] },
  { "id": "notify.trades", "group": "Notifications", "type": "toggle", "default": false, "risk": "background", "needs": "login", "label": "Trade notifications (background)" },
  { "id": "notify.messages", "group": "Notifications", "type": "toggle", "default": false, "risk": "background", "needs": "login", "label": "New message notifications (background)" },
  { "id": "messages.view", "group": "Notifications", "type": "toggle", "default": true, "needs": "login" },
  { "id": "messages.actions", "group": "Notifications", "type": "toggle", "default": false, "parent": "messages.view", "risk": "acts-on-account", "needs": "login", "label": "Mark read, unread and archive from the messages view" },
  { "id": "notify.items", "group": "Notifications", "type": "toggle", "default": false, "risk": "background", "label": "Item notifier (background)" },
  { "id": "notify.newReleases", "group": "Notifications", "type": "toggle", "default": true, "parent": "notify.items" },
  { "id": "notify.quiet", "group": "Notifications", "type": "toggle", "default": false },
  { "id": "notify.quietFrom", "group": "Notifications", "type": "range", "default": 22, "parent": "notify.quiet", "min": 0, "max": 23, "step": 1 },
  { "id": "notify.quietTo", "group": "Notifications", "type": "range", "default": 8, "parent": "notify.quiet", "min": 0, "max": 23, "step": 1 },
  { "id": "accounts.enabled", "group": "Accounts", "type": "toggle", "default": true, "risk": "acts-on-account", "label": "Account switcher (this computer only)" },
  { "id": "streamer.preset", "group": "Privacy", "type": "select", "default": "off", "choices": [{ "value": "off" }, { "value": "streaming" }, { "value": "recording" }, { "value": "custom" }] },
  { "id": "streamer.p.robux", "group": "Privacy", "type": "toggle", "default": true, "parent": "streamer.preset", "parentValue": "custom" },
  { "id": "streamer.p.ownName", "group": "Privacy", "type": "toggle", "default": true, "parent": "streamer.preset", "parentValue": "custom" },
  { "id": "streamer.p.friends", "group": "Privacy", "type": "toggle", "default": true, "parent": "streamer.preset", "parentValue": "custom" },
  { "id": "streamer.p.chat", "group": "Privacy", "type": "toggle", "default": true, "parent": "streamer.preset", "parentValue": "custom" },
  { "id": "streamer.p.groups", "group": "Privacy", "type": "toggle", "default": true, "parent": "streamer.preset", "parentValue": "custom" },
  { "id": "streamer.p.amounts", "group": "Privacy", "type": "toggle", "default": true, "parent": "streamer.preset", "parentValue": "custom" },
  { "id": "streamer.p.trades", "group": "Privacy", "type": "toggle", "default": true, "parent": "streamer.preset", "parentValue": "custom" },
  { "id": "streamer.p.servers", "group": "Privacy", "type": "toggle", "default": true, "parent": "streamer.preset", "parentValue": "custom" },
  { "id": "streamer.p.personal", "group": "Privacy", "type": "toggle", "default": true, "parent": "streamer.preset", "parentValue": "custom" },
  { "id": "streamer.p.roxtra", "group": "Privacy", "type": "toggle", "default": true, "parent": "streamer.preset", "parentValue": "custom" },
  { "id": "streamer.hotkey", "group": "Privacy", "type": "toggle", "default": true },
  { "id": "settings.inRoblox", "group": "Advanced", "type": "toggle", "default": true },
  { "id": "settings.gearItem", "group": "Advanced", "type": "toggle", "default": true, "parent": "settings.inRoblox" },
  { "id": "adv.customCss", "group": "Advanced", "type": "textarea", "default": "" },
  { "id": "items.hover", "group": "Items", "type": "toggle", "default": true }
];
var CSS_ID = "adv.customCss";
var FRIEND_DATA_KEY = "roxtra.friendData";
function validSettingValue(id, value, fallback = DEFAULTS[id]) {
  if (typeof value !== typeof fallback) return false;
  if (typeof value === "number") {
    const range = RANGES[id];
    return !!range && Number.isFinite(value) && value >= range[0] && value <= range[1];
  }
  if (typeof value === "string") {
    if (CHOICES[id]) return CHOICES[id].includes(value);
    if (COLORS.includes(id)) return /^#[0-9a-f]{6}$/i.test(value);
    return value.length <= 1e5;
  }
  return typeof value === "boolean";
}
function sanitizeImport(opts, data) {
  const clean = {};
  if (!data || typeof data !== "object" || Array.isArray(data)) return clean;
  const d = { ...data };
  foldMerged(d);
  for (const o of opts) {
    if (!Object.prototype.hasOwnProperty.call(d, o.id)) continue;
    const v = d[o.id];
    if (validSettingValue(o.id, v, o.default)) clean[o.id] = v;
  }
  return clean;
}
function planImport(opts, data, current, embedded = false) {
  const clean = sanitizeImport(opts, data);
  const apply = {};
  const expected = {};
  let skippedActions = false;
  const blocked = [];
  const kept = [];
  let css = null;
  let imported = 0;
  for (const o of opts) {
    if (!(o.id in clean)) continue;
    if (embedded && o.risk === "acts-on-account") {
      skippedActions = true;
      continue;
    }
    const v = clean[o.id];
    if (o.id === CSS_ID) {
      if (typeof v === "string" && v.trim() && v !== current[CSS_ID]) css = v;
      continue;
    }
    if (o.safety) {
      const now = current[o.id] ?? o.default;
      const weaker = o.safety === "keep-on" ? v !== true : typeof v !== "number" || typeof now !== "number" || v > now;
      if (weaker) {
        if (v !== now) kept.push({ id: o.id, label: o.label });
        continue;
      }
      if (o.safety === "keep-low") expected[o.id] = now;
      apply[o.id] = v;
      imported++;
      continue;
    }
    if (o.risk && o.type !== "toggle") {
      if (v === o.default) {
        apply[o.id] = v;
        imported++;
      } else if (v !== (current[o.id] ?? o.default)) blocked.push({ id: o.id, label: o.label, risk: o.risk });
      continue;
    }
    if (o.risk) {
      if (o.default === true && v === true && current[o.id] === true) continue;
      apply[o.id] = false;
      if (v === true) blocked.push({ id: o.id, label: o.label, risk: o.risk });
      else imported++;
      continue;
    }
    apply[o.id] = v;
    imported++;
  }
  const keys = data && typeof data === "object" && !Array.isArray(data) ? Object.keys(data).filter((k) => k !== FRIEND_DATA_KEY).length : 0;
  return { apply, expected, skippedActions, blocked, kept, css, imported, ignored: Math.max(0, keys - Object.keys(clean).length) };
}
var PILL_ID = "rx-streamer-pill";
var PART_IDS = ["robux", "ownName", "friends", "chat", "groups", "amounts", "trades", "servers", "personal", "roxtra"];
var PRESET_PARTS = {
  streaming: PART_IDS,
  // everything
  recording: ["robux", "ownName", "friends", "chat"]
  // balance + names + chat
};
function enabledParts(s) {
  const p = s["streamer.preset"];
  if (p === "streaming" || p === "recording") return PRESET_PARTS[p];
  if (p === "custom") return PART_IDS.filter((id) => s[partKey(id)] === true);
  return [];
}
var PILL_CSS = `#${PILL_ID}{position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:2147483647;display:flex;gap:6px;align-items:center;padding:5px 12px;border:0;border-radius:99px;background:#c0392b;color:#fff;font:700 12px/1.2 system-ui,sans-serif;cursor:pointer;user-select:none;box-shadow:0 2px 10px rgba(0,0,0,.35);opacity:.92}#${PILL_ID}:hover,#${PILL_ID}:focus-visible{opacity:1;outline:2px solid #fff}#${PILL_ID}::before{content:"";width:8px;height:8px;border-radius:50%;background:#fff}`;
var DATE_FORMATS = ["language", "mm/dd/yyyy", "dd/mm/yyyy", "dd.mm.yyyy", "yyyy-mm-dd", "mmm d, yyyy", "d mmm yyyy", "mmmm d, yyyy", "d. mmmm yyyy"];
var pad = (n) => String(n).padStart(2, "0");
var isFormat = (v) => typeof v === "string" && DATE_FORMATS.includes(v);
function formatDate(when, fmt, locale) {
  if (when === null || when === void 0 || when === "") return "";
  const d = when instanceof Date ? when : new Date(when);
  if (Number.isNaN(d.getTime())) return "";
  const f = isFormat(fmt) ? fmt : "language";
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  const month = (style) => new Intl.DateTimeFormat(locale, { month: style }).format(d);
  switch (f) {
    case "mm/dd/yyyy":
      return `${pad(m)}/${pad(day)}/${y}`;
    case "dd/mm/yyyy":
      return `${pad(day)}/${pad(m)}/${y}`;
    case "dd.mm.yyyy":
      return `${pad(day)}.${pad(m)}.${y}`;
    case "yyyy-mm-dd":
      return `${y}-${pad(m)}-${pad(day)}`;
    case "mmm d, yyyy":
      return `${month("short")} ${day}, ${y}`;
    case "d mmm yyyy":
      return `${day} ${month("short")} ${y}`;
    case "mmmm d, yyyy":
      return `${month("long")} ${day}, ${y}`;
    case "d. mmmm yyyy":
      return `${day}. ${month("long")} ${y}`;
    default:
      return d.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
  }
}
var G_FRIENDS = { name: "fr", bases: ["roxtra.friends.pins", "roxtra.friends.track"] };
var G_BOOKMARKS = { name: "bm", bases: ["roxtra.gameBookmarks"] };
var G_DISCOVER = { name: "dc", bases: ["roxtra.hiddenGames", "roxtra.playlists"] };
var G_EVENTS = { name: "ev", bases: ["roxtra.eventReminders"] };
var G_SEARCH = { name: "ps", bases: ["roxtra.searchHistory"] };
var G_NOTES = { name: "pn", bases: ["roxtra.profile.notes"] };
var G_CATS = { name: "tg", bases: ["roxtra.tags.cats"] };
var G_SERVERS = { name: "sv", bases: ["roxtra.servers.recent", "roxtra.servers.private"] };
var G_TRADEDATES = { name: "td", bases: ["roxtra.tradeDates"] };
var G_TRADERULES = { name: "tr", bases: ["roxtra.tradeRules"] };
var G_OUTFITS = { name: "of", bases: ["roxtra.outfitRotator", "roxtra.gameOutfits"] };
var ALL_GROUPS = [G_FRIENDS, G_BOOKMARKS, G_DISCOVER, G_EVENTS, G_SEARCH, G_NOTES, G_CATS, G_SERVERS, G_TRADEDATES, G_TRADERULES, G_OUTFITS];
var K_PRES = "rx.nt.pres";
var K_LOG = "rx.nt.log";
var K_LASTSEEN = "rx.nt.lastSeen";
var K_SEEN = "rx.nt.seen";
var K_EXTRA = "rx.nt.friends";
var K_TRADES = "rx.nt.trades";
var K_ITEMS = "rx.nt.items";
var K_ISNAP = "rx.nt.isnap";
var K_SEEN_T = K_SEEN + ".t";
var K_SEEN_I = K_SEEN + ".i";
var K_SEEN_R = K_SEEN + ".r";
var NT_USER_BASES = [K_PRES, K_LASTSEEN, K_LOG, K_SEEN, K_SEEN_T, K_SEEN_I, K_EXTRA, K_TRADES, K_ITEMS, K_ISNAP];
var TTL_RELEASE = 7 * 24 * 36e5;
var TTL_PRESENCE = 5 * 6e4;
var TTL_TRADE = 14 * 24 * 36e5;
var TTL_ITEM = 24 * 36e5;
var TRADE_GAP = 5 * 6e4;
var ITEM_GAP = 10 * 6e4;
var RECENT_MS = 7 * 24 * 36e5;
var SESSION_GAP_MS = 4 * 6e4;
var K_RECENT = "rx.pt.recent";
var K_GAMES = "rx.pt.games";
var PT_USER_BASES = [K_RECENT, K_GAMES];
var OBJ_LIMITS = { chars: 64 * 1024 * 1024, verts: 1e6, tris: 1e6, weldScan: 64 };
var PLACEHOLDER_HASH = "87249609dae614261c1058785f217b72";
function isPlaceholderSrc(src) {
  if (!src) return false;
  let u;
  try {
    u = new URL(src, "https://www.roblox.com");
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || !/\.rbxcdn\.com$/i.test(u.hostname)) return false;
  const p = u.pathname.toLowerCase();
  return p.includes(PLACEHOLDER_HASH) || p.split("/").includes("unapprovedimage");
}
var isDeletedLabel = (text) => /^account deleted$/i.test((text ?? "").replace(/\s+/g, " ").trim());
function profileId(href) {
  const m = /\/users\/(\d{1,15})\/profile(?:[/?#]|$)/i.exec(href ?? "");
  const n = m ? Number(m[1]) : 0;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
var IMG_KEEP_MS = 30 * 864e5;
var looksDeleted = (f) => {
  const dn = (f.displayName ?? "").trim();
  return f.flagged === true || !dn || isDeletedLabel(dn) || /^\[.*\]$/.test(dn);
};
var THEME_VARS = ["--rx-font", "--rx-surface-0", "--rx-surface-1", "--rx-surface-2", "--rx-surface-3", "--rx-text", "--rx-text-strong", "--rx-text-muted", "--rx-line", "--rx-line-strong", "--rx-hover", "--rx-press", "--rx-emph", "--rx-link", "--rx-primary", "--rx-on-primary", "--rx-brand", "--rx-on-brand", "--rx-pos", "--rx-neg", "--rx-warn", "--rx-on-pos", "--rx-on-neg", "--rx-on-warn", "--rx-pos-soft", "--rx-neg-soft", "--rx-warn-soft", "--rx-shadow-1", "--rx-shadow-2", "--rx-scrim", "--rx-r1", "--rx-r2", "--rx-r3", "--rx-pill", "--rx-s1", "--rx-s2", "--rx-s3", "--rx-s4", "--rx-s5", "--rx-dur-1", "--rx-dur-2", "--rx-dur-3", "--rx-ease", "--rx-ease-out"];
var EXAMPLES = ["peek.enabled", "peek.delay", "peek.outfits", "peek.groups", "avatar.wrap", "profile.wearing", "profile.prices", "outfits.cost", "profile.copyOutfit", "profile.viewOutfits", "servers.quick", "servers.joinMode", "servers.randomButton", "servers.private", "servers.psQuick", "servers.psRegen", "servers.psFriends", "servers.enabled", "servers.health", "servers.region", "playtime.chip", "games.overview", "games.statTips", "games.updatedAgo", "games.badges", "games.badgeSort", "games.badgeDate", "games.badgeOwnership", "discover.tileButtons", "discover.tilePlay", "discover.tilePlaylist", "discover.tileHide", "discover.tileRandom", "discover.tileInfo", "discover.tileServers", "discover.tileFriends", "streamer.preset", "bar.sidebarTiny", "bar.sidebarToggle", "bar.sidebarHidden", "bar.sidebarPinned", "search.enabled", "search.users", "search.games", "search.items", "search.groups", "search.navSuggest", "search.navPower", "item.insights", "trades.insights", "trades.fairBand", "trades.valueBasis", "trades.rolimons", "theme.amoled", "theme.accentOn", "theme.accent", "theme.roundness", "theme.font", "ui.robuxPrecision", "ui.robuxExact", "home.usernames", "home.status"];
export {
  ALL_GROUPS,
  DEFAULTS,
  EXAMPLES,
  GROUPS,
  NT_USER_BASES,
  OPTIONS,
  PT_USER_BASES,
  THEME_VARS,
  enabledParts,
  formatDate,
  isDeletedLabel,
  isPlaceholderSrc,
  looksDeleted,
  migrateSettings,
  partKey,
  planImport,
  profileId
};
