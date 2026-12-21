# Catalog, search and buying (`catalog-buying`)

Phase 1 spec. Read against the old code at `8921a19`. Line numbers are in the old files.
"Run" = I ran it here with mocks. "Read" = seen in the code only.

## 0. Problems in the brief (decide before phase 2)

1. **`catalog.quickBuy` is on by default, and it acts on the account.** PLAN "Safety" says such things are off by default; PLAN rule 1 says defaults do not change. This spec keeps it **on**: nothing is spent without the confirm. Lead decides.
2. **The money code has three owners.** `shared/quickbuy.ts` is mine, but `mcpEconomy.ts` (mcp) and `copyOutfit.ts` (profile) also buy with it. My folder is the wrong home. It should be one module in core (section 6). Without that, the "outcome unknown" fix covers only one of three buy paths.
3. **`shared/itemblock.ts` has no user in my area.** Only `item.ts`, `itemextras.ts` (items) and `watch.ts` (discover-chat) call it. Move it to `items`. Its test, `itemblock.test.mjs`, tests `itemanchor.ts` (items) and `itemwear.ts` (avatar), not `itemblock.ts`.
4. **The search features are split.** Top-bar suggestions and the DevForum route belong to `discover-chat`, banned users in People search to `communities`, `combo.ts` to `avatar`, the right-click menu to `foundation`. I own only Power Search and the loader that starts the first two.
5. **Three old scripts read live Roblox:** `e2e-powersearch.mjs`, `e2e-powersearch-sources.mjs` and phase A of `e2e-buy.mjs`. They are logged out and read only, but must not run from Cloud. They can also fail because Roblox changed, not us.

A simpler build I considered: drop our own Buy button and only decorate Roblox's cart. Rejected: it loses a listed feature.

## 1. Features

33 settings. All ids and defaults stay as they are. "On" = default true.

### Marketplace list (`/catalog`, with locale prefixes)

| Feature | Setting | Default |
|---|---|---|
| Buy / Get / View button on card hover, with confirm. Logged in only | `catalog.quickBuy` | on |
| "Owned" tick on cards. Logged in only | `catalog.ownedMarker` | on |
| "Hide owned" switch above the grid (needs the tick) | `catalog.hideOwned` | on |
| "12 left" / "Sold out" on limited cards. Works logged out | `catalog.leftCount` | on |
| Block list on item cards by keyword or creator. The same setting hides games (`discover-chat`) | `discover.hide` | on |
| 3D, emote or mannequin preview after 350 ms on a card. Also `/users/*/profile`, `/users/*/inventory`, `/users/*/favorites` | `items.hover` | on |

### Buying and missing pages

| Feature | Setting | Default | Pages |
|---|---|---|---|
| "Balance after" or "short by" in Roblox's purchase dialog | `buy.balanceAfter` | on | item, bundle, game, `/game-pass/*`, `/library/*`, Home, Charts, Discover |
| "With Plus" line in that dialog (needs the line above) | `buy.plusPrice` | on | same; also the Quick buy confirm |
| Public details of a hidden or moderated item | `items.hidden` | on | `/catalog/N`, `/bundles/N` when Roblox has no page |
| Price tag on paid-access game cards | `games.paidPrice` | on | Home, Charts, Discover |
| Public details of a restricted game | `games.restricted` | on | `/games/N` when Roblox shows the unavailable shell |
| Confirm before joining a private server link | `games.psConfirm` | on | `/games/N?privateServerLinkCode=` |
| UGC Tester (try ids on an avatar in 3D) | `avatar.ugcTester` | on | item 3D view, Avatar Studio tab, `/my/avatar#rx-ugc` |

### Game tile buttons (Home, Charts, Discover)

| Button | Setting | Default |
|---|---|---|
| Master switch | `discover.tileButtons` | on |
| Play | `discover.tilePlay` | on |
| Add to playlist | `discover.tilePlaylist` | off |
| Hide, with Undo | `discover.tileHide` | off |
| Random server | `discover.tileRandom` | off |
| Game info | `discover.tileInfo` | off |
| View Servers | `discover.tileServers` | off |
| Friends playing, with player card | `discover.tileFriends` | off |

### Power Search (every roblox.com page)

| Feature | Setting | Default |
|---|---|---|
| The window | `search.enabled` | on |
| Shortcut: `ctrl+k`, `alt+k`, `ctrl+/`, `off` | `search.shortcut` | `ctrl+k` |
| Top-bar button | `search.button` | on |
| Users `@`, experiences `#`, items `$`, communities `&` | `search.users`, `.games`, `.items`, `.groups` | on |
| My experiences `~`, Creator Docs `/`, DevForum `?` (asked only with the prefix) | `search.mygames`, `.docs`, `.devforum` | on |
| Pages `>`, bookmarks, recently viewed | `search.local` | on |
| Last 50 searches | `search.history` | on |

