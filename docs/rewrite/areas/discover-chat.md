# Discover, chat, search and notifications (`discover-chat`)

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Spec for the rewrite. Old code read at `8921a19`. All 19 source files and 13 tests of this area were read in full, plus `bookmarkMove.ts` and the settings search, which the plan's newer decisions moved. Decision numbers below are PLAN's.

How sure each statement is:
- **[ran]** shown by running the old code in Node against fake storage and a mocked Roblox
- **[read]** seen in the code, not run
- **Guess** not proven

Nothing here was checked on live Roblox. The browser scripts were not run (Cloud rule). Line numbers point at the old files.

## 0. Problems with the brief

1. **`chat.readAll` breaks a PLAN rule.** PLAN says account actions are off by default and wait for a confirm click. This setting is on by default and acts on the first click. PLAN also locks defaults. Plan: keep it on and keep one click (it is what FEATURES.md promises). The owner has to pick if they want a confirm.
2. **One listed file is not this area's.** `msgLimit.ts` is the worker's message guard. It belongs in core's message router. Section 5 has the fallback.
   `owners.json` still lists `bookmarkMove.ts` and its test under home-friends, but decision 12 gives the move to this area. This spec builds it here.
3. **Charts has two UIs for one job.** The tile overlay (catalog-buying) and the small + / X on chart cards do the same. The old code builds both and hides one with CSS (`tileHover.ts:37-39`). New: build the small ones only when the overlay's matching button is off.
4. **"Tests are the proof" has a gap.** 115 lines of the Discover logic (events and calendar files, `shared/discover.ts:436-550`) have tests but no caller. The feature was cut. Dropped with its tests.

## 1. Features

20 settings, 25 features. Pages allow a language prefix (`/de/...`).

### Discover: `/charts`, `/discover`
| # | Feature | Setting | Default | Also runs on |
|---|---|---|---|---|
| 1 | Playlists window: create, rename, delete, reorder, notes, import, export | `discover.playlists` | on | opened from the game page and tile overlay |
| 2 | Add-to-playlist popover with ticks and "New playlist" | `discover.playlists` | on | game page, tiles |
| 3 | Built-in Bookmarks list, first, cannot be renamed or deleted | `discover.playlists` | on | everywhere playlists show |
| 4 | Sort cards: Roblox order, players, rating, name; both directions | `discover.chartTools` | on | |
| 5 | Filter cards: name, minimum players, minimum rating; status line | `discover.chartTools` | on | |
| 6 | Hide a game with X; Hidden list with Unhide and Unhide all | `discover.hide` | on | tile overlay writes the same list |
| 7 | Block list by keyword and creator | `discover.hide` | on | Catalog and Search read it (catalog-buying) |
| 8 | Exact like ratio in the rating tooltip, label corrected | `discover.likeRatio` | on | |

### Search: every page with Roblox's top bar
| # | Feature | Setting | Default |
|---|---|---|---|
| 9 | Suggestions: friends, people, experiences, communities, items; arrow keys and Enter | `search.navSuggest` | on |
| 10 | Exact username first, banned accounts with a tag and rebuilt picture | `search.navSuggest` | on |
| 11 | "Open in Power Search" as the last row | `search.navPower` (needs 9 and `search.enabled`) | on |

### Chat and messages
| # | Feature | Setting | Default | Page |
|---|---|---|---|---|
| 12 | "Mark all as read" in the chat header | `chat.readAll` | on | every page, signed in |
| 13 | Hide chat unread badges | `chat.noBadges` | off | every page, signed in |
| 14 | Clean messages view: Inbox, Sent, News, Archive, reading pane; reading never marks read | `messages.view` | on | `/my/messages` |
| 15 | Mark read, mark unread, archive, move to inbox, each with a confirm | `messages.actions` | off | `/my/messages` |

### Notifications: background worker
| # | Feature | Setting | Default |
|---|---|---|---|
| 16 | Friend starts a game | `notify.friends` | off |
| 17 | Also watch pinned friends | `notify.friendsPinned` | on |
| 18 | Also announce coming online (`game` or `both`) | `notify.friendEvents` | `game` |
| 19 | "Last seen" and friend log, written during the same presence check | `notify.friends` | off |
| 20 | Trades: new, completed, declined by the other side (expired ones stay silent) | `notify.trades` | off |
| 21 | New inbox message | `notify.messages` | off |
| 22 | Watched items: price drop, back on sale, new lowest resale, target price | `notify.items` | off |
| 23 | "Watch" row on `/catalog/<id>` and `/bundles/<id>` | `notify.items` | off |
| 24 | New releases from up to 10 creators | `notify.newReleases` (needs `notify.items`) | on |
| 25 | Quiet hours: no pop-up, the log still records | `notify.quiet`, `notify.quietFrom`, `notify.quietTo` | off, 22, 8 |

### Compared with FEATURES.md and rovalra-parity.md
- In FEATURES.md but not this area: Roulette and Simple Charts, Quick Play (servers); tile hover buttons, Power Search (catalog-buying); paid price; banned people on `/search/users` (communities); Activity page (settings-ui); last-seen text on the Friends page (home-friends).
- In the code but not named in FEATURES.md: playlist notes, import and export; trade "declined"; target price; min-rating filter.
- FEATURES.md calls chat "one click". The setting's own text matches that.
- Parity rows marked done and covered here: `gameBookmarksEnabled`, `quickSearchEnabled`, `browserNotificationsEnabled`.
- Parity row still **missing**: `friendsNavbarButtonEnabled` / `messagesNavbarButtonEnabled` (top-bar shortcuts, line 228). Not planned: it is new scope and needs the owner's yes.

## 2. Data

### Storage: shapes stay exactly as they are
`@id` means one key per Roblox account. All in `chrome.storage.local`.

