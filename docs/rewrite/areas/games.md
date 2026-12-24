# Area: Game pages (`games`)

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Written from the 0.8.0 source at commit 8921a19. Line numbers point at `src/` unless a path says otherwise.
Proof words used below: **ran** = old code executed here with stubs; **read** = seen in the code, not executed; **guess** = neither.

## 0. Corrections to the brief

- **Four switches show the same numbers.** The strip, live stats, the Updated stat and the hover tips each fetch and paint on their own. The simpler build is one game-data store with four small painters. That is the core of this design.
- **The strip repeats Roblox's own stats row** (Active, Favorites, Visits). It stays because FEATURES.md promises it. The niche parts (IDs, Creator Hub, exact dates) move into a closed "Details" row.
- **Some of my files hold other areas' code, and other areas hold mine:**
  - `shared/gameextras.ts` contains the old bookmark format. Only `shared/discover.ts` (discover-chat) and `shared/bookmarkMove.ts` (home-friends) use it. Section 8 hands it over.
  - The tests for `shared/gameTools.ts` are `test/unit/rovalraports.test.mjs` and `test/e2e-rovalraports.mjs`, owned by foundation.
  - `compactBadgeStat` and its tests are owned by items. The headshot hash (`shared/bots.ts`) is owned by profile.
  - My old test files also check the dice button, private server links, playlists and the playtime chip. Those owners need them green too.
- **"Twice as light" is mostly a core win.** Of the 78 KB my lazy modules load by default, 45 KB is duplicated shared code. My own code still drops by about two thirds (section 5).

## 1. Features

Every feature runs on `/games/<placeId>` and its language forms (`/de/games/1`, `/pt-br/games/1`). 27 settings, plus one button that follows another area's setting.

### Top of the page

- `games.overview`, on: one line under the title: Details and the playtime chip slot. Details holds the exact created and updated times, the players' change of this visit with its line, copy place ID and universe ID, Creator Hub and Analytics links for managers. Players, visits, favorites, likes, server size and genre were taken out on 2026-12-22: Roblox's like bar and stats table show them.
- `games.liveStats`, on: Roblox's Active, Favorites and Visits follow the once-a-minute read.
- `games.updatedAgo`, on: Roblox's Updated stat reads "12 minutes ago" and keeps counting. Exact time in the tooltip.
- `games.statTips`, on: exact numbers when you hover or focus the stats or the like bar.
- `games.friendsPlayed`, on, signed in: "3 friends played" line. Click opens the list, newest first.
- `games.avatarNote`, on, signed in: note above Play when the game forces R6 or R15 and yours differs.
- `games.allAges`, on, managers only: "In review for all ages" under the creator.
- `games.botDetector`, **off**: "Some / Lots of possible bots" line from avatar headshots.
- `games.altText`, on: ALT button on carousel pictures that carry a real description. No request.
- `games.smallThumb`, **off**: 480 x 270 media, wider details column. CSS only.
- `discover.playlists` (owned by discover-chat), on, signed in: Playlist button beside Favorite. My part is the button; the popover is theirs.

### Tabs

- `games.subplaces`, on: Subplaces tab with search, four sorts, two directions, 12 at a time, version number. Also the line "Subplace of this experience · Open the main place" on a subplace.
- `games.tabOrder`, **off**: drag the tabs into your own order.
- `games.badgeTab`, **off**, child of `games.badges`: badge list in its own tab.

### Badges (parent `games.badges`, on; off turns all of these off)

- `games.badgeSort`, on: sort menu with ten orders, remembered.
- `games.badgePaging`, on, child of badgeSort: 15 a page, Previous / Next. Off means Show more.
- `games.badgeDate`, on, signed in: "You earned this: <date>", and the "You have 12 of 40" line.
- `games.badgeOwnership`, on, signed in: dims badges you do not own; also feeds the "12 of 40" line.
- `games.compactBadges`, on: "0.3%" with the rarity word in the tooltip, grouped award counts.
- `games.hiddenBadges`, on, signed in: button that finds badges you earned here that the list no longer shows. Only on click.

### End of About

- `games.creatorMore`, on, child of `games.overview`: up to 6 other games by the creator, by visits. Loads when scrolled to.
- `games.topSongs`, on: up to 6 songs. Loads when scrolled to.

### Store tab

- `store.passes`, on: toolbar in Roblox's Store tab. Search, sort, counts, owned chip, with-Plus price, discount, off-sale passes. Developer products on click, 400 a request, with created and updated dates on a second click.
- `store.saleFilter`, on, child of store.passes: All, On sale, Off sale, Discounted for you, Owned (signed in only). Starts on On sale.
- `store.spent`, on, signed in: "Total I spent in this game", on click, 500 purchases a click, at most 2,000.
- Also read: `plus.tier` (`auto`) and `plus.showFor` (`member`).

### For developers

- `games.badgeQuota`, **off**: "Free badges: 3 left today" in the stats row.
- `games.serverControls`, **off**, acts on the experience: "Restart servers for updates" and "Shut down all servers" in the "..." menu, managers only, confirm first.

### Compared with FEATURES.md

In the code, missing or wrong in FEATURES.md:

- The "Subplace of this experience" line, and the subplace search and version number.
- The Playlist button on the game page itself.
- `games.friendsPlayed` is listed under Friends, not Games.
- Badge extras are described as "four parts". There are seven child switches.
- Four badge sorts are named. There are ten.

