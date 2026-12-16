# Selectors checked on the owner's real logged-in pages

Read-only DOM checks (counts and structure only, no personal data recorded). Date each entry.

## /home, 2026-12-15, dark theme, desktop width
Present (count): `#HomeContainer` 1, `.react-friends-carousel-container` 1, `.friends-carousel-tile` 4, `a.avatar-card-link[href*='/users/']` 3, `.add-friends-icon-container` 1, `meta[name='user-data'][data-userid]` 1, `body.rbx-body` 1, `#header.rbx-header` 1, `#header ul.rbx-navbar > li > a[href]` 6.
ABSENT (0): `.friends-carousel-list-container`, `.friends-carousel-display-name`, `ul.left-col-list > li`, `.friend-tile`, `.avatar-card`, `#chat-main`, `#chat-friends`, `#nav-robux-balance`.

Friends carousel real structure (innermost to outermost):
`div.friends-carousel-tile` (block) < unnamed `div` wrapper (block) < `div.friends-carousel-list-container-not-full` (FLEX: this is the flex container; the class is probably `friends-carousel-list-container` when the row is full, so match `[class^="friends-carousel-list-container"]`) < `div.friends-carousel-container` (flex) < div < `div.react-friends-carousel-container` < `div.friend-carousel-container`.
Because each tile sits inside an unnamed wrapper div, CSS `order` must be set on the WRAPPER (tile.parentElement), not on the tile.
Tile markup: `.friends-carousel-tile > div > button#friend-tile-button.options-dropdown > div.flex.flex-col > [ div.avatar.avatar-card-fullbody[data-testid=avatar-card-container] > a.avatar-card-link[href=https://www.roblox.com/users/N/profile] > span.thumbnail-2d-container.avatar-card-image > img ; div.avatar-status ] + a[data-testid=friends-carousel-tile-labels][href=.../users/N/profile] > div.text-title-small > span.text-truncate-end (display name) ]`.
Display name selector: `[data-testid="friends-carousel-tile-labels"] span.text-truncate-end`. User id: from the `/users/N/profile` href (absolute URL).
Home body: `#HomeContainer > div > div.game-home-page-container` holds the sections (H2 headings).

Sidebar (new Roblox layout, utility classes, no `left-col-list`):
`#left-navigation-container > div.left-nav > div > div > div > nav > ul.flex.flex-col.gap-small > li > a[href]`. One `ul`, `display:flex; flex-direction:column` (so CSS `order` on the `li` works). hrefs are ABSOLUTE (`https://www.roblox.com/home`, `/users/profile`, `/plus`, `/my/messages/#!/inbox`, `/users/friends`, `/my/avatar`, `/users/inventory`, `/trades`, `/communities`, `https://blog.roblox.com/`, `/giftcards-us`); the first `li` is the profile row (`a[href="/users/profile"]`, relative) and the last is a Plus upsell (`a[href="/plus"]`, relative). Own-profile links use `/users/profile` with NO numeric id.

Header/streamer: `#nav-robux-amount` 1, `#navbar-robux` 1, `#navigation-robux-container` 1, `#navigation-account-switcher-container` 1, `.age-bracket-label` 1, `.age-bracket-label-username` 1, `#chat-container` 1, `.chat-container` 1, `#left-navigation-container a[href*='/users/'][href*='/profile']` 2 (matches `/users/profile`).

## /my/avatar, 2026-12-15 (default tab, owned items)
Present: `ul.item-cards-stackable > li.list-item` 23 (3 `.item-cards-stackable` lists), `#horizontal-tabs` 1, `.rbx-tabs-horizontal` 1, `.thumbnail-holder` 1, `[class*='avatar-thumbnail']` 1.
ABSENT: `.text-robux-tile`, `.item-card-price`, `.restriction-icon`, `#avatar-web-app`, `.avatar-editor`, `canvas`, any `data-testid` under #content.
Card markup: `li.list-item.item-card.seven-column > div + div.item-card-container.remove-panel > [ div.item-card-link > a.item-card-thumb-container[data-item-name][data-availability-status] > div.item-card-thumb[data-thumbnail-target-id=<assetId>][data-thumbnail-type=Asset] > span.thumbnail-2d-container > img ; div.item-card-caption > a.item-card-name-link > div.item-card-name ]`.
Owned-item cards carry NO price element, so a with-Plus price has nothing to attach to on this tab. Asset id is `data-thumbnail-target-id`; name is `data-item-name`. Marketplace/shop cards inside the editor (if any tab shows them) were not inspected.

