# ROXTRA feature audit: RoSeal 2.1.69 + overlaps (2026-12-16)

Read-only audit. No ROXTRA code changed. No live roblox.com calls.

## How this was made
- RoSeal 2.1.69 copied to `C:/tmp/roseal-2.1.69`, re-printed with esbuild to `C:/tmp/roseal-pretty/`. Its code was never run.
- RoSeal keeps its strings inside `js/main.js`, not in `_locales` (that file has only 3 strings). Feature list = the settings tree in `main.js` (sections → subsections → features), names and descriptions from its English strings.
- 211 top-level RoSeal features (plus about 100 sub-options, folded into their parent row). Extraction scripts and raw lists: `C:/tmp/roseal-audit/` (`tree.txt`, `endpoints-all.txt` = 241 Roblox endpoints RoSeal calls).
- ROXTRA side: `src/shared/settings.ts` (every option), `FEATURES.md`, the port specs, and code by symbol where a judgement needed it.
- Endpoints marked "Guess" were inferred from RoSeal's endpoint list, not traced to the exact feature.

## Counts

| | Count |
|---|---|
| RoSeal features (top level) | 211 |
| ROXTRA has | 32 |
| ROXTRA has partly | 35 |
| ROXTRA missing | 141 |
| Out of scope (another builder) | 3 |
| Verdict: port | 31 |
| Verdict: ours is better / same | 43 |
| Verdict: skip | 134 |

Most "missing" rows are dev tools, Roblox bug patches, jokes (animal text, scared Play button) or cosmetic relayouts. Only 31 are worth building.

## Key findings
1. **Server region is not impossible.** RoSeal ships a network rule (`dnr_rules.json`) that sets the User-Agent to the Roblox desktop app on requests tagged `_rosealPlatformType=Desktop`. It then calls `gamejoin.roblox.com/v1/join-game-instance` and maps the data centre with its own list (`data.roseal.live/v2/grouped-datacenters.json`). ROXTRA already has a bundled city list (`shared/regions.ts`). **Owner decision:** this pretends to be the Roblox app to Roblox's servers. That is a Terms-of-Use grey area. Low account risk in practice, but not zero.
2. **RoSeal has its own server** (`data.roseal.live`): countdowns, wiki links, alerts, datacenter groups, experiments, shared passes. Every feature that needs it is marked skip.
3. **RoSeal reads Roblox's own 7-day screen time per game** (`parental-controls-api .../get-top-weekly-screentime-by-universe`). ROXTRA's playtime needs a once-a-minute background check. Using Roblox's number for the game-page chip removes that need for most users.
4. ROXTRA's biggest problem is not missing features. It is the same job built 2 or 3 times from different source extensions (Table B).

## Top 10 to port (value to a player, low cost first)
1. Server region + "join closest" (owner decision, see finding 1). WP1.
2. Block list: hide games and items by creator or keyword (extends `discover.hide`). WP1.
3. "Played X h" from Roblox's 7-day screen time, with tracking off. WP1.
4. Hidden off-sale timer on limited-time items. WP2.
5. Price on items you already own. WP2.
6. "N friends own this" on item pages. WP2.
7. "This game uses R6/R15; your avatar will change" above Play. WP1.
8. Cancel a sent friend request, and confirm before Unfriend. WP3.
9. Badge progress ("12 of 40") on games, badge dates on profiles. WP1 / WP3.
10. Exact visits, favourites and vote counts on hover on game pages. WP1.

Next tier: saved private-server links, "12 left" and "Hide owned" on catalog cards, friends' last seen, community joined date, pending join requests, community folders, Wear/Take off from an item page, RAP-after-purchase tip, "sold in these games", copy universe ID, three Cleanup selectors.



## Table B: jobs ROXTRA does more than one way

Every `settings.ts` group was checked: Avatar, Games, Items, Roblox Plus, Trading, Spending, Friends, Notifications, Home, Groups, Profiles, Search, Appearance, Layout, Performance, Cleanup, Privacy, Accounts, Advanced. Groups with no overlap are listed at the end.

| # | Job | Competing implementations (file, setting, source) | Keep | Delete | Risk |
|---|---|---|---|---|---|
| B1 | Save a game to a list | `games.bookmarks`: Bookmark button + own categories, key `roxtra.gameBookmarks` (content/gameextras.ts, RoValra-style). `discover.playlists`: Playlist button, name/order/notes, import/export, key `roxtra.playlists` (shared/discover.ts, RoGold/RoSeal-style). Two buttons next to Favorite. | Playlists. It does everything bookmarks do plus order, notes and export. Show "Bookmarks" as a built-in playlist. | `games.bookmarks` option, `setupBookmarks`, the second button. | **Data:** migrate `roxtra.gameBookmarks` into a "Bookmarks" playlist once, keep the old key until the migration is confirmed. Power Search and roulette read `BOOKMARKS_KEY`: repoint them. |
| B2 | Pin and categorise friends | `friends.tools` floating panel with Friends / Requests / Categories tabs and pins, plus `tags.panel` categories (content/friends.ts, RoGold-style). `friends.categorize` inline Organize button + filter bar on Roblox's own grid (shared/friendcatUi.ts). `home.pins` star on Home. All share `roxtra.friends.pins` and `roxtra.tags.cats`. | Inline organize (looks native, no extra window) + Home star. | Friends and Categories tabs of the floating panel, `tags.panel`. Keep request sorting, bulk unfriend and the unfriend notice, moved inline above Roblox's Requests tab or in a slim panel. | Low: one shared store, no data change. |
| B3 | Private servers on a game page | `servers.private`: pin/hide list in the server browser (content/servers.ts, shared/servers.ts). `store.privateServers` + `store.psRegen`: renewal, Copy invite link, Regenerate, in the Store tools tab (content/gamestore.ts `privateSection`). Two lists of the same servers on one page. RoSeal puts them all in the Servers tab. | One "Private servers" block in the server browser with pin, hide, renew date, copy link, regenerate (confirm), plus saved links (new port). | `privateSection` in gamestore.ts and the `store.privateServers` / `store.psRegen` ids (move psRegen under servers). | Low. `store.psRegen` acts on the account: keep its confirm. |
| B4 | Account-wide private-server subscriptions | `transactions.panel` "Private-server subscriptions" (content/transactions.ts) vs B3's per-game list. | Keep both: account-wide list vs this game. Add a link from each row to its game. | Nothing. | - |
| B5 | Facts about a player on their profile | `tags.profile` chips: Verified, Friend, Mutual, New account, Veteran, Staff, Video Star, Banned, Plus (content/usertags.ts). `profileExtras.*` pills: joined date, friends since, mutual friends list (content/profileextras.ts). Roblox itself shows the Verified badge and the Friends button. | Profile: `profileExtras` pills (joined date, friends since, mutual count) + Staff / Video Star / Banned tags. Friend tools: all tags (Roblox shows nothing there). | On profiles only: Verified, Friend, Mutual, New, Veteran chips. Plus chip is out of scope (other builder). | Low. Profile header is next to the other builder's area: land after they finish. |
| B6 | Hover tip on the Robux balance | `ui.robuxExact` exact number (content/robuxprecise.ts, BTRoblox idea). `money.mode` real-money value (content/robuxconv.ts, RoGold idea). Today they switch each other off (lazyfeatures.ts). | One tip: exact number, then the money line when `money.mode` is on. | `robuxprecise.ts` as a separate tip. | Low. Streamer mode must still hide it. |
| B7 | Corner shape and font | `theme.roundness` + `theme.font` (content/global.ts) vs `retro.corners` + `retro.font` (content/layout.ts). Same CSS properties, two switches that fight. | Theme selects. Add "Square" to Corners and "Verdana (classic)" to Font. | `retro.corners`, `retro.font`. Keep `retro.header`, `retro.flat`, `retro.compact`, maybe as a "Retro" preset. | Low. Map saved old values on load. |
| B8 | Skip drawing off-screen content | `perf.skipOffscreen` (sections) and `perf.lowPowerThumbs` (images), both `content-visibility` rules in global.ts. | One toggle "Skip drawing off-screen parts". | `perf.lowPowerThumbs`. | Low. |
| B9 | Item page additions | Five separate inserts: market insights section (content/item.ts, `item.insights`, wrongly in the Games group), "More details" strip (content/itemextras.ts, `items.extras` + 5 children), Updated/Sales rows + File row (content/btrextras.ts, `item.updatedSales`, `item.assetTools`, BTRoblox), Watch box (content/watch.ts, `notify.items`), 3D button (item3d.ts). | One ROXTRA block under the price with rows: details, file, watch; the market chart below it. 3D stays on the thumbnail. Move `item.insights` to Items. | Duplicate anchors and section heads. | Medium: 4 files, one DOM anchor (shared/itemanchor.ts). Best done before WP2 adds new item rows. |
| B10 | Community money | `transactions.groupTab` (Spending panel), `creator.enabled` dashboard, `groups.fundsPill`. All call `groupFinanceView` (shared/creatorFinance.ts). | Creator dashboard + funds pill. | `transactions.groupTab` (third entry point to the same view). | Low. |
| B11 | Four switches for one badge list | `games.badgeSort`, `games.badgeDate`, `games.badgeOwnership`, `games.compactBadges` (content/gameextras.ts). | One "Badge extras" toggle with the four as children, plus the new progress line. | Nothing; settings tidy only. | Low. |
| B12 | "Looks like bots" checks | `games.botDetector` (gameextras.ts, adapted from RoValra) and `groups.memberCheck` (groupextras.ts) each judge identical avatars/names their own way. RoSeal adds a per-server version. | One helper in shared/ used by both (and by servers later). | Duplicate heuristic code. | DONE (R2b): shared/bots.ts is the one helper (loader, distance, limit). Low. Later round: touches WP1 and WP3 files. |
| B13 | See a player's outfits | `peek.outfits` row in the hover card (content/peek.ts) and outfits in `profile.inventory` (content/btrextras.ts via shared/outfitView.ts). | Both: different places. Make peek reuse `buildOutfitsPanel`. | Peek's own outfit list code, if separate. | Low. Profile area: after the other builder. |

