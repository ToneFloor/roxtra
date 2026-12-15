# Missing features: RoGold 2.1.2 and RoValra vs Roxtra

Research only. Nothing built, nothing run against Roblox, no account calls. Written 2026-12-15 by the research agent.

## Method and evidence

- RoGold: pinned copy `D:\AI Programs\Roxtra-ref\rogold-2.1.2`. Settings were pulled with Grep -o / a regex pass over `src/main.js`, `src/main-1.js`, `src/main-2.js` and `src/main-deferred/*.js` (object form `"Name":{type,default,tier,beta,experimental,hidden,label,description,group}`). About 143 settings objects with labels were found, plus the dropdown, list and custom-button types. Tags: `[SRC main-1.js]`.
- RoValra: `D:\AI Programs\Roxtra-ref\RoValra\src\content\core\settings\settingConfig.js` (4,349 lines) parsed by script into key, label, default, experimental/beta/hidden, donatorTier. Line numbers are given as `settingConfig.js:N`.
- "Own server" checks: RoGold calls `www.rogold.live/api/...` (outfits, avatar, value/RAP data, banners, passport). RoValra calls `apis.rovalra.com` from `background.js`, `oauth.js`, `devexEstimate.js` (currency rates, line 703), `apiDocs.js`, `privateApiDocs.js`, and the settings module. Profile features (`profileViews.js`, `pronouns.js`, `profileNotes.js`, `status.js`, `trustedfriends.js`) most likely go through the same backend. Those are marked "probable", not verified.
- Nothing here is [RUN]. Every row is source-only. Roblox endpoint shapes are not verified.
- Roxtra's current list (hover peek, avatar inspector, server browser, item market/extras, trade tools, Rolimons, spending, friend tools, user tags, banned profiles, profile card, game extras, group tools, playtime, layout, themes, streamer mode, inventory/favorites, Roblox Plus prices) is excluded from the table.
- Excluded per the brief: anything named "40 method". Two RoValra entries about the 40% robux method (`fortyMethodIndicatorEnabled`, `SaveLotsRobuxEnabledv1`) are left out for that reason.
- Also left out as already covered by Roxtra or by the inventory: pinned friends, bulk unfriend, unfriend detector, friend request filters, friend categories, friends-played, game bookmarks, subplaces, bot data, hidden badges and badge sorting (likely covered by badge tools, not verified), trade risk, trade rules/auto-decline, recently viewed, price floor, bundles, owned since, transactions CSV, Rolimons, group created date and place visits, playtime tracker.

## Flags

- `beta` = RoGold `beta:!0` or RoValra `beta:` note. `exp` = `experimental`. `hidden` = `hidden:!0`. `paid:Ultimate` / `paid:Dev` = RoGold `tier:"ultimate"` / `tier:"developer"`. `donor3` = RoValra `donatorTier`.
- State-changing: yes means the feature writes to the owner's account or acts on it (join, unblock, leave, save, delete, privacy). Those ship default OFF with click-confirm, mock-tested only.

## Table (sorted roughly by estimated user value)

