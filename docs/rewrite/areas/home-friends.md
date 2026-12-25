# Home and friends (`home-friends`): spec

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Sections 0 to 7 are the plan from phase 1. What is built, open and different is in section 8. Facts are from the 0.8.0 source at `8921a19`; every `file:line` was opened. Paths are under `src/` unless they start with `test/` or `next/`.

Marks used: **[repro]** = I ran the old module in Node against in-memory storage and saw it. **[read]** = seen in the code only. **[live?]** = needs a look on real Roblox. "Guess:" = a guess.

## 0. What is wrong with the brief

1. **Settled by DECISIONS.md:** `homePlus` is now mine (decision 17), so one area writes the friend tiles. Old bookmarks go to discover-chat (decision 12). Both files stay in my list below so they are not lost.
2. **Home sections and the greeting are still split with look.** Look owns the layout model, the editor and the message rules. I own what applies them. Look proposes to take the section part too. My view: it must run before the first paint together with the space I reserve, so I keep it and import look's model from its `public.ts`. Lead decides.
3. **"Twice as light" for the whole Home page cannot be reached by this area alone.** Much of the 133 KB is shared code and other areas' code (quick play, tile buttons, reveal).
4. **A simpler build exists.** Most of the byte win comes from two things: shared code in one file, and loading on demand. Both could be done in the old tree. The rewrite is still the better place to fix section 4, because the bugs come from three writers per store.
5. **The mocks hide a live change.** The old e2e scripts serve friend names in the friends list. Roblox now sends them empty. A green run does not prove `home.usernames` works. See P1.

## 1. Features

49 settings. "Acts" = can change the account; those are off by default and ask first.
Pages: H = `/home`, F = `/users/friends`, O = `/users/<id>/friends`, P = `/users/<id>/profile`. All with an optional language prefix.

### Home (26)

| Setting | Default | Pages | What it does |
| --- | --- | --- | --- |
| `home.usernames` | on | H | @username under each friend's name |
| `home.status` | on | H | Game, Studio, Online, or how long ago they were online |
| `home.subplace` | on | H | Names the place inside the game when it differs |
| `home.presenceLinks` | on | H | The game name in the status opens that game (child of status) |
| `home.rows` | `"1"` | H | Friends row: `1`, `2` or `wrap` |
| `home.pins` | on | H | Pin button per tile; pinned friends come first |
| `home.order` | on | H | Continue and Favorites right under Friends, until the user arranges Home |
| `home.hideEvent` | on | H | Hides the event banner |
| `home.customizeButton` | on | H | Button beside the title, opens the layout editor (needs `layout.editor`) |
| `home.privacy` | **off, acts** | H | Two buttons: who can join, who sees the online status |
| `home.continueAccurate` | on | H | Continue in real last-played order |
| `home.continuePrivate` | on | H | Adds your private games to Continue (needs data from `playtime.track`, off by default) |
| `home.playtime` | on | H | Strip: today, 7 days, top game |
| `home.playerCounts` | on | H | Player count on tiles that show none |
| `home.greeting` | off | H | "Hello, name!" with a message |
| `home.greetingAvatar` | on | H | Headshot in the greeting |
| `home.greetingUsername` | off | H | Username instead of display name |
| `home.greetingSource` | `"builtin"` | H | `builtin`, `mine`, `both`, `none` |
| `home.greetingMine` | `""` | H | Your own messages |
| `home.friendsOrder` | `""` | H | Friends by status, four orders; empty = Roblox's order |
| `home.pinnedRow` | off | H | Pinned friends in their own row above (child of pins) |
| `home.friendsWheel` | gone since 1.2 | | Roblox no longer turns the wheel sideways on this row (2026-12-24) |
| `home.hideTitle` | off | H | Hides the Home heading |
| `home.width` | `""` | H | `wide` 1600 px, `wider` 1920 px, `fill` = no limit. Roblox's own Home stops at 2400 px since December 2026 |

### Friends (10)

| Setting | Default | Pages | What it does |
| --- | --- | --- | --- |
| `friends.categorize` | on | F, H, P | Pins, Best friends, categories, filter and sort bar |
| `friends.titles` | on | F, H, P | Your own title under a name |
| `friends.lastSeen` | on | F | "Seen 3 h ago" for watched friends |
| `friends.unfriendNotice` | on | F | Who is no longer your friend |
| `friends.bulkUnfriend` | **off, acts** | F | Select and remove several friends |
| `friends.tools` | on | F | Requests tab: sent date, sort, filter, tags |
| `friends.revealBanned` | on | F, O, H, P | Real name and picture of banned friends (code owned by profile) |
| `friends.confirmUnfriend` | on, safety | P | Asks before Roblox's own Unfriend runs |
| `friends.cancelRequest` | **off, acts** | P | Cancel button beside Pending |
| `friends.trusted` | **off, acts** | P | Trusted friend: status, send, accept, decline, remove |

### Tags (9, all on)

| Setting | Where the chip shows |
| --- | --- |
| `tags.profile` | Master switch for the chip row on P |
| `tags.staff`, `tags.star`, `tags.banned` | P and the requests panel |
| `tags.verified`, `tags.new`, `tags.veteran`, `tags.mutual` | Requests panel only |
| `tags.custom` | P, F and the requests panel |

### Hover card (4)

| Setting | Default | What it does |
| --- | --- | --- |
| `peek.enabled` | on | Card on hover over an avatar, every page |
| `peek.delay` | 350 (100 to 1000, step 50) | Hover delay |
| `peek.outfits` | on | What they wear |
| `peek.groups` | on | Community card (body owned by communities) |

### Compared with FEATURES.md and docs/rovalra-parity.md

- FEATURES.md lists the hover card under Profiles, not Home or Friends. It is in my files, so it is in this spec.
- FEATURES.md does not mention that `home.continuePrivate` shows nothing until `playtime.track` is on.
- The parity file says Home has admin badges through `tags.staff`. It does not: staff chips only show on P and in the requests panel. The row is wrong.
- The setting text of `friends.tools` says "bottom right". The panel docks beside the title.
- Rows still marked missing or partial, not promised here: app-style friends carousel, status bubble, where you friended someone, Continue auto refresh, navbar friends button. None is in FEATURES.md, so nothing is lost by leaving them out.

## 2. Data

### `chrome.storage.local`

Per account means the key ends in `@<userId>`. Shapes stay exactly as they are.

| Key | Scope | Shape and limits |
| --- | --- | --- |
| `roxtra.friends.pins` | account | `number[]`, in pin order |
| `roxtra.friends.track` | account | `{snapshot:[{id,name}], gone:[{id,name,at}]}`, 200 gone at most |
| `roxtra.tags.cats` | account | `{defs:[{id,name,color}], assign:{uid:[catId or "best"]}, titles?:{uid:text}}`; 30 categories, 24 characters per name and title, 3000 titles |
| `roxtra.tags.cache` | device | `{id:{a,v,g,s,t,u,c,b}}`, 1 day, 4000 at most |
| `roxtra.tags.roster` | device | `{t,staff,star}`, 1 day |
| `roxtra.layout` | device | I read its `home` part; look owns it |
| `rx.nt.lastSeen` | account | Read only; notifications write it |
| `rx.pt.m.<YYYY-MM>` | account | Read only; playtime writes it |
| `rx.us.mig.<fr,tg,pt>` | device | "Old unscoped data was moved" marks |