Listed under Games in FEATURES.md but not mine: server browser, quick join, launch notice, launcher, private servers, region and playtime (servers); restricted games, paid price and private server link confirm (catalog-buying).

### Compared with docs/rovalra-parity.md

- "Exact created/updated: has" is **overstated**. Created shows month and year only, with no exact date anywhere (`content/gameOverview.ts:201`). The new Details row shows it.
- `badgeLayoutToggleEnabled`: no grid or list switch. Still partial.
- `shopWidgetsEnabled`: in-game offers are not shown. Still partial.
- Events tab and game trailer are missing there and here. I add none of these without a yes.

## 2. Data

### Storage (all keys and shapes stay)

- `localStorage["rx.badgeSort"]`: one of the ten sort names. Anything else counts as `default`.
- `localStorage["rx.gameTabOrder"]`: JSON array of tab element ids.
- `localStorage["rx.bot.<placeId>"]`: `{t: ms, s: {sampled, bots, pct, level}}`. Good for 30 minutes, or 5 when `level` is `unknown`.
- `sessionStorage["rx.ov.sp.<universeId>"]`: JSON array of `[ms, players]`, at most 90.
- `chrome.storage.local["roxtra.gameBookmarks@<uid>"]`: old bookmarks. Moved once into `roxtra.playlists@<uid>` by the playlists code. I never write it.
- `sessionStorage["rx.psInvite"]` is read by `pages/game.ts` but belongs to catalog-buying.
- No IndexedDB. No message to the worker from my files.

The first four live in Roblox's page storage, so a page script can change them. They are read as untrusted and hold nothing private.

### Page elements used

- `#game-detail-meta-data` with `data-universe-id`, `data-root-place-id`, `data-place-name`.
- `.game-title-container`, `.game-creator`, `#game-details-play-button-container`, `ul.favorite-follow-vote-share`, `.voting-panel`.
- `.game-stat-container > li.game-stat > p.text-label + p.text-lead`.
- `#horizontal-tabs`, `.tab-content.rbx-tab-content`, `#about`, `#store`, `#tab-store`.
- `.game-badges-list > li.stack-row.badge-row`, `.badge-stats-info`.
- `#game-details-carousel-container .carousel-item > img[alt]`, `#game-context-menu ul.dropdown-menu`, `#rbx-configure-game`.

### Roblox endpoints

No limit below is a documented number except where it says so. All reads skip the automatic 429 retry unless noted.

- `games/v1/games?universeIds=`: numbers, dates, creator. Now at most one a minute.
- `games/v1/games/votes?universeIds=`: likes. Every 5 minutes.
- `games/v2/users/{id}/games`, `games/v2/groups/{id}/gamesV2`: `accessFilter=2&limit=50`, first page only. "Most visited" is therefore out of 50.
- `games/v1/games/{place}/servers/Public`: about **3 calls a minute** (note in `shared/api.ts`). Signed out it sends no player tokens. Only the bot check uses it.
- `badges/v1/universes/{id}/badges?limit=100`: old code stops at 10 pages. Roblox's own page asks for it too, so a page-wide counter cannot blame ROXTRA.
- `badges/v1/users/{uid}/badges/awarded-dates?badgeIds=`: 100 ids a request. A wrong shape means "unknown", never "not owned".
- `badges/v1/users/{uid}/badges?limit=100`: 15 pages, 150 ms apart, on click only.
- `badges/v1/universes/{id}/free-badges-quota`: answers a bare number.
- `develop/v2/universes/{id}/places?limit=100`: up to 20 pages.
- `POST develop/v1/assets/latest-versions`: a read sent as POST.
- `develop/v1/universes/multiget/permissions?ids=`: `canManage`.
- `POST apis/core-content/v1/universe-eligibility/batch`: a read sent as POST. **Never seen live.**
- `apis/music-discovery/v1/experience-songs?universeId=&limit=6`: `songs[]` with `assetId`, `title`, `artist`, `duration` in seconds, `albumArtAssetId`, and a `nextPageToken` (read 2026-12-24).
- `apis/game-passes/v1/universes/{id}/game-passes?pageSize=50&passView=Full`: without `passView=Full` there is no price, owned flag or base price.
- `apis/developer-products/v2/universes/{id}/developerproducts?limit=400`: PascalCase fields. The id is `ProductId`, not `DeveloperProductId`.
- `apis/developer-products/v1/developer-products/{id}/details`: one request per product, for the dates.
- `apis/transaction-records/v1/users/{uid}/transactions`: `Purchase`, 100 a page. Needs `sortOrder=Desc`; without it the oldest come first.
- `friends/v1/users/{uid}/friendsWhoPlayed`: needs the header `Roblox-Universe-Id`, so the header is part of the cache key.
- `avatar/v1/game-start-info?universeId=`: `MorphToR6`, `MorphToR15` or player choice.
- `POST users/v1/users`: names of friends, 100 ids.
- `thumbnails/v1/...`: badge, place, game, asset and headshot pictures. `POST /batch` takes 100 player tokens.
- `POST apis/matchmaking-api/v1/game-instances/launch-update`: **the only write.** `{universeId, closeOldVersionsOnly}`. Never run against a real experience.
- New: `apis/universes/v1/places/{placeId}/universe`, already used elsewhere in 0.8.0 (`content/copyUniverse.ts`). See B1.

## 3. Rules and edge cases

