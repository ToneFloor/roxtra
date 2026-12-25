# Area: Profiles (`profile`)

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Phase 1 spec. Old code read in full: 21 source files, 14 tests. "Ran" = I ran the old code against stubs. "Read" = seen in the source only. "Guess" = not checked.

## 0. Challenges to the brief

1. **Four of my files are not profile features.** They need an owner decision before phase 2.
   - `userStores.ts` + `userData.ts`: the per-account storage list and its migration. 11 families, used by 23 files in 10 areas. This must exist before any area builds. **Belongs in core.**
   - `bots.ts`: used only by the game page and the communities member check. Not by any profile code.
   - `reveal*.ts`: used on Home, the Friends page, the hover card, search, nav suggestions and the banned page. Never on `/users/N/profile`.
   - `copyhelper.ts`: the right-click Copy ID end, on every page.
   - I will build the last three unless told otherwise, exported through `public.ts`. DECISIONS.md has no rule for imports between areas. Proposed rule: only from another area's `public.ts`.
2. **`profile.copyOutfit` is on by default and can spend Robux.** DECISIONS.md says such things are off by default, and also that defaults never change. I keep it on: the owner asked for it (`SECURITY-REVIEW.md:258`, `settingsimport.test.mjs:16`).
3. **"Reserve the space" cannot hold for maybe-content.** Most players have no social links and no limiteds. Reserving would leave a permanent gap. See 5.3 for the one exception I plan.
4. **`e2e-profile-requests.mjs` reads the live site** (logged out, read-only). It may only run on the owner's PC.
5. **Simpler build:** none for the profile page itself. But the payment runner should be one shared piece, not three (copy outfit, quick buy, MCP). See section 6.

## 1. Features

Pages: P = `/users/N/profile`, F = Friends pages, H = Home, A = `/my/account#!/privacy`, all = every page. All settings below keep their id and default.

| # | Feature | Setting | Default | Page |
|---|---|---|---|---|
| 1 | Compact Currently Wearing: category tabs, one scrolling row of whole cards, arrows (a press is a full page) | `profile.wearing` | on | P |
| 2 | Price or Limited ribbon under each worn item | `profile.prices` (child of 1) | on | P |
| 3 | Total cost of the look | `outfits.cost` (child of 2) | on | P |
| 4 | Section order (Wearing, Friends, Communities, Favorites, rest, Inventory last) and Communities arrow centred on the pictures | none: active when 1 or 5 is on | on | P |
| 5 | Friends row where Roblox shows none, up to 100 friends | `profile.friendsRow` | on | P |
| 6 | Inventory section: 7 categories in the same row and cards as 1, 25 more as you go right, "See all" opens the window, remembers open or closed | `profile.inventory` | on | P |
| 7 | Outfits tab in Inventory, and links `#rx-outfits` / `#rx-outfit-<id>` | `profile.inventory` | on | P |
| 8 | "Friends for 1y 1m" pill, exact date on hover | `profileExtras.friends` | on | P |
| 9 | Mutual friends in About (40 faces, then "and N more") | `profileExtras.friends` | on | P |
| 10 | What the player is worth: a card beside the name (under it when there is no room), links to Rolimons. Value and RAP; RAP alone when Rolimons doesn't know them; "Private"; no answer, no card | `profile.rolimons` | on | P |
| 11 | About: joined (only if Roblox omits it), last online, verified age band, most played together | `profileExtras.extras` | on | P |
| 12 | About: creator stats (playing, visits, experiences, owned communities) | `profileExtras.creator` | on | P |
| 13 | About: private note per player | `profileExtras.notes` | on | P |
| 14 | Social links under the bio | `profile.socialLinks` | on | P |
| 15 | "Follows you" after the @username | `profile.followsYou` | on | P |
| 17 | Their role under each community tile | `profile.communityRoles` | gone since 1.2 | Roblox writes the role itself (2026-12-24) |
| 18 | Copy outfit panel: every item, owned or not, price, Plus estimate, resale price, balance after | `profile.copyOutfit` | on | P |
| 19 | Wear what I own, optional Save as new outfit | `profile.copyOutfit` | on | P |
| 20 | Buy missing, one at a time; second confirm above the cap or 30 items | `profile.copyOutfitCap` | 1000 (100-50000) | P |
| 21 | Banned friends: real name, @username, Banned chip, rebuilt picture; "Unavailable" cards checked one by one | `friends.revealBanned` | on | H, F |
| 22 | Bulk unblock | `account.bulkUnblock` | **off** | A |
| 23 | Right-click Copy ID, clean link, this page's ID, universe ID: the clipboard end | `ui.contextMenu` | on | all |
| 24 | "Looks like bots" picture comparison (library only) | used by `games.botDetector`, `groups.memberCheck` | - | - |

`profileExtras.enabled` (on) is the master for 8 to 13, including 10.

**FEATURES.md "Profiles" lines built by other areas:** tags and hover preview (home-friends), banned profiles (communities), Limiteds card and Game completion (trades-money), View outfits (avatar). They put UI in my page, so I own the order (5.2).

**Missing in FEATURES.md:** 4 is only half described; 7's links; 21's "Unavailable" cards; 20's second confirm and cap.
**Missing in rovalra-parity.md:** nothing that RoValra has. 5, 6, 18-21 have no RoValra row.
**Parity rows still "missing" on profiles, not built here:** community filters, "where you friended", avatar download, Send Trade button, donation list, bulk badge removal. The rewrite promises no new features.
**Doc drift:** the settings text for `profile.wearing` says "two rows". The code and `e2e-profile.mjs:69` say one row. For settings-ui.

## 2. Data

### Storage (names and shapes must not change)

