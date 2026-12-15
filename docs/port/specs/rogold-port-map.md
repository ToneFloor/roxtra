# RoGold 2.1.2 port map (research only, no code written)

Source: `D:\AI Programs\Roxtra-ref\rogold-deob\src` (main-1.js 295,581 lines; main-2.js 23,711; background.js 69,069; `main-deferred/chunk-N.js`). Rules: `docs/port/ROGOLD-PORT-LOG.md` (header line in every derived file, no rogold.live calls, no licence/paywall code, rewrite helpers onto `api.ts`/`dom.ts`/`settingsCore.ts`). Nothing below touches the "40% method".
Method: settings registry parsed by script (main-1.js:110591-113951, object `eT`, 10 categories, 217 entries); usage sites = grep of the key string plus its enum alias (enum block main-1.js:199xxx-200030, e.g. `t.BannedUsers` at 200027); endpoints from the zod `(0, N.endpoint)` definitions (754 total; Roblox ones at main-1.js:24504-126700, 31680-32686 avatar v4, 104922-105100 transaction-records). Legend: `m1`=main-1.js, `m2`=main-2.js, `cNNN`=main-deferred/chunk-NNN.js, `:N` first line, `+k` = k more sites. Flags: `T:Ult`/`T:DevEd` = registry `tier` (Ultimate / Developer Edition), `beta`, `exp`, `hidden`, `B` = needs RoGold backend (confirmed from code), `B?` = backend suspected (UNVERIFIED), `list` = toggleWithList with sub-options, default shown is `enabled`.

## 0. How RoGold gates and calls its backend (read before porting anything)
- Backend base: `https://www.rogold.live/api/` m1:26733 (`Ae`), helper `Wt` m1:26793 (exported as `hb`; adds `X-Extension-Version`, `credentials: include`). Other bases: `al` m1:200033, `qz` m1:139181 (`/trading/market/:assetId`, `/trading/market/bulk`, `/trading/bulk/:itemIds` = RoGold value/analysis data, m1:139223-139330), outfits `fr` m1:33355 (15 endpoints: create/edit/search/favorite/apply/render, m1:33356-33572), `Fn` m1:33694 (drafts, wishlist, private-outfits, m1:33756-33840), `/api/games/featured` m1:90081, themes `Nt` m1:169241, playtime sync `/playtime/{heartbeat,summary,games,insights,activity,recap,weekly-recap,export,import,stats,heatmap}` m1:146626-146891 and m1:289838-289990, `info/{places,server_region,server_cities,mostPlayedGames,leaderboard,robuxBonusSessions,greetings,feature_releases,bannerlist}`, `games/servers/:id[/locate|/regions]` m1:145312-145350, `profile/`, `profile/badges`, `users/{logout,unlink}`, `store/billing`, `develop/download`, `community-picks/`, `advent-calendar*`, `feedback`, `account/settings`. Remaining rogold.live strings are only links/assets (m1 lines 29444, 43864, 45566, 79269, 95133, 106555, 108222, 123910, 164046, 168830, chunk-260:782-15912, m2:18199, m2:19557).
- Licence/tier code (AVOID, all of it): tier list `["free","ultimate","developer"]` m1:91949, default tier "free" m1:27344, tier compare `Nc` (re-exported m1:3593 and m1:143587; definition UNVERIFIED), `isPremiumUser` parse m1:27589-27598, (zod `hasPremiumBenefit`/`isPremium` m1:55098/55125 are Roblox profile-API fields, NOT RoGold licence code), upsell table m1:171974-172205 (+`wz` m1:171940), auth/passport m1:79269, m1:91600-91696 (`rogold.live/auth/callback`), `auth-callback.js`, `desktop-sign-in.js`, `chunk-257` account hub, `chunk-272` milestones. About 72 `Nc("ultimate"|"developer"|"free")` checks sit in feature code (m1:17, m2:7, c210:7, c118:5, c265:5, c98:5, c251:4, others 1-3), e.g. trade value UI c232 (`Ne`), so feature code must be read with those branches stripped.
- Three page-level helpers worth knowing: `hiddenItemGuard.js` (150 lines, MAIN-world, document_start), `pageTrafficGate.js` (135), `framePollGuard.js` (137), `mainWorldBroker.js` (24k lines of bundled bridge, ignore).

## 1. Complete settings list (152 rows; 217 settings, 65 merged into 10 family rows)
Columns: key (/enum alias) | group | default | flags | usage sites | one-line description. Not found by key string = blank usage (accessed some other way). Registry line of each entry = grep the key in m1:110591-113951.