Test names: **gx** = `test/e2e-gameextras.mjs`, **ov** = `test/e2e-gameoverview.mjs`, **live** = `test/e2e-gameoverview-live.mjs`, **gs** = `test/e2e-gamestore.mjs`, **upd** = `test/e2e-gameupdated.mjs`, **rv** = `test/e2e-rovalraports.mjs`, **btr** = `test/e2e-btrextras.mjs`. **u-** = the unit test of that name.

### Numbers and time

- Counts round down: 999,999 reads "999K", 99.96% likes reads 99.9%. u-gameoverview, u-gameextras.
- Roblox's style is kept: "9.1M+" stays short with its plus, a full number stays full. u-gameoverview, ov.
- Roblox's own value node is hidden, never edited. Ours is a sibling with the same classes. ov, upd.
- Off means no request and Roblox's value untouched. ov, upd.
- One games read at load, shared by all four features. ov, upd.
- One read a minute while visible, none while hidden. Visible: ov. Hidden: u-updatedago covers the Updated timer; the strip's timer is untested.
- "yesterday" is the calendar day before and at least 24 hours ago; a future time is "just now". u-updatedago.
- A sample taken under 30 s after the last one replaces it; 90 at most; junk rows dropped. u-gameoverview.
- Genre "All" is hidden; a creator of unknown type is ignored. u-gameoverview.
- The strip stays inside the details column, above Play, with no overlap. ov, live.
- The strip repeats no number of Roblox's; copy buttons and sparkline behind Details. ov. Copy itself: untested.
- Hover tips work with no vote panel. gs. Like-bar tips: untested.
- Updated stat found by date when the label is not English. Untested.
- Creator Hub links only with `canManage`. Rule: u-gameoverview. Links on the page: untested.

### Lines under the creator

- Signed out: no friends or awarded-dates call. gx.
- Friends newest first, undated last, duplicates dropped, header sent. gx, u-gameextras.
- Names and faces are asked only when the list opens. Untested.
- Subplace line uses page data only. gx.
- Avatar note only when the forced type differs and both are known. Rule: u-gameextras. On the page: untested.
- Bot check: one server-list call, 5 heads from each of 50 servers, no verdict under 60 heads, both levels. gx, u-gameextras.
- All-ages notice only when managed and `underReview === true`. Untested.
- ALT skips the game's own name and hides when Roblox has its own ALT button. First: rv, u-rovalraports. Second: untested.
- An ALT click must not page the carousel. Untested.

### Tabs

- Our tab sits in one row with Roblox's; Roblox's tabs take over when clicked. gx.
- Hash opens the tab. Clicking sets the hash. Setting it: gx. Opening from a link: untested.
- Subplaces: one request, main place first, sort and search without another request. gx, u-gameextras.
- A failed subplaces load offers Try again.
- Saved tab order applies with CSS `order`; Roblox's nodes never move. ov. Dragging: untested.
- Tabs that arrive later are placed too. Untested.
- Badges tab shows only the list; About hides it. ov.

### Badges

- One batched request for all listed badges; sorted rows are decorated too. gx.
- A failed ownership read never dims anything. u-gameextras.
- The "12 of 40" line claims a total only when the list is complete. Rule: u-gameextras. On the page it is broken, see B4.
- Sort hides Roblox's list and gives it back on Default. gx.
- Unknown saved sort counts as default. Rule: u-gameextras. Reading the key: untested.
- Paging, Previous and Next: untested.
- Compact stats leave short and grouped numbers alone. btr, u-btrextras.
- Hidden badges: awarder must be a place of this game, not in its list, no duplicates. u-gameoverview. The button: untested.

### End of About

- Creator row and songs load only when scrolled to, sorted by visits, this game left out. ov, u-gameoverview.
- An empty answer removes the section. Untested.

### Store

- Nothing is requested before the Store tab opens. gs.
- The toolbar goes into Roblox's Store tab. Our own tab appears only when Roblox has none. gs, gx.
- Roblox's cards are matched by `/game-pass/<id>` link, else exact name; a name used twice is skipped. gs. The skip: untested.
- The toolbar comes back after Roblox redraws the pane. gs.
- An owned pass gets no Plus price. A price Roblox already cut is not cut twice. Free and over 1,000,000 get none. gs, u-gamestore.
- Off-sale items have no price and always sort last. u-gamestore.
- Products load on click; dates on a second click, one request per product. gs.
- Spending reads nothing before the click, 5 pages a click, 20 at most, and says how much it covered. gs. The 20-page stop: untested.
- Spent: only this universe; without one, only this game's places. Duplicates by `idHash` count once. u-gamestore.
- Spending without passes never loads passes. gs.

### Developer tools

- Quota accepts a whole number from 0 to 1000. u-rovalraports, rv.
- Server items appear only after `canManage`, right after Configure. rv.
- Cancel sends nothing; a script-made click on confirm sends nothing; one request per confirm. rv.

## 4. Known problems in the old code

### Safety, money and privacy

- **B1. Shut down can hit another experience than the dialog names.** Read. Both the universe id and the name come from page elements (`content/gameTools.ts:26-27, 77, 88, 92`). A page script can point them at a different experience you manage and show a harmless name.
- **B2. `canManage` accepts another universe's row.** Ran. One row for universe 8 passes for universe 7 (`shared/gameTools.ts:17`). `shared/gameOverview.ts:93-96` has a second, strict copy.
- **B3. The restart and shutdown request is not tied to the account that saw the dialog.** Read. No `expectedViewer` (`content/gameTools.ts:93`). A timeout is reported as "Couldn't update the servers", though it may have worked (`:95`).
- **B5. "Total I spent" forgets that it finished.** Ran. After "That is your whole history", one more click re-reads five pages and then says older purchases are missing (`content/gamestoreUi.ts:272-291`).
- **B6. Spending can count wrong.** Ran.
  - Rows without an id are added again on the next click: R$ 20 became R$ 40.
  - Rows with id 0 and no hash collapse into one: two R$ 10 rows gave R$ 10.
  - The currency is not checked, so a non-Robux row counts as Robux (`shared/gamestore.ts:198-206`).
  - Guess: rare, since live rows carry a hash.