| Key | Shape | Limits |
|---|---|---|
| `roxtra.hiddenGames@id` | `{version:1, items:{[universeId]:{universeId,name,at}}, keywords:string[], creators:{id\|null, type:"User"\|"Group"\|null, name}[]}` | 2000 games, 100 keywords of 2-40 characters, 100 creators |
| `roxtra.playlists@id` | `{version:1, lists:{id,name,createdAt,items:{universeId,rootPlaceId,name,note,addedAt}[]}[], bookmarksMigrated?:true}` | 50 lists, 200 games, name 60, note 300; list `bookmarks`: 2000 |
| `rx.nt.pres@id` | `{[userId]:{t,k}}` | watched friends |
| `rx.nt.lastSeen@id` | `{[userId]:ms}` | 200 |
| `rx.nt.log@id` | `[{t,id,n,u,k,g,rp}]` | 500 rows, 30 days |
| `rx.nt.seen@id`, `.seen.t@id`, `.seen.i@id`, `.seen.r@id` | `{[eventKey]:ms}` | 400 |
| `rx.nt.friends@id` | `number[]` | 50 watched in total |
| `rx.nt.trades@id` | `{ready,inCount,outCount,pending:[{id,dir,name}],wake}` | 100 pending |
| `rx.nt.items@id` | `[{id,type,name,target,added}]` | 20 |
| `rx.nt.isnap@id` | `{"Asset:1":{price,resale,onSale}}` | watched items |
| `rx.nt.creators@id` | `[{id,type,name,added}]` | 10 |
| `rx.nt.csnap@id` | `{"User:7":["a3","b20"]}` | 100 ids per creator |
| `rx.nt.alerts@id` | `[{t,id,type,name,message}]` | 100 |
| `rx.nt.msg@id` | `{ready,count,seen,wake}` | 200 |
| `rx.nt.names` | `{[userId]:name info}` | 300, all accounts |
| `rx.nt.meta` | `{lastTrades,lastItems,lastMsgs,backoffUntil,backoffStep,status,statusAt}` | all accounts |

- Read only, owned by others: `roxtra.friends.pins@id`, `rx.us.last`, `rx.us.users`, migration marks.
- Old keys without `@id` move to the signed-in account once: groups `dc` (hidden, playlists) and `nt`. `roxtra.gameBookmarks` moves into the Bookmarks list once; this area owns that move (decision 12).
- `roxtra.eventReminders`: no feature reads it. Leave the stored value alone. Do not delete it.
- Page storage: `sessionStorage rx.nsd.friends.v2 {u,t,f}` for 30 minutes; `localStorage rx.msg.folded` `"1"` or `"0"`.
- Export file: `{app:"roxtra",kind:"playlists",version:1,exportedAt,lists}` as `roxtra-playlists.json`. Unchanged.
- Per-step backoff (section 5) needs new fields in `rx.nt.meta`. They are added as optional; old fields keep their meaning.

### Messages to the worker
| Message | Use | Limit |
|---|---|---|
| `rx-changed {keys}` | wakes the worker after a settings, item or creator change | none |
| `rx-devforum-search {q}` | DevForum search for Power Search | none today, see problem 21 |
| `rx-open-tabs`, `rx-open-playtime` | guarded by `msgLimit` | 3, then one per 5 s |
| `rx-open-page` | guarded by `msgLimit` | 5, then one per 2 s |
| `rx-rolimons-player` | guarded by `msgLimit` | 20, then one per 1.5 s |

Notification ids are `rxn:<kind>:<a>:<b>:<now>`. The click target is built from the id, never from Roblox text. Alarms: `rx-notify` every 5 minutes, and the shared 1-minute `rx-playtime`.

### Roblox endpoints
| Endpoint | Limit used | Quirk |
|---|---|---|
| `games/v1/games/votes?universeIds=` | 100 ids, cache 10 min | Roblox floors the like percent |
| `games/v1/games?universeIds=` | 50 ids | gives creators for the block list |
| `thumbnails/v1/games/icons`, headshots, assets, bundles, groups | 100 ids | may answer `Pending` or `Blocked` |
| `apis/search-api/omni-search` (`user`, `game`) | paced per source | |
| `groups/v1/groups/search` | 10 rows | |
| `catalog/v1/search/items/details` | about 12 a minute | not asked for under 3 letters |
| `users/v1/usernames/users` POST | cache 5 min | finds banned accounts, has no `isBanned` |
| `users/v1/users/<id>` | | has `isBanned` |
| `friends/v1/users/<me>/friends` | once per tab | names are EMPTY since 2026-12-18; ask `users/v1/users`, 100 ids each |
| `platform-chat-api/v1/get-conversation-metadata` | | unread total |
| `platform-chat-api/v1/get-user-conversations` | 20 a page, 15 pages | empty cursor means last page |
| `platform-chat-api/v1/mark-conversations` POST | 20 ids, 300 ms apart | |
| `privatemessages/v1/messages` | 20 a page | page number starts at 0 |
| `privatemessages/v1/announcements` | | News tab, no paging |
| `privatemessages/v1/messages/mark-read`, `mark-unread`, `archive`, `unarchive` POST | 20 ids | 200 with `failedMessages` is a partial failure |
| `privatemessages/v1/messages/unread/count` | every 5 min | |
| `trades/v1/trades/Inbound/count` | every 5 min | `Outbound/count` answers 400 |
| `trades/v1/trades/Inbound`, `Outbound` | `limit=25` | |
| `trades/v1/trades/<id>` | 5 per wake | |
| `catalog/v1/catalog/items/details` POST | every 10 min, one call | needs the CSRF token |
| `presence/v1/presence/users` POST | once a minute, me plus 50 | shared with playtime |
| `devforum.roblox.com/search.json`, `categories.json` | no cookies | worker only |

Wait after errors: 2, 4, 8, 16, 30 minutes, or `retry-after` when longer. Logged out: 10 minutes.

