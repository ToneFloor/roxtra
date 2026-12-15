# RoValra feature inventory (research, read-only)

Source: `D:\AI Programs\Roxtra-ref\RoValra` (GPL-3.0). Paths below are relative to `src/`. Line counts from `wc -l`.
Roxtra's feature list is taken from the brief; "Roxtra equivalent" is only a rough match.

## Legend

- **DEPENDS-ON-ROVALRA-API**: the file calls `isRovalraApi: true` (requests routed to `apis.rovalra.com`, see `background/background.js` ~L482) or links/fetches from `*.rovalra.com`. Cannot be reused as-is; needs a Roblox-direct replacement or to be dropped.
- **UNVERIFIED-GATE**: the file imports the RoValra API gate (`rovalraApiAccess`) or a RoValra-only helper, but no direct `isRovalraApi: true` call was found. Check before reuse.
- **no**: uses Roblox endpoints via `callRobloxApi` only (no RoValra reference found).
- **asset-only**: only image/font/link URLs on rovalra.com (reusable with the assets swapped out).
- Descriptions are inferred from file names and exported behavior. They were not read line by line; verify before copying behavior.

Roxtra today: hover player peek, profile Avatar Inspector, server browser, item market insights, trade insights + history + dry-run auto-decline, transactions/Spending panel with CSV, friend tools, banned-user profile mock, layout/sidebar editor + retro toggles, themes.

## 1. Trading

| Feature | What it does | Main source file(s) | Lines | RoValra dep | Roxtra equivalent |
|---|---|---|---|---|---|
| Trade search | Filters/searches the trades list | features/trading/tradeSearch.js | 306 | no | partial (trade insights) |
| Trade filter | Filter controls on the trades page | features/trading/tradefilter.js | 210 | no | partial |
| Trade preview | Shows item values/preview on trade rows | features/trading/tradePreview.js | 249 | no | partial |
| Quick actions | Buttons on trade rows (decline, etc.) | features/trading/tradeQuickActions.js | 290 | no (acts on account) | yes (dry-run auto-decline) |
| Item values | Shows RAP/value per item in trades | features/trading/itemValues.js | 976 | via core/trade/itemHandler.js | partial (item market insights) |
| Trade completed date | Adds completed date to trade history | features/trading/tradeCompletedDate.js | 427 | no | yes (trade history) |
| Recent trade items | Lists items seen in recent trades | features/trading/recentTradeItems.js | 268 | no | no |
| Confirm trade | Confirm step with extra info before accepting | features/trading/confirmtrade.js | 703 | no (state-changing) | no |
| Send trade | Quick send-trade entry point | features/trading/sendTrade.js | 51 | no (state-changing) | no |
| Trade proof | Proof/evidence view for a trade | features/trading/tradeProof.js | 102 | no | no |
| Block user from trade | Block action in trade context | features/trading/blockUser.js | 151 | UNVERIFIED-GATE | no (state-changing; keep OFF) |
| Trade item handler | Loads item data for trade pages | core/trade/itemHandler.js | 313 | DEPENDS-ON-ROVALRA-API | partial |
| Risk calculator | Scores trade risk from item data | core/trade/riskCalculator.js | 444 | no | no |
| Trade details handler | Parses trade detail DOM/data | core/trade/tradeDetailsHandler.js | 241 | no | partial |
| Trade pills | Pill UI on trade cards | core/trade/ui/tradePills.js | 103 | no | no |

## 2. Inventory / items / catalog