| # | Feature | Ext | Setting key (default) | Flag | What it does | Own server? | State-changing? | Src |
|---|---|---|---|---|---|---|---|---|
| 1 | Power Search: instant search results, quick actions, history | RG, RV | RG `Power Search` (on), `Power Search History` (on), `Power Search Shortcut` (dropdown); RV `quickSearchEnabled` (on), `searchHistoryEnabled` (on) | none | Search bar gives people, game, item and friend results plus quick actions; RG adds a single-key shortcut | No | No | [SRC main-1.js] [SRC settingConfig.js:2805-2850] |
| 2 | Quick Play button on game cards and pages | RG, RV | RG `Quick Play` (on); RV `QuickPlayEnable` (on), `privateservers` (on) | none | One click joins the best available server, private servers included on RV | No | Yes: joins a server | [SRC main-1.js] [SRC settingConfig.js:429-440] |
| 3 | Random Server button | RG | RG `Random Server Button` (on) | none | Joins a random public server of the game | No | Yes: joins a server | [SRC main-1.js] |
| 4 | Outfit Rotator: wears saved outfits in turn on a timer | RG, RV | RG `Outfit Rotator` (on); RV `avatarRotatorEnabled` (on) | none | Panel cycles your outfits while a Roblox tab is open | No (timer is local) | Yes: changes worn avatar | [SRC main-1.js] [SRC settingConfig.js:2085] |
| 5 | Multiple accessories and avatar-limit toggle | RG, RV | RG `Multiple Accessories` (on), `Enforce Roblox Avatar Limits` (on); RV `multiEquipEnabled` (on) | none | Try on more than 10 accessories or 5 layers; RG's toggle puts Roblox's limit back | No | Yes: edits worn items | [SRC main-1.js] [SRC settingConfig.js:2009] |
| 6 | Outfit per game: auto-wears an outfit on join | RV (RG variant: probable server) | RV `gameOutfitsEnabled` (on, "Outfits Per Experience"); RG `Outfit Per Game` (off) | none | Assign an outfit to a game; switches when you join | RV: no. RG: probable yes (its outfit store is rogold.live) | Yes | [SRC settingConfig.js:2073] [SRC main-1.js] |
| 7 | Avatar Auto Save: saves each change without pressing Save | RG | RG `Avatar Auto Save` (off) | none | Writes avatar changes immediately | No | Yes: writes avatar | [SRC main-1.js] |
| 8 | Trade Confirm Preview: both sides and values in accept/decline dialog | RG | RG `Trade Confirm Preview` (on) | none | Shows what each side gives, with values, before accept or decline | No if values come from Rolimons (Roxtra has it). RG values come from its backend | No (preview) | [SRC main-1.js] |
| 9 | Balance After Purchase in buy dialog | RG, RV | RG `Balance After Purchase` (on); RV `EnableRobuxAfterPurchase` (on) | none | Robux balance left after the purchase | No | No | [SRC main-1.js] [SRC settingConfig.js:220] |
| 10 | Paid-access Robux price on game cards | RG, RV | RG `Paid Access Price` (on); RV `PaidAccessPriceBadgeEnabled` (on) | none | Price badge on paid-access tiles | No | No | [SRC main-1.js] [SRC settingConfig.js:448] |
| 11 | View hidden / moderated catalog items | RG, RV | RG `View Hidden Items` (on); RV `hiddenCatalogEnabled` (on), `hiddenCatalogDetectionFallbackEnabled` (off) | none | Opens archived or hidden item pages instead of redirecting | No | No | [SRC main-1.js] [SRC settingConfig.js:173-189] |
| 12 | View private / restricted games | RG, RV | RG `View Restricted Games` (off, needs redesign); RV `privateGameViewerEnabled` (on), `privateGameDetectionFallbackEnabled` (off), `gamePassViewerEnabled` (on) | none | Renders game pages for banned or under-review games instead of a 404 | No | No | [SRC main-1.js] [SRC settingConfig.js:583-603] |
| 13 | Item Notifier: new items, restocks, price drops | RG | RG `Item Notifier` (off; polls every 10 min by default) | none | Watches UGC creators and limiteds; notifies on release, restock or drop | No (polls the public catalog; unverified) | No | [SRC main-1.js] |
| 14 | Preferred region Play button and local server search | RV | RV `playbuttonpreferredregionenabled` (on), `preferredRegionLocalSearchEnabled` (off), `robloxPreferredRegion` (AUTO), `preferredRegionUseRobloxLatencyv1` (off) | none | Play button joins your region; local search finds nearby servers | No | Yes: joins a server | [SRC settingConfig.js:376-409] |
| 15 | Event RSVP counts, separate events tab, event reminders | RG, RV | RG `Event RSVP Counts` (on), `Game Event Reminders` (off); RV `EnableImprovedEvents` (on), `eventsTabEnabled` (off) | none | Going counts per event; events tab; notice before a followed event | No (unverified) | No | [SRC main-1.js] [SRC settingConfig.js:505-519] |
| 16 | Accurate Continue and private games in Continue | RG, RV | RG `Accurate Continue` (on), `Private Games in Continue` (on); RV `AccurateContinueEnabled` (off), `accurateContinueAutoRefreshEnabled` (off) | none | Continue row sorted by last played; includes your private test games | No | No | [SRC main-1.js] [SRC settingConfig.js:1731-1748] |
| 17 | Friend Activity Log: friends' recent game and Studio sessions | RG | RG `Friend Activity Log` (on) | none | Stored locally; nothing uploaded | No | No | [SRC main-1.js] |
| 18 | Discover page redesign, Discovery Roulette, enhanced playlists | RG | RG `Discover Page Redesign` (on), `Discovery Roulette` (on), `Enhanced Playlists` (on), `Discover Page Simple Mode` (off) | none | Random-game banner, playlists and a simpler layout for discover | No (playlists are local) | No | [SRC main-1.js] |
| 19 | Creator Store: download buttons, GIF preview, favourite, version history | RV | RV `DownloadCreateEnabled` (on), `downloadUseAssetNameEnabled` (on), `AnimatedImageGifPreviewEnabled` (on), `FavoriteAssetEnabled` (on), `DownloadVersionHistoryEnabled` (on), `offSaleCreatePageEnabled` (on) | none | Download and preview helpers on create.roblox.com | No | Favourite: yes (adds asset to favourites) | [SRC settingConfig.js:3975-4021] |
| 20 | Developer products, store sale filter, in-game shop widgets | RV | RV `EnableDevProducts` (on), `storeSaleFilterEnabled` (on), `shopWidgetsEnabled` (on), `shopOffersEnabled` (on) | none | Lists dev products on the game store; sale filter; in-game shop and discounts | No | No | [SRC settingConfig.js:543-566] |
| 21 | Private server helpers: quick link copy, confirm invites, friends preview, save invite links | RG, RV | RG `Save private server invite links` (on), `Confirm private server invites` (on), `Private Server Friends Preview` (on), `Private server quick options` (list); RV `PrivateQuickLinkCopy` (on) | none | Card helpers for private server links | No | No | [SRC main-1.js] [SRC settingConfig.js:943] |
| 22 | Bulk Unblock | RG, RV | RG `Bulk Unblock` (on); RV `bulkUnblockEnabled` (off) | none | Multi-select unblock on the blocked list | No | Yes: unblocks users. Ship OFF | [SRC main-1.js] [SRC settingConfig.js:3260] |
| 23 | Block from trades and Block User | RG, RV | RG `Block From Trades` (on); RV `blockUserEnabled` (off) | none | Block button on trade cards | No | Yes: blocks a user. Ship OFF | [SRC main-1.js] [SRC settingConfig.js:2348] |
| 24 | Friend Online Notifications | RG | RG `Friend Online Notifications` (off) | paid:Ultimate in RG | Sound or toast when chosen friends come online | No (unverified; check it polls) | No | [SRC main-1.js] |
| 25 | Trade notifications and browser notifications | RG, RV | RG `Trade Notifications` (on); RV `tradeNotificationsEnabled` (on), `friendNotificationsEnabled` (on), `browserNotificationsEnabled` (off) | none | Notices for trade events and pinned-friend events | No | No | [SRC main-1.js] [SRC settingConfig.js:2918-2925] |
| 26 | Unpending Robux estimate | RG, RV | RG `Unpending Robux Estimate` (on); RV `pendingRobuxEnabled` (off) | exp (RV) | Robux expected to clear in the next 24h | No (unverified) | No | [SRC main-1.js] [SRC settingConfig.js:1896] |
| 27 | Robux balance precision and extra digits | RG, RV | RG `Robux Balance Precision` (dropdown); RV `moreRobuxDigitsEnabled` (on), `moreRobuxDigits` (1) | none | More digits on the top-bar balance | No | No | [SRC main-1.js] [SRC settingConfig.js:2659] |
| 28 | Community funds in navbar, funds pill, combined total | RV | RV `GroupFundsEnabled` (off), `GroupFundsNavbarTotalEnabled` (off), `groupFundsPillEnabled` (off), `GroupFundsIds` | none | Group funds shown in the top bar | No | No | [SRC settingConfig.js:1988-2000] [SRC settingConfig.js:2850-2880] |
| 29 | Community quick actions, draggable list, bulk leave | RV | RV `QuickActionsEnabled` (on), `draggableGroupsEnabled` (on), `bulkLeaveGroupsEnabled` (on) | none | Actions on the communities list; bulk leave | No | Yes: leaves groups. Ship OFF | [SRC settingConfig.js:1919-1941] |
| 30 | 3D item hover preview (assets and emotes) | RG, RV | RG `Asset Hover Preview` (on), `Emote Hover Preview` (on); RV `marketplace3DRenderEnabledV2` (on), `marketplace3DRenderHoverPreviewDisabled` (off), `marketplace3DPostProcessing` (off) | none | 3D preview on catalog hover. Heavy: RG bundles three.js (about 1.2 MB) | No (local renderer) | No | [SRC main-1.js] [SRC settingConfig.js:194-215] |
| 31 | Friends on Home: usernames, labels, second row, app-style carousel, hide add-friends | RG, RV | RG `Friend Usernames` (on); RV `friendUsernamesEnabled` (off), `friendLabelsEnabled` (off), `friendsSecondRowEnabled` (off), `friendsCarouselRedesignEnabled` (off), `HideAddFriendsButton` (off) | none | Friend card and Home layout options | No | No | [SRC main-1.js] [SRC settingConfig.js:1770-1815] |
| 32 | Profile social signals: mutual friends, follows you, friended from, played together | RV | RV `mutualFriendsEnabled` (on), `followsYouEnabled` (on), `showFriendedFromEnabled` (on), `lastPlayedTogetherEnabled` (off) | none | Extra signals on friend and profile cards | No (heavy calls; verify) | No | [SRC settingConfig.js:1229-1299] |
| 33 | Avatar page extras: search bar, sticky preview, filters, body colours, advanced tab, extra categories, R6 warning removal | RV | RV `searchbarEnabled` (on), `stickyAvatarEnabled` (on), `avatarFiltersEnabled` (on), `bodyColorsEnabled` (on), `advancedAvatarTabEnabled` (on), `bodyCategoriesEnabled` (on), `forceR6Enabled` (on) | none | Avatar editor helpers | No | No | [SRC settingConfig.js:2000-2085] |
| 34 | Messages page redesign (archive, read and unread) | RG | RG `Messages Page Redesign` (on) | beta | Replaces messages page with archive and read state | No | Yes: archive and mark read. Ask first | [SRC main-1.js] |
| 35 | Redeem page redesign | RG | RG `Redeem Page Redesign` (on) | beta | Redeems gift cards, codes and promos | No | Yes: redeems codes. Ask first | [SRC main-1.js] |
| 36 | Private server bulk removal and private server pinning | RV | RV `PrivateServerBulkEnabled` (on), `PinPrivateServersEnabled` (off), `PrivateServerGridEnabled` (off) | none | Bulk delete, pin and grid for private servers | No | Yes: deletes private servers. Ship OFF | [SRC settingConfig.js:829-839] [SRC settingConfig.js:1330] |
| 37 | Friends-allowed toggle on private servers | RV | RV `privateServerFriendsToggleEnabled` (on), `autoFriendsAllowedEnabled` (off) | none | Toggles who may join a private server | No | Yes: changes server settings | [SRC settingConfig.js:952-963] |
| 38 | Hidden private servers | RV | RV `HidePrivateServersEnabled` (off) | exp ("Has a few quality of life issues") | Hides private servers from the list | No | No | [SRC settingConfig.js:932] |
| 39 | Robux fiat and DevEx earnings estimate | RV | RV `robuxFiatEstimatesEnabled` (off, exp), `devexEstimateEnabled` (on), `robuxFiatDisplayCurrency` (USD) | exp (fiat) | Converts Robux to currency; DevEx estimate | YES: fetches apis.rovalra.com/v1/currency/rates [SRC devexEstimate.js:703] | No | [SRC settingConfig.js:2104-2165] |
| 40 | Remove Roblox Plus advertising | RV | RV `removeAllPlusAdds` (off), `reducePlusAds` (off) | none | Hides Plus ads and upsells | No | No | [SRC settingConfig.js:2390-2399] |
| 41 | Privacy quick toggles: online status, join, private server, inventory | RG, RV | RG `Online Visibility Quick Toggle` (off), `Join Privacy Quick Toggle` (off); RV `privacyTogglesEnabled` (on) with four sub-toggles (on) | none | Nav or home buttons that change who sees you | No | Yes: changes account privacy. Ship OFF | [SRC main-1.js] [SRC settingConfig.js:2481-2523] |
| 42 | Hide friend request and message counts | RV | RV `hideFriendRequestCountEnabled` (off), `hideMessageCountEnabled` (off) | none | Hides the badge counts in the nav bar | No | No | [SRC settingConfig.js:2604-2613] |
| 43 | Sidebar modes: tiny, hidden, pinned, collapsible, expand on hover | RG, RV | RG `Tiny Sidebar` (off), `Hide Sidebar` (off), `Pinned Sidebar` (off); RV `sidebarCollapseEnabled` (on), `sidebarExpandOnHover` (off) | none | Sidebar display modes. Overlaps Roxtra's layout editor (sidebar editor pending) | No | No | [SRC main-1.js] [SRC settingConfig.js:2567-2575] |
| 44 | Chat replacement, closed-chat style, chat size | RG | RG `RoGold Chat` (on), `Disable Chat` (off), `Chat Size` (dropdown), `Chat Closed Style` (dropdown) | none | Replaces Roblox chat widget. Large. Inventory row 9 marks it B | No | No | [SRC main-1.js] |
| 45 | Creator player count on profiles | RG | RG `Creator Player Count` (on) | none | Live players across a user's games | No | No | [SRC main-1.js] |
| 46 | ID verified and age-checked badges | RG, RV | RG `ID Verified Badge` (on), `Age Verified Badge` (on); RV `idVerificationBadgeEnabled` (on), `ageVerificationBadgeEnabled` (on) | none | Verified badges next to names | No | No | [SRC main-1.js] [SRC settingConfig.js:1339-1349] |
| 47 | Hidden user experiences on profile | RV | RV `userGamesEnabled` (on) | none | Shows hidden experiences on a profile | No | No | [SRC settingConfig.js:997] |
| 48 | Download avatar files | RV | RV `avatarDownloadEnabled` (off) | none | Downloads avatar assets | No | No | [SRC settingConfig.js:1006] |
| 49 | Experience trailer and auto play | RV | RV `EnableGameTrailer` (off), `Enableautoplay` (on) | none | Trailer on the game page | No | No | [SRC settingConfig.js:522-533] |
| 50 | Game update history | RV | RV `updateHistoryEnabled` (on) | beta ("lacks history data") | Update history on the game page | No | No | [SRC settingConfig.js:724] |
| 51 | Server location overlay, datacenter ID and server IP | RV | RV `serverLocationOverlayEnabled` (on), `EnableDatacenterandId` (off) | none | Location and datacenter on servers. May overlap server browser | No | No | [SRC settingConfig.js:923, 3839] |
| 52 | Subplace presence naming | RG | RG `Subplace Presence` (on) | none | Names the exact subplace a friend is in | No | No | [SRC main-1.js] |
| 53 | Community revenue redesign with charts and CSV | RG | RG `Community Revenue Redesign` (on) | beta | Group revenue charts, filters and CSV. Inventory row 2 lists it | No (unverified) | No | [SRC main-1.js] |
| 54 | Marketplace, Game Pass and Game Page redesigns | RG | RG `Marketplace Page Redesign` (on), `Game Pass Page Redesign` (on), `Game Page Redesign` (on) | beta (first two) | Full SPA replacements for these pages | No | Game Pass page buys: yes | [SRC main-1.js] |
| 55 | Event Tracker (directory of events, badges and progress) | RG | RG `Use the Event Tracker` (off); `Event Tracker Alerts` (on) | beta, paid:Ultimate | Event directory, panel on participating games, alerts | Probable yes (RG backend; inventory row B) | No | [SRC main-1.js] |
| 56 | UGC Tester at /ugc-tester | RG | RG `Classic Clothing Tester` (on; label "UGC Tester") | beta | Tries clothing, accessories, heads, body parts and emotes on a 3D avatar before publish | No (unverified) | No | [SRC main-1.js] |
| 57 | Developer Panel (/dev-panel portfolio dashboard) | RG | RG `Developer Panel` (on) | paid:Dev (Developer Edition) | Live stats, revenue and analytics across games. Inventory row 10 marks C | Probable yes (paid backend) | No | [SRC main-1.js] |
| 58 | Developer server controls: restart or shut down all servers | RV | RV `serverControlsEnabled` (on), `serverControlsRestartEnabled` (on), `serverControlsShutdownEnabled` (on) | none | Restarts or shuts down every server of an experience | No | YES, destructive. Ship OFF, click-confirm, mock only | [SRC settingConfig.js:3922-3939] |
| 59 | Roblox API docs and dev ID helpers | RV | RV `EnableRobloxApiDocsv2` (on), `apiDocsSidebarLinkEnabled` (off), `viewIdEnabled` (off), `copyUniverseIdEnabled` (off) | none | Docs and ID copy helpers | Docs: YES (apis.rovalra.com) [SRC apiDocs.js:9]. IDs: no | No | [SRC settingConfig.js:3900-3967] |
| 60 | Cosmetic theme extras: cursor buddy, custom scrollbar, favicon, font, background image | RV | RV `cursorBuddyEnabled` (off), `customScrollbarEnabled` (off), `customFaviconEnabled` (off), `Customfont` (off), `CustomThemeBackgroundEnabled` (off) | none | Site cosmetics on top of Roxtra themes | No | No | [SRC settingConfig.js:3695-3813] |
| 61 | 2016 Roblox theme | RV | RV `roblox2016ThemeEnabled` (off) | exp ("May have bugs") | 2016 look | No | No | [SRC settingConfig.js:3541] |
| 62 | Interface animations | RG | RG `InterfaceAnimations` (off) | exp | Animates navbar, page moves and menus | No | No | [SRC main-1.js] |
| 63 | Voice ban indicator | RG, RV | RG `Voice Ban Indicator` (on); RV `voiceBanIndicatorEnabled` (on) | none | Voice ban status under your name | No | No | [SRC main-1.js] [SRC settingConfig.js:2635] |
| 64 | Hidden community experiences | RV | RV `groupGamesEnabled` (on) | none | Shows a community's hidden experiences | No | No | [SRC settingConfig.js:1889] |
| 65 | Anti-bot members in communities | RV | RV `antibotsEnabled` (on) | exp ("Takes ages", rate limits) | Flags bot members | No | Uncertain: may act on members. Review first | [SRC settingConfig.js:1906] |
| 66 | Underrated games row on Home | RV | RV `underratedGamesEnabled` (on) | none | Home row of lesser-seen games | Unverified | No | [SRC settingConfig.js:1761] |
| 67 | Cloud Play link | RV | RV `cloudPlayEnabled` (off), `cloudPlaySidebarLinkEnabled` (on) | exp ("unfinished") | Cloud play entry | No | No | [SRC settingConfig.js:3856] |
| 68 | Live stats refresh on game page | RG | RG `Live Update` (on) | none | Refreshes active, favourites and visits. Polling: keep off or throttle per brief | No | No | [SRC main-1.js] |
| 69 | Quick Edit on developer games | RG | RG `Quick Edit` (on) | none | Edit button on your games | No | No | [SRC main-1.js] |
| 70 | Daily rewards popup | RG | RG `Daily Rewards Popup` (off), `Show Daily Rewards Until Claimed` (on) | none | Opens the rewards modal when unclaimed. Check it does not auto-claim | No | No (opening only, verify) | [SRC main-1.js] |
| 71 | Instant Joiner: joins a user's game the moment it appears | RV | RV `userSniperEnabled` (off) | none | Automated joining | No | Yes: joins servers. Ship OFF, dry-run | [SRC settingConfig.js:1138] |
| 72 | Presence Spoof (incl. Studio at Place) | RG | RG `Presence Spoof` (off) | exp (Studio at Place) | Overrides the presence Roblox reports, browser only | No | Unclear: changes presence. Risky, leave out | [SRC main-1.js] |
| 73 | Avatar Anti-Tracking | RG | RG `Avatar Anti-Tracking` (off) | none | Nudges the headshot thumbnail to defeat server snipers | No | Uncertain: alters thumbnail. Review first | [SRC main-1.js] |
| 74 | Profile notes and backup | RV | RV `profileNotesEnabled` (on), `profileNotesBackup` | none | Private notes on profiles | Unverified (likely local) | No | [SRC settingConfig.js:1034-1046] |
| 75 | Profile views and pronouns | RV | RV `profileViewsEnabled` (on), `profilePronouns` (null) | none | View counter and pronouns | Probable yes (profileViews.js, pronouns.js) | No | [SRC settingConfig.js:1015-1066] |
| 76 | Status bubble and status images | RV | RV `statusBubbleEnabled` (on), `statusImagesEnabled` (on) | donor3 (images) | Status on profiles and friends; images stored on RoValra DB | YES [SRC settingConfig.js:1364] | Yes: posts status. Donor-gated, do not port | [SRC settingConfig.js:1358-1386] |
| 77 | Trusted friends: send, accept, remove trusted requests | RG, RV | RG `Trusted Friend Actions` (on); RV `trustedConnectionsEnabledv3` (on) | none | Trusted-friend actions in the profile menu | Unverified (RV endpoints under /v1/users/...; check base URL in trustedfriends.js) | Yes | [SRC main-1.js] [SRC settingConfig.js:1200] |
| 78 | Profile social links | RV | RV `socialLinksEnabled` (off) | none | Social links on profile | Probable yes | No | [SRC settingConfig.js:1087] |
| 79 | Event tracker alerts and public playtime (donor) | RG, RV | RG `Event Tracker Alerts` (on, paid:Ultimate); RV `profilePlaytimePublic` | paid / donor3 | Playtime public is donor-gated | Probable yes | No | [SRC main-1.js] [SRC settingConfig.js:1123] |
| 80 | Date format | RG | RG `Date Format` (dropdown) | none | Site-wide date format | No | No | [SRC main-1.js] |
| 81 | Home greeting and custom greeting | RV | RV `homeGreetingEnabled` (off), `homeGreetingCustomEnabled` (off) | none | Greeting text on Home | No | No | [SRC settingConfig.js:1699-1716] |

