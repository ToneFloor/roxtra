// Where every setting stands: section (left), group (a card with one plain sentence), then the settings, the most wanted first. Options of a
// setting (its `parent`) come with it and are not named here. test/settings-ui/sections.test.mjs: every setting stands somewhere, once.
export type Icon = "home" | "person" | "game" | "server" | "shirt" | "tag" | "swap" | "people" | "brush" | "shield" | "search";
export type Group = { readonly title: string; readonly hint: string; /** Setting ids with a space between them. */ readonly ids: string; /** The theme packs stand here, not settings. */ readonly packs?: true };
export type Section = { readonly key: string; readonly title: string; readonly icon: Icon; readonly groups: readonly Group[] };

/** Where the page starts: what people like most, each with its clip and its switch. */
export const HIGHLIGHTS: readonly string[] = ["avatar.studio", "peek.enabled", "servers.enabled", "trades.insights", "search.enabled", "item.insights", "discover.quickPlay", "profile.rolimons", "look.style", "item3d.enabled", "profile.viewOutfits", "profile.limiteds"];
/** The end of a group's address: "people/alerts". Other pages link there (accounts, activity). */
export const addressOf = (section: Section, group: Group): string => `${section.key}/${group.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

export const SECTIONS: readonly Section[] = [
  { key: "home", title: "Home", icon: "home", groups: [
    { title: "Friends row", hint: "What stands under each friend, and who comes first.", ids: "home.status home.usernames home.pins home.friendsOrder home.rows home.friendsArrows hide.addFriends" },
    { title: "Game rows", hint: "Continue, Favorites and the numbers under each game.", ids: "home.order home.continueAccurate home.subplace home.continuePrivate home.playerCounts" },
    { title: "Top of the page", hint: "The heading, your playtime and shortcuts.", ids: "home.playtime home.greeting home.privacy home.customizeButton home.width home.hideTitle home.hideEvent" },
  ] },
  { key: "profiles", title: "Profiles", icon: "person", groups: [
    { title: "Quick look", hint: "Point at a player or a community to see more without leaving the page.", ids: "peek.enabled" },
    { title: "Avatar and outfit", hint: "What a player wears, in 3D and with prices.", ids: "profile.wearing profile.copyOutfit profile.avatar3d profile.viewOutfits profile.avatarDownload profile.avatarCard" },
    { title: "Inventory and worth", hint: "What a player owns and how much it is worth.", ids: "profile.rolimons profile.limiteds limiteds.usd profile.inventory profile.passes" },
    { title: "About the player", hint: "Facts and notes that Roblox leaves out.", ids: "profileExtras.enabled profile.status profile.friendedFrom profile.followsYou profile.playtime completion.enabled profile.ageChecked profile.socialLinks profile.usernameColor" },
    { title: "Page layout", hint: "Tabs, shortcuts and rows on a profile.", ids: "profile.sectionTabs profile.links profile.sendTrade profile.friendsRow profile.groupFilters profile.hiddenGames banned.profile" },
    { title: "Tags beside names", hint: "Small labels that say who somebody is.", ids: "tags.profile tags.mutual tags.custom tags.verified tags.star tags.staff tags.new tags.veteran tags.banned" },
  ] },
  { key: "games", title: "Games", icon: "game", groups: [
    { title: "Game page", hint: "More to see before you press Play.", ids: "games.overview games.liveStats games.friendsPlayed games.updatedAgo games.statTips games.trailer games.events games.quickOutfits" },
    { title: "Playtime and spending", hint: "How long you played and what you paid.", ids: "playtime.track playtime.chip store.spent" },
    { title: "Badges and passes", hint: "Sort, filter and see what you still miss.", ids: "games.badges games.badgeQuota store.passes" },
    { title: "Charts and pictures", hint: "Find a game and start it right from its picture.", ids: "discover.quickPlay discover.tileButtons discover.likeRatio discover.chartTools discover.hide discover.playlists discover.roulette discover.simple games.paidPrice" },
    { title: "Page layout", hint: "How a game page is arranged.", ids: "games.tabOrder games.subplaces games.smallThumb games.altText" },
    { title: "Warnings", hint: "What is good to know before you join.", ids: "games.avatarNote games.restricted games.allAges games.botDetector games.aiThumbNotice" },
  ] },
  { key: "servers", title: "Servers", icon: "server", groups: [
    { title: "Joining", hint: "Pick a better server in one press.", ids: "servers.quick games.joinInfo games.psConfirm" },
    { title: "Server list", hint: "Where servers are, how full they are and who is in them.", ids: "servers.enabled" },
    { title: "Private servers", hint: "Yours and those of your friends.", ids: "servers.privatePage servers.privateBulk servers.psAutoFriends games.serverControls" },
  ] },
  { key: "avatar", title: "Avatar", icon: "shirt", groups: [
    { title: "ROXTRA editor", hint: "A live 3D editor in place of Roblox's.", ids: "avatar.studio avatar.tools" },
    { title: "In Roblox's own editor", hint: "Extras for when you keep Roblox's editor.", ids: "avatar.aved avatar.gridSearch avatar.gridMulti avatar.quick avatar.ugcTester avatar.advanced avatar.stickyPreview avatar.wrap avatar.repair avatar.r6NoWarn" },
  ] },
  { key: "items", title: "Items", icon: "tag", groups: [
    { title: "Item page", hint: "Prices, owners and a 3D view of any item.", ids: "items.extras item.insights item3d.enabled item.updatedSales items.previousPrice item.attributes items.hidden" },
    { title: "Marketplace", hint: "Buy faster and see what you already own.", ids: "catalog.quickBuy catalog.ownedMarker items.hover catalog.leftCount catalog.heroUnits buy.balanceAfter" },
    { title: "Inventory", hint: "Your items and favorites in one grid.", ids: "inventory.panel inventory.bulkBadges" },
    { title: "Creator Store", hint: "Files, old versions and hidden assets.", ids: "item.assetTools item.storeFavorite item.offSalePage" },
  ] },
  { key: "trading", title: "Trading & Robux", icon: "swap", groups: [
    { title: "Trades", hint: "What each side is worth, before you say yes.", ids: "trades.insights trades.confirm trades.proof" },
    { title: "Your Robux", hint: "What you earned, spent and still have.", ids: "transactions.panel transactions.analytics creator.enabled money.mode ui.robuxExact ui.robuxPrecision" },
    { title: "Roblox Plus", hint: "Plus prices, limits and savings.", ids: "plus.tier plus.showFor plus.stats plus.psTooltip plus.transferLimits plus.sendRobux" },
  ] },
  { key: "people", title: "Friends & communities", icon: "people", groups: [
    { title: "Friends", hint: "Sort your friends, answer requests and see who left.", ids: "friends.categorize friends.tools friends.confirmUnfriend friends.revealBanned friends.cancelRequest friends.trusted account.bulkUnblock" },
    { title: "Communities", hint: "A calmer community page, folders and funds.", ids: "groups.layout groups.folders groups.listTools groups.fundsPill groups.placeVisits groups.createdDate groups.hiddenGames groups.configTools groups.memberCheck groups.pendingRequests groups.bulkLeave" },
    { title: "Chat", hint: "Less noise from chat.", ids: "chat.readAll chat.noBadges ui.hideChat" },
    { title: "Alerts", hint: "Messages from your computer while Roblox is closed.", ids: "notify.friends notify.trades notify.messages notify.items notify.quiet" },
  ] },
  { key: "look", title: "Look & layout", icon: "brush", groups: [
    { title: "Theme packs", hint: "A whole new look in one press.", ids: "", packs: true },
    { title: "Theme", hint: "Colors, background, font and corners.", ids: "theme.amoled look.style theme.accentOn theme.background theme.font theme.roundness theme.scrollbar theme.logo theme.favicon theme.noThumbBackground theme.noProfileFrame theme.creatorMode ui.classicPlaceIcons" },
    { title: "Top bar and menu", hint: "Buttons you want close, and the sidebar.", ids: "bar.friendsButton bar.messagesButton bar.groupFunds bar.privacy bar.sidebarPinned bar.sidebarTiny bar.sidebarToggle bar.webClient bar.betaPrograms bar.ageGroup bar.voiceBan bar.ageTheme bar.ageBadge ui.verifiedBadge" },
    { title: "Hide things", hint: "Take away what you never use.", ids: "ui.hideAds hide.plusAds bar.hidePlus ui.hideUpsells ui.hideSidebarPromo ui.hideRobuxBonus ui.noVideoAutoplay hide.friendCount hide.messageCount hide.ignoreAll hide.playInBrowser hide.appButton" },
    { title: "Pages and lists", hint: "Width, card size and dates.", ids: "layout.width list.cardSize list.lockScroll ui.dateFormat ui.siteFixes layout.editor" },
    { title: "Old Roblox", hint: "Parts of how Roblox used to look.", ids: "retro.page2016 retro.header retro.flat retro.compact" },
    { title: "Motion and speed", hint: "Smoother, calmer or lighter pages.", ids: "ui.smoothMotion perf.reduceMotion perf.lighter perf.skipOffscreen" },
  ] },
  { key: "privacy", title: "Privacy & accounts", icon: "shield", groups: [
    { title: "Accounts", hint: "Switch between your accounts.", ids: "accounts.enabled account.themeSwitcher account.firstAccount account.trustedCreator ui.loginNotice" },
    { title: "Online status", hint: "What this browser tells Roblox about you.", ids: "presence.offline presence.studio" },
    { title: "Streamer mode", hint: "Hides private details while you share your screen.", ids: "streamer.preset streamer.hotkey" },
  ] },
  { key: "search", title: "Search & tools", icon: "search", groups: [
    { title: "Search", hint: "Find players, games and items from anywhere.", ids: "search.enabled search.navSuggest search.bannedUsers" },
    { title: "Links and IDs", hint: "Copy IDs and give links a name.", ids: "ui.contextMenu ui.richLinks" },
    { title: "ROXTRA itself", hint: "Where these settings show up, and your own CSS.", ids: "settings.inRoblox adv.customCss" },
  ] },
];
