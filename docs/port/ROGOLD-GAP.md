# RoGold 2.1.2 -> ROXTRA gap audit (2026-12-17)

Source of the feature list: RoGold's own settings registry, parsed by script from `Roxtra-ref/rogold-deob/src/main-1.js:110591-113951` (217 entries, one row each below, in registry order). ROXTRA status was checked against the code in `src/` (settings in `src/shared/settings.ts`, the modules named), not against older docs. Value = how visible/useful it is to a player on today's site.

Status: **ported** (file + setting) · **partial** (what is missing in the note) · **missing** · **skipped-backend** (needs rogold.live) · **skipped (rule)** (RoGold branding, licence/paywall, or acts on the account in the background) · **n/a** (RoGold's own look/UI switches) · **impossible now** · **other agent** (avatar page or chat/floating buttons, owned by another agent today).

Counts: ported 77 · partial 29 · missing 44 · skipped-backend 11 · skipped (rule) 11 · n/a 21 · impossible now 1 · other agent 23 (total 217).

Built in this pass (2026-12-17): Game completion (re-port; the 2026-12-15 port and its files were missing from the tree), top-bar Robux balance precision, Items in this bundle (IDs + copy), new-message notifications.

## Missing, ranked (no backend needed, outside other agents' areas)
Trade Confirm Preview (high) and Trade Item Link Destination are open too but now belong to the trades agent; Power Search, communities and /transactions items likewise (marked in the table).
| Rank | RoGold feature | Value | Why it is still open |
|---|---|---|---|
| 1 | Dev Games (Home "Games you develop") + Quick Edit | med | Reported live 2026-12-15, not in the tree now; Home bundle is near its byte budget, so it must ship as a lazy module. |
| 2 | Sidebar modes (Tiny / Toggle / Hidden / Pinned) | med | CSS + one button; overlaps the layout editor (sidebar region). |
| 3 | Confirm Private Server Invites | med | Must catch Roblox's auto-launch of `privateServerLinkCode` links before it fires. |
| 4 | Discovery Roulette | med | Random game banner on Charts; data already loaded by the page. |
| 5 | Friends Presence Order (Home) | med | CSS order on friend tiles from the presence Home already reads. |
| 6 | Game card size / Lock scroll | med | CSS on Home and Charts; must avoid `:has()` over the 300-tile Home. |
| 7 | Voice Ban Indicator | med | Needs a logged-in shape check of the voice settings endpoint. |
| 8 | Age Verified Badge | med | Needs a public source for another user's age check. |
| 9 | Messages page redesign | med | Large page; the read/archive actions change the account. |
| 10 | Classic Clothing (UGC) Tester | med | Needs the avatar 3D stack (avatar agent). |
| 11 | Badges in own tab, badge paging, All-ages notice, Smaller thumbnail, Organizable tabs, Server detail in join popup, Private server friends preview | low | Small game-page extras. |
| 12 | Date format, Hide Robux bonus banner, Daily rewards popup, Clear archive, Trade item link destination, Top bar age group, Classic headshots/place icons, Calendar invitations, Trusted friend actions | low | |
| 13 | Whole-page redesigns (Search, Redeem, Community, Discover, Game, Marketplace, Game Pass) | low | Full SPA replacements; ROXTRA adds panels to Roblox's pages instead. |

## All 217 RoGold settings
| # | RoGold key (registry line) | RoGold group | ROXTRA status | ROXTRA file · setting | Value | Note |
|---|---|---|---|---|---|---|
| 1 | Homes (m1:110592) | Profile Page | skipped-backend | — | low | Avatar homes are RoGold's own feature (its backend and 3D homes); nothing on Roblox to read. |
| 2 | Avatar Image Border (m1:110600) | Profile Page | skipped-backend | — | low | Border cosmetics come from the RoGold shop/backend. |
| 3 | RoGold Badges (m1:110608) | Badges & Verification | skipped (rule) | — | low | RoGold branding and backend badges. |
| 4 | Next Milestone (m1:110615) | Badges & Verification | skipped (rule) | — | low | RoGold subscription milestone (licence/paywall). |
| 5 | Age Verified Badge (m1:110624) | Badges & Verification | missing | — | med | Roblox no longer exposes another user's age-check state publicly (RoGold reads it from its own profile data); needs a live check of what users/v1 returns before building. |
| 6 | Banned Users (m1:110631) | Profile Page | ported | content/banned.ts, bannedPanel.ts · banned.profile | high |  |
| 7 | GameCompletion ("Game Completion Tracker") (m1:110640) | Profile Page | ported | content/completion.ts, shared/completion.ts · completion.enabled (built 2026-12-17; the earlier port was missing from the tree) | high | Totals from public universe badge lists instead of RoGold's backend. |
| 8 | Creator Player Count (m1:110649) | Profile Page | ported | content/profileextras.ts · profileExtras.creator | med |  |
| 9 | Queue to Join (m1:110658) | Presence & Joining | ported | content/queuejoin.ts · queueJoin.enabled | med |  |
| 10 | ID Verified Badge (m1:110667) | Badges & Verification | partial | shared/usertags.ts · tags.verified | med | Roblox's own verified badge (hasVerifiedBadge) is tagged; RoGold's separate ID-verified state is not public. |
| 11 | Subplace Presence (m1:110674) | Presence & Joining | partial | content/home.ts · home.subplace | med | Home friend tiles only; not on profiles or the friends page. |
| 12 | Grouped Currently Wearing (m1:110683) | Profile Page | ported | content/profile.ts · profile.wearing, outfits.cost | high |  |
| 13 | Friendship Details (m1:110692) | Friends | ported | content/profileextras.ts · profileExtras.friends / profileExtras.extras | med |  |
| 14 | Trusted Friend Actions (m1:110701) | Friends | missing | — | low | Account-changing (send/accept/remove trusted friend); would need OFF + confirm. Roblox's own profile menu already has these for most users. |
| 15 | Friend Usernames (m1:110710) | Friends | ported | content/home.ts · home.usernames | med |  |
| 16 | Bulk Unfriend (m1:110717) | Friends | ported | content/friends.ts · friends.bulkUnfriend | med |  |
| 17 | FriendFinder ("Friend Finder") (m1:110724) | Friends | ported | content/friends.ts · friends.tools | med |  |
| 18 | Friend Types (m1:110731) | Friend Types | ported | shared/friendcat.ts · friends.categorize | med |  |
| 19 | Best Friends Section ("Separate Best Friends") (m1:110740) | Friend Types | ported | shared/friendcat.ts · friends.categorize (Best friends) | med |  |
| 20 | Custom Friend Types (m1:110747) | Friend Types | ported | shared/friendcat.ts · friends.categorize, friends.titles | med |  |
| 21 | Track Unfriend (m1:110756) | Friends | ported | content/friends.ts · friends.unfriendNotice | high |  |
| 22 | Friend Activity Log (m1:110763) | Friend Activity | ported | background/notify.ts, options/activity · notify.friends | med | Logged while friend notifications are on (RoGold logs separately). |
| 23 | Clear Activity Log (m1:110772) | Friend Activity | ported | options/activity.html | low |  |
| 24 | Modern Profile Statistics ("Profile Statistics with the Roblox look") (m1:110780) | Modern Roblox | n/a | — | — | RoGold look switch (RoGold vs Roblox look); ROXTRA always uses Roblox's look. |
| 25 | Modern Profile Level ("Level Bar with the Roblox look") (m1:110789) | Modern Roblox | n/a | — | — | Same; levels are backend. |
| 26 | Modern Friendship Details ("Friendship Details with the Roblox look") (m1:110798) | Modern Roblox | n/a | — | — | Look switch. |
| 27 | Modern Avatar Panel ("Avatar Panel with the Roblox look") (m1:110807) | Modern Roblox | n/a | — | — | Look switch. |
| 28 | Modern Currently Wearing ("Currently Wearing on Every Profile with the Roblox look") (m1:110816) | Modern Roblox | n/a | — | — | Look switch. |
| 29 | Modern Communities Panel ("Communities Panel with the Roblox look") (m1:110825) | Modern Roblox | n/a | — | — | Look switch. |
| 30 | Modern Game Completion ("Game Completion with the Roblox look") (m1:110834) | Modern Roblox | n/a | — | — | Look switch. |
| 31 | Modern Friend Details ("Friend Details with the Roblox look") (m1:110841) | Modern Roblox | n/a | — | — | Look switch. |
| 32 | Calendar invitations (m1:110852) | Calendar | missing | — | low | Writes a Roblox privacy setting (Plans invites); Roblox's own Privacy page has it. |
| 33 | Game Event Reminders ("Game event reminders") (m1:110873) | Calendar | ported | shared/discover.ts (event reminders) · discover.playlists | med |  |
| 34 | Avatar Anti-Tracking (m1:110880) | Tracking & Presence | skipped (rule) | — | low | Changes your avatar on a timer to dodge server snipers: acts on the account in the background; left out. |
| 35 | Presence Spoof (m1:110915) | Tracking & Presence | skipped (rule) | — | low | Overrides presence; risky, left out. |
| 36 | Privacy Audit Log (m1:110961) | Tracking & Presence | skipped (rule) | — | low | Log for the two features above. |
| 37 | StreamerMode ("Streamer Mode") (m1:110973) | RoGold Privacy | ported | shared/streamer.ts · streamer.preset (+ parts, hotkey) | high |  |
| 38 | Roblox Look ("Roblox look: use Roblox's normal look") (m1:110996) | Appearance | n/a | — | — | RoGold look switch. |
| 39 | Replay Tutorial ("Replay the tutorial") (m1:111009) | Appearance | n/a | — | — | RoGold onboarding. |
| 40 | Theme Creator Mode (m1:111019) | Appearance | partial | shared/themePack.ts · Theme packs (import/preview/export) | med | No visual click-to-edit theme creator. |
| 41 | Classic Ads (m1:111046) | Appearance | n/a | — | low | 2016-look extra for RoGold's classic theme. |
| 42 | Classic Headshots (m1:111055) | Appearance | missing | — | low | Old-style headshots in the classic look; cosmetic. |
| 43 | Classic Default Place Icons (m1:111065) | Appearance | missing | — | low | Cosmetic classic-look extra. |
| 44 | InterfaceAnimations ("Interface Animations") (m1:111077) | Appearance | partial | shared/theme.ts motion (ROXTRA's own UI) | low | Experimental in RoGold; ROXTRA animates its own panels only. |
| 45 | LighterVisuals ("Lighter Visuals") (m1:111087) | Appearance | partial | perf.reduceMotion | low | No blur/3D pause switch. |
| 46 | Always Animate Cosmetics (m1:111113) | Appearance | skipped (rule) | — | — | RoGold shop cosmetics. |
| 47 | Language (m1:111122) | Appearance | n/a | — | — | RoGold's own UI language. |
| 48 | Date Format (m1:111144) | Appearance | missing | — | low | ROXTRA uses the browser locale everywhere. |
| 49 | ShortLinks ("Short Links") (m1:111200) | Tools | skipped (rule) | — | low | Third-party ShortBlox/rblx.clothing service. |
| 50 | Robux Balance Precision (m1:111207) | Robux & Transactions | ported | content/navbal.ts, shared/navbal.ts · ui.robuxPrecision (built 2026-12-17) | high | Also ui.robuxExact (hover tip). |
| 51 | Modern Robux Precision ("Your Robux Balance Precision with Modern Roblox") (m1:111258) | Modern Roblox | n/a | — | — | Look switch (folded into ui.robuxPrecision). |
| 52 | Robux Bonus Selector ("Choose Robux Bonus Item") (m1:111267) | Robux & Transactions | skipped-backend | — | low | Session list from rogold.live (info/robuxBonusSessions). |
| 53 | Hide Robux Page Bonus Banner (m1:111276) | Robux & Transactions | missing | — | low | CSS hide on the Buy Robux page; unverified selector. |
| 54 | RobuxConversion ("Convert Robux to Currency") (m1:111288) | Robux & Transactions | ported | content/robuxconv.ts · money.mode, money.currency | med |  |
| 55 | QuickCopy ("Quick Copy") (m1:111368) | Tools | ported | background/contextmenu.ts · ui.contextMenu | med |  |
| 56 | Power Search (m1:111375) | Search | ported | content/powersearchUi.ts · search.enabled | high | Area now owned by another agent (top-bar search / Power Search). |
| 57 | Power Search Shortcut ("Power Search shortcut key") (m1:111384) | Search | ported | search.shortcut | med | Area now owned by another agent (top-bar search / Power Search). |
| 58 | Power Search History (m1:111419) | Search | ported | search.history | med | Area now owned by another agent (top-bar search / Power Search). |
| 59 | Power Search Dropdown ("Power Search Dropdown with Modern and Classic") (m1:111426) | Search | partial | search.button | low | ROXTRA opens its own window from the top-bar button; no inline dropdown under Roblox's box. Area now owned by another agent (top-bar search / Power Search). |
| 60 | Search Page Redesign (m1:111435) | Page Redesigns | missing | — | low | Whole-page SPA replacement (beta in RoGold). Area now owned by another agent (top-bar search / Power Search). |
| 61 | Transactions Page Redesign (m1:111445) | Page Redesigns | partial | content/transactions.ts · transactions.panel | med | Panel on Roblox's page (charts, filters, CSV, pending) instead of a full replacement. Area now owned by another agent (/transactions and revenue analytics). |
| 62 | Redeem Page Redesign (m1:111455) | Page Redesigns | missing | — | low | Redeems codes (account-changing); Roblox's page works. |
| 63 | Messages Page Redesign (m1:111465) | Page Redesigns | missing | — | med | Archive/read state page; large SPA. |
| 64 | Private Server Page Redesign (m1:111475) | Page Redesigns | partial | content/servers.ts · servers.private | low | Private servers block on game pages; no separate configure page. |
| 65 | Community Revenue Redesign (m1:111483) | Page Redesigns | partial | content/creatorUi.ts · creator.enabled (community money) | low | Area now owned by another agent (communities pages, list, admin and revenue). |
| 66 | Bulk Unblock (m1:111493) | Tools | ported | content/unblock.ts · account.bulkUnblock | med |  |
| 67 | Unpending Robux Estimate (m1:111502) | Robux & Transactions | ported | shared/unpending.ts · transactions.panel | med | Area now owned by another agent (/transactions and revenue analytics). |
| 68 | ViewPrivateServerSubscriptions ("View Private Server Subscriptions") (m1:111511) | Robux & Transactions | ported | content/transactions.ts · transactions.panel | med | Area now owned by another agent (/transactions and revenue analytics). |
| 69 | RoGold Chat (m1:111520) | Chat | other agent | — | med | Chat replacement; the chat/floating-button area belongs to another agent right now (ui.hideChat exists). |
| 70 | Disable Chat (m1:111529) | Chat | ported | ui.hideChat | med |  |
| 71 | Chat Closed Style ("Closed Chat Style") (m1:111536) | Chat | other agent | — | low | Owned by the chat/floating-button agent. |
| 72 | Chat Size (m1:111557) | Chat | other agent | — | low | Owned by the chat/floating-button agent. |
| 73 | Modern Roblox Chat ("Roblox's Chat with the Roblox look") (m1:111578) | Modern Roblox | n/a | — | — | Look switch. |
| 74 | Modern Round Chat Button ("Your Closed Chat Style with Modern Roblox") (m1:111585) | Modern Roblox | n/a | — | — | Look switch. |
| 75 | Modern White Chat Badges ("White Chat Badges with the Roblox look") (m1:111594) | Modern Roblox | n/a | — | — | Look switch. |
| 76 | Tiny Sidebar (m1:111603) | Top Bar & Sidebar | missing | — | med | Sidebar display mode; layout editor only orders/hides links. |
| 77 | Enable Sidebar Toggle (m1:111610) | Top Bar & Sidebar | missing | — | med | Collapse button for the left menu. |
| 78 | Sidebar Hidden ("Hide Sidebar") (m1:111619) | Top Bar & Sidebar | missing | — | med | Hide the left menu entirely. |
| 79 | Classic Sidebar Upgrade Button (m1:111628) | Top Bar & Sidebar | partial | ui.hideSidebarPromo / layout editor | low |  |
| 80 | Classic Sidebar Events (m1:111637) | Top Bar & Sidebar | partial | ui.hideSidebarPromo | low |  |
| 81 | Pinned Sidebar (m1:111646) | Top Bar & Sidebar | missing | — | low |  |
| 82 | Customizable Sidebar (m1:111653) | Top Bar & Sidebar | ported | content/layoutEditor.ts · layout.editor | med |  |
| 83 | Customizable Navbar (m1:111660) | Top Bar & Sidebar | ported | content/layoutEditor.ts · layout.editor | med |  |
| 84 | Classic Top Bar Profile ("Profile on Classic Top Bar") (m1:111669) | Top Bar & Sidebar | partial | retro.header | low |  |
| 85 | Top Bar Age Group ("Age Group in Top Bar") (m1:111678) | Top Bar & Sidebar | missing | — | low | Roblox shows the age bracket on the profile already. |
| 86 | Navbar RoGold Icon ("RoGold Icon in Top Bar") (m1:111687) | Top Bar & Sidebar | skipped (rule) | — | — | RoGold branding. |
| 87 | RoGold Ultimate Footer ("RoGold Footer") (m1:111694) | Top Bar & Sidebar | skipped (rule) | — | — | RoGold branding/upsell. |
| 88 | Voice Ban Indicator (m1:111701) | Top Bar & Sidebar | missing | — | med | Notice under your name when voice chat is suspended (voice settings API); needs a logged-in shape check. |
| 89 | Quick Previews (m1:111710) | Quick Previews | partial | content/peek.ts · peek.enabled | high | Users only; no group hover card. |
| 90 | Quick Preview Avatar (m1:111719) | Quick Previews | ported | peek.enabled (3D/outfits in the card) | med |  |
| 91 | Quick Preview Delay ("Quick Preview Delay (ms)") (m1:111726) | Quick Previews | ported | peek.delay | low |  |
| 92 | Multiple Accessories (m1:111736) | Avatar Editor | other agent | avatar.multiEquip | — | Avatar page: another agent owns it now (ported earlier as avatar.multiEquip). |
| 93 | AvatarFilters ("Avatar Filters") (m1:111743) | Avatar Editor | other agent | — | — | Avatar page: owned by another agent. |
| 94 | FestiveLogo ("Festive Roblox Logo") (m1:111762) | Appearance | skipped (rule) | — | low | RoGold holiday art. |
| 95 | GameCardSize ("Game Card Size") (m1:111771) | Game Lists | missing | — | med | Bigger/smaller game cards on Home and Charts (CSS). |
| 96 | WideLargeGameCards ("Wider Large Game Cards") (m1:111804) | Game Lists | missing | — | low |  |
| 97 | ArrowNavigators ("Arrow Navigators") (m1:111812) | Game Lists | n/a | — | — | Roblox's own carousels have arrows now. |
| 98 | LockScroll ("Lock Scroll") (m1:111819) | Game Lists | missing | — | low | Stops horizontal rows from stealing the mouse wheel. |
| 99 | XP Progress Popup (m1:111826) | Notifications | skipped-backend | — | — | RoGold levels/XP backend. |
| 100 | MessageNotifications ("Message Notifications") (m1:111836) | Notifications | ported | background/notify.ts, shared/msgnotify.ts · notify.messages (built 2026-12-17) | high | Count-first polling on the 5-minute alarm instead of RoGold's 30 s inbox read. |
| 101 | Event Tracker Alerts ("Event Tracker alerts") (m1:111843) | Notifications | skipped-backend | — | — | Ultimate + RoGold event tracker backend. |
| 102 | Friend Online Notifications (m1:111853) | Notifications | ported | background/notify.ts · notify.friends | med |  |
| 103 | Community Page Redesign (m1:112025) | Community Page | missing | — | low | Whole-page replacement. Area now owned by another agent (communities pages, list, admin and revenue). |
| 104 | Group Created Date (m1:112035) | Community Page | ported | content/groupextras.ts · groups.createdDate | med | Area now owned by another agent (communities pages, list, admin and revenue). |
| 105 | Group Place Visits (m1:112042) | Community Page | ported | content/groupextras.ts · groups.placeVisits | med | Area now owned by another agent (communities pages, list, admin and revenue). |
| 106 | Levels ("Show User Level") (m1:112051) | Layout | skipped-backend | — | — | RoGold levels backend. |
| 107 | Avatar Level Badge ("Level Badge on Avatars") (m1:112060) | Layout | skipped-backend | — | — | RoGold levels backend. |
| 108 | Welcome Text (m1:112069) | Layout | partial | home.greeting (adds a greeting) | low | No switch to hide Roblox's own welcome text. |
| 109 | Classic Home Name (m1:112076) | Layout | n/a | — | — | RoGold classic theme. |
| 110 | HomeLayout ("Home Layout") (m1:112093) | Layout | partial | layout.width | low |  |
| 111 | HomeFriendsLayout ("Home Friends Layout") (m1:112134) | Layout | ported | home.rows | med |  |
| 112 | Friends Presence Order ("Friends Order") (m1:112157) | Layout | missing | — | med | Order of in-Studio/in-game/online/offline friends on Home. |
| 113 | HomePinnedFriendsRow ("Separate Pinned Friends Row") (m1:112165) | Layout | partial | home.pins (pinned first) | low | Pinned first in the same row, not a separate row. |
| 114 | HomeFriendsScrollbarOnly ("Scroll Friends With Scrollbar") (m1:112174) | Layout | missing | — | low |  |
| 115 | Home Weekly Recap ("Weekly Recap Notice") (m1:112183) | Layout | skipped-backend | — | — | RoGold recap backend. |
| 116 | Home Page Sections ("Customize Sections") (m1:112190) | Layout | ported | content/homeSections.ts · home.customizeButton, layout.editor | high |  |
| 117 | Hidden Experiences (m1:112200) | Experience Rows | ported | discover.hide | med |  |
| 118 | Accurate Continue (m1:112210) | Experience Rows | ported | content/home.ts · home.continueAccurate | med |  |
| 119 | Private Games in Continue (m1:112217) | Experience Rows | ported | content/home.ts · home.continuePrivate | low |  |
| 120 | Online Visibility Toggle ("Online Visibility Quick Toggle") (m1:112226) | Privacy | ported | home.privacy | low |  |
| 121 | Join Privacy Toggle ("Join Privacy Quick Toggle") (m1:112233) | Privacy | ported | home.privacy | low |  |
| 122 | Daily Rewards Popup (m1:112242) | Daily Rewards | missing | — | low | Endpoint host unverified; opens a modal only. |
| 123 | Persistent Daily Rewards Popup ("Show Daily Rewards Until Claimed") (m1:112251) | Daily Rewards | missing | — | low |  |
| 124 | Modern Home Playtime ("Playtime with the Roblox look") (m1:112260) | Modern Roblox | n/a | — | — | Look switch (home.playtime exists). |
| 125 | Developer Panel (m1:112271) | Creator Tools | partial | content/creatorUi.ts · creator.enabled | med | Own read-only dashboard; RoGold's analytics/revenue come from its paid backend. |
| 126 | Dev Panel Group Blacklist (m1:112281) | Creator Tools | n/a | — | — | Hidden RoGold setting. |
| 127 | Classic Clothing Tester ("UGC Tester") (m1:112292) | Creator Tools | missing | — | med | /ugc-tester 3D try-on; needs the avatar 3D stack (avatar page agent). |
| 128 | Dev Games (m1:112302) | Your Games | missing | — | med | "Games you develop" row on Home: reported live on 2026-12-15 but not in the tree today. |
| 129 | Quick Edit (m1:112309) | Your Games | missing | — | med | Edit in Studio button on your own games. |
| 130 | DevForumSearch ("DevForum Search") (m1:112316) | Power Search Tabs | ported | search.devforum | med | Area now owned by another agent (top-bar search / Power Search). |
| 131 | MyGamesSearch ("My Games Search") (m1:112323) | Power Search Tabs | ported | search.mygames | med | Area now owned by another agent (top-bar search / Power Search). |
| 132 | DocsSearch ("Docs Search") (m1:112330) | Power Search Tabs | ported | search.docs | med | Area now owned by another agent (top-bar search / Power Search). |
| 133 | GroupFundNav ("Group Funds in Navbar") (m1:112337) | Creator Tools | partial | groups.fundsPill | low | Funds on community pages, not in the top bar. Area now owned by another agent (communities pages, list, admin and revenue). |
| 134 | Discover Page Redesign (m1:112457) | Discover Page | missing | — | low | Whole-page replacement. |
| 135 | Discovery Roulette (m1:112464) | Discover Page | missing | — | med | Random-game banner on Discover/Charts. |
| 136 | Discover Page Simple Mode (m1:112473) | Discover Page | missing | — | low |  |
| 137 | Enhanced Playlists (m1:112482) | Discover Page | ported | discover.playlists, discover.tilePlaylist | med |  |
| 138 | Game Page Redesign (m1:112491) | Game Page | missing | — | low | Whole-page replacement. |
| 139 | Smaller Game Page Thumbnail (m1:112500) | Game Page | missing | — | low | CSS only. |
| 140 | Save Private Server Invite Links ("Save private server invite links") (m1:112509) | Game Page | ported | servers.private | med |  |
| 141 | Private Server Quick Options ("Private server quick options") (m1:112518) | Game Page | partial | servers.private, servers.psRegen | low |  |
| 142 | Private Server Friends Preview ("Show friends who can join") (m1:112543) | Game Page | missing | — | low |  |
| 143 | Confirm Private Server Invites ("Confirm before joining private server links") (m1:112552) | Game Page | missing | — | med | Ask before a privateServerLinkCode link launches Roblox. |
| 144 | View Restricted Games (m1:112561) | Game Page | ported | games.restricted | med |  |
| 145 | Modern Classic Private Servers ("Classic Private Servers with the Roblox look") (m1:112571) | Modern Roblox | n/a | — | — | Look switch. |
| 146 | BetterBadges ("Better Badges") (m1:112580) | Badges | ported | games.badges (+ badgeSort, badgeDate, badgeOwnership, compactBadges) | med |  |
| 147 | BadgesInOwnTab ("Badges in their own tab") (m1:112587) | Badges | missing | — | low |  |
| 148 | BadgePaging ("Badge paging") (m1:112596) | Badges | missing | — | low |  |
| 149 | Event Tracker ("Use the Event Tracker") (m1:112605) | Badges | skipped-backend | — | — | Ultimate + backend. |
| 150 | Outfit Per Game (m1:112617) | Game Page | ported | content/outfitpergame.ts · avatar.outfitPerGame | low |  |
| 151 | TwitterFeed ("Twitter Feed") (m1:112626) | Reviews, Events & Media | impossible now | — | low | X embeds need X's own script and a login; no public feed. |
| 152 | GameMusic ("Top Songs") (m1:112635) | Reviews, Events & Media | missing | — | low | Top songs from the experience's audio; source endpoint not confirmed. |
| 153 | PinnedServers ("Pinned Servers") (m1:112644) | Server List | ported | servers.private (pin) | med |  |
| 154 | ServerBrowser ("Server Browser") (m1:112671) | Server List | ported | content/servers.ts · servers.enabled, servers.health, servers.region | high | City names from ROXTRA's own table, not rogold.live. |
| 155 | Quick Play (m1:112749) | Joining | ported | discover.quickPlay, servers.quick | high |  |
| 156 | Random Server Button (m1:112756) | Joining | partial | discover.tileRandom (tiles), servers.quick | med | Not as its own button next to Play. |
| 157 | Default Server Join Mode (m1:112765) | Joining | partial | servers.quick (menu) | low |  |
| 158 | Preferred Server Region (m1:112804) | Joining | partial | servers.region (Join closest) | low | RoGold's region list is backend. |
| 159 | ServerDetailModal ("Show more details in game join popup") (m1:112976) | Joining | missing | — | low | Extra details in Roblox's join popup. |
| 160 | OrganizableTabs ("Organizable Tabs") (m1:113009) | Game Page | missing | — | low |  |
| 161 | View Subplaces (m1:113016) | Game Page | ported | games.subplaces | med |  |
| 162 | Playtime Tracking (m1:113023) | Playtime | ported | background/playtime.ts · playtime.track | med |  |
| 163 | Live Update (m1:113030) | Game Page | missing | — | low | Polls game stats; against the no-polling rule unless throttled. |
| 164 | RecentServers ("Recent Servers") (m1:113037) | Server List | ported | servers.recent | med |  |
| 165 | PlaytimeHeatmap ("Playtime Heatmap") (m1:113046) | Playtime | ported | options/playtime · playtime.chip | med |  |
| 166 | GameReviews ("Game Reviews") (m1:113055) | Reviews, Events & Media | skipped-backend | — | — | RoGold reviews backend. |
| 167 | Event RSVP Counts (m1:113064) | Reviews, Events & Media | ported | shared/discover.ts (virtual-events rsvps counters) | med |  |
| 168 | All-Ages Review Notice (m1:113071) | Game Page | missing | — | low |  |
| 169 | Hidden Badges (m1:113080) | Badges | partial | games.badges | med | Compare with RoGold's awarded-dates batching not done. |
| 170 | GameCardHoverButtons ("Game Card Hover Buttons") (m1:113089) | Game Cards & Lists | ported | content/tileButtons.ts · discover.tileButtons + 7 sub-switches | high |  |
| 171 | Paid Access Price (m1:113110) | Game Cards & Lists | ported | games.paidPrice | med |  |
| 172 | BlockedGameKeywords ("Blocked Game Keywords") (m1:113117) | Game Cards & Lists | ported | discover.hide | med |  |
| 173 | Marketplace Page Redesign (m1:113129) | Page Redesigns | missing | — | low | Whole-page replacement. |
| 174 | Game Pass Page Redesign (m1:113139) | Page Redesigns | missing | — | low | Whole-page replacement. |
| 175 | Emote Hover Preview (m1:113149) | Browsing | ported | content/emotePreview.ts · items.hover | med |  |
| 176 | Asset Hover Preview (m1:113156) | Browsing | ported | content/cardPreview.ts · items.hover | med |  |
| 177 | Marketplace Analysis (m1:113183) | Item Page | ported | item.insights (from Roblox resale data) | high | RoGold's demand/risk scores are backend; ROXTRA computes its own from resale data. |
| 178 | View Hidden Items (m1:113192) | Item Page | ported | items.hidden | med |  |
| 179 | Price Floor (m1:113201) | Item Page | ported | items.priceFloor | med |  |
| 180 | Parent Bundle (m1:113208) | Item Page | ported | items.bundles | med |  |
| 181 | Balance After Purchase (m1:113215) | Item Page | ported | buy.balanceAfter | high |  |
| 182 | Last Worn (m1:113222) | Item Page | ported | items.owned | med |  |
| 183 | Bundle Item IDs (m1:113229) | Item Page | ported | shared/bundleids.ts · items.bundleIds (built 2026-12-17) | med |  |
| 184 | Item Notifier (m1:113236) | Watching | partial | notify.items | med | Price drop / back on sale / resale for watched items; no new-release watch for UGC creators. |
| 185 | Manage Item Watches ("Item Watches") (m1:113293) | Watching | ported | Activity page / item Watch button | low |  |
| 186 | Inventory Page Redesign (m1:113303) | Inventory Page | partial | inventory.panel | med | Panel, not a full page replacement. |
| 187 | Favorites Page Redesign (m1:113313) | Favorites Page | partial | inventory.panel, inventory.unfavorite | low |  |
| 188 | Archive Items (m1:113323) | Archive | ported | inventory.archive | med |  |
| 189 | Clear Archive (m1:113332) | Archive | missing | — | low | No one-click clear-all of the archive. |
| 190 | Avatar Page Redesign (m1:113342) | Avatar Page | other agent | — | — | Avatar page: another agent. |
| 191 | New Avatar Editor ("Use the New Avatar Editor") (m1:113352) | Avatar Page | skipped (rule) | — | — | Ultimate-gated in RoGold; avatar page owned by another agent. |
| 192 | Avatar Auto Save ("Auto Save Avatar Changes") (m1:113365) | Avatar Page | other agent | — | — | Avatar page: another agent. |
| 193 | Wear Outfit Backgrounds (m1:113374) | Avatar Page | other agent | — | — | Avatar page: another agent. |
| 194 | AvatarAnimatedRenderer ("3D Animated Avatar") (m1:113381) | 3D Rendering | other agent | avatar.studio3d / item3d | — | 3D renderer options: avatar agent. |
| 195 | AvatarParticleEmitters ("Particle Effects") (m1:113390) | 3D Rendering | other agent | — | — | 3D renderer: avatar agent. |
| 196 | AvatarAttachmentEffects ("Beams, Trails and Lights") (m1:113397) | 3D Rendering | other agent | — | — | 3D renderer: avatar agent. |
| 197 | AvatarDefaultAnimation ("Default Animation") (m1:113406) | Animation & Movement | other agent | — | — | 3D renderer: avatar agent. |
| 198 | AvatarAnimationSpeed ("Animation Speed") (m1:113445) | Animation & Movement | other agent | — | — | 3D renderer: avatar agent. |
| 199 | AvatarAntialiasing ("Antialiasing") (m1:113482) | 3D Rendering | other agent | — | — | 3D renderer: avatar agent. |
| 200 | AvatarShadows ("Shadows") (m1:113491) | 3D Rendering | other agent | — | — | 3D renderer: avatar agent. |
| 201 | AvatarAutoRotate ("Auto Rotate") (m1:113498) | Animation & Movement | other agent | — | — | 3D renderer: avatar agent. |
| 202 | AvatarShowGround ("Show Ground") (m1:113543) | 3D Rendering | other agent | — | — | 3D renderer: avatar agent. |
| 203 | AvatarWalkMode ("Walk Mode") (m1:113550) | Animation & Movement | other agent | — | — | 3D renderer: avatar agent. |
| 204 | Outfit Rotator (m1:113557) | Avatar Page | ported | content/outfitrotator.ts · avatar.rotator | low |  |
| 205 | Enforce Roblox Avatar Limits (m1:113566) | Avatar Page | other agent | avatar.accessoryCap | — | Avatar page: another agent. |
| 206 | AvatarLayeredClothingMode ("Layered Clothing Mode") (m1:113575) | 3D Rendering | other agent | — | — | 3D renderer: avatar agent. |
| 207 | AvatarSky ("Sky Background") (m1:113595) | 3D Rendering | other agent | — | — | 3D renderer: avatar agent. |
| 208 | Experience & Interface (m1:113694) | Trading Interface | partial | trades.insights, trades.pills | med | Interface complexity levels not copied; values from Rolimons. Area now owned by another agent (trades pages and trade tools). |
| 209 | Value Display (m1:113727) | Trading Interface | partial | trades.rolimons, trades.valueBasis | med | RoGold values are backend; Rolimons used. Area now owned by another agent (trades pages and trade tools). |
| 210 | Display Options (m1:113780) | Trading Interface | partial | trades.risk, trades.completedDate, trades.recentItems | med | Area now owned by another agent (trades pages and trade tools). |
| 211 | Trade Item Link Destination (m1:113808) | Trading Interface | other agent | — | low | Rolimons links exist on rows; no choice of destination. Area now owned by another agent (trades pages and trade tools). |
| 212 | Trade Poison Risk ("Show Poison Risk") (m1:113825) | Trading Interface | skipped-backend | — | — | RoGold backend analysis. Area now owned by another agent (trades pages and trade tools). |
| 213 | Trade Notifications (m1:113834) | Incoming Trades | ported | notify.trades | med | Area now owned by another agent (trades pages and trade tools). |
| 214 | Trade Confirm Preview (m1:113841) | Trading Interface | other agent | — | high | Shows both sides with values inside Roblox's accept/decline dialog. Needs the real trade page DOM (owner's account has no trades to check against). Area now owned by another agent (trades pages and trade tools). |
| 215 | Block From Trades (m1:113850) | Incoming Trades | ported | trades.blockUser | med | Area now owned by another agent (trades pages and trade tools). |
| 216 | Trade Automation (m1:113857) | Automation | ported | shared/tradeRules.ts · trades.rules, trades.live | med | Dry run first; never automatic. Area now owned by another agent (trades pages and trade tools). |
| 217 | Trade Automation Audit Log (m1:113942) | Automation | ported | content/trades.ts (audit log) | low | Area now owned by another agent (trades pages and trade tools). |