| Key | Group | Default | Flags | Usage | Description |
|---|---|---|---|---|---|
| Homes/t.Homes | Profile Page | true | beta | m1:285902 c276:11318+1 c290:2699 | See yours and others avatar homes on the profile page. |
| Avatar Image Border/t.AvatarImageBorder | Profile Page | true |  |  | Toggles the customizable border around your avatar image. |
| RoGold Badges/t.RoGoldBadges | Badges & Verification | true | B? | c244:3701 c276:12961 | Toggles the RoGold badges display on the profile page. |
| Next Milestone | Badges & Verification | true | B | c272:62 | Shows the next RoGold subscription milestone, and how long until it… |
| Age Verified Badge | Badges & Verification | true |  | c276:12964 | Shows an 18+ age verified badge next to the name on profiles. |
| Banned Users/t.BannedUsers | Profile Page | true |  | m1:214458 c193:2213+1 c276:15702 | Adds the ability to view banned users' profiles from… |
| GameCompletion | Profile Page | true |  | c276:11319 | Shows a game completion tracker on profiles to view badge progress… |
| Creator Player Count | Profile Page | true |  | c276:12965 | Shows how many people are playing a user's experiences right now,… |
| Queue to Join | Presence & Joining | true |  | m1:122154+1 c276:12967+2 | Adds a Queue to Join button to profiles that joins someone as soon as… |
| ID Verified Badge | Badges & Verification | true |  | c276:12966 | Shows a badge next to the name of users who have verified their ID… |
| Subplace Presence | Presence & Joining | true |  | c153:307 c197:500 | Names the exact place someone is in when they are playing a subplace… |
| Grouped Currently Wearing | Profile Page | true |  | c276:12969 | Groups Currently Wearing into accessories, clothing, body and… |
| Friendship Details | Friends | true |  | c276:9527 | On a friend's profile, shows when they were last online, and a small… |
| Trusted Friend Actions | Friends | true |  | c276:12968 | Adds trusted friend requests, accepting and removing to the profile… |
| Friend Usernames | Friends | true |  | c197:498 | Shows each friend's @username under their display name on the home page. |
| Bulk Unfriend/t.BulkUnfriend | Friends | true |  | m1:206382 c193:1837+3 | Allows you to unfriend multiple users at once in your friends list. |
| FriendFinder | Friends | true |  | c193:10022 | Adds sorting and filters to the friend requests page. |
| Friend Types | Friend Types | true |  | c193:2214+2 c246:250 c260:15310 | Enables friend type labels and categorization for your friends… |
| Best Friends Section | Friend Types | false | T:Ult | m1:292490 |  |
| Custom Friend Types | Friend Types | true |  | c193:9954 | Allows you to create and manage custom friend types in addition to… |
| Track Unfriend/t.TrackUnfriend | Friends | true |  | m1:148593 | Show a notification when someone unfriends you. |
| Friend Activity Log | Friend Activity | true |  | m1:176011 | Track your friends' recent game and Studio sessions |
| Clear Activity Log | Friend Activity |  |  | m1:206700+1 | Remove all tracked friend activity from your browser. |
| Modern * (13: Profile Statistics, Profile Level, Friendship Details, Avatar Panel, Currently Wearing, Communities Panel, Game Completion, Friend Details, Robux Precision, Roblox Chat, Round Chat Button, White Chat Badges, Home Playtime, Classic Private Servers) | Modern Roblox | false | | c276:11269-12972, m1:155051-155053, c244:7069, c210:29046 | Show the matching RoGold panel while the "Roblox look" is on (switches between RoGold look/Classic/Roblox look) |
| Calendar invitations | Calendar | friends |  | c260:13352 | Choose who can invite you to Plans and availability meets. |
| Game Event Reminders | Calendar | false |  |  | Send a notification shortly before a Roblox game event you follow… |
| Avatar Anti-Tracking | Tracking & Presence | list/false |  | m1:206333 | Periodically nudges your avatar's headshot thumbnail by an… |
| Presence Spoof | Tracking & Presence | list/false |  | m1:206340 | Override the presence Roblox reports for your account |
| Privacy Audit Log | Tracking & Presence |  |  | m1:93694+1 | Shows recent failures and state changes from the privacy workers |
| StreamerMode |  | list/false |  | m1:38886+3 c260:15245+1 | Hides personal details across Roblox and RoGold while you stream,… |
| Roblox Look | Appearance |  |  |  | Switch between the RoGold look, Classic Roblox and the Roblox look,… |
| Replay Tutorial | Appearance |  |  |  | Take the first-run tour of RoGold again from the start |
| Theme Creator Mode | Appearance | visual |  | m1:186130 | Visual lets you click parts of the preview to edit them |
| Classic theme bits (Classic Ads, Classic Headshots, Classic Default Place Icons) | Appearance | false | | m1:195712, 147770, c153:53 | 2016-look extras |
| InterfaceAnimations | Appearance | false | exp | m1:151270+1 | Animate the extension as you use it |
| LighterVisuals | Appearance | auto |  | m1:151142+1 | Turns off background blur, keeps cosmetic effects still and pauses 3D… |
| Always Animate Cosmetics | Appearance | false |  | m1:275147 | Keep RoGold Shop cosmetic previews (borders, name effects) animating… |
| Language | Appearance | (var) |  | m1:138888+1 | The language RoGold uses |
| Date Format | Appearance | language |  | m1:48543 | How RoGold writes dates, such as join dates, badge dates and creation… |
| ShortLinks | Tools | false |  | c147:86 c172:15008 c230:13077 | Adds a button to copy a short link of the page using the ShortBlox… |
| Robux Balance Precision | Robux & Transactions | 2 |  | m1:163043 | How many digits the top bar shows for a large Robux balance, such as… |
| Robux Bonus Selector | Robux & Transactions | true | B(sessions) | m1:194650 | When buying Robux, lets you choose which free bonus item or game pass… |
| Hide Robux Page Bonus Banner | Robux & Transactions | false |  | m1:147824 | Hides the experience banner above the bonus item packages on the Buy… |
| RobuxConversion | Robux & Transactions | list |  | m1:148294+5 c151:96 c233:52 | Pick a conversion rate, and your currency of choice |
| QuickCopy | Tools | false |  | m1:148583+1 c260:13597 | Quick copy IDs from the browser context menu. |
| Power Search | Search | true |  | m1:160358+5 m2:3735 | Enhances the search bar to provide you with immediately relevant… |
| Power Search extras (Shortcut, History, Dropdown) | Search | none/true/true | | m1:159001, 162938-162945 | Single-key shortcut, history, dropdown under top-bar box |
| Page Redesigns (Search, Transactions, Redeem, Messages, Private Server, Community Revenue, Community Page, Discover, Game Page, Marketplace, Game Pass, Inventory, Favorites, Avatar) | Page Redesigns | true | | m1:152451-152480 (routing table), m1:152849-152988 (loaders), m1:207281-207372 (cmd list) | Whole-page SPA replacements (beta); routing in m1:152451-152480 |
| Bulk Unblock | Tools | true |  | c257:669+3 | Adds selection to your blocked users list in Roblox settings so you… |
| Unpending Robux Estimate | Robux & Transactions | true |  | c151:2500 | Estimates how many of your pending Robux, and a community you manage,… |
| ViewPrivateServerSubscriptions | Robux & Transactions | true |  | c151:184 | Allows you to view your active private server subscriptions on the… |
| Chat (RoGold Chat, Disable Chat, Chat Closed Style, Chat Size) | Chat | true/false/circle/standard | | m1:148742, 153809-155108, 207019-207026 | Replacement chat widget on platform-chat-api (apis.roblox.com), size and closed style |
| Top Bar & Sidebar (13: Tiny Sidebar, Enable Sidebar Toggle, Sidebar Hidden, Pinned Sidebar, Customizable Sidebar/Navbar, Classic Sidebar Upgrade Button/Events, Classic Top Bar Profile, Top Bar Age Group, Navbar RoGold Icon, RoGold Ultimate Footer, Voice Ban Indicator) | Top Bar & Sidebar | mixed | | m1:162946-166257, m1:168750-172112 | Sidebar/navbar modes, editor, age-group pill, voice-ban notice |
| Quick Previews | Quick Previews | true |  | m1:172152+2 c260:15319 | Shows a preview card when you hover a user or group, including on… |
| Quick Preview Avatar | Quick Previews | true |  | m1:177939 c287:656 | Shows the 3D avatar when hovering over user links in Quick Previews. |
| Quick Preview Delay | Quick Previews | 0 |  | m1:177940 | How many milliseconds to wait after you hover a user or group link… |
| Avatar Editor tools (Multiple Accessories, Enforce Roblox Avatar Limits, AvatarFilters) | Avatar Editor | true/true/list | | c97:3781-3782 | Equip beyond 10 accessories / 5 layers, filter items by price/creator/keyword |
| FestiveLogo | Appearance | true |  |  | During holidays or other festive periods, the Roblox logo might be… |
| Game list display (GameCardSize, WideLargeGameCards, ArrowNavigators, LockScroll) | Game Lists | standard/false/true/false | | m1:147797, 175191-175249, c169:2205 | Card size, carousel arrows, scroll lock |
| XP Progress Popup | Notifications | true | beta B? | m1:148758 | Shows a popup after playing any game, displaying your leveling… |
| MessageNotifications | Notifications | true |  | m1:175174 | Shows a notification when you receive a new message. |
| Event Tracker Alerts | Notifications | true | T:Ult B? | m1:282034 | Notifies you about new events, events ending soon and events you… |
| Friend Online Notifications | Notifications | list | T:Ult | m1:172059+1 | Receive a sound and/or toast notification when selected friends come… |
| Group Created Date | Community Page | true |  | c172:15010 | Adds the ability to view the created date of groups. |
| Group Place Visits | Community Page | true |  | c172:15009 c276:10647 | Adds the ability to view the place visits of groups. |
| Levels/t.Levels | Layout | true | B? | m1:164369+3 c244:3604 c276:8194+2 | Shows your level on the home page and on profiles |
| Avatar Level Badge | Layout | true | B? | c153:52 c193:2212 | Shows the level number on the corner of avatars on the home page,… |
| Welcome Text | Layout | true |  | m1:170790+2 c244:3630 | Toggles the welcome text on the home page. |
| Classic Home Name | Layout | username |  | m1:166170 | Choose which of your names the sidebar shows while a Classic theme is… |
| Home friends layout (HomeLayout, HomeFriendsLayout, Friends Presence Order, HomePinnedFriendsRow, HomeFriendsScrollbarOnly) | Layout | normal/scroll/-/false/false | | m1:170777, c244:6400-6402, c246:275, c193:3543 | Home width, friends rows, presence order, pinned row |
| Home Weekly Recap | Layout | false | B | c244:3463 | Shows a notice on the home page when your weekly recap is ready |
| Home Page Sections | Layout |  |  | m1:287852 | Manage the sections displayed on your home page |
| Hidden Experiences | Experience Rows |  |  | m1:172186 c170:96 c244:5636+1 | Experiences you hide from your home page recommendations are kept on… |
| Accurate Continue | Experience Rows | true | B? | m1:195586 c244:7070+1 | Orders the Continue row by when you last played each experience. |
| Private Games in Continue | Experience Rows | true | B? | m1:195593 c244:7088+1 | Adds private experiences you played in the last 30 days, such as your… |
| Online Visibility Toggle | Privacy | false |  | c244:5682 | Shows a button on the home page to quickly change who can see your… |
| Join Privacy Toggle | Privacy | false |  | c244:5471+1 | Shows a button on the home page to quickly change who can join you in… |
| Daily Rewards Popup | Daily Rewards | false |  | m1:198620 | Automatically opens the daily rewards modal on the home page when you… |
| Persistent Daily Rewards Popup | Daily Rewards | true |  | m1:198579 c290:2857 | Keeps reopening the daily rewards modal in the shop until you claim… |
| Developer Panel | Creator Tools | true | T:DevEd B | m1:120591+6 m2:3361 c181:19308+4 | Adds a portfolio dashboard at /dev-panel with live stats, revenue and… |
| Dev Panel Group Blacklist | Creator Tools |  | hidden | c143:223 | Groups whose games are excluded from the Developer Panel |
| Classic Clothing Tester | Creator Tools | true | beta | m1:152454+1 c121:3902 | Adds a creator tool at /ugc-tester that tries clothing templates,… |
| Dev Games | Your Games | true |  | c244:1734 | Show the games you develop, on the home page. |
| Quick Edit | Your Games | true |  | m1:148363+1 | Adds a quick edit button to developer games. |
| DevForumSearch | Power Search Tabs | true |  | m1:158914+1 | Adds DevForum search tab to Power Search |
| MyGamesSearch | Power Search Tabs | true |  | m1:159060 | Adds a tab to search your games to Power Search |
| DocsSearch | Power Search Tabs | true |  | m1:158913 | Adds a tab to search Roblox Creator Documentation to Power Docs |
| GroupFundNav | Creator Tools | list |  | m1:145811+3 | Shows the group funds in the navbar. |
| Discovery Roulette | Discover Page | true |  | c207:2379+3 | Shows the Discovery Roulette banner on the discover page, which picks… |
| Discover Page Simple Mode | Discover Page | false |  | c207:2374 | Simplifies the discover page to only show the games, and not the top bar |
| Enhanced Playlists | Discover Page | true |  | m1:204595+1 | Enhanced playlist system with multiple collections, hover overlays,… |
| Smaller Game Page Thumbnail | Game Page | false |  | c210:12903 | Shrinks the thumbnail at the top of a game page so the like and… |
| Save Private Server Invite Links | Game Page | true |  | m1:294739 | Keeps each private server link you open in that game's saved private… |
| Private Server Quick Options | Game Page | list/true |  | c210:29047 | Choose which settings appear on your private server cards. |
| Private Server Friends Preview | Game Page | true |  | c210:29054 | Shows your friends' avatars next to Friends can join on your private… |
| Confirm Private Server Invites | Game Page | true |  | m1:294740 | Asks before joining when you open a private server link |
| View Restricted Games | Game Page | false |  | m2:21539 | Render the game page for banned or under-review games instead of… |
| BetterBadges | Badges | true |  | c210:25663+1 | Adds a better badge display on the game page. |
| BadgesInOwnTab | Badges | false |  | c210:25664+1 | Show badges in a Badges tab on the game page instead of in the About tab |
| BadgePaging | Badges | true |  | c210:4493 | Show the expanded badge list one page at a time, with Previous and… |
| Event Tracker | Badges | false | T:Ult beta B? | m1:87006+6 c183:688+3 | Add the Event Tracker while it is in beta: a directory of Roblox… |
| Outfit Per Game | Game Page | false | B? | m1:172675+2 m2:21603 c118:11771+2 | Assign a saved outfit to a game from its page, and switch to it… |
| TwitterFeed | Reviews, Events & Media | true |  | c210:25671 | Show the developer's latest posts from X on the game page, when an X… |
| GameMusic | Reviews, Events & Media | true |  | c210:25673 | Show the top songs featured in an experience on its game page,… |
| PinnedServers | Server List | list/true |  | m1:212955 c169:640+1 c207:244 | Pins your private servers to the top of the servers list |
| ServerBrowser | Server List | list | B(regions) | m1:171948 c210:7825 | Replaces Roblox's server list with a RoGold version with ping… |
| Quick Play | Joining | true | B(regions) | m1:148333+4 c169:273 | Adds a quick play button to games. |
| Random Server Button | Joining | true | B? | c169:1994 c210:12902+1 | Adds a "Random" button next to the Play button that joins a random… |
| Default Server Join Mode | Joining | roblox | B? | m1:145129+2 | Choose how you want to join games by default when using Quick Play or… |
| Preferred Server Region | Joining | Ashburn | B | m1:145187+1 c169:686 | Select the datacenter location you want to join when using "Specific… |
| ServerDetailModal | Joining | list/true |  | m1:173064 | Shows more details in the popup shown when joining a game |
| OrganizableTabs | Game Page | false |  | c210:25658 | Allows you to organize the tabs on the game page. |
| View Subplaces | Game Page | true |  | c210:25659 | Adds the ability to view subplaces on the game page. |
| Playtime Tracking | Playtime | true | B(heartbeat) | m1:149826+1 m2:14004+2 | Track your playtime on the site. |
| Live Update | Game Page | true |  | c210:26277 | Automatically updates statistics (active, favorites, visits) on the… |
| RecentServers | Server List | true |  | m1:149755+6 c210:6814+1 | See your 3 most recently played servers for each game, kept on this… |
| PlaytimeHeatmap | Playtime | true | B? | c210:25661 | Display a GitHub-style heatmap showing your playtime activity over… |
| GameReviews | Reviews, Events & Media | true | B? | c210:25672 | Adds a Reviews tab to game pages where you can rate, write, and read… |
| Event RSVP Counts | Reviews, Events & Media | true |  | c159:79 | Shows how many people are going to each of an experience's events. |
| All-Ages Review Notice | Game Page | true |  | c210:12824 | Shows a notice on the game page while Roblox is reviewing an… |
| Hidden Badges | Badges | true |  | m1:172036 c210:4492 | Shows badges you earned that the experience has since hidden, in the… |
| GameCardHoverButtons | Game Cards & Lists | list/true |  | c169:1990 | Choose which buttons show when you hover a game card |
| Paid Access Price | Game Cards & Lists | true |  | c169:3203 | Shows the Robux price of paid-access experiences on game cards. |
| BlockedGameKeywords | Game Cards & Lists |  |  | c170:62 | Comma-separated list of keywords |
| Emote Hover Preview | Browsing | true |  | c230:7904+1 | Shows animated 3D preview when hovering over emote items in the catalog. |
| Asset Hover Preview | Browsing | list/true |  | c230:1203+2 | Shows 3D preview when hovering over asset items in the catalog… |
| Marketplace Analysis | Item Page | true | B | c230:14966 | Shows marketplace analysis data (demand, trend, risk level, etc.) for… |
| View Hidden Items | Item Page | true |  | m1:172029+1 c202:1587 c210:18003 | Open the page for archived or hidden catalog items instead of being… |
| Price Floor | Item Page | true |  | c230:14586+1 | Shows Roblox's price floor for an item and whether it sells at that… |
| Parent Bundle | Item Page | true |  | c230:14585 | Shows which bundles an item comes in on its page. |
| Balance After Purchase | Item Page | true |  | c230:6879 | Shows what your Robux balance will be after a purchase, in the… |
| Last Worn | Item Page | true |  | c230:14587+1 | Shows when you last wore an item you own, on its page. |
| Bundle Item IDs | Item Page | true |  | c230:14588 | Shows and copies the asset ID of every item in a bundle. |
| Item Notifier | Watching | list/false | local? | m1:172052+1 c260:1917+2 | Notify you when watched UGC creators release new items, watched… |
| Manage Item Watches | Watching |  |  |  | Add, edit, or remove what RoGold is watching the catalog for. |
| Archive Items | Archive | true |  | c97:3495+1 | Hide owned items from your inventory and avatar editor without… |
| Clear Archive | Archive |  |  |  | Unarchive every item across all Roblox accounts on this device |
| New Avatar Editor | Avatar Page | false | T:Ult beta B? | c118:35868+1 | Swap the avatar editor for the redesigned one, on the avatar page and… |
| Avatar Auto Save | Avatar Page | false |  | c118:22327 | Save every change you make on the avatar page to your avatar straight… |
| Wear Outfit Backgrounds | Avatar Page | true |  | m1:35047 c97:3498+1 | Wearing a saved outfit also puts on the background saved with it. |
| Avatar 3D renderer (12: AvatarAnimatedRenderer, ParticleEmitters, AttachmentEffects, DefaultAnimation, AnimationSpeed, Antialiasing, Shadows, AutoRotate, ShowGround, WalkMode, LayeredClothingMode(exp), Sky) | 3D Rendering / Animation | mostly true | | m1:240805-240901 | Custom three.js avatar renderer options (animation, particles, beams, walk mode, sky, shadows) |
| Outfit Rotator | Avatar Page | true |  | m1:143898+1 c118:10870+4 | Adds a panel that wears your chosen outfits in turn, on a timer you… |
| Experience & Interface | Trading Interface | list/true | B | c232:876 | Configure your trading interface experience level and complexity. |
| Value Display | Trading Interface | list/true | B | c232:882 | Configure how item values and price history are displayed. |
| Display Options | Trading Interface | list/true | B | c232:889 | Control what additional information is shown in the trading interface. |
| Trade Item Link Destination | Trading Interface | roblox |  | c232:1401 | Choose where trade item links open |
| Trade Poison Risk | Trading Interface | false | B | c232:1447 | Shows an estimated poison risk index, from 0 to 100, on the cards for… |
| Trade Notifications | Incoming Trades | true |  | m1:175074+1 c232:896 | Receive notifications for new trades and trade status updates. |
| Trade Confirm Preview | Trading Interface | true | B(values) | c265:7018 | Shows what each side gives, with values, inside the accept and… |
| Block From Trades | Incoming Trades | true |  | c265:7019 | Adds a block button to trades so you can stop someone sending you… |
| Trade Automation | Automation | list/false | B(values) | m1:196986+3 c265:11685+3 | Automatically decline incoming or cancel outgoing trades that violate… |
| Trade Automation Audit Log | Automation |  |  | m1:197119 | View the most recent automated decline / cancel decisions. |
Ultimate/Developer tiers in the registry (6 settings: 5 Ultimate, 1 DevEd): Best Friends Section (m1:110740), Event Tracker Alerts (m1:111843), Friend Online Notifications (m1:111853), Developer Panel (m1:112271, DevEd), New Avatar Editor (m1:113352, +beta), Event Tracker (m1:112605, +beta). Trade UI value/poison features also need Ultimate in code (c232 `Ne`, setting text "Requires Ultimate" m1:113830). Registry note: no setting is hidden except `Dev Panel Group Blacklist` (m1:112281). Settings with `beta`: Homes, the 14 page redesigns, XP Progress Popup, Classic Clothing Tester, Event Tracker, New Avatar Editor, Search/Redeem/Messages/Private Server/Transactions/Revenue redesigns.

