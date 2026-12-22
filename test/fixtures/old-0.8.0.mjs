// Code of ROXTRA 0.8.0, bundled when the rewrite replaced it. The tests compare the new code with it: a user's settings, lists and themes must keep
// meaning the same. Never edit it, and never import it outside tests.
// src/shared/streamerParts.ts
var PART_META = [
  {
    id: "robux",
    label: "Robux balance",
    desc: "Your Robux in the top bar and the Buy Robux menu, the balance line in purchase pop-ups, and community funds."
  },
  {
    id: "ownName",
    label: "Your username and display name",
    desc: "Your name and avatar in the top bar, the account menu, the sidebar and the Home greeting."
  },
  {
    id: "friends",
    label: "Friends' names and avatars",
    desc: "The Home friends row, friend lists and other player cards (names, avatars, what they are playing)."
  },
  {
    id: "chat",
    label: "Chat contents",
    desc: "The Roblox chat window: conversations, names and message text."
  },
  {
    id: "groups",
    label: "Community (group) names",
    desc: "Community name and icon on community pages, and the communities lists on profiles and the Communities page."
  },
  {
    id: "amounts",
    label: "Transaction amounts",
    desc: "The summary and table on your Transactions page."
  },
  {
    id: "trades",
    label: "Trade contents",
    desc: "Items, Robux and trade partners on the Trades page and in trade windows."
  },
  {
    id: "servers",
    label: "Server IDs and join links",
    desc: "Server ids, private server rows and private server link boxes on game pages."
  },
  {
    id: "personal",
    label: "Email, phone and birthday",
    desc: "The values on the Account Info settings page (email, phone, username, birthday)."
  },
  {
    id: "roxtra",
    label: "Roxtra's own panels",
    desc: 'Spending, trades, friend tools, playtime chip, the "friends since" and notes card, and community funds. The buttons stay visible.'
  }
];
var partKey = (id) => `streamer.p.${id}`;
function streamerOptions() {
  return [
    {
      id: "streamer.preset",
      group: "Privacy",
      type: "select",
      default: "off",
      label: "Streamer mode",
      desc: 'Blurs or hides personal details on Roblox pages while you stream, record or share your screen. Pure CSS: it runs before the page paints, costs nothing, and hovering never reveals anything. While it is on, a red "Streamer mode" button sits at the bottom of the page; click it to switch off. Streaming hides everything below; Recording gameplay hides balance, your name, friends and chat; Custom hides exactly the parts ticked below.',
      choices: [
        { value: "off", label: "Off" },
        { value: "streaming", label: "Streaming (hide everything)" },
        { value: "recording", label: "Recording gameplay (balance, names, chat)" },
        { value: "custom", label: "Custom (choose below)" }
      ]
    },
    ...PART_META.map((p) => ({
      id: partKey(p.id),
      group: "Privacy",
      type: "toggle",
      default: true,
      parent: "streamer.preset",
      parentValue: "custom",
      label: `Custom: ${p.label}`,
      desc: p.desc + " Used only when Streamer mode is set to Custom."
    })),
    {
      id: "streamer.hotkey",
      group: "Privacy",
      type: "toggle",
      default: true,
      label: "Shortcut Alt+Shift+S",
      desc: "Switches Streamer mode on (your last preset, or Streaming) and off from any Roblox page."
    }
  ];
}

// src/shared/robuxconv.ts
var FX = {
  USD: 1,
  EUR: 0.857049,
  GBP: 0.742845,
  CAD: 1.375032,
  AUD: 1.531988,
  NZD: 1.699048,
  JPY: 147.20031818,
  CNY: 7.1334,
  HKD: 7.795532,
  KRW: 1391.496508,
  INR: 88.197984,
  IDR: 16466.24734,
  PHP: 57.191997,
  THB: 32.4,
  VND: 26343.521322,
  MYR: 4.225,
  SGD: 1.285283,
  TWD: 30.5625,
  BRL: 5.4211,
  MXN: 18.682732,
  ARS: 1333.9887,
  CLP: 968.32,
  COP: 4030.439286,
  PEN: 3.549939,
  CHF: 0.802507,
  SEK: 9.473402,
  NOK: 10.064215,
  DKK: 6.397475,
  PLN: 3.657178,
  CZK: 20.974236,
  HUF: 340.324145,
  RON: 4.3492,
  TRY: 41.150177,
  ILS: 3.338455,
  AED: 3.6725,
  SAR: 3.752325,
  ZAR: 17.756687,
  EGP: 48.5706,
  NGN: 1536,
  KES: 129.15,
  UAH: 41.212691,
  RUB: 80.498992
};
var CURRENCY_NAMES = {
  USD: "US dollar",
  EUR: "Euro",
  GBP: "British pound",
  CAD: "Canadian dollar",
  AUD: "Australian dollar",
  NZD: "New Zealand dollar",
  JPY: "Japanese yen",
  CNY: "Chinese yuan",
  HKD: "Hong Kong dollar",
  KRW: "South Korean won",
  INR: "Indian rupee",
  IDR: "Indonesian rupiah",
  PHP: "Philippine peso",
  THB: "Thai baht",
  VND: "Vietnamese dong",
  MYR: "Malaysian ringgit",
  SGD: "Singapore dollar",
  TWD: "New Taiwan dollar",
  BRL: "Brazilian real",
  MXN: "Mexican peso",
  ARS: "Argentine peso",
  CLP: "Chilean peso",
  COP: "Colombian peso",
  PEN: "Peruvian sol",
  CHF: "Swiss franc",
  SEK: "Swedish krona",
  NOK: "Norwegian krone",
  DKK: "Danish krone",
  PLN: "Polish zloty",
  CZK: "Czech koruna",
  HUF: "Hungarian forint",
  RON: "Romanian leu",
  TRY: "Turkish lira",
  ILS: "Israeli shekel",
  AED: "UAE dirham",
  SAR: "Saudi riyal",
  ZAR: "South African rand",
  EGP: "Egyptian pound",
  NGN: "Nigerian naira",
  KES: "Kenyan shilling",
  UAH: "Ukrainian hryvnia",
  RUB: "Russian ruble"
};

// src/shared/settingsDefaults.ts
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

// src/shared/shared.ts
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

// src/shared/settingsCore.ts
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