### Card markup, both must work
- Logged out: `li.game-card > .game-card-container > a.game-card-link#<universeId>` inside a flex `ul.game-cards`. 477 cards in 5 lists on 2026-12-17.
- Signed in: `div#collection-carousel-item` (the id repeats) `> .sdui-game-tile > a.sdui-game-tile-primary[href*=universeId]`. 494 items on 2026-12-15.
- `/discover` redirects to `/charts` when logged out. Header: `.games-list-header`.

### Old bookmarks: `roxtra.gameBookmarks@id`
The old Bookmark button's data. It is moved once into the `bookmarks` list and marked with `bookmarksMigrated`. The old key goes only after a read-back shows every game in the new list.

## 3. Rules and edge cases

Test names are short: `u:` is `test/unit/<name>.test.mjs`, `e:` is `test/e2e-<name>.mjs`.

### Discover
| Rule | Proof |
|---|---|
| Both card markups; every tile with the repeated id is found | e:discover-sdui |
| Universe id: link id, else query; a bad id is refused | u:discover, e:discover-sdui |
| A tile React reuses for another game loses its old votes, buttons and hide state | e:discover-sdui |
| The X reads the link at click time, not at draw time | e:discover-sdui |
| CSS `order` only on flex and grid rows; other rows stay and the status line says so | e:discover-sdui |
| Sorting stays inside its carousel and never loses a card; "Roblox order" restores | e:discover, e:discover-sdui |
| Like percent rounds down; no votes means unknown | u:discover |
| Votes in batches of 100; only cards near the screen are drawn on | e:discover |
| Hidden stays after reload; hiding twice keeps the first date | e:discover, u:discover |
| Keywords match inside the name, lower case; a creator must be a Roblox link or plain name | e:discover, u:discover |
| Bookmarks move: nothing lost, nothing doubled, 250 bookmarks survive the 200 cap | u:discover |
| Bookmarks move: two tabs at once lose nothing; no old key means nothing is written; a marked list is never merged again | u:bookmarkmove |
| Import merges by list name, adds only new games, the existing note wins | u:discover |
| Garbage in storage is cleaned, never thrown on | u:discover |
| Accounts do not see each other's lists | e:discover-sdui |
| Two changes at the same moment | untested, **broken**, problem 1 |
| Import past the limits | untested, **silent loss**, problem 2 |
| "Unhide all" | untested, problem 3 |

### Search
| Rule | Proof |
|---|---|
| Nothing loads before the search box gets focus | e:navsuggest |
| Friends first; no person appears twice | e:navsuggest, u:navsuggest |
| Friend match: word start, or anywhere from 3 letters; `@` ignored | u:navsuggest |
| A newer search aborts the older one; no request per key press | e:navsuggest |
| Arrow keys go through our rows, then Roblox's; Enter without a pick is Roblox's search | e:navsuggest |
| Roblox's own rows stay visible below ours | e:navsuggest |
| Banned: tag, link to the banned page, picture under its own cache key | e:navsuggest |
| Partial friend names are used but not saved | untested |
| A pasted id is left to Roblox's search | untested |
| Keys are ignored while an input method is composing | untested |
| 429 pauses only that source | untested |

### Chat and messages
| Rule | Proof |
|---|---|
| Stops paging once all unread chats are found; a repeating cursor stops | u:chatread |
| At most 20 ids per call, no duplicates | u:chatread |
| Only real clicks act; a click on the button does not fold the chat bar | untested (no browser script for chat) |
| The write is refused when the signed-in account changed | untested |
| Reading a message sends nothing | e:messages |
| Actions need the setting and a confirm; Cancel sends nothing; script clicks do nothing | e:messages |
| Mark read asks only for unread rows; Archive sends exactly the ticked ids | e:messages |
| Partial failure counts only what Roblox took; stops after a failed batch | u:messages (answer reading); the stop is untested |
| Message HTML becomes plain text; tags never survive | u:messages |
| Fold state is remembered; the option works live | e:messages |

### Notifications
| Rule | Proof |
|---|---|
| All off: no alarm, no request | u:notify-bg, e:notify |
| The first look is a silent baseline, also after off and on | u:notify-bg, u:notify, u:msgnotify |
| Friends ride on the playtime request; at most me plus 50 | u:notify-bg, e:notify |
| The baseline is saved before the pop-up: a crash drops an event, never repeats it | u:notify-bg |
| The same event inside its window shows once; memory is capped; clock changes are survived | u:notify |
| Quiet hours wrap midnight; same start and end means never | u:notify |
| My own sent trades are not "new"; my own decline is silent | u:notify-bg |
| Trade detail 401 or 429 retries later | u:notify-bg |
| Trade detail 500 | untested, **loses the result**, problem 5 |
| More than 25 pending trades | untested, **false alert**, problem 4 |
| Item missing from the answer keeps the old snapshot | u:notify |
| A bad notification id opens nothing | u:notify-bg |
| Accounts are separate; logged out shows no Watch row; the 21st item is refused | e:notify |
| Trade system messages are skipped while trade alerts are on | u:msgnotify |
| Worker messages that open tabs are limited per tab | u:msglimit |
| One bad value rejects a whole settings write | u:msglimit |
| Streamer mode | untested, **not handled**, problem 7 |
| Log deleted during a check | untested, problem 15 |

### DevForum
Query check, result trimming, category names, no cookies, own sender only: no test in this area. Power Search's scripts may cover them; that belongs to catalog-buying.

## 4. Known problems in the old code