## Logged-in endpoints, 2026-12-15 [RUN] (owner's Chrome, read-only; shapes only)
All 200 unless noted.
- `friends/v1/users/{id}/friends` -> `data[{id,name,displayName}]` (no presence, no isBanned, no created in rows).
- `friends/v1/my/friends/requests?limit=10&sortOrder=Desc` -> `{data[],nextPageCursor,previousPageCursor}` (owner has 0 requests: row shape NOT seen).
- `friends/v1/users/{id}/friendsWhoPlayed` with header `Roblox-Universe-Id` -> `data[{friendUserId,lastPlayedTimestamp}]`; `lastPlayedTimestamp` can be null.
- `games/v1/games/{placeId}/servers/Friend?limit=10` -> `{data[],nextPageCursor,previousPageCursor}` (0 rows: row shape NOT seen).
- `games/v1/games/{placeId}/private-servers?limit=10` -> `{data[],gameJoinRestricted,nextPageCursor,previousPageCursor}` (0 rows).
- `POST presence/v1/presence/users` -> `userPresences[{userPresenceType,lastLocation,placeId,rootPlaceId,gameId,universeId,userId}]`. No `lastOnline` field any more.
- `trades/v1/trades/Inbound/count` -> `{count}`. **`trades/v1/trades/Outbound/count` -> 400 "Invalid trade status type."** (only Inbound has a count; use the list for outbound).
- `economy/v1/users/{id}/currency` -> `{robux}`.
- `avatar/v1/avatar-inventory?sortOption=recentAdded&pageLimit=10&itemCategories[0].ItemType=1&itemCategories[0].ItemSubType=8` -> `{avatarInventoryItems[{itemId,itemName,itemCategory{itemType,itemSubType},acquisitionTime,availabilityStatus}],nextPageToken}`. `acquisitionTime` present; NO `lastEquipTime` field in this response (the "last equipped" cell may get no data: check with `sortOption=recentEquipped`).
- `avatar/v2/avatar/avatar` -> assets[{id,name,assetType{id,name},currentVersionId}], bodyColor3s (hex), scales{height,width,head,depth,proportion,bodyType}, playerAvatarType (string), emotes[], defaultShirtApplied, defaultPantsApplied.
- `badges/v1/universes/{id}/badges` -> rows with statistics{awardedCount,pastDayAwardedCount,winRatePercentage}.
- Game page DOM logged in: `#game-instances` 1, `#horizontal-tabs` 1, `.game-title-row` 1, `#game-detail-meta-data[data-universe-id]` present, `meta[name=user-data][data-userid]` present.

## /users/<id>/profile (someone else's), 2026-12-15, logged in
Present: `.profile-currently-wearing` 1, `.user-profile-header` 1, `.profile-header-overlay` 1 (one unnamed div child), `.profile-content` 1, `#user-profile-header-contextual-menu-button` 2, `.age-bracket-label` 1, `.thumbnail-holder` 1. Other profile classes seen: `profile-platform-container`, `profile-avatar-left`, `user-profile-header-info`, `user-profile-header-details-avatar-container`, `profile-carousel`, `profile-item-card`, `profile-favorite-experiences`, `profile-communities`.
ABSENT: `h1.user-name-container`, `.profile-header-details`, `.profile-header-names`, `.profile-about`, `.profile-statistics`, `#horizontal-tabs`, `.rbx-tabs-horizontal`, `.profile-tabs`, `#profile-header-container`, `.profile-container`.