- An old category named "Best friend" is folded into the built-in `best` on load. Keep that.
- Export section: `roxtra.friendData` = `{v:1, accounts:{id:{pins,cats}}}`, 50 accounts. Import adds and never removes; on a clash the current title wins.
- `bookmarkMove.ts` moves `roxtra.gameBookmarks` into `roxtra.playlists` once. It must survive the cut-over, whoever owns it.

### Page storage (writable by page scripts, so display only)

- Session: `rx.fc.view` `{key,sort}`; `roxtra.tags.rosterFail` (no roster retry for 1 hour).
- Local: `rx.motd.last`; `rx.motd.head` `{uid,url,t}` (1 day).

### Messages

- To the worker: `rx-open-page` `{page:"options",q}`, `rx-open-playtime`, and the `rx-changed` ping. The ping on the pins key matters: friend notifications watch pinned friends.
- In the tab: a layout event with detail `"home"`; the shared presence answer `{at,uid,map,names}` that tile buttons and `homePlus` read.

### Roblox endpoints

"Unverified" means the old code or docs say nobody has seen it work on a real account.

| Endpoint | Use | Limits and quirks |
| --- | --- | --- |
| friends `v1/users/{me}/friends` | Home row, F | Not paged. **Rows arrive with empty names since 2026-12-18** (`content/navSuggest.ts:79`) |
| friends `my/friends/requests?limit=100` | Requests | Cursor. Old code stops at 10 pages |
| friends `users/{me}/friends/statuses?userIds=` | Check before a cancel | Private |
| friends `users/{id}/unfriend` POST | Bulk removal, cancel a request | The cancel use is unverified |
| friends `users/{me}/friends/find?findFriendsType=FindTrustedFriends` | Trusted filter fallback | In pages: `PageItems`, `NextCursor`. What Roblox's own page asks (2026-12-24). **A wrong type word gives all friends.** `users/{me}/trusted-friends` is gone (404). Prefer Roblox's own Trusted button |
| friends `my/trusted-friends/{id}/status`, `users/{id}/{send,accept,decline}-trusted-friend-request`, `users/{id}/remove-trusted-friend` | Trusted friend | Status must be a known word; anything else hides the control |
| presence `v1/presence/users` POST | Status | 100 ids per call |
| users `v1/users` POST | Names, banned people | 100 ids, `excludeBannedUsers:false` |
| users `v1/users/{id}` | Account age | Times out now and then |
| user-profile-api `get-profiles` POST | Verified, names | 100 ids. **Over 200 it returns an empty list with status 200** |
| profile-insights `multiProfileInsights` POST | Age, mutual count | 100 ids, logged in |
| groups `v1/users/{id}/groups/roles` | Staff, star, hover card | One call per person |
| groups `v1/groups/{1200769,4199740}/users` | Whole staff and star lists | Up to 120 calls; only for more than 40 people and only when asked |
| games `multiget-place-details` | Subplace names | 50 ids (limit unverified) |
| games `v1/games?universeIds=` | Player counts | 50 ids |
| search-landing-page-api `v1` | Recently visited games | Can fail; the row then stays as Roblox drew it |
| develop `v1/universes/multiget` | Private games | 40 or fewer |
| `roblox-studio:1+launchmode:edit+task:EditPlace+placeId:…+universeId:…` | Edit in Studio | A link to an app, not a call. Numbers only |
| user-settings-api `settings-and-options`, `user-settings` POST | Privacy buttons | Join can't be wider than online |
| thumbnails, avatar `v1/users/{id}/avatar` | Pictures, hover card | Shared picture service |

### Roblox markup I depend on

- Friend tile: `.friends-carousel-tile > div > button#friend-tile-button > div.flex.flex-col`, then the avatar and `a[data-testid=friends-carousel-tile-labels]`.
- CSS `order` works only on the tile's unnamed wrapper, not on the tile. Same for Continue: the carousel item, not `.sdui-game-tile`.
- Friends grid: `div.friends-content > ul.hlist.avatar-cards > li#<uid>.avatar-card`. Banned cards have no link.
- Continue is found in any language by its `/charts/v2/Continue` link.
- About 190 friend tiles and 300 game tiles on a full account. A broad `:has()` rule once froze the tab: never use one on Home.

## 3. Rules and edge cases

Proof is the check name in the old script, shortened. "Unit" is `test/unit/<name>.test.mjs`.

### Home

| Rule | Proof |
| --- | --- |
| Nothing is requested while the friends row is below the fold | e2e-home "friends row below the fold: no friends/presence request yet" |
| One friends call, one presence batch, only for people shown | e2e-home "exactly 1 friends request and 1 presence batch" |
| Names and games are text, never HTML | e2e-home "game and subplace names are text" |
| One batched place lookup; none when nobody is in a subplace | e2e-home "ONE batched lookup", "nobody in a subplace" |
| A year-1 or bad last-online date shows plain Offline | e2e-home "unknown last-online"; unit home |
| Add Friends tile: untouched, no pin, stays first | e2e-home "Add Friends tile has no pin button" |
| Labels sit in the tile button after the name link; the pin sits outside the button | e2e-home "right after the name link", "no nested buttons" |
| Another account's pins and playtime never show | e2e-home "account 77's..." |
| Right-click on a friend's game stays on Home | e2e-home |
| Reused tiles are re-read; an old answer never lands on a new person | e2e-social "recycled ID ignores the old response", "pin follows displayed friend" |
| Usernames alone skip presence; status alone skips the friends list | e2e-social |
| Roblox's own late player count wins | e2e-social "late native counts win" |
| Continue reuses Roblox's tiles, adds only missing ones, hides the rest, removes none | e2e-home "Roblox's own tiles are reused" |
| Added tiles carry no copied numbers, Play target or buttons | e2e-home "Continue additions never copy..." |
| Private games are placed by last-played day; an unknown day is not guessed | e2e-home; unit home "private games" |
| Recommended, with the same games, is untouched | e2e-home |
| Section order survives a redraw; a saved user layout beats the default order | e2e-homeorder; the second half in e2e-homelayout |
| Event banner and order are separate switches | e2e-homeorder |
| Greeting: no repeat of the last message, markers filled as text | e2e-motd |
| Greeting headshot with a stale or foreign URL | untested |

### Games you develop, order, pinned row, width

| Rule | Proof |
| --- | --- |
| The card is closed and asks nothing until opened | e2e-bars "collapsed, nothing requested" |
| It is a real Home section the layout editor can move (key `develop`) | e2e-bars "Customize Home knows" |
| Newest update first; bad rows and doubles dropped | e2e-bars "newest first"; the dropping is untested |
| Only a number goes into the Studio link | unit bars |
| Only the listed orders and widths are accepted | unit bars |
| A friend with no known status sorts last | unit bars |
| Order survives a redraw of the row | e2e-bars "survives Roblox redrawing the row" |
| Pinned friends leave the row below; no doubled element ids | e2e-bars "pinned friends in their own row above" |
| The pin in that row unpins in the same store | e2e-bars "the star in the pinned row unpins" |
| 300 tiles and 150 friends stay under 100 ms per pass | e2e-bars "stay responsive" |
| All off: nothing of ours left | e2e-bars "all off" |