Also read, not owned: `plus.tier`, `plus.showFor`, `creator.enabled`, `ui.dateFormat`, `discover.quickPlay`, `search.navSuggest`, `search.navPower`, `search.bannedUsers`.

### Compared with the two lists

- **In the code, thin or absent in FEATURES.md:** `items.hover` also runs on profile cards; the pasted id or link chooser, "See all", copy id / copy link, Inventory and Trade actions in Power Search; tile buttons are listed without saying six are off; the block list pill on `/catalog`.
- **In FEATURES.md, not mine:** the other "Items and inventory" lines (`items`, `trades-money`), and the last four "Search and shortcuts" lines (section 0.4).
- **rovalra-parity.md:** done rows that are mine: `items.hidden`, `buy.balanceAfter`, `items.hover`, `games.paidPrice`, `games.restricted`, `discover.tilePlaylist`. Quick buy, Owned ticks, stock count, block list and Power Search have no row (RoValra lacks them or names them differently).
- **Missing in parity, not planned here:** hero banners, bonus item, previous price, passes of private games (partial), friends allowed on new private servers.

## 2. Data

### Storage (keys and shapes do not change)

| Key | Where | Shape | Use |
|---|---|---|---|
| `roxtra.searchHistory@<uid>` | local | `[{q, at}]`, newest first, max 50, `q` 2-100 chars, unique ignoring case and accents | read, write |
| `roxtra.catalog.hideOwned` | local | `true` / `false`, one for all accounts | read, write |
| `roxtra.hiddenGames@<uid>` | local | `{items: {<universe>: {universeId, name, at}}, keywords, creators}` | read; write only through `discover-chat`'s operation |
| `roxtra.playlists@<uid>`, `roxtra.gameBookmarks@<uid>` | local | owned by `discover-chat` / `games` | read (search) |
| `roxtra.recentItems` | local | `{<uid>: [{id, type, name, price?, at}]}` | read (search) |
| `rx.btr.owned` | session | `{uid, at, v: {"Asset:1": true}}`, 10 min, max 2000 | read, write |
| `rx.paid.v2@<uid>` | session | `{<universe>: [price, savedAt]}`, 10 min, price 0 = no tag | read, write |
| `rx.psInvite`, `rx.psAllow` | session | full link / one-time code, shared with the page-start script | read, remove / write |
| **new** `roxtra.openBuys@<uid>` | local | `[{item: "Asset:1", name, price, at, state: "sending" or "unknown"}]`, max 50 | section 5.1. Additive; not in the settings export |

`sessionStorage` is writable by the page. It may only drive looks, never a purchase check.
Logged out: nothing per-account is read or saved.

### Messages

- `rx-devforum-search` `{q}` to the worker, answered `{ok, data}` or `{ok: false, status, retryAfter}`.
- `rx-open-page` `{page}` for the settings and playtime pages.
- Page event `navigation-update-user-currency` after a purchase: Roblox's top bar re-reads the balance.
- The page-start script (foundation) takes the private server code out of the address before Roblox sees it.

### Roblox endpoints