### Data loss and wrong behaviour
1. **Quick edits overwrite each other. [ran]** `discoverUi.ts:67-71` reads, changes and writes with no lock. Two hides at the same moment kept one: stored 1 and 3, lost 2. The same pattern is in the playlist import (`:229-230`) and the Watch list (`watch.ts:38-79`). Two tabs do it too [read].
2. **Import drops data without a word. [ran]** 60 lists became 50 and a list of 250 games became 200. The message only counts what was added (`shared/discover.ts:421,427`; `discoverUi.ts:234`).
3. **"Unhide all" has no confirm and no undo. [read]** One click clears up to 2000 games (`content/discover.ts:363`).
4. **False "New trade". [ran]** The list holds 25 (`background/notify.ts:112`). With 26 waiting, closing the newest one announced the oldest as new.
5. **A trade result is lost for good. [ran]** One 500 on the detail call (`:124`) and "Trade completed" never came, also after the server was fine again.
6. **False "New release". [ran, with a mocked answer]** The search is newest-updated first and 30 ids are known at first. An old item that moved up was announced (`shared/notify.ts:431-433,462`).
7. **Streamer mode does not cover pop-ups or messages. [ran for pop-ups]** `background/notify.ts:54-65` checks only quiet hours, so a trade pop-up with the name showed while streaming. The streamer list (`streamer.ts`) has no entry for our messages view or search suggestions, which show friends and private text [read].
8. **One failing check blocks the others. [ran]** With trades answering 500, messages were never asked, their turn was used up, and everything waited (`:252-272`).
9. **Messages view throws you around. [read]** Every click and tick rebuilds it all (`content/messages.ts:80-130`), so the list jumps up and focus is lost. Rows cannot be opened with the keyboard (`:111`). After a tab change the old rows stay under the new tab until loading ends.
10. **Message writes do not check the account. [read]** They lack the "same account" guard that chat has (`content/messages.ts:161`, `chatRead.ts:95`).
11. **The X does nothing when logged out. [read]** The error is swallowed (`content/discover.ts:187`). Unhide has no error handling at all (`:358,363`).
12. **Chat can claim too much or too little. [read]** Past 300 chats it still says done. After a late failure it says "Could not mark" though earlier ones were marked. Turning the setting on needs a reload (`coreidle.ts:10`).
13. **Turning Discover or suggestions off needs a reload. [read]** `content/discover.ts:370-388`, `navSuggest.ts` `attach`.
14. **Missing suggestion pictures never retry. [read]** Ids are marked asked before the answer (`navSuggest.ts:191-192`). Only banned pictures try again.

15. **"Delete all" on the friend log can come back. [read]** A check reads the log, waits for names, then writes the old log plus new rows (`background/notify.ts:80,91-96`). Found by settings-ui.
16. **Saved lists that cannot be understood are replaced. [read]** The cleaner turns an unknown shape into an empty list, and the next change saves that (`shared/discover.ts:264-267,140-142`). Breaks decision 16.
17. **Import has no size limit. [read]** Any file is read and parsed on the page (`discoverUi.ts:222-230`). Breaks decision 8.

### Slow paths
18. **Every scroll and click scans all cards. [read]** `content/discover.ts:126-134,380-381`: up to about 490 cards, at most every 350 ms. Plus one observer registration per card and timed scans at 1.5 s and 4 s.
19. **The creator block list asks for every card on the page**, not only those near the screen (`:122`). [read]
20. **The playlists window redraws every row on each change [read]**, up to 2000, and asks for all icons again (`discoverUi.ts:238-275`). It uses the browser's `prompt` and `confirm`. A window replaced by a new one leaves its key listener behind.
21. **DevForum: the first search waits up to 8 s for category names** (`devforumRoute.ts:21,27`), and the message has no rate limit. [read]
22. **Friend checks write every minute even when nothing changed** (`background/notify.ts:84`). Each write wakes every open Roblox tab. [read]
23. **Suggestions rebuild all rows on each answer [read]**, up to 6 requests per pause, outside the shared request layer (`navSuggest.ts`, `get`). The friends list loads on focus even if nothing is typed.
24. **The Charts bundle is 81,701 bytes [ran]**, plus core. This area's own code is about 36,400 of that.

### Dead or double
25. Events and calendar files, `placeIdFromHref`, `playlistsWith`, `hiddenIds`, the reminders key: no caller. `outCount` in the trade state is never used.
26. HTML entity decoding exists twice (`messages.ts`, `msgnotify.ts`). `parseCreatorInput` and `creatorKey` exist twice (`discover.ts`, `notify.ts`).
27. The trade setting's text says lists are read only when a count changed. The sent list is read on every wake (`background/notify.ts:117`).

## 5. New design

### Files, in `src/features/discover-chat/`
| File | Job | Loads |
|---|---|---|
| `index.ts` | registers pages, settings and triggers; no logic | with core |
| `public.ts` | the only door for other areas (decision 1): see below | types and small lazy calls, nothing runs on import |
| `charts/cards.ts` | reads both card markups; the only place with those selectors | Charts, when 4-8 has one on |
| `charts/view.ts` | bar, sort, filter, hide, votes | same |
| `charts/rules.ts` | pure: sort, filter, like ratio, block rules | same |
| `lists/model.ts` | pure: playlist and hidden-list changes, cleaning, import, export | with the first list window or write |
| `lists/store.ts` | read and change through core's locked update | same |
| `lists/bookmarks.ts` | reads the old bookmark format and moves it once | only while the old key exists |
| `lists/add.ts` | add-to-playlist popover, used by the overlay and game page | first press |
| `lists/playlists.ts` | playlists window | first press |
| `lists/hidden.ts` | Hidden popover and block list window | first press |
| `search/panel.ts` | box, keys, drawing | first focus of the search box |
| `search/sources.ts` | friends, exact name, the four searches | first typed letter |
| `search/rank.ts` | pure: match, order, no doubles | with the panel |
| `chat/read-all.ts` | header button and marking | signed in, chat present, setting on |
| `chat/model.ts` | pure: paging and batches; also used by MCP | with its caller |
| `messages/view.ts` | the messages view | `/my/messages`, setting on |
| `messages/model.ts` | pure: routes, parsing, actions, one HTML-to-text; also used by MCP | with its caller |
| `notify/tick.ts` | alarm, order of steps, wait per step | worker, when the alarm fires |
| `notify/friends.ts`, `trades.ts`, `items.ts`, `inbox.ts` | one step each | worker, only when its setting is on |
| `notify/model.ts` | pure: differences, repeats, quiet hours, click targets | worker |
| `notify/watch.ts` | Watch row | item and bundle pages, setting on |