## /charts, 2026-12-15, LOGGED IN: different markup from logged-out
Logged in, chart cards are "SDUI" tiles; NONE of `li.game-card`, `a.game-card-link`, `.game-card-name`, `.vote-percentage-label`, `.playing-counts-label`, `.game-card-container` exist (all 0). `.games-list-header` exists (1, contains an h1).
Structure: `div#collection-carousel-item` (id repeated on every item, 494 of them) > `div.height-full` > `div.sdui-game-tile` (115; also `.sdui-game-tile-wrapper` 115) > `a.sdui-game-tile-primary[href]` + footer.
The link: `href="https://www.roblox.com/games/<placeId>/<Name>?...&placeId=<placeId>&universeId=<universeId>&position=..&sortPos=..&isAd=.."` (absolute; query carries BOTH `placeId` and `universeId`: read them with `new URL(a.href).searchParams`). Inside the link: `div[data-testid="sdui-tile-image-container"] > span.thumbnail-2d-container > img`, then the name in `div[data-sdui-text="true"].text-title-medium`.
Footer: `.sdui-game-tile-footer-row` / `.sdui-game-tile-footer` with `[data-testid="tile-footer-left"]` (thumb-up icon `span.icon-filled-thumb-up` + `span[data-sdui-text]` like "93%") and `[data-testid="tile-footer-right"]` (`span.icon-filled-person-play` + `span[data-sdui-text]` like "12.3K").
Code that handles chart/home cards must support BOTH the logged-out `li.game-card` markup and this logged-in SDUI markup.

## /my/account (Roblox Settings), 2026-12-16, logged in, dark theme
URL becomes `/my/account#!/info`; tabs are hash routes: `#!/info`, `#!/security`, `#!/privacy`, `#!/notifications`, `#!/billing`, `#!/robux`, `#!/subscriptions`, `#!/parental-controls`, `#!/app-permissions`, `#!/browser-preferences`.
Structure: `div#user-account.row.page-content > div#react-user-account-base > div#settings-container > [ div.mobile-navigation-dropdown , div.settings-left-navigation > [ ul.menu-vertical[role=tablist] , div.tab-content.rbx-tab-content ] ]`. Page title: an `<h1>Settings</h1>`.
Tab item markup (copy it exactly for a Roxtra tab): `<li id="info" role="tab" class="menu-option"><a class="menu-option-content active" href="#!/info" aria-current="page"><span class="font-caption-header">Account info</span><span class="rbx-tab-subtitle"></span></a></li>`; the ACTIVE state is the class `active` + `aria-current="page"` on the `<a>` (not on the li).
Content side: `div.tab-content.rbx-tab-content` holding `div.setting-section` blocks; rows use `.form-group.settings-text-field-container`, labels `span.text-title-large`, values `span.text-body-medium`, buttons `button.account-change-settings-button`.
Body classes: `theme-default dark-theme` (or `light-theme`), plus `rbx-body`.

## Gear menu (top bar), 2026-12-16
Trigger: `li#navbar-settings.navbar-icon-item > button.btn-navigation-nav-settings-md[aria-label="Settings"][aria-haspopup="true"][aria-controls="radix-N"][data-state="open"|"closed"] > span#settings-icon > span#nav-settings.icon-regular-gear`.
The menu is a Radix popover rendered in a PORTAL only while open: `div[data-radix-popper-content-wrapper] > div#radix-N[role=dialog][aria-label="Settings"][data-state=open].foundation-web-portal-zindex > div[role=menu].foundation-web-menu.bg-surface-100.stroke-standard.stroke-default.shadow-transient-high.radius-large.nav-foundation-menu > div[role=group].padding-small > items`.
Items: `<a role="menuitem" href="https://www.roblox.com/my/account" class="relative clip group/interactable focus-visible:outline-focus disabled:outline-none foundation-web-menu-item flex items-center content-default text-truncate-split focus-visible:hover:outline-none cursor-pointer stroke-none bg-none text-align-x-left width-full text-body-large padding-x-large padding-y-medium gap-x-large radius-medium" tabindex="0" data-orientation="vertical" data-radix-collection-item>` containing `<div aria-hidden="true" data-testid="foundation-web-state-layer" class="absolute inset-[0] transition-colors ...">` then the label. Order: Settings (a), Quick Sign In (a), one more link, Switch Accounts (button), Logout (button).
It does not exist in the DOM until the gear is clicked, so a Roxtra item must be inserted when the menu opens (listen for a click/keydown on `#navbar-settings button`, then a short bounded wait for `#<aria-controls>`), right after the Settings item, cloning that item's classes.