## 2. Where each feature lives (code, endpoints, backend, licence)
Endpoint names are the zod definitions (`getX`/`postX`) near the code; "Roblox only" = no `Wt`/`hb` call seen in the range (checked by script over the listed range, so UNVERIFIED for helper modules the range calls into).
- **Trade UI + values** (Experience & Interface, Value Display, Display Options, Poison Risk, Item Link Destination): c232:876-1470 (settings reads), c232:1447-1470 (risk/demand/trend, `riskLevel` default "Medium Risk"), poison index text c232:1825/2257/2646. Values come from `e.xP` market cache = RoGold backend `qz` /trading/market* (m1:139223-139330). Ultimate gate `Ne` c232:1462. Links go to rolimons.com/ciiid and /item (c232). **B + paywalled: AVOID the value path; ROXTRA already has Rolimons.**
- **Trade confirm preview / block-from-trades / can-trade banner**: c265:7005-7060 (reads "Trade Confirm Preview", "Block From Trades", `canTrade`, Plus-required text). Roblox only: trades v1/v2 detail/decline/counter/send, can-trade(-with), tradableItems, catalog items/details, validate-membership (c265 endpoint list).
- **Trade Automation** (rules, dry run, audit): registry m1:113857-113950, run loop m1:196600-197130 (`G6` ~m1:196845; threshold test `O6` m1:196790-196845; whitelist parser m1:196715-196735; evaluated-ids store `rgu_trade_automation_evaluated_ids` m1:196678-196711; audit store `rgu_trade_automation_audit` m1:142869-142958; audit modal m1:197119-197430), config UI c265:11685-31047 (`trade-automation-config-*`). Calls only trades endpoints for the action but values via `e.xP` (backend) and "projected" via backend analysis `badges.manipulated` (m1:196825). Ultimate? UNVERIFIED (5 gates in c265).
- **Server browser** (regions, health, full id, datacenter): registry m1:112671-112748; component `wb` c210:7800-~12000; endpoints games multiget-playability-status, GET games, private-servers, `POST gamejoin /v1/join-game-instance` (m1:57166; fields DataCenterId, MachineAddress, queuePosition read at c210:9835-9860). City/region names: backend `info/server_region` (m1:201201-201230), `info/server_cities` (m1:57373-57395), `games/servers/*` (m1:145312-145350) = **B**. Region map/globe view = three.js assets (heavy).
- **Quick Play / Random / join modes / preferred region**: m1:144700-145600 (`postJoinGameInstance` m1:144754, 144853; region pick m1:144908-144919; `Default Server Join Mode` m1:145129, `Preferred Server Region` m1:145187), UI m1:148333-148400 + c169:273/1994, c210:12902/15183. Region part is **B**. Join modes "roblox/…/by player count" Roblox-only (UNVERIFIED).
- **Playtime**: tracker m1:149700-149830 (Roblox `POST presence/v1/presence/users` + getGames), recent servers m1:85440-85490 + m1:149755 (keeps 5 per place, +60 per tick), settings m1:113023-113046, heartbeat/sync to backend m1:146880 (`playtime/heartbeat`) and stats/heatmap m1:289838-289990 = **B**; heatmap UI c210:25661. Local part only is portable (ROXTRA already has local tracker + heatmap).
- **Item page** (c230, 18.5k lines): price floor 14586/16233, parent bundle 14585, last worn 14587/16265, bundle IDs 14588, balance after purchase 6879 (`economy getUserCurrency`), hover previews 1203/7904/8541 (assetdelivery), marketplace analysis 14966 (**B**), hidden-item recovery 15015-15060 (catalog items/details then assetdelivery `/v2/assetId/:id`), owners/favorites/bundle recommendations endpoints. Short links = rblx.clothing (3rd party, c147:86-100).
- **Hidden catalog item / restricted game**: `hiddenItemGuard.js` 1-150 (MAIN-world XHR/fetch wrapper that holds back the 404 of `catalog.roblox.com/v1/catalog/items/:id/details` and sets `data-rgu-hidden-item`), page logic c202:1570-1620, probes c201:1-627 (playability, user/group games, game-pass product-info `apis.roblox.com/game-passes/v1/game-passes/:id/product-info`), View Restricted Games m2:21539. Roblox only.
- **Friends**: bulk unfriend c193:1837-5441 (POST unfriend; list UI), friend requests sort/filter ("FriendFinder") c193:10022 (+`decline-all`), friend types c193:9953-9954/3542/2214 and c246:250, presence order c193:3543, track unfriend m1:148593, activity log m1:176011/206700, friendship age/last online c276:9527, trusted friends c276 (POST send/accept/remove-trusted-friend). All Roblox endpoints; types are local storage (UNVERIFIED sync).
- **Profile** (c276, 16k lines): game completion c276:3380-5134 (manual start, badge counts per game, "Refresh Game Completion data"), queue to join c276:9296-9440 + UI 13429-14755, banned profile c276:15702 + m1:214458, creator player count c276:12965, badges/verification 12961-12969, social links x/youtube/twitch/facebook/guilded c276 (URL list), report link, rblx.name/rolimons links. Backend touchpoints: levels/badges (`profile/`, `profile/badges`) = **B**.
- **Transactions** (c151, 2.8k lines): records via `apis.roblox.com/transaction-records/v1/users|groups/:id/transactions|transaction-totals|transaction-types` (m1:104922-105100), private-server subscription view c151:184, spend/date UI c151:1500-2050, pending estimate logic c151:2051-2230 (+constants 2441-2470, widget `va` c151:2475-2808), group payout restriction/payouts endpoints (groups v1). Roblox only; "free" gate count in file = 1 (UNVERIFIED which).
- **Power Search**: m1:158900-162950 (core, history m1:159001, shortcut m1:162938), extra tabs Docs m1:158913 / DevForum m1:158914 / My Games m1:159060, DevForum categories.json m1:159069 and search m1:159143/217681/217761, docs link m1:218521. No rogold.live call seen in the range (UNVERIFIED over all 4k lines).
- **Robux real money**: `RobuxConversion` m1:148294-148335 (DOM walker `Uq` over `bq.robuxAmounts`), rates m1:145671-145740 (buy 0.0125, premium 0.01136, DevEx 0.0038, after 2025-09-05 0.0035, 0.0054 flag), FX table `gk` m1:76646 (static), DevEx rate `economy /v1/developer-exchange/info` m1:145693. No backend.
- **Notifications**: trade m1:175074/197986, message m1:175174, friend online m1:172059/206375 (Ultimate), Game Event Reminders (virtual events, ICS builder c144:215, Roblox virtual-events API m1:109951-110086). Item Notifier: settings m1:113236-113292, runner c260:1917-3572, searches catalog (getSearchItemsDetails, users/groups search) = Roblox only, no backend call in range.
- **Daily rewards**: m1:198560-198640 (`getDailyRewardStatus`, opens modal when `canClaim`; does NOT claim; endpoint host UNVERIFIED). **Robux Bonus Selector**: m1:194560-194700 (reads Roblox payment sessions; session ids from backend `info/robuxBonusSessions` m1:194636 with built-in fallback list `vM`) = partly **B**.
- **Streamer mode** m1:38886-148287 + c260:15245; **Quick Previews** m1:172152/177938-177940, c287:656; **Event Tracker** c183 + m1:87006-166896 (**B**); **Reviews** c210:25672 (**B?**); **Outfits community** m1:33355-33572 (**B**, AVOID); **Themes gallery** m1:169241 (**B**); **Levels/XP/Recap/Badges** (**B**).
- **Avatar** (c118 38k lines, c97 7.2k, m1:240530-240901 3D): see section 5.