Badge hiding (13) is one CSS rule. It needs no code file.

`public.ts` offers: open the add-to-playlist popover, open the block list, read and change the hidden list, read playlists, attach the suggestions to the search box, find a username (banned ones too), DevForum search, change the watch list and creators, and the message and chat readers MCP uses.

"Only when on" in the worker: core's worker parts (`import("./notify/tick")`), so nobody without notifications loads the checks.

### Fixes for the wrong behaviour
- **Lists (1, 15):** every change is a function given to core's locked update. No feature writes a list it read earlier. The friend log waits for names first, then adds its rows.
- **Unreadable data (16):** a missing key means empty. A key that is there but not understood is kept, shown as an error, and never written over.
- **Import (2):** count what does not fit before writing. Show it and ask: import what fits, or cancel. Never cut existing data. Files over 5 MB are refused; parsing runs off the page's main thread with a time limit (decision 8).
- **Full lists:** a full list refuses with a clear message and drops nothing (decision 21). This covers playlists, hidden games, keywords, creators and watched items.
- **Unhide all (3):** a toast with Undo that puts the exact old list back, merged with anything hidden since.
- **Trades (4, 5):** remember whether the list was cut off. A trade missing from a cut-off list is not "gone"; a trade older than the newest known one is not "new". Any detail error keeps the trade for the next wake, at most 6 tries. Guess: trade ids rise over time. If the live check says no, use the row's `created` date.
- **Releases (6):** announce only when `itemCreatedUtc` is newer than the day the creator was added. Guess: this search returns that field; the inventory code reads it from a similar answer. Without it, compare with the highest known id of the same type.
- **Streamer mode (7):** while streamer mode hides friends, chat or trades, the matching pop-up still comes but says only "Friend activity", "New message" or "Trade update". No name, game or text. This is what the `look` spec asks for. If the setting cannot be read, no names. "Recording" does not hide trades, but trade pop-ups name a person, so there the friends part counts too. The messages view and friend rows are marked private.
- **Steps (8):** each step has its own turn and its own wait. 401 pauses all of them. 429 pauses that host only.
- **Account check (10):** every write names the account it was shown for. A timeout says "may have worked, refresh to check" (decision 11). Leaving the view cancels its reads (decision 9).
- **Chat (12):** one run at a time, the list is fixed at the start, and a Stop button is checked before every request (decision 20). It says "40 of 60 marked" when it stops early, and "Newest 300 checked" at the page limit.

### How it gets at least twice as light
| Part | Old bytes [ran] | Target | How |
|---|---|---|---|
| Charts, this area's own code | about 36,400 | 12,000 at start | windows load on first press (about 60% of the code) |
| Search | 34,319 | 14,000 | shared core, sources load on the first letter |
| Messages | 28,836 | 13,000 | shared core and kit |
| Watch row | 20,318 | 4,000 | shared core and kit |
| Chat | 15,688 | 4,500 | shared core |
| `page-misc` loader | 525 | 0 | core's registry |

Targets are budgets, not measurements. Shared core and kit code is not in them; it loads once.

Main-thread time, biggest win first:
1. **Charts stops scanning on scroll and click.** Core's page observer hands over only added and changed cards. Work goes from every card per scroll to only new cards.
2. **Card buttons exist only near the screen, and only when the tile overlay is off.**
3. **Playlists window draws only visible rows.** A move changes one row. Icons are asked per visible row and kept.
4. **Search keeps rows by key** and changes only what differs.
5. **Worker writes only real changes**, so open tabs are not woken every minute.

The old main-thread time was not measured here. Before phase 2 ends it needs one run on the owner's PC: `/charts` mock, 500 cards, 10 s of scrolling, old against new.

### What each piece looks like and how it moves
All motion comes from the kit. All colours are kit tokens.

- **Charts bar:** one row under the Charts title: Sort, direction, search field, "Filters", then Playlists and Hidden at the right with counts. Minimum players and rating sit in the Filters popover; a dot shows when one is set. Its height is reserved before the cards show. Counts roll.
- **Sorting and filtering:** visible cards glide to their new place; cards off screen just move. Filtered cards fade out first, then the row closes.
- **Hiding a card:** the card shrinks away, the row closes, and a toast offers Undo for 5 s.
- **Add to playlist:** a popover from the pressed button. Ticks save at once and flip back on failure. "New playlist" opens as a field in the same place.
- **Playlists window:** lists on the left, games on the right. Each row: picture, name, note, a grip, and a "..." menu with Move up, Move down, Remove. Drag with the mouse, or Space and arrows. Remove and delete list both offer Undo. New playlist is the one filled button. Import and Export sit in the window's menu.
- **Block list:** two tabs, Keywords and Creators: one field, then removable chips that enter and leave.
- **Hidden list:** a searchable list with Unhide per row. Unhide all is in the menu, with Undo.
- **Suggestions:** the same place as today, above Roblox's own rows. Grey rows of the right height wait for each section, so nothing jumps. The picked row's highlight slides.
- **Chat button:** a quiet button in the chat header. The label changes to progress and result, then back. It keeps its width.
- **Messages:** tabs on top, list left, reading pane right; one column on narrow windows. A row is a button. Opening one changes only the pane, so scroll and focus stay. Ticking shows an action bar with the number ticked. Archived rows leave the list. No "ROXTRA VIEW" tag.
- **Watch row:** a toggle "Watch this item". When on, a target price field opens under it and saves on Enter or leaving the field.

### Security
- Playlists, hidden games and watch lists are local. A page script could press a light-DOM button, so all controls go through the kit's real-press check.
- Message actions and chat marking also need: setting on, real press, account unchanged. Message actions add the kit's confirm.
- Notification text is plain text. Click targets are built from checked numbers.
- `rx-devforum-search` accepts this extension only, one host, checked query. New: a rate limit.
- Every write ends as done, refused or unknown (decision 24).
- Source lines for logic from RoGold and others stay in the new files and in CREDITS.md (decision 23).
- No new manifest permission.

