# Items: item pages, 3D view and downloads

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Area key `items`. Written from the 0.8.0 source at `8921a19`. Line numbers point at that commit.
How a fact was checked is marked: **[run]** I ran code and measured it, **[code]** read in the source, **[guess]** not proven.

## 0. Objections to the brief (decide before Phase 2)

1. **This area owns code that six other areas import, and the plan has no rule for that.** "Each area writes only in its own folders" does not say whether one feature may import another.
   - The 3D viewer (`view3d.ts`) has 7 callers: `avatar` ×4 (`aved`, `avatareditor`, `avatarThumb`, `avatar3d`), `catalog-buying` ×2 (`ugcTester`, `cardPreview`) and this area ×1.
   - The viewer itself needs `shared/avatar3d.ts` (OBJ/MTL parser, render body) and `shared/avatarRender.ts`, which `avatar` owns. So the two areas need each other.
   - File downloads are used by `communities` (`createStore.ts`). Card parsing is used by `catalog-buying` and `trades-money`. `btrextras.ts` is used by `foundation`, `games`, `home-friends`, `profile` and `trades-money`, and by **nothing here**.
   - Proposal: allow imports only from a feature's `api.ts`; everything else in a feature folder is private. `items/api.ts` is frozen first (section 5.6) so other owners can build against it. If imports between features are not allowed, the viewer and the parser must move to `core/`.
2. **The test map is misleading.** `e2e-item-timing.mjs` has 15 sections; 4 are ours (`pending`, `item`, `copy`, `details`). The other 11 test profile, avatar, inventory, catalog and watch. Those owners must run `ONLY=<section>` themselves.
3. **Three of our five browser scripts load the live roblox.com, logged out** (`e2e-item`, `e2e-itemextras`, `e2e-btrextras`). They cannot run in Cloud under the plan's rules, and they fail when Roblox rate-limits the machine. They are for the owner's PC only.
4. **A simpler build exists for one part, and I recommend it:** do not split the item block into many lazy modules. One small hook plus one page module is enough. Only three things deserve their own file load: the 3D UI, the viewer, and the file reader.

## 1. Features

"Item" = `/catalog/<id>`, "Bundle" = `/bundles/<id>`, both with an optional language prefix. All defaults are the shipped ones and stay.