- **B7. The spent total is not masked in streamer mode.** Read. `shared/streamer.ts` has no store selector at all.

### Wrong or missing on screen

- **B4. "You have 12 of 25 badges" when the game has 80.** Ran for the text, read for the cause. Sorting hides Roblox's More button and ours says "Next", so the list counts as complete (`content/gameextras.ts:317, 359`, CSS `:64`). The check also looks for the English word "more", so other languages always get the false total.
- **B8. One failed read at load loses the whole strip.** Read. No strip, live stats, copy buttons or creator row until a reload (`content/gameOverview.ts:149-150`). The Updated stat does the same (`content/gameUpdated.ts:38`).
- **B9. Fast clicks on Next show the wrong page.** Ran. "Page 3 of 4" with page 2's badges when the icon answers arrive out of order (`content/gameextras.ts:397-417`).
- **B10. Badge rows wait for their pictures.** Ran. Zero rows on screen until the thumbnail answer arrives (`content/gameextras.ts:402`).
- **B11. A failed badge sort says nothing.** Read. The menu reads "Rarest", the list stays in Roblox's order (`content/gameextras.ts:390`).
- **B12. A tab can never be dropped last, and saving forgets tabs.** Second part ran, first read. Dropping always inserts before the target. Saving on a page without Subplaces loses its place (`content/gameMore.ts:78-81`). There is no keyboard way at all.
- **B13. Our tab ignores Back.** Read; live effect not checked. It opens on its own hash but only a click closes it (`content/gameTab.ts:43-49`).
- **B14. Live stats and exact tips are English only.** Read. They match English labels (`content/gameOverview.ts:49`, `content/gameextras.ts:281`).
- **B15. The hover number goes stale.** Read. The tip is written once on the stat while live stats keeps changing beside it (`content/gameextras.ts:278-282`).
- **B16. A failed module load leaves the fallback Store tab blank for good.** Read (`content/gamestore.ts:22-23`).
- **B17. Saved page data of the wrong type breaks the feature.** Read. `null` in `rx.ov.sp.*` or an object in `rx.gameTabOrder` throws (`content/gameOverview.ts:165, 170`, `content/gameMore.ts:57, 62`).
- **B18. The store moves Roblox's cards even in default order.** Read. Each update appends every matched card again when the list is not flex or grid (`content/gamestoreUi.ts:203`). Unmatched cards end up first. Guess: it can upset React.

### Slow paths and duplicate work

- **S1.** 121 KB of script at page start for this area with default settings, measured. 43.5 KB of it sits in the page bundle. That includes about 13 KB of playlist code, loaded for one button before anyone clicks it.
- **S2.** 45 KB of the four default lazy modules is the same shared code four times: requests, DOM, settings, session.
- **S3.** Two timers read the same row. "Fresh" reads skip sharing, so an open tab makes about 72 reads an hour instead of 60 (`content/gameOverview.ts:56`, `content/gameUpdated.ts:18`).
- **S4.** The ownership request goes out at page start even if you never scroll to the badges (`content/gameextras.ts:349`). A saved sort also loads every badge page at start (`:418`).
- **S5.** The store matches cards with a loop over all cards inside a loop over all cards, and repeats it on every key typed in search (`content/gamestoreUi.ts:107-113, 182`). Every key also rebuilds every card.
- **S6.** Passes load one page after another, up to 20 requests, and nothing shows until the last. One failure drops them all (`content/gamestoreUi.ts:72-84, 316`).
- **S7.** `rx.bot.*` entries are never deleted (`content/gameextras.ts:463-466`).
- **S8.** Turning a setting off needs a reload. None of my files watches settings, and no listener or observer is ever removed.
- **S9.** The strip appears only after its network answer, so it can push Play down on a short column. Read (`content/gameOverview.ts:149-156`).
- **S10.** An endless pulse animation runs in the strip (`content/gameOverview.ts:24-25`). The new rules forbid it.
- **S11.** The manage permission is read for every signed-in visitor on every game page, though both descriptions suggest managers only (`content/gameOverview.ts:135`, `content/gameMore.ts:180`).
- **S12.** Guess, Firefox only: when some ownership reads fail, the progress line rewrites itself, wakes its own observer and asks again every 250 ms (`content/gameextras.ts:322, 341-348`). Chrome skips a text write that changes nothing.

## 5. The new design

### Files, all in `src/features/games/`