### Where every old file goes
| Old file | Fate |
|---|---|
| `src/content/discover.ts` | rebuilt as `charts/*` |
| `src/shared/discover.ts` | rebuilt as `charts/rules.ts` and `lists/model.ts`; events and calendar code dropped (no caller) |
| `src/shared/discoverUi.ts` | rebuilt as `lists/*`; popover, window, toast dropped for the kit's |
| `src/content/navSuggest.ts` | rebuilt as `search/panel.ts` and `search/sources.ts` |
| `src/shared/navSuggest.ts` | rebuilt as `search/rank.ts`; the banned-user parsing is also used by communities, see needs |
| `src/content/chatRead.ts` | rebuilt as `chat/read-all.ts` |
| `src/shared/chatread.ts` | rebuilt as `chat/model.ts` |
| `src/content/messages.ts` | rebuilt as `messages/view.ts` |
| `src/shared/messages.ts` | rebuilt as `messages/model.ts` |
| `src/shared/msgnotify.ts` | merged into `notify/inbox.ts` and `messages/model.ts` |
| `src/background/notify.ts` | split into `notify/tick.ts` and the four steps |
| `src/shared/notify.ts` | rebuilt as `notify/model.ts` |
| `src/content/watch.ts` | rebuilt as `notify/watch.ts` |
| `src/content/pages/discover.ts` | dropped: core's registry |
| `src/content/pages/misc.ts` | dropped: core's registry (it also loads the private-server page: servers) |
| `src/background/msgLimit.ts` | core's message router; if core says no: `notify/limit.ts` here |
| `src/shared/devforum.ts`, `src/background/devforumRoute.ts` | merged into `search/devforum.ts` (worker); Power Search calls it through `public.ts` |
| `src/shared/bookmarkMove.ts`, `normalizeBookmarks` from `gameextras.ts` | rebuilt as `lists/bookmarks.ts` (decision 12) |
| `src/assets/empty-search.svg` | dropped: generated by `scripts/icons.mjs` from `icons.ts`, no code loads the file; the kit's empty state replaces it |
| 5 browser scripts, 8 unit tests | section 7 |

No longer in this area: `src/shared/optionsearch.ts` and its test (settings-ui, decision 3).

## 6. Needs

### From core
1. **Locked change per account** (decision 2): in order across tabs and the worker, and over two keys at once for the bookmark move. Without it problem 1 stays.
2. **Feature registry:** page match (with language prefix), setting on, signed in, and "first focus / first press" triggers. Live on and off, with cleanup.
3. **Page observer:** added, removed and changed elements for a selector, including a changed link on a reused card; "near the screen" for a set of elements.
4. **Requests:** abort, expected account, private (no shared cache), no-retry, pacing per source, and `retry-after` in the error.
5. **Id batching:** votes 100, games 50, thumbnails 100 with a retry for `Pending`, user names 100.
6. **Worker:** one alarm helper, checked message router with limits per sender, streamer state, account id, "who was signed in last".
7. **Settings:** read, watch, and the parent rule (`notify.newReleases` needs `notify.items`).
8. **Migration** of old keys without `@id`, before the first read.

### From ui (checked against `src/ui/api.ts` at `b1caaf6`)
Used as they are: `Mount`, `Button`, `IconButton`, `Toggle`, `Checkbox`, `Select`, `TextField`, `SearchField`, `Tabs`, `OpenMenu`, `OpenPopover`, `OpenDialog`, `Confirm`, `Toast`, `List`, `Sortable`, `Skeleton`, `EmptyState`, `Badge`, `RollingNumber`, `Private`, `Reorder`, `Collapse`, `Swap`, `Exit`, `Enter`.

Missing or unclear:
1. **Suggestion list** for a field that is not the kit's: roles, active row, sections, keys handed back at the end.
2. **`Sortable` together with `List`:** Bookmarks can hold 2000 rows and only visible ones exist.
3. **`Reorder` on Roblox's own cards:** it must skip off-screen cards and cope with rows that move by CSS `order`.
4. **Light buttons for many cards:** one `mount()` per card means up to 40 shadow roots near the screen. A shared style for one small light-DOM button would do.
5. **Removable chip.**

### From other areas
- catalog-buying: says which tile overlay buttons are on; Power Search's query reader, result reading and "open with text".
- items: the item block row for Watch.
- servers: the once-a-minute presence check with a hook for more ids. One request for both.
- profile: the rebuilt picture of a banned account.
- home-friends: pinned friends. Please agree that `bookmarkMove.ts` and its test come here.
- communities: they use this area's username lookup through `public.ts`.
- look: streamer mode must also cover the kit's `Private` in the messages view.
- settings-ui: the Activity page reads `rx.nt.*` and calls the watch-list changes from `notify/model.ts`.

## 7. Test plan

### Old browser scripts, run on the owner's PC with `RX_OUT` set to the new build
| Script | Covers | Expected selector changes |
|---|---|---|
| `test/e2e-discover.mjs` | 1-8 logged out | bar, windows and popovers move into the kit's boxes |
| `test/e2e-discover-sdui.mjs` | 1-8 signed-in markup | same |
| `test/e2e-navsuggest.mjs` | 9-11, plus `/search/users` (communities) | rows |
| `test/e2e-messages.mjs` | 14, 15 | rows, tabs, confirm |
| `test/e2e-notify.mjs` | 16-25, plus the Activity page (settings-ui) | Watch row; the test hooks `__rxNotify`, `__rxPlaytime` must exist |