| Key | Where | Shape |
|---|---|---|
| `roxtra.profile.notes@<viewer>` | local | `{ "<userId>": "text, max 256" }` |
| `roxtra.profile.notes` | local, legacy | same; moved once to the first signed-in account, marker `rx.us.mig.pn` = `{to, at}` |
| `profileInventoryOpen` | local | boolean, shared by all accounts |
| `roxtra.reveal.img@<viewer>` | local | `{ "<userId>": { k: definition hash, u: rbxcdn url, t: ms } }`, 150 entries, fresh 1 day, kept 30 |
| `rx.reveal.img` | session | same shape, per tab |

The 11 families in `userStores.ts` (`fr bm dc ev ps pn tg sv td tr of`) keep their names, bases and markers. The outfits family goes to the account stored in the rotator, not to the first visitor.

**New key (needs core's yes):** a record of payments with an unknown outcome, per account. See 5.4.

### Messages

- In: `{type:"rx-copy", text, what:"ID"|"Link"}` or `{type:"rx-copy", universeOf}` from the worker, top frame only, sender id checked, text max 300.
- Out: `{type:"rx-rolimons-player", id}` to the worker (trades-money owns the answer).
- Event sent after a purchase: `navigation-update-user-currency`, so Roblox's top bar reloads the balance.

### Roblox endpoints

| Endpoint | Used by | Limits and quirks |
|---|---|---|
| GET `avatar/v1/users/N/avatar` | 1 | cache 5 min; on failure Roblox's own section stays |
| GET `avatar/v2/avatar/users/N/avatar` | 18, 21 | has emotes and hex colours, v1 does not |
| GET `avatar/v3/outfits/N/details` | 18 | through avatar's code |
| POST `catalog/v1/catalog/items/details` | 2, 18 | 120 items per call; 403 handshake; off-sale rows may say price 0; no row = deleted |
| GET `catalog/v1/assets/N/bundles` | 18 | max 8 look-ups; ignore `UserOutfit`; not verified live |
| GET `inventory/v1/users/ME/items/{Asset,Bundle}/N/is-owned` | 18 | one per item, no batch known; 403 for a hidden inventory |
| GET `inventory/v2/users/N/inventory?assetTypes=&limit=25` | 6 | 403 = private |
| GET `inventory/v1/users/N/can-view-inventory` | 6 | a 429 is not "private" |
| GET `economy/v2/assets/N/details`, `catalog/v1/bundles/N/details` | 20 | fresh price before each buy |
| GET `economy/v1/users/ME/currency` | 18, 20 | fresh, private |
| GET `apis/marketplace-sales/v1/item/{uuid}/resellers` | 20 | limit 10, cheapest valid listing |
| POST `.../purchase-item`, `.../purchase-resale`, `economy/v1/purchases/products/N` | 20 | **spends Robux**; resale body never verified live |
| POST `apis/profile-insights-api/v1/multiProfileInsights` | 8, 9, 11 | two calls: `tc_info_boost`, `profile_info_boost`; signed in only |
| POST `apis/profile-platform-api/v1/profiles/get` | 14 | About component; signed in only |
| POST `friends/v1/user/following-exists` | 15 | `isFollowed` = they follow you |
| GET `groups/v1/users/N/groups/roles?includeLocked=true` | 12, 17 | same URL as tags: one request |
| GET `games/v2/users/N/games` (4 pages of 50), `games/v1/games?universeIds=` (50) | 11, 12 | shows "200+" when cut |
| POST `presence/v1/presence/users` | 11 | last online is often left out |
| GET `friends/v1/users/N/friends` | 5 | not paged; `name` is empty on every row now |
| GET `users/v1/users/N`; POST `users/v1/users` | 11, 18, 21, 22 | 200 ids; `excludeBannedUsers:false` returns banned names |
| POST `avatar/v1/avatar/render` | 21 | 2D config; poll 8 x 1.5 s; one at a time per tab; 429 = pause at least 30 s |
| GET `apis/user-blocking-api/v1/users/get-blocked-users` | 22 | 50 per page; field names not documented |
| POST `apis/user-blocking-api/v1/users/N/unblock-user` | 22 | 400 ms pause; 429 back-off |
| GET `apis/universes/v1/places/N/universe` | 23 | through communities' `copyUniverse` |

### Roblox markup I depend on

`.profile-content` and its children `.profile-currently-wearing`, `.react-friends-carousel-container`, `.profile-communities`, `.profile-favorite-experiences`; `.user-profile-header a.radius-circle` (counts); `.stylistic-alts-username`; `.profile-platform-container .more-btn`; `.foundation-web-dialog-content .group-description-dialog-body-header`; `#collection-carousel-item`; `#settings-container .tab-content`; the friend tile and card markup in `live-selectors.md`. All go in one file, so a Roblox change is one edit.

## 3. Rules and edge cases

Test names: `pr` = e2e-profile, `px` = e2e-profileextras, `co` = e2e-copyoutfit, `rv` = e2e-reveal, `ub` = e2e-unblock, `rp` = e2e-rovalraports; `u:` = unit test.

**Wearing, friends, inventory**
- Roblox's carousel is hidden, never removed; it returns if our data fails. `pr`
- Layered clothes sit under Clothing; tabs only for categories in use; no tab row with one category. `pr` (last part untested)
- Price states: Free, number, Off sale, Price unavailable, blank for unknown; Limited vs Limited Unique. `pr`
- Arrows only when there is more that way, centred on the pictures. `pr`
- Friends row: never two lists, hides if Roblox's comes late, no request when Roblox has one, none for zero friends. `pr`
- React may drop our section: put it back. Header `px`; wearing and friends row untested.
- Inventory asks nothing while closed; a 429 is not "private"; private still allows Outfits; tab change goes to the first item. `pr`
- A failed page keeps the items before it and says so at the end of the row; "Try again" goes on there. `rows`
- Outfit link is read before Roblox rewrites the hash. `e2e-outfits.mjs:161` (avatar's test, live page)

**Header and About**
- Nothing from About is requested before it opens. `px`, `rp`
- Own profile and logged out: no note, mutuals, presence or insights. `px`
- Joined only when Roblox does not show it. `px`
- Missing or garbled insight pieces are skipped; the right user's entry is used. `u:profileextras`
- Mutuals with the same name stay separate; failed pictures show the initial. `px`
- Rolimon's: private or failed = nothing; RAP alone is never called value; one request per 10 min. `px`
- Notes: per account, trimmed, 256 max, text never HTML, empty deletes only that one, Esc cancels. `px`, `u:profileextras`
- Note save fails: untested.
- Social links: http(s) only, no user:password, each once, max 10, `noopener noreferrer nofollow`. `rp`, `u:rovalraports`
- Community tiles added later by the carousel get their role. Untested.

**Copy outfit (money)**
- Scripted clicks do nothing on Wear, Buy or the confirm. `co`
- Limiteds unticked by default, own list, bought only when ticked. `co`, `u:copyoutfit`
- Fresh account, price, ownership and balance check per line; exact price; one request; stop at the first problem. `co`, `u:copyoutfit`
- Timeout, 5xx or unreadable answer: never retried **within that run**. `co`, `u:copyoutfit`
- Second confirm above the cap or 30 items. `co`, `u:copyoutfit`
- Unowned body part, head or animation: keep your current one. `co`, `u:copyoutfit`
- Unknown ownership is never shown as owned. `u:copyoutfit`
- Closing the panel during a run, two tabs buying at once, buying again after an unknown outcome: untested, and broken (section 4).

**Reveal**
- Only the "Account Deleted" label is sure; a placeholder picture alone needs a visible name that differs. `rv`, `u:reveal`
- "Unavailable" cards: one users GET each; Banned only if Roblox says `isBanned: true`. `rv`
- Recycled cards never keep the old person's name, link or picture; late answers never land on a recycled card. `rv`
- Turning it off restores Roblox's text, picture and classes. `rv`
- Pictures only from https `*.rbxcdn.com`; control characters stripped from names. `u:reveal`
- One render at a time, one lookup batch, no request on normal pages. `rv`
- Render 429 pause: untested.

**Unblock**
- Off = nothing on the page, nothing asked. On = nothing asked until the panel opens. `ub`
- Same account checked before each person; leaving the tab, closing or turning it off stops the rest. `ub`
- "Unblocked" only after a re-read of the list; an incomplete list claims nothing. `ub`, `u:unblock`
- 401 or 403 stops the run; 429 waits (Retry-After, else 2 s doubling, 4 tries). `u:unblock`

**Copy ID**
- Only our own messages; bad universe ids ignored; frames deliver to the top page. `u:copyhelper`
- Clipboard fallback when the page has no focus, and the toast: untested.

## 4. Problems in the old code

### Money, data, wrong answers

| # | Problem | Where | Evidence |
|---|---|---|---|
| 1 | **An unknown payment can be paid twice.** After "may or may not have gone through" the line is offered again, with a new key. | `content/copyOutfit.ts:397-407`, `shared/copyOutfit.ts:135-143` | Ran the runner: 2 requests for 1 item |
| 2 | **Ownership check fails = treated as not owned.** The buy goes ahead. For a Limited that can mean a second copy. | `content/copyOutfit.ts:415-417`, `:428` | Ran with a 500 on is-owned: it built the resale purchase |
| 3 | **Closing the panel does not stop buying.** Close and Esc skip the busy check that the backdrop has. Purchases go on with no Stop button. A second panel can start a second run, and that resets the first one's stop flag. | `content/copyOutfit.ts:101-106`, `:368`, `:377` | Read |
| 4 | **Notes can be lost.** Two saves at once: the last one wins and the other note is gone. | `content/profileextras.ts:93-97` | Ran: 1 of 2 notes left |
| 5 | A failed note save silently puts the old text back; the typed text is lost, no message. | `content/profileextras.ts:113-121` | Read |
| 6 | Over 1,000 blocked people, an unblock can never be confirmed: the re-read is always "incomplete". | `shared/unblock.ts:9`, `:48-67` | Ran |
| 7 | One 403 during unblock wipes the whole status list and blames an account change, even for people already unblocked. | `content/unblock.ts:73-76`, `:173` | Ran the runner, read the screen code |
| 8 | A collectible still sold by the shop, with no resale price, is offered as "resale" at the shop price. The fresh check then does not match and stops the whole run. No Robux lost. | `shared/copyOutfit.ts:54-62` | Ran the status step |
| 9 | Copy outfit shows your balance in Streamer mode; the blocked list shows names. | `shared/streamer.ts:35-90` has no rule for them | Read |
| 10 | Esc in Copy outfit opened from View outfits closes both. | `viewOutfits.ts:25`, `copyOutfit.ts:102` | Read |
| 11 | With Inventory off, the hover card's outfit links lead to nothing. | `btrProfile.ts:133`, `outfitView.ts:135` | Read |

### Slow paths and double work

| # | Problem | Where |
|---|---|---|
| 12 | The bulk unblock code (about 10 KB) loads on every settings page while off by default. | `pages/account.ts:3` |
| 13 | About, Inventory, the outfit gallery and notes (about 30 KB) load on every profile, though each needs a click. | `pages/profile.ts:3-6` |
| 14 | `profilemore-ui` is 18.2 KB, of which 11.7 KB is a second copy of shared code. | `build.mjs:188` |
| 15 | Community roles watch the profile's whole section area forever and re-scan at every change. | `profileMore.ts:117-119` |
| 16 | Wearing watches the whole section area for 20 s; its resize observer is never removed. | `profile.ts:84`, `:165-168` |
| 17 | The friends row waits up to 6 s, then pushes Communities down. It builds up to 100 tiles at once. | `profile.ts:134-147` |
| 18 | Inventory empties its grid on each page change, so the page jumps. Clicks on tabs while loading are ignored. | `btrProfile.ts:57`, `:91-92` |
| 19 | Typing in the unblock search rebuilds every row (up to 1,000). | `content/unblock.ts:112-126` |
| 20 | Copy outfit shows nothing until every read is done, ownership and bundles included. | `content/copyOutfit.ts:162-191` |
| 21 | Four page-wide click listeners on a profile, two of them for the same "more" button. | `profileextras.ts:263`, `profileMore.ts:90`, `profileOutfits.ts:31`, `friendactions.ts:29` |

**Unsure:** closing Roblox's About dialog while a note is being typed. Whether the old code saves it depends on how Roblox closes the dialog. Not tested.

## 5. New design

### 5.1 Files and when they load

All under `src/features/profile/`.

| File | Job | Loads |
|---|---|---|
| `index.ts` | list of features: page, setting, loader | with the page, about 1 KB |
| `anchors.ts` | every Roblox selector, section order | profile |
| `header.ts` | 8, 10, 14, 15 | profile, if one is on |
| `wearing.ts`, `friendsRow.ts` | 1-3, 5 | profile, if on |
| `roles.ts` | 17 | when Communities is near the screen |
| `inventoryHead.ts` | the closed Inventory header | profile, if on |
| `inventory.ts` | 6, 7 | on open or an outfit link |
| `about.ts`, `note.ts`, `creator.ts` | 9, 11-13, 16 | hover, focus or click on "more" |
| `copy/panel.ts`, `copy/lines.ts`, `copy/buy.ts`, `copy/wear.ts` | 18-20 | click on Copy outfit |
| `reveal/find.ts` | cheap test: is there a deleted-looking entry? | Home, Friends, if on |
| `reveal/logic.ts`, `lookup.ts`, `picture.ts`, `paint.ts`, `friendsCard.ts` | 21 | only when `find` says yes |
| `unblock/panel.ts`, `unblock/run.ts` | 22 | Privacy tab open and setting on |
| `copyId.ts` | 23 | on the first `rx-copy` message |
| `bots.ts` | 24 | by its callers |
| `parse.ts` | pure readers for every Roblox answer | with its caller |
| `public.ts` | what other areas may import | - |

### 5.2 Section order

I own one table; other areas give their section a slot name. 1 Wearing, 2 Friends, 3 Communities, 4 Favorites, 6 Roblox's other sections, 7 Limiteds, 8 your playtime, 9 Inventory. With tabs (`profile.sectionTabs`, `sections.feature.ts`) their row is 4 and Collections, Favorites, Store, Games and Badges are 5, of which CSS shows one. Active under the same condition as today.

### 5.3 How it gets twice as light

Measured on the old build (minified; `scripts/page-bytes.mjs` and esbuild's per-file sizes). Targets are budgets, not results.

| | Old | Target |
|---|---|---|
| My code loaded on a default signed-in profile | about 62 KB (44 in the page file, 18 in `profilemore-ui`) | 24 KB or less |
| Copy outfit, on click | 68.1 KB | 34 KB or less |
| Unblock code on settings pages while off | about 10 KB | 0 |
| Copy ID code on every page | 1.6 KB plus shared helpers | 0 until used |
| Banned friends code on Home and Friends with none banned | about 15 KB | 1 KB or less |

The whole profile page injects 131.7 KB today. Half of that needs core and home-friends too.

- **Biggest win:** About, Inventory, the outfit gallery and notes leave the start of the page. They load on intent (hover or focus on their button), so the click still feels instant.
- Requests start from the id in the URL, not after the header appears.
- All "is it still there?" checks use core's one page observer. No observer of my own, no 15-20 s timers.
- Friends row: decide when Roblox's sections have been quiet for 500 ms, at most 6 s.
- Copy outfit shows items and prices first; ownership ticks fill in. Buy and Wear stay disabled until ownership is known.
- Lists over 60 rows (blocked people, friends) render only what is visible.

**Layout shift:** Wearing swaps in one frame, inside the height Roblox's section already has. Closed Inventory is one line at the end. The one exception: if the Rolimon's or social answer comes after the header is drawn, the line fades in and moves the bio once (24-40 px).

### 5.4 Money rules (new `copy/buy.ts`)

1. Before a line is sent, account, ownership, price and balance must all be **known**. Ownership unknown = stop: "Could not check if you own this. Nothing was bought."
2. A record "sent, no answer yet" is saved **before** the request and removed only by a clear answer. So a closed tab or a crash also counts as unknown.
3. A line with such a record is locked: "Check your inventory", with a link to the item page. ROXTRA never sends it again. It unlocks only when Roblox says you own it.
4. One run at a time across all tabs.
5. Close or Esc during a run means Stop: the panel stays, says "Stopping after this item", and closes when that item is done.
6. The panel's account must still be the signed-in one for Wear too.
7. Shop price is never used as a resale price. No resale listing = "No listing", no tick box.
8. Exact price, one request, no retry, stop at the first problem: as today.

### 5.5 Other fixes

- Notes: one safe "change this map" call in core, so two tabs cannot overwrite each other. A failed save keeps the text open with "Not saved. Try again." Closing the dialog saves a changed note.
- Unblock: read the whole list with back-off. If it is still incomplete, use `batch-check-reciprocal-block` for the chosen people only (already used by trades; Guess: it accepts up to 50 ids). Per-person results always stay on screen, with the true reason for a stop.
- Outfit links work with Inventory off: they open the outfits dialog.
- One "more" handler builds all About sections in a fixed order.

### 5.6 Look and motion

Only motion names from `ui`; reduced motion means no movement, only the end state.

| Piece | Look | Motion |
|---|---|---|
| Header line | friend pill in Roblox's count row; Rolimon's line under it; "Follows you" as quiet text | fade in, 4 px up |
| Social links | small neutral pills, Roblox's icons, under the bio | fade in together |
| Wearing | Roblox's own item cards; title, cost, two small buttons; text tabs with one moving underline | underline slides; cards leave and enter with a short stagger (first 8); price fades in |
| Friends row | round 90 px pictures, name under | row slides on arrows; pictures fade in |
| Inventory | one header line; tabs and grid inside | chevron turns; content fades and drops in; page change keeps the old cards, dimmed, until the new ones are ready |
| About sections | Roblox's dialog headings, plain rows, no cards | each row fades in when its answer comes, fixed order |
| Note | plain text that turns into a text box | cross-fade; "Saved" tick |
| Copy outfit | dialog; picture and totals left, items right; **one filled button: Buy missing**; Wear is outlined; details behind "?" | dialog scales in; owned ticks pop; totals roll; each line shows its state while buying |
| Buy confirm | list with ticks, Limiteds in their own block, total and balance after | total rolls; button ready as soon as it is visible |
| Unblock | search, list, one red button; confirm lists everyone | rows fold out when unblocked; progress bar |
| Banned friend | real name, small Banned chip, picture | name and picture cross-fade from the neutral state |
| Copy ID toast | shared toast | shared |

Every control works by keyboard. Dialogs hold focus and give it back.

## 6. Needs

### From core

1. Feature registration: page match, setting, lazy loader, clean-up on page change or setting off, the user id from the URL.
2. The per-account store with the 11 families and their migration (my `userStores` / `userData`), plus **one atomic "change this key" call** that is safe across tabs.
3. Request layer: dedupe, cache, one CSRF handshake, batch thumbnails (add bundles; today bundles have no picture), 429 back-off, "fresh", "expected account".
4. **One payment gate** for Copy outfit, quick buy and MCP: one run at a time across tabs, the "sent, no answer" record, no retry except the CSRF handshake. New storage key, additive. Quick buy was not checked for problem 1.
5. Shared page observer with "tell me when this exists" and "put this back if React drops it"; one near-the-screen helper.
6. One runtime message listener that loads my `copyId` on demand. `mcp` needs `cheapestListing` and `resaleRequest` from wherever the gate lives.
7. Real-click guard: trusted, visible, not covered.

### From ui

Dialog stack (Esc closes only the top one, focus kept and returned), confirm with ticks and a live total (keep `#rx-confirm`, `.rx-cf-yes`, `.rx-cf-no`), tabs, sideways scroller with arrows, section header, item card, person tile, windowed list, pager, inline text editor, number roll, status chip, toast, skeleton, "?" hint.

### From other areas

- avatar: outfits panel, `planLook`, `runSteps`, `assertAllowedStep`, category groups, avatar definition for renders. It calls my `openCopy`.
- catalog-buying: offers, purchase body, reading the purchase answer.
- trades-money: Rolimon's player lookup, Plus tier. accounts: viewer id, fresh viewer id.
- home-friends: presence text. look: Streamer mode rules for `.rx-co-sum`, `.rx-co-tot` and the blocked list.

### I give (`public.ts`)

`openCopy`, `startReveal`, `revealImage`, `isPlaceholderSrc`, `profileId`, picture-cache helpers, `shownName`, bot helpers, section slots.

## 7. Tests

### Old browser scripts (owner's PC only)

| Script | Covers |
|---|---|
| `e2e-profile` | 1-7 |
| `e2e-profileextras` | 8-13 |
| `e2e-rovalraports` (foundation) | 14-17 |
| `e2e-copyoutfit` | 18-20 |
| `e2e-reveal` | 21 |
| `e2e-unblock` | 22 |
| `e2e-btrextras` (items) | 23 |
| `e2e-profile-requests` | request budget; **live site** |

I keep the ids, classes and `data-rx` names these scripts use. Known changes, none weakens an assertion:
- `e2e-copyoutfit`: `reset()` must also clear the new unknown-payment record. The script makes one payment fail on purpose, then buys the same item again as a "new" test.
- `e2e-profileextras`, `e2e-profile-requests`: they wait for the style tag `#roxtra-profileextras`. The new build needs another "ready" marker.
- `e2e-profile-requests` reads core's `__roxtraShared`: core decides.

### Unit tests to write (each must fail when the code breaks)

1. Unknown payment: a second run sends nothing, also after a reload.
2. The record is written before the send; a clear answer removes it.
3. Ownership unknown: nothing sent, for shop items and Limiteds.
4. Close during a run: no send after the one in flight.
5. Two tabs: only one run.
6. A shop price is never offered as resale.
7. Notes: two saves at once keep both; a failed save keeps the text.
8. Notes and all 11 families: 0.8.0 data reads the same; the old unscoped key moves once, to the right account.
9. Unblock: over 1,000 blocked; a 403 in the middle keeps earlier results and says why.
10. Reveal: 429 pauses renders; picture cache from 0.8.0 is accepted.
11. Copy ID: clipboard fallback.
12. Setting off: the module is never loaded, for every feature in section 1.

Old unit tests move over with their assertions: `copyoutfit`, `unblock`, `reveal`, `userstores` (with core), `profileextras`, `bots`, `copyhelper`, and the profile part of `rovalraports`. I ran these eight and `e2e-profile-cleanup` on the old code: all pass. I ran no browser script.

## 8. Every file accounted for

| Old file | Goes to |
|---|---|
| `content/btrProfile.ts` | `inventoryHead.ts`, `inventory.ts` |
| `content/copyOutfit.ts`, `shared/copyOutfit.ts` | `copy/*`; resale and runner parts to the payment gate |
| `content/copyhelper.ts` | `copyId.ts` |
| `content/pages/profile.ts` | `index.ts` |
| `content/profile.ts` | `anchors.ts`, `wearing.ts`, `friendsRow.ts` |
| `content/profileMore.ts`, `shared/profileMore.ts` | `header.ts`, `about.ts`, `roles.ts`, `parse.ts` |
| `content/profileextras.ts`, `shared/profileextras.ts` | `header.ts`, `about.ts`, `note.ts`, `creator.ts`, `parse.ts` |
| `content/unblock.ts`, `shared/unblock.ts` | `unblock/*` |
| `shared/bots.ts` | `bots.ts`, exported |
| `shared/profileName.ts` | `anchors.ts`, exported |
| `shared/reveal.ts` | `reveal/logic.ts` |
| `shared/revealApi.ts` | `reveal/lookup.ts`, `reveal/picture.ts` |
| `shared/revealDom.ts`, `revealFcard.ts`, `revealRun.ts` | `reveal/find.ts`, `paint.ts`, `friendsCard.ts`, and a small runner in `paint.ts` |
| `shared/userData.ts`, `shared/userStores.ts` | core (section 0) |
| `e2e-copyoutfit`, `e2e-profile`, `e2e-profile-requests`, `e2e-profileextras`, `e2e-reveal`, `e2e-unblock` | kept as the yardstick, section 7 |
| `unit/bots`, `copyhelper`, `copyoutfit`, `profileextras`, `reveal`, `unblock` | `test/profile/` |
| `unit/userstores` | with core |
| `unit/e2e-profile-cleanup` | not about profiles: it guards the browser scripts' temp folders. Kept as is, moves with `test/` |

Dropped: nothing. Everything in this area was written new in December 2026 (`../CLEANROOM.md`).

## 9. Status (phases 2 and 3)

Sections 0 to 8 are the phase 1 spec. Where they differ from this section, this one is true.

**Built: all 24 features.** "Save as new outfit" came last: a checkbox and a name in the Copy outfit window; avatar's `offerLook` saves after the same confirm.

### Needs

- **core:** the build should stop when an on-demand file and a shared file get the same name. `hear` in `build.mjs` compares on-demand files with each other only. It has bitten avatar and catalog-buying; both have renamed their files.
- **foundation:** the `rx-copy` message has no length limit. I refuse more than 300 letters on my side.
- **core:** `core.js` is almost full. Every feature with `pages: "*"` adds a row to it.
- **Everybody on the profile page:** the limit is shared. 3.6 KB were left at 37b3b08.

### What others may use (`public.ts`)

`openCopy(ctx, { uid, outfit? })`, `bannedPicture(ctx, id)`, the bot picture check, the store per account (`readMine`, `changeMine`, `storageKey`, `userId`, `FAMILIES`) and the small checks on a person (`profileId`, `isPlaceholderSrc`, `noRealName`, `isDeletedLabel`).

### Private parts (streamer mode)

- `robux`: your balance and the balance after, in the Copy outfit window and its confirm.
- `friends`: the revealed names of banned friends, and the names of people you blocked, in the list and in the confirm.
- Not masked: what others own or wear, and Rolimon's value of somebody else (decisions 14 and 39).

### Parts that can move

`#rx-wear`, `#rx-friends`, `#rx-pinv` and Roblox's own sections, all children of `.profile-content`. Their order is CSS `order` in `order.feature.ts`; `#rx-limiteds` has its place there too.

### Bytes

| Page | 0.8.0 | Limit | Now, all areas |
|---|---|---|---|
| profile | 131.7 KB | 65.8 | 62.2 |
| home | 132.9 KB | 66.4 | 25.9 (phase 2) |
| friends | 141.6 KB | 70.8 | 69.9 |
| account | 69.8 KB | 34.9 | 34.6 |

Measured at 37b3b08. Nothing was built after that, so these are old numbers. **Friends and account are close to their limit.** What I added since is in parts that load on demand (Copy outfit, banned friends), except a few lines in `about`, `roles`, `row.shared` and `copyButton`.

Copy outfit: 19.4 KB of my own code on click, plus the kit's window and form parts and the files of avatar, buying and Plus prices. All of it together was not measured. Copy ID: 1.1 KB when the menu is used. Banned friends: 1.9 KB, the other 9 KB only when there is one.

### Changed old checks

Every other old assertion moved over as it was.

- `reveal`: an unreadable answer (`null`, `{ data: "no" }`) now throws. Before it gave an empty list, which reads as "nobody". Reason: decision 16.
- `reveal`: the checks of `lookupBatches`, `looksDeleted` and `normalizeFriends` are not ported. Core sends names in batches now, and the friends list belongs to home-friends.
- `reveal`: the queue checks run with pictures built one at a time and a time check instead of a 90 s timer. The wait is the same.
- `unblock`: the page limit is 200, not 20. The old limit cut the list at 1,000 people (old bug).
- `unblock`: the runner is core's `bulk`. Too many requests without a time given: 30 s wait and 4 tries, before 2 s doubling and 5 tries. The exact 400 and 2000 ms waits and the first "waiting" status are not checked any more.
- `profileextras`: `accountCreated` is gone, because Roblox's users answer has the date. `playedTogether` is a number. Unreadable insights, follows and ID checks throw instead of being empty. `insightsBody`, the game `count` and `links.type` are gone; a link is judged by its address.
- `copyoutfit`: the checks of the purchase runner and the resale request live in `test/catalog-buying/gate.test.mjs`, with the gate.
- `copyhelper`: the menu and frame check belongs to foundation. The check "an idle bundle ships no request code" is not ported: the code is a file of its own that loads with the first use.

### Phase 3: the old browser scripts

All six are changed for the new build and pass `node --check`. **None has run yet.** They need `node build.mjs --test` and `RX_OUT=dist-test`: `node test/e2e-{profile,profileextras,copyoutfit,reveal,unblock}.mjs`, and `node test/e2e-profile-requests.mjs`, which reads the live site logged out.

Product gaps they showed, now built:

- A face that fails to load no longer shows a broken picture (`row.shared.ts`).
- No empty About box, and no role lookup on a profile without community links.
- Copy outfit: names what can't be bought, shows body sizes and the number of Limiteds, keeps how each line of the last run ended, and the confirm says what is left out and what is kept. "Copy outfit" in the menu stands after "View outfits".
- Copy outfit: "Also save as a new outfit" with a name.
- Banned friends: a card of which Roblox redraws only a part (its picture, its box) gets its name, link and picture back. A copy of our link is removed.
- Banned friends: a person Roblox refuses to tell about (400, 403, 404) is asked for once, not at every redraw. After a failure the next question comes after about a minute.
- Banned friends: a card with the grey picture under the real name is left alone. It was relabelled.
- Banned friends: in the linked cards of the Friends page the real name is a link again.
- Banned friends on Home: with "@usernames" on, "@name" was shown twice.

Assertions that changed, with the reason:

- `e2e-copyoutfit`: the ticks are in the window and the confirm repeats the ticked lines, because the kit's confirm has a fixed label. So "Buy missing (R$ 238)" is "Buy 4 for R$ 238", and "Missing on sale 4 items, R$ 238" is "Chosen to buy R$ 238" plus the count on the button.
- `e2e-copyoutfit`, words only: "✓ You own it" is an icon and "You own it"; "Limited · resale" is "Resale"; "In bundle below" is "In the bundle below"; the name of the outfit is a line under the title.
- `e2e-copyoutfit`: "Wear it now" after buying is the Wear button, which must be enabled. The progress list is the lines themselves. The pants stay unticked after a run, and are ticked again to prove "R$ 8".
- `e2e-copyoutfit`: the wear confirm no longer lists request addresses. It is avatar's window and uses plain words. The exact requests and their order are compared right after, as before.
- `e2e-copyoutfit`: the "no blue" check counts a colour as it is seen on white, because the kit's lines and hovers are a see-through navy.
- `e2e-copyoutfit`: the record of unclear payments is cleared between parts, and two more header questions are on the list of known requests.
- `e2e-reveal`: Roblox's own nodes stay and ours stand next to them, so "the label is X" now means "the only visible label is X".
- `e2e-reveal`: "a copy per tab in sessionStorage" is turned around: nothing of it may be there. Roblox's page scripts can read that storage (decision: page scripts are hostile). The copy that survives a reload is in the extension's storage, and the reload check proves it.
- `e2e-reveal`: "never asked the blocked thumbnail API" counts pictures of the banned people only. The hover card asks the same service for item pictures.
- `e2e-reveal`: `home.usernames` is off while requests are counted, because the friends row asks the same names service now. A new check has both on: every banned person is still asked for once.
- `e2e-reveal`: the mock of a card that is used again for a normal friend now writes the whole class, as React does, and its new name link is really put in. That code stood behind a `//` and never ran.
- `e2e-unblock`: "7 blocked" is "7 people". "Unblocked 2. 1 could not be unblocked" is "Unblocked 2 of 3." plus one line marked "Still blocked".
- `e2e-profile-requests`: "no live observer after settling" can't hold: the core keeps one page observer on purpose, to put our parts back. Measured instead: no request in the last 9 s, and under 50 ms of our code for 200 page changes. `__roxtraShared` is now "exactly one core in our private world of the page". The Limiteds file no longer counts in its budget of 4, which makes that one stricter.
- `e2e-profile`, `e2e-profileextras`: only helpers, the ready marker (`style[data-rx="profile/order"]`) and the mock's picture addresses changed.

### Tests

- Unit: `node --test test/profile/*.test.mjs`, 57 checks in 10 files.
- Browser, on the owner's PC only: `node build.mjs --test`, then with `RX_OUT=dist-test`: `node test/profile/{profile,copy,reveal,unblock,copyid}.browser.mjs`. Run at fe7318b: `copy` 14 of 14 and `copyid` 6 of 6 pass. `reveal` and `unblock` stopped on a fault in `mocks.mjs` (its own names replaced the ones of the check). `profile` stopped on the missing outfit gallery (see Needs). The mocks are fixed, avatar has renamed its file and fixed links to one outfit. All of it waits for a new run.
- Old scripts that cover me: `e2e-profile`, `e2e-profileextras`, `e2e-rovalraports`, `e2e-copyoutfit`, `e2e-reveal`, `e2e-unblock`, `e2e-btrextras`, `e2e-profile-requests` (reads the live site), and `unit/e2e-profile-cleanup`.

### FEATURES.md, for whoever edits it

- Missing there: the section order as a whole; links to one outfit (`#rx-outfit-<id>`), which now also work with Inventory off; banned friends' "Unavailable" cards; the second question above the Robux limit or 30 items.
- `profile.wearing` in the old settings text says "two rows". It is one row. The new settings text is right.

### Payment review, fault 7: closing Copy outfit could still buy

- Cause: the window's stop signal reached the gate's loop, but not the purchase request. `copy/run.ts` now gives it to both, so the core looks at it right before a request leaves.
- A line that was stopped is told as "Not bought", never as bought. A purchase that had already left still tells its true end; an unknown end stays open and blocked.
- `test/profile/copyrun.test.mjs` closes at every step before the purchase. It fails when the gate gets the page's signal only.
- `catalog-buying` has added its own last look at the signal, right before the request goes out (ce846d5).

### After round 11 (22f9d81)

- About read its six settings once per dialog. Each section now belongs to one setting (`pieces.ts`): a flip loads or takes away that section only. An answer that comes after its section went off is not drawn. Switching notes off saves what was being typed.
- `test/profile/pieces.test.mjs` tests that rule; `profile.browser.mjs` flips settings with the dialog open.
- Order reads no setting: the whole order stands while either of its two is on, as in 0.8.0. Nothing to watch.
- `e2e-reveal`, focus ring: a fault of ours. The colours are only put on a page by the kit, and on the Friends page nothing did, so the ring had no colour and was not drawn. `reveal`, `since` and `rolimons` now use `pageCss`.
- `e2e-reveal`, usernames: the script answered only for banned friends, so there were never more than two names. It now knows the normal friends too.
- `e2e-profile`, Outfits tab: guess, pressed while still fading in. It waits for that now.
- None of this has run in a browser yet.

### After the PC run of 3fa074d

- `profile` passes (27). `copy` stopped at its second window: guess, "Copy outfit" was pressed while it still faded in, and such a press does not count. It waits for the button now.
- An unclear payment of one part stayed in the record and blocked the same item two parts later. Each part starts with an empty record now.
- In `mocks.mjs` a failed check no longer ends a script, and `part` lets the rest run after a stop. One step may take 15 s. Not run yet.

### After the PC run of a5561b1

- `profile` and `e2e-profile-requests` pass. The other five stopped on faults of the scripts, not of the pages. The fixes are not run yet.
- `e2e-profileextras`: read the pill while it still faded in. `e2e-unblock`: counted two rows that were still fading out.
- `e2e-unblock`, no confirm after a press: guess, the press came in the first moment a button woke up, when it is under half visible and the kit ignores it. If it stops again, the line now says what was on screen.
- `e2e-profile`: Game completion now sits in one place with Limiteds and loads at the end of the page, so the script scrolls there first. The private inventory was read before its content had loaded.
- `e2e-reveal`: the settings tab of a new install took over the blank tab. All five scripts wait for it now.
- `e2e-copyoutfit`: the "save as new outfit" box counts as a button, and the wearer's name is asked for and answered.
- Each script runs in parts now (`parts` in `test/fixtures/profile.mjs`): one that stops is one FAIL, and the rest still runs.

### Not checked

- Phase 3 was written without a build, a type check or a browser (the owner's rule for Cloud). The types of the last edits in `copy/panel.ts` and `reveal/reveal.ts` were only read through.
- Not sure: `e2e-profile` "section order" expects `#rx-gc`, which trades-money puts at the end of the page. I could not see if it is there in time.
- The limit of 50 ms in `e2e-profile-requests` is a guess, never measured.
- Of the 12 tests planned in section 7, number 12 (off means never loaded) has no unit test. `profile.browser.mjs`, `reveal.browser.mjs` and `unblock.browser.mjs` look at it, so it is unproven until they run. The note's box that stays open after a failed save is tested only down to the store.
- No live Roblox page, and no real purchase, unblock or avatar change. Guess: Roblox's markup is still the one captured on 2026-12-16.
- Rolimon's line has no browser check of mine: the worker asks for it, and the mocks answer pages only.
- Nobody else reviewed this code.

### The 15 features RoValra has too (PR #34)

The code was written new in December 2026, from descriptions only: `../CLEANROOM.md`.

**Built: all 15.** Reference: `docs/rovalra-wave2-{prof,avcr,trade}.md` on `claude/rovalra-wave2`. Only tried on stand-in pages.

| Setting | Where | Files |
|---|---|---|
| `profile.avatar3d`, `profile.avatarDownload`, `profile.passes`, `profile.hiddenGames` | "Explore", one pill with a menu beside the friend counts. One of the four on: the pill is that one | `explore/` |
| `profile.links` (PR #37) | the same menu: Inventory and Favorites with the windows, then under a line Rolimons and Copy ID. With it on, the pill is always "Explore" | `explore/links.ts` |
| `profile.sendTrade` | the pill "Trade", a link | `trade.feature.ts` |
| `profile.status`, `profile.statusEdit` | a bubble right under the bio | `status/`, `statusText.ts` |
| `profile.statusHome` | a line in the hover card (home-friends' `peek/card.ts`); a bubble of its own only while `peek.enabled` is off | `status/statusHome.feature.ts` |
| `profile.groupFilters` | "Sort" on the heading's own line | `groupSort.feature.ts` |
| `profile.friendedFrom` | a line on friend cards, a section in About | `origin.feature.ts`, `about.feature.ts` |
| `profile.ageChecked` | the "Verified age" row of About | `about.feature.ts` |
| `profile.playtime` | end of your own profile, order 8 | `playtime.feature.ts`, `playtimeCard.ts` |
| `profile.avatarCard`, `profile.usernameColor` | header | `avatarCard.feature.ts`, `nameColor.feature.ts` |
| `inventory.bulkBadges` | title row of your own Badges page | `badges/` |

**Shared places.** Pills beside the friend counts: `headerPill(ctx, el, order)` in `public.ts`; 1 friends since, 2 Trade, 3 Send Robux (trades-money), 4 Explore, whoever loads first. Under the bio: status, then social links. Inventory title row: trades-money's `titleButton`. Friend cards: home-friends' `putLast`, after the user's own categories.

**Different from the reference, on purpose**
- Quick links: PR #37 had four more buttons under the header. Here they are in Explore. Copy ID is the right-click menu's own copy. "Inventory" and "Favorites" open trades-money's inventory window (`openInventory`), also while `inventory.panel` is off; its links open in a new tab, the profile stays. The window starts at accessories: most players have no Limiteds.
- Status: only the first `s:` line changes, in its place, byte for byte. The reference moved it to the end, cut spaces and removed every line that starts with `s:`. The text is read from the signed-in account's own address, shown whole, and read again after the yes; a change in between stops the write.
- Status: no question to the text filter of game updates. It sent the whole About text to an address made for something else. Roblox filters the text itself; the bubble shows what Roblox kept.
- Hidden experiences: when Roblox did not send all public ones, ROXTRA says it can't compare. The reference then called public ones hidden.
- Badges: the question names each one; the run ends at the first answer that does not come and reads the list again. No saved record of a run: removing a badge that is gone already does nothing.
- "No age check found" is never said: the item can be removed. A friend's age band replaces "Age checked".
- Pictures: the largest size, no size list.

**Private parts:** `friends`: status messages and "Friended from"; `roxtra`: your playtime.

**Only real Roblox can tell:** the class of the header avatar (the outline), whether a Communities row holds all tiles at once (the grid shows those that are there), the two age check items, the answers of `can-trade-with`, `places/inventory` and `game-passes`, whether Roblox lets you buy a pass from its page, and the limit and filter answers of the About text.

**Tests:** `node --test test/profile/{status,badges,plus}.test.mjs`; in a browser `test/profile/{plus,own,badges,rows,worth}.browser.mjs`, with the neighbours at their defaults (`SHOTS=folder` takes pictures).