// src/shared/settings.ts
var GROUPS = ["Avatar", "Games", "Items", "Roblox Plus", "Trading", "Spending", "Friends", "Notifications", "Home", "Groups", "Profiles", "Search", "Appearance", "Layout", "Performance", "Cleanup", "Privacy", "Accounts", "Advanced"];
var OPTIONS = [
  // ── Avatar ──────────────────────────────────────────────
  {
    id: "peek.enabled",
    keywords: "hover preview avatar outfit wearing see what wearing clothes",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Hover preview on players",
    desc: "Hover any player's name or avatar (friends, server lists, search…) to see what they're wearing, without joining their game."
  },
  {
    id: "peek.delay",
    parent: "peek.enabled",
    group: "Avatar",
    type: "range",
    default: 350,
    min: 100,
    max: 1e3,
    step: 50,
    label: "Hover delay (ms)",
    desc: "How long to hover before the preview opens."
  },
  {
    id: "profile.wearing",
    page: "/profile",
    keywords: "worn items clothes accessories avatar layout order sections",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Compact Currently Wearing on profiles",
    desc: "Shows what a player wears right under their profile header, in two rows with tabs (Accessories, Clothing, Body...) instead of Roblox's long carousel. Communities, favorites and badges follow."
  },
  {
    id: "profile.prices",
    parent: "profile.wearing",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Prices on worn items and outfits",
    desc: "Looks up price / Limited status for worn items (one batched request)."
  },
  {
    id: "outfits.cost",
    parent: "profile.prices",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Total cost of an avatar or outfit",
    desc: 'Adds up the Robux value of the worn avatar (next to Currently Wearing) and of each outfit you open: on-sale prices plus Limiteds at their lowest resale price. Off-sale and unfindable items are counted but never priced. Needs "Prices on worn items and outfits".'
  },
  {
    id: "profile.copyOutfit",
    risk: "acts-on-account",
    needs: "login",
    page: "/profile",
    keywords: "copy outfit steal look buy missing items wear same clothes avatar",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Copy outfit button",
    desc: "A Copy outfit button next to Currently Wearing, in the profile's ... menu and on each outfit in View outfits. It shows every item of that look with what you own, prices, Plus estimate and your balance after. Wear what I own and Buy missing each ask first and list exactly what changes; buying always shows its confirm (it cannot be turned off), buys one item at a time after a fresh price check, stops at the first problem and never buys a Limited from resale unless you tick it."
  },
  {
    id: "profile.copyOutfitCap",
    safety: "keep-low",
    parent: "profile.copyOutfit",
    page: "/profile",
    group: "Avatar",
    type: "range",
    default: 1e3,
    min: 100,
    max: 5e4,
    step: 100,
    label: "Ask again above this many Robux",
    desc: "Buy missing asks a second time when the total is above this many Robux or more than 30 items."
  },
  {
    id: "peek.outfits",
    parent: "peek.enabled",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: '"Show outfits" row in the hover preview',
    desc: "Adds a row to the hover card. Nothing is loaded until you click it; then one request fetches the outfit list and the first few thumbnails."
  },
  {
    id: "peek.groups",
    parent: "peek.enabled",
    keywords: "community group hover card preview members owner",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Hover preview on communities",
    desc: "Hover a link to a community for a small card: its emblem, name, owner, member count, description and shout. One request per community, remembered 10 minutes. Read-only."
  },
  {
    id: "banned.profile",
    page: "/profile",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Profiles of banned players",
    desc: "Roblox shows a 404 for banned players. Roxtra shows their name, join date, what they are wearing (rebuilt from their item list), their friends and groups when Roblox shares them, and public games instead."
  },
  {
    id: "avatar.wrap",
    page: "/my/avatar",
    keywords: "avatar editor tabs scroll arrow wrap rows categories menu",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Show all avatar editor tabs (no sideways scrolling)",
    desc: "On roblox.com/my/avatar, the editor's tab row (Recent, Avatars, Body, Clothing, Accessories, ... and ROXTRA) wraps onto more rows instead of hiding tabs behind the arrow scroller, and each tab's category menu wraps its columns into a grid that fits. Styling only: nothing is loaded or sent."
  },
  {
    id: "avatar.repair",
    needs: "login",
    page: "/my/avatar",
    keywords: "outfit deleted moderated blocked grey placeholder content deleted unavailable item picture wear",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Fix outfits with deleted items",
    desc: `When an outfit on the avatar editor shows Roblox's grey placeholder because one of its items was deleted or moderated, Roxtra marks it ("1 item unavailable") and asks Roblox to draw the outfit without those items (cached). Only outfits on screen are checked. Clicking such an outfit lists the missing items and offers "Wear the rest" or Cancel; your avatar only changes after you choose Wear the rest. Healthy outfits are left alone.`
  },
  {
    id: "avatar.gridMulti",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    keywords: "equip multiple accessories hats stack many hat hair face limit wear grid recent",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Equip multiple accessories in the editor",
    desc: "On roblox.com/my/avatar, clicking a hat, hair, face, neck, shoulder, front, back or waist accessory (or layered clothing) in Roblox's own item grid, on any tab including Recent, adds it to what you wear instead of swapping out the one of the same type, up to Roblox's limits from its avatar rules (10 accessories). Clicking a worn item takes it off. Roblox's own editor does the click: Roxtra only corrects the worn list Roblox sends with it (no extra request), marks the cards you really wear, and presses Roblox's Redraw so the picture matches. Shirts, pants, bodies, outfits and emotes keep Roblox's normal behaviour."
  },
  {
    id: "avatar.advanced",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    keywords: "advanced wear by id asset id layered order adjust accessory position rotation scale",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: '"Advanced" button under the avatar preview',
    desc: `Used only while "Quick tools under the avatar preview" is off (the quick tools fold this panel in). Adds an Advanced link under Roblox's "Redraw" line. It opens a small panel: wear items by asset ID or item link on top of your avatar, see what you wear with a Remove button per item, change the order of layered clothing (drag or arrows) and move, turn or resize accessories within Roblox's allowed range. Nothing loads until you click Advanced; each change is sent only when you click its button.`
  },
  {
    id: "avatar.quick",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    keywords: "quick tools save outfit create outfit update outfit copy ids asset ids wear by id r6 r15 avatar type redraw sidebar under preview rogold",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Quick tools under the avatar preview",
    desc: "A small always-visible block under the avatar preview on roblox.com/my/avatar (also on the Avatars tab): Save as outfit (type a name, click Save), Update outfit (pick one of your outfits and confirm replacing it with what you wear), Copy IDs of what you wear, Wear by ID with the worn list and accessory adjust (folded), R6 / R15, Redraw and Open ROXTRA studio. It replaces the separate Advanced link. Each change is sent only when you click its button."
  },
  {
    id: "avatar.aved",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    keywords: "avatar editor redesign 3d preview gizmo move rotate scale accessory undo redo discard save currently wearing facial animation recently equipped added snap rogold",
    group: "Avatar",
    type: "toggle",
    default: false,
    label: "ROXTRA avatar editor",
    desc: "Rebuilds roblox.com/my/avatar around a live 3D preview of your avatar. Click a worn accessory (in the preview or in Currently Wearing) to move, turn or resize it with a 3D gizmo or sliders, within Roblox's allowed range. Item clicks, layer order and facial animation are only staged: the preview shows them, Undo / Redo / Discard work, and nothing reaches your account until you click Save (one request with the whole worn list; Save as new outfit is in Save's menu). Also adds 2D / Thumbnail / Scene / Fullscreen views, a Currently Wearing panel with Off Sale badges, and Recently Equipped / Recently Added with search and a filter. Roblox's tabs and item grid stay; if anything fails to load, Roblox's own editor is left as it was."
  },
  {
    id: "avatar.studio",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    keywords: "avatar editor replace full new editor live 3d preview renderer resize accessory adjust hat position rotation scale head body colors scales outfits emotes animations undo redo buy items roavatar",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "ROXTRA Avatar Editor (full editor)",
    desc: `Replaces Roblox's editor on roblox.com/my/avatar with the ROXTRA Avatar Editor (based on RoAvatar, GPL-3.0): a live 3D preview with Roblox's own meshes, layered clothing and animations; categories, your inventory and the Marketplace; body colours, scales, head and accessory adjustment (position / rotation / scale, shown live), layer order, outfits (Roblox and saved on this device), emotes, undo / redo and Buy items. Nothing reaches your account until you click Save (one request). "Use Roblox's editor" in its Settings switches back at once, and if it fails to load, Roblox's editor is shown by itself.`
  },
  // sub-switches use the short "aved." prefix: every boolean default ships in core.js on every page (bytebudget.test.mjs)
  {
    id: "aved.gizmo",
    parent: "avatar.aved",
    page: "/my/avatar",
    keywords: "gizmo arrows rings handles transform drag accessory 3d",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "3D gizmo on the selected accessory",
    desc: "Move arrows, rotation rings and scale handles (X red, Y green, Z blue) drawn on the selected accessory in the 3D preview. Off: use the sliders only."
  },
  {
    id: "aved.wear",
    parent: "avatar.aved",
    page: "/my/avatar",
    keywords: "currently wearing worn items off sale facial animation",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Currently Wearing panel",
    desc: "Under the preview: what you wear, grouped (clothing, accessories, body, animations), with Off Sale badges, an adjust button on accessories that can be moved, the Facial Animation switch and Advanced (wear by ID, layered order)."
  },
  {
    id: "aved.recent",
    parent: "avatar.aved",
    page: "/my/avatar",
    keywords: "recently equipped recently added recent items search filter",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Recently Equipped / Recently Added",
    desc: "A compact list of the items you wore or got most recently, with search and a type filter, above Roblox's item grid. Clicking an item stages it like any other card."
  },
  {
    id: "avatar.tools",
    needs: "login",
    page: "/my/avatar",
    keywords: "avatar editor outfits wear",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Roxtra avatar tools on the avatar editor",
    desc: "A ROXTRA tab in roblox.com/my/avatar's own tab row opens a panel inside the editor with your worn items grouped with prices, total outfit cost and Limited value, body colours and scales; your outfits with item count, cost and what would change if you wore each; and a search of the items you own by name, type and creator. Read-only. Loads nothing until you open it; outfit details load 10 at a time and owned items one page per click. Roblox's own editor is not changed."
  },
  {
    id: "avatar.wearOutfit",
    parent: "avatar.tools",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    group: "Avatar",
    type: "toggle",
    default: false,
    label: "Wear outfits from the avatar tools",
    desc: "Adds a Wear button on each outfit. It lists exactly what will be taken off, put on and switched (R6/R15, colours, scales) and only changes your avatar after you confirm. Needs the avatar tools."
  },
  {
    id: "avatar.multiEquip",
    parent: "avatar.tools",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    group: "Avatar",
    type: "toggle",
    default: false,
    label: "Equip multiple accessories (wear plan)",
    desc: "Adds a Wear plan tab: pick owned items, tick worn items to take off, and apply the whole list in one request so several accessories of the same type can be worn at once (up to 10 accessories and 10 layered items; Roblox refuses what it cannot wear). Confirm lists every change. Needs the avatar tools."
  },
  {
    id: "avatar.saveOutfit",
    parent: "avatar.tools",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    group: "Avatar",
    type: "toggle",
    default: false,
    label: "Save and overwrite outfits from the avatar tools",
    desc: 'Adds "Save current look as new outfit" and "Replace with current look" on each outfit. Both ask you to confirm after listing what will be saved or lost. Needs the avatar tools.'
  },
  {
    id: "avatar.bodyAdvanced",
    parent: "avatar.tools",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    group: "Avatar",
    type: "toggle",
    default: false,
    label: "Exact body scales and colours",
    desc: "Adds a Body tab: type exact scale values (within Roblox's allowed ranges, with sliders) and exact body colours by hex or BrickColor number, per part or for all parts, plus an R6/R15 toggle. Confirm shows the before and after. Needs the avatar tools."
  },
  {
    id: "avatar.studio3d",
    parent: "avatar.tools",
    needs: "login",
    page: "/my/avatar",
    keywords: "3d preview model rotate studio render live",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "Live 3D preview in the avatar tools (Avatar Studio)",
    desc: "Shows your look as a 3D model you can turn and zoom, and updates it as you edit (the wear plan, body colours and scales). Roblox builds the model on request and limits how often, so Roxtra waits for edits to settle, builds one model at a time and reuses each look it has already built this visit. Read-only (it only renders). Needs the avatar tools."
  },
  {
    id: "avatar.accessoryCap",
    parent: "avatar.tools",
    page: "/my/avatar",
    keywords: "many hats accessories limit max multiple",
    group: "Avatar",
    type: "range",
    default: 20,
    min: 1,
    max: 64,
    step: 1,
    label: "Accessory cap in the wear plan",
    desc: "How many accessories (and layered-clothing items) the wear plan will stack. Roblox's own editor stops at 10; Roblox's API has no fixed limit, so Roxtra lets you go higher and warns when you pass what the editor allows. The server still refuses anything it cannot actually wear. Needs the avatar tools."
  },
  {
    id: "avatar.emotes",
    parent: "avatar.tools",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    keywords: "emote slots dance wheel",
    group: "Avatar",
    type: "toggle",
    default: false,
    label: "Emote slots in the avatar tools",
    desc: "Adds an Emotes tab: your 8 emote slots, assign any emote you own (by button or drag) or clear a slot. Edits are a draft; one confirm lists the slot changes before the whole emote bar is sent. Needs the avatar tools."
  },
  {
    id: "avatar.thumbnailCamera",
    parent: "avatar.tools",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    keywords: "thumbnail camera headshot profile picture pose zoom field of view angle",
    group: "Avatar",
    type: "toggle",
    default: false,
    label: "Change profile thumbnail camera and pose",
    desc: "The Thumbnail tab of the avatar tools always previews a camera (field of view, rotation, headshot distance) and an emote pose for your headshot and full-body thumbnails. With this on it also gets Apply and Reset to default: a confirm lists every change before one request updates your thumbnails. Needs the avatar tools."
  },
  {
    id: "avatar.rotator",
    parent: "avatar.tools",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/avatar",
    keywords: "outfit rotator switch change automatically timer cycle",
    group: "Avatar",
    type: "toggle",
    default: false,
    label: "Outfit rotator",
    desc: "Adds an Outfit rotator tab. Pick two or more outfits and how often; after you press Start and confirm, your avatar changes to the next outfit on that timer, only while a Roblox tab is open. A badge on every Roblox page shows it is running and has a Stop button. Nothing runs until you press Start. Needs the avatar tools."
  },
  {
    id: "avatar.outfitPerGame",
    parent: "avatar.tools",
    risk: "acts-on-account",
    needs: "login",
    page: "/games",
    keywords: "outfit per game assign wear play switch clothes",
    group: "Avatar",
    type: "toggle",
    default: false,
    label: "Outfit per game",
    desc: `Adds a Game outfits tab to assign one of your outfits to a game. On that game's page, pressing Play first asks "Wear this outfit for this game?"; your avatar only changes if you say yes, and Play carries on either way. Needs the avatar tools.`
  },
  // ── Games ───────────────────────────────────────────────
  {
    id: "servers.enabled",
    page: "/games",
    keywords: "server list browser ping lag region fps join",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Server browser on game pages",
    desc: "Sort by fewest/most players, ping, fps or health, hide full / near-empty / laggy servers, min and max players, one-click join. Loads only when you open the Servers tab. Roblox allows only 3 server lookups per minute, so everything else is sorted and filtered on the servers already loaded."
  },
  {
    id: "servers.quick",
    page: "/games",
    keywords: "join random smallest emptiest fullest",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Quick join menu on the Play button",
    desc: "A small arrow on Play opens a menu: random server, smallest, fullest with room, or emptiest with at least N players. Nothing joins by itself: you click, Roxtra picks from the servers it has loaded (one server lookup if it has none yet) and opens Roblox's own launch."
  },
  {
    id: "servers.randomButton",
    parent: "servers.quick",
    page: "/games",
    keywords: "random server dice join",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Random server button next to Play",
    desc: "A dice button between Play and the quick-join arrow joins a random server with room. Only when you click it: one server lookup if none is loaded yet, then Roblox's own launch."
  },
  {
    id: "servers.joinMode",
    parent: "servers.quick",
    risk: "launches",
    needs: "login",
    page: "/games",
    keywords: "default join mode play button random closest smallest fullest",
    group: "Games",
    type: "select",
    default: "roblox",
    label: "What Play does",
    desc: "Roblox's pick is Roblox's own Play. The others make Play join a server by that rule instead (one server lookup when needed, then Roblox's own launch). Ctrl- or Shift-click Play for Roblox's own join.",
    choices: [{ value: "roblox", label: "Roblox's pick (normal Play)" }, { value: "random", label: "Random server" }, { value: "smallest", label: "Fewest players" }, { value: "fullest", label: "Fullest with room" }, { value: "closest", label: "Lowest ping" }]
  },
  {
    id: "servers.health",
    parent: "servers.enabled",
    page: "/games",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Server health chips",
    desc: "Colour chips and a Laggy warning on each server from the fps, ping and player count Roblox reports, plus the hide-laggy and hide-near-empty filters. Hints only: Roblox does not publish what its ping figure measures."
  },
  {
    id: "servers.recent",
    parent: "servers.enabled",
    page: "/games",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Recent servers",
    desc: "Remembers the servers you joined from Roxtra's buttons (game, server id, time; 15 per game) on this device only, and offers Rejoin while the server still appears in the loaded list. Roblox's own Play button is not tracked."
  },
  {
    id: "servers.friends",
    parent: "servers.enabled",
    needs: "login",
    page: "/games",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Mark servers with friends",
    desc: "Logged in only. Adds a Friends' servers list and marks servers that contain friends, with one extra request to Roblox's friends-in-servers list when the server browser loads. Roblox's public server list does not say who is in a server."
  },
  {
    id: "servers.private",
    parent: "servers.enabled",
    needs: "login",
    page: "/games",
    keywords: "vip private server invite link renew subscription pin hide saved",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Private servers block",
    desc: "Logged in only. A Private servers button in the server browser lists the private servers you can see on this game, with Pin (keeps it on top) and Hide, and a place to save private-server links people gave you. Your own servers also show when they renew and for how much, with Copy invite link. Pin, Hide and saved links stay on this device; nothing changes on your Roblox account."
  },
  {
    id: "servers.psRegen",
    parent: "servers.private",
    risk: "acts-on-account",
    needs: "login",
    page: "/games",
    keywords: "regenerate new link reset invite",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Regenerate private-server invite link",
    desc: "Adds a Regenerate link button on your own private servers. After you confirm, Roblox creates a new invite link and the old one stops working for everyone who has it."
  },
  {
    id: "servers.psQuick",
    parent: "servers.private",
    risk: "acts-on-account",
    needs: "login",
    page: "/games",
    keywords: "private server active friends can join toggle quick options",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Private server quick options",
    desc: "Active and Friends can join tick boxes on your own private servers in the server browser. Each tick changes your Roblox private server right away (one request); untick to undo."
  },
  {
    id: "servers.psFriends",
    parent: "servers.private",
    needs: "login",
    page: "/games",
    keywords: "private server friends can join faces avatars",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Show friends who can join",
    desc: "On your own private servers that allow friends, shows up to five of your friends' faces. One friends request and one picture request, only after you open Private servers."
  },
  {
    id: "games.psConfirm",
    safety: "keep-on",
    needs: "login",
    page: "/games",
    keywords: "private server link invite confirm ask before joining privateServerLinkCode",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Confirm before joining private server links",
    desc: "When you open a private server invite link, Roxtra asks before Roblox starts. Join opens Roblox's own join for the link; Cancel stays on the game page."
  },
  {
    id: "servers.region",
    parent: "servers.enabled",
    risk: "background",
    needs: "login",
    page: "/games",
    keywords: "region location datacenter city country queue closest nearest ping",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Server region (city on each server, Join closest)",
    desc: "Off by default until checked in a signed-in browser. Logged in only. Shows the city of each server card and adds Show region, Show regions and Join closest buttons. To read the data centre Roxtra sends Roblox the same join-info request the Play button starts with (it never launches the game). That one request, and only that one, leaves with the Roblox app's User-Agent, because a plain browser one is refused. Roxtra asks only about servers on screen, at most once per server per tab session. The city comes from a small list bundled in Roxtra and may be approximate or Unknown. Join closest opens the open server with the lowest ping Roblox measured for you, only when you click it."
  },
  {
    id: "servers.regionAuto",
    parent: "servers.region",
    needs: "login",
    page: "/games",
    keywords: "region automatic lazy scroll",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Look up regions as servers scroll into view",
    desc: "On: Roxtra asks Roblox about a server when its card is on screen, one request every 1.5 seconds, at most 12 per page load, and stops if Roblox refuses three times in a row. Off: only the Show region buttons ask."
  },
  {
    id: "servers.privatePage",
    needs: "login",
    page: "/private-server",
    keywords: "vip private server configure manage settings page redesign members link",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Private server page overview",
    desc: "On Roblox's Configure Private Server page, a clean summary at the top: the game, status, renewal, price, friends access, the invite link state and the players you allowed. Read-only; Roblox's own form stays below."
  },
  {
    id: "servers.privateManage",
    parent: "servers.privatePage",
    risk: "acts-on-account",
    needs: "login",
    page: "/private-server",
    keywords: "rename turn off on friends allowed add remove player cancel renewal",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Change private server settings from the overview",
    desc: "Adds buttons to the overview: rename, turn the server on or off, let friends join, remove an allowed player, and stop or restart renewal. Each one shows exactly what will change and only happens after you confirm."
  },
  {
    id: "playtime.track",
    risk: "background",
    needs: "login",
    keywords: "time played hours tracker stats",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Track my playtime (local, background)",
    desc: "Checks once a minute whether you are in a Roblox game and adds the minutes to a log on this device (daily totals for 400 days). Nothing is uploaded. Needs you to be logged in to Roblox in this browser. See the Playtime page for the heatmap and top games."
  },
  {
    id: "playtime.chip",
    keywords: "hours played time",
    group: "Games",
    type: "toggle",
    default: true,
    label: '"Played X h" on game pages',
    desc: "A small chip by the game title with how long you played that game in the last 7 days, taken from Roblox's own screen time (one request, no tracking needed). If Roblox has no figure for the game, it shows your tracked total from this device instead; hidden when there is neither."
  },
  // ── Items ───────────────────────────────────────────────
  {
    id: "items.extras",
    page: "/catalog",
    group: "Items",
    type: "toggle",
    default: true,
    label: "ROXTRA block on item pages",
    desc: "One block under the item's price on catalog and bundle pages, with a row for Details, File and Watch (and History). Master switch for the Details options below. Loads only when you scroll to it."
  },
  {
    id: "item.insights",
    page: "/catalog",
    keywords: "price history rap chart limited value market",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Market chart on Limited item pages",
    desc: "Under the ROXTRA block: lowest listing with the number of resellers, RAP, trend, a price chart (average sale price, estimated RAP, sales volume; 30/90/180-day ranges, exact numbers on hover) and the 30/90/180-day low/high/average. The chart loads only when you scroll to it."
  },
  {
    id: "item.rolimons",
    parent: "item.insights",
    page: "/catalog",
    keywords: "rolimons value demand trend projected hyped rare limited u best price",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Rolimons value on Limited item pages",
    desc: "Adds Rolimons' value, value vs RAP, best price vs value, demand, trend and the Projected / Hyped / Rare badges to the market chart, a Value line on the chart and an Open on Rolimons link. Uses the same Rolimons table as the trade tools: at most one request to api.rolimons.com every 10 minutes."
  },
  {
    id: "items.saleTimer",
    parent: "items.extras",
    page: "/catalog",
    keywords: "limited time off sale ends countdown deadline",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Hidden sale timer",
    desc: 'Limited-time items carry a sale end that Roblox does not show. Adds a "Leaves sale in 3d 4h" cell with the exact date on hover. Nothing extra is requested.'
  },
  {
    id: "items.ownedPrice",
    parent: "items.extras",
    needs: "login",
    page: "/catalog",
    keywords: "price owned hidden",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Price on items you own",
    desc: 'Roblox hides the price of an item you already own. Adds a "Price (you own this)" cell with what it sells for now. Nothing extra is requested. Logged in only.'
  },
  {
    id: "items.rapAfter",
    parent: "items.extras",
    page: "/catalog",
    keywords: "rap after buy limited resale average price",
    group: "Items",
    type: "toggle",
    default: true,
    label: "RAP after you buy",
    desc: "On Limiteds: what RAP could become if you bought at the lowest resale price. An estimate only, because Roblox does not publish how RAP moves."
  },
  {
    id: "items.friendsOwn",
    parent: "items.extras",
    needs: "login",
    page: "/catalog",
    keywords: "friends own have item social",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Friends who own this",
    desc: `A "Check which friends own this" link in the Details row. Nothing is requested until you click it. Roblox has no single call for it, so the click asks about up to 100 friends' inventories, eight at a time, stops if Roblox rate-limits, and keeps the answer for 10 minutes in this tab (shown again without a click). Friends with a private inventory cannot be counted. Logged in only.`
  },
  {
    id: "items.soldIn",
    parent: "items.extras",
    page: "/catalog",
    keywords: "experiences games sold in buy in game",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Also sold in these games",
    desc: "Lists the experiences where the item can be bought, with links. One or two requests, and only when Roblox names any."
  },
  {
    id: "items.wear",
    parent: "items.extras",
    risk: "acts-on-account",
    needs: "login",
    page: "/catalog",
    keywords: "wear take off put on avatar equip",
    group: "Items",
    type: "toggle",
    default: false,
    label: "Wear / Take off from the item page",
    desc: "On an item you own, an Avatar row with a Wear or Take off button. It opens the same confirm card as the Avatar Studio: your avatar is read fresh, the card lists what would change and the one request that would be sent, and nothing is sent until you press the button on it."
  },
  {
    id: "items.priceFloor",
    parent: "items.extras",
    needs: "login",
    page: "/catalog",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Price floor",
    desc: "Roblox's minimum creator price for this kind of item, and whether the item sells at the floor. Logged in only."
  },
  {
    id: "items.fee",
    parent: "items.extras",
    page: "/catalog",
    keywords: "tax cut seller 30 percent",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Robux you receive after the 30% fee",
    desc: "What a seller keeps of the listed or resale price, plus a small box to try any price."
  },
  {
    id: "items.owned",
    parent: "items.extras",
    needs: "login",
    page: "/catalog",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Owned since / last equipped",
    desc: "On items you own: a button looks up when you got it and when you last wore it (reads your own inventory list, only when you click). Logged in only."
  },
  {
    id: "items.bundles",
    parent: "items.extras",
    page: "/catalog",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Bundles an item comes in",
    desc: "Lists the bundles that contain this item, with links and prices."
  },
  {
    id: "items.bundleIds",
    parent: "items.extras",
    page: "/bundles",
    keywords: "bundle items asset ids copy id list parts",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Item IDs on bundle pages",
    desc: "On a bundle's page, lists every item in it with its asset ID, a Copy button on each and Copy all IDs. Uses the item details the block already loads: no extra request."
  },
  {
    id: "item3d.enabled",
    needs: "login",
    page: "/catalog",
    keywords: "3d model view rotate try on avatar wear preview",
    group: "Items",
    type: "toggle",
    default: true,
    label: "3D view and try-on on item pages",
    desc: "Item and bundle pages show the item in 3D, worn by your own avatar (it replaces what you wear in the same slot) or on its own. Drag to turn, scroll to zoom; 2D is one click away. Only a preview: your real avatar never changes. Needs you to be logged in."
  },
  {
    id: "item3d.on",
    parent: "item3d.enabled",
    page: "/catalog",
    keywords: "3d automatic default open try on my avatar item only",
    group: "Items",
    type: "select",
    default: "me",
    label: "Open item pages in 3D",
    desc: "On my avatar: the page opens in 3D with what you are wearing now plus this item. Item only: the item by itself (clothing on a plain mannequin). Off: the 2D picture until you press 3D. The 2D picture stays until the model is ready, so the page does not jump. You can switch in the preview too. Roblox builds each model on request and limits how often, so each look is built once and remembered for this tab.",
    choices: [{ value: "me", label: "On my avatar" }, { value: "item", label: "Item only" }, { value: "click", label: "Off (click 3D)" }]
  },
  {
    id: "avatar.ugcTester",
    needs: "login",
    page: "/catalog",
    keywords: "ugc tester try on clothing template shirt pants accessory layered bundle asset id preview 3d r6 r15 body colour mannequin rogold",
    group: "Avatar",
    type: "toggle",
    default: true,
    label: "UGC Tester",
    desc: `Paste any asset ids, item or bundle links and try them on your avatar (or a grey mannequin) in 3D: mix several items, switch R15 / R6 and the body colour. Opens from "Test on avatar" in an item's 3D view, from the UGC Tester tab of the ROXTRA Avatar Studio, or at roblox.com/my/avatar#rx-ugc. Only a preview: nothing is bought or worn, your real avatar never changes.`
  },
  {
    id: "items.recent",
    parent: "items.extras",
    page: "/catalog",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Recently viewed items",
    desc: "Remembers the last 30 items you opened and lists them (with price changes) in the strip and on the catalog page. Stored on this device only."
  },
  // ── BTRoblox-style item extras (src/content/btrextras.ts) ──
  {
    id: "catalog.ownedMarker",
    needs: "login",
    page: "/catalog",
    keywords: "owned have already bought tick check mark catalog cards",
    group: "Items",
    type: "toggle",
    default: true,
    label: '"Owned" tick on catalog cards',
    desc: "Marketplace cards of items and bundles you own get a small Owned tick. Only cards on screen are checked, in batches, and the answers are kept for this tab for 10 minutes. Read-only."
  },
  {
    id: "catalog.hideOwned",
    parent: "catalog.ownedMarker",
    needs: "login",
    page: "/catalog",
    keywords: "hide owned filter already have",
    group: "Items",
    type: "toggle",
    default: true,
    label: '"Hide owned" switch on the catalog',
    desc: "A Hide owned button above the results hides the cards that carry the Owned tick. Your choice is remembered. Uses the same lookup as the tick, no extra requests."
  },
  // Owner asked for this ON by default (2026-12-17). The confirm dialog is part of the feature and has no switch.
  {
    id: "catalog.quickBuy",
    risk: "acts-on-account",
    needs: "login",
    page: "/catalog",
    keywords: "buy purchase quick fast card get free robux cart add",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Buy button on Marketplace cards",
    desc: "Hovering a Marketplace card shows Buy (or Get for free items) next to Roblox's own Add to cart button. Buy reads the current price, checks you don't own it yet and shows the item, the exact price and your balance after; only after you confirm does it buy, once, through Roblox's own purchase request. Limiteds open their item page instead. Roblox's cart keeps working as before."
  },
  {
    id: "catalog.leftCount",
    page: "/catalog",
    keywords: "stock remaining quantity left limited sold out",
    group: "Items",
    type: "toggle",
    default: true,
    label: '"12 left" on limited cards',
    desc: "Limited items that still have a stock show how many copies are left (or Sold out) on the card. Answered by the same batch lookup as the Owned tick, once per page load. Works logged out."
  },
  {
    id: "item.updatedSales",
    page: "/catalog",
    keywords: "updated date sales sold count created time",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Updated date and sales on item pages",
    desc: "Adds an Updated row (when the item changed after it was created) and a Sales row (when Roblox reports any) under Roblox's own Created row; hover a date for the exact time. One request per item page."
  },
  {
    id: "item.assetTools",
    page: "/catalog",
    keywords: "download rbxm file explorer content texture mesh template studio model",
    group: "Items",
    type: "toggle",
    default: true,
    label: "File row on item pages: Download, Content, Explorer",
    desc: "Download saves the item's file to open in Roblox Studio. Content lists the images and meshes the item uses, with links. Explorer shows what is inside the file as a tree. The file is fetched only when you click, read on this computer, and never changed or uploaded. Newer items need you to be logged in."
  },
  {
    id: "item.versions",
    parent: "item.assetTools",
    needs: "login",
    page: "/catalog",
    keywords: "version history old download revert",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Version list on your own items",
    desc: "On items you created (or that a community you own or admin created), a Versions button lists every saved version with its date and a Save button for each. Loaded only when you click. Read-only."
  },
  {
    id: "inventory.panel",
    page: "/inventory",
    keywords: "items sort rap value csv",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Roxtra inventory and favorites panel",
    desc: "A button under the title of inventory and favorites pages opens a faster searchable grid: sort by name, date, price or RAP, Limited-only filter, acquired dates, total RAP of your limiteds and CSV export. Roblox's own page is not changed. Loads 100 items on click and more only on Load more. Read-only."
  },
  {
    id: "inventory.archive",
    parent: "inventory.panel",
    page: "/inventory",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Archive items in the Roxtra inventory grid",
    desc: "Hide items you do not care about from Roxtra's inventory grid, with a Show archived switch. Stored on this device only; Roblox is not told and nothing is changed on your account."
  },
  {
    id: "inventory.unfavorite",
    parent: "inventory.panel",
    risk: "acts-on-account",
    needs: "login",
    page: "/favorites",
    keywords: "favourite remove",
    group: "Items",
    type: "toggle",
    default: false,
    label: "Unfavorite from the favorites grid",
    desc: "Adds an Unfavorite button on each item in Roxtra's favorites grid (your own favorites only). It asks to confirm every item and only then removes it from your Roblox favorites."
  },
  {
    id: "inventory.values",
    parent: "inventory.panel",
    page: "/inventory",
    keywords: "rolimons value rap limiteds worth total demand best items",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Rolimons values in the Limiteds view",
    desc: "In Roxtra's inventory grid, the Limiteds view shows total Value, total RAP and the number of limiteds, the most valuable items, Value and demand on each card and a Value sort. Count all reads every limited (up to 1,000, cached 10 minutes). Values come from the same Rolimons list as the trade tools (at most one download per 10 minutes)."
  },
  {
    id: "inventory.redesign",
    parent: "inventory.panel",
    page: "/inventory",
    keywords: "replace inventory favorites page redesign rogold",
    group: "Items",
    type: "toggle",
    default: false,
    label: "Page mode: Roxtra's grid in place of Roblox's inventory and favorites page",
    desc: "Opens Roxtra's grid right on the inventory and favorites pages, in place of Roblox's own list (Close brings Roblox's page back). Loads the first 100 items when the page opens."
  },
  // ── purchase and visibility helpers (src/content/buyhelpers.ts) ──
  {
    id: "buy.balanceAfter",
    safety: "keep-on",
    keywords: "robux left afford purchase buy",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Balance after purchase",
    desc: `When Roblox's purchase confirmation opens, adds "Balance after: R$ X" under the price, or a red warning with how many Robux you are short when the price is above your balance. It only reads the dialog: it never clicks Buy or Confirm.`
  },
  {
    id: "buy.plusPrice",
    parent: "buy.balanceAfter",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Show the Plus price in the purchase dialog",
    desc: 'Adds "With Plus: R$ X" and the balance you would have with it, using the tier from the Roblox Plus settings. Not shown for resale prices, items over 1,000,000 Robux, or when the dialog already shows a Plus discount. Needs "Balance after purchase".'
  },
  {
    id: "items.hidden",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Hidden and moderated items: show public details",
    desc: `When Roblox answers an item page with "Page not found", adds a card with what Roblox's public records still say: name, creator, type, created and updated dates, last known price and picture (if not removed). One to three requests, only on such pages.`
  },
  {
    id: "games.paidPrice",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Price on paid-access experience cards",
    desc: "Shows the Robux price of paid-access experiences on their card on Charts, Discover and Home. Cards are looked up only as they scroll into view, up to 50 per request, and remembered for 10 minutes. Experiences you can already play get no tag."
  },
  {
    id: "games.restricted",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Restricted and private experiences: show public details",
    desc: "When Roblox says an experience is not accessible (unrated, under review, private), adds a card with its public records: name, creator, status, created and updated dates, visits, root place. It does not open or play the experience."
  },
  // ── Roblox Plus ─────────────────────────────────────────
  {
    id: "plus.tier",
    keywords: "premium subscription discount",
    group: "Roblox Plus",
    type: "select",
    default: "auto",
    label: "My Roblox Plus discount",
    desc: "Shows the with-Plus price on item pages, the catalog and the avatar shop. Roblox only tells Roxtra whether you have Plus, not your tier: Auto uses the percentage Roblox sends for an item if it sends one, otherwise assumes 10%. Set 10% (first two months) or 20% (third month on) to be exact. Each browser profile has its own setting, so family members can differ. Resold limiteds, free items and items over 1,000,000 Robux get no discount. The rounding of odd prices is an unverified guess (rounded down).",
    choices: [{ value: "auto", label: "Auto (10% assumed unless Roblox says)" }, { value: "10", label: "10% (first two months)" }, { value: "20", label: "20% (third month onward)" }, { value: "off", label: "Off (never show Plus prices)" }]
  },
  {
    id: "plus.showFor",
    keywords: "premium subscription",
    group: "Roblox Plus",
    type: "select",
    default: "member",
    label: "Show Plus prices",
    desc: "Only when I have Plus: checked once per tab session through your profile, nothing is shown without Plus. Always: show what Plus would cost even without a subscription.",
    choices: [{ value: "member", label: "Only when I have Plus" }, { value: "always", label: "Always show what Plus would cost" }]
  },
  {
    id: "games.subplaces",
    keywords: "places teleports",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Subplaces tab on game pages",
    desc: "Adds a Subplaces tab listing every place of the experience (sort, search, version numbers). Loads only when you open the tab. On a subplace page it also shows a link to the main place."
  },
  {
    id: "games.avatarNote",
    needs: "login",
    page: "/games",
    keywords: "r6 r15 avatar type morph",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Avatar type note above Play",
    desc: "When an experience forces R6 or R15 and your avatar is the other type, a line above Play says your avatar will change. Nothing shows when the experience lets you choose or your type already matches. Two requests, only when you are logged in."
  },
  {
    id: "games.statTips",
    page: "/games",
    keywords: "visits favorites likes dislikes exact numbers hover",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Exact numbers on game stats",
    desc: "Hover Roblox's rounded Active, Favorites and Visits stats, or the like bar, to see the exact numbers. Two small requests, made only the first time you point at them."
  },
  {
    id: "games.updatedAgo",
    page: "/games",
    keywords: "last updated update time ago minutes hours live new version upload",
    group: "Games",
    type: "toggle",
    default: true,
    label: 'Live "Updated" time on game pages',
    desc: "Roblox's Updated stat shows how long ago the experience was updated (12 minutes ago, 3 hours ago, yesterday, then the date) and keeps counting while the page is open; hover it for the exact time. One request when the page opens, then one every 5 minutes while the tab is visible, to catch a new update. Paused while the tab is in the background."
  },
  {
    id: "games.overview",
    page: "/games",
    keywords: "stats strip playing visits favorites like ratio sparkline copy place universe id creator hub analytics",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Game overview strip",
    desc: "Under the title: playing now with a small players-this-session line, visits, favorites, like ratio bar, server size, genre, created and updated, your playtime, Copy place ID / universe ID, and Creator Hub links if you can manage the experience. One games request a minute, only while the tab is visible."
  },
  {
    id: "games.liveStats",
    page: "/games",
    keywords: "live update active favorites visits refresh",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Live game stats",
    desc: "Roblox's Active, Favorites and Visits stats keep updating while the page is open (the same once-a-minute request as the overview strip, paused in background tabs)."
  },
  {
    id: "games.creatorMore",
    parent: "games.overview",
    page: "/games",
    keywords: "more from this creator games row",
    group: "Games",
    type: "toggle",
    default: true,
    label: "More from this creator",
    desc: "A row of the creator's most visited other experiences at the end of the About tab. Loads only when you scroll to it."
  },
  {
    id: "games.topSongs",
    page: "/games",
    keywords: "music songs top songs audio tracks",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Top songs",
    desc: "The top songs Roblox lists for the experience, at the end of the About tab, each linking to the track. Loads only when you scroll to it."
  },
  {
    id: "games.allAges",
    needs: "login",
    page: "/games",
    keywords: "all ages review eligibility notice manager",
    group: "Games",
    type: "toggle",
    default: true,
    label: "All-ages review notice",
    desc: "On experiences you manage, a note under the title while Roblox is reviewing it for all-ages eligibility. One request, only for experiences you can manage."
  },
  {
    id: "games.smallThumb",
    page: "/games",
    keywords: "smaller thumbnail media carousel chat overlap",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Smaller game thumbnail",
    desc: "Shrinks the picture and video at the top of a game page so the details column gets more room."
  },
  {
    id: "games.tabOrder",
    page: "/games",
    keywords: "organize reorder tabs drag about store servers",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Organizable game page tabs",
    desc: "Drag the game page tabs (About, Store, Servers and Roxtra's) into the order you like. Remembered on this device."
  },
  {
    id: "games.badgeTab",
    parent: "games.badges",
    page: "/games",
    keywords: "badges own tab",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Badges in their own tab",
    desc: "Moves the badge list out of About into a Badges tab."
  },
  {
    id: "games.badgePaging",
    parent: "games.badgeSort",
    page: "/games",
    keywords: "badge pages previous next",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Badge paging",
    desc: "A sorted badge list shows 15 at a time with Previous and Next instead of Show more."
  },
  {
    id: "games.hiddenBadges",
    parent: "games.badges",
    needs: "login",
    page: "/games",
    keywords: "hidden badges earned removed disabled",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Hidden badges you earned",
    desc: "A Find hidden badges button under the badge list looks through your own badges (up to 1,500, only when clicked) for ones you earned in this experience that it no longer lists."
  },
  {
    id: "games.badges",
    page: "/games",
    keywords: "badges earned progress sort rarity",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Badge extras on game pages",
    desc: "Everything extra on a game's badge list: sort, earned date, dimming badges you don't have, compact numbers, and a You have 12 of 40 line from the ownership data already loaded. Turn this off to leave Roblox's badge list alone; the four switches below pick the parts."
  },
  {
    id: "games.badgeSort",
    parent: "games.badges",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Sort badges on game pages",
    desc: "A sort menu on the badge list (rarest, most won, newest, name...). Loads the full badge list only when you pick a sort."
  },
  {
    id: "games.badgeDate",
    parent: "games.badges",
    needs: "login",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Badge earned date",
    desc: "On badges you own, shows when you earned them, and adds a You have 12 of 40 line above the list. One batched request for the listed badges. Logged in only."
  },
  {
    id: "games.badgeOwnership",
    parent: "games.badges",
    needs: "login",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Dim badges you don't own",
    desc: "Fades the badges you have not earned yet, so the ones you have stand out. Logged in only."
  },
  {
    id: "games.botDetector",
    keywords: "bots fake players",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Bot warning on game pages",
    desc: "When a game page is open, looks at the player avatars in its fullest servers (one server-list request plus small headshots) and shows a line under the creator if many look identical, a common sign of bots. It is only a guess, and the result is remembered for 30 minutes."
  },
  {
    id: "games.friendsPlayed",
    needs: "login",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Friends who played",
    desc: "A line under the creator on game pages says how many of your friends played the experience. Click it to see who and when. Logged in only."
  },
  // RoValra ports (2026-12-20): content/gameTools.ts
  {
    id: "games.altText",
    page: "/games",
    keywords: "alt text thumbnail picture description accessibility image caption",
    group: "Games",
    type: "toggle",
    default: true,
    label: "ALT button on game pictures",
    desc: "Game pictures that carry a description get a small ALT button in their corner; click it to read the description over the picture. Pictures whose description is just the game's name are skipped. Nothing is loaded."
  },
  {
    id: "games.badgeQuota",
    page: "/games",
    keywords: "free badge quota create badges left today developer",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Free badges left today",
    desc: `Adds "Free badges: 3 left today" to a game's stats row: how many badges the experience can still create for free (Roblox allows 5 every 24 hours). One request per game page.`
  },
  {
    id: "games.serverControls",
    risk: "acts-on-account",
    needs: "login",
    page: "/games",
    keywords: "restart servers update shutdown shut down close servers developer manage migrate",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Restart or shut down servers from the game page",
    desc: `On experiences you can manage, the game page's ... menu gets "Restart servers for updates" (closes servers on old versions and moves players to the latest one) and "Shut down all servers". Each asks first and sends the same request as Creator Hub's buttons. Roxtra checks your permission once, only when the menu exists; other experiences are left alone.`
  },
  {
    id: "games.compactBadges",
    parent: "games.badges",
    page: "/games",
    keywords: "badge rarity numbers commas short",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Compact badge stats",
    desc: "On a game's badge list, rarity shows just the percentage (hover for Roblox's difficulty word) and award counts get thousands separators. Text only; no requests."
  },
  {
    id: "discover.playlists",
    keywords: "bookmark bookmarks save favourite list",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Local playlists and bookmarks",
    desc: "Make your own lists of experiences with a name, order and notes. A built-in Bookmarks playlist is always first (your old game bookmarks were moved into it). Add from the Playlist button on a game page or from a Charts card, browse them in a Playlists window, and import or export them as a JSON file. Stored on this device only; nothing is uploaded and your Roblox account is not touched."
  },
  {
    id: "discover.chartTools",
    page: "/charts",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Sort and filter chart cards",
    desc: "A bar on Charts and Discover to sort the cards already on the page by players, rating or name and to filter them by name, minimum players and minimum rating. Works on what is loaded; no extra requests."
  },
  {
    id: "discover.hide",
    page: "/charts",
    keywords: "hide remove block blocklist creator keyword games charts search catalog",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Hide experiences, and block creators or keywords",
    desc: "A small X on each chart card hides that experience, with a Hidden list to bring them back. The Block list in that menu hides experiences on Charts and Search, and items in the Catalog, by keyword in the name or by creator (a profile or community link, or an exact name). Creator rules look up who made the cards on screen, only while you have creator rules. Stored on this device only; Roblox is not told, so this does not change what Roblox recommends."
  },
  {
    id: "discover.quickPlay",
    keywords: "play button quick start launch game cards home charts discover search",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Quick play on game cards",
    desc: "A small Play button appears under the title when you hover a game card (Home, Charts, Discover, search) and starts it in any server, without opening the game page. Nothing shows until you hover; no extra requests. While the tile buttons' Play is on, tiles with a picture use that Play instead (one Play per tile)."
  },
  {
    id: "discover.tileButtons",
    keywords: "hover buttons game tiles cards playlist hide random server play info view servers friends rogold",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Hover buttons on game tiles",
    desc: "Hover a game tile on Home, Charts or Discover for round buttons over its picture: add to a playlist, hide it, join a random server, play, game info, View Servers, and the friends playing it. Nothing is built or requested until you hover a tile; each button asks Roblox only when you click it."
  },
  {
    id: "discover.tilePlaylist",
    parent: "discover.tileButtons",
    keywords: "playlist bookmark save",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Add to playlist",
    desc: "Opens a small menu of your local playlists and Bookmarks (stored on this device)."
  },
  {
    id: "discover.tileHide",
    parent: "discover.tileButtons",
    keywords: "hide recommendations remove x",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Hide from recommendations",
    desc: "The X folds the tile away, with Undo. The game goes on your local Hidden list (the same one as on Charts) and its tiles stay hidden on Home, Charts and Discover. Roblox is not told."
  },
  {
    id: "discover.tileRandom",
    parent: "discover.tileButtons",
    keywords: "random server join dice",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Random server",
    desc: "Joins a random public server that has room. Asks Roblox for one page of servers when you click (Roblox allows about 3 lookups a minute)."
  },
  {
    id: "discover.tilePlay",
    parent: "discover.tileButtons",
    keywords: "play start launch",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Play",
    desc: "A Play button over the picture starts the game in any server. Replaces Quick play's button on those tiles."
  },
  {
    id: "discover.tileInfo",
    parent: "discover.tileButtons",
    keywords: "info details description visits",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Game info",
    desc: "The (i) button shows the game's creator, players, visits, favorites, server size, dates and description. One request on click, remembered 10 minutes."
  },
  {
    id: "discover.tileServers",
    parent: "discover.tileButtons",
    keywords: "view servers server list browser",
    group: "Games",
    type: "toggle",
    default: false,
    label: "View Servers",
    desc: "A pill that opens the game page on its server list (with Roxtra's server browser when that is on)."
  },
  {
    id: "discover.tileFriends",
    parent: "discover.tileButtons",
    needs: "login",
    keywords: "friends playing presence avatars player card",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Friends playing",
    desc: "Small avatars of friends who are in that game; hover one for their name and a player card (friends, followers, following, join date). Uses the friends presence Home already loaded; otherwise one lookup on your first hover, repeated only on a later hover after 2 minutes. Logged in only."
  },
  {
    id: "discover.likeRatio",
    page: "/charts",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Exact like ratio on chart cards",
    desc: "Hover a card's rating to see the exact percentage and vote counts, and cards that show no rating get one. Looks up votes in batches of 100, only for cards that scroll into view, and remembers them for 10 minutes."
  },
  {
    id: "discover.roulette",
    page: "/charts",
    keywords: "random game roulette spin dice surprise me pick chart",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Discovery Roulette",
    desc: "A banner on Charts and Discover: pick a chart and how far down it to look (Top 10 ... all), spin, and get one random experience to open. Loads Roblox's chart list only when you open the roulette."
  },
  {
    id: "discover.simple",
    page: "/charts",
    keywords: "simple clean minimal charts discover only games hide banner header",
    group: "Games",
    type: "toggle",
    default: false,
    label: "Simple Charts page",
    desc: "Charts and Discover show only the game rows: the big banner and the filter bar above them are hidden. Styling only."
  },
  {
    id: "store.passes",
    page: "/games",
    keywords: "game pass passes developer products store price shop robux",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Store tools in the game page Store tab (passes and developer products)",
    desc: "A toolbar at the top of Roblox's Store tab: search, sort by price or name and filter the passes Roblox lists (with-Plus price, discount and owned shown on each), passes Roblox does not list (off sale), and on click the developer products. If Roblox has no Store tab, a separate Store tools tab is added instead. Nothing is requested until you open the Store tab. Read-only."
  },
  {
    id: "store.saleFilter",
    parent: "store.passes",
    page: "/games",
    keywords: "sale discount off sale",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Sale filter on passes and products",
    desc: "A filter to show on-sale, off-sale, discounted-for-you or owned items. Starts on On sale, like Roblox's own store. Works on the items already loaded; no extra requests."
  },
  {
    id: "store.spent",
    needs: "login",
    page: "/games",
    keywords: "spent total robux purchases history",
    group: "Games",
    type: "toggle",
    default: true,
    label: "Total you spent in this game",
    desc: "A button in the store toolbar adds up the Robux you paid for this experience, from your purchase history (5 pages of 100 purchases per click, up to 2,000). Loaded only when you click. Read-only."
  },
  // ── Trading ─────────────────────────────────────────────
  {
    id: "trades.insights",
    needs: "login",
    page: "/trades",
    keywords: "trade value rap fair lopsided win loss",
    group: "Trading",
    type: "toggle",
    default: true,
    label: "Trade insights on /trades",
    desc: "Shows what each inbound trade is worth (RAP, Robux after the 30% tax) and flags lopsided ones. Read-only: it never accepts or declines anything."
  },
  {
    id: "trades.fairBand",
    parent: "trades.insights",
    page: "/trades",
    group: "Trading",
    type: "range",
    default: 5,
    min: 1,
    max: 25,
    step: 1,
    label: "Fair-trade band (%)",
    desc: "A trade within this percentage either way counts as fair."
  },
  {
    id: "trades.rules",
    parent: "trades.insights",
    needs: "login",
    page: "/trades",
    keywords: "auto decline automatic filter",
    group: "Trading",
    type: "toggle",
    default: false,
    label: "Trade rules (dry run)",
    desc: 'Adds a Rules tab to Trade insights. Inbound trades that break your rules are flagged "would decline" and written to an audit log. Rules cover loss limits (% and Robux, either or both), a whitelist, protected items, blocked users, optionally your outgoing trades, and skip projected items. Nothing is declined or cancelled unless you also enable live mode and confirm.'
  },
  {
    id: "trades.live",
    parent: "trades.rules",
    risk: "acts-on-account",
    needs: "login",
    page: "/trades",
    keywords: "auto decline automatic",
    group: "Trading",
    type: "toggle",
    default: false,
    label: "Trade rules: allow confirmed declines and cancellations",
    desc: "Shows a button to decline flagged inbound trades or cancel flagged outbound trades. You review and confirm each batch first."
  },
  {
    id: "trades.blockUser",
    parent: "trades.insights",
    risk: "acts-on-account",
    needs: "login",
    page: "/trades",
    keywords: "block trader stop trade offers",
    group: "Trading",
    type: "toggle",
    default: false,
    label: "Block button on inbound trades",
    desc: "Adds a Block button to an opened inbound trade. After you confirm, Roblox blocks that person (no trades, messages or joining you) and, if you leave the box ticked, the trade is declined too. One person per click, never automatic. Unblock in Roblox privacy settings."
  },
  {
    id: "trades.filter",
    parent: "trades.insights",
    page: "/trades",
    group: "Trading",
    type: "toggle",
    default: true,
    label: "Search and filter trades",
    desc: "A search box and filters in the Trade insights panel: search by player, item name, item id or trade number, and filter by verdict or risk. Works on the trades already loaded; no extra requests."
  },
  {
    id: "trades.risk",
    parent: "trades.insights",
    page: "/trades",
    group: "Trading",
    type: "toggle",
    default: true,
    label: "Trade risk score",
    desc: "Scores how risky the items you would receive are (price spikes or drops, unusual volume, RAP vs recent sales, low serials you give away) with a plain-language reason. Looks up item sales history only when you open a trade or press Score risk. Read-only."
  },
  {
    id: "trades.pills",
    parent: "trades.insights",
    page: "/trades",
    group: "Trading",
    type: "toggle",
    default: true,
    label: "Colour pills on trade rows",
    desc: "Shows the profit/loss as a green or red pill and the risk level as a coloured pill on each trade row."
  },
  {
    id: "trades.completedDate",
    parent: "trades.insights",
    page: "/trades",
    group: "Trading",
    type: "toggle",
    default: true,
    label: "Completed date on finished trades",
    desc: "Adds a Find completed dates button on the Completed tab. It reads your Roblox inbox and trade Robux records to find when each trade finished (the list only has the sent date). Results are remembered on this device. Read-only."
  },
  {
    id: "trades.recentItems",
    parent: "trades.insights",
    page: "/trades",
    group: "Trading",
    type: "toggle",
    default: true,
    label: "Recent trade items on the Completed tab",
    desc: "Lists the items you most recently gave and received in completed trades; click one to filter the list to trades with it. Uses trades already loaded."
  },
  {
    id: "trades.rolimons",
    parent: "trades.insights",
    page: "/trades",
    keywords: "value demand trend projected",
    group: "Trading",
    type: "toggle",
    default: true,
    label: "Rolimons values in trades",
    desc: "Adds Rolimons Value next to RAP for each side of a trade, demand and trend in the opened trade, a Projected warning, and an Open on Rolimons link. The first time you open Trade insights, Roxtra downloads Rolimons' public item list (about 60 KB compressed) through its background worker, at most once every 10 minutes, and keeps it on this device. Nothing about you or your trades is sent to Rolimons. Off = RAP only and no request to Rolimons."
  },
  {
    id: "trades.valueBasis",
    parent: "trades.rolimons",
    page: "/trades",
    group: "Trading",
    type: "select",
    default: "value",
    label: "Judge trades by",
    desc: "Which number decides win, fair or lopsided. Value uses Rolimons Value, or its RAP for items it does not value, or Roblox RAP for items it does not list. Both totals are always shown when Rolimons is on. If Rolimons cannot be reached the trade falls back to RAP.",
    choices: [{ value: "value", label: "Rolimons Value (RAP where there is no Value)" }, { value: "rap", label: "RAP" }]
  },
  {
    id: "trades.level",
    parent: "trades.native",
    page: "/trades",
    keywords: "beginner advanced expert simple detail interface complexity",
    group: "Trading",
    type: "select",
    default: "advanced",
    label: "Trade view detail",
    desc: "How much the values on Roblox's trade page show. Beginner: the verdict and both totals. Advanced: also the win/loss bar, Value under each item and Projected warnings. Expert: also a full item table with Value, RAP, demand, trend, flags and serials.",
    choices: [{ value: "beginner", label: "Beginner: verdict and totals" }, { value: "advanced", label: "Advanced: bar, item values, warnings" }, { value: "expert", label: "Expert: everything, item table" }]
  },
  {
    id: "trades.showSerials",
    parent: "trades.level",
    parentValue: ["advanced", "expert"],
    page: "/trades",
    keywords: "serial number copy",
    group: "Trading",
    type: "toggle",
    default: true,
    label: "Show serial numbers in trades",
    desc: "Serial numbers of limited copies in the trade card's item table and tooltips, when Roblox lists them."
  },
  {
    id: "trades.robuxAfterTax",
    parent: "trades.native",
    page: "/trades",
    keywords: "robux tax fee 30%",
    group: "Trading",
    type: "toggle",
    default: true,
    label: "Count received Robux after Roblox's 30% fee",
    desc: "Robux you receive in a trade count as what you actually get after Roblox's fee. Off = the amount offered."
  },
  {
    id: "trades.native",
    parent: "trades.rolimons",
    needs: "login",
    page: "/trades",
    keywords: "trade value rap win loss demand item cards total profit",
    group: "Trading",
    type: "toggle",
    default: true,
    label: "Values on Roblox's trade page",
    desc: "On Roblox's own trade page: Value, RAP, demand, trend and Projected/Rare flags under each item, Value and RAP totals for each side, and a win or loss in Robux and percent (green for a gain, red for a loss). Trade list rows get a small W/L chip. Uses the same Rolimons list as Trade insights (at most one download per 10 minutes); list chips read each visible trade once (cached)."
  },
  // ── Spending ────────────────────────────────────────────
  {
    id: "transactions.panel",
    needs: "login",
    page: "/transactions",
    group: "Spending",
    type: "toggle",
    default: true,
    label: "Spending panel on /transactions",
    desc: "A floating panel with spend totals, a per-day or per-month chart, date and search filters, top items, private-server subscriptions and CSV download. Loads 100 transactions when opened and more only when you click Load more. Read-only."
  },
  {
    id: "transactions.analytics",
    needs: "login",
    page: "/transactions",
    keywords: "revenue analytics chart sales best sellers devex compare csv income",
    group: "Spending",
    type: "toggle",
    default: true,
    label: "Revenue analytics on /transactions",
    desc: "A Revenue analytics section under Roblox's Summary table: revenue per day or week, this period vs the previous one, pending Robux, your balance, DevEx value, revenue by category, best sellers and CSV. Loads nothing until you click Show. Read-only."
  },
  // ── Creator dashboard (content/creator.ts + creatorUi.ts) ──
  {
    id: "creator.enabled",
    needs: "login",
    page: "/my/account",
    keywords: "creator developer dashboard games experiences visits playing likes favourites revenue devex community funds analytics",
    group: "Spending",
    type: "toggle",
    default: true,
    label: "Creator dashboard",
    desc: "Up to 200 experiences per owner, including communities you own. Includes live players, visits, favourites, likes and ratio, created and updated dates, Creator Hub links, totals and CSV. Also your Robux totals with their DevEx value, and community funds, pending Robux, revenue and transactions where your role permits. Permission checks cover up to 25 other communities. Opens from Power Search or the gear menu. Read-only. Data loads on demand and stays cached for 1 to 10 minutes by type. No automatic refresh."
  },
  {
    id: "creator.gearItem",
    parent: "creator.enabled",
    keywords: "gear menu shortcut top bar creator",
    group: "Spending",
    type: "toggle",
    default: true,
    label: '"Creator dashboard" in the gear menu',
    desc: "Adds a shortcut to the gear menu at the top of every Roblox page."
  },
  {
    id: "money.mode",
    keywords: "robux real money dollars euro price cost devex worth currency convert",
    group: "Spending",
    type: "select",
    default: "off",
    label: "Show what Robux are worth in real money (hover)",
    desc: "Hover a Robux price on an item, bundle, game pass or catalog card, or your Robux balance, and a small tip shows what that many Robux are worth. Nothing on the page changes and nothing is looked up except, in DevEx mode while logged in, Roblox's current Developer Exchange rate (one request). Buy and Premium use fixed package-price rates; DevEx is what a creator is paid when cashing Robux out, not what a buyer pays. Off by default so pages stay quiet.",
    choices: [{ value: "off", label: "Off" }, { value: "buy", label: "Cost to buy these Robux" }, { value: "premium", label: "Cost to buy with the Premium bonus" }, { value: "devex", label: "DevEx cash-out value (creators)" }]
  },
  {
    id: "money.currency",
    parent: "money.mode",
    parentValue: ["buy", "premium", "devex"],
    keywords: "dollar euro pound yen peso",
    group: "Spending",
    type: "select",
    default: "USD",
    label: "Currency for those prices",
    desc: "Rates are in US dollars; other currencies use a fixed exchange table from September 2025 that does not update, so expect them to be off by a few percent or more.",
    choices: Object.keys(FX).map((c) => ({ value: c, label: `${c} - ${CURRENCY_NAMES[c]}` }))
  },
  {
    id: "ui.robuxExact",
    needs: "login",
    keywords: "robux balance exact precise number top bar rounded",
    group: "Spending",
    type: "toggle",
    default: true,
    label: "Exact Robux balance on hover",
    desc: 'The top bar rounds your balance ("12K+"). Hover it to see the exact number in one tip; with the real-money setting above on, its money value is added under it. One request when you hover (kept for a minute). Nothing shows while streamer mode hides your balance.'
  },
  {
    id: "ui.robuxPrecision",
    needs: "login",
    keywords: "robux balance precision decimals digits top bar 1m+ 12k+ rounded full number",
    group: "Spending",
    type: "select",
    default: "2",
    choices: [{ value: "default", label: "Roblox default (1M+)" }, { value: "1", label: "One decimal (1.2M)" }, { value: "2", label: "Two decimals (1.23M)" }, { value: "3", label: "Three decimals (1.234M)" }, { value: "full", label: "Full number (1,234,567)" }],
    label: "Robux balance in the top bar",
    desc: 'Shows your top-bar balance with more digits when Roblox rounds it ("1.23M" or "1,234,567" instead of "1M+"). Balances Roblox already shows in full are left alone. At most one request a minute, only when the rounded number changes. Hidden by Streamer mode like the balance itself.'
  },
  // ── Friends ─────────────────────────────────────────────
  {
    id: "friends.tools",
    needs: "login",
    page: "/friends",
    keywords: "requests sort filter sent date inbound",
    group: "Friends",
    type: "toggle",
    default: true,
    label: "Friend requests: sent date, sort and filter",
    desc: `On Roblox's Requests tab: "Sent 3 days ago" under each request, and a small panel (bottom right, that tab only) to sort and filter your inbound requests by newest, oldest, name, most mutual friends or notable people first, with tag chips and your own categories. Read-only.`
  },
  {
    id: "friends.bulkUnfriend",
    parent: "friends.categorize",
    risk: "acts-on-account",
    needs: "login",
    page: "/friends",
    keywords: "remove delete many friends cleanup",
    group: "Friends",
    type: "toggle",
    default: false,
    label: "Bulk unfriend",
    desc: 'Adds a "Select friends to remove" button above your Friends list: tick the people, then remove them in one go. Always asks you to confirm the exact list first; nothing is removed until you confirm.'
  },
  {
    id: "friends.unfriendNotice",
    parent: "friends.categorize",
    needs: "login",
    page: "/friends",
    keywords: "who removed me unfriended lost friend",
    group: "Friends",
    type: "toggle",
    default: true,
    label: "Tell me who is no longer my friend",
    desc: "Remembers your friends list on your machine and, when you open your Friends page, lists people who have disappeared from it above the list. One request per visit, no background checking."
  },
  {
    id: "friends.revealBanned",
    needs: "login",
    keywords: "banned deleted account terminated username avatar picture hidden friend unknown",
    group: "Friends",
    type: "toggle",
    default: true,
    label: "Show banned friends' real names and avatars",
    desc: 'Roblox lists a banned friend as "Account Deleted" with a blank picture. This shows their real display name, @username and a Banned chip instead, and rebuilds their avatar picture (Home friends row, Friends page, the friend tools and the hover preview). It only reads public data. One batched name lookup when such an entry is on the page, none otherwise; avatars are rebuilt one at a time, only for entries on screen, and remembered for a day on this device.'
  },
  {
    id: "friends.categorize",
    needs: "login",
    page: "/friends",
    keywords: "organize categories groups best friend favourite pin star filter sort online in game",
    group: "Friends",
    type: "toggle",
    default: true,
    label: "Organize friends: pins, Best friends and categories",
    desc: "On your Friends page every friend gets a small Organize button: pin them, mark them as a Best friend, give them a title and put them in your own categories. A bar above the list filters by Pinned, Best friends, each category, Online, In game or Banned, and sorts by Pinned first, Name or Recently online. Best friends get a heart on the Home row and you can set both on a friend's profile. Stored on this device for each Roblox account, included in the settings export. Nothing is requested except who is online, once, when you first use Online, In game or Recently online."
  },
  {
    id: "friends.titles",
    parent: "friends.categorize",
    needs: "login",
    keywords: "nickname note label title brother duo",
    group: "Friends",
    type: "toggle",
    default: true,
    label: "Friend titles",
    desc: `A short title of your own under a friend's name (for example "brother" or "duo partner", up to 24 characters), on the Friends page and the Home row. Plain text, only on this device.`
  },
  {
    id: "friends.lastSeen",
    parent: "friends.categorize",
    needs: "login",
    page: "/friends",
    keywords: "last seen online when offline friend",
    group: "Friends",
    type: "toggle",
    default: true,
    label: "Show when friends were last seen",
    desc: `"Seen 3 h ago" under a friend's name on your Friends page. Roxtra only knows it for friends it already watches in Friend activity notifications (pinned friends and the ones you picked): it is written during the presence check that runs anyway, with no extra request. Turn on Friend activity notifications in Notifications for it to fill in.`
  },
  {
    id: "friends.confirmUnfriend",
    safety: "keep-on",
    needs: "login",
    page: "/profile",
    keywords: "remove friend are you sure confirm",
    group: "Friends",
    type: "toggle",
    default: true,
    label: "Ask before Unfriend on profiles",
    desc: "Roblox's Unfriend button on a profile removes the friend at once. With this on, a Yes / No box comes first, so a stray click cannot remove anyone."
  },
  {
    id: "friends.cancelRequest",
    risk: "acts-on-account",
    needs: "login",
    page: "/profile",
    keywords: "withdraw cancel pending sent friend request",
    group: "Friends",
    type: "toggle",
    default: false,
    label: "Cancel a friend request you sent",
    desc: "Next to Roblox's greyed Pending button on a profile, adds a Cancel request button. It asks you to confirm, then withdraws the request."
  },
  {
    id: "friends.trusted",
    risk: "acts-on-account",
    needs: "login",
    page: "/profile",
    keywords: "trusted friend connection request accept decline remove",
    group: "Friends",
    type: "toggle",
    default: false,
    label: "Trusted friend actions on profiles",
    desc: "On a friend's profile, a Trusted friend button shows where you stand (trusted, request sent, request received) and lets you send, accept, decline or remove a trusted friendship. Each action asks you to confirm first."
  },
  {
    id: "tags.profile",
    page: "/profile",
    keywords: "badges chips labels",
    group: "Friends",
    type: "toggle",
    default: true,
    label: "User tags on profiles",
    desc: "Small chips under a player's name show Roblox Staff, Video Star, Banned and your own categories. Public Roblox data only, looked up once per player per day. Roblox already shows Verified and the Friends button. The Verified, New account, Veteran and mutual friend tags appear only in friend requests."
  },
  {
    id: "tags.staff",
    group: "Friends",
    type: "toggle",
    default: true,
    label: "Tag: Roblox Staff",
    desc: `Shown for members of Roblox's official staff group ("Official Group of Roblox"). Roblox's own admin flag is empty for staff, so membership is the only public signal; it is not proof of current employment.`
  },
  {
    id: "tags.star",
    group: "Friends",
    type: "toggle",
    default: true,
    label: "Tag: Video Star",
    desc: `Shown for members of the "Roblox Video Stars" group, Roblox's program for video creators (YouTubers).`
  },
  { id: "tags.verified", group: "Friends", type: "toggle", default: true, label: "Tag: Verified", desc: "Has Roblox's verified badge, in the friend requests panel." },
  { id: "tags.banned", group: "Friends", type: "toggle", default: true, label: "Tag: Banned", desc: "Banned accounts, on requests and on the profile page of a banned player." },
  { id: "tags.new", group: "Friends", type: "toggle", default: true, label: "Tag: New account", desc: "Account younger than 30 days, in the friend requests panel. Needs the account's creation date, so only while logged in." },
  { id: "tags.veteran", group: "Friends", type: "toggle", default: true, label: "Tag: Veteran", desc: "Account 10 or more years old, in the friend requests panel. Same data as New account." },
  { id: "tags.mutual", group: "Friends", type: "toggle", default: true, label: "Tag: mutual friends", desc: "How many friends you share, in the friend requests panel." },
  { id: "tags.custom", group: "Friends", type: "toggle", default: true, label: "Tag: your own categories", desc: "Show the categories you made (stored on this device only)." },
  // ── Home (src/content/home.ts, logged-in Home page) ─────
  {
    id: "home.usernames",
    page: "/home",
    group: "Home",
    type: "toggle",
    default: true,
    label: "@username under friends' names",
    desc: "Shows each friend's @username under their display name in the Home friends row. One friends-list request, made once when the row scrolls into view."
  },
  {
    id: "home.status",
    needs: "login",
    page: "/home",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Friend status text (game, Studio, last online)",
    desc: "Under each friend: the game they are playing, Studio, Online, or how long ago they were last online. One batched presence request, made once when the row scrolls into view; no refreshing in the background."
  },
  {
    id: "home.rows",
    page: "/home",
    group: "Home",
    type: "select",
    default: "1",
    label: "Friends row layout",
    desc: "One scrolling row (Roblox default), two rows that scroll together, or every friend in wrapped rows with no sideways scrolling.",
    choices: [{ value: "1", label: "One row (default)" }, { value: "2", label: "Two rows, scroll together" }, { value: "wrap", label: "All rows, no scrolling" }]
  },
  {
    id: "home.pins",
    page: "/home",
    keywords: "star favourite friends",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Pinned friends first",
    desc: "A star on each friend tile pins them to the front of the row. The same pins as the Friends page tools; stored on this device only."
  },
  {
    id: "home.order",
    page: "/home",
    keywords: "continue favorites favourites recommended sections order",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Continue and Favorites right under the friends row",
    desc: "Moves Roblox's Continue and Favorites rows up under your friends. Recommended, Standout Games and the rest follow below. Only the order changes. Used until you arrange Home yourself with Customize Home."
  },
  {
    id: "home.hideEvent",
    page: "/home",
    keywords: "event banner hero promo giftsplosion remove big",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Hide the event banner",
    desc: "Hides the big event or promo banner Roblox shows under your friends. The same switch as the banner's row in Customize Home."
  },
  {
    id: "home.customizeButton",
    page: "/home",
    keywords: "layout arrange sections order hide friends continue recommended favorites customize",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Customize Home button",
    desc: "A small Customize Home button next to the Home title opens the Layout editor on its Home tab: put Friends, Continue, Recommended, Favorites and the rest in the order you want, or hide any of them. Also in the gear menu under Layout. Needs the Layout editor switch (Layout group)."
  },
  {
    id: "home.privacy",
    risk: "acts-on-account",
    needs: "login",
    page: "/home",
    keywords: "who can join online status privacy",
    group: "Home",
    type: "toggle",
    default: false,
    label: "Quick privacy buttons (changes your account settings)",
    desc: "Two buttons under the friends row: who can join you in experiences, and who can see your online status. Picking an option shows exactly what will change and only changes your Roblox account after you confirm. Nothing is requested until you click a button."
  },
  {
    id: "home.subplace",
    needs: "login",
    page: "/home",
    keywords: "subplace place presence friends",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Name the subplace a friend is in",
    desc: "When a friend is in a subplace of an experience (not its main place), their Home tile also shows that place's name. One batched name lookup, only when a friend is in a subplace, cached for 10 minutes."
  },
  {
    id: "home.continueAccurate",
    needs: "login",
    page: "/home",
    keywords: "continue recent played order",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Accurate Continue row",
    desc: "Puts the Home Continue row in the order you last played, using Roblox's own recently-visited list (one request, made when the row scrolls into view). Roblox's tiles are only reordered; nothing is removed except what no longer fits the row."
  },
  {
    id: "home.continuePrivate",
    needs: "login",
    page: "/home",
    keywords: "continue private test games",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Private games in Continue",
    desc: "Adds private experiences you played in the last 30 days (such as your test games) to the Continue row. Found from the local Playtime log, so Playtime tracking must be on; one Roblox lookup, made when the row scrolls into view."
  },
  {
    id: "home.playtime",
    page: "/home",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Playtime summary strip",
    desc: "Today, 7-day and 30-day play time and your top games, from the local Playtime log. Shown only after Playtime tracking (Games settings) has recorded something; the data never leaves this device."
  },
  {
    id: "home.presenceLinks",
    parent: "home.status",
    needs: "login",
    page: "/home",
    keywords: "click game name friend playing open",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Friend's game name opens the game",
    desc: "When a friend is in a game, the game name under them (the status text) becomes a link to that game's page. Opening the page never joins anything. Needs the status text."
  },
  {
    id: "home.playerCounts",
    needs: "login",
    page: "/home",
    keywords: "players playing count recommended tiles",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Player counts on Home game tiles",
    desc: 'Home game tiles that show no player count get one ("12K playing"). Only tiles on screen are looked up, up to 50 per request, kept for 2 minutes.'
  },
  {
    id: "home.greeting",
    needs: "login",
    page: "/home",
    keywords: "retro classic old hello greeting welcome message of the day motd avatar headshot",
    group: "Home",
    type: "toggle",
    default: false,
    label: "Retro home greeting",
    desc: 'Like old Roblox: your avatar and a big "Hello, <name>!" at the top of Home, with a new message of the day on every visit (never the same one twice in a row). Your name comes from the page itself; the avatar picture is looked up once a day. Streamer mode blurs it with your name.'
  },
  {
    id: "home.greetingAvatar",
    parent: "home.greeting",
    page: "/home",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Show your avatar",
    desc: "Your avatar's headshot next to the greeting."
  },
  {
    id: "home.greetingUsername",
    parent: "home.greeting",
    page: "/home",
    group: "Home",
    type: "toggle",
    default: false,
    label: "Show your @username",
    desc: "Your @username under the greeting."
  },
  {
    id: "home.greetingSource",
    parent: "home.greeting",
    page: "/home",
    keywords: "motd messages jokes tips",
    group: "Home",
    type: "select",
    default: "builtin",
    label: "Message of the day",
    desc: "Where the line under the greeting comes from: ROXTRA's built-in list (jokes, nostalgia and tips), your own list below, both mixed, or no message.",
    choices: [{ value: "builtin", label: "Built-in list" }, { value: "mine", label: "My own list" }, { value: "both", label: "Both" }, { value: "none", label: "None" }]
  },
  {
    id: "home.greetingMine",
    parent: "home.greetingSource",
    parentValue: ["mine", "both"],
    page: "/home",
    group: "Home",
    type: "textarea",
    default: "",
    label: "My own messages",
    desc: "One message per line, up to 140 characters each. Lines starting with # are skipped. Placeholders: {name} (display name), {username}, {time} (Good morning / afternoon / evening)."
  },
  // RoGold ports (docs/port/ROGOLD-PORT-LOG.md): content/homePlus.ts, a lazy module pages/home.ts imports while one of these is on
  {
    id: "home.develop",
    needs: "login",
    page: "/home",
    keywords: "my games experiences developer creations dev games studio",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Games you develop",
    desc: "A collapsed card under the friends row with your own public experiences (icon and visits). Nothing is loaded until you open it. Customize Home can move or hide it."
  },
  {
    id: "home.quickEdit",
    parent: "home.develop",
    needs: "login",
    page: "/home",
    keywords: "quick edit studio open place developer",
    group: "Home",
    type: "toggle",
    default: true,
    label: "Edit in Studio buttons",
    desc: "An Edit in Studio button on each game in Games you develop. It opens the place in Roblox Studio (your browser asks before starting Studio)."
  },
  {
    id: "home.friendsOrder",
    needs: "login",
    page: "/home",
    keywords: "friends order sort presence status in game studio online offline",
    group: "Home",
    type: "select",
    default: "",
    label: "Friends row order",
    desc: "Sorts the Home friends row by what each friend is doing. Pinned friends stay in front. One batched status request when Home opens (shared with the status text).",
    choices: [
      { value: "", label: "Roblox's order" },
      { value: "studio,game,online,offline", label: "Studio, in game, online, offline" },
      { value: "game,studio,online,offline", label: "In game, Studio, online, offline" },
      { value: "game,online,studio,offline", label: "In game, online, Studio, offline" },
      { value: "online,game,studio,offline", label: "Online, in game, Studio, offline" }
    ]
  },
  {
    id: "home.pinnedRow",
    parent: "home.pins",
    page: "/home",
    keywords: "pinned friends separate own row",
    group: "Home",
    type: "toggle",
    default: false,
    label: "Pinned friends in their own row",
    desc: "Your pinned friends get a row of their own above the friends row and leave the row below. Their star unpins them."
  },
  {
    id: "home.friendsWheel",
    page: "/home",
    keywords: "scroll wheel mouse friends row scrollbar sideways page",
    group: "Home",
    type: "toggle",
    default: false,
    label: "Mouse wheel over friends scrolls the page",
    desc: "The wheel over the Home friends row scrolls the page instead of the row. The row moves with its scrollbar (or a sideways swipe)."
  },
  {
    id: "home.hideTitle",
    page: "/home",
    keywords: "welcome text home heading title hide",
    group: "Home",
    type: "toggle",
    default: false,
    label: "Hide the Home heading",
    desc: "Hides Roblox's own heading at the top of Home. The Customize Home button stays."
  },
  {
    id: "home.width",
    page: "/home",
    keywords: "home layout wide wider fill width screen",
    group: "Home",
    type: "select",
    default: "",
    label: "Home page width",
    desc: "How much of a wide screen Home uses. Only Home; Page width (Appearance) sets every other page.",
    choices: [{ value: "", label: "Roblox's width" }, { value: "wide", label: "Wide (1600 px)" }, { value: "wider", label: "Wider (1920 px)" }, { value: "fill", label: "Fill the window" }]
  },
  // ── Groups ──────────────────────────────────────────────
  {
    id: "groups.createdDate",
    page: "/communities",
    group: "Groups",
    type: "toggle",
    default: true,
    label: "Created date on community pages",
    desc: "Shows when the community was created, under the owner's name."
  },
  {
    id: "groups.placeVisits",
    page: "/communities",
    group: "Groups",
    type: "toggle",
    default: true,
    label: "Total place visits on community pages",
    desc: "Adds a pill with the combined visits of the community's public games (up to 500 games)."
  },
  {
    id: "groups.fundsPill",
    needs: "login",
    page: "/communities",
    group: "Groups",
    type: "toggle",
    default: true,
    label: "Community funds pill",
    desc: "If your role lets you see the community's Robux, shows the balance as a pill. Read-only."
  },
  {
    id: "groups.hiddenGames",
    page: "/communities",
    group: "Groups",
    type: "toggle",
    default: true,
    label: "Hidden games button",
    desc: "Lists a community's games that are not in its public games list, with sorting. Loads only when you click it."
  },
  {
    id: "groups.memberCheck",
    page: "/communities",
    keywords: "bots scan members",
    group: "Groups",
    type: "toggle",
    default: true,
    label: "Member check (flag suspicious members)",
    desc: "A button that scans the newest members for repeated display names and near-identical avatars and lists the likely bots. Read-only: it never bans or kicks anyone."
  },
  {
    id: "groups.pendingRequests",
    needs: "login",
    page: "/communities",
    keywords: "pending join requests waiting approval",
    group: "Groups",
    type: "toggle",
    default: false,
    label: "Pending join requests list",
    desc: "At the end of the Communities list, shows the communities you asked to join and are still waiting on. Nothing is shown when you have none. One request per page."
  },
  {
    id: "groups.listTools",
    needs: "login",
    page: "/communities",
    keywords: "communities list search sort pin favourite owned badges members role quick links configure revenue compact",
    group: "Groups",
    type: "toggle",
    default: true,
    label: "Better Communities list",
    desc: "Above the Communities list: search as you type, sort by name, members or your role, owned first and a compact mode. Each row shows your role (or Owner) and the member count, a star pins it to the top, and communities you own get quick links to Configure, Revenue, Members and Audit log. Kept only on this computer, per account. One cached request per page."
  },
  {
    id: "groups.configTools",
    needs: "login",
    page: "/communities/configure",
    keywords: "configure members roles permissions audit log export csv revenue analytics chart owner admin",
    group: "Groups",
    type: "toggle",
    default: true,
    label: "Community tools on the Configure page",
    desc: "A Community tools section on a community's Configure page, closed until you open it. Members: filter by role, search, last online, CSV. Roles: member counts, role ids, permissions side by side and compared. Audit log: filter by action and date, search, CSV. Revenue analytics: revenue per day or week, this period vs the previous one, pending vs available, DevEx value, revenue by category, best sellers and CSV. Read-only; tabs show only what your role may see."
  },
  {
    id: "groups.configBulk",
    parent: "groups.configTools",
    risk: "acts-on-account",
    needs: "login",
    page: "/communities/configure",
    keywords: "bulk rank change role exile kick remove members",
    group: "Groups",
    type: "toggle",
    default: false,
    label: "Bulk role change and exile",
    desc: 'In the Members tab, select members and give them another role or exile them. Off until you also tick "Enable bulk actions" on the page; a confirm names the exact count. One member at a time, about a second apart, with a Stop button. Never touches you, the owner or anyone at or above your rank.'
  },
  {
    id: "groups.layout",
    page: "/communities",
    keywords: "community page layout organize arrange reorder hide sections announcements experiences posts events payouts cover description edit layout",
    group: "Groups",
    type: "toggle",
    default: true,
    label: "Edit layout on community pages",
    desc: `An Edit layout button next to a community's ... menu: drag or move the page's sections (Announcements, Experiences, Top Community Posts, Events, Payouts, the pills, the description) and hide the ones you don't want, including the cover photo. One layout for every community, or tick "Only for this community". Applied before the page draws. Kept only on this computer; it changes nothing on Roblox.`
  },
  {
    id: "groups.folders",
    needs: "login",
    page: "/communities",
    keywords: "folders organize order drag sort reorder move communities list",
    group: "Groups",
    type: "toggle",
    default: true,
    label: "Folders and drag order for the Communities list",
    desc: "Group the Communities list into folders and drag rows to reorder them (or focus a row and press Alt+Up / Alt+Down). Kept only on this computer, per account; it changes nothing on Roblox. Deleting a folder never removes a community."
  },
  {
    id: "groups.bulkLeave",
    risk: "acts-on-account",
    needs: "login",
    page: "/communities",
    keywords: "leave many groups communities cleanup",
    group: "Groups",
    type: "toggle",
    default: false,
    label: "Bulk leave communities",
    desc: "Adds a button on the communities list to leave several communities in one go. Communities you own are never listed. It shows the exact list and only acts after you confirm, one community at a time."
  },
  {
    id: "account.bulkUnblock",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/account",
    keywords: "unblock many blocked users privacy settings cleanup",
    group: "Friends",
    type: "toggle",
    default: false,
    label: "Bulk unblock",
    desc: "On the Privacy tab of Roblox settings, adds a panel that lists the people you have blocked so you can select several and unblock them in one go. It shows the exact list first and only acts after you confirm, one person at a time with a short pause between each. Reading the list needs no click; nothing is unblocked until you confirm."
  },
  // ── Profiles ────────────────────────────────────────────
  {
    id: "profileExtras.enabled",
    page: "/profile",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Extra details on profiles",
    desc: "Show friendship duration beside the profile counts, a Rolimon's link below them and extra sections in About. You can switch each part off separately."
  },
  {
    id: "profileExtras.friends",
    parent: "profileExtras.enabled",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Friends since and mutual friends",
    desc: `How long you've been friends with this player (a pill next to their friend count) and which friends you share (under "more"). Needs you to be logged in.`
  },
  {
    id: "profileExtras.notes",
    parent: "profileExtras.enabled",
    keywords: "notes private",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Private notes",
    desc: 'Write a short note about another player, under "more" on their profile. Stored only in this browser, never sent anywhere.'
  },
  {
    id: "profileExtras.creator",
    parent: "profileExtras.enabled",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Creator stats (playing now)",
    desc: `Under "more": how many people are playing a player's experiences right now, total visits, and members of the communities they own. Up to 200 experiences, a few cached requests.`
  },
  {
    id: "profileExtras.extras",
    parent: "profileExtras.enabled",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Joined date, last online, age band, most-played-together game",
    desc: "Open About to see these details. Roxtra adds the join date only when Roblox leaves it out. Last online appears when Roblox shares it. Age band and shared games use Roblox's friend insights."
  },
  // RoValra ports (2026-12-20): content/profileMore.ts
  {
    id: "profile.socialLinks",
    needs: "login",
    page: "/profile",
    keywords: "social links discord youtube twitch x twitter facebook guilded channels",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Social links on profiles",
    desc: "Shows the social links a player added (YouTube, Twitch, X, Discord and others) as buttons under their bio. One read of Roblox's own profile data per profile; Roblox only shares it with signed-in viewers. Links open in a new tab."
  },
  {
    id: "profile.followsYou",
    needs: "login",
    page: "/profile",
    keywords: "follows you follower following back",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: '"Follows you" on profiles',
    desc: 'A small "Follows you" tag after the @username of a player who follows you. One request per profile, never on your own.'
  },
  {
    id: "profile.idVerified",
    needs: "login",
    page: "/profile",
    keywords: "id verified verification identity talent",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "ID verification in About",
    desc: `Roblox's About dialog ("more" on a profile) says whether the player is ID verified. One request, only when you open the dialog.`
  },
  {
    id: "profile.communityRoles",
    page: "/profile",
    keywords: "community group role rank tiles carousel",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Their role on community tiles",
    desc: "Under each community in a profile's Communities row, the role the player holds there. One request per profile (the same one the creator stats use)."
  },
  {
    id: "profile.rolimons",
    parent: "profileExtras.enabled",
    page: "/profile",
    keywords: "rolimons value rap inventory worth limiteds graph",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Rolimon's value on profiles",
    desc: "Show available value and RAP below the profile counts. Select the link to open the player's graph on Rolimon's. One request to api.rolimons.com per profile, cached for 10 minutes. Hidden for private inventories or missing data."
  },
  {
    id: "profile.limiteds",
    page: "/profile",
    keywords: "rolimons limiteds value rap worth rare items collectibles card",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Limiteds card on profiles",
    desc: "A Limiteds section at the bottom of a profile: total Value, RAP, number of limiteds and the five most valuable items, with links to Rolimons. Reads nothing until you scroll to it, and only for public inventories: one list of their limiteds (up to 1,000, cached 10 minutes). Values from the Rolimons list the trade tools use."
  },
  {
    id: "profile.friendsRow",
    page: "/profile",
    keywords: "friends profile row carousel",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Friends row on profiles that have none",
    desc: "Roblox does not show a Friends section on every profile. Where it is missing, adds one row of their friends (round pictures, names under them) between Currently Wearing and Communities. Never adds a second list when Roblox shows its own. One friends request and one picture request per profile view."
  },
  {
    id: "profile.viewOutfits",
    page: "/profile",
    keywords: "outfits view saved costumes button profile menu",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "View outfits on profiles",
    desc: "A View outfits button next to Currently Wearing and in the profile's ... menu. It opens the player's public outfits (thumbnails, items, cost). Nothing loads until you click it."
  },
  {
    id: "queueJoin.enabled",
    risk: "launches",
    needs: "login",
    page: "/profile",
    keywords: "join follow wait queue friend game launch",
    group: "Profiles",
    type: "toggle",
    default: false,
    label: "Queue to join on profiles",
    desc: "Wait up to an hour for room in a friend's server. Roblox opens automatically only after a confirmed match. Five consecutive failed checks stop the queue."
  },
  {
    id: "queueJoin.interval",
    parent: "queueJoin.enabled",
    page: "/profile",
    group: "Profiles",
    type: "range",
    default: 15,
    min: 5,
    max: 60,
    step: 5,
    label: "Queue check interval (seconds)",
    desc: "How often to check status and server capacity. ROXTRA waits longer after failed checks or unknown capacity."
  },
  {
    id: "profile.inventory",
    page: "/profile",
    keywords: "inventory items hats clothes see what they own embed",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Inventory on profiles",
    desc: "A collapsed Inventory section at the bottom of a profile: accessories, clothing, heads and body, emotes, gear, places and creations, 25 per page, plus the player's public outfits. Loads only when you open it; private inventories say so. Read-only."
  },
  {
    id: "completion.enabled",
    page: "/profile",
    keywords: "badges completion completionist progress games percent rogold",
    group: "Profiles",
    type: "toggle",
    default: true,
    label: "Game completion on profiles",
    desc: "A Game completion section at the bottom of a profile: for every game the player has a badge in, how many of its badges they own, with search, sorting and an obtainable-only switch; open a game to see which badges are left. Starts only when you click Load (it reads all their badges and each game's badge list), can be stopped, and is kept on this computer for 7 days. Read-only."
  },
  // ── Search (src/content/powersearch.ts) ─────────────────
  {
    id: "search.enabled",
    keywords: "find quick search command palette",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Power Search",
    desc: "A fast search window for Roblox: users, experiences, marketplace items, communities, pages and your own recent items, in one box. Prefixes: @ users, # experiences, $ items, & communities, > pages and commands, ~ your own experiences, / Creator Docs, ? DevForum; paste a number or a roblox.com link to open it. Costs nothing until you open it."
  },
  {
    id: "search.shortcut",
    parent: "search.enabled",
    keywords: "keyboard hotkey",
    group: "Search",
    type: "select",
    default: "ctrl+k",
    label: "Power Search shortcut",
    desc: "Works anywhere on Roblox, also while typing in a box. Plain keys never open it, so typing is never taken over.",
    choices: [{ value: "ctrl+k", label: "Ctrl+K (Cmd+K on Mac)" }, { value: "alt+k", label: "Alt+K" }, { value: "ctrl+/", label: "Ctrl+/ (Cmd+/ on Mac)" }, { value: "off", label: "No keyboard shortcut" }]
  },
  {
    id: "search.button",
    parent: "search.enabled",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Search button in the top bar",
    desc: "A small magnifier button next to your account icons that opens Power Search."
  },
  {
    id: "search.users",
    parent: "search.enabled",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Search users",
    desc: "Exact @username lookup first, then name matches. One request each per search."
  },
  {
    id: "search.games",
    parent: "search.enabled",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Search experiences",
    desc: "Roblox's own experience search, without the ads."
  },
  {
    id: "search.items",
    parent: "search.enabled",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Search marketplace items",
    desc: "Items and bundles with creator and price. Roblox allows only about 12 of these a minute, so Roxtra spaces them out."
  },
  {
    id: "search.groups",
    parent: "search.enabled",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Search communities",
    desc: "Communities by name, with member counts."
  },
  {
    id: "search.mygames",
    parent: "search.enabled",
    keywords: "my games creator",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Search my experiences (~)",
    desc: "Type ~ then a name to search your experiences and up to three communities you own. Results link to Creator Hub. Logged in only. Asked only when you use the ~ prefix."
  },
  {
    id: "search.docs",
    parent: "search.enabled",
    keywords: "documentation creator hub api",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Search Creator Docs (/)",
    desc: "Type / then a word to search the Roblox Creator Docs (engine API and guides). Your text goes to Roblox's docs search only when you use the / prefix."
  },
  {
    id: "search.devforum",
    parent: "search.enabled",
    keywords: "developer forum",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Search the DevForum (?)",
    desc: "Type ? then a word to search devforum.roblox.com. Roxtra's background worker makes the request (no cookies sent), only when you use the ? prefix."
  },
  {
    id: "search.local",
    parent: "search.enabled",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Pages, bookmarks and recently viewed",
    desc: "Also search Roblox pages and Roxtra's own pages, your bookmarked experiences and the items you viewed recently. Read from this device only; nothing is requested for them."
  },
  {
    id: "search.history",
    parent: "search.enabled",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Remember recent searches",
    desc: "Keeps your last 50 searches on this device only. Turn this off to stop saving them (clear them any time with > clear in Power Search)."
  },
  {
    id: "search.navSuggest",
    keywords: "top bar search box dropdown suggestions friends users games autocomplete",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Suggestions in Roblox's search box",
    desc: `As you type in Roblox's top-bar search, a list with pictures appears above Roblox's own "in Games / Marketplace" rows: your friends first, the exact username (banned accounts too), then users, experiences, communities and items. Arrow keys move through it; Enter without a pick keeps Roblox's normal search. Loads when you first click the search box; your friends list is read once per tab.`
  },
  {
    id: "search.navPower",
    parent: "search.navSuggest",
    requires: "search.enabled",
    keywords: "power search dropdown inline top bar",
    group: "Search",
    type: "toggle",
    default: true,
    label: '"Open in Power Search" row in the suggestions',
    desc: "The suggestion list under Roblox's search box ends with a row that opens Power Search with what you typed (all sources, prefixes and keyboard navigation). Needs Power Search."
  },
  {
    id: "search.bannedUsers",
    keywords: "banned terminated deleted user people search find",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Find banned users in People search",
    desc: "Roblox's People search leaves banned accounts out. When your search is an exact username or a user id of a banned account, ROXTRA adds it as the first result with its real name, rebuilt avatar picture and a Banned tag. One username lookup per search."
  },
  {
    id: "ui.contextMenu",
    keywords: "right click copy id link context menu",
    group: "Search",
    type: "toggle",
    default: true,
    label: "Right-click: Copy ID, Copy clean link, Copy universe ID",
    desc: "Right-click a link to a game, item, bundle, player, community, badge or pass on Roblox for Copy ID and Copy clean link, or right-click the page itself for Copy this page's ID. On an experience, Copy universe ID looks the universe up (one request). Uses your browser's own right-click menu."
  },
  // ── Appearance ──────────────────────────────────────────
  {
    id: "theme.amoled",
    keywords: "dark black night oled",
    group: "Appearance",
    type: "toggle",
    default: false,
    label: "AMOLED black (when Roblox is in dark mode)",
    desc: "Pure-black backgrounds. Switch Roblox itself to dark theme in Roblox Settings → Account Info → Theme."
  },
  { id: "theme.accentOn", keywords: "colour color highlight", group: "Appearance", type: "toggle", default: false, label: "Custom accent color", desc: "Tints Roblox's highlight colour (buttons, links, switches) with your own colour. Pick the colour below." },
  { id: "theme.accent", parent: "theme.accentOn", keywords: "colour color highlight", group: "Appearance", type: "color", default: "#7c5cff", label: "Accent color", desc: "The colour to use. Needs the switch above to be on." },
  {
    id: "theme.roundness",
    keywords: "corners round square",
    group: "Appearance",
    type: "select",
    default: "default",
    label: "Corner roundness",
    desc: "Make the corners of cards and buttons sharper or rounder than Roblox's. Square removes them (the old classic look: cards, thumbnails, buttons, inputs, menus).",
    choices: [{ value: "default", label: "Roblox default" }, { value: "sharp", label: "Sharp" }, { value: "round", label: "Extra round" }, { value: "square", label: "Square" }]
  },
  {
    id: "theme.font",
    keywords: "typeface text",
    group: "Appearance",
    type: "select",
    default: "default",
    label: "Font",
    desc: "Change the text font used on Roblox pages.",
    choices: [{ value: "default", label: "Roblox default" }, { value: "system", label: "System UI" }, { value: "verdana", label: "Verdana (classic)" }, { value: "mono", label: "Monospace" }]
  },
  {
    id: "ui.dateFormat",
    keywords: "date format day month year order iso",
    group: "Appearance",
    type: "select",
    default: "language",
    label: "Date format",
    desc: "How Roxtra writes dates in its own panels (messages, private servers, badges, game info...). Month names follow your browser language.",
    choices: [
      { value: "language", label: "Language default" },
      { value: "mm/dd/yyyy", label: "Month/Day/Year" },
      { value: "dd/mm/yyyy", label: "Day/Month/Year" },
      { value: "dd.mm.yyyy", label: "Day.Month.Year" },
      { value: "yyyy-mm-dd", label: "Year-Month-Day" },
      { value: "mmm d, yyyy", label: "Short month first" },
      { value: "d mmm yyyy", label: "Short month after day" },
      { value: "mmmm d, yyyy", label: "Full month first" },
      { value: "d. mmmm yyyy", label: "Full month after day" }
    ]
  },
  {
    id: "ui.classicPlaceIcons",
    keywords: "old classic default place game icon placeholder thumbnail tile",
    group: "Appearance",
    type: "toggle",
    default: false,
    label: "Classic default place icons",
    desc: "Experiences whose creator never uploaded an icon show one of Roblox's earlier default icons (a landscape with the Roblox logo) instead of today's placeholder. Each game always gets the same one. Styling only; the pictures ship with Roxtra."
  },
  {
    id: "theme.creatorMode",
    keywords: "theme pack creator editor visual click preview",
    group: "Appearance",
    type: "select",
    default: "visual",
    label: "Theme creator",
    desc: "Visual lets you click parts of the preview to edit their colours. Classic keeps the list of fields next to the preview.",
    choices: [{ value: "visual", label: "Visual (edit on the preview)" }, { value: "classic", label: "Classic (list of fields)" }]
  },
  {
    id: "layout.width",
    keywords: "wide narrow page size",
    group: "Appearance",
    type: "range",
    default: 100,
    min: 80,
    max: 140,
    step: 5,
    label: "Page width (%)",
    desc: "Widen or narrow the main content column."
  },
  // ── Layout ──────────────────────────────────────────────
  {
    id: "layout.editor",
    keywords: "sidebar links reorder hide menu",
    group: "Layout",
    type: "toggle",
    default: true,
    label: '"Layout" editor in the gear menu',
    desc: "Adds Layout to the menu Roblox opens with its gear icon. Reorder or hide sidebar and top-bar links, add your own roblox.com links, arrange or hide Home sections (Friends, Continue, Recommended, Favorites, ...). Your layout is kept even if you turn this off."
  },
  {
    id: "retro.header",
    keywords: "old classic blue",
    group: "Layout",
    type: "toggle",
    default: false,
    label: "Retro: classic blue top bar",
    desc: "The old-school solid blue Roblox header."
  },
  {
    id: "retro.flat",
    group: "Layout",
    type: "toggle",
    default: false,
    label: "Retro: flat bordered buttons",
    desc: "Buttons get a 1px border, no shadow."
  },
  {
    id: "retro.compact",
    group: "Layout",
    type: "toggle",
    default: false,
    label: "Retro: tighter spacing",
    desc: "Smaller gaps between sidebar links, cards and sections."
  },
  // RoGold ports (docs/port/ROGOLD-PORT-LOG.md): content/bars.ts, a lazy module global.ts imports while a bar.* / list.* setting is on
  {
    id: "bar.sidebarTiny",
    keywords: "tiny small narrow sidebar left menu icons only collapse",
    group: "Layout",
    type: "toggle",
    default: false,
    label: "Tiny sidebar (icons only)",
    desc: "Shrinks Roblox's left menu to its icons; point at an icon to see its name. The page gets the width back."
  },
  {
    id: "bar.sidebarToggle",
    keywords: "sidebar toggle menu button hamburger close open left menu",
    group: "Layout",
    type: "toggle",
    default: false,
    label: "Menu button opens and closes the sidebar",
    desc: "Roblox's menu button (three lines, top left) also shows on wide windows and closes or reopens the whole left menu at every size. The page uses the freed width."
  },
  {
    id: "bar.sidebarHidden",
    parent: "bar.sidebarToggle",
    keywords: "hide sidebar closed left menu",
    group: "Layout",
    type: "toggle",
    default: false,
    label: "Sidebar closed",
    desc: "Keeps the left menu closed until you press the menu button (the button flips this switch)."
  },
  {
    id: "bar.sidebarPinned",
    keywords: "pinned sidebar always open narrow window drawer left menu",
    group: "Layout",
    type: "toggle",
    default: false,
    label: "Pinned sidebar",
    desc: "Keeps the left menu open beside the page on narrow windows too, where Roblox turns it into a pop-out drawer (below 1141 px). Pairs well with the tiny sidebar."
  },
  {
    id: "bar.ageGroup",
    needs: "login",
    keywords: "age group 13+ under 13 bracket top bar name",
    group: "Layout",
    type: "toggle",
    default: false,
    label: "Age group beside your name",
    desc: "Shows 13+ or <13 next to your name on the top bar: Roblox's own age bracket for your account. One request, kept for 10 minutes."
  },
  {
    id: "bar.voiceBan",
    needs: "login",
    keywords: "voice chat ban banned suspended suspension notice sidebar",
    group: "Layout",
    type: "toggle",
    default: false,
    label: "Voice chat suspension notice",
    desc: "While Roblox has suspended your voice chat, a line under your name in the left menu says so and when it ends. One request to Roblox's voice settings, kept for 10 minutes."
  },
  {
    id: "list.cardSize",
    page: "/home",
    keywords: "game card size tile compact large small big more games",
    group: "Layout",
    type: "select",
    default: "",
    label: "Game card size",
    desc: "Smaller or bigger game cards in the rows on Home and Charts. Compact fits more games on screen.",
    choices: [{ value: "", label: "Standard (Roblox)" }, { value: "compact", label: "Compact" }, { value: "large", label: "Large" }]
  },
  {
    id: "list.lockScroll",
    page: "/home",
    keywords: "lock scroll sideways horizontal game rows trackpad wheel carousel",
    group: "Layout",
    type: "toggle",
    default: false,
    label: "Lock sideways scrolling of game rows",
    desc: "Game rows on Home and Charts no longer slide sideways under a trackpad swipe or tilt wheel, so scrolling over them always moves the page. Roblox's arrows still move them."
  },
  // ── Performance ─────────────────────────────────────────
  {
    id: "ui.smoothMotion",
    keywords: "animations smooth motion hover lift fade transitions scrolling polish",
    group: "Performance",
    type: "toggle",
    default: false,
    label: "Smoother animations",
    desc: "Subtle motion across Roblox: game, item and friend tiles lift a little on hover, menus, dropdowns and dialogs fade in, tabs and pages fade in, buttons give a small press, and the page scrolls smoothly. May cost some performance on slower computers. Stays off while Reduce animations is on or your system asks for reduced motion."
  },
  {
    id: "perf.reduceMotion",
    keywords: "animations slow computer faster",
    group: "Performance",
    type: "toggle",
    default: false,
    label: "Reduce animations",
    desc: "Turns off transitions and animations. Noticeably snappier on low-end machines."
  },
  {
    id: "perf.skipOffscreen",
    keywords: "faster speed lag slow computer",
    group: "Performance",
    type: "toggle",
    default: true,
    label: "Skip drawing off-screen parts",
    desc: "Uses content-visibility so the browser doesn't lay out or paint long sections of a page until you scroll near them. Faster, smoother scrolling on long pages."
  },
  {
    id: "perf.lighter",
    keywords: "blur glass backdrop slow computer lag lighter visuals 3d pause effects",
    group: "Performance",
    type: "toggle",
    default: false,
    label: "Lighter visuals",
    desc: "Turns off background blur (frosted glass) everywhere, keeps looping cosmetic effects still, and pauses Roxtra's 3D previews while the pointer is not on them. Pages respond more smoothly on slower computers."
  },
  // ── Cleanup ─────────────────────────────────────────────
  { id: "ui.hideAds", keywords: "advertisement banner remove block", group: "Cleanup", type: "toggle", default: true, label: "Hide ads", desc: "Removes the advertisement banners and boxes Roblox shows on pages, and the Marketplace ads in the notifications tray." },
  {
    id: "ui.hideUpsells",
    keywords: "premium popup banner remove nag",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Hide Premium / verification upsell banners",
    desc: 'Removes the banners that ask you to get Premium, verify your account or add a phone number, and the "get the desktop app" banner.'
  },
  {
    id: "ui.noVideoAutoplay",
    keywords: "video carousel play stop pause media bandwidth",
    page: "/games",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Stop videos on game pages from playing by themselves",
    desc: "The video in an experience's picture carousel waits for you to press play. Saves bandwidth and noise."
  },
  {
    id: "ui.hideSidebarPromo",
    keywords: "giftsplosion event promo banner card sidebar left menu image ad remove",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Hide the sidebar promo",
    desc: "Hides the promo picture Roblox puts in the left menu under Buy Gift Cards (the same art as the event banner)."
  },
  {
    id: "bar.hidePlus",
    keywords: "roblox plus premium upgrade link sidebar left menu remove",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Hide the Roblox Plus link in the sidebar",
    desc: "Hides the Roblox Plus (upgrade) entry in the left menu. The Layout editor can hide it too."
  },
  {
    id: "ui.hideRobuxBonus",
    page: "/upgrades/robux",
    keywords: "buy robux bonus banner experience promotion ad",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Hide the Buy Robux bonus banner",
    desc: "Hides the experience banner above the bonus item packages on the Buy Robux page. The packages stay."
  },
  // RoValra ports (2026-12-20): one stylesheet, content/hide.css
  {
    id: "hide.playInBrowser",
    page: "/games",
    keywords: "play in browser web cloud button remove",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Hide the Play in browser button",
    desc: "Removes the Play in browser button next to Play on game pages; Play takes the full width."
  },
  {
    id: "hide.ignoreAll",
    page: "/users/friends",
    keywords: "ignore all friend requests button accident remove",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Hide Ignore All on friend requests",
    desc: "Removes the Ignore All button from the friend requests tab, so a stray click cannot clear every request."
  },
  {
    id: "hide.friendCount",
    keywords: "friend request count badge number sidebar left menu",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Hide the friend request count",
    desc: "Hides the number of friend requests on the Friends link in the left menu."
  },
  {
    id: "hide.messageCount",
    keywords: "message unread count badge number sidebar left menu inbox",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Hide the message count",
    desc: "Hides the unread message number on the Messages link in the left menu."
  },
  {
    id: "hide.appButton",
    keywords: "download app button navigation get the app",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Hide the Download app link",
    desc: `Hides Roblox's "Download the app" entry in the navigation.`
  },
  {
    id: "hide.addFriends",
    page: "/home",
    keywords: "add friends button tile home friends row plus",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Hide the Add friends tile on Home",
    desc: "Hides the Add friends tile at the start of the friends row on Home. Your friends stay."
  },
  { id: "ui.hideChat", keywords: "message remove", group: "Cleanup", type: "toggle", default: false, label: "Hide the chat window", desc: "Hides the chat box in the bottom-right corner of Roblox pages." },
  {
    id: "chat.readAll",
    risk: "acts-on-account",
    needs: "login",
    keywords: "chat messages unread read badge clear notifications",
    group: "Cleanup",
    type: "toggle",
    default: true,
    label: '"Mark all as read" in the chat',
    desc: "Adds a Mark all as read button next to the Chat title in Roblox's chat. One click marks every unread conversation read through Roblox's own chat service, in small batches. Nothing is sent until you click it."
  },
  {
    id: "chat.noBadges",
    keywords: "chat unread count badge number red hide",
    group: "Cleanup",
    type: "toggle",
    default: false,
    label: "Hide chat unread badges",
    desc: "Hides the unread count next to the Chat title and in open conversations. Messages stay unread until you read them or use Mark all as read."
  },
  // ── Notifications (src/background/notify.ts; all OFF, all local, browser notifications) ──
  {
    id: "notify.friends",
    risk: "background",
    needs: "login",
    keywords: "alert popup friend online playing",
    group: "Notifications",
    type: "toggle",
    default: false,
    label: "Friend activity notifications (background)",
    desc: "A pop-up when a friend you picked, or a pinned friend, starts a game (or comes online, see below). Clicking it opens the game's page; nothing ever joins for you. Uses the same once-a-minute presence check as Playtime tracking (up to 50 friends in one request), so it adds no second timer. Needs you to be logged in to Roblox in this browser. Every event is also kept in a local activity log (500 rows, 30 days) on the Activity page. Nothing is uploaded."
  },
  {
    id: "notify.friendsPinned",
    parent: "notify.friends",
    group: "Notifications",
    type: "toggle",
    default: true,
    label: "Include pinned friends",
    desc: "Watch the friends you pinned on your Friends page, plus the ones you choose on the Activity page. Up to 50 in total."
  },
  {
    id: "notify.friendEvents",
    parent: "notify.friends",
    group: "Notifications",
    type: "select",
    default: "game",
    label: "Notify me when a friend",
    desc: "Starts a game only, or also when they come online.",
    choices: [{ value: "game", label: "Starts a game" }, { value: "both", label: "Starts a game or comes online" }]
  },
  {
    id: "notify.trades",
    risk: "background",
    needs: "login",
    keywords: "alert popup trade",
    group: "Notifications",
    type: "toggle",
    default: false,
    label: "Trade notifications (background)",
    desc: "A pop-up for a new inbound trade and when a trade you sent is completed or declined. Checks at most every 5 minutes: one small trade-count request, and the trade lists only when a count changed. Clicking opens your trades. Read-only: it never accepts or declines anything."
  },
  {
    id: "notify.messages",
    risk: "background",
    needs: "login",
    keywords: "alert popup message inbox mail dm private message",
    group: "Notifications",
    type: "toggle",
    default: false,
    label: "New message notifications (background)",
    desc: "A pop-up when a new message arrives in your Roblox inbox: who sent it, the subject and the start of the text. Checks at most every 5 minutes with one small unread-count request; the inbox is read only when that count goes up. The first check only notes what is already there. Roblox's own trade messages are skipped while trade notifications are on. Clicking opens your inbox. Read-only: it never marks anything as read."
  },
  {
    id: "messages.view",
    needs: "login",
    page: "/my/messages",
    keywords: "messages inbox sent archive read unread mail redesign",
    group: "Notifications",
    type: "toggle",
    default: true,
    label: "Clean messages view",
    desc: "On roblox.com/my/messages, a Roxtra view of your Inbox, Sent, News and Archive: a list with unread dots and dates, and the message next to it. Reading here does not mark anything read."
  },
  {
    id: "messages.actions",
    parent: "messages.view",
    risk: "acts-on-account",
    needs: "login",
    page: "/my/messages",
    keywords: "mark read unread archive move",
    group: "Notifications",
    type: "toggle",
    default: false,
    label: "Mark read, unread and archive from the messages view",
    desc: "Adds Mark read, Mark unread, Archive and Move to inbox buttons (one message or the ticked ones). Each click lists the messages and waits for your confirm."
  },
  {
    id: "notify.items",
    risk: "background",
    keywords: "alert popup price drop watch sale",
    group: "Notifications",
    type: "toggle",
    default: false,
    label: "Item notifier (background)",
    desc: 'Shows a "Watch this item" button on item pages. For the items you watch (up to 20) you get a pop-up when the price drops (below your target, if you set one), when it comes back on sale, or when a new lowest resale price appears. It can also tell you when a creator you watch (up to 10, added on the Activity page) releases a new item. One batched request per 10 minutes for all watched items, plus one public catalog search per watched creator. Manage the lists on the Activity page.'
  },
  {
    id: "notify.newReleases",
    parent: "notify.items",
    group: "Notifications",
    type: "toggle",
    default: true,
    label: "New releases from watched creators",
    desc: "A pop-up when a user or group you watch on the Activity page puts out an item that was not there at the last check. The first check of a creator only notes what already exists. One public catalog search per creator every 10 minutes. Clicking opens the item page."
  },
  {
    id: "notify.quiet",
    keywords: "do not disturb night silent mute",
    group: "Notifications",
    type: "toggle",
    default: false,
    label: "Quiet hours",
    desc: "No pop-ups between the two hours below (your local time). The friend activity log still records events; trade and item alerts that happen meanwhile are not shown later."
  },
  {
    id: "notify.quietFrom",
    parent: "notify.quiet",
    group: "Notifications",
    type: "range",
    default: 22,
    min: 0,
    max: 23,
    step: 1,
    label: "Quiet hours start (hour of day)",
    desc: "0 to 23, local time. Quiet from this hour..."
  },
  {
    id: "notify.quietTo",
    parent: "notify.quiet",
    group: "Notifications",
    type: "range",
    default: 8,
    min: 0,
    max: 23,
    step: 1,
    label: "Quiet hours end (hour of day)",
    desc: "...until this hour. Start equal to end means never quiet. 22 to 8 runs overnight."
  },
  // ── Accounts (src/background/accounts.ts + src/options/accounts.ts; local only, needs the cookies permission) ──
  {
    id: "accounts.enabled",
    risk: "acts-on-account",
    keywords: "switch account sign in login alt sibling cookie session",
    group: "Accounts",
    type: "toggle",
    default: true,
    label: "Account switcher (this computer only)",
    desc: "Opens ROXTRA from Roblox's Switch Accounts menu. Set a passphrase before saving logins. They are encrypted in this browser. Anyone with access to your unlocked browser can use them. Never share an export."
  },
  // ── Privacy (generated from src/shared/streamer.ts) ─────
  ...streamerOptions(),
  // ── Advanced ────────────────────────────────────────────
  {
    id: "settings.inRoblox",
    keywords: "roblox settings page tab account native inside",
    page: "/my/account",
    group: "Advanced",
    type: "toggle",
    default: true,
    label: "Roxtra settings inside Roblox",
    desc: "Adds a Roblox and Roxtra switch to Settings. Search both from one field. Account actions and custom CSS stay on the full Roxtra settings page."
  },
  {
    id: "settings.gearItem",
    parent: "settings.inRoblox",
    keywords: "gear menu shortcut top bar",
    group: "Advanced",
    type: "toggle",
    default: true,
    label: '"ROXTRA settings" in the gear menu',
    desc: 'Adds a shortcut to Roxtra settings under "Settings" in the gear menu on every Roblox page.'
  },
  {
    id: "adv.customCss",
    keywords: "style code stylesheet",
    group: "Advanced",
    type: "textarea",
    default: "",
    label: "Custom CSS",
    desc: "Applied on every Roblox page. Stays on your machine."
  },
  {
    id: "items.hover",
    page: "/catalog",
    keywords: "emotes inventory marketplace 3d hover",
    group: "Items",
    type: "toggle",
    default: true,
    label: "Preview items on hover",
    desc: "Pause over a Marketplace or Inventory card, or focus it with the keyboard. Supported items rotate and emotes play. Respects reduced motion."
  }
];