- Many checks use `document.querySelector` inside the page. That does not see into the kit's shadow boxes. Those lines need Playwright locators. The test build flag and deep-query helper of decision 19 cover closed boxes such as `Confirm`.
- Also touching this area: `e2e-tiles`, `e2e-gameextras`, `e2e-dock`, `e2e-servers`, `e2e-inventory` use class names from the old list windows.
- No assertion is planned to change. Two may need the owner's view:
  - Minimum players and rating move into a popover; the script has to open it first.
  - "+ and X on every tile" holds only while the tile overlay is off.

### Old unit tests
| Test | Fate |
|---|---|
| `discover` | rules kept in `test/discover-chat/`; events and calendar cases dropped with the dead code |
| `navsuggest`, `chatread`, `messages`, `msgnotify`, `notify`, `notify-bg` | every rule kept against the new files |
| `msglimit` | goes with the message router (core) |
| `bookmarkmove` | kept in full, against `lists/bookmarks.ts` |

One rule in `notify-bg` changes on purpose: an error in one step no longer pauses the others. 401 still pauses all.

### New unit tests, each must fail on the old behaviour
Data loss:
1. Ten list changes at once, also from two tabs: all ten are stored.
2. Import over the limits: nothing cut without being reported; existing lists untouched.
3. Undo after Unhide all: the old list is back, and a game hidden in between stays.
4. A change while logged out, or after switching accounts: nothing is written to the wrong key.
5. Data written by 0.8.0 reads and writes back the same, for every key in section 2.
6. A stored list in an unknown shape stays byte for byte after an add is tried.
7. Log deleted while names load: old rows stay gone.

Account actions:
8. Chat and message writes stop when the account changed.
9. Chat: failure after the first batch reports the true number.
10. Messages: a failed batch stops the rest and only finished rows change.

Wrong alerts:
11. 26 waiting trades, newest closes: no "New trade".
12. Trade detail 500 then fine: exactly one "Trade completed".
13. An old item moves up in the search: no "New release".
14. Trades down: messages and items are still checked on time.
15. Streamer mode on: the pop-up has no name, game or text; the log has the row.
16. Unchanged presence: no storage write.

Money: nothing in this area spends Robux. Watch prices are only shown.

### Not covered by any test, needs a signed-in look by the owner
- Chat button place and whether Roblox's own unread count refreshes. The old code sends a fake focus event for that; Guess: it may not reach Roblox's code.
- Signed-in Charts tiles, real trade lists over 25, the release date field, and message writes.

## 8. Status (phase 2)

