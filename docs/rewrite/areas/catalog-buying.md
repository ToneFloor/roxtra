# Catalog, search and buying (`catalog-buying`)

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Phase 1 spec. Read against the old code at `8921a19`, and the PLAN decisions of `948d1f5`. Line numbers are in the old files.
"Run" = I ran it here with mocks. "Read" = seen in the code only.

## 0. Problems in the brief (decide before phase 2)

1. **`catalog.quickBuy` is on by default, and it acts on the account.** PLAN "Safety" says such things are off by default; PLAN rule 1 says defaults do not change. This spec keeps it **on**: nothing is spent without the confirm. Lead decides.
2. **The payment gate is wider than the four callers in PLAN decision 10.** Servers renews private servers for Robux, and its spec keeps its own lock until the browser closes. MCP also pays fees (publishing, restocking, uploads) and group payouts through `spend()`. The gate's record must be able to hold all of these. Lead: should `servers` use it too? I say yes.
3. **`shared/itemblock.ts` has no user in my area.** Only `item.ts`, `itemextras.ts` (items) and `watch.ts` (discover-chat) call it. Move it to `items` (their spec proposes the same). Its test, `itemblock.test.mjs`, tests `itemanchor.ts` (items) and `itemwear.ts` (avatar), not `itemblock.ts`.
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
| UGC Tester (try ids on an avatar in 3D) | `avatar.ugcTester` | on | item 3D view, ROXTRA avatar tools tab, `/my/avatar#rx-ugc` |