## 3. Port candidates, ranked
"ROXTRA lacks" = grep of `D:\AI Programs\Roxtra\src` for the feature words found nothing (UNVERIFIED beyond that). Size: S < 150 lines, M 150-400, L > 400 of ROXTRA code. All Roblox-only unless noted.

| # | Feature | RoGold location | ROXTRA target | What is better / missing | Size | Blockers |
|---|---|---|---|---|---|---|
| 1 | Unpending Robux estimate | c151:2051-2230 (hold logic), 2441-2470 (constants: 3 day floor, 10 day cap, 2 h window), 2475-2808 (widget) | `shared/transactions.ts`, `content/transactions.ts` | ROXTRA has no pending-Robux projection. RoGold learns hold time from the youngest released vs oldest pending sale, clamps it, and releases per-sale earliest/latest times, also for groups | M | Needs `isPending` and `created` in transaction-records rows (m1:105001); verify field names live; one "free" gate in c151 (UNVERIFIED which) |
| 2 | Queue to Join | c276:9296-9440 (state machine), 13429-13546 + 14699-14755 (UI) | new `content/queuejoin.ts` + `shared/queuejoin.ts`, profile pages | ROXTRA has no follow-join. RoGold polls presence, calls `POST gamejoin /v1/play-with-user` as the join test, remembers a refused server, gives up after 1 h, one request per tick | M | Joins a server: ship default OFF + confirm; tick interval constant `Xi` not read (UNVERIFIED); needs the launch helper (`pp` follow) reimplemented via roblox-player protocol |
| 3 | Game Completion tracker | c276:3380-5134 (UI and sort), fetch helper `z.k` (location UNVERIFIED, called c276:4693) | new `content/completion.ts` + `shared/completion.ts` | ROXTRA only has badge tools on game pages. RoGold gives per-game badge completion % across a user's games, started manually, abortable, with refresh | L | Heavy request count (badges per game); rate limits; manual start only; endpoints `users/:id/badges`, `badges/awarded-dates`, `games v2 users/:id/games` (m1/ c276 zod list) |
| 4 | Power Search Docs / DevForum / My Games tabs | m1:158913-159150, 217670-218560 | `shared/powersearch.ts`, `content/powersearchUi.ts` | ROXTRA has no docs/DevForum sources (grep found none). RoGold adds three tabs with category sub-filters (devforum categories.json) | M | Cross-origin fetch of devforum.roblox.com needs a background-worker fetch + host permission (UNVERIFIED); creator docs search source not located (m1:218521 only builds links) |
| 5 | Robux real-money display | m1:145671-145740, 76646, 148294-148335 | new `content/robuxconv.ts` + `shared/robuxconv.ts` | ROXTRA lacks it. Fully local: buy/premium/DevEx rates, DevEx rate fetched from Roblox, static FX table, custom rate | M | RoGold rewrites every `bq.robuxAmounts` node page-wide with an observer: ROXTRA needs a bounded selector scan, no page-wide observer (hard rule 3). FX table is static, goes stale |
| 6 | Hidden catalog item guard (document_start) | `hiddenItemGuard.js` 1-150; recovery c230:15015-15060, c201 | `content/buyhelpers.ts`, `shared/buyhelpers.ts` (+ `build.mjs` entry, MAIN world, document_start) | ROXTRA detects the 404 afterwards (buyhelpers.ts:281-341, idle); RoGold stops Roblox from handling the 404 so the redirect never fires. Add the catalog-details-then-assetdelivery recovery chain for "name/type/creator" | S-M | Needs a MAIN-world script (new surface in build.mjs); ROXTRA redirect behaviour logged-in is UNVERIFIED (its note says verified logged-out only) |
| 7 | Trade automation extras | m1:196715-196850 | `shared/tradeRules.ts`, `content/trades.ts` | ROXTRA rules already exceed RoGold (protected assets, blocked ids, robux cap, audit). Missing: auto-cancel outbound trades (sniper protection), whitelist of usernames/ids, "both vs either" threshold mode, per-trade evaluated-id memory so a trade is judged once | S | RoGold's thresholds use backend values; keep Rolimons RAP. Actions stay behind OFF + click confirm + dry run |
| 8 | Server datacenter and address | c210:9835-9860 (join script), 10139-10160 (UI), m1:57166 | `shared/servers.ts`, `content/servers.ts` | ROXTRA shows ping/fps only. RoGold reads `DataCenterId`/`MachineAddress`/`queuePosition` from the join script per server on demand | S-M | City/region names are backend (`info/server_region`): AVOID; show raw datacenter id (needs a ROXTRA-owned id-to-city table, source UNVERIFIED). `join-game-instance` is a POST: rate-limit, one server per click |
| 9 | Subplace presence name | c153:296-330, c197:498-500 | `shared/home.ts`, `content/home.ts` | Shows the exact subplace a friend is in (placeId vs rootPlaceId, name from `multiget-place-details`, cached). ROXTRA statusLine does not | S | none beyond DOM selectors |
| 10 | Accurate Continue + private games in Continue | c244:7040-7100 (reads), helpers `o.ye`/`o.we` (UNVERIFIED) | `shared/home.ts`/`content/discover.ts` | Sorts Continue by real last-played and adds private test games from the last 30 days | M | Helper source unknown, may use backend `info/places` (c244:7213): UNVERIFIED, read before scheduling |
| 11 | Bulk Unblock | c257:137-690 | `content/accountsettings.ts` | ROXTRA lacks (grep "unblock" empty). Multi-select with unblock-all and live status | S-M | State-changing, OFF + confirm; unblock endpoint not located (UNVERIFIED); only mock-testable |
| 12 | Daily rewards popup | m1:198560-198640 | `content/home.ts` | Opens the rewards modal when `canClaim` (no auto-claim), remembers last shown date | S | Endpoint host UNVERIFIED; very small value |
| 13 | Robux Bonus Selector | m1:194560-194700 | `content/buyhelpers.ts` | Picks which free bonus item you get on the Buy Robux page | M | Session-id list is backend (`info/robuxBonusSessions`, fallback list `vM`); page DOM assumed (`robuxPackageSummary`): low priority |
| 14 | Item Notifier details | c260:1917-3572, m1:113236-113292 | `shared/notify.ts` | ROXTRA already watches items; compare watch types (UGC creator, limited restock, price drop) and 10-minute poll bound | S | Compare first; may be equal |
| 15 | Hidden-badge / badge paging logic | c210:4440-4560, 4493, 25663-25668 | `shared/gameextras.ts` | ROXTRA has hidden badges + sort; compare `awarded-dates` batching and paging | S | Compare first |