Checked, no overlap: Trading (one panel, children only), Roblox Plus (one tier setting read by items, store and purchase dialog), Notifications (friends, trades, items share one presence/alarm path), Home (pins shared; the rest is out of scope), Search (Power Search vs right-click menu are different jobs), Privacy (streamer mode only), Accounts (switcher and paste-a-cookie are one feature), Advanced (settings entry points all read one registry).

## Table C: cut list

| Feature (setting) | Why cut |
|---|---|
| Verified tag on profiles (`tags.verified`) | Roblox shows its own Verified badge next to the name. |
| Friend tag on profiles (`tags.friend`) | Roblox's own profile button already says Friends. |
| Mutual / New / Veteran tags on profiles (`tags.mutual`, `tags.new`, `tags.veteran`) | The profile pills already show mutual count and joined date. Keep the tags in friend requests only. |
| Profile styles + "Style my profile" (`profile.styles`, `profile.styleEditor`) | Only other ROXTRA users can see a style. ROXTRA is not on a store, so few others will. Unfinished (🔧). |
| Event reminders section (`events.panel`, `events.reminders`, `events.reminderLead`) | Off by default because Roblox's own Events cards have Notify Me. Duplicate of Roblox. |
| Community revenue in Spending (`transactions.groupTab`) | Same view as the Creator dashboard (B10). |
| Bookmarks (`games.bookmarks`) | Merged into Playlists (B1). |
| Retro corners / font (`retro.corners`, `retro.font`) | Merged into theme selects (B7). |
| Off-screen images (`perf.lowPowerThumbs`) | Merged (B8). |
| Discovery roulette (`discover.roulette`) | Gimmick. Charts sort/filter and playlists already help pick a game. Guess: little use. Cut unless the owner uses it. |
| RoGold coexistence (`coexist.rogold`, shared/coexist.ts) | ROXTRA now replaces RoGold. If RoGold is uninstalled, this code only adds checks. Cut once the owner confirms RoGold is gone. |
| Plus price in purchase dialog (`buy.plusPrice`) | Check first: if Roblox's dialog shows its own Plus price for members, cut. The Plus pill itself is out of scope. |

## D: work packages

Rule for all packages: **only WP4 edits `src/shared/settings.ts` and `settingsDefaults.ts`.** WP1 to WP3 list the option ids they add, rename or remove in their report; WP4 lands those entries last (about 15 minutes). Removed ids need a load-time mapping so saved settings don't break.

Out of scope for everyone (another builder): profile Currently Wearing, profile Friends and Communities rows, Rolimons value on profiles, Home section order, Event banner, "Games you develop", Roblox Plus pill. Do not touch `content/home.ts` or `content/profile.ts`.

### WP1: Games, servers, discovery
- Items: B1 bookmarks → playlists (with migration), B3 private servers into the server browser, B11 badge toggle group + "12 of 40" progress, server region via desktop user-agent (only after owner OK; needs a `declarativeNetRequest` rule in the manifest), copy share link on public servers, saved private-server links, avatar-type note above Play, exact stats + vote counts on hover, Roblox 7-day screen time in the Played chip, developer-product created/updated dates, block list by creator/keyword on Charts, Search and catalog cards (Home tiles later, Home is out of scope).
- Files: content/servers.ts, shared/servers.ts, shared/regions.ts, content/gamestore.ts, shared/gamestore.ts, content/gameextras.ts, shared/gameextras.ts, content/discover.ts, shared/discover.ts, shared/discoverUi.ts, content/playtime.ts, manifest (region rule only).
- Size: large, about 1,200 changed lines. Region alone is about 200 and waits on the owner.

### WP2: Items and marketplace
- Items: B9 one item-page block (do first), hidden sale timer, price on owned items, "N friends own this", "also sold in these games", RAP-after-purchase tip, Limited hold period, Wear / Take off from the item page (through the avatar confirm flow), "12 left" + "Hide owned" on catalog cards.
- Files: content/item.ts, content/itemextras.ts, shared/itemextras.ts, shared/itemanchor.ts, content/watch.ts, content/item3d.ts, the item and catalog parts of content/btrextras.ts and shared/btrextras.ts, shared/market.ts.
- Note: btrextras.ts also holds profile inventory and Home player counts. First move the item/catalog functions into content/itemextras.ts so this package never edits the profile parts.
- Size: medium-large, about 800 lines.