Excluded on purpose:
- Backend-only RoGold features (inventory row C): Next Milestone, RoGold levels and XP, Weekly Recap (Ultimate), reviews, themes gallery, event calendar sync, value database, account and subscription UI.
- Donor-gated RoValra items: profile gradient (donor2), display name gradient, avatar borders and frames (donor3), status images (donor3).
- Hidden or dev-only RoValra toggles, not for users: `alwaysShowDeveloperSettings`, `debugOverlayEnabled`, `channelOverlayEnabled`, `verboseDebug`, `simulate*` error toggles, `forceReviewPopup`, `forceRegionDonationPopup`, `forceFeatureStatusPrompt`, `EarlyAccessProgram`, `EnableVideoTest`, `EnablebannerTest`, `impersonateRobloxStaffSetting` (impersonation, never port), `spoofAsGame` "LARP MODE" (spoofs game presence), `sendRobuxEnabled` and `currencyTransferEnabled` (hidden, default ON, moves Robux: never default on).
- `accountSwitcherEnabled` (RV, off): switches accounts. Security-sensitive. Only with a written review.
- `Block User` and `Send Trade` (RV, off): listed in rows 23 and above only for blocking. Send Trade is not in the table and should not be built without review.

## Top 25 shortlist: no own server needed

Ordered by estimated value. All are read-only or local unless noted. Verify each live before building (no logged-in browser; mocks only, per brief).