// src/shared/settingsImport.ts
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

// src/shared/streamer.ts
var PILL_ID = "rx-streamer-pill";
var PARTS = [
  {
    id: "robux",
    hide: [
      "#navigation-robux-container",
      "#navigation-robux-mobile-container",
      // live (empty logged out)
      "#nav-robux-amount",
      "#rx-navbal",
      "#nav-robux-balance",
      "#navbar-robux",
      "#nav-funds-balance",
      // RoValra/RoGold, unverified logged in
      "#buy-robux-popover-menu .dropdown-wallet-section",
      // RoGold
      ".modal .text-footer:has(.icon-robux-gray-16x16)",
      // RoGold: balance after purchase
      ".message-message-block:has(.icon-robux-gray-16x16)",
      ".group-detail-stats:has(.icon-robux-28x28)",
      // RoGold
      ".rx-gx-funds"
      // ours: community funds pill
    ]
  },
  {
    id: "ownName",
    blur: [
      "#left-navigation-container a[href*='/users/'][href*='/profile']",
      // sidebar profile entry, unverified logged in
      "#navigation-account-switcher-container",
      // live (empty logged out)
      "#rx-acct-switcher iframe",
      // ours: the same list (still clickable, see accountsLauncher.ts)
      ".age-bracket-label-username",
      ".age-bracket-label",
      // RoValra header selectors
      "h1.user-name-container",
      // RoGold Home greeting
      "#rx-motd :is(.rx-motd-av,.rx-motd-hi,.rx-motd-user,.rx-motd-named)"
      // ours: retro Home greeting (homeGreeting.ts)
    ]
  },
  {
    id: "friends",
    hide: ["#rx-peek[data-kind='player']"],
    blur: [
      ".friends-carousel-tile",
      ".friend-tile",
      "#friends-container .friend-card",
      // RoValra / RoGold
      ".avatar-card",
      ".avatar-card-container",
      // RoValra friends page
      "#rx-gx-friends",
      ".rx-fr-tile",
      ".rx-fr",
      ".rx-psf"
      // ours: game, profile and server friends
    ]
  },
  {
    id: "chat",
    blur: ["#chat-container", ".chat-container", "#chat-main", "#chat-friends"]
  },
  // RoValra / RoGold, unverified logged in
  {
    id: "groups",
    hide: ["#rx-peek[data-kind='community']"],
    blur: [
      ".profile-header-details-community-name",
      ".profile-header-details-avatar",
      // live (community page)
      "groups-showcase-card",
      ".slide-switcher:not(.games) .slide-item-container-left",
      // RoGold
      ".groups-list-items-container"
      // RoValra
    ]
  },
  {
    id: "amounts",
    blur: ["#transactions-web-app .summary", "#transactions-web-app table"]
  },
  // RoValra, unverified logged in
  {
    id: "trades",
    blur: [".trade-row", ".trade-list-detail-offer", ".trade-request-window-offers", ".trade-request-window-offer", ".robux-line", "[data-rx-tn]"]
  },
  {
    id: "servers",
    hide: ["#rx-priv-box", "#rx-ps"],
    // ROXTRA's private list (including saved links) and server summary
    blur: [
      ".server-id-text",
      ".rbx-private-game-server-item",
      // RoValra
      "input[value*='privateServerLinkCode']",
      "a[href*='privateServerLinkCode']"
    ]
  },
  {
    id: "personal",
    hide: [
      "#settings-container .settings-text-span-visible",
      "#account-field-phone",
      // RoValra
      "#settings-container :is(input[type='email'], input[type='tel'])",
      "#MonthDropdown",
      "#DayDropdown",
      "#YearDropdown",
      "#settings-container [id*='birth' i]"
    ]
  },
  {
    id: "roxtra",
    blur: [
      "#rx-spend > :not(.rx-pill)",
      "#rx-trades > :not(.rx-pill)",
      "#rx-friends > :not(.rx-pill)",
      // ours
      ".rx-stat",
      "#rx-about",
      ".rx-playtime-chip",
      ".rx-gx-funds"
    ]
  }
];
var PART_IDS = PARTS.map((p) => p.id);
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