## ROXTRA installed in the owner's Chrome, 2026-12-16 [RUN] (read-only checks, no account changes)
Verified working live, logged in: banned-profile redirect + real 3D (xg7a); profile tags (Verified, Roblox Plus, Veteran), Roxtra details card, game completion section, 3D view; outfit gallery (5 outfits, thumbnails), outfit detail cost (R$ 933+ with Limited at lowest resale), saved-outfit 3D; Avatar Studio panel + 3D preview of own avatar; ROXTRA tab inside Roblox Settings via ?roxtra=settings; "ROXTRA settings" item in the gear menu; game page quick-join buttons, bookmarks, friends played, events/playlists, Subplaces + Store tools tabs, server browser with health chips; Home "Friends playing now" + "Games you develop"; item market insights + More details.
Bugs found live:
- 3D shader tinted textured parts by body colour (fixed, commit 81d6bd7).
- Item page, logged in: `#asset-resale-data-container` also holds Owned Items + the full reseller list, so #rx-market/#rx-more land BELOW all resellers. Mount after the price-chart block instead.
- Item page: ROXTRA's own "3D" pill duplicates Roblox's native "3D" and "Try On" buttons on the thumbnail; hide ours when the native buttons exist.
- Manifest description still says "Free, fast Roblox website upgrades..." (should match the private wording).