### Privacy buttons (acts)

| Rule | Proof |
| --- | --- |
| No call before a click; one read on opening | e2e-home "no settings request and no POST" |
| The box lists the exact changes; Cancel sends nothing | e2e-home |
| Join is lowered first, then online | e2e-home "cascade applied in order"; unit home |
| A refused step stops and says so | e2e-home "a refused change shows an error" |
| Account changed: no first write, and no second write | e2e-social "changed account prevents write", "...stops second write" |
| First change worked, second failed: the text says which one | untested |

### Friends page

| Rule | Proof |
| --- | --- |
| Roblox's list is never rebuilt; order and hiding are CSS only | e2e-friendcat "DOM order unchanged", "filtering hides with CSS only" |
| No presence call until Online, In game or Recently is used, then one | e2e-friendcat |
| Roblox's own Trusted button replaces ours when it appears, even late | e2e-friendcat "late native Trusted" |
| A full redraw or one new card is decorated again without a request | e2e-friendcat "after a full redraw" |
| Following and Followers tabs: nothing of ours, observer off | e2e-friendcat "Following tab" |
| Hostile title text creates no element | e2e-friendcat; unit friendcat |
| "Best Friend" is refused as a category name | e2e-friendcat |
| Focus stays in the popover, Escape returns it to the card | e2e-friendcat |
| "No longer friends" lists real losses, stays until dismissed | e2e-friends |
| An entirely empty friends answer is not "everyone left" | Unit friends "tracking"; `shared/friends.ts:158`. Not tested in a browser |
| Request dates follow a replaced grid | e2e-social |
| Requests list is loaded once for dates and panel | e2e-friends |

### Bulk removal (acts)

| Rule | Proof |
| --- | --- |
| Hidden until "Select friends" is on; disabled with nothing selected | e2e-friends |
| The box lists exactly the selected people; no call before Yes | e2e-friends |
| One at a time, 600 ms apart; 429 backs off, 4 retries at most | e2e-friends; unit friends "bulk sequencer" |
| 401 stops the run | unit friends |
| Account changed: nothing is sent | e2e-social "account switch prevents..." |
| A run stops when you leave the Friends tab | Unit friends (the stop itself); leaving the tab in a browser is untested |
| A timed-out call with an unknown result: counted as "Failed", not sent again | untested; `shared/friends.ts:209-218` |

### Profile

| Rule | Proof |
| --- | --- |
| Roblox's Unfriend is held back until a real Yes, then one unfriend is sent for the id in the question. Roblox's button is never pressed for the user | `account-actions.test.mjs`, e2e-friendactions |
| A script-made click on Yes does nothing | e2e-friendactions |
| Cancel has focus; Escape cancels | e2e-friendactions |
| Account changed while the box is open: no replay | e2e-social "account switch prevents native replay" |
| Cancel request: live status first; if they accepted, send nothing | e2e-friendactions |
| Trusted friend: live status decides; an odd status hides the control | unit trustedfriends; e2e-peekgroups-trusted |
| Only English labels are recognised for Unfriend and Pending | read; other languages untested |
| Staff means membership of one group; the tooltip does not claim a job | e2e-usertags |
| Logged out: no "+ Category", nothing stored | e2e-usertags |
| A silent empty answer from Roblox invents no tag and tells the user | e2e-friendtags |
| Not a friend: no Best friend or Title controls | e2e-friendcat |

### Hover card

| Rule | Proof |
| --- | --- |
| Never covers Roblox's own card or its Join button | e2e-peekyield |
| Moves away when Roblox's card arrives late, also with an unknown class | e2e-peekyield |
| Links inside Roblox's card open no card of ours | e2e-peekyield |
| Never shows the previous player or community | e2e-social |

## 4. Known problems in the old code

### Can hurt the user

**P1. @usernames on Home are probably gone live, and stored names get wiped.** `content/home.ts:631` skips a friend whose `name` is empty, and `content/navSuggest.ts:79` records that Roblox now sends empty names. `updateTracking` (`shared/friends.ts:157`) then overwrites a good stored name with `""`, so "no longer friends" can only say "User 123". Name wipe [repro]; the live effect on Home [live?].

**P2. The bulk removal box can name the wrong person.** The id comes from the page's `li.id` (`shared/friendcatUi.ts:132-133`), the name from the same card (`:135`, `:284`), and the box prefers that page name over the API name (`:479`). A changed or hostile card can show A and remove B. Picking a person is also open to script clicks: no trusted-event check at `:229-239` or `:400`. The final Yes is guarded. [read]

**P3. Two quick edits lose one of them.** `updateCats` (`shared/usertagsApi.ts:172-176`) reads, changes and writes with no lock. Two edits at once dropped a title [repro]. Worse, `content/usertags.ts:90` and `content/friends.ts:261` save the whole old state they hold in memory; a category made in another tab was erased [repro]. With `friends.categorize` off, the profile does not listen for changes at all (`content/usertags.ts:54`), so its copy goes stale. Pins have the same race in three separate copies: `content/home.ts:195-203`, `content/homePlus.ts:170-176`, `shared/friendcatUi.ts:558-562`.

**P4. People you removed yourself are reported as having left you.** After a bulk run, tracking is saved only when the notice is on (`shared/friendcatUi.ts:499`). Turn the notice on later and they are listed [repro]. It is also saved only after the whole run (`:498-499`), so closing the tab halfway has the same effect [read]. Someone removed on their profile is listed too [read].

**P5. A half answer reports real friends as gone.** Only a fully empty list is guarded. A list missing two people reported those two [repro]. Whether Roblox ever sends such a list: [live?].

**P6. One bad session value kills the Friends page tools.** `rx.fc.view` = `{}` makes `validKey` throw at `shared/friendcatUi.ts:159`; the parse at `:156` is guarded, the use is not. No bar and no Organize buttons until the tab closes [repro].

**P7. Unfriend can silently do nothing.** After Yes, `content/friendactions.ts:38` gives up without a word if Roblox's button left the page. If Roblox's menu closes when our box opens, that is every time. [live?]

**P8. Streamer mode misses our own UI.** No mask rule covers the Friends bar (it lists people who left), the Organize popover, the confirm box, the profile tags, the Home panel or the greeting. Checked with grep, no hit.

**P25. In the pinned row, clicking a friend's picture probably does nothing.** The row is made of copies (`content/homePlus.ts:199`, `cloneNode`). Roblox's tile is a button whose click handler is not copied. Only the name link and our pin work. [read, live?]
**P26. "Games you develop" can be wrong without saying so.** It reads one page of 50 and stops (`content/homePlus.ts:87`). A missing visit count is shown as "0 visits" (`shared/homePlus.ts:19`). [read]
**P27. Saved data in an unknown shape is overwritten.** It loads as empty (`shared/usertagsApi.ts:164`), and the next edit saves that empty state. A read that fails outright is safe: it throws, so nothing is written. [read]