| # | Feature | Setting id | Default | Pages |
|---|---|---|---|---|
| 1 | The ROXTRA block under the price (master switch for 2-13) | `items.extras` | on | Item, Bundle |
| 2 | "Sell at" box on Limiteds: what you keep when you resell one (70%, or 50% when the community made it: Roblox pays creators of other items 30 to 70%, so nothing is said there) | `items.fee` | on | Item |
| 3 | Price floor, and how far the price is from it (login) | `items.priceFloor` | on | Item, Bundle |
| 4 | Hidden sale timer | `items.saleTimer` | on | Item, Bundle |
| 5 | Price on items you own (login) | `items.ownedPrice` | on | Item, Bundle |
| 6 | Estimated RAP after you buy | `items.rapAfter` | on | Item |
| 7 | Friends who own this, on a click (login) | `items.friendsOwn` | on | Item, Bundle |
| 8 | Also sold in these games | `items.soldIn` | on | Item, Bundle |
| 9 | Owned since / last equipped, on a click (login) | `items.owned` | on | Item, Bundle |
| 10 | Bundles an item comes in | `items.bundles` | on | Item |
| 11 | Items in this bundle, Copy and Copy all IDs | `items.bundleIds` | on | Bundle |
| 12 | Wear / Take off row (control is `avatar`'s `itemwear.ts`) | `items.wear` | **off** | Item |
| 13 | Recently viewed, price changes, remove, clear (login) | `items.recent` | on | Item, Bundle, `/catalog` |
| 14 | Market insights shell: title and Copy ID. The row (value, demand, trend, sold per day) and what is behind More are `trades-money`'s `item/` | `item.insights` (child `item.rolimons` is theirs) | on | Item (Limited) |
| 15 | Updated and Sales rows; exact time on Created | `item.updatedSales` | on | Item |
| 16 | File row: main download by kind, File, Texture, Mesh, Content, Explorer | `item.assetTools` | on | Item |
| 17 | The same main download and Explorer as icons next to the cart | `item.assetTools` | on | Item |
| 18 | Explorer / Content window | `item.assetTools` | on | Item |
| 19 | Version list with Save, on your own or your community's items (login) | `item.versions` | on | Item |
| 20 | 3D view and try-on: my avatar or item only, emotes, bundles (login) | `item3d.enabled` | on | Item, Bundle |
| 21 | Opens in 3D by itself: `me`, `item` or `click` | `item3d.on` | `me` | Item, Bundle |
| 22 | "Test on avatar" button (opens `catalog-buying`'s UGC Tester) | `avatar.ugcTester` (theirs) | on | Item, Bundle |

`item3d.on` also accepts the old stored value `mannequin`, read as `item` (`item3dUi.ts:123`). Keep that.

### Lines under "Items and inventory" in FEATURES.md that belong to others

- `catalog-buying`: Owned tick, Hide owned, "12 left", Buy on cards, hidden items (`items.hidden`), UGC Tester, **and all of "Desktop item previews"** (`items.hover`; it only borrows our viewer).
- `trades-money`: inventory panel, favourites, Limiteds values, the Rolimons card and chart.
- `discover-chat`: item alerts.

### Missing from FEATURES.md

- The 3D view has no line of its own. It is only mentioned in passing under the UGC Tester and hover previews. `item3d.on`, on by default, is not described at all.
- Template, Image, Audio, Texture and Mesh downloads; the two icons next to the cart (17).
- Download on `create.roblox.com` (`communities`).
- Recently viewed on the `/catalog` page, Clear history, Copy ID.

### Against docs/rovalra-parity.md

- **Out of date:** `recentlyViewedEnabled` says price changes are not shown. They are ("down R$ 10"), and `e2e-itemextras` tests it.
- Partial, stays partial: friends' "owned since"; reworked attribute rows; version history on Creator Hub.
- Missing, not promised, not built here: previous price, favourite an asset, off-sale create page, bloom in 3D, Marketplace hero banners.
- Must survive (marked `has`): `item.insights`, `item3d.*`, `item.assetTools` (Content and Explorer), `items.priceFloor`, `items.bundles`, `items.owned`, `items.ownedPrice`, `items.bundleIds`.

## 2. Data

### Storage (shapes must not change)

| Key | Where | Shape | Notes |
|---|---|---|---|
| `roxtra.recentItems` | `chrome.storage.local` | `{ "<userId>": [{ id, type: "Asset"\|"Bundle", name, price?: number\|null, at }] }` | Newest first, 30 per account. `price`: number = last seen, `null` = was off sale, absent = never looked up. Old versions left an `anon` entry: never read, changed or removed. **Power Search (`catalog-buying`) reads this key too.** |
| `rx.itm.friends` | `sessionStorage` | `{ uid, v: { "Asset:1": { owners:[{id,name}], checked, total, at } } }` | 10 min per entry, 40 entries, one account |
| `rx.v3d.done` | `sessionStorage` | `{ "<definitionKey>": "<model JSON url>" }` | 40 entries. An expired url is rebuilt |

`shared/itemextras.ts` also holds the owned-card cache used by `itemcards.ts`; that goes to `catalog-buying`.

### Messages

None. The area never talks to the background worker.

### Roblox endpoints (all read-only)

| Request | When | Limits and quirks |
|---|---|---|
| `GET catalog/v1/catalog/items/{id}/details?itemType=` | block nears the screen | The one source for most cells. Roblox itself calls it and gets 429 after many loads from one IP |
| `POST catalog/v1/catalog/items/details` | history opened; 3D when the page does not say the type | 120 ids at most in our code. Needs the 403 token handshake |
| `GET economy/v2/assets/{id}/details` | Updated, Sales, File | Dates, sales, type id, creator. Limit unknown |
| `GET apis/marketplace-sales/v1/item/{collectibleItemId}/resale-data` | Limiteds | Current RAP and history |
| `GET economy/v1/assets/{id}/resale-data` | fallback for Limiteds without a collectible id | **Frozen since 2025-01-31** |
| `GET itemconfiguration/v1/items/price-floor?...` | logged in | 401/403 logged out: hide quietly. Heads ask as type 2; full masks use a fixed `categoryId`. **2026-12-24: 404 for every kind on the one account tried, so no floor shows there.** `creationType=2` answers, but that is the floor for items made inside games: do not switch |
| `GET catalog/v1/assets/{id}/bundles?limit=25` | Item | |
| `POST apis/marketplace-items/v1/items/details` | collectible with no game listed | Answer is an array or `{data}` |
| `GET games/v1/games?universeIds=` | sold in games | 8 at most |
| `GET avatar/v1/avatar-inventory?sortOption=recentAdded\|recentEquipped` | click only | 100 per page, 8 pages per sort. The live `recentAdded` answer had no `lastEquipTime`, hence the second scan |
| `GET friends/v1/users/{me}/friends`, then `GET inventory/v1/users/{f}/items/{type}/{id}/is-owned` | click only | No batch exists. 100 friends at most, 8 at a time, stop on 429. 403 = private inventory |
| `GET develop/v1/assets/{id}/saved-versions?limit=25` | click only | `assetVersionNumber`, `created`, `isPublished`, in pages (read 2026-12-24). Limits: 10, 25, 50, 100 |
| `GET groups/v1/users/{me}/groups/roles` | version list on community items | Rank 254 and up = owner or admin |
| `GET assetdelivery/v2/assetId/{id}[/version/{n}]`, then the CDN link | click only | Newer items answer 401 logged out. The link is `*.rbxcdn.com` or `*.roblox.com`; fetch it **without** cookies |
| `GET thumbnails/v1/assets-thumbnail-3d?assetId=` | "Item only" | 403 logged out. `Pending` needs polling (6 × 1.5 s) |
| `GET avatar/v2/avatar/users/{me}/avatar` | "On my avatar" | |
| `GET catalog/v1/bundles/{id}/details` + outfit details | 3D on bundles | |
| `POST avatar/v1/avatar/render` (`avatarRender.ts`) | 3D | Changes nothing. `Pending` is polled. 429 is common; the logged-out limit was 1 per 60 s |
| `t{0-7}.rbxcdn.com/{hash}` | 3D | JSON → OBJ, MTL, textures. A real avatar was a 2.8 MB OBJ with 22,167 vertices. `v` lines carry 7 numbers, and the model sits about 100 units up |

### Page facts we lean on

- Price area: `#asset-resale-data-container`, `#price-chart`. Logged in, that container also holds "Owned Items" and every reseller, so we insert before that block (`itemanchor.ts`).
- Info rows: `#item-details .item-info-row-container`. Ids repeat across rows: find rows by label, never by id.
- Name: `.item-details-name-row h1`. Picture: `.item-details-thumbnail-container`. Roblox's 3D button: `button.enable-three-dee`, logged in only.
- Roblox redraws parts of the page after load and can drop what we inserted.

## 3. Rules and edge cases

Short names: **IX** `e2e-itemextras`, **BT** `e2e-btrextras`, **3D** `e2e-view3d`, **IT** `e2e-item-timing`, **EI** `e2e-item`, **u:** unit test.

| Rule | Proof |
|---|---|
| Language paths (`/de/catalog/5`) work; `/catalog` is not an item | u:itemextras |
| The fee is floored: a price of 1 keeps 0 | u:itemextras, IX |
| The typed price accepts "1,584" and " 50 ", refuses "-3" and "1.5" | u:itemextras |
| "Sell at" shows only on items you can resell | IX |
| Floor query shape for heads, masks, bodysuits, PBR, collectibles | u:itemextras, IX |
| Off sale means no price; owned items show theirs | u:itemextras, IX |
| A deadline in the past is no timer | u:itemextras |
| RAP estimate moves a tenth of the way, never without a RAP | u:itemextras, IX |
| No duplicate price when lowest, owned and "Sell at" agree | IT `details` |
| Friends, inventory and versions ask nothing before a click | IX, IT `details` |
| Friends: 100 at most, one account, 10 min, stops on 429 | u:itemextras, IX; **429 stop: untested** |
| Owned since is found on page 2; second scan fills last equipped | u:itemextras, IX |
| Bundles look up their first asset | **untested** |
| History: per account, 30, newest first, `anon` and others untouched | u:itemextras, IX |
| History: nothing read or written logged out | IX |
| An item opened from Asset 5 and Bundle 5 are two entries | u:itemextras |
| Copy says "failed" when the clipboard refuses | IT `copy`; **bundle Copy failure: untested** |
| Copy all IDs copies assets only and leaves the list shut | u:bundleids, IX |
| Wear: a page script's click opens and sends nothing; one request after a real confirm | IX |
| Block sits above the reseller list when logged in | **untested** (IX sees the logged-out page) |
| Block survives a Roblox redraw | **untested** |
| Updated only when it differs by over a minute; no Sales row at 0 | u:itemextras, BT |
| Our info rows return after a redraw (20 s) | **untested** |
| Versions only for the creator, or rank 254+ in the community | BT (user); **community: untested** |
| Collapsed versions hide Load more | IT `details`, BT |
| File type is read from the bytes, not the name | u:assetkind |
| A Tool's own `TextureId` is its backpack icon, not its texture | u:assetkind |
| File names are cleaned | u:assetkind, u:itemextras |
| File link only from Roblox hosts, no cookies, 16 MB at most | **untested** |
| 401, 403, 404 and network each get their own sentence | **untested** |
| Model reader: bounds, LZ4 lies, 32 MB per chunk, 96 MB total, 20,000 instances, parent loops | u:btrextras |
| Zstandard files are reported, not read | u:btrextras |
| Tree builds 1,500 rows at most | **untested** |
| 3D: 2D picture stays until the first frame; no layout shift | 3D E1 |
| Nothing loads until the picture is on screen | 3D E4 |
| Logged out: no auto-open, no request; a click shows the login note | 3D E3, D4 |
| Same-slot item replaces, stackable is added, bundle keeps your colours | 3D D, D2, E5 |
| Emotes play on a stand-in body | **untested here** |
| Roblox's 3D button opens our view and its own handler does not run | 3D E2; IT `item` |
| Closing while a model builds stops it | IT `pending` |
| 429: countdown, no automatic retry, Try again | 3D D3 |
| Closing **during** that countdown stops everything | **untested, and broken** (4.1) |
| Idle, off screen or hidden tab: zero frames; turning stops after 20 s | 3D A, B, B2 |
| Pixel ratio capped at 2; context loss recovers; touch, wheel, keys | 3D A; **keys: untested** |
| "Lighter visuals": turns only while the pointer is on it | **untested** |

## 4. Known problems in 0.8.0

### Bugs

1. **Closing the 3D view during a 429 countdown sends another render request.** `view3d.ts:642` resolves the wait on close, `:357` then loops, and `:346-347` asks again. **[run]** 1 request while the countdown showed, 2 after closing. It spends the limit we were told to respect.
2. **A crafted model file freezes the tab when someone clicks Explorer, Content, Texture or Mesh.** The file comes from whoever made the item. **[run]**
   - Unclosed tags in an XML file: 256 KB takes 6.1 s, and it grows with the square of the size. The limit is 16 MB (`rbxm.ts:194`, `:21`). Unclosed comments: 256 KB takes 3.4 s.
   - 20,000 nested parts: 10.4 s, because every node walks to the root (`rbxm.ts:168`).
   - 5,000 nested parts overflow the stack in `contentRefs` (`rbxm.ts:248`). Texture and Mesh then say "Couldn't reach Roblox", which is false.
   - **[guess]** Roblox may rewrite uploads and block some of these. We must not depend on it.
3. **History loses entries when two tabs are open.** The list is read when opened and written back whole on Remove (`itemextras.ts:130`), and each save is a separate read and write (`:101-105`). Items viewed in another tab in between are erased. **[code]**
4. **Friends' names are not hidden in streamer mode.** No selector in `shared/streamer.ts` covers our block, and `friendsOwnSub` prints up to three names. This breaks a rule of the plan. **[code]**
5. **No friends reads as a failure.** An empty list returns `null` (`itemextras.ts:275`), so the link says "Could not check. Try again" (`:326`). **[code]**
6. **The friends note is wrong above 100 friends.** With 250 friends and 100 answers it says "Checked 100 of 250 friends (private inventories cannot be seen)". The rest were never asked (`shared/itemextras.ts:331`). **[run]** A unit test locks in this wording.
7. **An owned item past the first 800 says "Never equipped, or not in your recent list".** The honest "Not found in the first 800" line cannot be reached, because the last-equipped flag is always on (`itemextras.ts:247-248`, `:373`). **[code]**
8. **"Reduce animations" does not stop the 3D turning.** The viewer reads only the system setting (`view3d.ts:392`), not `perf.reduceMotion`. **[code]**
9. **Switching quickly between "On my avatar" and "Item only" blanks the picture.** A second switch before the first mounts sees no previous view (`item3dUi.ts:186`, `:216`, `:220`). **[code]**, not reproduced.
10. **Turning a setting off does nothing until a reload.** None of our files watches settings. The plan now requires cleanup. **[code]**

### Slow paths and duplicate work

Sizes are minified bytes from a 0.8.0 build **[run]**.

1. **An off-by-default feature ships to everyone.** `items.wear` is off, yet `itemextras.ts:19` pulls in 15,003 bytes for it (`itemwear`, `avatarwear`, `avatareditor`, `thumbcam`).
2. **Everything loads at once.** `page-item.js` is 106,113 bytes. Our own code in it is about 41,800, before that wear code. The marketplace list and bundle pages carry nearly all of it too (`page-catalog.js` 99,757, `page-bundle.js` 99,681).
3. **Shared code is copied into each lazy file:** about 13,100 bytes of the Explorer's 28,473, 6,400 of the 3D UI's 18,488 and 5,700 of the viewer's 33,310.
4. **The same item is asked for three ways:** the details GET, a details POST just for the lowest price the GET already has (`item.ts:86`), and economy v2.
5. **Every ordinary item costs a wasted request.** `getResaleHistory` falls through to the frozen economy route even when the item is not a Limited (`api.ts:269`, from `item.ts:46`), and may retry on 429 (`api.ts:259`).
6. **Community roles are read on page load** for every community-made item (`itemextras.ts:513`), only to decide whether to show Versions.
7. **The same file is downloaded and parsed again** for Download, Texture, Mesh, Content and Explorer (`itemfile.ts:52`, `:67`, `:95`; `explorer.ts:95`).
8. **A real avatar model blocks the page while it is parsed.** A 3.5 MB OBJ took 74-183 ms per parse on this machine **[run]**, in one piece, on page open by default.
9. **Each 3D frame** writes five `data-` attributes, reads the canvas size four times and rebuilds two arrays (`view3d.ts:399`, `:445-446`, `:465-470`).
10. **Late cells move the page.** The price floor is put *first* when it arrives (`itemextras.ts:392`); bundles, games and the RAP line are added after the fact.
11. Polling: the item name every 250 ms for up to 15 s (`itemextras.ts:166-171`).
12. Written twice: file-name cleaning (`assetkind.ts:29`, `shared/itemextras.ts:205`), id parsing (`shared/itemextras.ts:26`, `btrextras.ts:5`), content-link matching (`rbxm.ts:238`, `assetkind.ts:78`, `explorer.ts:111`). `downloadUrl` is used by a test only.

## 5. The new design

### 5.1 Files (`src/features/items/`), as built

| File | Job |
|---|---|
| `start.feature.ts`, `card.shared.ts` | On the page from the start: the card, its rows and its place, with an empty Details row |
| `visit.feature.ts`, `recent.ts` | Writes the visit to the history; the history's rules and storage |
| `block.feature.ts`, `cells.ts`, `bits.ts`, `bundleIds.ts`, `recentList.ts` | Details and History rows |
| `owned.ts`, `friends.ts` | The two lookups after a press |
| `market.feature.ts` | Market insights on a Limited |
| `facts.feature.ts` | Updated, Sales, exact time on Created |
| `wear.feature.ts` | The Avatar row, with `avatar`'s control |
| `landing.feature.ts` | Recently viewed on `/catalog` |
| `view.feature.ts`, `source.ts`, `stages.ts` | The 3D screen, what it asks Roblox, and its rules; the viewer is `avatar`'s |
| `files/file.feature.ts`, `files/buttons.ts`, `files/versions.ts` | File row, cart icons, versions |
| `files/reader.ts`, `files/tree.ts`, `files/rbxm.ts` | Explorer and Content, loaded on the first press |
| `files/fetch.shared.ts`, `files/kind.ts` | One cached download, file types and names |
| `files/createStore.feature.ts` | Button on `create.roblox.com` |
| `parse.shared.ts`, `data.ts`, `ask.ts`, `page.shared.ts` | Pure rules, shared questions, what the parts tell each other |
| `public.ts` | What other areas may import |

### 5.2 What loads when

| Moment | Loads | Asks Roblox |
|---|---|---|
| Page start | `start.ts` | nothing |
| Picture on screen, 3D on | `view/item3d.ts`, then the viewer | avatar, render, model files |
| Block within 300 px | `page.ts` | details, then only what that item needs |
| Limited confirmed by details | `market.ts` | sales history once |
| Click on Friends, Owned since, Versions, History | its file | its own calls |
| Click on a File button or cart icon | `files/*` | the file, once |
| `items.wear` on and the item is owned | `avatar`'s control | avatar and rules |

### 5.3 At least twice as light

- **Start bytes:** our part of the item page goes from about 56,800 bytes (41,800 ours + 15,003 for wear) to a budget of **4,000**. Bundle and list pages get the same or less. The page total also depends on the other owners of that page.
- **Lazy bytes:** 3D UI, viewer and Explorer together go from 80,271 to a budget of **45,000**, mostly by not copying shared code.
- **Requests, ordinary item, logged in:** the wasted resale call goes; roles are read only when the File row is on screen. **Limited:** the details POST and its token handshake go too.
- **3D:** parsing is cut into slices under 8 ms that give way to the page. A worker is not planned: a content script cannot simply start one from an extension address, and Roblox's page rules may block other ways **[guess]**. Frame work becomes: cached size, one sorted list rebuilt only when the angle crosses a sort change, attributes written at most 4 times a second and once at rest.
- **File reader:** one linear scan with a time budget instead of the large pattern, depth stored per node, no recursion. Target: any 16 MB file is read or refused within 500 ms.

Main-thread time was not measured here; it needs a browser on the owner's PC.

### 5.4 Behaviour that changes on purpose

- History writes merge with what is stored: Remove deletes one entry, Clear empties one account, and neither can undo another tab.
- Closing the 3D view cancels waits, polls and downloads.
- Friends: "You have no friends to check"; above 100, "Asked 100 of your 250 friends"; private inventories are counted separately. Names carry the streamer-mode mark.
- Owned: "Not found in your newest 800 items of this type."
- A file the reader cannot handle says so and still offers Download.
- Turning a setting off removes its UI at once.

### 5.5 Look and motion

All motion comes from `ui/motion`; nothing here writes its own transition. Roblox's Buy button stays the only filled button: ours are quiet outlines.

- **Block:** one flat card under the price, titled "Market insights" on Limiteds and "ROXTRA" elsewhere. Rows with a label on the left: Details, Avatar, File, Watch, History. Its height is reserved from the settings before any answer arrives. Placeholders cross-fade to values in place; a cell that has nothing to say fades and its neighbours slide over.
- **Details:** a grid of small facts in a fixed order: price floor, leaves sale in, price you own it at, friends, you own this. Late answers fill their own slot and never push another. "Estimated RAP" sits behind a small "?".
- **Fee box:** "You receive" counts to the new number as you type.
- **Limited:** four figures on top, chart left, table right; stacked below 800 px and at 360 px.
- **File row:** the main download first, then the others, in today's order. A button shows progress inside itself, then a tick; the sentence below is read out by screen readers.
- **Versions, History, bundle items:** open and close by sliding and fading; a second click reverses at once. A removed entry leaves and the list closes the gap.
- **Explorer / Content:** the shared dialog. Tabs slide their marker. The tree is a real tree for the keyboard (arrows, Home, End) and draws only visible rows, so the 1,500-row cap goes.
- **3D view:** the 2D picture stays until the first frame, then a cross-fade in the same box. "On my avatar / Item only" slides its marker and cross-fades the models; the old one stays until the new one has drawn, however fast you switch. Loading is one small chip. The idle turn lasts 20 s, then stops; none with reduced motion.
- **Updated / Sales:** plain Roblox-style rows. They cannot be reserved, because we do not know whether they exist. If the section is on screen, the rows below slide once.

### 5.6 `public.ts`

- `itemRow(ctx, row)`, `showRow(host, on)`, `cardPlace()`: rows in the ROXTRA card (`discover-chat` uses `watch`).
- `cardItem`, `itemHref`, `itemKey`, `parseDetails`, `parsePrice`, types `ItemDetails`, `ItemRef`, `ItemType`.
- `readRecent(userId)` for Power Search.

### 5.7 Every old file

| Old file | Fate |
|---|---|
| `content/item.ts` | Rewritten as `market.ts` |
| `content/itemextras.ts` | Split into `page`, `cells`, `owned`, `friends`, `recent`, `facts`. Its catalog-card start-up (`:545-548`) goes to `catalog-buying` |
| `content/item3d.ts` | Merged into `start.ts` |
| `content/item3dUi.ts` | Rewritten as `view/item3d.ts` |
| `content/view3d.ts` | Rewritten as `view/viewer`, `gl`, `scene` |
| `content/explorer.ts` | Rewritten as `files/explorer.ts` |
| `content/pages/item.ts`, `pages/bundle.ts` | Dropped: core's page registry starts features. `/catalog` history starts from `start.ts` |
| `shared/assetfile.ts` | Merged into `files/fetch.ts`, with one cached copy per page |
| `shared/assetkind.ts` | Merged into `files/kind.ts` |
| `shared/itemfile.ts` | Merged into `files/row.ts` and `facts.ts` |
| `shared/rbxm.ts` | Rewritten as `files/rbxm.ts` |
| `shared/bundleids.ts` | Merged into `cells.ts`, written new in December 2026 |
| `shared/itemextras.ts` | Used as `parse.ts`. Card, owned and stock helpers go to `catalog-buying`; `downloadUrl` is dropped |
| `shared/itemanchor.ts` | Merged into `page.ts` |
| `shared/view3dLoader.ts` | Merged into `api.ts` |
| `shared/btrextras.ts` | **Dropped here.** `linkTarget`, `MENU_PATTERNS` → `foundation`; `compactBadgeStat` → `games`; `exactRobux` → `trades-money`; `INV_CATEGORIES`, `parseInventory` → `profile`; `universeFromHref`, `playingText`, `presenceHref` → `home-friends` |
| `test/e2e-item.mjs`, `e2e-itemextras.mjs`, `e2e-view3d.mjs` | Used |
| `test/e2e-btrextras.mjs` | Used for item rows, file, Explorer, versions. Badge, catalog, Home, balance and right-click parts prove other areas |
| `test/e2e-item-timing.mjs` | Used for 4 of 15 sections |
| `test/unit/assetkind`, `bundleids`, `itemextras` | Used, pointed at the new files |
| `test/unit/btrextras.test.mjs` | The model-reader half is ours; the rest follows the helpers above |

## 6. Needs

### From core

1. A page registry: "run this on `/catalog/<id>`, `/bundles/<id>`, `/catalog`", language prefixes included, with a stop signal when the page changes or a setting turns off.
2. Settings: read, watch, and "my feature was turned off".
3. Lazy file loading with shared code kept in one place, also callable from `create.roblox.com`.
4. Requests: dedupe, cache time, cancel signal, "do not retry on 429" with the wait time, status on errors, and a guard that no cookie leaves Roblox hosts. Plus a plain, cookie-free download with a size limit and cancel for `*.rbxcdn.com`.
5. The one page observer: wait for an element, and "put this back if Roblox drops it".
6. "Near the screen" and "on screen and tab visible" helpers.
7. An atomic change to one storage key (read, change, write in turn across tabs). Without it, bug 4.3 cannot be fully fixed.
8. The signed-in user id, cached.
9. Batched thumbnails for assets.
10. The rule on imports between features (section 0).

### From ui

1. Card with labelled rows and a reserved height; a fact cell with placeholder, value and note.
2. Buttons: outline, icon only, busy and done states.
3. A segmented switch and tabs with a sliding marker.
4. A dialog with focus return, Escape and a phone layout.
5. An expandable section, and list add / remove / reorder.
6. Number change, cross-fade, a small loading chip.
7. A "?" note and tooltip.
8. A list that draws only visible rows, usable as a tree.
9. One answer to "is motion reduced?" covering the system setting and `perf.reduceMotion`, readable by the 3D loop.
10. A mark that hides content in streamer mode.

### From other areas

- `avatar`: `renderBody`, `buildItemAvatar`, `previewable`, `definitionKey`, the OBJ and MTL parsers, `renderAvatar` with cancel, outfit details, `playEmote`, `wearControl`.
- `trades-money`: `mount(section, ctx)` for the value card and chart, `windowStats`, `trendPct`, `premiumPct`, `robuxAfterTax`.
- `catalog-buying`: `openTester`, and room in the block's order for its rows. They own `itemblock.ts`; I propose the block moves here, since every row except Watch is ours.
- `discover-chat`: the Watch row, mounted through the block.

## 7. Test plan

### Browser scripts (owner's PC, new build through `RX_OUT`)

| Command | Covers | Network |
|---|---|---|
| `node test/e2e-view3d.mjs` | 3D view and viewer | all mocked |
| `ONLY=pending`, `item`, `copy`, `details` with `node test/e2e-item-timing.mjs` | close, native 3D button, copy, all cells | offline |
| `node test/e2e-itemextras.mjs` | block, history, friends, wear | **live, logged out**, then mocked |
| `node test/e2e-btrextras.mjs` | rows, files, Explorer, versions | **live, logged out**, then mocked |
| `node test/e2e-item.mjs` | Limited panel | **live, logged out** |

The four `item-timing` sections and `view3d` can run side by side. The three live ones share one IP limit: run them one after another.

### Test changes I expect (none weaker)

- `u:itemextras`, "Checked 100 of 143 friends (private inventories cannot be seen)": the sentence is false. Replaced by one that separates asked, private and not asked.
- `item-timing` `copy`: the stand-in answer must mark the item as a Limited, because we no longer ask for sales history on ordinary items. The assertion stays.
- `view3d`: checks that look for `content/item3d-ui.js` by name follow the new file names.
- Selectors where the UI kit renames a class.

### Unit tests to add (each fails when the named code breaks)

Data loss and privacy:
1. Two tabs: tab A opens history, tab B adds an item, tab A removes another. B's item survives. *Fails on 0.8.0.*
2. A write for account 10 leaves account 77 and `anon` byte for byte the same.
3. A damaged `roxtra.recentItems` never causes other accounts' entries to be overwritten.
4. A 0.8.0 history object reads back unchanged.
5. Friends' names always carry the streamer mark.

Logins and requests:

6. Closing during a 429 countdown sends nothing more. *Fails on 0.8.0.*
7. File downloads refuse any host but Roblox's (`evil.rbxcdn.com.example`, `http:`) and never send cookies.
8. 401, 403, 404, network and too-large each give their own sentence.
9. Friends: a 429 stops the asking and is not cached; zero friends is not an error.
10. Versions appear for the creator and rank 254+, and not at 253.

Money:

11. "You receive" equals price × share ÷ 100, floored, share 70 or 50, for every price from 0 to 10,000. Written as `price * 0.7` it is 1 Robux short for 143 of them (90 is the first) **[run]**; `test/items/parse.test.mjs` covers it.
12. The lowest price shown is the resale price on Limiteds and the sale price elsewhere, never an off-sale one.

Hostile files:

13. 1 MB each of unclosed tags, comments and CDATA, and 20,000 nested parts, finish in under 500 ms. *Fails on 0.8.0.*
14. Content links of a 20,000-deep file are listed without overflowing. *Fails on 0.8.0.*

This area spends nothing and stores no login. Its one account action, Wear, is off by default; `avatar` owns the request, and `e2e-itemextras` proves the click guard.

## 8. Not sure

- Whether Roblox now moves between items without a full page load. 0.8.0 assumes it does not (`item.ts:29` reads the id once). The new code will follow page changes either way.
- The limit on economy v2 details, and the logged-in shape of the version list. Neither was seen.
- Whether `lastEquipTime` still comes back for `recentEquipped`.
- Whether Chrome asks before saving several textures from one click.
- How often newer files use Zstandard. If most do, Explorer is weak on exactly the new items; reading it would need new code, since no dependency may be added.
- Real 3D speed on a low-end PC. Only the parser was timed, in Node, on a made-up model.

## 9. Status (phase 2)

### Built: all 22 features

Number 22, "Test on avatar", came in phase 3 (section 10). It has not been seen in a browser yet.

Seen in a real Chromium with a stand-in Roblox only: the four browser checks below pass. Not seen on the real site.

### From PR #34: create.roblox.com (`create/`)

- `item.animPreview` is gone since 1.2: Roblox plays Animated Images itself (seen 2026-12-24).
- `item.offSalePage` (`offSale.feature.ts`), `item.placeVersions` (`versions.feature.ts`), `item.storeFavorite` (`favorite.feature.ts` + `worker.ts`).
- `theme.feature.ts`: that site marks dark mode on `<html>`; the kit reads it from `<body>`.
- One row for Download (`files/createStore.feature.ts`) and Favourite, and Download sits inside the off-sale card. Either one alone keeps its own place.
- The favourite is sent by the worker: catalog.roblox.com gives create.roblox.com no token. The message carries the account that saw the question.
- What works there: `read`, `whoIs` (asks Roblox, the page does not say), `download` from file servers, `f/` files, worker messages with an own `from`. What does not: `write` to catalog.roblox.com, `from: "roblox"`.
- The store has two pages: one for signed-in visitors (read on 2026-12-24) and one for signed-out ones (read on 2026-12-21). `parse.ts` knows the buttons of both.
- **Guess:** the animated image's file. The version history table was read on 2026-12-24.
- Checks: `test/items/create.browser.mjs`, `create.test.mjs`.

### Built later: four features RoValra has too (decision 48)

The code was written new in December 2026, from descriptions only: `../CLEANROOM.md`.

Tested on stand-in pages only (`extras.browser.mjs`, `was.browser.mjs`, `wave2.test.mjs`). Not seen on the real site.

| Setting | Built | Where |
|---|---|---|
| `items.friendsOwnSince` | yes | `friendsSince.ts`, inside the "Who owns this" fact |
| `items.recentChanges` | yes | `recentList.ts`: the line that was already there ("R$ 60 · down R$ 10") obeys the switch, nothing new is drawn |
| `items.previousPrice` | yes | `previous.feature.ts` (page); cards: `catalog-buying/catalog/was.feature.ts` |
| `item.attributes` | yes, in part | `attributes.feature.ts`, `attributes.ts`. PBR, glow and transparency stay with Roblox's own row; Zstandard files say nothing |

Different from the reference on purpose:
- The parent bundle's price comes from the bundle list the card asks for anyway, not from `look-api`, and the line names the bundle.
- "Too many requests" keeps what was found and offers "Go on". Not found, private and no answer are three different words.
- `item.attributes` is the first thing that fetches an item's file without a press: 0.8.0 facts never did. It uses `fileBytes`, so Download and Explorer reuse that file.

Who else is there, and how it is solved:
- **Card price line:** Plus price (`plus.tier`) puts its line under the price, only when there is one. "was" stands on the line itself, only when there is none. Owned and stock pills are on the picture. The price is one more fact of `catalog-buying/catalog/facts.ts`, so Owned, stock, makers and this are one request.
- **Price block of the page:** the "With Plus" line needs a price; the previous price needs an off-sale item. `items.saleTimer` shows an end that is ahead, this one an end that is past.
- **Roblox's facts:** `info.ts` finds and draws rows for `item.updatedSales` and `item.attributes`. Attributes stands before Created, Updated and Sales after it, whoever loads first. If Roblox has an Attributes row, only what is missing is added to it.
- **Item pages Roblox answers with "not found"** belong to `items.hidden`; without a price block nothing here starts.

### Needs

- `catalog-buying`: import `../../items/public` instead of `public.shared` in `catalog/facts.ts`, then `items/public.shared.ts` can go.
- core: `download()` accepts only `*.rbxcdn.com`. Newer item files come from `contentdelivery.roblox.com`, and I need to tell "too large" from "no answer". So `files/fetch.shared.ts` keeps its own download, without cookies and limited to 16 MB and 60 s.
- `trades-money`: the feature that fills `valueCard` is not on the branch yet, so the chart's place in Market insights stays empty. An unknown RAP is handed over as 0, because its type has no `null`: it must read 0 as unknown.

### Private parts (decision 31)

- `friends`: names of friends who own the item.
- `friends` also covers the list of when they got it.
- `roxtra`: the recently viewed list, and "Owned since".
- Not masked: public item prices, also "You receive" and the price of an item you own (decision 39).

### Movable parts (decision 33)

`#rx-item` (the card), `#rx-item-tools` (cart icons), `#rx-recent` (list on `/catalog`), `#rx-create-download`. `#rx-item-3d` lies on the picture and moves with it.

### Browser checks to run on the owner's PC

`node build.mjs --test`, then with `RX_OUT=dist-test`: `node test/items/card.browser.mjs`, `market.browser.mjs`, `files.browser.mjs`, `view.browser.mjs`. All mocked.

Old scripts that cover this area: `e2e-view3d`, `e2e-item-layout`, `e2e-item-timing` (`ONLY=pending`, `item`, `copy`, `details`), and live, logged out: `e2e-itemextras`, `e2e-btrextras`, `e2e-item`. They need the new selectors: `#rx-item` (was `#rx-more`, `#rx-item-stack`), `#rx-item-3d` (`.rx-i3d-*`), `#rx-item-tools`, `#rx-recent`, `#rx-create-download`; the Explorer is the kit's dialog with `role=tree` (`.rx-ex*`).

### Changed old checks

- "Checked 100 of 143 friends (private inventories cannot be seen)" is now "Asked 100 of your 143 friends." plus a count of private inventories. The old sentence was false.
- `friendsOwnSub` is split into `ownerNames` (masked) and `friendsNote`. `refsInXml` is replaced by the full reader. `downloadUrl` is gone.
- `test/unit/itemblock.test.mjs`: the order of the rows is now fixed by the card itself; checked in `card.browser.mjs` and `market.browser.mjs`. Its Wear cases belong to `avatar`.
- `bundleids`, `assetkind`, `itemextras` and the model half of `btrextras` are ported with their assertions unchanged, apart from the lines above.

### Missing in FEATURES.md

See section 1. Also: the Creator Store button is in this area now.

### Review (one independent agent, once)

Seven findings, all real, all fixed: 3D and Explorer requests that outlived their view, two hostile files that held the page up, a part with a million properties, "No friend owns this" when nobody had answered, an off-sale item saved with a price, and "Clear history" leaving items saved while the clock was ahead. Each has a unit test. The fixes themselves were not reviewed again.

### Doubts

- Bundle pages may have neither `#item-details-container` nor `#item-container`. Then there is no card. 0.8.0 fell back to the page body after 4 s.
- Market insights waits for `#asset-resale-data-container`. If a Limited comes without it, nothing shows.
- Parts that start when "almost on screen" are not in the page-start number, but the card is near the top, so most load soon after.
- My own start code is 4.8 KB; the target was 4.0.

## 10. Phase 3: the old browser scripts

Runs on the owner's PC: builds `a5561b1`, `253e7af`, `4939fb1` and `74b382b`. What each one found is below.

Passing in the second run: `items/market`, `card`, `files`, `view`, `e2e-item-layout`, `e2e-item`. `card` has a new check since.

### How to run

`node build.mjs --test`, then `RX_OUT=dist-test node test/<name>.mjs`. That folder is also the default.

| Script | Data |
|---|---|
| `e2e-view3d` | mocked |
| `e2e-item-layout` | mocked; `ONLY=<section>` |
| `e2e-item-timing` | mocked; `ONLY=<section>`, `SHOTS=<dir>` |
| `e2e-item` | live, signed out |
| `e2e-itemextras` | live and mocked parts |
| `e2e-btrextras` | live and mocked parts |

Shared helpers: `test/items/old.mjs`. The two scripts that used to test loose modules (`timing`, `layout`) now test the built extension.

### First run: what was wrong

Product, fixed:
- The owned price stayed in the row, hidden, when the market part was drawn first. Now it is not drawn, and a row left empty goes away.
- "Sell at" lost what was typed while the row faded in: the kit ignores typing then. The calculator now listens itself. It only does a sum.

Test, fixed:
- `e2e-item`, `e2e-item-layout`: the chart says "Sale price", not "average". The exact value is the kit's tooltip, not a `title`.
- `e2e-item-layout`: the owned count is a number in the Hide owned button. "Nothing owned is left" could not fail before; now it can.
- `e2e-itemextras`: the made-up sign-in came after our card was drawn. Now it is in the head before the page, as on Roblox.
- `e2e-btrextras`: Roblox limited the PC (`/request-error`). The live scripts now visit at most once per 5 s, and a limited part starts again after a minute, twice at most.
- `e2e-btrextras`: ticks come from Roblox's list first. The one-by-one question is tested with a list that leaves `owned` out.
- `e2e-view3d`: the avatar area waits 5 s at least after a 429, so the mock now asks for 6.
- `e2e-item-timing`: a kit checkbox is found by role; the roller by its words; WebGL is asked for in the browser start, because the viewer needs it (it was not why no preview was drawn, see below).

### Second run: what was wrong

Product, fixed:
- "Recently viewed", opened before Roblox drew the item's name, never got that item. Now it joins the open list, and the focus stays. Mocked check: `card.browser.mjs`, "a name that Roblox draws late".

Product, not mine, fixed by the avatar area in `4939fb1`:
- `e2e-view3d`, "content bundles do not contain the viewer": `f/avatar-gallery.js` had a second copy of the viewer.

Test, fixed:
- `e2e-view3d` D3: a comment in the middle of a line swallowed the code after it.
- `e2e-item-timing`, preview and single-slot roll: the avatar mocks' own render answer won over this script's, so no model was built.
- `e2e-item-timing`, late category: the kind is chosen through the kit's button and its list. "The other slots are rolled" failed only because of this.
- `e2e-item-timing`, "restore returns the card": split in two. The card is back (0.8.0's check), and it is there once. Cause not certain. Guess: a fading copy hung because the covered page drew no frames; the kit now limits that time (`fe01175`). A failure prints the cards.
- `e2e-btrextras`, window centred: measured the full-size dialog element, not the window in it.
- `e2e-btrextras`, badge stats: now scrolls to the badge list itself, as the feature starts near it. Cause not certain. A failure now prints what the page had.
- `e2e-btrextras`, versions: the item's facts are fully mocked, so a limit at Roblox can't stop it.
- `e2e-itemextras`, `e2e-btrextras`, buttons not found by role. Guess: Roblox's login dialog hides the page behind it from screen readers. `signIn` now undoes that. If a button is still missing, `shows` prints the reason.

### Third run (build `4939fb1`): what was wrong

Passing: `e2e-view3d` (80), `e2e-itemextras` (45). The avatar gallery no longer packs its own viewer. Nothing in the product was wrong in the three stops below.

Test, fixed, **not run again yet**:
- `items/card`, the bundle's items, and `e2e-item-timing`, tabs. Guess: pressed while the row or window was less than half faded in. The kit drops such a press on purpose. `patient` in `old.mjs` now makes every `locator.click()` wait for that, at most 3 s, with the kit's own limit.
- `e2e-item-timing`, late category: an option is called "Hat" plus its group, so the exact name "Hat" never matched. The roller stop came from this: nothing was loaded to roll.
- `e2e-btrextras`, first part: Roblox refused the page. The second time the File row stayed away. Guess: the question about the item was refused (429). As in 0.8.0, there is no File row without that answer. `live` now also sees refused questions, says which one, and starts the part again.
- The live scripts and `timing` name everything that failed once more at the end.

### Fourth run (build `74b382b`): what was wrong

Passing: `items/market` (18), `files` (17), `view` (14), `e2e-item-layout` (87), `e2e-item` (5), `e2e-item-timing` (57), `e2e-itemextras` (46). `items/card` passed 27, `e2e-btrextras` 43.

Test, fixed, **not run again yet**. Nothing in the product was wrong:
- `items/card`, a late name: "Recently viewed" was switched off further up and never on again.
- `e2e-btrextras`, window centred: the page keeps 15 px free for its scrollbar, and `clientWidth` counted them. The window is now compared with the area the browser gives to fixed elements, which must reach the edge but for a scrollbar.
- `e2e-btrextras`, right-click items: the script wrote the setting without telling the worker. A real save does tell it, so the script now does too (`__rxPing`, as in `e2e-playtime`).

Every part goes on after another one fails: `part`/`step` in `old.mjs`, `part` in `world.mjs`.

### Gaps built (0.8.0 did it, the new code did not)

- Market insights survives a failed details answer: `detailsAnyway` asks the list question instead. Not after a 429. Unit test: `data.test.mjs`.
- The Robux calculator shows for every item with a resale price, not only for Limiteds.
- An owned item's lowest price is said once, not twice.
- The friends button reads "Who owns this" again, not "Friends".
- Feature 22, "Test on avatar" (new, not a gap): second row under the 3D view's bar, only while `avatar.ugcTester` is on.

### Changed assertions

`e2e-view3d`
- The viewer can no longer be imported from a fixed address. The same facts are proved through "Item only" with Roblox's own model; the three failures are read from the words on the picture.
- "The picture stays while the 3D loads": the answer is now held back, so the check always runs. Before, it could be passed over.
- 2D/3D are radios (`aria-checked`), and the files are `f/avatar-viewer.js` and `f/items-view.js`.

`e2e-item-timing`
- `window.confirm` became the kit's confirm window.
- "Pending" proves that the stage is gone before the answer arrives, and that no question follows.
- Viewer mounts are counted as canvases plus builds, because the module cannot be wrapped from outside.

`e2e-item`
- The chart's hover text is a small box: date, average price, sold. Same three facts.
- The bundle's id list is drawn when it is opened. So Copy is checked first, then the list.

`e2e-itemextras`
- The lowest price is read in Roblox's own price box: neither Market insights nor the calculator repeats it.
- Real presses replace script clicks: the kit refuses script clicks on purpose.

`e2e-btrextras`
- Streamer mode is switched on through its setting, not through a fake style tag.
- Copying goes through the menu's click event, not through a raw message: raw messages from outside are refused now.
- Explorer links read "Asset <id>". Card ids come from the links, not from `data-rx-key`.

`e2e-item-layout`
- There is one details question now. So "late listing" is tested as late price history.
- "290,000 beside 285,000" became "never two different prices": both now come from one answer.
- Shift+Tab still reaches Copy ID, but the chart and the friends button lie in between.
- The RAP estimate is a fact in Details, so the labelled rows are "Market, Details". Before, there were none.
- "Updated 3 min ago" has its own section: the saved download time is set back and the page reloaded, because the values now come from the real worker. It also proves that nothing is downloaded again.
- Page styles leaking in is tested with hostile page styles, because the card has its own root.

### Needs, phase 3

- `avatar`: is 5 s the shortest wait after a 429 on purpose? 0.8.0 waited what Roblox said. Confirm the confirm's line "Put on (1): …"; "Open N items" in the outfit gallery. Does the per-game outfit window show while the check is still pending?
- `trades-money`: confirm the words on the value card (RAP, Value, Demand, flags), the "All" range, "Oldest" in the inventory sort, and the exact-value tooltip "R$ 12,345".
- `trades-money`: `inventory.browser.mjs` looks for "Show hidden items" by label. A kit checkbox needs `getByRole("checkbox")`, so it will stop there too.

### Not checked

- `items/card` and `e2e-btrextras` after the fourth run. Sizes after the last changes in `recentList.ts`. Nobody else reviewed this phase.
- Last build, before those changes: item page 42.8 KB of 73.1, bundle 42.0 of 69.9, catalog 22.6 of 70.0. Not close. Close, but not mine: `core.js` (about 5 bytes left) and the profile page (2.5 to 3.6 KB left).