### WP3: Friends, profiles (outside the excluded parts), communities, notifications
- Items: B2 inline friend organize only, B5 trim profile tags (after the profile builder lands), cancel sent friend request, confirm before Unfriend, request sent date + Trusted friends filter, last seen recorded in the existing presence check, badge earned dates on profile badges, community joined date, pending join requests list, community folders, B12 shared bot helper (groups side).
- Files: content/friends.ts, shared/friends.ts, shared/friendcat.ts, shared/friendcatUi.ts, content/usertags.ts, shared/usertags*.ts, content/profileextras.ts, shared/profileextras.ts, content/groupextras.ts, shared/groupextras.ts, background/notify.ts, shared/notify.ts, new shared/bots.ts.
- Size: medium-large, about 900 lines.

### WP4: Shell, look, settings, cleanup, money
- Items: B6 one balance tooltip, B7 theme/retro merge, B8 perf merge, B10 drop `transactions.groupTab`, Table C removals, Cleanup additions (phone-number upsells, desktop-app banner, notification-tray ads, game-page video autoplay off), "Copy universe ID" in the right-click menu, and landing WP1-3 option changes in settings.ts last.
- Files: src/shared/settings.ts, settingsDefaults.ts, settingsImport.ts, content/global.ts, content/layout.ts, content/robuxprecise.ts, content/robuxconv.ts, content/lazyfeatures.ts, content/transactions.ts, background/contextmenu.ts, content/copyhelper.ts, content/profilestyle.ts + shared/profilestyle.ts (delete), FEATURES.md.
- Size: medium, about 500 lines, mostly deletions.