### Slow or wasteful

**P9.** The hover card polls every 150 ms while open (`content/peek.ts:117-121`). Each tick reads the computed style of every child of the page body (`:81-95`).
**P10.** Any `home.*` change rebuilds the whole row and Continue (`content/home.ts:546`, `:659`), even a letter typed in your own greeting list.
**P11.** The row observer reacts to its own edits (`content/home.ts:600`). `btrHome.ts:87` adds an observer over all of Home, and the reveal code one more. All ~190 tiles are decorated twice, each with a pin button.
**P12.** Timers instead of events: `content/homeSections.ts:49` (0.8, 2.5 and 6 s), and 700 ms after every click in `content/friends.ts:75-79` and `shared/friendcatUi.ts:782-785`.
**P13.** Layout shift on Home and Friends. Status lines, the playtime strip, the greeting and the filter bar (`shared/friendcatUi.ts:221`) all arrive after the first paint with no space held. Section order and the banner switch run after the page is already visible.
**P14.** `friends.js` is 101 KB and also loads on other people's friends pages, where only the reveal part runs.
**P15.** The Requests tab loads up to 1000 requests at once to print dates (`content/friends.ts:84-98`), and says nothing when it stops there.
**P16.** Each page script carries its own copy of the settings table (~4 KB), the request code (~4.5 KB) and the icons (~6 KB).

**P28.** The closed "Games you develop" card costs a 31 KB script on every Home visit, because it is on by default.
**P29.** Friends order asks for the status of up to 400 friends as soon as Home opens, even with the row off screen (`content/homePlus.ts:135-137`, `:215-217`). It marks them as asked first, like P17.
**P30.** The pinned row keeps one observer per pinned tile, and copies the whole tile again after each change.

### Smaller faults

**P17.** A failed presence call is never retried on Home. Ids are marked as asked before the call (`content/home.ts:293-297`). Comments point to a Refresh button that does not exist (`:9`, `:277`).
**P18.** Continue is matched by its English title (`content/home.ts:313`), so it does nothing in other languages.
**P19.** Continue tiles are captured before the row is visible (`content/home.ts:421-423`) and not re-applied after a redraw.
**P20.** Setting changes need a reload in `friends.ts`, `friendcatUi.ts`, `friendactions.ts`, `friendExtras.ts`, `usertags.ts` and `btrHome.ts`. Their listeners are never removed.
**P21.** Keyboard: "+ Category" is a `span` with only a click handler (`content/usertags.ts:89-90`). Its menu has no Escape and no focus handling (`shared/usertagsUi.ts:25`). The hover card opens for a mouse only and does not close when an inner list scrolls (`content/peek.ts:275`).
**P22.** Two different category editors: one on Friends, one on profiles and requests.
**P23.** The tag cache is last-writer-wins between tabs. It is only a cache; the cost is a repeated lookup.
**P24.** `rx.motd.head` accepts a picture from any https host, and page scripts can write it. New code: same user, under a day old, https `*.rbxcdn.com` only (`home/head.ts`).

### Tried, nothing found

- HTML injection through names, titles, games and categories: all set as text.
- A write without a confirm click in this area: none found.
- Another account's data shown after a switch: keys are scoped, and tests cover it.
- Writes that repeat after an unknown outcome in the trusted and cancel controls: none.

### Measured (0.8.0 build, raw / gzip bytes)

| File | Raw | Gzip |
| --- | --- | --- |
| page-home | 92,487 | 33,755 |
| homeplus (on by default) | 31,410 | 13,212 |
| homelayout | 11,867 | 5,567 |
| friends | 101,408 | 35,111 |
| page-profile | 91,261 | 32,996 |
| peek-ui | 55,113 | 21,704 |
| friendextras-ui | 22,814 | 9,183 |
| motd-ui and motd-data | 31,108 | 13,584 |

Main-thread time was not measured: that needs a browser on the owner's PC.

## 5. The new design

### Files, all in `src/features/home-friends/`

| File | Loads when | Target, minified | Replaces |
| --- | --- | --- | --- |
| `home/early.ts` | `document_start` on H | 2 KB | `homeSections.ts`, `pages/home.ts`, title and width from `homePlus.ts` |
| `home/row.ts` | Friends row is near the screen and one of its switches is on | 9 KB | `home.ts` (tiles), part of `shared/home.ts` |
| `home/continue.ts` | Continue is near the screen | 4 KB | `home.ts` (Continue) |
| `home/develop.ts` | The card is opened (its closed head is drawn by `early.ts`) | 2 KB | `homePlus.ts` (card) |
| `home/arrange.ts` | Friends order or pinned row is on | 3 KB | `homePlus.ts` (friends row) |
| `home/counts.ts` | A game row is near the screen | 1.5 KB | `btrHome.ts` |
| `home/playtime.ts` | This account has playtime data | 1.5 KB | `home.ts` (strip) |
| `home/privacy.ts` | `home.privacy` is on | 3 KB | `home.ts` (privacy) |
| `home/greeting.ts` | `home.greeting` is on | 3 KB and the message list | `homeGreeting.ts` |
| `friends/grid.ts` | F, `friends.categorize` on | 14 KB | `friendcatUi.ts`, part of `friends.ts` |
| `friends/organize.ts` | First press on Organize or "+ Category", anywhere | 7 KB | `friendcatUi.ts` popover, `usertagsUi.ts` |
| `friends/bulk.ts` | `friends.bulkUnfriend` on | 4 KB | `friendcatUi.ts` bulk part |
| `friends/requests.ts` | The Requests tab opens | 8 KB | `friends.ts` panel |
| `profile/tags.ts` | P, `tags.profile` on | 4 KB | `usertags.ts` |
| `profile/guard.ts` | P, `friends.confirmUnfriend` on | 1 KB | `content/friendactions.ts` |
| `profile/actions.ts` | P, cancel or trusted on | 5 KB | `friendExtras.ts`, `trustedFriends.ts`, `shared/friendactions.ts` |
| `peek/gate.ts` | `peek.enabled` on, every page | 1 KB | `peekGate.ts` |
| `peek/card.ts` | First hover that lasts | 9 KB | `peek.ts` |
| `public.ts` | Imported by other areas; types and lazy calls only | under 0.5 KB | new, PLAN decision 1 |
| `data/pins.ts`, `data/cats.ts`, `data/track.ts`, `data/tags.ts` | With whoever imports them | 6 KB in total | `shared/friends.ts`, `usertags.ts`, `usertagsApi.ts`, `friendcat.ts` |

The targets are guesses until the core exists. The build must enforce them.

**How it gets twice as light**
- My Home code with default settings: about 20 KB, Continue and the data files included. Today it is about 73 KB: 30 KB of my modules in `page-home`, `homelayout` 12 KB and `homeplus` 31 KB (the last two carry shared copies).
- Friends page: about 20 KB of mine against 101 KB. The popover, bulk and requests parts load on use.
- Other people's friends page: none of my code, only the reveal part.
- Main thread: decorate only tiles near the screen (about 12, not 190). One shared observer in place of three, no timers, no poll.