"Built" means: written, types and build pass, and the logic has unit tests. Nothing was tried on live Roblox. Browser checks run on the owner's PC only. Last run there (`b98cc54`): search and watch pass, charts and messages stopped at one step each. Fixed since, not run again:
- Product: a press on + or X went through to the card and opened the game (the kit's button style unset our `pointer-events`).
- Product: in the messages list the tick box took the message button's style and its "current" mark.
- Checks: they pressed rows and buttons that were still fading in, which the kit ignores on purpose. They wait now, and a step may take 10 s.

### Built: 25 of 25 features
| # | Where |
|---|---|
| 1, 2, 3 | `lists/manage.ts` (window; deleting a playlist asks first, with Undo after), `lists/add.ts` (popover), `lists/playlistStore.ts`, `lists/bookmarks.ts` (the one-time move) |
| 4, 5 | `charts/bar`, `charts/tools`, `charts/view.shared.ts` |
| 6, 7 | `charts/cards`, `charts/tile`, `lists/hide.ts`, `lists/store.shared.ts` |
| 8 | `charts/rate.ts` |
| 9, 10, 11 | `search/suggest`, `search/friends.ts`, `search/exact.ts` |
| 12, 13 | `chat/read`, `chat/badges` |
| 14, 15 | `messages/reader` |
| 16 to 19 | `notify/friends.ts`, `notify/steps.ts`. `notify/rider.ts`, connected in `worker.ts` to the once-a-minute check of `servers` |
| 20, 21, 22, 24, 25 | `worker.ts` and `notify/forget.ts` are always there. `notify/tick.ts`, with `steps.ts`, `show.ts` and the rest, is one worker part that loads once a notification is on or one of our pop-ups is clicked |
| 23 | `notify/watch` |

Also: DevForum search for Power Search (`searchDevforum`), and the Activity page's reads and changes (`readActivity`, `changeActivity`, `onActivity`).

### Not built, and why
- **Suggestions:** no grey waiting rows and no sliding highlight. The list grows as answers come; the picked row changes colour.
- **Charts bar:** name search and direction sit in the Filter popover and the Sort menu, not in the bar. Counts don't roll.
- **Playlists over 200 games:** moved by menu (top, up, down), not by dragging. The kit's `sortable` can't work with rows that are not drawn.
- **Reading an import file** happens on the page's own thread, at most 10 MB, and only after the user picks a file. Our own largest export is bigger than the 5 MB this spec named.

### Needs
- kit: a dialog of ours closes on Escape only through the browser's own `cancel`. A window of Roblox's that is still open hears the key first and can cancel it: then ours stays open, or theirs closes instead. Popovers already take the key first (`ui/float.ts`); the top dialog should too. Read from the code and from one run on the live Charts page, not tried by itself.
- kit: `textField` and `searchField` silently drop what is typed while they are less than half faded in, so the field shows text nobody heard. Better: tell the caller once it is visible.
- `settings-ui`: use `changeActivity` for every change to `rx.nt.*`, never a whole list from memory.
- core: `viewer()` without the rest of `core/net`. A page that only wants to know whose list to read loads 10 KB of request code for it.
- core: `near` watches only the first match. If Roblox swaps that element before it is near the screen, the feature never starts on that page. Better: look again once the watched element has left the page.
- build: two features with the same file name in different folders overwrite each other without an error (it happened here with `charts/view` and `messages/view`).

### Changed old checks
Unit tests, on purpose:
- Saved data that can't be read is an error. It used to read as empty (decision 16).
- Search answers that are no answer are an error, not "nothing found" (decision 40). Same for DevForum.
- One background check that fails no longer pauses the others. Signed out still pauses all.
- The first run of the 5-minute alarm is after 5 minutes, not 1 (core's `setAlarm`). As before, there is no alarm while only item alerts are on and nothing is watched.
- `migrateBookmarks` with nothing to move plans no write.
- The bookmark race test checks core's locked update instead of the old retry loop.
- Not ported: events and calendar (dead code), Catalog makers (catalog-buying), playtime, CSRF and login cookie (servers, core), the message limiter (core).

Old browser scripts (rewritten to the new pages, **not run yet**). Everything not listed proves the same as before:
- All: confirm windows are the kit's, not the browser's. Where 0.8.0 removed something at once, the script now also proves that it asks first.
- `e2e-discover`, `e2e-discover-sdui`: + and X exist only on the card that is pointed at or focused, not on every card (section 5). Minimum players, minimum rating and the name filter are in the Filter popover, the direction is in the Sort menu. A new sort starts in its own direction. "Lazy" is counted on the like tooltips, because cards no longer carry a mark of ours. Deleting a playlist: Cancel is tested too.
- `e2e-navsuggest`: `aria-activedescendant` became a status line that reads out the picked row, because Roblox's field can't point into our closed box. Friend name lookups are counted by the friends in them, so another feature's lookup does not count.
- `e2e-messages`: the actions above the list appear only while they fit something ticked, with the number they change ("Archive (2)"), so the check ticks first. Nothing is asked while Roblox's view shows. One inbox at a time (owner, 2026-12-22): Roblox's is hidden with CSS once our list has drawn, and is back when ours fails to load or is switched off.
- `e2e-notify`, background: "who is signed in" comes from one real check with a mocked Roblox, not from a hook. The manifest no longer has a script per page, so eight pages are opened to prove that the Watch code loads only on item and bundle pages.
- `e2e-notify`, Activity page: five tabs, and the log draws only the rows in view, so the script scrolls through all 60. "Stop watching" and "Remove" ask first. Names come from Roblox's name lookup, because its friends list has empty names now.
- `e2e-notify`, Watch row: the button is a switch, and the price saves on Enter or when the field is left.

Other:
- Chat: a repeated cursor no longer counts as "all looked at", and at the page limit the button says "only the newest checked".

### Review
One other agent read the saved-data, account and worker code once and found six bugs. All six are fixed; five have a test that failed before the fix. For Stop in the chat, the test covers the count, not that a waiting request is dropped. The import that no longer fits, because another tab filled the list meanwhile, now says what was left out; it has no test.

### Browser checks to run on the owner's PC
`node build.mjs --test`, then with `RX_OUT=dist-test`: `node test/discover-chat/{charts,search,messages,watch}.browser.mjs`. They were written without being run, so a first failure may be the script.
Old ones of this area, with the same `RX_OUT`: `e2e-discover` (live public pages), `e2e-discover-sdui`, `e2e-navsuggest`, `e2e-messages`, `e2e-notify`. Not run yet either. Partly this area: `e2e-tiles`, `e2e-gameextras`, `e2e-dock`, `e2e-servers`, `e2e-inventory`.
Run of 2026-12-21, build 948f8c0: `messages` stopped twice, both times on the script's timing (a confirm window still fading, Stop pressed after the next 20 had gone out). All nine scripts now run in steps: a step that stops is a FAIL and the next one starts, so one run shows everything. Run of build a5561b1 (from before the steps): 155 passed, 10 failed. Nine were the scripts (found by reading, not yet seen to pass): a menu pressed while it faded in; the welcome tab, which opens in an empty tab of ours and was closed with it; a row looked up in a way that never matches; a mocked avatar without body colours, which the avatar reader refuses on purpose (real answers have them); a replaced `fetch` that also broke the picture of our pop-ups; and "Delete all" standing right before the number of entries. Open: `e2e-discover` on the live Charts page never saw our row; the script now says what the page had. Not run since.
Round 11: `e2e-messages` (33) and `e2e-navsuggest` (42) pass. `e2e-discover-sdui` never saw our row because the script itself blocked our own files; it lets them through now and goes on without the row. Charts cards, row, card buttons and the list windows watch every setting they read: one going off takes away only its piece. The check is "one switch at a time, live" in `charts.browser.mjs`. Not run since.
Build 22f9d81: `e2e-notify` passes too (77). `e2e-discover` stopped twice on a window of Roblox's own ("Updated Agreements"): the page behind it takes no presses and is hidden from screen readers. The script closes it, or puts it out of sight when it has no X; it never accepts. Build 253e7af: `charts` (18), `messages` (20), `e2e-discover-sdui` (35) and the game page pass. Charts stopped once more, because Roblox hides parts deeper in the page too; the script uncovers those now. Not run since.
Build 4939fb1: `e2e-discover` got through most of Charts (31 passed). The sort menu was read before it was there; the block list did not close on Escape, most likely because Roblox's hidden window cancels that key (Needs, kit). Found by reading on: after closing the + popover the card buttons did not follow the pointer to another card, fixed in `charts/tile.feature.ts`. Not run since.

### Private parts (streamer mode)
Friend rows in the suggestions: `friends`. Messages list and text: `chat`. Playlists window: `roxtra`. Pop-ups: friend, message and trade pop-ups lose name, game and text; item pop-ups stay.

### Bytes at page start, whole page
| Page | 0.8.0 | New | Limit |
|---|---|---|---|
| Charts | 122.3 KB | 47.1 KB | 61.2 KB |
| Messages | 43.1 KB | 20.4 KB | 21.5 KB |
| Search and every other page | 42.6 KB | 20.2 KB | 21.3 KB |

On demand: playlists, hidden and block windows 21.3 KB (one file), suggestions 14.2, messages view 13.2, background checks 15.7, Watch row 7.4, chat button 4.0. The Watch row and the windows are above section 5's targets; both carry their own copy of the saved-list code.