- `index.ts`: registration only. Setting ids, route, trigger and `import()` for each part below.
- `game.ts`: page facts and the one game-data store. Ids, name, creator, the minute read, votes, permission.
- `top.ts`: strip, live stats, Updated, hover tips, lines under the creator, avatar note, small thumbnail.
- `tab.ts`: adds a ROXTRA tab beside Roblox's and lets go on click **and** on hash change.
- `taborder.ts`, `alt.ts`, `bots.ts`, `manage.ts` (quota, server controls, all-ages): one small job each.
- `badges.ts` (decorate, sort, paging, progress, badge tab) and `badgescan.ts` (hidden badges).
- `rows.ts`: songs and creator row.
- `subplaces.ts`.
- `store.ts` (panel and lists), `storeCards.ts` (matching Roblox's cards), `spent.ts` (the scan).
- `logic/`: pure code with no page access. `stats.ts`, `ago.ts`, `badges.ts`, `places.ts`, `items.ts`, `spent.ts`, `manage.ts`.

### What loads when

1. Page start: `index.ts` only.
2. `#game-detail-meta-data` exists and a top-of-page switch is on: `game.ts` and `top.ts`.
3. Browser idle after the strip is painted: friends, avatar type, permission. `alt.ts` when a picture has a useful description.
4. Badge list within one screen of the view: `badges.ts` and the ownership request.
5. End of About within 200 px: `rows.ts`.
6. First open of the tab: `subplaces.ts` or `store.ts`.
7. First click: `spent.ts`, `badgescan.ts`, the playlist popover.
8. Switch on: `bots.ts`, `manage.ts`, `taborder.ts`. All-ages needs only the permission first.

### Budget

- Script at page start: from 121 KB to **20 KB or less** for this area, not counting core and ui.
- Like for like, my own code at start goes from about 60 KB to 20 KB or less.
- Requests at start, signed in, on a game with badges: from 7 to 6 (counted in the code). Ownership moves to scroll time.
- Store search: no matching and no new cards per key. Match once per list change, then show, hide and reorder.
- These are targets. Phase 2 measures them with the same metafile script.

### How the hard parts work

- **Game data.** `subscribe(fn, {every})`. The fastest subscriber sets the pace: 60 s for the strip or live stats, 5 min for Updated alone. One timer, stopped while hidden, read at once on return if stale. A failed read keeps the last value and tries again at the next tick, and on return to the tab (B8).
- **Stats row.** One `findStats()` for live stats, Updated and tips. English label first, then the value itself against the API's number or date (B14). Without a sure match it changes nothing.
- **Badges.** Rows are drawn at once and pictures fill in (B10). Each draw carries a ticket; a late answer for an old page is dropped (B9). In a sorted list the total is known, and ownership is asked for all of it in batches of 100, so "12 of 80" is true. Otherwise the line says "of the 25 badges shown" (B4). Failed ids wait for the next user action, never a loop (S12). A failed sort says so and offers Retry (B11).
- **Spent.** A small state machine: `idle, reading, partial, done, failed`. `done` never reads again without an explicit "Read again", which starts from zero (B5). Rows need a valid Robux amount. Rows without a usable id are keyed by page and position (B6). An account change throws the result away.
- **Server controls.** The place id comes from the address, the universe from Roblox's own lookup, and the name in the dialog from the games API. Page elements are never used (B1). Permission is strict on the universe id and read fresh after the click (B2). The viewer is checked again right before sending. The request is sent once. A timeout says "Roblox didn't answer. Check your servers before trying again." (B3).
- **Tab order.** Drop before or after, by pointer half. Alt+Left and Alt+Right move a focused tab. Saving keeps the ids of tabs that are not on this page (B12). Same key, same shape.
- **Store cards.** One pass builds link and name maps. Cards move only when you pick a sort, and Default restores the first order (B18). Passes appear page by page, and a failed page keeps the ones already loaded (S6).
- **Bot results.** Expired `rx.bot.*` keys are removed when a new one is written (S7).
- **Cleanup.** Each part gets one abort signal from core. Turning a switch off removes its UI, listeners and observers without a reload (S8).

### What it looks like and how it moves

All motion comes from `ui/motion`. No transitions are written here.

- **Strip.** No boxes. Three numbers in one row, the label under each, a thin line between them. The sparkline sits beside Playing now. Below: one thin like bar with its percentage, then one quiet line (server size, genre, updated). Last: the playtime chip and a "Details" button.
  - Its height is reserved before the numbers arrive, with dashes as placeholders. It never grows or collapses.
  - Numbers roll when they change. The bar scales in once. The sparkline draws once, then moves by its newest point. No pulse.
- **Details row.** Closed by default. Exact created and updated dates, Place ID, Universe ID, and for managers Creator Hub and Analytics. Opens by height reveal. Copy shows a tick in place, then returns.
- **Lines under the creator.** Plain text, one per line, fading in within reserved space. Warnings use the warning colour, never a box.
- **Friends list.** The shared modal. Names first, pictures fade in, focus returns to the line on close.
- **ALT.** Small button in the picture corner. The text rises over the picture and leaves the same way.
- **Tabs.** Same look as Roblox's. The pane cross-fades on switch. While dragging, the other tabs slide aside.
- **Subplaces.** Search on the left, one sort menu on the right that includes the direction. Cards with picture, name and one line. Filtering fades cards out and slides the rest.
- **Badges.** The sort menu sits in Roblox's header, the "12 of 40" line under it with a thin progress bar. Pages slide in the direction you go. Dimming fades.
- **Rows at the end of About.** Title, then six cards. Placeholders of the same size first.
- **Store.** One toolbar row: search, sort, filter. Two quiet buttons on the right: Developer products, Total I spent in this game. Opened sections unfold below. Off-sale items are muted text, not chips. No filled button here: Roblox's Buy is the main one.
- **Spent.** The total as one large number that counts up, the coverage sentence under it, then up to eight items. Masked in streamer mode.
- **Server controls.** Two plain rows in Roblox's own menu, then the shared confirm. Shut down uses the danger style.
- **Signed out or no data.** Nothing is shown, and no empty frame.

### Ids and classes kept

Other areas and the old tests use these: `#rx-ov`, `#rx-ov-pt`, `#rx-gx`, `#rx-gx-friends`, `#rx-gx-subplace`, `#rx-gx-pl`, `#rx-gx-favs`, `#rx-gx-bots`, `#rx-ovm`, `#rx-songs`, `#rx-store`, `#tab-rx-store`, `#tab-rx-subplaces`, `#tab-rx-badges`, `.rx-live`, `.rx-upd`, `.rx-bq`, `.rx-srvctl`, `.rx-bsort`, `.rx-sorted-list`, `.rx-badge-earned`, `.rx-badge-unowned`, `.rx-badge-progress`.

## 6. Needs

### Needs from core

- Feature registration: route including language forms, setting ids with parents, trigger (`now`, `idle`, `near(selector, margin)`, `click`), and an `AbortSignal` that ends the feature.
- `waitFor(selector, {root, timeout, signal})` on the one shared observer, plus a watcher for one element's subtree that can ignore our own nodes.
- Request layer:
  - per-call age limit ("nothing older than 60 s") that still shares a running request. The old `fresh` does not, which caused S3;
  - `private`, extra headers in the cache key, "no 429 retry", timeout, abort;
  - writes sent once, with `expectedViewer`, and an error that tells "refused" from "no answer".
- Paged reads with a page cap and a partial result on failure.
- Thumbnails batched by kind and size, returned one by one.
- `viewerId()` and `hasPlus()`.
- Settings: one read, and change events.
- A visible-only timer: pauses while hidden, runs at once on return if overdue.
- Page storage helper that takes a validator, for the four keys in section 2.
- Early CSS per route and setting at document start, so the strip's space and the small thumbnail do not shift the page.
- A slot registry in place of `#rx-ov-pt`, so servers can put the playtime chip in the strip whichever comes first.

### Needs from ui

- Confirm dialog with a danger style, trusted clicks only, focus on Cancel.
- Modal with focus trap and focus return; popover; toast.
- Button (quiet, text, icon), search field, select, checkbox-free segmented choice, chip, tooltip.
- Card with picture and two lines, in a grid that renders only what is visible; placeholder card; empty and error-with-Retry states.
- Progress bar, sparkline, rolling number.
- Motion: enter and leave, height reveal, page slide with direction, list add, remove and reorder, drag reorder with a keyboard path.
- A "private" marker on an element that streamer mode masks. Used on the spent box and the friends line and list (B7).

### Needs from other areas

- servers: the playtime chip in the slot. Dice and quick-join stay theirs.
- discover-chat: `openAddToPlaylist(anchor, game)` as a lazy import, so 13 KB does not load for a button.
- trades-money: `resolveTier`, `plusQuote` and the transactions reader.
- profile: the headshot hash. items: `compactBadgeStat`, or I take it over since only game pages use it.
- avatar: `parseGameStartType`.
- settings-ui: the example page imports `agoText`. It moves to `logic/ago.ts`.

## 7. Test plan

### Old browser scripts that cover this area

Run on the owner's PC, against the new build through `RX_OUT`:

- `node test/e2e-gameoverview.mjs` (mock), `node test/e2e-gameupdated.mjs` (mock), `node test/e2e-rovalraports.mjs` (mock)
- `node test/e2e-gameextras.mjs`, `node test/e2e-gamestore.mjs`, `node test/e2e-btrextras.mjs` (these load live public pages, signed out or with a faked sign-in)
- `node test/e2e-gameoverview-live.mjs` (live, two page loads)

### Changes I expect in them

No assertion is dropped or loosened. Each change gets confirmed when it happens.

- `e2e-gameextras`, badge dates: scroll to the badge list before waiting, because ownership is now asked on approach.
- `e2e-gameoverview`, copy buttons: open Details first, then also check that the copied text is right.
- `e2e-gameoverview`, strip numbers: new selectors for the new markup, same expected values.
- `e2e-gamestore`, sort and filter menus: new selectors if the ui kit's select is not a native one.
- Unit imports move from `src/shared/*` to `src/features/games/logic/*`.

### New unit tests, each with the break it must catch

- Spent: a finished history is not read again; rows without ids are not doubled; id 0 rows are not merged; a non-Robux row is ignored; an error on page 3 keeps pages 1 and 2; an account change empties the result; the 20-page stop.
- Server controls: the universe comes from the address and not the page; a row for another universe is refused; the viewer changed means nothing is sent; no answer means no second request and the right message.
- Data kept: 0.8.0 values of all four page-storage keys are read; junk in each is ignored; saving a tab order keeps absent tabs.
- Badge total: never claims a total while any id is unknown or the list is cut short.
- Paging: a late answer for an old page is dropped.
- Game data: pace follows the fastest subscriber; nothing runs while hidden; a failed first read recovers.
- Card matching: a name used twice is skipped; Default restores Roblox's order.

### Not testable here

- Roblox's signed-in Store cards were never captured. Matching is proven on made-up markup only.
- Restart and shutdown were never sent to the real service. The all-ages question was (2026-12-24): `{"universeEligibilities":{}}` for a game that is not under review.
- Non-English stats rows: a saved page is needed.
- Firefox.

## 8. Every old file

- `src/content/btrBadges.ts`: merged into `badges.ts`.
- `src/content/gameMore.ts`: split into `taborder.ts`, `badges.ts`, `badgescan.ts`, `rows.ts`, `manage.ts`, `top.ts`.
- `src/content/gameOverview.ts`: split into `game.ts`, `top.ts`, `rows.ts`.
- `src/content/gameTab.ts`: becomes `tab.ts` and `game.ts`.
- `src/content/gameTools.ts`: split into `alt.ts` and `manage.ts`.
- `src/content/gameUpdated.ts`: merged into `top.ts`.
- `src/content/gameextras.ts`: split into `subplaces.ts`, `badges.ts`, `bots.ts`, `top.ts`.
- `src/content/gamestore.ts`: becomes an entry in `index.ts`.
- `src/content/gamestoreUi.ts`: split into `store.ts`, `storeCards.ts`, `spent.ts`.
- `src/content/pages/game.ts`: dropped; core's registry replaces it. Its lines for servers, buyhelpers, playtime, outfit per game and private server confirm go to those owners.
- `src/shared/gameMore.ts`: rules move to `logic/badges.ts` and `logic/places.ts` (tab order).
- `src/shared/gameOverview.ts`: rules move to `logic/stats.ts`, `logic/badges.ts` and `logic/manage.ts`. Its `canManage` is the one that stays.
- `src/shared/gameTools.ts`: rules move to `logic/manage.ts` and `alt.ts`. Its loose `canManage` is dropped (B2).
- `src/shared/gameextras.ts`: rules move to `logic/places.ts`, `logic/badges.ts` and `logic/stats.ts`. `normalizeBookmarks` and its key **must** go to the playlists code (discover-chat), or old bookmarks are lost. `applyBookmarkOp` and `listBookmarks` are dropped: only a test calls them.
- `src/shared/gamestore.ts`: rules move to `logic/items.ts` and `logic/spent.ts`.
- `src/shared/updatedAgo.ts`: text rules move to `logic/ago.ts`. Its timer is replaced by core's visible-only timer.
- `test/e2e-gameextras.mjs`, `test/e2e-gameoverview-live.mjs`, `test/e2e-gameoverview.mjs`, `test/e2e-gamestore.mjs`, `test/e2e-gameupdated.mjs`: kept as the yardstick.
- `test/unit/gameextras.test.mjs`: ported. Its bookmark part goes with `normalizeBookmarks`.
- `test/unit/gameoverview.test.mjs`: ported. Its last test (`normalizeVipDetails`) goes to servers.
- `test/unit/gamestore.test.mjs`, `test/unit/updatedago.test.mjs`: ported.

Credits: nothing in this area comes from another extension's code since December 2026 (`../CLEANROOM.md`).

## 9. Status (phase 2)

All 27 settings and the Playlist button are written. The main ones pass in a real Chromium on a made-up page. None has been looked at on Roblox itself yet.

### Left out or different from section 5

- Files: one small file per feature instead of the list in section 5, because core loads a file per feature. Shared parts are `*.shared.ts`.
- Page start: about 22 KB of our own against 121 KB in 0.8.0. The target was 20 KB. The whole page starts at about 72 KB with the other areas, the limit is 91.4 KB, 0.8.0 had 182.8 KB.
- Features at page start draw without the UI kit. So the strip's numbers change without rolling until you have pointed at the strip once, and the like bar and the line of players appear without a motion.
- Songs and creator row: their height is reserved, but no grey cards are drawn while they load.
- Tab order on the keyboard is Shift+Left and Shift+Right. Alt+Left is Back in the browser.
- Subplaces: one menu for sort and direction, and one list that draws what is visible, instead of 12 at a time.
- Creator Hub links: the permission is asked when Details opens, not on every visit (S11). All-ages still needs it at idle.
- After a restart or shutdown without an answer, the next dialog says it may have worked. That is forgotten on a reload.
- A purchase without any id counts once when the same row, time included, comes back on a later page. Two alike on one page count as two.

### Store tab, one feature per switch

`storebar` (either switch) owns the box `#rx-store`; `store` (`store.passes`) and `storespent` (`store.spent`) put their part in and take it out. A switch that flips never touches the other part: a total you read stays. `storetab` watches `store.passes`, because spending alone shows nothing to a signed-out visitor.

### Features of PR #34 that RoValra has too (decisions 48 and 49)

The code was written new in December 2026, from descriptions only: `../CLEANROOM.md`.

All settings but the Events tab and Notify me (taken out on 2026-12-22, Roblox has both) are built, on stand-in pages only. Roblox's answers for events, media and the shop were read on the real site on 2026-12-24. **Guess:** what a discount looks like in the shop's answer; none was there.

| Setting | Where it is | Files |
|---|---|---|
| `games.events` | Past events only: a button in the header of Roblox's Events block, or at the end of About when there is none; opens a window. A game without past events leaves no box there | `events`, `eventlist.shared`, `logic/events` |
| `games.trailer`, `games.trailerAutoplay` | On the game picture, right corner. Player and video load on Play | `trailer`, `player`, `logic/media` |
| `games.quickOutfits` | Under Play. Wearing is `offerLook` of `avatar/public` | `quickoutfits`, `outfits` |
| `store.shopWidgets` | Chips over "Developer products" | `shopcategories`, `logic/shop` |
| `store.offers` | On top of the Store box | `offers` |
| `games.badgeGrid` | Badge header, right of the sort menu | `badgegrid` |
| `games.restrictedPasses` | Closed game page and a pass page with an error | `closedpasses`, `closedpass`, `closed` |
| `games.aiThumbNotice` | Under the maturity label | `aithumb` |

How they stay out of the way of what was there:

- The in-game shop lists passes and products that "Developer products" and the pass list already show. So it is a filter on that list, not a second list or button.
- "Stop videos on game pages from playing by themselves" (`ui.noVideoAutoplay`) wins over `games.trailerAutoplay`. Where Roblox shows a video itself, our button is hidden.
- The badge header has one owner, `inHeader()` in `badgedata.shared`: title, sort, view, whichever comes first.
- The ALT button has the left corner of the picture, the trailer the right one.
- The avatar note stands above Play, Quick outfits below. An outfit set for this game still asks on Play, whatever you put on before.
- The card of `games.restricted` stays first on a closed game page, by CSS order; the universe lookup is shared. The card of a single pass is our own copy of its look: MCP reads `catalog-buying/public.ts`, so page code can't go in there.
- `storetile.shared` holds the card and the pages of passes and products, for the Store tab, the shop and closed games.

Different from 0.8.0's version in PR #34, on purpose: a list of events that failed says so instead of "No past events"; nothing polls while a trailer plays; a trailer does not start by itself with reduced motion.

### Safety

- One request changes something, off by default and after `confirm`: `launch-update` (server controls). It goes through core's `write()`, once, for the account that saw the dialog. The dialog names what Roblox names for the universe behind the address.
- One other agent reviewed the spending total and the server controls. It found five things, all fixed: a repeated cursor counted as "whole history" (and could show R$ 0), a row without an id counted twice across pages, an unknown outcome drawn as a failure, and no warning before a second try.
- Private parts: `friends` (the line and its list), `amounts` (the spent box).
- Movable parts for `look`: the order of the tabs, the strip (`[data-rx-slot="games/overview"]`), the lines under the creator (`#rx-gx`), songs and creator row (`[data-rx-slot="games/songs"]`, `[data-rx-slot="games/studio"]`).
- `public.ts` is what other areas import: `agoText`, `exactText`, `PLAYTIME_SPOT`.

### Checks

- `node --test test/games/*.test.mjs`. Ported tests keep their assertions unchanged.
- Browser, only on the owner's PC (all five last passed on 2026-12-21): `node build.mjs --test`, then with `RX_OUT=dist-test`: `node test/games/overview.browser.mjs`, `tabs.browser.mjs`, `badges.browser.mjs`, `store.browser.mjs`, `servers.browser.mjs`.
- In a test, wait until a menu of the kit can be seen before pressing in it (`choose` in `page.mjs`): the kit refuses a press on something that is still fading in.
- No check at all: bot check, free badge quota, all-ages line, songs, creator row, Playlist button, small thumbnail, hover tips. The rules behind most of them have unit tests, the page part has not.
- Old scripts of this area: `e2e-gameextras`, `e2e-gameoverview-live`, `e2e-gameoverview`, `e2e-gamestore`, `e2e-gameupdated`, `e2e-play-layout` (it tests the Play code of `servers`). Run them on the test build: `RX_OUT=dist-test node test/e2e-<name>.mjs`. They touch this area too: `e2e-rovalraports`, `e2e-btrextras`.

### Old scripts, changed for the new pages (phase 3)

All six are rewritten to the new page. On build 948f8c0 four passed whole on the owner's PC. `play-layout` missed only Escape, which `servers` has fixed since. `gameextras` stopped at Subplaces: Roblox's page made `#!/!/subplaces` out of our link and opened About, and our tab gave way. Our links are now like Roblox's own (`#subplaces`), and both addresses count as ours. Selectors, clicks and waits changed all over. The assertions below changed too; every other one says what it said for 0.8.0.

| Script | Assertion now | Why |
|---|---|---|
| `gameoverview` | "Copy place ID" and "Copy universe ID" behind Details, with both ids shown there | New design. The short names had no room to say what they do |
| `gameextras` | Subplaces: one menu "Name (A-Z)" instead of a sort and a direction menu | New design |
| `gameextras` | Bookmarks has no "More" menu, and a list of your own has one | Rename and Delete moved into that menu |
| `gamestore` | Every pass is counted, not the first 24 | No pages of 24 any more: the list draws what is near the screen |
| `gamestore` | One line per card: "Already 20% off for you" is the "20% off" mark too | 0.8.0 said the same thing twice on one card |
| `gamestore` | The Playtime focus is checked inside its own root | Same button, now in a shadow root |

Mocks that changed, because they were not what Roblox draws: the fallback Store page of `gamestore` has the real stats markup (`ul.game-stat-container`, `p.text-lead`), and part B of `gameextras` has the user's meta tag in the head from the start. `play-layout` runs the built extension on a mocked Charts page; it used to bundle one old source file.

Found by reading the old scripts, and built: the tip on Updated starts with "Updated" and the exact time is in `data-rx-time`; a bot check that fails leaves `data-rx-bot="error"`; "Already N% off for you" on a pass that is cheaper already; "Older purchases are not included yet" and "That is your whole history" on the spent line.

### Needs

- `core`: the kind `places/gameicons` in `thumb()`. Subplaces asks for it itself until then.
- `ui`: `sortable` for a horizontal row that Roblox owns, by CSS order. Tab dragging uses its own events and the kit's `reorder` until then. A sparkline.

**Everything on at once (2026-12-21, `test/all-on.browser.mjs`):** Roblox lists a game's events itself, first in About, so ours stays away there. The trailer lies over the picture and lets presses through to ALT. A kit part in Roblox's page needs its own sheet: the strip's rolling numbers showed twice.