### One owner per piece of data

- `pins.ts` is the only writer of pins, `cats.ts` of categories and titles, `track.ts` of the friend snapshot. Each exports small edits such as "set title for this person". No caller can save a whole state. This removes P3.
- Every edit runs inside the core's locked update, then pings the worker for pins.
- A failed read, or a saved value in a shape we don't know, stops the edit and says so. It is never replaced by an empty one (P27, PLAN decision 16).
- `track.ts` keeps the known name when Roblox sends an empty one. It always forgets people you removed, whatever the notice setting, and also after a confirmed profile unfriend (P1, P4).
- A sudden drop is held back. If 5 or more people, and over 10% of the list, vanish at once, the notice waits until the next visit agrees. The snapshot is not changed meanwhile. The numbers are a judgement call (P5). Fewer missing people are reported at once, as today.
- The stored view is checked field by field; anything odd becomes "All, pinned first" (P6).

### Names

- One name service from the core. Blank names are filled from the users endpoint, 100 at a time, only for people on screen.
- A confirm box asks the API for the names again and shows "Display (@username)". It never uses page text (P2, PLAN decision 11). If a name can't be read, it shows the user id and says so.
- The target comes from the page address on profiles, and from the API friends list for bulk removal. A click on a card only picks an entry of that list. The confirm box is drawn from the API (name and picture), and the ids sent are exactly the ones it showed.

### Account actions

Kept from 0.8.0: off by default, live account check before each write, live status before cancel and trusted, 600 ms apart, 429 backoff with 4 retries, stop on 401, stop on leaving.

New:
- Selecting a person needs a real press on a visible card.
- A call with no clear answer says "This may have worked", with a link to the profile. It is not sent again.
- Bulk removal saves progress per person, so a closed tab does not lose who was removed.
- Unfriend on a profile is sent by us for the id in the question, never by pressing Roblox's button: its page swaps profiles without a reload, so that button may still belong to somebody else. This also ends P7. A message with "Reload" says why Roblox's buttons still show the old state. Cancel request and trusted friend never pressed a button of Roblox; they send by id too.

### Home: look and motion

- **Before first paint**, `early.ts` sets section order and banner hiding, and reserves the space for the status lines, greeting and strip. It works inside the shared observer's callback, so nothing jumps (P13). Space is held by CSS on the row. The label elements themselves are not added early, because e2e-home checks that tiles are untouched before data.
- **Friend tile:** Roblox's tile, then up to two quiet lines: @username, status. Status has a small dot in Roblox's own presence colours. Text fades in when it arrives. A small heart marks a Best friend; the title sits right under the name.
- **Pin:** a 24 px button at the tile corner, seen on hover, keyboard focus, or when pinned. Pressing it glides the tile to its new place and slides its neighbours.
- **Rows:** one, two or wrap. Changing it live glides the tiles.
- **Continue:** order is set before the row is seen where possible, else tiles glide. Private games carry a small lock and "Private". Matched by link, not language (P18), and applied again after a redraw (P19).
- **Friends order and pinned row:** pins come first, then the chosen status order. The status is asked once the row is near the screen. The pinned row uses our own small tiles, not copies: picture, name and status, and the whole tile is a link to the profile (P25, P30). A newly pinned friend glides up into it.
- **Games you develop:** a closed line with a "Show" button. Opening slides it down over grey blocks. A card per game: icon, name, visits, quiet "Edit in Studio" button. "Show more" past 50. An unknown count shows a dash (P26).
- **Hide title and width:** plain CSS from `early.ts`, so the page does not jump.
- **Playtime strip:** one line of plain text under the friends row: "Today 55 min, 7 days 2 h 25 min, top game". Numbers roll when they change. Opens the playtime page.
- **Privacy:** two quiet buttons with the current value. Each opens a menu; a choice opens the confirm box with each change listed.
- **Greeting:** headshot, a large "Hello, name!", one line of message. Headshot fades in over a grey circle of the same size. Only picture hosts of Roblox are accepted (P24).
- **Player counts:** Roblox's own footer style. If Roblox adds its own, ours goes.
- Each setting change updates only its own part (P10).
- Friend names, titles, status, playtime, visits and the greeting are marked private for streamer mode (P8, PLAN decision 14).
- Leaving the page or closing a panel cancels its open requests and waits (PLAN decision 9).

### Friends page: look and motion

- **Bar:** one Filter menu with counts (Pinned, Best friends, Trusted, Online, In game, Banned, then your categories), a cross that clears it, Sort, and "Select friends" when bulk is on. It stands at the end of Roblox's own "All / Trusted" row, or above the grid where Roblox has no such row. Filters with nobody in them are not offered; your own categories always are.
- Changing filter or sort: visible cards glide, hidden ones fade out first. Counts roll. Cards off screen just change.
- **Card:** Roblox's own card, plus star, heart, title and tags. The Organize button (28 px, in the avatar) shows on hover and on focus.
- **Organize popover:** Pin, Best friend, Title, categories, then "Manage categories". The two views slide sideways. Escape and outside press close it and return focus. The same popover is used on Friends, profiles and requests (P22).
- **No longer friends:** one collapsed line, "2 people are no longer your friends". Opens to names with dates and a dismiss button. A dismissed row slides out and the rest close up. Marked private for streamer mode.
- **Select mode:** cards show checkboxes; a bar at the bottom slides in with the number and one red "Unfriend" button. During a run each card fades as it is confirmed, and Stop is always there.
- **Requests tab:** sent date under each card. The panel docks beside the title with search, sort, and tag filters. Rows on screen only. Dates load page by page as cards come into view; the panel loads the rest and says when it stops at 1000 (P15).

### Profile: look and motion

- Tag row right under the @username line, one height, neutral chips with a colour dot for your own categories. Its space is held only when the cache says there will be a chip, else it opens smoothly.
- "+ Category" is a real button that opens the shared popover (P21).
- Trusted friend and Cancel request are quiet buttons beside Roblox's own. Busy state while sending, then the new status fades in.

### Hover card: look and motion

- One card, 320 px wide: avatar, names, status, tags, then outfit thumbnails. It grows from the avatar and fades out. Moving to another avatar swaps the content in place.
- It opens on keyboard focus too. Down arrow enters it, Escape closes it.
- It finds Roblox's own card through the shared observer on the page body, only while it is open. No poll (P9). It closes on any scroll, inner lists included.

### Every old file