| Feature | What it does | Main source file(s) | Lines | RoValra dep | Roxtra equivalent |
|---|---|---|---|---|---|
| Owned item price | Shows price of owned copies | features/catalog/ownedItemPrice.js | 208 | no | yes (item market insights) |
| Owned since | Date you first owned an item | features/catalog/ownedSince.js | 133 | no | no |
| Last equipped | When an item was last equipped | features/catalog/lastEquipped.js | 107 | no | no |
| Friend ownership | Which friends own an item | features/catalog/friendOwnership.js | 336 | UNVERIFIED-GATE | no |
| Price floor | Floor/resale price display | features/catalog/pricefloor.js | 149 | no | partial |
| Item trading helper | Trading info on item pages | features/catalog/ItemTrading.js | 292 | no | partial |
| Recently viewed items | Tracks/shows recently viewed items | features/catalog/recentlyViewed.js | 282 | no | no |
| Hidden catalog | Hides/unhides catalog items | features/catalog/hiddenCatalog.js | 655 | no | no |
| Improved attributes | Better attribute display on items | features/catalog/improvedAttributes.js | 314 | no | no |
| Better graphs | Price history graph upgrades | features/catalog/betterGraphs.js | 514 | UNVERIFIED-GATE | yes (item market insights) |
| 40-method indicator | Flags items with the "40 method" resale pattern | features/catalog/40method.js + fortyMethodIndicator.js | 2945 + 241 | UNVERIFIED-GATE (5 gate refs) | no |
| 40-method indicator UI | Badge for the above | features/catalog/fortyMethodIndicator.js | 241 | no | no |
| Explorer (catalog 3D tree) | Studio-style explorer for accessory/avatar item models | features/catalog/explorer.js | 5135 | no | no |
| Explorer accessory preview | 3D accessory preview inside explorer | features/catalog/explorerAccessoryPreview.js | 454 | no | no |
| Item renderer | Renders item thumbnails/3D | features/catalog/ItemRender.ts | 1871 | no | no |
| Dependencies viewer | Shows an item's asset dependencies | features/catalog/depenencies.js | 334 | no | no |
| Hero units | Hero/featured unit display | features/catalog/heroUnits.js | 186 | UNVERIFIED-GATE | no |
| Purchase prompt | Extra info in the buy prompt | features/catalog/purchasePrompt.js | 77 | no | no |
| Item ownership/price core | Owned copies and price lookup helpers | core/catalog/ownedCopies.js, core/catalog/itemPrice.js | small | no | yes (market insights) |
| Serial / owned-copies UI | Serial-number and owned-copies list in item UI | core/ui/items/items.js, ownedCopiesList.js, serials.js | 654 + 38 + 19 | items.js UNVERIFIED-GATE | no |
| Inventory UI helper | Inventory page helper | core/ui/inventory.js | 107 | no | no |
| Previous price | Shows previous resale price | features/sitewide/PreviousPrice.js | 484 | UNVERIFIED-GATE | partial |

## 3. Games / servers / places