Equal or ROXTRA already better (no port): trade rules/risk (shared/tradeRules.ts, tradeRisk.ts), banned profiles (shared/banned.ts), playtime local tracker, price floor/bundles (itemextras.ts), friend tools, discover/playlists/events, server quick-join, streamer mode, power search core, spending panel.

**AVOID (backend or licence):** Trade value/analysis/poison (c232, `qz`), market analysis (c230:14966), community outfits and drafts/wishlist/private outfits (`fr`, `Fn`, m1:33355-33840), levels/XP/badges/milestone/weekly recap/leaderboard (`profile/*`, `info/leaderboard`), playtime sync/heartbeat/export (`playtime/*`), server regions (`info/server_*`, `games/servers/*`), event tracker (c183), reviews, themes gallery, advent calendar, store/billing, account/passport/auth (m1:79269, 91600-91696, `auth-callback.js`, `desktop-sign-in.js`), tier checks (`Nc` and every Ultimate/DevEd branch), `info/places` consumers until read, `rogold.app/s/` share links (c97:6975), RoGold Chat bridge to its branding.

## 4. Top 12 port jobs in builder batches (no shared ROXTRA files; avoids avatareditor*, account-switcher, options/*, colours/CSS)
Settings are added through small `Edit`s to `src/shared/settings.ts` and `build.mjs` only (shared files, per the brief).
- **Batch A (money):** J1 Unpending Robux estimate (candidate 1: `shared/transactions.ts`, `content/transactions.ts`, `test/unit/transactions.test.mjs`) and J2 Bulk Unblock (candidate 11: `content/accountsettings.ts` + new `shared/unblock.ts`).
- **Batch B (profile):** J3 Queue to Join (candidate 2) and J4 Game Completion tracker (candidate 3), both new files (`content/queuejoin.ts`, `shared/queuejoin.ts`, `content/completion.ts`, `shared/completion.ts`) plus a one-line profile mount; do not edit `profile.ts`/`profileextras.ts` beyond a mount call.
- **Batch C (search):** J5 Power Search Docs/DevForum/My Games tabs (candidate 4: `shared/powersearch.ts`, `content/powersearchUi.ts`, `content/powersearch.ts`, a background fetch route in `background/rbx.ts` if needed).
- **Batch D (catalog):** J6 Robux real-money display (candidate 5: new `content/robuxconv.ts`, `shared/robuxconv.ts`) and J7 hidden-item guard (candidate 6: `content/buyhelpers.ts`, `shared/buyhelpers.ts`, new MAIN-world file in `build.mjs`).
- **Batch E (trade + servers):** J8 Trade automation extras (candidate 7: `shared/tradeRules.ts`, `content/trades.ts`, `test/unit/tradeRules.test.mjs`) and J9 Server datacenter/address (candidate 8: `shared/servers.ts`, `content/servers.ts`).
- **Batch F (home):** J10 Subplace presence (candidate 9), J11 Accurate Continue + private games (candidate 10), J12 Daily rewards popup (candidate 12): all in `shared/home.ts` and `content/home.ts` (one agent, sequential).
Run order by value/risk: A, E, C, B, D, F. Needs-reading-first before scheduling: J11 (helper source) and J5 (docs source).