| Old file | What happens |
| --- | --- |
| `src/content/btrHome.ts` | Merged into `home/counts.ts` |
| `src/content/friendExtras.ts` | Merged into `profile/actions.ts` |
| `src/content/friendactions.ts` | Rewritten as `profile/guard.ts` |
| `src/content/friends.ts` | Split: `friends/grid.ts`, `friends/requests.ts` |
| `src/content/home.ts` | Split: `home/row.ts`, `continue.ts`, `playtime.ts`, `privacy.ts` |
| `src/content/homeGreeting.ts` | Rewritten as `home/greeting.ts`; text logic from `motd.ts` (look) |
| `src/content/homePlus.ts` | Split: `home/arrange.ts`, `home/develop.ts`, `home/early.ts` |
| `src/content/homeSections.ts` | Merged into `home/early.ts` |
| `src/content/pages/home.ts` | Dropped: only a list of imports; the core's route table replaces it |
| `src/content/peek.ts` | Rewritten as `peek/card.ts` |
| `src/content/peekGate.ts` | Rewritten as `peek/gate.ts` |
| `src/content/usertags.ts` | Rewritten as `profile/tags.ts` |
| `src/shared/bookmarkMove.ts` | Not used here. Goes to discover-chat (PLAN decision 12) |
| `src/shared/friendactions.ts` | Merged into `profile/actions.ts` and `profile/guard.ts` |
| `src/shared/friendcat.ts` | Merged into `data/cats.ts` and `friends/grid.ts`; export and import in `data/cats.ts` |
| `src/shared/friendcatUi.ts` | Split: `friends/grid.ts`, `organize.ts`, `bulk.ts` |
| `src/shared/friends.ts` | Split: `data/pins.ts`, `data/track.ts`, `friends/requests.ts`, `friends/bulk.ts` |
| `src/shared/home.ts` | Split over the `home/` files that use each part |
| `src/shared/homePlus.ts` | Split over the same three files |
| `src/shared/sectionHead.ts` | Dropped here: the UI kit's card head replaces it |
| `src/shared/trustedFriends.ts` | Merged into `profile/actions.ts` |
| `src/shared/usertags.ts` | Merged into `data/tags.ts` and `data/cats.ts` |
| `src/shared/usertagsApi.ts` | Merged into `data/tags.ts`; requests go through the core |
| `src/shared/usertagsUi.ts` | Merged into `friends/organize.ts` and `profile/tags.ts` |

## 6. Needs

As asked in phase 1. What is still open is in section 8.

### From core

1. Route table with a `document_start` module per page, and an event when the page, tab or hash changes without a reload.
2. Settings: read once, and a watch per setting id.
3. One shared DOM observer: scoped to an element, grouped per frame, ignoring our own edits, gone with its owner.
4. "Near the screen" helper that also works inside sideways scrollers.
5. Requests: joining of equal calls, "private" (never shared or cached across accounts), "fresh" (skip the cache), expected account, wait time from a 429, and a clear "outcome unknown" error for a write that timed out.
6. Current account id, cached and fresh.
7. Presence and names in batches of 100, shared with tiles, search and servers. An id counts as asked only once answered. Blank names are filled.
8. **Locked update of one account key**, as PLAN decision 2 promises. It must also cover extension pages (import), ping the worker, stop on a failed read, and be out of reach of page scripts. This is what fixes P3.
9. The "move old unscoped data once" step, with the same marks as today.
10. A cancel signal per view that also ends requests and waits (PLAN decision 9).
11. Lazy import of a module, once.
12. A runner for account actions in a row: gap, retry only on 429, stop, progress. Communities needs the same one, so it should not be built twice.

### From other areas, through their `public.ts`

- look: the Home layout model, the greeting messages.
- servers: playtime totals. communities: hover card data. avatar: outfit pictures. profile: the banned-friend reveal.

### What I give in `public.ts`

- Pins: read, watch, flip. Categories and titles: read, watch. Friend data: export and merge, for settings-ui.
- "Open the Organize popover for this person", loaded on call.

### From ui

Checked against `src/ui/api.ts` at `b1caaf6`.

- Used as they are: `mount`, `button`, `iconButton`, `toggle`, `checkbox`, `select`, `textField`, `searchField`, `openMenu`, `openPopover`, `confirm`, `toast`, `list`, `rollingNumber`, `skeleton`, `emptyState`, `progress`, `private`, `enter`, `exit`, `swap`, `collapse`, `reorder`.
- Missing or unclear:
  1. **`reorder` on Roblox's own lists.** I change CSS `order` and hiding, not the DOM. It must measure only children on screen, and must not remove or re-insert any.
  2. **Styles outside a shadow root.** Up to 190 tiles get a label inside Roblox's button. A shadow root per tile is too heavy. I need the tokens and the text fade as one light style sheet.
  3. **`badge` with the user's own colour**, for categories.
  4. **A chip that filters:** pressed state, count, wraps into "More".
  5. **Closed roots and the tests.** `confirm` is always closed, and the old scripts press its Yes. The test build needs a way in, or none of the account-action checks can run.
  6. `openPopover` must keep focus inside and give it back. The signature does not say so.

## 7. Test plan

### Old browser scripts that cover this area

Mine: `test/e2e-friendactions.mjs`, `test/e2e-friendcat.mjs`, `test/e2e-friends.mjs`, `test/e2e-friendtags.mjs`, `test/e2e-home.mjs`, `test/e2e-homeorder.mjs`, `test/e2e-peekyield.mjs`, `test/e2e-social.mjs`, `test/e2e-usertags.mjs`.

Others' scripts that also cover me: `test/e2e-bars.mjs` (the only browser proof for the seven `homePlus` settings), e2e-homelayout, e2e-motd, e2e-reveal, e2e-peekgroups-trusted, e2e-playtime, e2e-notify, e2e-tiles.

- They run on the owner's PC: `RX_OUT=<build> node test/<script>`. I run only the type check, unit tests and build.
- `e2e-usertags` reads live public Roblox data, logged out. It must not run from Cloud.
- No assertion change is planned. Selectors will change, for example those of the pinned row, which no longer holds copies.
- To add: a friends list with empty names. Without it, P1 stays invisible.

### Old unit tests

| File | What happens |
| --- | --- |
| `test/unit/friends.test.mjs` | Ported |
| `test/unit/friendcat.test.mjs` | Ported |
| `test/unit/home.test.mjs` | Ported |
| `test/unit/trustedfriends.test.mjs` | Ported |
| `test/unit/usertags.test.mjs` | Ported |
| `test/unit/friendinline.test.mjs` | Ported in part. It reads old source text, so that part must point at new files. Its bot and last-seen blocks belong to other areas |
| `test/unit/bookmarkmove.test.mjs` | Goes with `bookmarkMove.ts` to discover-chat |

All seven pass on 0.8.0 today. `test/unit/bars.test.mjs` belongs to look, but half of it tests `homePlus`. I write that half anew in my own folder.

### Missing unit tests (account actions and data loss)

Each names the break it catches.

1. Two edits of categories, titles or pins at once keep both. Break: an unlocked write.
2. An edit from an old view keeps a category made in another tab. Break: saving a whole state.
3. An empty name never replaces a known one. Break: P1.
4. A big sudden drop reports nobody; a small real loss is reported. Break: P5.
5. Removed people are forgotten with the notice off. Break: P4.
6. The confirm list follows the ids, not card text. Break: P2.
7. A bulk call that times out "may have worked" and is sent once. Break: a blind retry.
8. Bulk stops at an account switch, on 401 and on leaving.
9. Privacy: an account switch between two writes stops the second; half-done says which half.
10. A broken `rx.fc.view` gives the default view. Break: P6.
11. Import while an edit runs keeps both.
12. Data written by 0.8.0 loads and saves back unchanged.
13. A failed read, or saved data in an unknown shape, is left as it is. Break: P27.