| Call | Limit or quirk |
|---|---|
| GET `economy/v2/assets/{id}/details` | PascalCase. Seller is `Creator.CreatorTargetId`, not `Creator.Id` (a group's owner) |
| GET `catalog/v1/bundles/{id}/details` | camelCase, no dates. The outfit is the `UserOutfit` row |
| GET `inventory/v1/users/{uid}/items/{Asset or Bundle}/{id}/is-owned` | bare `true` / `false`, one item per call |
| GET `economy/v1/users/{uid}/currency` | `{robux}` |
| POST `apis/marketplace-sales/v1/item/{uuid}/purchase-item` | **spends.** Nine exact fields, idempotency key. Can answer 200 with a refusal inside |
| POST `economy/v1/purchases/products/{productId}` | **spends.** Items without a collectible id. No idempotency key, no purchaser id |
| POST `catalog/v1/catalog/items/details` | 120 rows per call. One reply has creator, stock, asset type and sometimes `owned` |
| GET `catalog/v1/search/items/details` | 12 a minute |
| GET `apis/search-api/omni-search` (user, game) | 4 a second. `users/v1/users/search` allows 1 a minute: unusable |
| POST `users/v1/usernames/users` | 500 a minute, exact name, includes banned |
| GET `groups/v1/groups/search` | 300 a minute |
| GET `apis/universes/v1/search` | logged in only, one call per creator |
| POST `apis/creator-resources-search-api/v1/search/docsite` | public |
| GET `devforum.roblox.com/search.json` | CORS header a page cannot use, so the worker asks, without cookies |
| GET `games/v1/games?universeIds=` | max 50 ids (error 9). Private games answer id 0, "[TITLE UNAVAILABLE]" |
| GET `games/v1/games/multiget-playability-status` | `isPlayable` hides the tag of a game already bought |
| GET `apis/universes/v1/places/{id}/universe` | place to universe |
| GET `games/v1/games/{place}/servers/Public` | about 3 a minute |
| POST `presence/v1/presence/users` | 100 ids per call, `private` |
| GET `friends/v1/users/{id}/friends`, `/friends/count`, `/followers/count`, `/followings/count` | tile friends and player card |
| GET `economy/v1/assets/{id}/resale-data` | stopped updating on 2025-01-31; used only for the hidden-item card |
| GET `thumbnails/*` | `Pending` needs a retry, `Blocked` = moderated. Accept only `https://*.rbxcdn.com` |
| GET `avatar/v2/avatar/users/{uid}/avatar`, `avatar/v3/outfits/{id}/details` | UGC Tester and bundle previews |

## 3. Rules and edge cases

Tests: QB = `e2e-quickbuy`, qb = `unit/quickbuy`, BUY = `e2e-buy`, buy = `unit/buyhelpers`, TI = `e2e-tiles`, ti = `unit/tiles`, PS / PSR / PSS = `e2e-powersearch` / `-race` / `-sources`, ps = `unit/powersearch`, cp = `unit/cardpreview`, ug = `unit/ugctester`, BTR = `e2e-btrextras` (items).

### Quick buy

| Rule | Proof |
|---|---|
| Nothing is asked before a hover; nothing is bought without the confirm; Escape and Cancel buy nothing | QB |
| A scripted click on the confirm buys nothing | QB |
| A scripted click on the card's Buy does nothing | untested |
| Price, owned state and balance are read fresh on every click | QB (owned, balance) |
| The confirmed price is sent as `expectedPrice`; a changed price is refused and not retried | QB, qb |
| One purchase for a double click; one dialog for two clicks | QB |
| The CSRF retry keeps the same idempotency key | QB |
| The account is re-read after the confirm and on every retry; a switch buys nothing | untested |
| Limiteds open the item page, in-experience items do not buy, off sale and owned say so | QB (limited, owned), qb (rest) |
| Ids must be UUIDs before they reach a URL; no price or no seller = no offer | qb |
| Not enough Robux: how many short, and Get Robux instead of Buy | QB, qb |
| Free items: Get, same confirm | QB |
| HTTP 0 and 5xx mean "unknown", never "bought" and never sent again | qb for the reading; **untested in the page** |
| Roblox's cart keeps working; Buy returns after Add turns into Remove | QB |
| Keyboard focus or no cart box: our own box after 350 ms | untested |
| No touch, no logged-out module load | untested |

### Purchase dialog

| Rule | Proof |
|---|---|
| Balance from the heading when exact, else from the API ("1.2K" cannot be used) | BUY, buy |
| Struck-through prices, late prices and changing prices; one line only | BUY |
| No Plus line for resale, over 1,000,000, or when Roblox already shows the discount | BUY, buy |
| Never clicks Confirm | BUY |
| "Add to Cart", "Budget", "Gettysburg" are not buy buttons | BUY, buy |

### Paid tag, hidden item, restricted game

| Rule | Proof |
|---|---|
| Only cards near the screen, 50 ids per call, no id twice, no storm after a 429 | BUY |
| A playable paid game gets no tag; "Robux" in a name does not count as a price | BUY |
| Both card markups; a place id is never used as a universe id | BUY, buy |
| Normal pages (HTTP 200) make no request; late error shells are still found | BUY |
| Never claims an off-sale item is for sale; a blocked picture says so | BUY, buy |
| A redacted game record is never shown; the place's own record is used | BUY, buy |
| Cards that change game under us are not mislabelled; an account change drops the answer | BUY (cached rescan) / untested (account) |

### Catalog cards and block list

| Rule | Proof |
|---|---|
| Ticks from one batch; per-item fallback, max 60; tab cache; logged out shows none | BTR |
| Stock count; Hide owned toggles, persists | BTR |
| Reused card nodes are repainted for the new item | `e2e-item-timing` |
| A creator rule hides a card, and clears when Roblox reuses the card | `e2e-item-timing` |
| "Block list" sits in Roblox's filter row, same height | `e2e-dock` |
| Keyword rules on item cards; look-ups only while creator rules exist; rules changed while the page is open | untested on `/catalog` |

### Hover preview, UGC Tester

| Rule | Proof |
|---|---|
| 350 ms dwell; leave, touch, reduced motion, setting off or a new link cancels | cp |
| Our 3D replaces the picture only after its first frame; any change gives the picture back | cp |
| Roblox's own animation wins; 12 s limit; a 429 pauses previews | cp |
| Id parsing, 30 max, bundle 5 is not asset 5; single slots replace, others stack; layered clothing does not show on R6 | ug |
| Opens from the item and from `#rx-ugc`; pasted ids and bundles; R6 warning; body colour; mannequin; remove; Escape; never changes the real avatar | `e2e-itemvalue` |
| Failed or rate-limited render, retry, missing WebGL | untested |

### Tile buttons

| Rule | Proof |
|---|---|
| One overlay for the page, over the picture only; nothing before a hover | TI |
| Exactly one launch per real click; a scripted click launches nothing; `roblox://` fallback | TI |
| One Play per tile, shared with Quick play | TI |
| Hide, Undo, reload, unhide elsewhere | TI |
| `universeId=5` never hides 55; cap 400 | ti |
| Friends: shared presence, asked again after 2 minutes, never on a timer | TI, ti |

### Private server confirm

| Rule | Proof |
|---|---|
| The invite is held back; nothing launches before Join; one launch; Cancel stays; setting off restores the link | `e2e-gameoverview` |
| No ticket: the link reopens once with a one-time pass, no second confirm | `e2e-gameoverview` |
| A scripted click on Join does nothing | untested |
| An invite kept for another path is dropped | untested |

### Power Search

| Rule | Proof |
|---|---|
| No request and no window until opened; plain keys never open it | PS |
| 200 ms pause, one request per source, stale answers never win | PS, PSR |
| 429 cool-down with a note; no retry storm | PS, PSS, ps |
| Exact username first; ads dropped; hidden docs dropped, deprecated marked | PS, PSS, ps |
| Keyboard: arrows wrap, Tab by group, Enter, Ctrl+Enter, Alt+C/L/I/T, IME safe | PS, ps |
| Another account's history, bookmarks and items never show; `> clear` empties only this account's history | PS |
| `~` needs a login and is cached per account | PSS |
| Only copies and navigates; "Trade" opens a page | PS, ps |
| Shift+Delete or Remove forgets one search | untested in the page |

## 4. Known problems in the old code

### Money

1. **A timeout answer (HTTP 408) is reported as "Nothing was bought".** `shared/quickbuy.ts:139` treats only 0 as unknown; 408 falls to `:153`. `mcpEconomy.ts:103` corrects this for itself; `quickBuy.ts` and `copyOutfit.ts` do not. 409 (same key already in progress) has the same problem. **Run.**
2. **`{purchased: false, pending: true}` is reported as refused.** `quickbuy.ts:153`. Pending is only read when `purchased` is true. The user is invited to buy again. **Run.** Guess: I do not know if Roblox ever sends this pair.
3. **After an unknown outcome the Buy button works again.** `quickBuy.ts:246` restores it; nothing is remembered. The next click sends a new purchase with a **new** key (`:224`). The only guard is one is-owned read. A reload or second tab forgets everything. The worker's `spend()` (`mcpRoblox.ts:272`) already does this properly. **Read.**
4. **"Not owned" and "could not check" are the same.** `quickBuy.ts:207` stops only on `true`; a failed read is `null` and goes on. With 3, a failed check after a timeout leaves no guard on our side. **Read.**
5. **A verification request can look like a lost payment.** Any 403 that carries `x-csrf-token` is treated as a token refresh (`shared/api.ts:83`). A challenge with that header is posted 4 times, then reported as "may or may not have gone through". **Run.** Guess: whether Roblox sends both is unknown.
6. **Plus members may be stopped wrongly.** `quickBuy.ts` compares the balance with the full price and sends the full price. A member who can afford only the Plus price is sent to buy Robux. **Read.**
7. **The confirm trusts the page's DOM.** `shared/confirm.ts:37` checks `isTrusted` only. A page script can make the dialog invisible, or change the price text, and catch a real click. **Read.** Foundation owns the dialog.

### Data loss

8. **A quick Enter wipes the search history.** The window opens with an empty list (`powersearchUi.ts:495`) and loads storage afterwards (`:499`). `remember()` (`:264`) then saves the whole list from memory. **Run:** 20 saved searches became 1. A storage error (`:261`) has the same effect on the next search. Two tabs also overwrite each other.
9. **Undo can lose to Hide.** `tileButtons.ts:327-336`: Undo pressed while the save is running sees `saved = false`, does nothing, and the save then finishes. The game stays hidden. **Read.**

### Wrong behaviour

10. **One failed batch loses the ticks until reload.** `itemcards.ts:90` marks cards as asked before the answer; `:94` swallows the error; nothing asks again. **Read.**
11. **"Not owned" never expires while you browse.** `writeOwnedCache` (`shared/itemextras.ts:191`) renews the time of every entry on each save. **Run:** still served after 60 minutes, limit 10. Quick buy does not update this cache, so a bought item gets no tick.
12. **The block list asks again and again.** With a creator rule set, `catalogblock.ts:45` re-asks every card without a known creator on each grid change. A 429 or a card with no creator is asked every 300 ms while the grid changes. **Read.**
13. **Power Search requests have no time limit.** `powersearchUi.ts:113` skips the shared layer: no 15 s limit, own CSRF token, no shared slots. A stuck request shows "Searching…" until the text changes. **Read.**
14. **A partly failed `~` search is cached for 5 minutes as complete.** `powersearchUi.ts:150-152`, `:198`. **Read.**
15. **Holding Enter can launch twice.** `psConfirm.ts:46` focuses Join and nothing stops a second click while the dialog closes. Tab also leaves this modal. **Read.**
16. **Most settings need a reload.** Quick buy off to on (`quickBuyGate.ts:12`), balance line, paid tag, hidden item, restricted game (`buyhelpers.ts:445`), block list (`catalogblock.ts:56`), ticks and stock. **Read.**
17. **The search button is given up after 4 tries (about 5 s) and never comes back** if Roblox redraws the header. `powersearch.ts:54`. **Read.**
18. **The balance line can be missing or stale.** A dialog node that Roblox reuses is skipped (`buyhelpers.ts:152`), and updates stop after 60 s (`:161`). **Read.** Guess: node reuse not seen live.

### Speed

19. **Two requests for the same cards.** `itemcards.ts:92` and `catalogblock.ts:47` post the same endpoint for the same ids, with different bodies, so the cache cannot join them.
20. **Two observers and full card scans on `/catalog`** (`itemcards.ts:141`, `catalogblock.ts:71`), plus two hover listeners. Our own badges trigger another scan.
21. **`buyhelpers.ts` (18.8 KB with its logic) starts on every item, bundle, game, Home and Charts page,** though its four parts rarely apply. It rescans every card after each scroll in any scroller (`:264`, `:276`).
22. **Hidden games cost up to 800 `:has()` rules** on pages with hundreds of tiles (`shared/tiles.ts:68-69`).
23. **Power Search rebuilds the whole list for every source that answers** (`powersearchUi.ts:327`): 5 or more times per search. A click can land on a row that was just replaced.
24. **Shared code is bundled again and again.** Tile buttons are 71.4 KB, of which 20.8 KB is their own.

### Checked and not a bug

- UGC Tester viewers skipped by a newer render: the viewer frees itself when its box leaves the page (`view3d.ts:607`).
- `balanceAfter`'s click listener catching our own Buy button: that script does not load on `/catalog`.
- Tile Play and Random server on scripted clicks: guarded.

## 5. New design

### 5.1 Buying: one state machine

```
idle -> checking -> confirm -> sending -> bought | refused | unknown
```

1. **Check.** Details, owned and balance, fresh. Any unreadable answer stops: "Could not check. Nothing was bought." That includes owned.
2. **Confirm.** Core's dialog: picture, name, seller, exact price, Plus estimate, balance, balance after. The safe button has focus.
3. **Account.** Ask Roblox who is signed in. Different or unreadable: stop.
4. **Reserve.** Save the purchase in `roxtra.openBuys` as `sending` **before** the request. The save must succeed. It is one step in the worker, so two tabs cannot both pass.
5. **Send once.** Only a CSRF refusal may resend, with the same key. A challenge is not a CSRF refusal.
6. **Read the answer.** Unknown = no answer, 408, 409, 5xx, unreadable, or pending without `purchased`. Clear refusal or success removes the entry.
7. **Unknown.** The card says "Not confirmed". We read is-owned after 3 s and when the tab becomes visible, at most 3 times. Owned = bought. We never send again by ourselves.

While an entry is open, Buy on that item does not buy, in any tab, after a reload too. It opens a small dialog: what was sent and when, **Check again** (reads only) and **Open transactions**. The user can press "It did not go through" to clear the entry; that buys nothing, and a new purchase starts from step 1 with a full confirm.

- `sending` entries older than 60 s count as unknown (tab closed or navigated).
- After a purchase the ownership cache is updated and the tick appears.
- "Not enough Robux" for a Plus member who can afford the Plus price offers **Open item page**, not Get Robux.
- Buy listens only to real, visible clicks, on the card and in the confirm.

### 5.2 Files (`next/src/features/catalog-buying/`)

| File | Job | Loads | Replaces |
|---|---|---|---|
| `catalog/start.ts` | gate: settings, hover and focus intent, first card | `/catalog` start, only if one feature is on | `quickBuyGate`, parts of `pages/catalog` |
| `catalog/cards.ts` | one card index: ids, one batch for ticks, stock and creators | first card on screen, if one of them is on | `itemcards`, `catalogblock` |
| `catalog/badges.ts` | draws ticks, stock, Hide owned, block pill | with `cards.ts` | same |
| `buy/card.ts` | Buy button and flow | first card hover, logged in, setting on | `quickBuy` |
| `buy/offer.ts`, `buy/outcome.ts` | pure: offer, request, answer. Go to core if section 6 is accepted | with `card.ts` | `shared/quickbuy` |
| `buy/dialog.ts` | balance line in Roblox's dialog | first click on a buy button | `buyhelpers` part 1 |
| `buy/plus-line.ts` | shared Plus and balance text | with the two above | `shared/buyhelpers` part 1 |
| `cards/paid.ts` | paid-access tags | first game card on screen, setting on | `buyhelpers` part 2 |
| `missing/item.ts`, `missing/game.ts` | public details cards | only when Roblox's error shell is found | `buyhelpers` parts 3, 4 |
| `preview/gate.ts`, `preview/play.ts` | 350 ms gate; the preview | page start (gate); after the dwell | `cardHover`, `cardPreview` |
| `tiles/gate.ts`, `tiles/overlay.ts`, `tiles/friends.ts`, `tiles/logic.ts` | gate; buttons; friends and player card only if on; pure logic | page start; first hover; first hover with friends on | `tileHover`, `tileButtons`, `shared/tiles` |
| `search/start.ts` | shortcut, button, focus on Roblox's box | every page, idle | `powersearch`, `powersearchCfg` |
| `search/window.ts`, `search/sources.ts`, `search/match.ts`, `search/history.ts` | window; requests; pure ranking; history | first open | `powersearchUi`, `shared/powersearch` |
| `tester/panel.ts`, `tester/look.ts` | UGC Tester; pure logic | on click or `#rx-ugc` | `ugcTester` ×2 |
| `invite/confirm.ts` | private server confirm | only when an invite is held | `psConfirm` |

Every module exports `start(ctx)` and returns a stop function. Turning a setting on or off works without a reload.

### 5.3 Budget

Old sizes are minified bytes from a build of `8921a19`. "Mine" counts only code my area pulls in.

| Page or module | Old | Target |
|---|---|---|
| `/catalog` start, mine | about 19 KB (cards 4.4, block list 2.0 plus 11.0 of block list UI, preview gate 1.6) | 5 KB |
| Item, bundle, game, Home, Charts start, mine | 18.8 KB (`buyhelpers`) | 1.5 KB |
| Power Search start, every page | 3.0 KB | 1.5 KB |
| Quick buy module | 33.2 KB | 12 KB |
| Tile buttons module | 71.4 KB | 18 KB, friends 6 KB apart |
| Power Search window | 54.3 KB | 27 KB |
| UGC Tester | 27.3 KB | 14 KB |

Targets are guesses until the core and UI kit sizes are known. They assume shared code is loaded once.

- **Biggest win:** `/catalog` makes one details request per batch, not two, with one observer and no full rescans. Creator ids come from the same reply.
- Failed batches: retry after the rate-limit wait, 3 times at most. A card Roblox knows nothing about is asked once.
- Ownership entries each keep their own age in memory. The stored `at` becomes the **oldest** entry's time, so the shape stays and nothing outlives 10 minutes.
- Hidden games: the shared page observer marks tiles before paint; one simple CSS rule hides them. No `:has()`.
- Paid tags: found by the shared observer, no scroll or click scans.
- Power Search: rows are keyed. A new answer adds or moves rows and never replaces the row under the pointer.
- Search requests go through core with the abort signal, 15 s limit and rate-limit store.
- History: loaded before the first save. A save re-reads storage and merges, one at a time.
- Hide and Undo run in one queue: the last press wins.

### 5.4 What it looks like and how it moves

All motion comes from the UI kit. `in` = enter, `out` = leave. Reduced motion: state changes at once.

| Piece | Look | Motion |
|---|---|---|
| Buy on a card | Bottom of the picture, 28 px, Buy filled in the primary colour, Roblox's button beside it as outline "Add to cart" | in: fade and 4 px rise, 140 ms. Clickable as soon as it is visible. Label swaps cross-fade in a fixed width, so nothing jumps |
| Buy confirm | Core dialog. 72 px picture, name, seller, then four aligned rows. Price is the largest number. One filled button | in: fade and scale from 0.98, 200 ms. Balance after counts down once |
| After the answer | Button shows a tick and "Owned", or "Not confirmed" in the warning colour. One toast | tick draws in 180 ms; toast slides 8 px |
| Owned tick, stock | Small neutral pills on the picture. No layout space | fade 140 ms, once per card |
| Hide owned, Block list | Two outline buttons in Roblox's own filter row; space reserved. "3 owned" beside them | pressed state cross-fades; hidden cards fade, the rest glide to their place (transform) |
| Hover preview | The 3D sits exactly on the picture; no frame, no label | cross-fade 180 ms on the first frame, reverses on leave |
| Balance line | One 13 px line under Roblox's price; red only when short | fade 140 ms; number changes roll |
| Paid tag | Dark pill bottom left on the picture, "R$ 25" | fade 120 ms |
| Missing item or game | One quiet card under Roblox's message: picture, name, two-column facts | fade and 6 px rise, 200 ms |
| Tile buttons | Default: one large round Play in the middle. With more on: small round buttons top and bottom, tooltips | fade 120 ms, press scales to 0.96; moving to another tile does not replay |
| Hide a tile | Tile fades to 0.94, neighbours slide in; toast with Undo | 140 + 180 ms, transform only (the old one animated width) |
| Player card | 280 px card at the avatar after 450 ms; fixed height, so no jump on load | scale from 0.98 at the avatar |
| Power Search | 700 px panel near the top. Big input, one mode chip, grouped rows, one help line. Row actions on the selected row only | in: fade and 8 px drop, 180 ms. The selection glides between rows. New rows fade; moved rows slide |
| UGC Tester | 3D left, list and controls right; one column under 760 px | new look cross-fades over the old; list rows slide on add and remove |
| Private server confirm | Core dialog, Cancel focused | same as every dialog |

Keyboard: Buy, tile buttons and previews react to focus as to hover. Results are announced politely, refusals as alerts. Streamer mode masks the balance, balance after and friend names.

## 6. Needs

### Needs from core

1. **Money module** used by quick buy, copy outfit and MCP: `offer`, `request`, `outcome`, `reserve`, `settle`, `openFor(item)`. `reserve` runs in the worker. If refused, I build it in my folder and the other two paths keep problems 1 to 4.
2. **Confirm dialog** (with ui) that a page script cannot read, restyle or click: closed shadow root, real clicks only, visible and on top at the moment of the click, click ignored while closing.
3. **Request layer:** abort signal; 15 s limit; `fresh`; `expectedViewer`; per-endpoint minimum gap and cool-down (12 a minute, 4 a second) shared by all callers; 403 with a challenge is never a CSRF retry; errors that say "not sent" or "sent, no answer".
4. **Item details batcher:** `itemDetails(ref)`, 120 per call, shared with `items`, `avatar` and `trades-money`.
5. **Page observer:** "cards matching X were added, changed or removed", before paint, plus "near the screen".
6. **Lazy loader** for features: on hover intent, focus or click, with stop on setting change.
7. **Settings and storage:** live settings; per-account read, merge-write and change event; the old migrations.
8. **Session:** current viewer, viewer fresh from Roblox, has Plus.
9. **Parsers:** item link to id, game link to ids, Robux text to number. Now copied in four places.
10. The page-start hold of private server links, and the Roblox launcher (`servers`).

From other areas: the hidden list and playlist menu (`discover-chat`), Plus quote (`trades-money`), 3D viewer (`items`), emote preview and avatar composing (`avatar`).

### Needs from ui

Button (filled, outline, round icon, busy), dialog with body slot, toast with action, tooltip, popover, pill, segmented control, list with keyed add, remove and reorder motion, number roll, skeleton, placement clear of Roblox's chat, "put this in Roblox's row or float" helper, icons: search, dice, list-plus, close, play, info, tick, verified, history, hash, doc, post, external, command.

## 7. Test plan

Old browser scripts to run against `RX_OUT` on the owner's PC:

| Command | Covers |
|---|---|
| `node test/e2e-quickbuy.mjs` | quick buy (its chat half is `discover-chat`'s) |
| `node test/e2e-buy.mjs` | dialog, paid tags, hidden item, restricted game. Phase A is live |
| `node test/e2e-tiles.mjs` | tile buttons |
| `node test/e2e-powersearch-race.mjs` | search order, mocked |
| `node test/e2e-powersearch.mjs`, `node test/e2e-powersearch-sources.mjs` | search, live and logged out |
| `node test/e2e-btrextras.mjs`, `e2e-item-timing.mjs`, `e2e-item-layout.mjs` | ticks, stock, Hide owned |
| `node test/e2e-gameoverview.mjs`, `e2e-itemvalue.mjs`, `e2e-dock.mjs`, `e2e-navsuggest.mjs` | invite confirm, tester opening, block pill place, opening search with text |

Expected selector changes: `#rx-confirm` and `.rx-cf-yes` if the dialog moves into a closed shadow root. Then the scripts need real mouse clicks at a position. No assertion gets weaker.

The same goes for `#rx-psc`, `#rx-tb-toast` and `#rx-ugc-modal` if the kit's dialog and toast use other ids.

### Unit tests to write (each names the break it catches)

Money:
- 408, 409, no answer, bad JSON, empty body, pending without purchased: all "unknown". Break: treat one as refused.
- Unknown, then Buy again, then reload, then a second tab: 0 more requests. Break: drop the open entry.
- The entry is saved before the request; a failed save sends nothing. Break: swap the order.
- Owned unreadable: stops. Break: treat `null` as "not owned".
- Account changed after the confirm, or unreadable: 0 requests.
- 403 with a challenge and a CSRF header: 1 request, "verify on the item page". 403 with only the CSRF header: 2 requests, same key.
- Price in the confirm equals `expectedPrice` in the body, for asset, bundle, legacy and free.
- Untrusted or invisible click on Buy and on Confirm: 0 requests.
- All cases of `unit/quickbuy.test.mjs`.

Data loss:
- Enter before history has loaded keeps the 20 old searches. A storage error never saves an empty list. Two tabs both keep their search.
- A history, hidden list and playlist written by 0.8.0 read back unchanged.
- Undo during the save leaves the game visible and the list unchanged.

Behaviour:
- A failed details batch is asked again after the wait; a card without a creator is asked once.
- "Not owned" is gone after 10 minutes of browsing.
- A partly failed `~` search is not cached.
- Join once for two Enter presses.
- The pure cases of `buyhelpers`, `powersearch`, `tiles`, `ugctester` and `cardpreview` tests, against the new modules.

New browser checks (mocked): purchase with no answer, then reload; every setting off, on, off without a reload; keyword rules on `/catalog`; Buy by keyboard; reduced motion.

## 8. Every file accounted for

| Old file | Fate |
|---|---|
| `src/content/buyhelpers.ts` | split: `buy/dialog`, `cards/paid`, `missing/item`, `missing/game` |
| `src/content/cardHover.ts` | rewritten as `preview/gate` |
| `src/content/cardPreview.ts` | rewritten as `preview/play` |
| `src/content/catalogblock.ts` | merged into `catalog/cards` and `badges` |
| `src/content/pages/catalog.ts` | dropped: core loads features by page. Its `itemextras` and `plus` parts belong to `items` and `trades-money` |
| `src/content/powersearch.ts` | rewritten as `search/start`. The `gateLazy` call (currency, outfit rotator) goes to core's loader |
| `src/content/powersearchUi.ts` | split: `search/window`, `sources`, `history` |
| `src/content/psConfirm.ts` | rewritten as `invite/confirm` |
| `src/content/quickBuy.ts` | rewritten as `buy/card` |
| `src/content/quickBuyGate.ts` | merged into `catalog/start` |
| `src/content/tileButtons.ts` | split: `tiles/overlay`, `tiles/friends` |
| `src/content/tileHover.ts` | rewritten as `tiles/gate`; still tells Quick play which tiles have Play |
| `src/content/ugcTester.ts` | rewritten as `tester/panel` |
| `src/shared/buyhelpers.ts` | split between `buy/plus-line`, `cards/paid`, `missing/*`; number and date helpers to core |
| `src/shared/itemblock.ts` | hand to `items` (section 0.3) |
| `src/shared/itemcards.ts` | merged into `catalog/cards` and `badges` |
| `src/shared/powersearch.ts` | split: `search/match`, `sources`, `history`. `discover-chat` uses the matcher |
| `src/shared/powersearchCfg.ts` | merged into `search/start`; the shortcut label is also used by the settings UI |
| `src/shared/quickbuy.ts` | core money module, or `buy/offer` and `buy/outcome` |
| `src/shared/tiles.ts` | rewritten as `tiles/logic` |
| `src/shared/ugcTester.ts` | rewritten as `tester/look`. `parseRefs` is also used by `avatar`: belongs with core's parsers |
| `test/e2e-buy.mjs`, `e2e-powersearch.mjs`, `e2e-powersearch-race.mjs`, `e2e-powersearch-sources.mjs`, `e2e-quickbuy.mjs`, `e2e-tiles.mjs` | used as they are (section 7) |
| `test/unit/buyhelpers`, `cardpreview`, `powersearch`, `quickbuy`, `tiles`, `ugctester` | cases moved to the new modules |
| `test/unit/itemblock.test.mjs` | hand to `items`; its Wear cases to `avatar` |

## 9. Not sure

- What price Roblox expects from a Plus member on `purchase-item`. If it is the discounted one, quick buy is refused for every member today. Needs one real look at Roblox's own request.
- Whether is-owned lags after a purchase, and by how much.
- Whether Roblox reuses its purchase dialog node, and its selectors when logged in. No live check exists.
- Whether the details batch still carries `owned`. If not, ticks cost one request per card (max 60).
- Signed-in `/home` and `/charts` tiles: selectors come from notes of 2026-12-15 and 2026-12-17.
- No real purchase has ever been made with quick buy (FEATURES.md says so too).
