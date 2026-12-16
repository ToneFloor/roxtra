# BTRoblox features vs ROXTRA (2026-12-15)

Source of the feature list: BTRoblox `js/feat/settings.js` and the labels in `js/feat/settingsmodal.js` (read through `gh api`, master branch).
BTRoblox has no licence file, so it is all-rights-reserved: it was read only to learn WHAT each feature does and which public Roblox endpoints exist. No code, CSS or images were copied or translated. Most BTRoblox features hook Roblox's React components from a page-world script; ROXTRA runs in the isolated content-script world and works from the DOM and the public APIs instead.

Status: **have** (ROXTRA already did it before this pass), **built** (added in this pass), **partial**, **skipped** (feasible but not built, with the reason), **impossible** (Roblox blocks it today).

| BTRoblox setting | What it does | ROXTRA status | Where |
|---|---|---|---|
| general.hideAds | Hide ad banners | have | `ui.hideAds` (content/global.ts) |
| general.hideChat | Hide the chat bar | have | `ui.hideChat` (global.ts) |
| general.smallChatButton | Minimised chat bar | skipped: the chat bar only exists logged in and its inner DOM was never captured; CSS against guessed class names would break silently. Needs one logged-in DOM check of `#chat-container` first | - |
| general.fastSearch | Instant user search in the search box | have (more): Power Search | `search.*` (content/powersearch.ts) |
| general.hoverPreview (+ previewLayeredClothing, hoverPreviewMode) | 3D try-on preview when hovering catalog / inventory cards | partial: player hover card (`peek.enabled`), 3D on item pages (`item3d.enabled`). No 3D on card hover (a 3D render per hover is heavy and Roblox rate-limits avatar renders) | peek.ts, item3d.ts |
| general.cacheRobuxAmount | Show the last known balance while the top bar loads | skipped: needs a page-world hook into Roblox's top-bar React component; cosmetic, a few hundred ms | - |
| general.higherRobuxPrecision | More digits on the rounded balance | built: exact balance as a tooltip on hover (one request on first hover, hidden in streamer mode) | `ui.robuxExact` (content/robuxprecise.ts via lazyfeatures.ts) |
| general.enableContextMenus | "Copy ID" items in the right-click menu | built: Copy ID, Copy clean link (links), Copy this page's ID (page) | `ui.contextMenu` (background/contextmenu.ts, content/copyhelper.ts; permissions `contextMenus`, `clipboardWrite`) |
| general.theme (default, simblk, sky, red) | Site themes | have: light/dark follow, AMOLED, accent, roundness, fonts, retro. BTRoblox's "sky" (blue) is not ported (no blue/purple rule) | `theme.*`, `retro.*` |
| create.assetOptions | Extra options in Creator Hub asset menus | skipped: create.roblox.com (ROXTRA's content scripts run on www.roblox.com only; the Creator Hub work belongs to the creator-dashboard track) | - |
| create.downloadVersion | Download any version from Creator Hub version history | partial/built: Versions list with Save per version on the www item page, for your own assets | `item.versions` (content/btrextras.ts) |
| home.friendsShowUsername | @username under friends | have | `home.usernames` |
| home.friendsSecondRow | More friends on Home | have (one, two or all rows) | `home.rows` |
| home.friendPresenceLinks | Click a friend's game to open it | built: the game name under an in-game friend opens the game page (never joins). The "Friends playing now" panel with Join already existed | `home.presenceLinks` (home.ts), `home.playing` |
| home.favoritesAtTop | Favorites (and Continue) rows first | have: the Layout editor's Home tab reorders Home sections and remembers it. Home section markup is only verified from a mock (layout.ts note) | `layout.editor` |
| home.hideFriendActivity | Remove "friends playing" footers on game tiles | skipped: needs the logged-in Home tile footer markup (not captured; logged-out Home redirects to login) | - |
| home.instantGameHoverAction | No delay before the game tile hover card | skipped: the delay lives in Roblox's React state; needs a page-world hook | - |
| home.showRecommendationPlayerCount | Player counts on recommended tiles | built: tiles that show no count get "12K playing" (on-screen tiles only, batched 50, 2 min cache) | `home.playerCounts` (btrextras.ts) |
| navigation (custom sidebar / header) | Reorder and hide nav items | have | `layout.editor` (layout.ts) |
| navigation.noHamburger | Keep the sidebar open | skipped (probably moot): on today's desktop site the left nav is a plain always-open flex list (live-selectors.md /home). Narrow widths not checked | - |
| avatar.removeAccessoryLimits / removeLayeredLimits | Wear more than Roblox's editor allows | have (own form): the wear plan stacks accessories and layered items, cap up to 64, applied after confirm | `avatar.multiEquip`, `avatar.accessoryCap` |
| avatar.fullRangeBodyColors | Any body colour | have: exact hex / BrickColor per part | `avatar.bodyAdvanced` |
| avatar.assetRefinement | Move / scale worn accessories | skipped: writes avatar data through fields that are not documented for the web; would need an owner go-ahead and the confirm flow | - |
| catalog.showOwnedAssets | Mark owned items on catalog cards | built: "Owned" tick, on-screen cards only, batched, per-tab 10 min cache, at most 60 single checks per page | `catalog.ownedMarker` (btrextras.ts) |
| itemdetails.itemPreviewer (+ mode) | 3D preview on item pages | have | `item3d.enabled`, `item3d.on` |
| itemdetails.downloadButton | Download the item's file | built: saves `<name>.rbxm` / `.rbxmx` (assetdelivery v2 -> rbxcdn) | `item.assetTools` |
| itemdetails.contentButton | Open the asset an item wraps (texture, template) | built: Content tab lists every asset the file references, with thumbnails and links | `item.assetTools` (content/explorer.ts) |
| itemdetails.explorerButton | View the model tree | built: read-only tree + String properties, parsed locally (binary .rbxm with LZ4 chunks and XML). Zstandard-compressed chunks (newer files) are reported, not read | `item.assetTools` (shared/rbxm.ts, content/explorer.ts) |
| itemdetails.showSales | Sales count | built: Sales row when Roblox reports any (economy v2 `Sales` is 0 for most items today) | `item.updatedSales` |
| itemdetails.showCreatedAndUpdated | Created and Updated dates | built: Created is native now; ROXTRA adds Updated (when it differs) and exact times on hover | `item.updatedSales` |
| itemdetails.addOwnersList (hidden in BTRoblox) | Owners of a Limited | impossible now: `inventory.roblox.com/v2/assets/{id}/owners` still answers, but `owner` is null on every row checked 2026-12-15 | - |
| gamedetails.showBadgeOwned | Highlight owned badges | have (+ earned dates) | `games.badgeOwnership`, `games.badgeDate` |
| gamedetails.addServerPager | Paged server list | have (more): server browser with sorting, filters, quick join | `servers.*` |
| gamedetails.showServerRegion | Server region / ping | impossible now: Roblox refuses the join-info request from browsers (2026-12-16); setting kept OFF | `servers.region` |
| gamedetails.compactBadgeStats | Shorter badge stats | built: rarity percent only (word in the tooltip), grouped counts | `games.compactBadges` |
| groups.modifyLayout | Two-column Groups page redesign | skipped: aimed at the old Groups page; today's Communities page is a new design. ROXTRA adds data instead (created date, visits, funds, role, hidden games, member check) | `groups.*` |
| inventory.inventoryTools | Bulk remove items / badges from your inventory | skipped this pass: irreversible account writes through an endpoint not verified on today's site. If wanted: default OFF, exact list + confirm, one at a time. ROXTRA has the read-only inventory grid and Unfavorite (confirm) | `inventory.panel`, `inventory.unfavorite` |
| profile.embedInventoryEnabled | Inventory on the profile page | built: Inventory section, 7 categories, 25 per page, lazy, private inventories say so | `profile.inventory` (btrextras.ts) |

## Summary
- Already in ROXTRA: 17 (hide ads, hide chat, fast search, themes, friends usernames / second row, favourites order via layout, nav editor, accessory limits, body colours, item 3D, owned badges, server pager, plus partial hover preview, avatar limits in own form).
- Built now: 12 settings covering 14 BTRoblox items (owned tick, Download, Content, Explorer, versions, Updated + Sales, compact badge stats, profile inventory, Home player counts, presence links, exact Robux, right-click Copy ID).
- Skipped: small chat button, cache Robux, hide friend activity, instant hover, noHamburger, asset refinement, Creator Hub asset options, Groups redesign, inventory bulk remove (each with the reason above).
- Impossible today: owners list, server region.

## Needs a logged-in check (owner)
- Owned tick on /catalog: whether Roblox's `items/details` batch carries an `owned` flag (then no per-item calls), and the tick position on real logged-in cards.
- Download / Content / Explorer on a newer UGC item (assetdelivery answers 401 logged out for those) and whether its file uses Zstandard chunks.
- Versions on an item you created (`develop.roblox.com/v1/assets/{id}/saved-versions` shape is read tolerantly; only the 401 was seen).
- Home: player counts on the real Recommended tiles (tile footer markup) and the presence link inside Roblox's friend tile button (it must open the game page, not Roblox's dropdown).
- Exact Robux tooltip on the real `#navbar-robux` / `#nav-robux-amount`.
- Right-click menu items on real links (headless tests can only prove the items exist and the copy path works).
