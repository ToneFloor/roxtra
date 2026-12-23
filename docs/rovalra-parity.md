# Features RoValra has, and what ROXTRA has (2026-12-20)

A comparison of features only. ROXTRA holds no RoValra code since December 2026 (`docs/rewrite/CLEANROOM.md`); "ported" below means the feature exists.

RoValra source: `NotValra/RoValra@4c2206d` (GPL-3.0). Rows follow RoValra's own settings list
(`src/content/core/settings/settingConfig.js`), grouped by its categories. Child settings are folded into their parent row unless they
are a feature of their own.

Status: **has** = ROXTRA covers it (setting id given) · **partial** = covered in part (what is missing is said) · **missing** = not in ROXTRA
yet, could be built · **ported** = added in this pass · **skip** = not built, with the reason.

Skip reasons used below:
- **backend**: works only through `apis.rovalra.com` / RoValra's servers (ROXTRA never calls them) and has no official Roblox API to rebuild it on.
- **40%**: the "40% method" (refund/discount exploit). Not built, by rule.
- **branding**: RoValra's own badges, art, store, team, donators or settings UI.
- **dev**: RoValra developer/test toggles with no user value.

## Summary

Counted per table row (one row can fold several RoValra settings, e.g. a parent and its children). The Developer category
(RoValra's own test switches) is listed at the end and not counted.

| status | rows |
|---|---|
| has | 97 |
| partial | 31 |
| ported in this pass | 13 |
| missing (could be built) | 40 |
| skip | 27 |

## Marketplace

| RoValra setting | What it does | ROXTRA | Notes |
|---|---|---|---|
| betterGraphsEnabled | RAP + volume chart on Limiteds | has `item.insights` | |
| SaveLotsRobuxEnabledv1 (+ RobuxPlaceId, configureGame, fortyMethodIndicatorEnabled, useSoberSupportDeeplinks) | 40% method | skip | 40% |
| hiddenCatalogEnabled (+ detection fallback) | Rebuild hidden / moderated item pages | has `items.hidden` | |
| marketplace3DRenderEnabledV2 (+ hover, post processing) | 3D item renderer + hover try-on | has `item3d.enabled`, `item3d.on`, `items.hover` | no bloom/AO post-processing |
| EnableRobuxAfterPurchase | Balance after purchase | has `buy.balanceAfter` | |
| recentlyViewedEnabled (+ price changes) | Recently viewed items | has `items.recent`, `items.recentChanges` | |
| heroUnitsEnabled | Restores Marketplace hero banners (marketplace-widgets API) | has `catalog.heroUnits` (off by default) | one collection at a time; stand-in test only |
| bonusItemEnabled | Pick the bonus item on Buy Robux | missing | acts on purchase flow; would default OFF |
| EnableItemDependencies | Meshes/textures an item uses | has `item.assetTools` (Content) | |
| friendOwnershipEnabled (+ owned since) | Friends who own the item | has `items.friendsOwn`, `items.friendsOwnSince` | dates on a press, 10 friends, newest 500 items each; no API key made |
| priceFloorEnabled | Price floor | has `items.priceFloor` | |
| ParentItemsEnabled | Bundles an item is part of | has `items.bundles` | |
| PreviousPriceEnabled | Previous price on cards / item page | has `items.previousPrice` | a bundle part uses the price of its bundle |
| lastEquippedEnabled | Last equipped | has `items.owned` | |
| ownedSinceEnabled | Owned since | has `items.owned` | |
| improvedAttributesEnabled | Reworked item attribute rows | has `item.attributes`, `item.updatedSales` | from the class names in the file; PBR and transparency stay with Roblox's own row |
| ownedItemPriceEnabled | Price on owned items | has `items.ownedPrice` | |
| itemTradingEnabled | Trading info + Rolimons link on Limiteds | has `item.rolimons`, `item.insights` | |

## Games

| RoValra setting | What it does | ROXTRA | Notes |
|---|---|---|---|
| gameBookmarksEnabled (+ card buttons) | Bookmarks | has `discover.playlists`, `discover.tilePlaylist` | |
| PreferredRegionEnabled (+ region, latency, local search) | Join a preferred region | partial `servers.region` (Join closest) | RoValra's region data is backend; ROXTRA uses its own region rule |
| hidePlayInBrowserEnabled | Hide Play in browser | ported `hide.playInBrowser` | |
| QuickPlayEnable (+ private servers, paid price, play button region) | Quick Play | has `discover.quickPlay`, `discover.quickPlayPrivate`, `games.paidPrice`, `servers.joinMode` | private servers: a lock on the game picture |
| wideGameTileStatsEnabled | Player counts on wide tiles | has `home.playerCounts` | |
| whatamIJoiningEnabled (+ always get info, close on background) | Join info dialog | has `games.joinInfo` | in the launch notice: public or private, server ID, known city; no extra gamejoin request |
| EnableImprovedEvents (+ events tab) | Better experience events | done (rewrite), past events only: `games.events` | a button beside Roblox's own events block, or at the end of About. Upcoming events and Notify Me are in Roblox's block |
| EnableGameTrailer (+ autoplay) | Plays the trailer video in the carousel | done (rewrite, off) `games.trailer`, `games.trailerAutoplay` | an overlay with Play trailer, not a takeover of the carousel. Not seen live |
| EnableDevProducts | Developer products | has `store.passes` | |
| storeSaleFilterEnabled | Sale filter | has `store.saleFilter` | |
| shopWidgetsEnabled / shopOffersEnabled | In-game shop / discounts | done (rewrite) `store.shopWidgets`, `store.offers` | categories over the developer products; Robux packs left out. Not seen live |
| QuickOutfitsEnabled | Equip an outfit from the game page | done (rewrite, off) `games.quickOutfits` | same wear flow and question as the other avatar tools. Not seen live |
| privateGameViewerEnabled (+ fallback) | Private / moderated games | has `games.restricted` | |
| gamePassViewerEnabled | Passes of private games | done (rewrite) `games.restrictedPasses` | also the public record on a pass page that shows an error; never a buy button. Not seen live |
| friendsPlayedEnabled | Friends who played | has `games.friendsPlayed` | |
| underReviewPillEnabled | All-ages review status | has `games.allAges` | |
| chartsLuckyRollEnabled | Random experience roll | has `discover.roulette` | |
| botdataEnabled | Bot detector | has `games.botDetector` | |
| subplacesEnabled (+ sorting) | Subplaces tab | has `games.subplaces` | |
| hiddenBadgesEnabled | Hidden badges | has `games.hiddenBadges` | RoValra's uses backend; ROXTRA scans your own badges |
| badgeLayoutToggleEnabled | Badge layout toggle | done (rewrite) `games.badgeGrid` | List is the default until you pick. Not seen live |
| badgeSortEnabled / badgeOwnershipEnabled / badgeEarnedDateEnabled | Badge extras | has `games.badgeSort`, `games.badgeOwnership`, `games.badgeDate` | |
| freeBadgeQuotaEnabled | Free badges left today | ported `games.badgeQuota` | |
| gameStatTimestampsEnabled | Exact created/updated | has `games.statTips`, `games.updatedAgo` | |
| updateHistoryEnabled | Update history tab | skip | backend (version history recorded by RoValra's servers) |
| recentServersEnabled | Recent servers | has `servers.recent` | |
| TotalServersEnabled / GameVersionEnabled / OldestVersionEnabled | Server totals, place version, oldest version | skip | backend |
| ServerFilterEnabled (+ region, uptime, version) | Server filters | partial `servers.enabled` | region/uptime/version filters are backend |
| ServerlistmodificationsEnabled (+ grid, pin, share, uptime, region, version, full id, full, performance, misc, datacenter) | Server card extras | partial `servers.private`, `servers.health`, `servers.region` | uptime/version/datacenter are backend; full ID + pin + share link has |
| HidePrivateServersEnabled | Hide private servers | has `servers.private` | |
| PrivateQuickLinkCopy (+ friends toggle) | Copy / regenerate link, friends toggle | has `servers.private`, `servers.psRegen`, `servers.psQuick` | |
| autoFriendsAllowedEnabled | Friends allowed on new private servers | ported `servers.psAutoFriends` | default OFF, asks first; no page-world hook. Not checked on a real purchase |
| thumbnailAltTextEnabled | ALT text on thumbnails | ported `games.altText` | |
| thumbnailAiDisclosureEnabled | AI disclosure on thumbnails | done (rewrite, off) `games.aiThumbNotice` | RoValra's guess from name and dates, worded as one. Not seen live |

## Profile

| RoValra setting | What it does | ROXTRA | Notes |
|---|---|---|---|
| userGamesEnabled | Hidden user experiences | ported `profile.hiddenGames` | in "Explore"; public inventories only; says so when it can't compare everything |
| avatarDownloadEnabled | Download avatar picture | ported `profile.avatarDownload` | in "Explore"; largest size, no size list |
| profilePronouns | Pronouns | skip | backend |
| profileNotesEnabled (+ backup) | Notes | has `profileExtras.notes` | backup = settings export |
| profileViewsEnabled | Profile views | skip | backend |
| creatorStatsEnabled | Creator stats | has `profileExtras.creator` | |
| socialLinksEnabled | Social links | ported `profile.socialLinks` | |
| profileCustomizationEnabled / profileShowcaseEnabled | Custom profile | skip | backend |
| profilePlaytimeEnabled (+ public) | Public playtime | ported `profile.playtime` | own profile only, from the local log; public sharing is backend |
| userSniperEnabled (+ deeplinks) | Instant joiner | no: Queue to join was removed | |
| profile3DRenderEnabled (+ rotate, post processing) | 3D profile avatar | ported `profile.avatar3d` | in "Explore", ROXTRA's viewer; the header picture is not replaced |
| groupFiltersEnabled | Community filters on profiles | ported `profile.groupFilters` | A to Z, Z to A, grid; no join dates (Roblox does not publish them) |
| trustedConnectionsEnabledv3 | Trusted friends | has `friends.trusted` | |
| lastOnlineEnabled | Last online | has `profileExtras.extras` | |
| friendsSinceEnabled / mutualFriendsEnabled | Friends since / mutual | has `profileExtras.friends` | |
| followsYouEnabled | Follows you | ported `profile.followsYou` | |
| friendRequestFiltersEnabled / friendRequestCardsEnabled | Request filters / cards | has `friends.tools`, `tags.*` | |
| hideIgnoreAllRequestsEnabled | Hide Ignore All | ported `hide.ignoreAll` | |
| groupRoleEnabled | Role on community tiles | ported `profile.communityRoles` | |
| groupJoinedDateEnabled | Community joined date | skip | Roblox does not publish it (RoValra reads member lists; unreliable) |
| showFriendedFromEnabled | Where you friended someone | ported `profile.friendedFrom` | friend cards and About |
| lastPlayedTogetherEnabled | Played together | has `profileExtras.extras` | |
| bulkUnfriendEnabled | Bulk unfriend | has `friends.bulkUnfriend` | |
| bulkBadgeRemoverEnabled | Bulk badge removal | ported `inventory.bulkBadges` | off by default; own window, the confirm names every badge |
| unfriendDetectorEnabled | Unfriend detector | has `friends.unfriendNotice` | |
| PrivateServerBulkEnabled | Bulk private server actions | ported `servers.privateBulk` | default OFF, asks first; on or off only, never renews |
| idVerificationBadgeEnabled | ID verified | ported `profile.idVerified` | |
| ageVerificationBadgeEnabled | Age checked | ported `profile.ageChecked` | one row with the age band; never says "not checked" |
| statusBubbleEnabled (+ home, images) | Status bubble | ported `profile.status`, `profile.statusHome`, `profile.statusEdit` | the `s:` line of the About text; pictures are backend |
| donationbuttonEnable | Donation button (passes in user games) | ported `profile.passes` | in "Explore"; read only, opens Roblox's pass page |
| categorizeWearingEnabled (+ body, emotes, animations) | Categorised Currently Wearing | has `profile.wearing` | |
| userRapEnabled (+ hide serial) | RAP / value | has `profile.rolimons`, `profile.limiteds` | |
| useroutfitsEnabled | Outfits | has `profile.viewOutfits` | |
| RoValraBadgesEnable (+ group, team, donator, custom) | RoValra badges | skip | branding |
| profileBackgroundGradientEnabled | Profile gradient | skip | backend (shared with others via RoValra) |
| bannedUserViewerEnabled (+ fallback) | Banned profiles | has `banned.profile` | |
| avatarBorderEnabled / profileFrameEnabled | Borders / frames | skip | branding + backend |
| improvedAvatarCard | Avatar card styling | ported `profile.avatarCard` | |
| usernameColor | Username colour preview | ported `profile.usernameColor` | off by default |
| displayNameGradientEnabled | Name gradient | skip | backend + donator |

## Home

| RoValra setting | What it does | ROXTRA | Notes |
|---|---|---|---|
| homeGreetingEnabled (+ custom) | Greeting | has `home.greeting` | |
| AccurateContinueEnabled (+ auto refresh) | Accurate Continue | ported (rewrite) `home.continueAccurate`, `home.continueRefresh` | on return to Home, once a minute |
| pinnedFriendsEnabled | Pin friends | has `home.pins` | |
| underratedGamesEnabled | Underrated games | skip | backend |
| friendsSecondRowEnabled | Second friends row | has `home.rows` | |
| HideAddFriendsButton | Hide Add Friends tile | ported `hide.addFriends` | |
| friendsCarouselRedesignEnabled | App-style friends carousel | partial (rewrite) `home.friendsArrows` | arrows over Roblox's own tiles; the row is not rebuilt |
| friendLabelsEnabled | Friend labels | has `friends.titles` | |
| friendUsernamesEnabled | Usernames on friend cards | has `home.usernames` | |
| robloxAdminBadgesEnabled | Admin badges | has `tags.staff` | |
| homeLayoutEnabled (+ button) | Home layout | has `home.customizeButton` | |
| currentlyPlayingSubplaceEnabled (+ home, profile) | Subplace a friend is in | has `home.subplace` | |

## Communities

| RoValra setting | ROXTRA | Notes |
|---|---|---|
| groupGamesEnabled | has `groups.hiddenGames` | |
| pendingRobuxEnabled | has `groups.configTools` (Revenue) | |
| antibotsEnabled | has `groups.memberCheck` | |
| QuickActionsEnabled | has `groups.listTools` (quick links) | |
| draggableGroupsEnabled | has `groups.folders` | |
| bulkLeaveGroupsEnabled | has `groups.bulkLeave` | |
| pendingGroupsTabEnabled | has `groups.pendingRequests` | |
| groupPlaceVisitsEnabled | has `groups.placeVisits` | |
| groupCreateDateEnabled | has `groups.createdDate` | |
| groupPendingFundsEnabled | has `groups.configTools` | |
| groupFundsPillEnabled | has `groups.fundsPill` | |

## Avatar

| RoValra setting | ROXTRA | Notes |
|---|---|---|
| forceR6Enabled (remove R6 warning) | has `avatar.r6NoWarn` (off) | answers only that dialog, only after your own click on the switch; does not flip 2D/3D to redraw |
| multiEquipEnabled | has `avatar.gridMulti` | |
| stickyAvatarEnabled | has `avatar.stickyPreview` | Roblox's own editor; does nothing when Roblox pins it itself |
| avatarFiltersEnabled / searchbarEnabled | has `avatar.gridSearch`, `avatar.gridFilters` | loaded items only; no "effects" filter (it needs every item's file) |
| advancedAvatarTabEnabled | has `avatar.advanced`, `avatar.quick` | |
| bodyColorsEnabled | has `avatar.bodyAdvanced` | |
| bodyCategoriesEnabled | missing | extra body categories in Roblox's menu; needs page-world hook |
| gameOutfitsEnabled | has `avatar.outfitPerGame` | |
| avatarRotatorEnabled | has `avatar.rotator` | |

## Transactions

| RoValra setting | ROXTRA | Notes |
|---|---|---|
| robuxFiatEstimatesEnabled (+ currency, mode, styling) | has `money.mode`, `money.currency`, `money.style` | bold, italic or plain |
| devexEstimateEnabled (+ payout method) | has `transactions.analytics` (DevEx value) | |
| totalspentEnabled / spendingEnabled | has `transactions.panel` | |
| revenueEnabled / totalearnedEnabled | has `transactions.analytics` | |
| pendingrobuxtrans | has `transactions.panel` (pending estimate) | |

## Trading

| RoValra setting | ROXTRA | Notes |
|---|---|---|
| tradeValuesEnabled (+ 7 display children) | has `trades.native`, `trades.rolimons`, `trades.level` | |
| tradePreviewEnabled | has `trades.preview` | |
| tradeFilterEnabled / tradeSearchEnabled | has `trades.filter` | |
| tradeCompletedDateEnabled | has `trades.completedDate` | |
| confirmTradeEnabled (trade protection) | has `trades.confirm` | a warning only; presses nothing |
| tradeProofEnabled | has `trades.proof` | from Roblox's record of the trade; its values are today's |
| tradeRiskEnabled | has `trades.risk` | |
| blockUserEnabled | has `trades.blockUser` | |
| sendTradeEnabled | ported `profile.sendTrade` | "Trade" beside the friend counts; opens Roblox's own trade page, no write |
| tradeRecentItemsEnabled | has `trades.recentItems` | |
| tradeQuickActionsEnabled | has `trades.quick` | links and the trade ID; no accept or decline |

## Roblox Plus

| RoValra setting | ROXTRA | Notes |
|---|---|---|
| reducePlusAds (+ remove all) | has `bar.hidePlus`, `hide.plusAds` | |
| PlusPrivateServerTooltipEnabled | ported `plus.psTooltip` | |
| currencyTransferEnabled / sendRobuxEnabled (+ app button) | has `plus.sendRobux` | off by default; not in the app menu |
| plusStatsEnabled | has `plus.stats` | |
| plusTransferLimitsEnabled | has `plus.transferLimits` | |
| plusReferralEnabled | skip | branding (RoValra referral) |

## Navigation

| RoValra setting | ROXTRA | Notes |
|---|---|---|
| privacyTogglesEnabled (+ 4 toggles, old icon) / qolTogglesEnabled | partial (rewrite) `home.privacy`, `bar.privacy` | two of the switches: who can join, who sees me online |
| accountSwitcherEnabled | has `accounts.enabled` | |
| rovalraStoreSidebarLinkEnabled | skip | branding |
| sidebarCollapseEnabled (+ hover) | has `bar.sidebarToggle`, `bar.sidebarTiny` | |
| friendsNavbarButtonEnabled / messagesNavbarButtonEnabled | ported (rewrite) `bar.friendsButton`, `bar.messagesButton` |  |
| hideFriendRequestCountEnabled | ported `hide.friendCount` | |
| hideMessageCountEnabled | ported `hide.messageCount` | |
| sidebarLayoutEnabled / topbarLayoutEnabled | has `layout.editor` | |
| voiceBanIndicatorEnabled | has `bar.voiceBan` | |
| moreRobuxDigitsEnabled (+ digits) | has `ui.robuxPrecision` | |
| ageKidsThemeEnabled / ageKidsTextEnabled (+ children) | ported (rewrite) `bar.ageTheme`, `bar.ageBadge`, `bar.ageBadgeText` | no switcher in the top bar |
| hideRoValraSettingsNavbarDropdown | has `settings.gearItem` | |
| betaProgramsEnabled (+ previous) | ported (rewrite) `bar.betaPrograms` | joining and leaving ask first |
| transactionsSidebarLinkEnabled | has `layout.editor` (custom links) | |
| quickSearchEnabled (+ user, game, friend, item) / searchHistoryEnabled | has `search.navSuggest`, `search.history` | |
| GroupFundsEnabled (+ navbar total, combined, ids) | has `bar.groupFunds`, `bar.groupFundsIds` | off by default; the combined total is in its panel |
| incidentTrackingEnabled | skip | backend (RoValra status); status.roblox.com could replace it later |
| removeDownloadButton | ported `hide.appButton` | |

## Miscellaneous

| RoValra setting | ROXTRA | Notes |
|---|---|---|
| browserNotificationsEnabled (+ trades, pinned friends) | has `notify.trades`, `notify.friends`, `notify.friendsPinned` | |
| updateChangelogHeaderEnabled | skip | branding |
| richRobloxLinksEnabled | has `ui.richLinks` | hover cards on them: `peek.enabled`, `peek.groups` |
| sidebarVerifiedBadgeEnabled | ported (rewrite) `ui.verifiedBadge` | own code; left menu only, the top bar has Roblox's own |
| disableThumbnailBackground / disableThumbnailProfileFrame | has `theme.noThumbBackground`, `theme.noProfileFrame` | from the next page on |
| deeplinkLaunchOverrideEnabled | skip | ROXTRA's launcher already chooses auth-ticket launch (`src/shared/launch.ts`) |
| ExplorerEnabled | has `item.assetTools` (Explorer) | |
| ServerdataEnabled / ServerdataLegacyEnabled | skip | sends data to RoValra's servers |
| playtimeEnabled | has `playtime.track` | |
| loginBannerEnabled | ported (rewrite) `ui.loginNotice` | own words |
| legacyThemeSwitcherEnabled | ported (rewrite) `account.themeSwitcher` | asks first |
| modernIconsEnabled | skip | RoValra icon art |
| cssfixesEnabled (+ 5 fixes) | partial `ui.siteFixes`, `theme.scrollbar` | not built: search box width, fixes for the old profile header, spacing for RoValra's own labels |
| eastereggslinksEnabled | skip | branding |
| useOldRovalraLogo | skip | branding |
| MemoryleakFixEnabled | missing | needs investigation of the leak it patches |
| firstAccountEnabled / trustedCreatorEnabled | ported (rewrite) `account.firstAccount`, `account.trustedCreator` |  |
| revertLogo (+ custom logo) | skip | changes Roblox client launch art |
| settingChangeNote | skip | RoValra settings UI |
| FunStuffEnabled (+ ban durations, reasons, appeals, captcha) | skip | informational text pages |

## Anti account tracking

| RoValra setting | ROXTRA | Notes |
|---|---|---|
| streamermode (+ settings page, hide Robux, reveal on click) | has `streamer` group | |
| bulkUnblockEnabled | has `account.bulkUnblock` | |
| spoofAsOffline / spoofAsStudio | ported (rewrite) `presence.offline`, `presence.studio` | off; asks once per account |

## Website customization

| RoValra setting | ROXTRA | Notes |
|---|---|---|
| CustomThemeBackgroundEnabled | has `theme.background` (+ Dim, Blur) | always covers the page; theme packs have their own slot |
| roblox2016ThemeEnabled | partial `retro.page2016`, `retro.*`, Classic 2012 pack | no 2016 art; light mode only |
| CustomThemeVariablesEnabled (+ Plus themes, saved) | has theme packs + Theme creator | |
| customRobloxBannerEnabled (+ 6 children) | has `theme.logo` | fitted by itself, so no position or zoom |
| cursorBuddyEnabled | skip | oneko art (not ROXTRA's to ship) |
| customScrollbarEnabled (+ 5 children) | has `theme.scrollbar` (+ Width, Radius, Thumb, Track) | |
| customFaviconEnabled | has `theme.favicon` | |
| Customfont (+ Google Fonts link) | has `theme.font`, `theme.googleFont` | |

## Play

| RoValra setting | ROXTRA | Notes |
|---|---|---|
| webclientinfo / webClientSidebarLinkEnabled | ported (rewrite) `bar.webClient` | the info is in the setting's words |
| serverLocationOverlayEnabled | skip | backend (location) |
| cloudPlayEnabled (+ sidebar link) | missing | depends on Roblox's cloud play rollout; unverified |

## Public developer

| RoValra setting | ROXTRA | Notes |
|---|---|---|
| exportSettings | has (options page export) | |
| EnableRobloxApiDocsv2 (+ sidebar link) | skip | backend (RoValra API docs) |
| serverControlsEnabled (+ restart, shutdown) | ported `games.serverControls` | |
| viewIdEnabled | has `items.bundleIds` | |
| copyIdEnabled / copyUniverseIdEnabled | has `ui.contextMenu` | |
| DownloadCreateEnabled (+ asset name) | has create.roblox.com Download (`createStore.ts`) | |
| AnimatedImageGifPreviewEnabled | has `item.animPreview` | plays on the page; no GIF or APNG download |
| FavoriteAssetEnabled | has `item.storeFavorite` (off) | asks first |
| DownloadVersionHistoryEnabled | has `item.placeVersions` | |
| offSaleCreatePageEnabled | has `item.offSalePage` | a card with the public details; Roblox's own page is not rebuilt |

## Developer (RoValra's own test switches)

All skip (dev): info, alwaysShowDeveloperSettings, overwriteRemoteSettingLocks, channelOverlayEnabled, forceGuidelinesPopup,
debugOverlayEnabled, alwaysShowAccountStandingTab, profileTestTabEnabled, EnablebannerTest, impersonateRobloxStaffSetting,
EarlyAccessProgram, fakePreviousBetaProgramEnabled, EnableVideoTest, privateApiDocsEnabled, onboardingShown,
simulate* (4), force* (4), import*Preview (2), rendererDeveloperToggles, forceFallbackAuth, profile3DRenderBypassCheck,
disablePrivateGameRedirection, localStorageUsage, verboseDebug, spoofAsGame (LARP). homePlaytimeEnabled: has `home.playtime`.
showUserAgeEnabled: has `profileExtras.extras` (age band).

## Ported in this pass (2026-12-20)

| ROXTRA setting | default | from RoValra | files |
|---|---|---|---|
| `profile.socialLinks` | on | features/profile/socialLinks.js | src/content/profileMore.ts, src/shared/profileMore.ts |
| `profile.followsYou` | on | features/profile/header/followsYou.js | same |
| `profile.idVerified` | on | features/profile/header/idVerificationBadge.js | same |
| `profile.communityRoles` | on | features/profile/grouprole.js | same |
| `games.altText` | on | features/games/thumbnails/altText.js | src/content/gameTools.ts, src/shared/gameTools.ts |
| `games.badgeQuota` | off | features/games/freeBadgeQuota.js | same |
| `games.serverControls` | off (acts on account) | features/games/serverControls.js | same |
| `hide.playInBrowser`, `hide.ignoreAll`, `hide.friendCount`, `hide.messageCount`, `hide.appButton`, `hide.addFriends` | off | hidePlayInBrowser, hideIgnoreAllRequests, hideFriendRequestCount, hideMessageCount, removeDownloadButton, hideAddFriendsButton | src/content/css/hide.css, src/content/global.ts |

Next candidates, most useful first: send trade button, trade protection, avatar download, thumbnail AI disclosure
removal, previous price, community filters on profiles, bulk badge removal (default OFF), events, trailer.