### To check once on a real account

1. Are names in the friends list still empty? 2026-12-24: yes, in all 11 rows. Does it ever come back incomplete?
2. Does Roblox's profile menu stay open while our box is up?
3. Does cancelling a sent request through `unfriend` work?
4. Answered 2026-12-24: no, 404. Roblox asks `friends/find` with a type.
5. Which status words does Roblox send for friend and trusted status? 2026-12-24: `Friends` from both for a plain friend.
6. The Requests tab and profile button markup.
7. Does the Friends list element survive a page change? Selected people depend on it.
8. Does Roblox move between profiles without a reload?
9. Main-thread time on Home and Friends, old against new.
10. Does a click on a picture in the old pinned row do anything?

## 8. Status (phase 2)

**All 49 settings of section 1 are built and used in the code** (counted by script). All of them run on `rewrite`.

The hover card's starter went in once `core.js` had room (17,249 of 17,408 bytes). Its row takes 118 bytes, counted by hand, so about 40 are left.

### Needs from core

1. Room in `core.js`: done, repeated names are written once per list. About 40 bytes are left for everyone.
2. **`near` can miss its start.** It takes the first match and watches that one element. If Roblox replaces it before it comes near the screen, the feature never starts. Read in the code, not seen happening. Effect: no pins, tags or buttons on that visit. It should look for the next match.
3. **Two files with one name in an area overwrite each other without a word** (`requests.feature.ts` and a lazy `requests.ts`). The build should refuse that.

### Needs from ui