## /users/friends (Friends tab), 2026-12-16, logged in
URL becomes `/users/friends#!/friends`. Headings "My Friends", "Friends (3)". Tabs: Friends, Following, Followers, Requests. Search input placeholder "Search Friends".
Grid: `div.friends-content.section > ul.hlist.avatar-cards > li.list-item.avatar-card` and **the li's `id` attribute IS the user id** (numeric).
Normal card: `li#<id>.list-item.avatar-card > div.avatar-card-container > div.avatar-card-content > [ div.avatar.avatar-card-fullbody[data-testid=avatar-card-container] > a.avatar-card-link[href="/users/<id>/profile"] > span.thumbnail-2d-container.avatar-card-image > img ; div.avatar-status ] + div.avatar-card-caption > span > [ div.avatar-name-container > a.text-overflow.avatar-name[href=/users/<id>/profile] (display name) ; div.avatar-card-label ("@username") ; div.avatar-card-label (presence, e.g. "Offline") ]`.
BANNED ("Account Deleted") card differs: `div.avatar-card-container.disabled`; NO anchors at all (name is `div.text-overflow.avatar-name` reading "Account Deleted", first label "@Account Deleted", second "Inactive"); image `span.thumbnail-2d-container.icon-blocked.avatar-card-image > img[src^="https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b7"]`; caption has class `has-menu` and there is a `div.avatar-card-menu > button.btn-generic-more-sm > span.icon-more` (Roblox's own menu).
=> On this page the user id comes from `li[id]`, not from a link. ROXTRA's reveal did NOT apply here as of commit 5d67960 (it looked for links).
Handled since 2026-12-16 (revealDom.ts "fcard", friend categorizing in friendcatUi.ts uses the same grid): proven on a mock copying this markup only (test/e2e-friendcat.mjs), NOT yet checked live.

## Logged-out checks for the BTRoblox-style extras, 2026-12-15 (headless Chromium, no account)
Item page `/catalog/<id>` (also `/bundles/<id>`): `div#item-details.item-details-section` < `.shopping-cart.item-details-info-content` < `#item-info-container-frontend`. Children: `.price-row-container`, then rows `div.clearfix.item-info-row-container > div.font-header-1.text-subheader.text-label.text-overflow.row-label` (label) + `span.font-body.text.wait-for-i18n-format-render` (value; ids `#tradable-content` / `#type-content` are REUSED on several rows, do not select by id). Row labels in order: Best Price / Price, Tradable, Holding Period (assets with resale), Category, Placement, Created, Description (`.toggle-target` + `.row-content > p#item-details-description`). Roblox shows **Created** natively, no Updated row. Name: `.item-details-name-row > h1`.
Catalog list `/catalog?...`: `div#results.results-container > ul.hlist.item-cards-stackable > div[style="display: contents"] > div.catalog-item-container > div.item-card-container > a.item-card-link[href="https://www.roblox.com/catalog/<id>/<slug>"] > div.item-card-link > div.item-card-thumb-container > div.item-card-thumb-container-inner > div.catalog-item-card-thumbnail-2d[data-animation-preview-key="Asset_<id>"]`, then `.item-card-caption` (name, creator, `.item-card-price > span.text-robux-tile`). 120 cards per page. With a fake `user-data` meta Roblox's login dialog (`.foundation-web-dialog-overlay`, fixed) covers the page.
Game page badges: `ul.stack.badge-container.game-badges-list > li.stack-row.badge-row > [ div.badge-image > a[href=/badges/<id>/...] , div.badge-content > [ div.badge-data-container > div.badge-name + p , ul.badge-stats-container > li > div.text-label + div.font-header-2.badge-stats-info ] ]`. Stat texts: Rarity "0.0% (Impossible)", Won Yesterday "92", Won Ever "1569583" (no separators). Roblox ITSELF now requests `badges.roblox.com/v1/universes/<id>/badges?limit=100` on load (seen with no extension), so a page-wide request counter cannot attribute that call to ROXTRA.
Profile `/users/<id>/profile`: `.profile-content.padding-top-xxlarge` holds the sections (first child `.profile-currently-wearing`); appending a full-width section at its end works (970 px wide at a 1280 px window).
Endpoints (all CORS-allowed for `https://www.roblox.com` with credentials):
- `economy.roblox.com/v2/assets/<id>/details` -> `{AssetId, AssetTypeId, Name, Creator{Id, Name, CreatorType, CreatorTargetId}, Created, Updated, PriceInRobux, Sales, IsForSale, IsLimited, CollectiblesItemDetails{...}}`. `Sales` was 0 on every item checked.
- `assetdelivery.roblox.com/v2/assetId/<id>[/version/<n>]` -> `{locations[{assetFormat:"source", location:"https://fts.rbxcdn.com/..."}], assetTypeId, isArchived}`; old public assets work logged out, newer UGC answers 401 "Authentication required to access Asset." The rbxcdn location sends `Access-Control-Allow-Origin: *`, gzip-encoded. Files seen: XML (`<roblox xmlns:xmime=...`) for pre-2017 assets, binary `<roblox!` with LZ4 chunks for a 2020 accessory.
- `inventory.roblox.com/v1/users/<id>/can-view-inventory` -> `{canView}` (some users answer `{"errors":[{"code":0}]}`: treat as private). `inventory.roblox.com/v2/users/<id>/inventory?assetTypes=<A,B>&limit=<10|25|50|100>&sortOrder=Desc&cursor=` -> `{data[{assetId,name,assetType,created}], nextPageCursor}` (limit 30 -> 400). Valid type names include Hat ... WaistAccessory, Shirt, Pants, TShirt, the layered *Accessory types, Face, Head, DynamicHead, Torso, LeftArm..RightLeg, EyebrowAccessory, EyelashAccessory, MoodAnimation, EmoteAnimation, Gear, Place, Model, Decal, Audio, MeshPart, Plugin, Animation, Video; GamePass and Badge -> 400 "Invalid asset type".
- `inventory.roblox.com/v1/users/<id>/items/Asset/<id>/is-owned` -> 403 for someone else's hidden inventory (logged out).
- `inventory.roblox.com/v2/assets/<id>/owners` -> 200 but `owner: null` on every row.
- `develop.roblox.com/v1/assets/<id>/saved-versions` -> 401 logged out (route alive; logged-in shape NOT seen).