### Game tile buttons (Home, Charts, Discover and its search, game pages, community pages, profiles, Favorites; Hide only on the first three)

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
| Top-bar button | `search.button` | off (owner, 2026-12-22: it stood right beside Roblox's own magnifier) |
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
| `mcp.jobs` | local | `{<id>: {id, kind, at, state, creator: "user:<uid>", token, quote, ids: {target, ...}}}`, 7 days, max 200, open payments kept longer | today only MCP. The gate uses the same record and shape (section 5.1), so no new key |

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

### 5.1 The payment gate (`public.ts`, lands first)

Used by quick buy, copy outfit, limiteds and MCP. One state machine:

```
idle -> checking -> confirm -> sending -> bought | refused | unknown
```

1. **Check.** Offer, owned and balance, fresh, by the id from the link. Name, seller and price come from Roblox's API, never from the card. Any unreadable answer stops: "Could not check. Nothing was bought." That includes owned.
2. **Confirm.** The kit's closed dialog: picture, name, seller, exact price, Plus estimate, balance, balance after. MCP has its own expected-price rule instead.
3. **Account.** Ask Roblox who is signed in. Not the account that saw the dialog, or unreadable: stop.
4. **Reserve.** The worker looks for an open payment for this account and item, then saves `sending`, as one locked step. No save, no request. Two tabs, or a tab and MCP, cannot both pass.
5. **Send once.** Only a CSRF refusal may resend, with the same key. A challenge is not a CSRF refusal.
6. **Read the answer.** Unknown = no answer, 408, 409, 5xx, unreadable, or pending. Clear refusals and successes close the record. Pending shows as bought and stays open until a read confirms it.
7. **Unknown.** The card says "Not confirmed". We read is-owned after 3 s and when the tab becomes visible, at most 3 times. Owned = bought. We never send again by ourselves.

**While a payment is open,** Buy on that item does not buy, in any tab, after a reload too. It opens a small dialog: what was sent and when, **Check again** (reads only) and **Open transactions**. "It did not go through" is a separate button. It buys nothing: it only allows a new purchase, from step 1, with a full confirm and the **same** key as the first try. MCP's `force:true` already works this way.

**The record** is the one MCP keeps today, `mcp.jobs`: same key, same shape, `kind: "buy"`, target `Asset:1`. MCP payments left open by 0.8.0 keep blocking. A resale copy can be bought twice on purpose, so is-owned proves nothing there: only the user can clear it.

- `sending` older than 2 minutes may be tried again, after the user says it did not go through. No request starts later than 60 s after the press.
- **Runs of several items** (copy outfit): one run at a time per account, across tabs. The caller passes an abort signal. Closing the panel stops the run before the next purchase. An unknown outcome stops the whole run.
- After a purchase the ownership cache is updated, the tick appears, and the balance event is sent.
- "Not enough Robux" for a Plus member who can afford the Plus price offers **Open item page**, not Get Robux.

```ts
check(ref, viewer): Promise<Offer | Stop>
buy(offer, { viewer, signal }): Promise<Outcome>     // steps 3 to 6
run(offers, { viewer, signal, onStep }): Promise<RunResult>
openPayment(viewer, target): Promise<Payment | null>
recheck(payment), release(payment)                   // read only; user says it did not go through
reserve(payment), settle(payment, outcome)           // worker only: MCP, fees, payouts
```

The page part only sends messages. The worker part is a separate small file, so the worker does not load page code.

### 5.2 Files (`src/features/catalog-buying/`)

| File | Job | Loads | Replaces |
|---|---|---|---|
| `catalog/start.ts` | gate: settings, hover and focus intent, first card | `/catalog` start, only if one feature is on | `quickBuyGate`, parts of `pages/catalog` |
| `catalog/cards.ts` | one card index: ids, one batch for ticks, stock and creators | first card on screen, if one of them is on | `itemcards`, `catalogblock` |
| `catalog/badges.ts` | draws ticks, stock, Hide owned, block pill | with `cards.ts` | same |
| `buy/card.ts` | Buy button and flow | first card hover, logged in, setting on | `quickBuy` |
| `public.ts` | the typed door for other areas: payment gate, `openTester`, `parseRefs`, search matcher, `openSearchWith`. Nothing runs on import | when imported | new |
| `buy/gate.ts`, `buy/offer.ts`, `buy/outcome.ts` | check, confirm, send; pure offer, request and answer | first purchase check | `shared/quickbuy` |
| `buy/record.ts` | locked open-payment record | worker, on the first message | `openSpend`, `saveJob` and `spend` in `mcpRoblox.ts` (with `mcp`) |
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

1. **Worker messages** for the gate (reserve, settle, read), accepted only from our own scripts on roblox.com, and a lock around the `mcp.jobs` record.
2. **The `mcp` area** switches `spend()` to the gate's record. Until both sides use the same lock, they can overwrite each other.
3. **Request layer:** abort signal; 15 s limit; `fresh`; `expectedViewer`; per-endpoint minimum gap and cool-down (12 a minute, 4 a second) shared by all callers; 403 with a challenge is never a CSRF retry; errors that say "not sent" or "sent, no answer".
4. **Item details batcher:** `itemDetails(ref)`, 120 per call, shared with `items`, `avatar` and `trades-money`.
5. **Page observer:** "cards matching X were added, changed or removed", before paint, plus "near the screen".
6. **Lazy loader** for features: on hover intent, focus or click, with stop on setting change.
7. **Settings and storage:** live settings; per-account read, merge-write and change event; the old migrations.
8. **Session:** current viewer, viewer fresh from Roblox, has Plus. Streamer-mode state.
9. **Parsers:** item link to id, game link to ids, Robux text to number. Now copied in four places.
10. The page-start hold of private server links, and the Roblox launcher (`servers`).

From other areas: the hidden list and playlist menu (`discover-chat`), Plus quote (`trades-money`), 3D viewer (`items`), emote preview and avatar composing (`avatar`).

**Phase 2: what is still open**

11. **The worker build reads too much of `public.ts`.** It follows every `import("./x")` written there, also ones only pages use. So `buy/pay` (16.3 KB) ships as a worker part nobody loads, and page UI behind such an import breaks the build. My two windows go through `doors.shared.ts` for that reason. Wanted: build only the parts whose import is left in the output.
12. **A float that opens on hover without taking the focus** (kit). The player card on a tile is my own box until then.
13. **A feature that runs on `any` of several settings does not restart when only one of them changes** (`core/runtime.ts`, `sync`): the key says "runs on this page", not with which values. `CORE.md` promises "Your `on` settings restart you by themselves." Seen on the PC, build 3fa074d: turning `discover.hide` off on Charts leaves the hidden games away until a reload, because `charts/cards.feature.ts` (`discover-chat`) reads it once at the start and `discover.playlists` keeps it running. Best fixed once, in the core: put the values of the `on` settings into the key. Otherwise `discover-chat` watches it itself. The check "both off: the game is back at once" in `tiles.browser.mjs` stays red until then.

Solved by the core since phase 1: messages and lock, requests with a clear "not sent" or "unknown", item batches, page observer, loading on demand, `mcp` on the shared record. `public.worker.shared.ts` and `public.shared.ts` are gone.

### Needs from ui

Checked against `src/ui/api.ts`. I use: `Mount`, `Real`, `Enter`, `Exit`, `Reorder`, `Swap`, `Button`, `IconButton`, `Toggle`, `Select`, `OpenDialog`, `Confirm`, `Toast`, `Tooltip`, `OpenPopover`, `RollingNumber`, `Skeleton`, `Badge`, `EmptyState`, `Private`.

Missing or unclear there:

1. **`Seen` does not say "on top".** It checks size and opacity. A page element drawn over our Buy or Confirm would pass. Ask for a check of what is at the press position.
2. **`Confirm` does not say where focus starts.** It must be Cancel, and presses must be ignored while it closes.
3. **Placement:** put a control in Roblox's row, or float it clear of Roblox's chat when the row is missing.
4. **A dialog without a title bar, near the top,** for Power Search. The selection glide is mine to build from the motion helpers.
5. Icons: search, dice, list-plus, close, play, info, tick, verified, history, hash, doc, post, external, command.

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
- Unknown, then Buy again, then reload, then a second tab, then MCP: 0 more requests. Break: drop the open record.
- An open MCP payment written by 0.8.0 blocks the card. Break: read another key.
- The record is saved before the request; a failed save sends nothing. Break: swap the order.
- Two reserves at the same moment: one passes. Break: remove the lock.
- After "It did not go through" the new try uses the first key. Break: make a new key.
- A run stops before the next item on close, and after an unknown outcome. Break: ignore the signal.
- Name and price in the confirm come from the API when the card says something else.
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
| `src/shared/powersearch.ts` | split: `search/match`, `sources`, `history`. `discover-chat` gets the matcher through `public.ts` |
| `src/shared/powersearchCfg.ts` | merged into `search/start`; the shortcut label is also used by the settings UI |
| `src/shared/quickbuy.ts` | split: `buy/offer`, `buy/outcome`, behind `public.ts` |
| `src/shared/tiles.ts` | rewritten as `tiles/logic` |
| `src/shared/ugcTester.ts` | rewritten as `tester/look`. `avatar` gets `parseRefs` through `public.ts` |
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

## 10. Status

All 33 settings in the tables of section 1 are built, plus the payment gate and the exports for other areas. Types and all 113 unit tests passed at `b590cc3`. After the review fixes only the two changed test files ran (39 pass). **Not checked on a real account.** The new browser scripts ran once on the owner's PC; the results are below.

### Built later: featured collections (`catalog.heroUnits`, decision 48)

`catalog/heroes.ts` (the parser) and `catalog/heroes.feature.ts`. Off by default. Tested on a stand-in page only (`heroes.browser.mjs`, `heroes.test.mjs`): Roblox's real answer was read on 2026-12-24: one `HeroUnitWidget`, with the fields the parser reads.

- One collection at a time, with arrows, so the height is known before the answer: RoValra stacks them. It starts at `now` and waits for the results, so the space is there in the same frame. The core's `slot` can't be used: it would also open on every search.
- The picture comes through the thumbnails service (768x432), not straight from the asset server. Words stand on their own surface, never on the picture.
- With its neighbours: above Recently viewed, which stays next to the results. Blocked keywords and makers count here too. "Owned" stands in the place of the price while the Owned tick is on. "Hide owned" does not reach in here.
- Movable part: `#rx-hero`.

### Built, but different from the spec

- **Test on avatar button and Avatar Studio tab.** The tester opens from `#rx-ugc` and from `openTester`. The button on item pages belongs to `items`, who waited for that export. `avatar`'s own spec only opens the tester, so there is no inline version for a Studio tab.
- **Power Search button and shortcut are one file.** It starts when Roblox's top bar is on screen. Such files do not count in the "page start" numbers, but this one does load on every page (1.5 KB).
- **Private server link.** The page-start half (`invite/hold.early.ts`) is mine now: no other area had built it.
- **A purchase of a Plus member** is still sent at the full price (section 9). Roblox refuses when it charges another price, so nobody overpays.
- `itemblock.ts` went to `items`, as section 0.3 says.

### Review of money and saved data

One other agent read it once. No way to pay from the wrong account or at another price than the confirm's. Seven findings, all fixed, each with a test (`gate.test.mjs`, `saved.test.mjs`):

1. A late refusal closed a payment that had a second try. The end now belongs to one try; `ids.again` marks a payment with several.
2. The wait before a second try was shorter than a slow request. Now 2 minutes, and no request starts after 60 s.
3. A confirm left open could pay again after another tab had paid. Orders carry `since`; a payment that ended later (`ids.ended`) stops them. After 5 s, ownership is read again too.
4. Searches kept by 0.7 without an account never showed. They move first now.
5. A run in a sleeping tab went on without its turn. The turn is taken again before each item.
6. Undo did nothing after a change of page type. It always saves now.
7. `purchased: true` with an error next to it is unknown, not refused.

The two new fields sit inside `ids` of a payment. Nothing else in "mcp.jobs" changed.

Asked from others:

- `servers`: put `since` (the time before your last read) into the renewal's order. You read again after the confirm, so the gap is small.
- `mcp`: done, `spend()` gives each try its id.
- Not reviewed: how `servers/private` and `profile/copy` use the gate.

### Outside review of the payment code

Fixed in the gate and the record, each with a test in `gate.test.mjs` that fails on the old code:

- A record belongs to who pays. A payout is keyed by the group, so its other managers are blocked too. Other spends of a group pass `payer`.
- `since` (when the price was read) is required in every order. `pay` refuses an order without it.
- A refusal closes only its own try. A payment that was tried twice closes as failed only by a read (`"proof"`), and never while a request is on its way.
- Private servers: a 2xx answer with `pending: true` is "unknown" and stays open until a read proves it. An order without a real read time (missing, empty, text, 0, future) is refused. User id 0 and the try id are kept in the record. `gate.test.mjs` has a test for each.
- The signal given to `gate.run` or `gate.pay` is looked at after the last lock check, after the record is saved, and by the core right before the request leaves. Stopped by then: "not sent". Once it left, it keeps its real or unknown end. `wire.test.mjs` stops at every single step.

`servers` and `mcp` pass `since`. `mcp` also keys community payouts to the community, gives each try an id, and passes `"proof"` when a read of Roblox showed the end. Nothing is open here for other areas.

### Asked of `discover-chat`

- Search suggestions ask the same Roblox servers as Power Search. These sometimes stay silent for 15 seconds and answer a second try at once: `patient` in `search/sources.ts` shows how I handle it.
- `charts/cards.feature.ts` does not notice that `discover.hide` changes while the page is open: point 13 under "Needs from core".
- "Mark all as read" no longer says how many chats it marked (0.8.0: "25 marked read"). Tell me if the count comes back, then `e2e-quickbuy` asks for it again.

### For other areas (`public.ts`)

`payments`, `paymentRecord`, `onPurchase`, `tileHasPlay`, `openSearchWith`, `openTester`, `parseRefs`. New since the first push: `onPurchase(ctx, run)` for `trades-money`, `openSearchWith` for `discover-chat`.

- **"Test on avatar" in `items`:** `openTester(ctx, [{ id, kind: "asset" }], button)`, for a bundle `kind: "bundle"`. Show the button while `avatar.ugcTester` is on.
- **Every buy goes through the kit's `confirm` and the gate (decisions 24 and 45).** Read in the code: quick buy, copy outfit (`profile`) and private server renewal (`servers`). No other page code names a purchase address.

### Sizes (KB, minified)

| Page start, all areas | 0.8.0 | Now |
|---|---|---|
| Marketplace | 140.0 | 22.1 |
| Item | 146.2 | 42.2 |
| Bundle | 139.9 | 41.6 |
| Game | 182.8 | 79.4 |
| Home | 132.9 | 36.3 |
| Charts | 122.3 | 48.3 |

| My parts | 0.8.0 | Now |
|---|---|---|
| Quick buy: the button, then the gate on the first press | 33.2 | 10.3 + 16.3 |
| Power Search window | 54.3 | 29.5 |
| Tile buttons: Play only / all of them | 71.4 | 7.5 / about 23 |
| UGC Tester | 27.3 | 10.9 |

The new numbers leave out the shared kit; the old files had their own copy of it.

### Private parts (decision 31)

- `robux`: balance, balance after and "you need" in the buy window; the line in Roblox's dialog.
- `friends`: friends on a tile and the player card.
- `roxtra`: recent searches, bookmarks, recently viewed and own experiences in Power Search.
- Prices stay visible (decision 39).

### Browser scripts to run on the owner's PC

`node build.mjs --test`, then `RX_OUT=dist-test node test/catalog-buying/<name>.browser.mjs`:

- `buy`: quick buy, no clear answer, reload, second tab, account switch, keyboard.
- `cards`: ticks, stock, Hide owned, block list, a failed list.
- `pages`: balance line, paid tags, hidden item, restricted game, private server link.
- `tiles`, `search`, `tester`.

First run on the owner's PC (build 4f06288): `cards` passed. `buy`, `pages`, `search` stopped on faults in the script. `tester` found a real bug: Enter in the id box did nothing, because the kit's `textField` ignores `onSubmit` with `rows`; the tester listens for Enter itself now. `tiles` stopped at the game info: cause not proven, see the message it prints next time.

Second run (build 948f8c0, older than the phase 3 changes): `search` passed, and `tiles` got past the game info. The four stops were all faults in the scripts:

- `pages`: Enter was pressed while the window still faded in. Such a press does not count, on purpose.
- `tiles`: with the tile buttons off, Charts' own Hide (`discover.hide`) still keeps the game away. That is right: it is still on the Hidden list.
- `buy`: "Not confirmed" stands on the card's button, which is only there while the card is pointed at.
- `tester`: the kit's checkbox is a button, not an `input`.

A failed check or step no longer ends a script: it goes on and lists all failures at the end.

Old scripts of this area, rewritten for the new pages (phase 3), parsed but not run: `RX_OUT=dist-test node test/<name>.mjs` for `e2e-quickbuy`, `e2e-tiles`, `e2e-powersearch-race` (all mocked), `e2e-buy` (first half live), `e2e-powersearch` and `e2e-powersearch-sources` (live, except their mock parts). They share helpers in `test/catalog-buying/world.mjs`. Scripts of other areas that also touch this one: `e2e-btrextras`, `e2e-item-timing`, `e2e-item-layout`, `e2e-gameoverview`, `e2e-itemvalue`, `e2e-dock`, `e2e-navsuggest`.

Gaps the old scripts showed, built in phase 3:

- The tip with a friend's name on a game tile. Streamer mode shows no tip.
- A hidden tile fades out before its row closes. It used to jump away.
- On Home the friends on a tile come from the people in the friends row, as in 0.8.0. It used to ask for the whole friends list once more.
- A closed game's card waits for Roblox's message to exist, not to be on screen. Roblox may draw it again while we wait.
- Power Search asks a source once more when no answer came at all for 6 seconds. 0.8.0 had no time limit. On the PC (build 74b382b) three Roblox servers were silent for 15 seconds at the same moment, though the requests had left the browser; the second try was answered at once. Why Roblox or the network does that is unknown.
- Power Search forgets private rows (own experiences, bookmarks, recent) when the account on the page changes or signs out.

### Changed old test checks

Assertions with a new expected value:

- `e2e-powersearch`, after a 429: 1 request instead of 2. People and experiences share one address, and the core sends nothing more to it after the first 429.
- `e2e-buy`, live closed game: Roblox answers 404 for the old example (place 134080000) since December 2026. The check stays as it was and fails until you pass another closed game: `CLOSED_GAME=<place id>`. Name and maker are then compared with the place's public record, read without ROXTRA. The mocked closed games in the same script still prove every line of the card.
- `e2e-powersearch`, "one request" per search: a try that got no answer at all for 6 seconds, and was then asked once more, is not counted; the same for "the exact lookup is the only POST". Every other extra request still fails the check. The script prints slow and lost ones.
- `e2e-powersearch`, "opening made no search request": counts from the moment of opening. Before that the script types in Roblox's own search box, and on a slow run its suggestions (0.8.0 has them too) go out.
- `e2e-quickbuy`, chat: the button ends on "All read" instead of "25 marked read". That is `discover-chat`'s new wording; the 25 marked ids are still checked one by one.
- `e2e-quickbuy`, "two fast clicks open one dialog": a real double click instead of two separate ones. The second separate click would land on the backdrop, which closes a confirm.
- `e2e-tiles`, fade of 120-180 ms: read from the running animation, not from the CSS transition.
- `e2e-tiles`, player card: number and label are read as pairs, because the label comes first in the markup.
- `e2e-powersearch`, "no dialog stylesheet": also no search box and no list. The styles live inside the window now.
- `e2e-powersearch`, modal: asks the browser whether the dialog is modal, instead of reading `aria-modal`.
- Unit test `quickbuy.test.mjs`: `{ purchased: true, statusCode: 500 }` is now "unknown", not "refused". The answer contradicts itself. "Refused" would say "Nothing was bought" and let Buy work again with a new key, so the user could pay twice.

What an old script has to look for instead:

- Buy confirm, private server confirm, UGC Tester and Power Search are kit dialogs in a closed root. `#rx-confirm`, `.rx-cf-yes`, `.rx-cf-no`, `#rx-psc*`, `#rx-ugc-modal`, `.rx-ugc-*` and `.rx-ps-ov` are gone: use `dialog` and the button's name. `document.querySelector` does not see inside; Playwright's locators and `deep` do.
- Toasts and tooltips are the kit's: `.rx-qb-toast`, `#rx-tb-toast`, `#rx-tb-tip` are gone. The player card is `.rx-tb-card`.
- No style elements by id: `#rx-tb-style`, `#rx-ps-css`, `#rx-ps-btn-css`, `#rx-catalog-block`.
- Hide owned and every confirm need real clicks. The confirm's button sleeps for half a second (decision 45).
- The tile overlay's fade is an animation, not a CSS transition: `transitionDuration` says nothing now.
- The picture in the confirm comes from Roblox's thumbnail service, never from the card.
- Hidden tiles are marked `data-rx-gone`. The old unit check of the CSS text became a check that game 5 never hides game 55.
- Dropped from the ported unit tests, because the code lives elsewhere or is gone: the DevForum route (`discover-chat`), the list of shortcuts next to the setting, the storage key text, and the small cache and pacer (core).

### For FEATURES.md at cut-over (decision 41)

- Quick buy: after an unclear answer it says "Not confirmed", asks before a second try, and all tabs and MCP share that memory.
- Hover preview also runs on profile, inventory and favorites cards.
- Tile buttons: only Play is on by default.
- Power Search: pasted ids and links, "See all", copy id and link, Inventory and Trade actions, `> clear`.
- UGC Tester: no Avatar Studio tab.
- The block list also works on `/catalog`.