| Feature | What it does | Main source file(s) | Lines | RoValra dep | Roxtra equivalent |
|---|---|---|---|---|---|
| Server list (game page) | Enhanced server list: filters, region, uptime, version | features/games/serverlist/serverlist.js | 1689 | UNVERIFIED-GATE (6 refs) | yes (server browser) |
| Recent servers | Lists recently joined servers | features/games/serverlist/recentservers.js | 591 | no | partial |
| Server filters (region, uptime, version, API status) | Filter modules for server list | core/games/servers/filters/*.js | ~300 total | regionfilters, uptimefilters, versionfilters = DEPENDS-ON-ROVALRA-API | yes (server browser) |
| Server details | Per-server info (players, region, ping) | core/games/servers/serverdetails.js | 1385 | UNVERIFIED-GATE | yes |
| Server stats | Server statistics display | core/games/servers/serverstats.js | ~ | DEPENDS-ON-ROVALRA-API | partial |
| Server listener | Watches server list changes | features/games/serverlistener.js | 419 | DEPENDS-ON-ROVALRA-API | partial |
| Region finder (closest server) | Picks nearest server region | core/regionFinder/ClosestServer.js | 555 | DEPENDS-ON-ROVALRA-API | no |
| Preferred region | Remembers region preference | core/preferredregion.js | small | DEPENDS-ON-ROVALRA-API? (via core/regions.js) | no |
| Region play button | Play button that joins a chosen region | features/games/RegionPlayButton.js | 306 | no | no |
| Quickplay | One-click play from the games list | features/games/quickplay.js | 1519 | no | no |
| Join dialog | Shows server info before join | core/games/joinDialog/joinDialog.js, joinInfo.js, serverInfoList.js | small | UNVERIFIED-GATE | no |
| Private server tools | Private server list/privacy/pins | features/games/privateserver.js | 989 | no | no |
| Private games viewer | Lists private games | features/games/privateGames.js | 2625 | DEPENDS-ON-ROVALRA-API | no |
| Hide private servers | Hides private servers in list | features/games/hidePrivateServers.js | 161 | no | no |
| Pin private servers | Pins chosen private servers | features/games/pinPrivateServers.js | 700 | no | no |
| Game bookmarks | Bookmark games (sync via background) | features/games/gameBookmarks.js (+ background/gameBookmarks.js) | 552 | no | no |
| Game store sale filter | Filter for sales in store tab | features/games/storeSaleFilter.js | 143 | no | no |
| Game pass viewer | Shows game passes on a game page | features/games/gamePassViewer.js | 253 | UNVERIFIED-GATE | no |
| Developer products section | Dev products on game page | features/games/DeveloperProductsSection.js | 497 | UNVERIFIED-GATE | no |
| Game tab: Shop | Shop tab on game page | features/games/tab/Shop.js | 820 | UNVERIFIED-GATE | no |
| Game tab: Dev products | Dev products tab | features/games/tab/DevProducts.js | 578 | UNVERIFIED-GATE | no |
| Game tab: Subplaces | Subplace list | features/games/tab/Subplaces.js | 708 | no | no |
| Game tab: Update history | Version history tab | features/games/tab/updateHistory.js | 227 | DEPENDS-ON-ROVALRA-API | no |
| Game tab: spent per game | Total spent per game | features/games/tab/totalSpentGames.js | 94 | no | yes (Spending) |
| About: bot detector | Flags likely bot games | features/games/about/botDetector.js | 367 | no | no |
| About: AI disclosure | AI-usage disclosure on game page | features/games/about/aiDisclosure.js | 245 | DEPENDS-ON-ROVALRA-API | no |
| About: events | Game events on about page | features/games/about/events.js | 796 | UNVERIFIED-GATE | no |
| Badge ownership / sort / date / layout | Badge tab helpers | features/games/badgeOwnership.js, badgeSort.js, badgeEarnedDate.js, badgeLayoutToggle.js | 159 / 194 / 116 / 623 | no | retro toggles partial |
| Hidden badges | Hides badges on profile/game | features/games/hiddenBadges.js | 678 | DEPENDS-ON-ROVALRA-API | no |
| Friends played | Shows friends who played a game | features/games/friendsPlayed.js | 220 | no | friend tools partial |
| Game stat timestamps | Timestamps on game stats | features/games/gameStatTimestamps.js | 79 | no | no |
| Free badge quota | Quota helper for free badges | features/games/freeBadgeQuota.js | 79 | no | no |
| Quick outfits (game action) | Outfit switch from game page | features/games/actions/quickOutfits.js | 467 | no | no |
| Cloud play | Cloud-play overlay/launch | features/play/cloudPlay.js | 641 | DEPENDS-ON-ROVALRA-API | no |
| Server location overlay | Region overlay on play | features/play/serverLocationOverlay.js | 304 | no | no |
| Channel overlay | Channel overlay in play | features/play/channelOverlay.js | 199 | no | no |
| Game launch: what am I joining | Info before joining | features/games/gameLaunch/whatAmIJoining.js | 108 | no | no |
| Home: underrated games | Carousel of underrated games | features/home/underratedGames.js | 478 | DEPENDS-ON-ROVALRA-API | no |
| Home: accurate continue | Corrects "continue" tile data | features/home/accurateContinue.js | 753 | UNVERIFIED-GATE | no |
| Home: playtime | Playtime shown on home | features/home/playtime.js | 291 | DEPENDS-ON-ROVALRA-API | no |

## 4. Profiles / friends

| Feature | What it does | Main source file(s) | Lines | RoValra dep | Roxtra equivalent |
|---|---|---|---|---|---|
| Profile render core | Builds RoValra header/extras on profile | features/profile/header/ProfileRender.js | 1517 | no | yes (Avatar Inspector, partial) |
| RoValra badges | Shows RoValra badges on profile | features/profile/header/RoValraBadges.js | 860 | no (badge data from elsewhere) | no |
| Profile status | Status line on profile | features/profile/header/status.js | 789 | no | no |
| RAP on profile | Shows RAP | features/profile/header/rap.js | 492 | no | partial (market insights) |
| Creator stats | Creator stats on profile | features/profile/header/creatorStats.js | 612 | no | no |
| Currently playing subplace | Shows current subplace | features/profile/header/currentlyPlayingSubplace.js | 1899 | no | no |
| Profile notes | Private notes on users | features/profile/header/profileNotes.js | 401 | no | no |
| Instant joiner | Join a friend's game from profile | features/profile/header/instantjoiner.js | 375 | no | no |
| Display name gradient | Gradient on display name | features/profile/header/displayNameGradient.js | 606 | no | themes partial |
| Username color | Colored username | features/profile/header/usernameColor.js | 64 | no | themes partial |
| Profile views / last played / age & ID verification badges | Header extras | features/profile/header/profileViews.js, lastplayed.js, ageVerificationBadge.js, idVerificationBadge.js | 124 / 165 / 187 / 172 | idVerificationBadge = DEPENDS-ON-ROVALRA-API | no |
| Banned users (profile) | Banned-user profile handling | features/profile/bannedusers.js | 1091 | DEPENDS-ON-ROVALRA-API (4 refs) | yes (banned-user profile mock) |
| Hidden games on profile | Shows/hides games on profile | features/profile/hiddengames.js | 789 | no | no |
| Profile playtime | Playtime on profile | features/profile/playtime.js | 625 | DEPENDS-ON-ROVALRA-API | no |
| Profile private server | Private server on profile | features/profile/privateserver.js | 668 | no | no |
| Trusted friends | Trusted-friends list | features/profile/trustedfriends.js | 326 | UNVERIFIED-GATE | friend tools partial |
| Social links | Social links on profile | features/profile/socialLinks.js | 133 | no | no |
| Profile description handler | Rich description rendering | core/profile/descriptionhandler.js | small | UNVERIFIED-GATE | no |
| Hover user card | Tooltip/card for user hover | core/ui/profile/userCard.js, userCardTooltip.js | small | UNVERIFIED-GATE | yes (hover player peek) |
| Friends: mutual friends | Mutual friends pill | features/profile/friends/mutualFriends.js | 408 | no | yes (friend tools) |
| Friends since | Friendship start date | features/profile/friends/friendsSince.js | 423 | no | partial |
| Unfriend tools | Bulk/selective unfriend | features/profile/friends/unfriend.js | 692 | no (state-changing; keep OFF) | partial (friend tools) |
| Unfriend detector | Detects who unfriended you | features/profile/friends/unfriendDetector.js | 309 | no | no |
| Friend request filters | Filters on friend requests | features/profile/friends/friendRequestFilters.js | 1133 | DEPENDS-ON-ROVALRA-API | friend tools partial |
| Friend request cards | Card layout for requests | features/profile/friends/friendRequestCards.js | 141 | no | no |
| Friend labels (friends page) | Labels on friends list | features/profile/friends/friendLabelsFriendsPage.js | 114 | no | no |
| Hide "ignore all" requests | Hides ignore-all button | features/profile/friends/hideIgnoreAllRequests.js | 35 | no | no |
| Friend labels (home) | Labels/groups on friend dropdown | features/home/friendLabels.js + friendLabelUI.js + friendLabelStore.js | 766 + 312 + 199 | no | no |
| Friends carousel redesign | Redesigned friends carousel on home | features/home/friendsCarouselRedesign.js | 576 | no | no |
| Hide add-friends button | Hides button | features/home/hideAddFriendsButton.js | 112 | no | no |
| Pinned friends | Pin friends to top of list | features/sitewide/pinnedFriends.js | 246 | no | friend tools partial |
| Friend usernames | Shows usernames next to display names | features/sitewide/friendUsernames.js | 247 | no | no |
| Hide friend request count | Hides request badge | features/sitewide/hideFriendRequestCount.js | 39 | no | no |
| Friends nav link | Nav link tweak | features/navigation/friendsNav.js | 42 | no | no |

## 5. Groups

| Feature | What it does | Main source file(s) | Lines | RoValra dep | Roxtra equivalent |
|---|---|---|---|---|---|
| Anti-bots | Detects/hides bot-like group members | features/groups/Antibots.js | 1352 | no | no |
| Bulk leave groups | Leave many groups at once | features/groups/bulkLeave.js | 626 | no (state-changing) | no |
| Group create date | Shows group creation date | features/groups/createDate.js | 78 | no | no |
| Draggable groups | Reorder groups list | features/groups/draggableGroups.js | 373 | no | no |
| Group funds pill | Funds shown as pill | features/groups/groupFundsPill.js | 100 | no | no |
| Group pending funds | Pending funds for group | features/groups/groupPendingFunds.js | 111 | UNVERIFIED-GATE | no |
| Hidden group games | Hides group games | features/groups/hiddenGroupGames.js | 599 | no | no |
| Pending groups tab | Lists pending group join requests | features/groups/pendingGroupsTab.js | 284 | no | no |
| Pending Robux | Pending Robux for group | features/groups/pendingRobux.js | 347 | no | no |
| Place visits | Visit counts per group place | features/groups/placevisits.js | 71 | no | no |
| Group filters (profile) | Filters groups on profile | features/profile/groupFilters.js | 438 | UNVERIFIED-GATE | no |
| Group role | Shows group role | features/profile/grouprole.js | 173 | no | no |
| Group funds nav | Funds in nav | features/navigation/groupfunds.js | 1023 | UNVERIFIED-GATE | partial (transactions) |

## 6. Avatar / outfits / cosmetics

| Feature | What it does | Main source file(s) | Lines | RoValra dep | Roxtra equivalent |
|---|---|---|---|---|---|
| Advanced avatar tab | Advanced avatar editing tools | features/avatar/advancedTab.js | 1682 | no | partial (Avatar Inspector) |
| Avatar asset filters | Filters for avatar item list | features/avatar/filters.js | 1165 | no | no |
| Game outfits | Outfits per game | features/avatar/gameOutfits.js | 682 | no | no |
| Avatar rotator | Rotates avatar preview | features/avatar/avatarRotator.js | 491 | no | partial |
| Body colors | Body color editing | features/avatar/bodyColors.js | 286 | no | no |
| Body categories | Category tabs | features/avatar/bodyCategories.js | 23 | no | no |
| Multi-equip | Equip multiple items | features/avatar/multiEquip.js | 39 | no | no |
| R6 warning | Warns R6 users | features/avatar/R6Warning.js | 111 | no | no |
| Advanced preview (3D) | 3D preview of avatar | features/avatar/advanced/preview.ts + assetLogic.js | 523 + 217 | no | partial |
| Outfits (profile) | Outfit list on profile | features/profile/outfits.js | 970 | UNVERIFIED-GATE | no |
| Categorize wearing | Groups worn items by category | features/profile/categorizeWearing.js | 1010 | no | no |
| Avatar border | Border/frame on avatar card | features/profile/avatarBorder.js | 457 | no | themes partial |
| Profile frame | Frame around profile picture | features/profile/profileFrame.js | 418 | no | no |
| Showcase | Showcase of items on profile | features/profile/showcase.js | 896 | no | no |
| Profile customization | Profile background/theme editor | features/profile/profileCustomization.js | 1139 | DEPENDS-ON-ROVALRA-API | themes partial |
| Profile badges bulk remover | Remove badges in bulk | features/profile/badges/bulkRemover.js | 274 | no (state-changing) | no |
| Avatar download | Download avatar files | features/profile/header/avatarDownload.js | 194 | no | no |
| Borders / frames configs | Data for borders and frames | core/configs/borders.js, core/configs/frames.js | small | DEPENDS-ON-ROVALRA-API (isRovalraApi:true) | no |

## 7. Themes / customization

| Feature | What it does | Main source file(s) | Lines | RoValra dep | Roxtra equivalent |
|---|---|---|---|---|---|
| Theme variables | Applies CSS theme variables | features/sitewide/themeVariables.js + core/themeVariables.js | 241 | no | yes (themes) |
| Theme variables editor | Editor UI for theme variables | features/sitewide/themeVariablesEditor.js | 775 | no | yes (themes) |
| Custom font | Custom font loader | features/sitewide/customFont.js | 109 | no | no |
| Cyrillic font | Font fix for Cyrillic | features/sitewide/cyrillicFont.js | 46 | no | no |
| Custom favicon | Changes favicon | features/sitewide/customFavicon.js | 215 | no | no |
| Custom Roblox banner | Custom banner image | features/sitewide/customRobloxBanner.js | 594 | no | no |
| Custom scrollbar | Scrollbar style | features/sitewide/customScrollbar.js | 63 | no | no |
| Background image | Page background image | features/sitewide/backgroundImage.js + core/backgroundImage.js | 156 | no | themes partial |
| Cursor buddy | Cursor follower | features/sitewide/cursorBuddy.js | 191 | no | no |
| Oneko | Cat-follows-cursor easter egg | features/sitewide/oneko.js | 372 | no | no |
| 2016 theme | Retro Roblox 2016 look | features/sitewide/roblox2016Theme.js | 306 | no | yes (retro toggles) |
| 2016 game cards | Retro game cards | features/sitewide/roblox2016GameCards.js | 208 | no | yes (retro toggles) |
| Free Plus themes | Theme presets | features/sitewide/freeRobloxPlusThemes.js | 252 | UNVERIFIED-GATE | yes (themes) |
| Kids theme | Kids theme | features/sitewide/kidsTheme.js + kidsThemeText.js | 130 + 245 | no | no |
| Modern icons | Icon style | features/sitewide/modernIcons.js | 86 | no | no |
| CSS fixes | Misc CSS fixes | features/sitewide/cssfixes.js | 429 | no | no |
| Topbar layout | Top bar editor/layout | features/sitewide/topbarLayout.js | 1121 | no | yes (layout editor) |
| Sidebar layout | Sidebar editor | features/sitewide/sidebarLayout.js | 506 | no | yes (sidebar editor) |
| Sidebar collapse | Collapsible sidebar | features/sitewide/sidebarCollapse.js | 555 | no | yes (layout) |
| Home layout | Home page layout editor | features/home/homeLayout.js | 1090 | no | yes (layout editor) |
| Home greeting | Custom greeting | features/home/homeGreeting.js | 310 | no | no |
| Custom theme editor (home) | Home theme editor | features/home/customThemeEditor.js | 219 | no | yes (themes) |
| Theme presets | Roblox theme presets | core/robloxThemePresets.js | small | DEPENDS-ON-ROVALRA-API? (via core/theme) | yes (themes) |
| Stream mode | Hides personal info when streaming | features/sitewide/streamermode.js | 416 | no | no |
| Wide tile player counts | Player counts on tiles | features/sitewide/wideTilePlayerCounts.js | 807 | no | no |

## 8. Navigation / search / sitewide misc

| Feature | What it does | Main source file(s) | Lines | RoValra dep | Roxtra equivalent |
|---|---|---|---|---|---|
| Quick search | Enhanced search dropdown (online/in game) | features/navigation/search/quicksearch.js | 2170 | UNVERIFIED-GATE | no |
| Account switcher | Switch accounts | features/navigation/accountSwitcher.js | 677 | no (background/accountSwitcher.js) | no |
| Privacy toggles | Toggles for privacy settings | features/navigation/privacyToggles.js + privacyToggles/*.js | 308 + ~400 | UNVERIFIED-GATE | no |
| Beta programs | Beta programs nav | features/navigation/betaprograms.js | 458 | DEPENDS-ON-ROVALRA-API (4 refs) | no |
| Transactions link | Nav link to transactions | features/navigation/transactionslink.js | 333 | no | yes (Spending) |
| Service incident notice | Shows incident banner from status.rovalra.com | features/navigation/serviceincidentnotice.js | 99 | DEPENDS-ON-ROVALRA-API (status.rovalra.com) | no |
| Store link / web client link / messages nav | Nav link tweaks | features/navigation/storelink.js, webclientlink.js, messagesNav.js | 133 / 28 / 42 | no | no |
| Docs link | Link to docs | features/navigation/docslink.js | 62 | asset-only | no |
| Rich Roblox links | Enriches Roblox links | features/sitewide/richRobloxLinks.js | 438 | UNVERIFIED-GATE | no |
| Copy ID | Copy IDs from pages | features/sitewide/copyid.js | 157 | no | no |
| View ID | Shows IDs | features/sitewide/viewid.ts | 296 | no | no |
| Roblox admin badges | Admin badges | features/sitewide/robloxAdminBadges.js | 203 | no | no |
| Voice ban indicator | Shows voice ban status | features/sitewide/voiceBanIndicator.js | 350 | no | no |
| More Robux digits | More digits in Robux counts | features/sitewide/moreRobuxDigits.js | 184 | no | no |
| R$ Plus warning / less Plus | Plus-upsell reducers | features/sitewide/roGoldWarning.js, lessPlus.js | 260 / 140 | no | no |
| Login scam banner | Warns about scam logins | features/scamprevention/loginBanner.js | 59 | no | no |
| Moderation | Moderation tools/status | features/moderation/moderation.js | 2261 | DEPENDS-ON-ROVALRA-API (36 refs) | no |
| Onboarding / changelog | First-run and update screens | features/onboarding/onboarding.js, updateChangelog.js | 83 / 129 | DEPENDS-ON-ROVALRA-API? (rovalra.com links only: asset-only) | no |
| Payment methods bonus items | Bonus item notices | features/paymentmethods/bonusItems.js | 352 | UNVERIFIED-GATE | no |

## 9. Transactions / Robux / Plus

| Feature | What it does | Main source file(s) | Lines | RoValra dep | Roxtra equivalent |
|---|---|---|---|---|---|
| Spending | Spending history view | features/transactions/spending.js | 910 | no | yes (Spending panel + CSV) |
| Total spent | Totals spent | features/transactions/totalspent.js | 828 | UNVERIFIED-GATE | yes |
| Total earned | Totals earned | features/transactions/totalearned.js | 535 | UNVERIFIED-GATE | yes |
| Pending Robux transactions | Pending Robux list | features/transactions/pendingRobuxTrans.js | 491 | no | partial |
| Revenue | Revenue summary | features/transactions/revenue.js | 72 | no | partial |
| Fiat estimate | Robux to fiat conversion | core/transactions/fiat.js + fiatConfig.js | small | DEPENDS-ON-ROVALRA-API (isRovalraApi:true) | no |
| Send Robux | Send-Robux helper | features/plus/sendRobux.js | 855 | UNVERIFIED-GATE (6 refs) | no (state-changing) |
| Plus stats | Plus usage stats | features/plus/stats.js | 199 | UNVERIFIED-GATE | no |
| Transfer limits | Transfer limit display | features/plus/transferLimits.js | 367 | no | no |
| Referral | Referral helper | features/plus/referral.js | 70 | no | no |
| Currency transfer (profile) | Transfer UI on profile | features/profile/currencytransfer.js | 122 | no | no |
| DevEx estimate | Dev Exchange estimate on create page | features/create.roblox.com/devexEstimate.js | 932 | DEPENDS-ON-ROVALRA-API (apis.rovalra.com/v1/currency/rates) | no |

## 10. Create page / developer / settings framework

| Feature | What it does | Main source file(s) | Lines | RoValra dep | Roxtra equivalent |
|---|---|---|---|---|---|
| Animated image download | Downloads animated images from create | features/create.roblox.com/animatedImageDownload.js | 700 | no | no |
| Asset download | Download from create page | features/create.roblox.com/download.js | 302 | no | no |
| Favorite asset | Favorite assets | features/create.roblox.com/favoriteAsset.js | 152 | no | no |
| Version history download | Download older versions | features/create.roblox.com/versionHistoryDownload.js | 170 | no | no |
| Off-sale create page | Off-sale helper | features/create.roblox.com/offSaleCreatePage.js | 65 | no | no |
| Developer tools (debug, tests, API docs) | Internal debug/test pages | features/developer/*.js (apiDocs 723, privateApiDocs 1571, debugMetrics 774, debugOverlay 173, tests 245) | ~3500 | apiDocs/privateApiDocs = DEPENDS-ON-ROVALRA-API | no (skip) |
| Settings page (RoValra) | Builds the RoValra settings page | features/settings/index.js | 5596 | DEPENDS-ON-ROVALRA-API (27 gate refs, 9 isRovalraApi:true) | yes (generated options page) |
| Bulk unblock | Unblock many users | features/settings/bulkUnblock.js | 711 | no (state-changing) | no |
| Settings core: generate / config / handle / lock / UI | Framework: see Architecture | core/settings/generateSettings.js 1567, settingConfig.js 4349, handlesettings.js 2427, remoteSettingLocks.js 196, ui/*.js | ~9000 | handlesettings, remoteSettingLocks, settingui = DEPENDS-ON-ROVALRA-API | yes (src/shared/settings.ts) |

## Architecture to note

1. Settings: one big config object `core/settings/settingConfig.js` (4349 lines) defines every toggle by section and key. `generateSettings.js` builds the settings UI from it, and `handlesettings.js` reads and saves values. Remote locks come from `remoteSettingLocks.js`.
2. Storage: settings are read through `core/settings/getSettings.js` (a Proxy over cached `chrome.storage`), with `chrome.storage.onChanged` keeping the cache fresh.
3. Content loading: `src/content/index.js` is one bundle. It imports every feature `init()` up front, runs `initializeObserver()` and `startObserving()` (L787), and each feature checks its own setting. `build.js` bundles `content/index.js` into `dist/content.js` and adds Draco as a string.
4. Page observers: `core/observer.js` wraps a shared MutationObserver with helpers such as `observeElement`, `observeChildren`, and `observeIntersection`. Features use these instead of their own page-wide observers.
5. API client: `core/api.js` is `callRobloxApi`. It defaults `subdomain` to `apis`, sets `isRovalraApi` to route to `apis.rovalra.com`, dedupes in-flight requests by `getRequestKey`, caches responses by TTL (`getResponseCacheTtl`, e.g. 5 min user badges, 24 h sponsor avatars), and adds per-URL cooldowns after 429s (`rateLimitCooldowns`).
6. RoValra gate: `core/rovalraApiAccess.js` reads the `rovalraApiEnabled` storage key. When it is off, RoValra-routed calls return a disabled response, so the feature code is gated without removing the call sites.
7. Background: `background/background.js` (1521 lines) proxies cross-origin fetches (Roblox subdomains, `setup.rbxcdn.com`, `apis.rovalra.com`) with the `_RoValraRequest` cache-buster. `background/notifications.js` and `accountSwitcher.js` handle side features.
8. OAuth: `core/oauth/oauth.js` uses `apis.rovalra.com/v1/auth/callback`. It is a RoValra-account dependency and should not be copied.
9. Build: `build.js` (315 lines) uses esbuild to bundle `background`, `intercept`, and `content` entries, compiles SCSS per file, copies and minifies other files with a banner, and syncs the version from `manifest.json` to `package.json`.
10. Reuse rule of thumb: copy the `core/api.js` ideas (dedupe, TTL, cooldown) and `core/observer.js` helpers in your own style. Do not reuse anything marked DEPENDS-ON-ROVALRA-API without replacing its data source.