1. Power Search, with history and quick actions (row 1, RG + RV)
2. Balance After Purchase (row 9)
3. Paid-access price on game cards (row 10)
4. View hidden / moderated catalog items (row 11)
5. View private / restricted games (row 12)
6. Trade Confirm Preview with values (row 8, use Roxtra's Rolimons values)
7. Random Server button (row 3, joins a server: label it)
8. Outfit Rotator (row 4, changes worn avatar: label it)
9. Multiple accessories and avatar-limit toggle (row 5)
10. Outfit per game, RoValra variant only (row 6)
11. Item Notifier, once polling is checked (row 13)
12. Preferred region Play button and local search (row 14)
13. Event RSVP counts, events tab, reminders (row 15)
14. Accurate Continue and private games in Continue (row 16)
15. Friend Activity Log, local only (row 17)
16. Discover page redesign with roulette and playlists (row 18)
17. Creator Store download and GIF preview helpers (row 19, no favourite button)
18. Developer products and store sale filter (row 20)
19. Private server quick link copy, confirm invites, friends preview (row 21)
20. 3D item hover preview, lazy-loaded only (row 30)
21. Friends on Home: usernames and labels (row 31)
22. Profile social signals, mutual friends and follows-you (row 32, check call cost)
23. Avatar page extras: search, filters, sticky preview (row 33)
24. Trade notifications (row 25)
25. Sidebar display modes, tiny and hide (row 43, overlaps layout editor)

State-changing rows left out of the shortlist: Quick Play, Random Server, Outfit Rotator, Avatar Auto Save, Bulk Unblock, Block From Trades, Bulk Leave, Privacy toggles, Redeem, Messages archive, Server controls, Private server bulk removal. Build only behind OFF defaults, click-confirm, and mock tests.

## Open items

- Confirm RG Item Notifier and Friend Online Notifications do not call rogold.live (needs a grep of their chunk files).
- Confirm trustedfriends.js base URL (RoValra backend or Roblox).
- Confirm whether RG Daily Rewards popup claims automatically.
- Live checks are still needed on the owner's account for any read-only endpoint, using public or GET-only calls. Nothing was called for this report.