## 5. For Avatar Studio (hand to the manager; not for the avatareditor owners until released)
RoGold avatar editor logic: avatar page chunk-118 (38,333 lines), chunk-97 (7,197), 3D m1:240530-240901. Strong, portable pieces (Roblox endpoints only, no backend except where marked):
- **Outfit Rotator** (c118:10864-11767 `Ic`): rotation list, min/max outfits (`le.d`/`le.e`, values UNVERIFIED), interval minutes, per-user storage in `chrome.storage.local`, runs only while a Roblox tab is open; Roblox outfits via `GET avatar v2 users/:id/outfits` (c97, c118), RoGold-private outfits via backend (AVOID that branch).
- **Outfit Per Game** (c118:11767-12300 `Ow`/`Rw`, assign UI c118:13068, hooks m1:172675-172885, m2:21603, c210:11987): assign an outfit to a game page and switch on join; uses `games multiget-place-details`. State-changing (wears outfit): OFF + confirm.
- **Avatar Auto Save** (c118:22327; setting m1:113365) and **Wear Outfit Backgrounds** (m1:35047, c97:3498).
- **Outfit roller** (reel UI "outfit-roller-reel", c118:6952; winner/lock/plan model c118:8190-8260; wear via batch `setWearingAssetsBatch` c118:8210 with `clearAssetTypes`): randomizer with per-slot reroll and locks, plus a local "saved looks" that does not use a Roblox outfit slot (c118:6182, 15622).
- **Multiple accessories / avatar limits** (c97:3781-3782; rules from `GET avatar /v1/avatar-rules` m1:126380): lifts the 10 accessory / 5 layered cap in the editor, toggle to restore Roblox limits.
- **Avatar API surface RoGold uses:** avatar v4 (`GET/PATCH /v4/avatar` m1:31680-31716, `GET /v4/avatar/users/:id` m1:31753, `PATCH /v4/outfits/:id` m1:31794, `GET /v4/outfits/:id/details` m1:31845, `POST /v4/outfits/create` m1:31888) plus v1 rules/metadata/redraw-thumbnail/set-body-colors/set-scales/set-player-avatar-type/currently-wearing/outfit details (m1:126359-126677). The v4 pair is worth comparing with what Avatar Studio calls.
- **Archive items** (c97:3495-3496, setting m1:113323): hides owned items in editor and inventory locally; ROXTRA inventory already has a local archive, so reuse the key, not the code.
- **AvatarFilters** (price/creator/keyword filter list, registry m1:111743) and **Avatar Page Redesign** (c118:38217 mount; SPA, heavy): lower priority.
- AVOID: private-outfits/drafts/wishlist backend (m1:33756-33840), community outfit gallery (m1:33355-33572), `rogold.app/s/` shares (c97:6975), New Avatar Editor (Ultimate, c118:35868).