- **`openDialog` has no time limit on its fade-out.** `close()` removes the window only when the fade ends. Without frames it stays, unreachable (`inert`). Core's own leave has a 400 ms limit; the same here would do. Seen in `requests.browser.mjs` on 253e7af; not confirmed as the cause.
1. `reorder` on a parent that is not in the page removes all its children. I check `isConnected` first.
2. A popover should place itself again when its content grows (Organize, then "Manage categories").
3. `chip` has no colour dot. I use `button` with a dot from my own CSS.
4. `button` refuses `roblox-studio:` links, so "Edit in Studio" is a button that opens the link.
5. A hover card part (stays while the pointer is on it, steps aside for Roblox's cards) does not exist. Mine is in `peek/card.ts`.

### Bytes at page start (KB, all areas together)

| Page | New | Limit | 0.8.0 |
| --- | --- | --- | --- |
| Home | 36.8 | 66.4 | 132.9 |
| Friends | 23.9 | 70.8 | 141.6 |
| Profile | 62.3 without my three parts, about 63.1 with them (calculated) | 65.8 | 131.7 |

Read these honestly: the friends grid, the friends row and my profile parts wait for `near`, which the build does not count. They are on screen at nearly every visit, so they do load, right after the first paint. Before that change the Friends page counted 69.9 KB, and that is still about what a visit to it loads.

### Not checked

- **Nothing on real Roblox.** Home, the Friends page, requests and profiles were looked at once each in a mocked browser before the "no browser on Cloud" rule.
- **The hover card was never seen in a browser.** Its placing rules have unit tests, its look has not been checked.
- `friends.browser.mjs` passes on the PC (build 1549aaf). `home`, `requests` and `profile` each stopped once and are fixed, not run again yet. `hover` stopped on build 948f8c0 at Escape: the card opened again when the focus went back to its link. That fault was already fixed in 9fac3de, which that build does not have.
- The last small edits (forgetting unclear removals, the card's first placing) have no build or type check here.
- **No second agent reviewed the account actions and saved data**: helpers were stopped. I read them again myself and fixed one thing: a removal without a clear answer could later show up as "no longer your friend".
- Light theme, the privacy menu and its window: not looked at.

### Guesses, to check once on a real account

The address of the trusted friends list; that Roblox's unfriend call withdraws a request you sent; the status words for requests and trusted friends; button words are English only, so the Unfriend question, Cancel request and the place of Trusted friend do nothing useful in other languages.

### Browser scripts to run

After `node build.mjs --test`, with `RX_OUT=dist-test`, in `test/home-friends/`: `home`, `friends`, `requests`, `profile`, and `hover`.

- `home.browser.mjs` failed on "@kit" because that tile is outside the row's scroll box, and tiles nobody sees are not dressed. The product is right; the check now scrolls there first.
- Its later checks were read against the code too: the playtime text is now read inside its own layer, and places are read after the glide. Requests of other areas on the same page no longer fail my scripts; friend requests and errors of ours still do.

- All five run in steps now: a failed step prints `FAIL` with its error, the next one still runs, and the exit code is 1. A step that builds on a failed one fails too, so read the first `FAIL` first.

- `requests` stopped on 22f9d81 and 253e7af with the panel still there after the tab changed. On 253e7af it said: told to close, its fade never ended. The same closing passes in `e2e-friends`. **Guess:** the settings tab of a new install came up over ours, and a covered tab draws no frames. The old scripts close that tab first; my five checks do now too. If it stops again, its message says whether frames were drawn, how far the fade is, and which tabs are open. The panel now also closes when Roblox's cards change, and one whose code is still loading no longer opens on the wrong tab.
- `profile` counted two `following-exists` requests of the profile area ("Follows you"). It is a read that Roblox wants as a POST, so the mock answers it now; every other unanswered friends request still fails the script.
- Settings that flip while a feature runs (`on: { any }` does not restart it): Cancel request and trusted friend each follow their own setting. The Unfriend question reads its setting at the press. The Friends row and Continue already watched all of theirs. The requests panel follows the tag settings while it is open.

Old scripts: mine are done, see section 9. Partly mine: `e2e-homelayout`, `e2e-motd`, `e2e-reveal`, `e2e-peekgroups-trusted`, `e2e-bars`, `e2e-playtime`, `e2e-notify`, `e2e-tiles`. The new selectors:

| Old | New |
| --- | --- |
| `rx-rows-2`, `rx-rows-wrap`, `rx-fo*`, `rx-home-tile` | CSS on Roblox's own row, `data-rx-tile` |
| `#rx-pinrow`, `#rx-dev` | same ids, content in a shadow root |
| `.rx-fc-hide` | `li[data-rx-out]` |
| `.rx-fc-f`, `.rx-fc-n` | the Filter menu of `#rx-fc-bar` |
| `#rx-fc-pop`, "+ Category" menu, `.rx-fc-pbest`, `.rx-fc-ptitle` | one Organize box |
| `.rx-pill`, `.rx-panel`, `.rx-req` | "Sort and filter" button and a side window |
| `.rx-cancelreq`, `.rx-trust` | `[data-rx="cancel-request"]`, `[data-rx="trusted"]` |
| `#rx-peek.rx-show` | `#rx-peek:popover-open` |

### What works differently from 0.8.0

- `e2e-home` wants exactly one friends-list request. Now it is none, and one for names: the friends list sends empty names.
- The filters are one menu instead of a row of chips. Counts change without rolling.
- "Online", "In game", "Roblox Staff" and "Video Star" show no number until they are known, never 0.
- A card counts as banned by Roblox's own markup, not by the grey picture: moderated avatars have that picture too.
- If the Unfriend window can't load, nobody is removed and a message says so.
- The hover card shows status and your tags too, 12 worn items instead of 24, and opens with the keyboard.
- Private names in tooltips go away in streamer mode.

### Old unit tests: every assertion that is not there unchanged

| Old | What happened | Why |
| --- | --- | --- |
| `orderFriends`, `filterFriends`, `groupByTag` | dropped | no code used them |
| `togglePin` | now `togglePinned`; writes go through `setPin` | a double press can't undo itself |
| `runAction` | two unused arguments gone | |
| `runBulkUnfriend` block | replaced by tests of `removeFriends` and `test/core/helpers.test.mjs` | core's shared run: 3 repeats after a rate limit instead of 4, waits Roblox's own time or 30 s |
| `parseProfiles`, `PROFILE_BATCH` | dropped | "verified" comes from core's `person` |
| `chunk` | uses the number 100 | the constant is gone |
| `friendinline` guard check | reads `profile/friend-actions.ts` | the file moved |
| `friendinline` last seen and bots | with discover-chat and profile | not mine |
| `friendcat` settings import | with settings-ui | not mine |

### FEATURES.md and the parity file

To change there (section 1 has the reasons): the hover card is in this area; `home.continuePrivate` needs `playtime.track`; staff chips are not on Home; the requests panel opens at the side, not "bottom right" (the setting text is fixed).

## 9. Phase 3: the old browser scripts

All nine are adapted and pass `node --check`. They run in steps too: a wait that throws counts as one failed check (`step "..." ran to its end`) and the next part still runs. **None has run in this form.** Build with `node build.mjs --test`, then `RX_OUT=dist-test node test/<name>.mjs`:
`e2e-friendactions`, `e2e-friendcat`, `e2e-friends`, `e2e-friendtags`, `e2e-home`, `e2e-homeorder`, `e2e-peekyield`, `e2e-social`, `e2e-usertags`. The last one reads public Roblox pages, logged out, so it needs the internet.

### Gaps the old scripts found, now built

| Gap | Now | File |
| --- | --- | --- |
| Request tags stayed away when names came later | rows are painted again in place | `friends/requests-panel.ts` |
| An empty answer of the account lookup looked like "nothing known" | counts as failed, and the panel says so | `data/facts.shared.ts` |
| Back in "Manage categories" lost the keyboard's place | focus goes to that button | `friends/organize.ts` |
| Tags and button on a profile had two heights | both 28 px | `profile/tags.feature.ts` |
| Continue asked Roblox again after its switches went off and on | one visit id per page, so the answer is reused | `home/continue.feature.ts` |
| Player counts repeated a request Roblox had refused | each game is asked for once; later tiles wait out the pause | `home/counts.feature.ts` |
| A slow privacy answer opened its menu after you had moved on | a press anywhere, or Escape, takes the opening back | `home/privacy.feature.ts` |

Found by the PC's run of my own checks, or while reading them: the requests panel showed "User 201" until the names came (it now waits for them), and Escape inside the hover card gave the focus back to the link, which opened the card again.

Player counts now make their own request instead of sharing core's `experience`, because that one repeats after a rate limit.

### Assertions changed on purpose

| Script | Was | Is now | Why |
| --- | --- | --- | --- |
| friendactions, social | after Yes, Roblox's own Unfriend runs exactly once | exactly one unfriend request for the person in the question, and Roblox's button is not pressed | an old profile behind that button would lose the wrong friend |
| friendactions | name in the window's heading | in its text | decisions 11, 45 |
| friendcat | classes `rx-pop-in`, `rx-closing` | a running animation while it opens and closes | the kit moves it |
| friendcat | "Manage categories…"; three controls on a profile | "Manage categories"; tags and one "Organize" button | one box for everything |
| friendcat | the revealed name replaces Roblox's label | it stands beside the hidden label | profile's design |
| friends | a "No longer friends" box | a closed line that opens at a press | one main thing per view |
| friends | display names in the confirm | "@bo", "@dee" where both names are the same | names by id from Roblox |
| friends, friendtags | panel hidden on another tab | button and panel are gone | nothing stays behind |
| friendtags | one lookup for "verified" | none: the request itself says it. Batch size is checked on the account lookup | fewer requests |
| friendtags | mutual friends as a chip; "Staff" | in the row's text; "Roblox Staff" | one look for tags |
| home | exactly 1 friends-list request | 0, and exactly 1 for names | that list sends empty names |
| home | the playtime line is there at once | when the friends row is near | nothing loads before it is needed |
| home | "Top (30 days): …" | "Most played: …" | new words, same numbers |
| home | classes for the row's shape | the shape itself | it is CSS now |
| home | tooltip "Private experience", empty numbers | the word "Private" with a lock; no numbers | visible without a pointer |
| home | the current privacy option is disabled | it is ticked, and choosing it asks and sends nothing | kit menu |
| home | a refusal: at least one request | exactly one | stricter |
| home | the page moves old playtime to the account | nobody's old minutes show until the minute check has moved them | servers' area: one place moves them. The script runs that check with a stand-in for Roblox |
| peekyield | closed 100 ms after the pointer left | 350 ms | it fades out |
| social | a script's press on the pin saves it | it saves nothing; a real press does | page scripts are not trusted |
| social | the Organize button's `data-id` | the opened box shows that person's pin | the attribute is gone |
| social | no loose gear icon on a narrow card | two named buttons, both inside the screen | there is no gear |
| social | status alone skips the friends list | it skips names too | stricter |
| usertags | the tag's colour is in its text | on its dot; the text keeps 4.5:1 | kit tags |
| usertags | "Roblox has no chip" after 3 s | after the lookup landed | an empty row is removed, so waiting for it proves nothing |

New checks: the unticked privacy choice, "nobody's old minutes", a script's press on a pin, the player shown before the link changes, and no pin on another friend's card.

### Unsure

- `e2e-social` counts how often one tile is watched. Another area that watches the same tile would make it 2.
- `e2e-social` and `e2e-home` also touch communities, tiles and quick play. Their selectors come from those areas' Status and scripts.
- In `e2e-home`, "nothing unmocked" fails on any new request of another area on Home. That is meant: name it to me.
- The product changes above have had no build and no type check here.

### Arrows, Continue, quick privacy (features RoValra has too; 2026-12-21)

The code was written new in December 2026, from descriptions only: `../CLEANROOM.md`.
Built: `home.friendsArrows` (`home/arrows.feature.ts`), `home.continueRefresh` (in `home/continue.feature.ts`: a fresh read on return, at most once a minute; no answer leaves the order as it is).
- `home/privacybuttons.shared.ts` is the quick privacy of Home and of the top bar. A change in one shows in the other.
- The row holds whole tiles, a press is a full page (the kit's `pageRow`). Arrows only in the one-row layout. Roblox draws one friend per 110 px of its row and never the others (2026-12-24), so `sections.feature.ts` gives it a very wide row, cut off by the page, whenever you want more than that: other rows, arrows, an order of your own, pins.
- Test: `node test/home-friends/row-extras.browser.mjs`.
- Only on real Roblox: if its row scrolls by itself or already has arrows, and if its recently-played list is up to date when you come back.