// src/shared/dateFormat.ts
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

// src/shared/userStores.ts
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

// src/shared/notify.ts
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

// src/shared/playtime.ts
var RECENT_MS = 7 * 24 * 36e5;
var SESSION_GAP_MS = 4 * 6e4;
var K_RECENT = "rx.pt.recent";
var K_GAMES = "rx.pt.games";
var PT_USER_BASES = [K_RECENT, K_GAMES];

// src/shared/bots.ts
var BOT_SIMILARITY = 5;
var BOT_WINDOW = 10;
var BOT_SOME_PCT = 10;
var BOT_LOTS_PCT = 20;
var BOT_MIN_SAMPLE = 60;
function aHash(gray) {
  let sum = 0;
  for (let i = 0; i < gray.length; i++) sum += gray[i];
  const avg = sum / (gray.length || 1);
  let h = "";
  for (let i = 0; i < gray.length; i++) h += gray[i] > avg ? "1" : "0";
  return h;
}
function hashDistance(a, b) {
  let d = 0;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) d++;
  return d;
}
function scoreBots(hashes, minSample = BOT_MIN_SAMPLE) {
  const hs = hashes.filter((h) => !!h);
  if (hs.length < minSample) return { sampled: hs.length, bots: 0, pct: 0, level: "unknown" };
  let bots = 0;
  for (let s = 0; s < hs.length; s += BOT_WINDOW) {
    const w = hs.slice(s, s + BOT_WINDOW);
    for (let i = 0; i < w.length; i++) {
      for (let j = 0; j < w.length; j++) {
        if (i !== j && hashDistance(w[i], w[j]) <= BOT_SIMILARITY) {
          bots++;
          break;
        }
      }
    }
  }
  const pct = bots / hs.length * 100;
  return { sampled: hs.length, bots, pct, level: pct > BOT_LOTS_PCT ? "lots" : pct > BOT_SOME_PCT ? "some" : "none" };
}
function dHash(gray) {
  let out = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) out += gray[y * 9 + x] < gray[y * 9 + x + 1] ? "1" : "0";
  return out;
}
function similarClusters(hashes, maxDist = BOT_SIMILARITY) {
  const valid = hashes.filter((h) => !!h.hash);
  const used = /* @__PURE__ */ new Set(), out = [];
  for (let i = 0; i < valid.length; i++) {
    if (used.has(i)) continue;
    const cl = [valid[i].id];
    used.add(i);
    for (let j = i + 1; j < valid.length; j++) {
      if (!used.has(j) && hashDistance(valid[i].hash, valid[j].hash) <= maxDist) {
        cl.push(valid[j].id);
        used.add(j);
      }
    }
    if (cl.length > 1) out.push(cl);
  }
  return out;
}

// src/shared/avatar3d.ts
var OBJ_LIMITS = { chars: 64 * 1024 * 1024, verts: 1e6, tris: 1e6, weldScan: 64 };

// src/shared/reveal.ts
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

// <stdin>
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
  aHash,
  dHash,
  enabledParts,
  formatDate,
  isDeletedLabel,
  isPlaceholderSrc,
  looksDeleted,
  migrateSettings,
  partKey,
  planImport,
  profileId,
  scoreBots,
  similarClusters
};