Moving the quick privacy buttons from Home into the gear menu (RoSeal's way) touches content/home.ts: wait until the Home builder is done.

## Table A: every RoSeal feature

Columns: RoSeal section, feature id, what it does, ROXTRA status, ROXTRA setting, verdict, Roblox endpoints (hosts shortened: `apis/x` = `apis.roblox.com/x`, `games/v1/...` = `games.roblox.com/v1/...`). OOS = out of scope (another builder).

| Section | RoSeal id | What it does | Status | ROXTRA setting | Verdict | Endpoints |
|---|---|---|---|---|---|---|
| account/misc | `accountTrackingPrevention` | adds a new tab to RoSeal settings that allows you to show as online for as long as the browser is open, and prevent serv | missing | - | skip: fakes online presence; against the point of privacy tools | - |
| account/misc | `accountsManager` | adds a new item to the top navigation that activates a popup for managing your accounts | have | accounts.enabled | ours: ours is passphrase-encrypted and local | auth/v1/logout, users/v1/users/authenticated |
| account/misc | `betterNotificationPreferences` | adds hyperlinks, last updated date, and notifications turned on since date to experiences and communities in Notificatio | missing | - | skip: niche | followings/v2/users/{id}/universes |
| account/misc | `inExperienceBadgeVisibilityToggle` | In experience verified badge visibility toggle | missing | - | skip: needs cookies permission; niche | - |
| account/misc | `showExperienceChatUsernameColor` | Show a preview of what the username color will be in experience when changing or creating a username | missing | - | skip: cosmetic | - |
| account/misc | `showVoiceChatSuspension` | a voice chat suspension modal will appear when you are banned from using voice chat | missing | - | skip: niche | voice/v1/moderation/informed-of-ban |
| account/transactions | `betterPrivateServersSubscriptions` | adds a new and improved Private Servers list to the Subscriptions tab in Account Settings. | have | transactions.panel, store.privateServers | ours: see Table B: two private-server lists | games/v1/private-servers/my-private-servers, apis/subscriptions/v2/user/subscriptions |
| account/transactions | `communityTransactionsPageSize` | Community transactions sales page size filter | missing | - | skip: niche | - |
| account/transactions | `myTransactionsHashNav` | Hash navigation in transactions page | missing | - | skip: niche | - |
| account/transactions | `robuxHistoryChart` | View a chart showing the history of your Robux | have | transactions.panel chart | ours: same job | apis/transaction-records/v1/users/{id}/transaction-totals |
| account/transactions | `transactionsDevExRate` | Show DevExed currency next to each transaction | partial | money.mode devex | skip: hover covers it | economy/v1/developer-exchange/info |
| account/transactions | `transactionsHideFreeItemsToggle` | Allow free items to be filtered out of the community's transactions list. | partial | transactions.panel filters | ours: search + filters exist | - |
| account/transactions | `transactionsHidePrivateServersToggle` | Allow private servers to be filtered out of your transactions list. | partial | transactions.panel filters | ours: same | - |
| avatar/editor | `3dThumbnailDynamicLighting` | Enable dynamic lighting for 3D thumbnail views | missing | - | skip: cosmetic | - |
| avatar/editor | `advancedAvatarCustomization` | adds a button in the Avatar Editor page to open new advanced settings for worn items and thumbnails customization. | missing | - | skip: undocumented write fields (same reason as BTRoblox assetRefinement) | avatar/v1/avatar/thumbnail-customization |
| avatar/editor | `avatarEditorCurrentlyWearing` | Currently wearing items on the left side of the Avatar Editor | have | avatar.tools | ours: worn items with prices | avatar/v1/avatar |
| avatar/editor | `avatarEditorPostAvatar` | Post your Avatars from the Avatar Editor | missing | - | skip: creator niche | apis/look-api/v1/looks/create |
| avatar/editor | `avatarEditorSearch` | Add search bar and filters to Avatar Editor page | partial | avatar.tools (owned-item search) | ours: ours searches by name, type, creator | - |
| avatar/editor | `avatarItemLists` | allows you to create Item Lists for Avatar item and outfits, display, and organize them in the Avatar Editor. | missing | - | skip: outfits + playlists already group things | - |
| avatar/editor | `avatarUnlockedAccessoryLimits` | Unlock accessory and layered clothing wearing limits in the Avatar Editor page | have | avatar.multiEquip, avatar.accessoryCap | ours: ours with confirm and a cap | avatar/v2/avatar/set-wearing-assets |
| avatar/editor | `bypassR6RestrictionModal` | Show a button in the R6 restriction modal to never show it again | missing | - | skip: hides a Roblox warning | - |
| avatar/editor | `hexBodyColors` | Add more hex body color selection inputs and a color wheel | have | avatar.bodyAdvanced | ours: hex + BrickColor per part | avatar/v2/avatar/set-body-colors |
| avatar/editor | `improvedAvatarBodySection` | Improved avatar body section with reordering and new categories | missing | - | skip: relayout | - |
| avatar/editor | `myAvatarHashNav` | Hash navigation in the Avatar Editor page | missing | - | skip: niche | - |
| avatar/marketplace | `clientMarketplaceColorFilters` | Color filters in the Avatar Marketplace | missing | - | skip: heavy (image colour analysis) | - |
| avatar/marketplace | `fixLooksTryOn` | Fix try-on not working for Look Avatars | missing | - | skip: Roblox bug fix | - |
| avatar/marketplace | `fixMarketplaceOffSaleFilter` | fixes some off sale Avatar Marketplace items showing when the off sale filter is enabled. | missing | - | skip: Roblox bug fix | - |
| avatar/marketplace | `marketplaceCreatorTypeFilter` | Creator type filter in the Marketplace page | missing | - | skip: niche | - |
| avatar/marketplace | `marketplaceHideTopics` | Hide topics bar in Marketplace | missing | - | skip: cosmetic | - |
| avatar/marketplace | `marketplaceLandingParity` | Parity with the Roblox App's Marketplace landing | missing | - | skip: relayout | apis/marketplace-widgets/v1/widgets |
| avatar/marketplace | `marketplaceOwnedFilter` | Owned item status filter in the Marketplace page | partial | catalog.ownedMarker | port: add "Hide owned" to the existing Owned tick (same data) | inventory/v1/users/{id}/items/{type}/{id}/is-owned |
| avatar/marketplace | `marketplaceSearchLooks` | Search Look Avatars in the Marketplace | missing | - | skip: niche | apis/look-api |
| avatar/marketplace | `marketplaceShowHiddenCategories` | Show hidden item types in the Avatar Marketplace | missing | - | skip: niche | - |
| avatar/marketplace | `marketplaceShowQuantityRemaining` | Show quantity remaining on limited avatar items in the Marketplace page | missing | - | port: "12 left" on limited cards; batch with the Owned-tick lookup | catalog/v1/catalog/items/details |
| dev/experiences | `experiencesUniverseRedirect` | Redirect to start place when visiting `/games/universe-redirect/UNIVERSE_ID` | missing | - | skip: dev niche | apis/universes/v1/places/{id}/universe |
| dev/experiences | `fixExperienceDeeplinks` | fixes experience deeplinks not working without a `launchData` parameter, and allows to set a `gameInstanceId` parameter  | missing | - | skip: dev niche | - |
| dev/experiences | `launcherDisableEmptyChannelName` | Disable channel name parameter for private channels to prevent auto-updating to LIVE | missing | - | skip: dev niche | - |
| dev/experiences | `viewExperienceDomainUserId` | View your scoped user ID for an experience | missing | - | skip: dev niche | - |
| dev/experiences | `viewPlaceLatestVersions` | View latest Saved and Published version of a place | missing | - | skip: dev niche | develop/v1/assets/latest-versions |
| dev/experiences | `viewUniverseId` | View experience's universe ID in the experience details page | partial | ui.contextMenu (place id) | port: add "Copy universe ID" to the right-click menu (one lookup) | apis/universes/v1/places/{id}/universe |
| dev/items | `viewAvatarAssetDependencies` | View all of an avatar asset's dependencies in the item details page | have | item.assetTools (Content) | ours: Content tab lists referenced assets | assetdelivery/v2/assets/batch |
| dev/items | `viewAvatarAssetOwners` | View owners of Roblox-created Limited items and items you have created | missing | - | skip: owner field is null today (BTRoblox gap check) | inventory/v2/assets/{id}/owners |
| dev/items | `viewItemMedia` | View item's media assets and icon asset | missing | - | skip: dev niche | - |
| dev/items | `viewItemProductInfo` | View product information of items | missing | - | skip: dev niche | economy/v2/assets/{id}/details |
| dev/misc | `customErrorPageImage` | Replace the error page image with a different image | missing | - | skip: cosmetic | - |
| dev/misc | `errorPageMachineId` | Show machine ID in the bottom right of the error container | missing | - | skip: dev niche | - |
| dev/misc | `getUnreadR2EButton` | Request Right-to-Erasure messages button | missing | - | skip: dev niche | - |
| dev/misc | `overrideRobloxExperiments` | Override Roblox experiments | missing | - | skip: flips Roblox A/B flags; break risk | apis/product-experimentation-platform/v1/projects/{id}/values |
| dev/misc | `previewFilteredTextWidget` | lets you preview how the text will be moderated in a widget in the bottom right of the screen | missing | - | skip: niche | - |
| dev/misc | `referencePages` | RoSeal Reference pages (/reference/icons) | missing | - | skip: RoSeal test pages | - |
| dev/misc | `robloxSessionMetadata` | adds a question mark (?) icon to the bottom left of the page, and when clicked will show a modal with information about  | missing | - | skip: dev niche | - |
| dev/misc | `sealsPages` | RoSeal test pages (/seals, /no-seals) | missing | - | skip: RoSeal test pages | - |
| dev/misc | `showGroupAgentId` | Show community agent ID (internal user ID) | missing | - | skip: dev niche | - |
| dev/misc | `switchThemeNavbar` | Switch the theme of the website from the navbar | missing | - | skip: ROXTRA follows Roblox theme; settings page switches it | apis/user-settings-api/v1/user-settings |
| dev/misc | `userProfileDownload3DAvatar` | Download Avatar button to download Avatar textures and obj model on user profiles | partial | view3d viewer | skip: ours renders 3D; OBJ download is niche | thumbnails/v1/users/avatar-3d |
| experiences/badges | `badgeAwardedStats` | Show awarded statistics on the badge details page | missing | - | skip: Roblox badge pages already show won-ever / yesterday | badges/v1/badges/{id} |
| experiences/badges | `improvedExperienceBadges` | adds a "Badges" tab to the experience details page | partial | games.badgeSort, games.badgeDate, games.badgeOwnership, games.compactBadges | port: add one "You have 12 of 40" progress line from the ownership data already fetched; skip grid/compare | badges/v1/universes/{id}/badges, badges/v1/users/{id}/badges/awarded-dates |
| experiences/details | `checkExperienceBan` | blocks you from clicking the join button on experiences you are banned from. | missing | - | skip: Roblox shows the ban in the client; an extra call per page for a rare case | gamejoin/v1/join-game (Guess) |
| experiences/details | `disableExperienceCarouselVideoAutoplay` | Disable autoplay for carousel videos on the experience details page | missing | - | port: tiny, saves bandwidth and noise; add to Cleanup | - |
| experiences/details | `easyExperienceAltText` | adds a more visible alt text button to experience thumbnails with a tooltip on hover. | missing | - | skip: niche | - |
| experiences/details | `experienceAllowJoinNonRootPlaces` | Allow joining non-starter places from their respective detail pages | partial | games.subplaces | skip: Roblox blocks most direct subplace joins; ours already links places | gamejoin/v1/join-game |
| experiences/details | `experienceCountdown` | adds a countdown to the experience details page for when the experience is released, updated, or an event is happening | missing | - | skip: needs RoSeal server list (data.roseal.live/v2/experience-countdowns.json) | RoSeal backend |
| experiences/details | `experienceLinks` | adds a link that opens a community wiki on the experience details page | missing | - | skip: needs RoSeal server list (experience-links.json) | RoSeal backend |
| experiences/details | `experiencePrivateNotes` | lets you write down private notes (visible to only you) on an experience's page. | partial | discover.playlists (notes per game) | skip: playlist notes already hold per-game notes | - |
| experiences/details | `experienceRestrictedScreen` | if you can not access an experience it will show that it has been restricted instead of an error page. | have | games.restricted | ours: ours shows the public record card | games/v1/games/multiget-playability-status |
| experiences/details | `experienceVerticalStats` | Show experience stats in a vertical layout | missing | - | skip: cosmetic relayout | - |
| experiences/details | `hidePrivateServersInAbout` | Hide private servers section in About tab | missing | - | skip: hides a Roblox section for no gain | - |
| experiences/details | `viewGameFriendsPlayed` | View which of your Friends have played an experience | have | games.friendsPlayed | ours: same job | friends/v1/users/{id}/friendsWhoPlayed (RoSeal) |
| experiences/discovery | `chartsClientFilters` | adds new filters to the experience charts page to filter by player count, favorites count, visits count, and age recomme | partial | discover.chartTools | ours: ours filters players + rating with no requests; add favourites/visits only if asked | games/v1/games |
| experiences/discovery | `chartsTryExactMatch` | it will suggest using exact match when searching for experiences if the first few results do not include the search quer | missing | - | skip: search hint; Power Search exact lookups already cover it | - |
| experiences/events | `experienceEventsUpdatedCreated` | Show updated and created dates on events pages | missing | - | skip: low value | apis/virtual-events/v1/virtual-events/{id} |
| experiences/events | `moveExperienceEvents` | Move experience events to its own tab | partial | events.panel (off) | skip: Roblox's own Events cards are fine; ours stays opt-in | apis/virtual-events/v2/universes/{id}/experience-events |
| experiences/misc | `addGroupExperiencesToProfile` | adds a button under the context menu (...) of experiences owned by communities that you are the owner of, which allows y | missing | - | skip: creator niche; touches "Games you develop" area (OOS) | apis/showcases-api (Guess) |
| experiences/misc | `experienceTestPilotSettings` | This feature is intended for Roblox engineers, and users who have gained access to private Beta Programs, such as Roblox | missing | - | skip: for Roblox engineers | apis/test-pilot-api/v1/beta-programs |
| experiences/misc | `improvedServerJoinModal` | overrides Roblox's join modal, server join, and authentication logic with ones made by RoSeal | missing | - | skip: replaces Roblox join + auth logic; high break risk | gamejoin/v1/*, auth/v1/authentication-ticket |
| experiences/misc | `showExperienceShadowBanned` | Show a banner when the experience is shadow banned from search on Roblox | missing | - | skip: heuristic from search results; extra search per page | apis/search-api/omni-search (Guess) |
| experiences/misc | `viewExperiencePlaces` | adds a tab to experience pages showing all places attached to the experience. | have | games.subplaces | ours: same job | develop/v2/universes/{id}/places |
| experiences/misc | `viewExperienceTopSongs` | Show more top songs on experience pages | missing | - | skip: niche | - |
| experiences/servers | `improvedExperienceServersTab` | replaces the entire Servers tab content with a version made for and optimized by RoSeal | partial | servers.enabled (+health, friends, recent, private, region off) | port: ours is the base; port server region (owner decision, see note), copy share link on public servers, uptime/version from the same join-info call | games/v1/games/{placeId}/servers/Public, gamejoin/v1/join-game-instance (with desktop client user-agent), data.roseal.live/v2/grouped-datacenters.json |
| experiences/servers | `precreateExperiencePrivateServers` | Precreate experience private servers prior to experience release | missing | - | skip: niche | games/v1/games/vip-servers/{id} |
| experiences/servers | `privateServerLinksSection` | adds a "Private Server Links" section to the servers tab | missing | - | port: save other people's private-server links locally; fold into the existing Private servers list (servers.private) | apis/sharelinks/v1/resolve-link |
| experiences/stats | `experienceLiveStatsChart` | adds a live stats chart to the experience details page above the statistics section | missing | - | skip: polls the game every few seconds; little value | games/v1/games |
| experiences/stats | `experiencePlaytime` | adds text under the experience title on the experience details page with the user's total time spent the last 7 days in  | partial | playtime.chip, playtime.track (local, background, off) | port: use Roblox's own 7-day screen-time per game as the chip source: works with tracking off, no background timer | apis/parental-controls-api/v1/parental-controls/get-top-weekly-screentime-by-universe |
| experiences/stats | `experienceRecentVotes` | adds a recent upvote ratio to the experience details page | partial | discover.likeRatio (cards only) | port: port the exact all-time ratio on the game page (one votes call); skip "recent" ratio, it needs Rolimons history | games/v1/games/votes; RoSeal: rolimons.com game page (recent) |
| experiences/stats | `experienceStatsTooltips` | adds tooltips to the stats section on the experience details page to view the total numbers. | missing | - | port: exact visits/favourites on hover from data the page already loaded; no new request | games/v1/games (already loaded) |
| experiences/stats | `showExperienceCreatedDate` | Show the experience's created date | missing | - | skip: Roblox already shows Created in the game About stats | - |
| experiences/stats | `viewExperienceAvatarType` | View an experience's allowed avatar types | missing | - | port: "this game forces R6/R15" and "your avatar will be changed" note above Play: real player value, one request | avatar/v2/avatar/experience/get-experience-avatar-support, avatar/v1/game-start-info |
| experiences/stats | `viewExperienceRestrictedCountries` | adds a list under the age recommendation on the experience details page of the countries that the experience is restrict | missing | - | skip: niche; extra request on every game page | apis/experience-guidelines-service/v2beta1/detailed-guidelines (Guess) |
| experiences/stats | `viewExperienceSupportedDevices` | View an experience's supported devices | missing | - | skip: niche | games/v1/games/multiget-playability-status (Guess) |
| experiences/store | `developerProductCreatedUpdated` | Show created and updated date on developer products | missing | - | port: one extra field per product in the Store tools tab | apis/developer-products/v1/developer-products/{id}/details |
| experiences/store | `experienceStoreFiltering` | adds filters to the experience store page for Developer Products and Passes. | have | store.saleFilter | ours: same job | - |
| experiences/store | `viewExperienceDeveloperProducts` | adds a dropdown to the Store tab of an experience allowing you to view the developer products for that experience. | have | store.passes | ours: Store tools tab lists products on click | apis/developer-products/v2/universes/{id}/developerproducts |
| groups/general | `hideEmptyGroupEvents` | Hide the community events tab if there are no events | missing | - | skip: tiny CSS | - |
| groups/general | `moveCommunitySocialLinks` | Move community social links to the profile header | missing | - | skip: relayout only | - |
| groups/general | `searchGroupStore` | Search bar for community store items | missing | - | skip: niche | - |
| groups/general | `showCommunityJoinedDate` | Show the date of when you and other users joined a community | SKIPPED (R2b): the only join-date route is Open Cloud apis/cloud/v2/groups/{id}/memberships, which needs an API key (Guess: cookie sessions are refused); no cookie route in ROXTRA | - | port: "you joined on ..." next to our role pill (groups.viewerRole) | apis/cloud/v2/groups/{id}/memberships |
| groups/general | `showGroupCreatedDate` | Show community's creation date | have | groups.createdDate | ours: same job (skip "original creator") | groups/v1/groups/{id} |
| groups/general | `showRequestToJoinCommunity` | Show "Request to Join" instead of "Join" when the community joins are manually approved | missing | - | skip: Roblox label fix; check first | - |
| groups/nav | `groupOrganization` | allows you to organize communities in your communities list around and into folders by dragging and dropping. | done (R2b, groups.folders / groups.pendingRequests) | - | port: folders and drag-order for a long communities list; local only | groups/v1/users/{id}/groups/roles |
| groups/nav | `groupSeamlessNavigation` | navigating between community pages will not require a full page refresh | missing | - | skip: SPA hack, breaks easily | - |
| groups/nav | `viewUserGroupJoinRequests` | View communities that you have pending join requests to | done (R2b, groups.folders / groups.pendingRequests) | - | port: "pending join requests" list: one call, useful | groups/v1/user/groups/pending |
| home/misc | `expandHomeContent` | Override whether the home page is using the fill width of the page | partial | layout.width | ours: page width covers it site-wide | - |
| home/misc | `hideAddFriendsButton` | Hide "Add" button in friends list | missing | - | skip: tiny cosmetic; the Add tile is how new players add friends | - |
| home/misc | `homeUserHeader` | brings back the user header to the home page with a few differences with customization. | missing | - | skip: greeting header + birthday text is clutter Roblox removed on purpose | users/v1/birthdate |
| home/misc | `removePhoneNumberUpsells` | the phone number upsell cards on the home page will be removed | partial | ui.hideUpsells | port: add the phone-number cards to the existing upsell hider (CSS only) | - |
| home/sorts | `customizeHomeSortsLayout` | allows you to organize the sorts on your home page however you like | OOS | layout.editor (Home tab) | OOS: Home section order belongs to the other builder; its "playlists" sub-feature = discover.playlists | - |
| home/sorts | `homeFriendsRows` | allows you to override the amount of maximum friends rows that can be displayed on your home page | have | home.rows | ours: same job | - |
| home/sorts | `improvedConnectionsCarousel` | RoSeal overrides Roblox's friends carousel with one that is more performant and can have more features. | have | home.usernames, home.status, home.rows, home.pins | ours: ours adds pins, titles, subplace names; skip RoSeal auto-reorder (live polling) | friends/v1/users/{id}/friends/online, presence/v1/presence/users |
| items/avatarItems | `avatarItemArchiveInInventory` | allows you to hide an avatar item from your inventory from the context menu (...) | partial | inventory.archive (local) | skip: ours archives locally without account writes | - |
| items/avatarItems | `avatarItemCreatedUpdated` | Show created and updated date on avatar items | have | item.updatedSales | ours: same job | economy/v2/assets/{id}/details |
| items/avatarItems | `avatarItemMorePriceChartData` | the price chart for avatar items can display data up to the maximum range stored by Roblox, including the past 365 days  | have | item.insights | ours: 365-day chart | economy/v1/assets/{id}/resale-data |
| items/avatarItems | `avatarItemQuickFreePurchase` | avatar items sold for Free will not prompt an additional window confirming that you want to buy the item. | missing | - | skip: skips a purchase confirm; risky | - |
| items/avatarItems | `avatarItemRefreshDetails` | Refresh avatar item details button | missing | - | skip: reload does it | - |
| items/avatarItems | `avatarItemSearchByCreator` | "Search items by this creator" button by avatar item's creator name | missing | - | skip: Roblox creator link + Power Search cover it | - |
| items/avatarItems | `avatarItemToggleAvatar` | "Wear Item" and "Take Off Item" in the context menu of owned items | missing | - | port: Wear / Take off on an owned item page, through the existing confirm flow | avatar/v2/avatar/avatar, avatar/v2/avatar/set-wearing-assets |
| items/avatarItems | `fix3DTryOn2DItems` | Fix 3D Try On being disabled for 2D items | missing | - | skip: Roblox bug fix; fragile | - |
| items/avatarItems | `itemsCollectionsButtonFix` | Fix "Remove from Profile" not showing up if the item is shown on your profile but not owned | missing | - | skip: Roblox bug fix; fragile | - |
| items/avatarItems | `viewAvatarBundleRecolorable` | Show whether avatar bundles are recolorable | missing | - | skip: niche | - |
| items/avatarItems | `viewAvatarItemBundles` | Show bundles that an avatar item is part of | have | items.bundles | ours: same job | catalog/v1/assets/{id}/bundles |
| items/avatarItems | `viewAvatarItemConnectionsOwned` | View which of your Friends own an item | missing | - | port: "3 friends own this": one Roblox social-proof call | apis/social-proof-api/v1/social-proof/entity/connections |
| items/avatarItems | `viewAvatarItemExperienceCreation` | Show which experience an item may have been created in | missing | - | skip: niche | - |
| items/avatarItems | `viewAvatarItemHeldPeriod` | Show how long each Limited item instance you own has been in holding period for | missing | - | port: traders need the hold timer on their own Limited copies | inventory/v1/collections/items/{type}/{id} (Guess), apis/marketplace-items/v1/items/details |
| items/avatarItems | `viewAvatarItemLastOnSale` | View the last price and last time an avatar item was on sale | partial | items.hidden (hidden items only) | skip: ours covers hidden items; rest is niche | economy/v2/assets/{id}/details |
| items/avatarItems | `viewAvatarItemRAPAfterPurchase` | Show a tooltip on the price of each Limited resell of what the new RAP will be after purchasing | missing | - | port: tooltip: RAP after you buy at this price (plain maths on loaded data) | - |
| items/avatarItems | `viewAvatarItemResellerMoreInfo` | View the owned since date and an Offer button on item resellers | missing | - | skip: low value | apis/marketplace-sales/v1/item/{id}/resellers |
| items/avatarItems | `viewAvatarItemSaleExperiences` | Show the experiences that an item can be bought in | missing | - | port: "also sold in these games": one field from item details | apis/marketplace-items/v1/items/details |
| items/avatarItems | `viewAvatarItemSaleTimer` | Some limited-time items have a hidden timer that shows how long they will be available for sale. | missing | - | port: show the hidden off-sale time on limited-time items: one field | catalog/v1/catalog/items/details (offSaleDeadline) |
| items/avatarItems | `viewHiddenAvatarItems` | allows you to view the details of moderated and hidden avatar assets through "/hidden-catalog/ITEM_ID/ITEM_NAME", and mo | have | items.hidden | ours: same job | economy/v2/assets/{id}/details |
| items/avatarItems | `viewOwnedAvatarItemPrice` | By default, Roblox hides the price of avatar items that you own | missing | - | port: Roblox hides the price on items you own; one field | catalog/v1/catalog/items/details |
| items/misc | `viewItemSales` | allows you to view the sales and revenue of developer products, avatar items and passes that you can manage | partial | item.updatedSales, creator.enabled | ours: creator dashboard covers own sales | apis/developer-analytics-aggregations/v1/* |
| items/storeItems | `viewOffsaleStoreItems` | View details of Off Sale Creator Store items | missing | - | skip: creator store niche | - |
| misc/animals | `animalImages` | Replace all images with images of a certain animal | missing | - | skip: joke | - |
| misc/animals | `animalText` | Replace all text with text from a certain animal | missing | - | skip: joke | - |
| misc/fixes | `cssFixes` | List of fixes applied: - Pending, blocked, or moderated thumbnails in most places will now always match your website the | missing | - | skip: bundle of RoSeal-specific CSS fixes; add a fix only when seen live | - |
| misc/fixes | `profileFetchFixes` | Fix user profiles fetch failing when the user has more than 200 friends online concurrently | missing | - | skip: Roblox bug fix | - |
| misc/general | `blockedItems` | allows you to block items and experiences by their ID, creator, and keyword | partial | discover.hide (Charts, by game id only) | port: extend Hide to creators and keywords, and to Home/Search tiles and catalog cards: one local block list | - |
| misc/general | `chatSorts` | Allows for your conversations on the website chat to be sorted. | missing | - | skip: website chat is minor | apis/platform-chat-api/v1/get-user-conversations |
| misc/general | `clearRobloxCacheAutomatically` | RoSeal will clear Roblox's local cache automatically when storage fills up | missing | - | skip: works around a RoSeal-scale storage issue | - |
| misc/general | `copyShareLinks` | adds a button to the context menu (...) to experiences, items, and your profile to copy the share link to the clipboard, | partial | ui.contextMenu | ours: Copy clean link covers it | apis/sharelinks/v1/get-or-create-link |
| misc/general | `customEmojis` | Use custom Emojis | missing | - | skip: clutter | - |
| misc/general | `disableDesktopAppBanner` | Disable Desktop app banner | missing | - | port: add to ui.hideUpsells (CSS only) | - |
| misc/general | `fixRobloxKingmakerAccountSwitching` | Fix Roblox's internal notification system listening to other tabs with a different authenticated user | missing | - | skip: Roblox internal bug fix | - |
| misc/general | `formatItemMentions` | @-mentions and community/user links in item descriptions will be transformed into a link with a community icon or avatar | missing | - | skip: niche | - |
| misc/general | `moveReportAbuse` | Move Report Abuse button to the context menu if applicable | missing | - | skip: relayout | - |
| misc/general | `prefetchRobloxPageData` | Prefetch required Roblox page data | missing | - | skip: speculative requests | - |
| misc/general | `scaredPlayButton` | Make the play button "scared" of the cursor | missing | - | skip: joke | - |
| misc/general | `times` | Tooltip/shown text time configuration | partial | exact time on hover in item.updatedSales | skip: format config is clutter | - |
| misc/general | `trendingSearchesPage` | Trending Searches page looked at `/trending-searches` | missing | - | skip: niche | apis/search-landing-page-api/v1 |
| misc/rendering | `disableFontResizing` | [UNSTABLE] Disable page font resizing | missing | - | skip: unstable in RoSeal itself | - |
| misc/rendering | `imageResolutionOverride` | Override the resolution of all images | missing | - | skip: costs bandwidth | - |
| misc/rendering | `userAvatarHeadshotOverride` | User avatar headshot thumbnails override | missing | - | skip: cosmetic | - |
| navigation/leftNavigation | `changeFriendsNav` | Overrides the tab of your friends list that you will be taken to when going to your friends page in the left navigation. | partial | layout.editor | ours: same | - |
| navigation/leftNavigation | `changeInventoryNav` | Overrides the tab of your inventory that you will be taken to when going to your Inventory page. | partial | layout.editor | ours: custom links can point at any tab | - |
| navigation/leftNavigation | `changeMessagesNav` | Overrides the section of your messages mailbox that you will be taken to when going to the Messages page. | partial | layout.editor | ours: same | - |
| navigation/leftNavigation | `favoritesNav` | Add user favorites item to the left navigation | have | layout.editor (custom links) | ours: same job | - |
| navigation/leftNavigation | `hideFriendsNotificationsCount` | Hide pending friend requests count | missing | - | skip: niche | - |
| navigation/leftNavigation | `hideMessagesNotificationsCount` | Hide unread message notifications count | missing | - | skip: niche | - |
| navigation/leftNavigation | `openDesktopAppNav` | Add "Open Desktop App" item to the left navigation to open the current page in the app | missing | - | skip: niche | - |
| navigation/leftNavigation | `showcaseExperienceEventsNav` | Showcase upcoming and ongoing followed experience events in the left navigation | missing | - | skip: events clutter in nav | apis/virtual-events/v1/virtual-events/my-events |
| navigation/topNavigation | `changeAvatarChatOptInNavbar` | Navigation item to change camera input in-experience opt-in status | missing | - | skip: settings page does it | voice/v1/settings/user-opt-in/avatarvideo |
| navigation/topNavigation | `changeJoinPrivacyNavbar` | Navigation item to change join privacy | have | home.privacy | ours: move into the gear menu (see Table B) | apis/user-settings-api/v1/user-settings |
| navigation/topNavigation | `changeOnlineStatusPrivacyNavbar` | Navigation item to change online status privacy | have | home.privacy | ours: same, gear menu | apis/user-settings-api/v1/user-settings |
| navigation/topNavigation | `changeVoiceOptInNavbar` | Navigation item to change voice opt-in status | missing | - | skip: settings page does it | voice/v1/settings/user-opt-in |
| navigation/topNavigation | `creatorDashboardNav` | Link to the Creator Dashboard instead of the Creator Hub in the navigation bar | partial | creator.gearItem | skip: ours has its own dashboard link | - |
| navigation/topNavigation | `customRobuxPrecision` | Custom Robux precision | have | ui.robuxExact | ours: exact on hover | economy/v1/user/currency |
| navigation/topNavigation | `disableSearchLandingNav` | Disable search landing in search bar | missing | - | skip: niche | - |
| navigation/topNavigation | `fastUserSearchNav` | Fast user search results in the search bar | have | search.users (Power Search) | ours: same job | users/v1/usernames/users |
| navigation/topNavigation | `hideWalletInNav` | Hide wallet balance next to Robux balance | missing | - | skip: niche | - |
| navigation/topNavigation | `pendingRobuxNav` | Show pending Robux count next to Robux balance | partial | transactions.panel (pending estimate) | skip: top-bar clutter | apis/transaction-records/v1/users/{id}/transaction-totals |
| navigation/topNavigation | `premiumStatusNavbar` | Navigation item to view premium status, expiration date, and other options | missing | - | skip: Roblox Plus pill is OOS; billing page shows it | premiumfeatures/v1/users/{id}/subscriptions/details |
| navigation/topNavigation | `removeNotificationAdvertisements` | Remove Marketplace advertisements in Notifications | partial | ui.hideAds | port: add the notification-tray ad selector to Hide ads | - |
| navigation/topNavigation | `robuxNavigationDevExCurrencyAmount` | Show DevExable currency amount | partial | money.mode (devex) | ours: DevEx hover covers it | apis/creator-devex-data-service/v1/devexEligibleRobux |
| navigation/topNavigation | `rosealSettingsInDropdown` | Show RoSeal settings in settings dropdown menu | have | settings.gearItem | ours: same job | - |
| navigation/topNavigation | `slashToSearch` | Focus the search bar when pressing the slash key (/) | partial | search.shortcut | skip: Ctrl+K covers it; "/" steals typing | - |
| navigation/topNavigation | `topNavigationCustomization` | Top navigation customization | have | layout.editor | ours: same job | - |
| notifications/general | `connectionActivityNotifications` | allows you to be notified about your Friends' activity | have | notify.friends | ours: ours has quiet hours + activity log | presence/v1/presence/users |
| notifications/general | `friendsLastSeen` | shows the last time a friend was seen online on their user profile page | partial | home.status, profileExtras.extras | port: record "last seen" in the once-a-minute presence check notify.friends already runs; show it on profiles | presence/v1/presence/users |
| notifications/general | `startUpNotifications` | Notifications upon startup or first time viewing a page on Roblox this session | missing | - | skip: RoSeal's own alerts (data.roseal.live/v2/alerts.json) | RoSeal backend |
| notifications/general | `tradeNotifications` | allows you to be notified about new trades and trade updates. | have | notify.trades | ours: same job | trades/v1/trades/* |
| users/friends | `handleFriendLinks` | allows you to generate one-time friend links for anyone to use to become your friend | missing | - | skip: Roblox app already makes friend links | apis/sharelinks/v1/create-link |
| users/friends | `improvedUserFriendsPage` | replaces the entire user friends page with a version made for and optimized by RoSeal | partial | friends.tools, friends.categorize, profileExtras.friends | port: port only "request sent date" + Trusted friends filter into the inline friend bar; ours already sorts/filters requests and has categories | friends/v1/my/friends/requests, friends/v1/users/{id}/friends/statuses |
| users/friends | `userFriendsMoreActions` | shows more actions like removing followers, blocking, unfollowing, and unfriending for users in the user's friend list p | partial | friends.bulkUnfriend | skip: bulk unfriend covers the main case | friends/v1/users/{id}/unfollow, apis/user-blocking-api |
| users/friends | `userJoinCheck` | blocks you from joining a user's server if you are unable to join it. | missing | - | skip: Roblox shows the error anyway | presence/v1/presence/users |
| users/inventory | `inventoryHideFreePurchasedPlaces` | Hide Free purchased places in user inventory "Purchased" category | missing | - | skip: niche | - |
| users/inventory | `inventorySortFilters` | User inventory sort filters | have | inventory.panel | ours: ours sorts by name/date/price/RAP + CSV | - |
| users/inventory | `viewInventoryItemObtainedDate` | the date that each item and badge was first obtained will be shown in the inventory | have | inventory.panel, items.owned | ours: acquired dates in our grid | inventory/v2/users/{id}/inventory |
| users/inventory | `viewItemFavoritedDate` | the date that you favorited an item will be shown in the inventory. | missing | - | skip: low value | catalog/v1/favorites/users/{id}/assets/{id}/favorite |
| users/inventory | `viewMoreInventoryFavoritesTypes` | View more types of items in the user inventory and favorites pages | partial | inventory.panel | skip: our grid already lists all categories | inventory/v1/users/{id}/categories |
| users/inventory | `viewUserSharedPrivateServers` | View the private servers that a user has shared with you in their inventory | missing | - | skip: Roblox inventory has Private Servers tab | games/v1/private-servers/my-private-servers |
| users/misc | `removeWhiteBackgroundFriendCarouselsDarkTheme` | Remove white background from friend carousels on dark theme | missing | - | skip: one CSS fix; only if seen on the real site | - |
| users/misc | `showDeletedUsersUsernames` | Show display names and user names of deleted users | have | friends.revealBanned | ours: ours also rebuilds avatars | users/v1/users |
| users/misc | `showOfflineStatusIcon` | Show Offline presence status icon for offline users | missing | - | skip: clutter | - |
| users/misc | `userOmniSearchOverridePageLimit` | Override the amount of results loaded at once in the users search page | missing | - | skip: Power Search covers user search | - |
| users/misc | `userPagesNewTitle` | adds the username of the viewed friends list, inventory, or favorites page for other users to the top of the page after  | missing | - | skip: tab title only | - |
| users/profile | `cancelFriendRequests` | Cancel outgoing friend requests | missing | - | port: Roblox web has no cancel for a sent request; one button, confirm | friends/v1/users/{id}/unfriend (Guess: cancels a pending request) |
| users/profile | `confirmRemoveConnection` | Show a confirmation modal before removing a friend | missing | - | port: tiny safety confirm before Unfriend on profiles | - |
| users/profile | `forceProfileFullBodyAvatarType` | forces all user profiles to use a certain avatar type | missing | - | skip: niche | - |
| users/profile | `improvedUserCurrentlyWearing` | uses RoSeal's version of the currently wearing section which adds Bundle thumbnails to the bottom right of items that ar | OOS | profile.wearing | OOS: profile Currently Wearing belongs to the other builder | avatar/v2/avatar/users/{id}/avatar |
| users/profile | `liveProfilePresenceUpdate` | Live user profile presence updates for all users | missing | - | skip: polling for little value | presence/v1/presence/users |
| users/profile | `pastUsernamesCount` | Show user past username count | missing | - | skip: Roblox already shows past usernames | users/v1/users/{id}/username-history |
| users/profile | `previewFilteredText` | checks if text will be filtered when "Save" is clicked when editing the user's profile description | missing | - | skip: niche | - |
| users/profile | `previewUserDeletedProfile` | you can preview a deleted user's profile | have | banned.profile | ours: ours shows avatar, games, 3D | users/v1/users/{id} |
| users/profile | `profilePlayerBadgesObtainedDates` | Show obtained dates for Experience Badges on user profile on hover | missing | - | port: hover date on profile badges; same awarded-dates call as games.badgeDate | badges/v1/users/{id}/badges/awarded-dates |
| users/profile | `removeFollowers` | adds a dropdown button on the profiles of users that are following you, which will force them to unfollow you if clicked | missing | - | skip: works by block + unblock: side effects on trades/messages | apis/user-blocking-api/v1/users/{id}/block-user, unblock-user |
| users/profile | `userBlockedScreen` | a screen will show up if you try to view the profile of a user that you have blocked | missing | - | skip: Roblox shows its own blocked state | apis/user-blocking-api/v1/users/batch-check-reciprocal-block |
| users/profile | `userProfileAddPadding` | Add padding between sections on the user profile page | missing | - | skip: cosmetic | - |
| users/profile | `userProfileEasterEggs` | Easter eggs on some user profiles | missing | - | skip: joke | - |
| users/profile | `viewUserProfileLocale` | View locale on user profile page | missing | - | skip: clutter | apis/user-profile-api (Guess) |
| users/profile | `viewUserProfilePortrait` | User profile button to switch between viewing portrait and full-body thumbnail | missing | - | skip: cosmetic | thumbnails/v1/users/avatar |
| users/profile | `viewUserPublishedAvatars` | View a user's published Avatars if you have access to post Avatars on the Marketplace | missing | - | skip: creator niche | apis/look-api/v1/users/{id}/looks |
| users/profile | `viewUserRAP` | View a user's total RAP on their profile | OOS | - | OOS: value on profiles belongs to the other builder (Rolimons value) | inventory/v1/users/{id}/assets/collectibles |