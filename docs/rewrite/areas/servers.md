# Servers, joining and playtime (`servers`)

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Phase 1 spec. No feature code exists yet. Reference: the old code at 0.8.0. Line numbers are from that code.

How to read the evidence labels:

- **[ran]**: reproduced by calling the old module in Node.
- **[read]**: seen in the code, not run.
- **Guess**: neither.

No browser script was run for this spec (Cloud rule). All 9 unit test files of this area pass on the old code.

## 0. Decide before building

The brief and the plan disagree with the code in these places. My default is in bold. I build the default unless told otherwise.

1. **Queue to join must run in a hidden tab.** The plan says nothing runs there. The user arms this queue and then does something else for up to an hour. **Keep it as the only exemption, only while armed.** Browsers slow timers in hidden tabs, so a check can come late. The launch then has no fresh click behind it. Whether Chrome lets it open Roblox is untested. The manual link stays as the fallback.
2. **Private server quick ticks (`servers.psQuick`) act with no confirm today.** The plan requires one. **Add a confirm.** The setting text says "right away", so that text changes too. This is a visible change.
3. **Server region may not work at all.** Roblox refused the lookup in the one signed-in check (2026-12-16). The changed User-Agent was never verified. It is also unknown if a lookup reserves a seat or disturbs a running game. **Port it last, off by default, in its own lazy file.** The simpler build is to drop it, but it is a row in `FEATURES.md`, so the owner decides. One signed-in check on the owner's PC answers it.
4. **Join code is split over two areas.** `psConfirm`, `tileButtons` and `tileHover` are join UI but belong to `catalog-buying`. **They call the launcher API in 5.3.** Moving them here would be cleaner. Two launchers must not appear.
5. **"Long lists render only what is visible" against the old test.** `e2e-servers` counts 24 cards, then 34 after Load more. The kit's `List` only creates rows on screen, so those counts would fail. **Keep pages of 24 real cards with `content-visibility: auto`.** Off-screen cards then cost no layout or paint.
6. **The kit draws in shadow roots.** Today a server card uses Roblox's own card markup and gets Roblox's CSS. That CSS does not reach into a shadow root. **Draw our own card from kit tokens**, close to Roblox's. Several selectors in `e2e-servers` change, the assertions do not.

## 1. Features

35 owned files, 22 settings. All ids and defaults stay as they are.

### Server list, on `/games/<id>`

| Setting | Default | What it does |
|---|---|---|
| `servers.enabled` | on | Replaces the public server list: cards, sort, filters, Load more, Refresh, countdown after a rate limit |
| `servers.health` | on | Health, ping and fps badges on cards |
| `servers.recent` | on | Servers you joined in this game, with Rejoin when the server is still loaded. Forget one, Clear all |
| `servers.friends` | on, login | Marks servers with friends. Shortcuts for friends who are not on the visible page |
| `servers.region` | **off**, login | City on cards, Show region, Show regions (10 per click) with Stop, Join closest |
| `servers.regionAuto` | on, child of region | Looks up cards as they scroll into view. 1 per 1.5 s, 12 per page |

### Quick join, on `/games/<id>`

| Setting | Default | What it does |
|---|---|---|
| `servers.quick` | on | Arrow next to Play: Random, Smallest, Fullest, Emptiest with at least N players |
| `servers.randomButton` | on, child of quick | Dice button next to Play |
| `servers.joinMode` | `roblox` | What Play itself does: roblox, random, smallest, fullest, closest. Never imported from a settings file |

### Private servers

| Setting | Default | Page | What it does |
|---|---|---|---|
| `servers.private` | on, login | `/games` | Private servers block: join, pin, hide, saved links, copy link, renewal line on your own |
| `servers.psFriends` | on | `/games` | Shows who can join your own server |
| `servers.psRegen` | **off**, acts | `/games` | New invite link, after a confirm |
| `servers.psQuick` | **off**, acts | `/games` | Active and Friends can join ticks |
| `servers.privatePage` | on | `/private-server/configure` | Read-only overview |
| `servers.privateManage` | **off**, acts | same | Rename, on/off, friends, remove a player, renewal. Each after a confirm |

### Launching elsewhere

| Setting | Default | Page | What it does |
|---|---|---|---|
| `discover.quickPlay` | on | `/home`, `/charts`, `/discover` | Play button on game tiles |
| `queueJoin.enabled` | **off** | `/users/*/profile` | Waits up to an hour for an open seat with a confirmed friend, then opens Roblox once. Never imported |
| `queueJoin.interval` | 15 | same | Seconds between checks, 5 to 60 in steps of 5 |
| always on | | all launches | One launcher and the "Opening Roblox…" notice |

### Charts

| Setting | Default | Page | What it does |
|---|---|---|---|
| `discover.roulette` | on | `/charts`, `/discover` | Pick a chart and a depth, spin, open a random game |
| `discover.simple` | **off** | same | Hides the title and filter pills |

### Playtime

| Setting | Default | Where | What it does |
|---|---|---|---|
| `playtime.track` | **off** | worker | Counts your play minutes, once a minute, per account |
| `playtime.chip` | on | `/games` | "Played 1.6 h this week" under the game title |
| always there | | options page | Playtime page: heatmap, totals, top games, recent sessions, account picker, export, delete |

### Missing in `FEATURES.md`

These exist in the code and must survive:

- Copy a link to an exact server.
- Sort by fewest, most, ping, fps, health.
- Hide full, near-empty and laggy servers. Min and max players. Friends only.
- Emptiest server with at least N players.
- Show regions in a batch, with Stop.
- Forget one recent server, clear them all.
- Playtime: export as JSON, account picker, delete per account.

### Gaps against `docs/rovalra-parity.md`

| RoValra feature | State |
|---|---|
| Region, uptime and version filters | Missing. Uptime and version need RoValra's backend. A filter on regions already looked up would be possible |
| Preferred region | Partial: Join closest uses ping, not a chosen region |
| Bulk private server actions | Missing. Not planned: many writes behind one click |
| Server totals, version, public playtime | Skipped: backend |
| Quick Play for private servers | Missing in the menu, they have their own block |

- The parity file has no row for `games.psConfirm` (owned by `catalog-buying`).
- The text of `discover.quickPlay` includes the keyword "search", but the code only loads on home, charts and discover. I keep the pages and ask for the keyword to go.

## 2. Data

### Extension storage (`chrome.storage.local`), shapes frozen

| Key | Shape | Limits |
|---|---|---|
| `roxtra.servers.recent@<uid>` | `{ "<placeId>": [{ id, t }] }` | 15 per game, 40 games |
| `roxtra.servers.private@<uid>` | `{ pinned: [], hidden: [], links: [{ placeId, url, name, at }] }` | hidden 200, links 100, name 60 characters |
| `rx.pt.m.YYYY-MM@<uid>` | `{ day: { universeId: minutes } }`, `"-1"` = other games, `"0"` = unknown game | 400 days, 80 games a day |
| `rx.pt.recent@<uid>` | `[{ u, rp, p, s, e, n }]` | 7 days, 1500, a gap over 4 min starts a new session |
| `rx.pt.games@<uid>` | `{ u: { rp, p: [≤4], t } }` | 300 |
| `rx.pt.meta` | `lastTick, lastOk, backoffUntil, backoffStep, lastPrune, status, statusAt, shards, shardScan` | one, all accounts |
| `rx.pt.names` | `{ id: { n, rp } }` | none today. New: 1000, oldest out |
| `rx.us.mig.sv`, `rx.us.mig.pt` | migration markers from the keys without an account | |

- Shared, not mine: `rx.us.last`, `rx.us.names`, `rx.us.users`, `rx.us.mark`.
- `chrome.storage.session`: `rx.pt.uid`, `rx.pt.csrf` (core).
- Alarm: `rx-playtime`, every minute, only while tracking is on.

### Page storage (page scripts can read and change it)

| Key | Shape | New design |
|---|---|---|
| `sessionStorage rx.servers.region` | server id to region answer, 300 | Keep. Validate the shape on read |
| `localStorage rx.servers.prefs` | `sort, hideFull, hideNearEmpty, hideLaggy, min, max, friendsOnly` | Keep. View settings only |
| `localStorage rx.servers.n` | N for Emptiest | Keep |

Export file: `{ format: "roxtra-playtime", version: 1, exportedAt, userId, days, recent, games, names }`. Unchanged.

### Messages

- `rx-open-playtime`: page chip to worker, opens the Playtime page. Sender id checked, burst of 3, then 1 per 5 s.
- `rx-changed { keys }`: a ping that storage changed.

### Network rule

`rules/region.json`, rule 1. It sets the User-Agent `Roblox/WinInet` on one request only: POST `gamejoin.roblox.com/v1/join-game-instance?rxdc=1`, started by `www.roblox.com`. `regionRule.ts` generates it at build time. The unit test proves it cannot match more.

### Roblox endpoints

| Endpoint | Used for | Limits and quirks |
|---|---|---|
| GET `games /v1/games/{place}/servers/Public?limit=100&sortOrder&excludeFullGames&cursor` | List, quick join | About 3 per minute. Ping and fps can be missing. No player tokens when logged out |
| GET `…/servers/Friend?limit=100` | Friends | Login. Its own limit |
| GET `games /v1/games/{place}/private-servers?limit=100&cursor` | Private block | Read at most 5 pages |
| GET, PATCH `games /v1/vip-servers/{id}` | Details. Body `{newJoinCode:true}`, `{active}` or `{name}` | Answers with the full server |
| PATCH `…/permissions` | `{friendsAllowed}`, `{usersToRemove}` | Answers with a part only |
| PATCH `…/subscription` | `{active, price}` | **Can charge Robux.** Answers with a part only |
| POST `thumbnails /v1/batch` | Heads by player token | 100 per request |
| GET `thumbnails` avatar-headshot, games/icons | Friends, playtime, roulette | |
| POST `gamejoin /v1/join-game-instance?rxdc=1` | Region | Status 22 = queue, 12 = private or refused. Refused live. The answer holds a join ticket: never store or show it |
| GET `auth /v1/client-assertion/`, POST `/v1/authentication-ticket` | Launch | One CSRF retry. Signed with the page's own key when there is one. 3.8 s budget, because a click counts for 5 s |
| POST `presence /v1/presence/users` | Tracker, queue | A friend can hide the server id |
| GET `friends …/statuses` | Queue checks the friendship once | |
| GET `apis /explore-api/v1/get-sorts` | Roulette | Paged, up to 10 pages |
| GET `apis /parental-controls-api … get-top-weekly-screentime-by-universe` | Chip | Top games only. A missing game means unknown, not 0. Cached 10 min |
| GET `games /v1/games?universeIds` | Names on the Playtime page | |

## 3. Rules and edge cases to keep

"unit x" is `test/unit/x.test.mjs`, "e2e x" is `test/e2e-x.mjs`.

### List and quick join

| Rule | Proof |
|---|---|
| No request before the Servers tab opens, then one public and one friends request | e2e servers |
| Sort and filter never cost a request. Min above max shows nothing and says why | unit servers, e2e servers |
| Unknown ping or fps sorts last and is not "laggy" | unit servers |
| Laggy: fps under 30, ping over 350, or two mediocre values | unit servers |
| Random: only servers with 2 free slots, laggy only when nothing else is left | unit servers, e2e servers |
| A server with 0 players is dead. Smallest skips it | unit servers |
| Random skips dead servers | **untested, and broken: 4.16** |
| A quick join costs at most one request, none when the answer is loaded | e2e servers |
| 429: buttons disabled, countdown, no second request | e2e servers |
| Recents: newest first, no doubles, Rejoin only when the server is still loaded | unit servers, e2e servers |
| Other accounts' recents, pins and links are never shown or changed | e2e servers |
| Play mode (`joinMode`) | **untested** |
| Ctrl, shift, meta and middle clicks go to Roblox | **untested** |

### Region

| Rule | Proof |
|---|---|
| Logged out: no button, no request | e2e servers |
| One request per click, body `{placeId, gameId}` | e2e servers |
| Batch: one at a time with a pause, 10 per click, Stop works at once | e2e servers |
| Automatic: 12 per page, stops after 3 misses in a row | unit regionrule. Not in a browser: **untested** |
| Unknown data centre says so, nothing guessed | e2e servers |
| The ticket never reaches the page or storage | e2e servers |
| A 429 is not remembered as an answer | e2e servers |
| A server error (5xx) is not remembered | **untested, and broken: 4.10** |

### Private servers

| Rule | Proof |
|---|---|
| Pin and hide exclude each other. A server without an owner id is not yours | unit servers |
| Saved links: roblox.com only | e2e servers |
| New link: confirm names the server and the result. One PATCH. Account checked again just before | e2e servers |
| Overview: only a GET until the option is on. Every write after a confirm that shows the request | e2e privateserver |
| Empty or unchanged name refused before the confirm | unit and e2e privateserver |
| Stop renewal says until when the server works | e2e privateserver |
| Start renewal of an expired server | **untested, and broken: 4.6** |
| Quick ticks, friends line | **untested** |

### Launching

| Rule | Proof |
|---|---|
| Launch string: fixed parts, every value encoded | unit robloxlaunch |
| One ticket per launch, one CSRF retry, never logged or stored | unit robloxlaunch |
| No ticket in time: open the plain `roblox://` link | unit robloxlaunch |
| Script-made clicks launch nothing | e2e gameoverview, tiles, queuejoin |
| The notice never says the game opened. It hides names in streamer mode | unit launchnotice, e2e streamer |
| The notice never takes the keyboard focus | e2e play-layout |

### Queue to join

| Rule | Proof |
|---|---|
| Friendship checked once. No checks before the click | e2e queuejoin |
| Hidden server id or a full server: keep waiting | unit and e2e queuejoin |
| Exactly one launch, then all checks stop | e2e queuejoin |
| Ends after 1 hour or 5 failures in a row. Waits double up to 5 min | unit queuejoin |
| Leaving the queue wins over an answer still on its way | e2e queuejoin |

### Playtime

| Rule | Proof |
|---|---|
| Only the user's own play counts. Not Studio, not the website | unit playtime, playtime-bg |
| Local dates, correct over clock changes | unit playtime |
| Two wakes within a minute count once | unit playtime-bg |
| Failures wait 2, 4, 8… min. Retry-After wins | unit playtime-bg |
| No account known: nothing is written | unit playtime-bg |
| Old data without an account moves to the first account seen, once | unit playtime-bg, e2e accounts |
| Delete removes one account only | unit playtime, e2e playtime |
| Delete during a tick | **untested** |
| Tracking on or off starts or clears the alarm | e2e playtime |

### Roulette

| Rule | Proof |
|---|---|
| Sponsored, double and id-less rows are out. No repeat of the last pick | unit roulette |
| Nothing is requested before it is opened, and charts are read once per visit | e2e roulette |

## 4. Known problems in the old code

### Account safety

1. **A page script can replace your invite link.** The Regenerate and its confirm button accept synthetic clicks (`src/content/servers.ts:772`, `:776`) [read]. Needs `psRegen` on.
2. **Quick ticks write with no confirm and accept synthetic changes** (`servers.ts:711-757`) [read]. Needs `psQuick` on.
3. **A page script can arm Queue to join**, which later opens Roblox (`src/content/queuejoin.ts:136`) [read]. Needs the setting on.
4. **The overview never checks the account again before a write.** That includes renewal, which costs Robux. The price is from page load (`src/content/privateServer.ts:101-108`) [read]. Roblox gets the price in the request, so a changed price should be refused. Guess: a switched account just gets a refusal, unless both can manage the server.
5. **A lost connection is reported as a refusal.** Every failure says "Nothing else was sent" and Renew works again (`privateServer.ts:106-108`) [read]. A renewal that did go through can be sent twice.
6. **After a paid renewal the card still says Expired** (`src/shared/privateServer.ts:134`) [ran]. This invites a second payment.

### Lost data and wrong results

7. **Pin, hide and remove save an old copy.** A link saved in another tab is erased (`servers.ts:669`, `:769`, `:770`, `:785`) [ran: 1 link became 0]. Recents have the same race (`:241-246`, `:591`).
8. **Play can do nothing.** With a play mode set, the click is taken from Roblox (`:396-401`). If a lookup is running or rate limited, nothing is joined (`:311`, `:323`) [read]. Guess: a paid game's buy button in the same box is taken too.
9. **Play mode is skipped with a per-game outfit.** That feature clicks Play again by script, and the handler ignores script clicks (`src/content/outfitpergame.ts:53`) [read].
10. **A server error in a region lookup is kept as the final answer** (`src/shared/servers.ts:480`) [ran].
11. **Two link formats, one accepted.** `roblox.com/share?code=…` can be saved but not copied for your own server: "No invite link yet" (`shared/servers.ts:536`) [ran]. Which format Roblox returns today is unknown.
12. **Typing a saved link loses the cursor** when server details arrive (`servers.ts:739-791`) [read].
13. **A double click launches twice** on Join and tile Play (`servers.ts:273-279`, `quickplay.ts`) [read].
14. **A slow lookup can outlast the click.** Requests may take 15 s, a click counts for 5 s (`src/shared/robloxLaunch.ts:178-181`) [read]. Guess: the browser then blocks the launch.
15. **The chip can appear after it was switched off.** Every change of any setting rebuilds it (`src/content/playtime.ts:52-70`) [read].
16. **Random can pick a dead server with 0 players** (`shared/servers.ts`, `pickRandom`) [ran].
17. **Server settings need a reload.** The list does not watch settings. New joins are missing from Recent until reload. One failed friends request removes all friend marks (`servers.ts:237`) [read].
18. **The Playtime page redraws itself every minute.** It closes an open account menu and drops the focus (`src/options/playtime.ts:145`, `:167`, `:188`) [read].
19. **The tracker undercounts.** One wake counts one minute, late wakes are lost [ran: 5 minutes became 4]. Kept as it is: counting the gap would invent minutes.
20. **Clock set back: the tracker can pause too long,** because the wait time has no upper limit (`src/background/playtime.ts:70`) [read].

### Slow paths and double work

21. **Every key in Min or Max rebuilds everything**: cards, friends, recents and private block (`servers.ts:490`, `:507`, `:598-621`) [read].
22. **12 detail requests redraw the private block 12 times** (`:656`, `:666`) [read].
23. **The whole server code loads on every game page**, even if the Servers tab is never opened. It is about 54.5 KB of the 143.6 KB game page script.
24. **The chip reads 14 months of data on every game page**, even when only the tooltip needs it (`content/playtime.ts:26-46`) [read].
25. **Tile Play writes styles, then reads layout, on every pointer move onto a tile** (`quickplay.ts:46-60`) [read].
26. **Roulette reads up to 10 chart pages in a row before anything works** (`roulette.ts:66`) [read]. If Roblox redraws the page after 12 s the banner stays gone (`:187`).
27. **One tracker minute costs** 7 storage reads, 3 writes and 2 cookie reads [read].
28. **Private servers are written twice**: reading, writing and renewal text exist in `servers.ts` and in `privateServer.ts`.
29. **The notice bar animates forever** (`src/shared/launchNotice.ts:31`), which the plan forbids.

### Tried, and no problem found

- A wrong far-future clock does not wipe playtime. Pruning only runs after a good answer from Roblox.
- The join ticket does not leak. Tests cover it.
- A page script that edits the region cache cannot inject HTML. Values become text.
- Merging and sorting 1000 servers takes 0.53 ms. The logic is not slow, the redraw is.

## 5. New design

### 5.1 Files

Folder `src/features/servers/`. Tests in `test/servers/`.

| New file | Job | Replaces |
|---|---|---|
| `public.ts` | The only file other areas may import | direct imports today |
| `launch/launcher.ts` | The one way to open Roblox | `launch.ts`, `robloxLaunch.ts` |
| `launch/ticket.ts` | Ticket and launch string | `robloxLaunch.ts` |
| `launch/notice.ts` | The notice | `launchNotice.ts` |
| `game/gate.ts` | Arrow, dice, play mode, waits for the Servers tab | part of `content/servers.ts` |
| `game/pick.ts` | Which server to join. No DOM | `shared/servers.ts` |
| `game/list.ts`, `game/card.ts` | List and cards | `content/servers.ts` |
| `game/serverModel.ts` | Parse, sort, filter, health | `shared/servers.ts` |
| `game/friends.ts`, `game/recent.ts` | Friend marks, recents | `content/servers.ts` |
| `game/region.ts`, `game/regionTable.ts` | Lookups, city names | `regions.ts`, `shared/servers.ts` |
| `game/regionRule.ts` | Rule for the build | `regionRule.ts` |
| `private/model.ts` | Parse, link checks, renewal text | both `privateServer.ts`, `shared/servers.ts` |
| `private/write.ts` | Every private server write | three places today |
| `private/block.ts`, `private/overview.ts` | The two views | `content/servers.ts`, `content/privateServer.ts` |
| `quickplay.ts`, `queue.ts`, `queueModel.ts` | Tile Play, queue | `quickplay.ts`, both `queuejoin.ts` |
| `roulette.ts`, `rouletteModel.ts` | Roulette, simple charts | both `roulette.ts` |
| `playtime/model.ts`, `store.ts`, `tracker.ts`, `chip.ts`, `page.ts` | Playtime | `playtime.ts` in shared, background, content and options |

### 5.2 What loads when

| Moment | Loaded | Old | Target |
|---|---|---|---|
| Game page start | gate | about 54.5 KB | 6 KB or less |
| Servers tab on screen | list, card, model | already loaded | 20 KB or less |
| Private servers opened | private block | already loaded | 7 KB or less |
| Region switched on | region | already loaded | 6 KB or less |
| Home or Charts start | tile Play listener only | about 4.7 KB | 1.5 KB or less |
| First launch | launcher, notice | about 10.5 KB | 7 KB or less |
| Settings off | nothing | part of the page script | 0 |

Old sizes are measured, minified. Targets are not measured yet and exclude shared kit and core code. The build must report both.

Main-thread work, at least twice as light:

- **Start:** one observer wait for the Play box. No list code to parse.
- **Filter, sort, new data:** cards are keyed by server id. Only changed cards are touched. Today all are rebuilt.
- **Private details:** only for cards on screen, one redraw per card.
- **Chip:** asks Roblox first. The 14 months are read only when Roblox has no number, or when the tooltip opens.
- **Tile Play:** one shared button, moved on hover. Read first, then write, once per frame.
- **Tracker:** one combined read and one combined write per minute.
- **Roulette:** Spin works after the first chart page. The chart menu fills when all pages are read.

### 5.3 The launcher

Other areas import only this, through `src/features/servers/public.ts` (plan decision 1). It has types and small functions, and the heavy parts load on demand:

- `launch(target, { event, notice })`: target is a game, a server, a private server or a friend. Returns `opened`, `fallback`, `blocked` or `duplicate`. "Opened" means the link was handed over, never that the game runs.
- `buildUri(target)`, `browserTrackerId()`, `ticketFrom()`, `validTarget()`: for the MCP worker code. No DOM.

Rules:

- A launch needs a real press, checked by the kit's `real`. The armed queue is the one exception.
- The same target within 2 s launches once. A different target always goes through.
- The lookup gets 4.5 s. After that the notice says "Found a server" with **Join now**, which is a fresh click.
- **Play never does nothing.** The gate takes the click only when it is ready. If no server is found or Roblox says wait, it opens a normal public join.
- The gate takes only Roblox's Play button, not a buy button with a price.
- Per-game outfit calls `launch` with the original press instead of clicking Play by script. That needs a small change on the `avatar` side.

### 5.4 Private server writes

One function for all six writes:

1. The user confirms in the kit's closed dialog.
2. Read the signed-in account again. Different: stop.
3. For renewal: read the server again. If the price cannot be read, or differs from the confirmed price, stop. Then go through the payment gate of `catalog-buying` (plan decision 10), which saves "payment started" before anything is sent.
4. Send once. Only a CSRF answer may repeat it.
5. Clear refusal: show Roblox's reason, allow another try.
6. **No clear answer: say "This may have worked."** Lock the button, read the server again, show what is true. ROXTRA never sends that renewal again on its own, even if the read still shows the old date, because Roblox may be late. The text points to Roblox's own form on the same page.
7. Success: read the server again and show the result.

- The gate keeps the lock per account, across reloads and tabs. One lock of my own covers the last read and the payment (section 8). Its rule for ending a lock must fit a monthly renewal: a renewal seen in a later read has to free the next one.
- The server id comes from the page address, or from Roblox's list answer. The name in the confirm comes from Roblox's answer for that id, never from the page (plan decision 11).

### 5.5 Storage writes

Recents, pins, hides and links change through one atomic update per key: read, change, write under a lock. The page never saves a copy it read earlier. Other tabs follow through the change event.

### 5.6 What it looks like and how it moves

All motion uses the kit. No feature writes its own transition. With reduced motion, things just appear.

**Play row**
- Dice and arrow sit flush with Roblox's Play button, same height. Space is reserved, so Play does not jump.
- The arrow opens a menu that grows from it. Four rows, plus a small choice for N.
- The dice shows the kit's busy state during a lookup.

**Server list**
- One quiet row on top: sort, a Filters button with a count, Refresh. Filters open in a popover, so the page starts clean.
- Card: up to 5 heads and "+N", player count with a thin bar, one health badge, Join. Ping, fps, region, server id and Copy link sit in a second, quieter line. Nothing that shows today gets hidden (plan decision 6).
- Join is a normal button. The one filled button in the view stays Roblox's Play.
- Loading shows 8 grey cards of the real size. They swap to real cards with a short stagger.
- Sort and filter glide cards to their new place. New ones fade in, removed ones fade out.
- Counts roll to the new number on Refresh.
- Rate limited: one calm line with a countdown, the buttons are disabled.

**Friends and recents**
- Friends are a short row above the list. Recents are a closed section with a count.
- Forget folds the row away.

**Private servers**
- One row per server: name, owner, Join. Pin, hide, copy and new link are in the row's menu.
- Pinning glides the row to the top. Hiding folds it away and shows "1 hidden".
- Ticks flip at once, ask for the confirm, and flip back on Cancel or a refusal.

**Private server overview**
- Name and status on top, facts in two columns, changes in one group below. The filled button is Copy link.
- After a write the changed value swaps in place.
- Renewal prices and the invite link are masked in streamer mode, here and in the private servers block.

**Launch notice**
- Bottom toast: game icon, name, where you are going, "Click here to join" and close. It slides up and leaves the same way.
- A thin progress line runs once. No endless bar.

**Queue to join**
- One card on the profile: one line of text, one button, a checking dot that pulses once per check.
- The status text swaps on change.

**Roulette**
- One quiet row under the filter pills. The dialog grows out of it.
- Spin: the dice turns once, icons pass for under a second, the result scales in. The pick is made at once, and a second press skips the show.

**Playtime chip**
- 12 px text in a reserved slot under the title. Fades in. Hover or focus shows the longer numbers.

**Playtime page**
- Four totals on top. Then the heatmap, then tabs for Top games and Recent sessions.
- Export and Delete are behind a menu at the account picker.
- The heatmap uses one colour in 4 steps. It is one tab stop with arrow keys and reads out the day.
- Range tabs glide the games to their new order and roll the numbers.
- A live tick only changes the numbers. Menus and focus stay.
- Delete uses the kit's confirm instead of the browser's box.

### 5.7 Every old file

| Old file | Fate |
|---|---|
| `src/assets/empty-playtime.svg` | Dropped. Made by an icon script. The kit's empty state replaces it |
| `src/background/playtime.ts` | Rebuilt as `playtime/tracker.ts` and `playtime/store.ts` |
| `src/content/playtime.ts` | Rebuilt as `playtime/chip.ts` |
| `src/content/privateServer.ts` | Merged into `private/overview.ts` and `private/write.ts` |
| `src/content/queuejoin.ts` | Rebuilt as `queue.ts` |
| `src/content/quickplay.ts` | Rebuilt as `quickplay.ts` |
| `src/content/roulette.ts` | Rebuilt as `roulette.ts` |
| `src/content/servers.ts` | Split into `game/*` and `private/block.ts` |
| `src/options/playtime.html` | Kept as a page at the same address `options/playtime.html`: tests and the chip open it |
| `src/options/playtime.ts` | Rebuilt as `playtime/page.ts` |
| `src/shared/launch.ts` | Merged into `launch/launcher.ts` |
| `src/shared/launchNotice.ts` | Rebuilt as `launch/notice.ts` |
| `src/shared/playtime.ts` | Rebuilt as `playtime/model.ts` |
| `src/shared/privateServer.ts` | Merged into `private/model.ts` |
| `src/shared/queuejoin.ts` | Rebuilt as `queueModel.ts` |
| `src/shared/regionRule.ts` | Rebuilt as `game/regionRule.ts`, used by the build |
| `src/shared/regions.ts` | Rebuilt as `game/regionTable.ts`, loaded only with region on |
| `src/shared/robloxLaunch.ts` | Split into `launch/launcher.ts` and `launch/ticket.ts` |
| `src/shared/roulette.ts` | Rebuilt as `rouletteModel.ts` |
| `src/shared/servers.ts` | Split into `game/serverModel.ts`, `game/pick.ts`, `private/model.ts` |
| `src/shared/waitin.ts` | Dropped. Core's page observer does this. `gameextras` and `plus` use it too |
| `test/e2e-playtime.mjs` | Used. Changes in 7.2 |
| `test/e2e-privateserver.mjs` | Used. Changes in 7.2 |
| `test/e2e-queuejoin.mjs` | Used, selectors only |
| `test/e2e-roulette.mjs` | Used, selectors only |
| `test/e2e-servers.mjs` | Used. Changes in 7.2 |
| `test/unit/launchnotice.test.mjs` | Ported to `test/servers/` |
| `test/unit/playtime-bg.test.mjs` | Ported |
| `test/unit/playtime.test.mjs` | Ported |
| `test/unit/privateserver.test.mjs` | Ported and extended |
| `test/unit/queuejoin.test.mjs` | Ported |
| `test/unit/regionrule.test.mjs` | Ported |
| `test/unit/robloxlaunch.test.mjs` | Ported and extended |
| `test/unit/roulette.test.mjs` | Ported |
| `test/unit/servers.test.mjs` | Ported and extended |

### 5.8 What other areas use from me

| Area | Uses |
|---|---|
| `discover-chat` | The tracker's minute check, to share one presence request. New: `rideAlong(rider)` |
| `mcp` | `private/model.ts` parser and name limit, `launch/ticket.ts` |
| `home-friends` | `playtime/model.ts` and `store.ts`, for the playtime strip |
| `catalog-buying` | The launcher, `pick.ts`, the server parser. I use their check for who owns a tile's Play button |
| `games` | Gives me the chip slot in the game overview |
| build | `game/regionRule.ts` |

## 6. Needs

### From core

1. Settings store with live changes, and defaults without a storage read at start.
2. Feature loader: match page and setting, lazy import, one `AbortSignal` that ends everything.
3. Request layer: one shared wait per endpoint after a 429, private cache per account, a "must be this account" option, a "fresh" option.
4. **Three clear outcomes from a write: done, refused, unknown.** A timeout or lost connection is unknown. Writes are never repeated on their own, except after a CSRF answer.
5. Signed-in user id, and a fresh read of it.
6. Per-account storage: the old migration, and the locked "read, change, write" helper from plan decision 2.
7. Page observer: wait for an element, inside a given parent, and again after Roblox redraws it. Element on screen as an event.
8. Thumbnail batches, with player tokens too.
9. Worker: alarms, checked messages, rate limit per sender, session values that survive a worker restart.
10. Build: the region rule file, the page `options/playtime.html`, a size report per lazy file.
11. The exemption for the armed queue in a hidden tab.

### From ui

Already in the kit: button, icon button, menu, popover, checkbox, select, number field, tabs, tooltip, confirm, badge, progress, rolling number, skeleton, empty state, disclosure, reorder, collapse, swap, private mask.

Missing or unclear:

1. **Toast with more than one line and a picture**, and a way to change it while it shows. For the launch notice.
2. **A way for tests to read and press a closed confirm.** `e2e-servers` and `e2e-privateserver` check its words and buttons.
3. Four heatmap colours as tokens, dark and light.
4. A list that reorders with `content-visibility` and keeps off-screen cards in the page (see 0.5). `reorder` may already do it. Not checked.
5. Button in Roblox's Play style, or its height and radius as tokens, so dice and arrow match.
6. A dice turn that runs once.

### From other areas

- `catalog-buying`: the payment gate, able to carry a private server renewal: account, server id, exact price, and a way to free the lock once a read shows the renewal.
- `avatar`: per-game outfit hands the press to the launcher (4.9).
- `look` (streamer mode): old masks list my class names. New UI uses the kit's `private`.
- Settings text owner: new text for `servers.psQuick`, and no "search" keyword on `discover.quickPlay`.

## 7. Test plan

### 7.1 Old browser scripts that cover this area

Build first with `node build.mjs`. Then on the owner's PC: `RX_OUT=dist node test/<name>.mjs`.

- **Mine:** `e2e-servers`, `e2e-queuejoin`, `e2e-playtime`, `e2e-privateserver`, `e2e-roulette`.
- **Others that touch my code:** `e2e-gameoverview` (dice, arrow, notice), `e2e-tiles` (tile Play), `e2e-home` (tile Play, playtime strip), `e2e-play-layout` (notice and focus), `e2e-streamer` (masks), `e2e-accounts` (playtime per account), `e2e-settings` (import blocks).
- Part A of `e2e-servers` loads a live Roblox page. It cannot run in Cloud.

### 7.2 Expected changes in old scripts

No assertion gets weaker. Each change is confirmed when the new script exists.

| Script | Change | Reason |
|---|---|---|
| `e2e-servers` | Card and list selectors | Cards leave Roblox's markup (0.6) |
| `e2e-servers` | "Every server is a Roblox card" becomes "every server is one card, badges inside" | The markup is the thing that changes. **Needs the owner's OK** |
| `e2e-servers` | Open Filters before the filter checks | Filters move into a popover |
| `e2e-servers`, `e2e-privateserver` | Confirm is found in the kit dialog | Closed root |
| `e2e-playtime` | Delete: the kit confirm instead of the browser box | New dialog |

### 7.3 Missing unit tests to write

Each must fail when its rule is broken.

**Money and account**
- Renewal: changed price stops it. Changed account stops it.
- Renewal: a timeout is "unknown", and a second press sends nothing.
- Renewal: the lock holds after a reload and in a second tab. An unreadable price stops it.
- Renewal of an expired server shows the new date.
- All six writes need a confirm. A script-made click or change sends nothing.
- Settings import cannot switch on play mode, the queue or any acting setting.

**Logins**
- Ticket: nothing in logs, storage or errors, also on the new late path.
- A region answer never passes the ticket on.

**Data loss**
- Two tabs: a pin in one keeps the link saved in the other. The same for recents.
- Every stored shape from 0.8.0 is read and written back unchanged.
- Delete during a tracker tick leaves nothing behind.
- Damaged values in storage are dropped, the rest stays.

**Launching**
- Double press is one launch. 25 quick random joins to different servers all go through.
- Lookup slower than 4.5 s offers Join now and launches once.
- Play mode: busy, rate limited and no match all end in a normal join.

**Other**
- Both invite link formats can be copied. Links to other sites are refused.
- A 5xx region answer is asked again.
- Random never picks a server with 0 players.

### 7.4 New browser checks for the owner's PC

- Play mode with each choice, also with a per-game outfit and on a paid game.
- Quick ticks: confirm, cancel, refusal.
- Typing a saved link while details arrive.
- Settings on and off without a reload.
- The Playtime page during a tick, with the account menu open.

### 7.5 Not known, and only a signed-in check can tell

- If the region lookup works, and what it does to a running game.
- If the browser opens Roblox after a slow lookup, or from the queue in a hidden tab.
- Which invite link format Roblox returns now.
- If a paid game's buy button sits in the Play box.
- The exact answers of Roblox for private server writes. The old tests use made-up ones.

## 8. Status (phase 3, 2026-12-21)

Sections 0 to 7 are the phase 1 spec. Where they differ from this section, this one is true.

**Built: all 24 feature lines of section 1, and the 7 under "Missing in `FEATURES.md`".** The gaps against RoValra in section 1 stay open, as written there.

### RoValra features (decision 48): 5 of 5 built, 2026-12-21

| Setting | Where | How |
|---|---|---|
| `games.joinInfo` | `launch/info.ts`, loaded by the notice | In the notice that was there: "Public server" takes the place of "Automatic server" or "Selected server", and a line with the ID comes when it is known. The ID after a normal Play is your own presence, asked at most 3 times after the press; an old server is never shown as the new one. No gamejoin request |
| `servers.psAutoFriends` | `private/created.feature.ts` | No page-world script. The browser's list of finished requests hints that a server was created; Roblox's own list, read before and after, says which one is new. The change is `private/change.ts`, as for the ticks |
| `discover.quickPlayPrivate` | `tiles/private.feature.ts`, `tiles/privateMenu.ts` | One of the tile buttons (`tileButtons` in `catalog-buying/public`) |
| `servers.privateBulk` | `private/bulk*.ts` | Core's `bulk`. Sends `{ active }` only. Before turning one on it is read again; expired, repriced or unreadable ones are skipped |
| `plus.psTooltip` | `private/plusPrice.feature.ts` | Near the price only, Plus members only |

Overlaps and how they are solved:
- **Game pictures:** the lock sits in the shared button set, bottom row, right end. Play stays large in the middle. The paid price tag is bottom left. With the tile buttons off nothing sits over the picture: the lock stands beside Quick play's own Play.
- **Inventory title:** the button stands beside "Browse inventory" through `titleButton` in `trades-money/public`, which now holds several. ROXTRA's page mode there (`inventory.redesign`) leaves them visible.
- **Private server price:** `hide.plusAds` must leave `.create-server-banner-text` alone; its builder knows.
- **Launch notice:** extended, not doubled. `e2e-play-layout` accepts both words now. A city the server list already wrote is not written again.
- **Private servers block, overview, quick ticks:** the same reader (`private/lists.ts`), pins, rules and confirm. The bulk run does not call `changeServer`: that one asks for each server.
- **Streamer mode:** server IDs and private server names are `servers` parts.

Guesses until a signed-in look: `POST games/v1/games/vip-servers/{universe}` creates a server; `privateServersTab=0` is "mine"; the inventory tab's hash holds `private-server`; `.create-server-banner-text .private-server-price`; `cloud/v2/universes/{id}` answers with the page's login; presence shows you your own server ID; whether turning a paid server on costs Robux.

Browser check: `extras.browser.mjs`, in two halves (`tiles`, `pages`) that can run side by side.

### Checked, and not checked

- Unit tests: `node --test test/servers/*.test.mjs`, 33 pass on the last full run in Cloud. After it only the account check in `queue/card.ts` and its browser line were added. Those two never ran. The same goes for the two new questions before removing a link and clearing recents.
- Browser scripts with mocks: `list`, `private`, `playtime` and `join` each passed once in Cloud, before later merges. They now run on the owner's PC only, and passed there on 2026-12-21: list 28, private 23, join 19, playtime 17. That was before the renewal fix below and the switch to the kit's `reorder`.
- Outside review, fault 5: two tabs could both send the same renewal. Fixed on 2026-12-21, tried in unit tests only (`pschange.test.mjs`). See "Renewal in two tabs".
- Nobody else reviewed the money, login and saved-data code. I reread it myself: `private/change.ts`, `private/io.ts`, `playtime/tracker.ts`, `playtime/store.ts`, `worker.ts`, `queue/card.ts`, `launch/*`. Found and fixed: the queue could open Roblox for another account when you switched while it waited.
- Never checked on the real site: everything in 7.5, and all selectors of signed-in pages.

### Scripts for the PC

`node build.mjs --test`, then `RX_OUT=dist-test node test/servers/<name>.browser.mjs` for `list`, `private`, `playtime`, `join`. `RX_SHOTS=<folder>` saves pictures.

Old scripts of this area: `RX_OUT=dist-test node test/e2e-<name>.mjs` for `servers`, `queuejoin`, `playtime`, `privateserver`, `roulette`. All five are rewritten for the new pages. On the owner's PC, build 253e7af (with the renewal fix): `e2e-playtime` 45, `e2e-roulette` 24, `e2e-queuejoin` 31, `e2e-privateserver` 25 all pass, and so do `list` 28, `private` 23 and `playtime` 17. `e2e-servers`: 130 pass, 6 failed. Three read a card that was still fading out. Two were on the tab without frames; for one of them, "Join smallest", that is a guess. One was the product: after a rate limit the menu on Play came back up to a second after the list. All six are changed since, not run yet. They go on after a part that stops now. `e2e-servers` part A loads one real game page, logged out: wait 45 seconds between runs, or set `RX_GAME_HTML`. These touch the area too: `e2e-gameoverview`, `e2e-tiles`, `e2e-home`, `e2e-play-layout`, `e2e-streamer`, `e2e-accounts`, `e2e-settings`.

### Different from the spec

- The picture notice is one line with a small picture and names.
- The queue asks Roblox who is signed in before it opens anything. Another account, or no answer: Roblox stays closed and a link says why.
- Playtime from before accounts were told apart is taken over by the minute check or the Playtime page, not by the label under the game title. A page on roblox.com may not move that many keys.
- Dice and arrow load the server code on the first point, focus or press, not at page start.
- Removing a saved private server link and clearing the recent servers ask first (decision 45). Forgetting one recent server does not.
- The label under the game title has a plain browser tooltip. The kit's would cost 10 KB at page start.

### Renewal in two tabs

- The last read and the payment are one step under a browser lock per server. A second tab is told that another tab is renewing. It does not wait.
- The order carries `since`: the time before the reading behind the confirm. The payment record refuses a renewal when the same one was paid after that. This is earlier than the last read on purpose: Roblox may still show the old state right after a payment.
- The lock belongs to roblox.com, so a page script can hold it or take it away. Held: nothing is paid. Taken away: `since` still stops the second payment.
- After "paid a moment ago" the server is not shown as expired.

### Names in a question

The confirm for active, friends and link took the game's name from the page title, which any page script can change (outside review). Server and game now come only from Roblox's answer about that server id. A missing name shows as an id. Tried in a unit test only.

### Stops on the PC, build 3fa074d

| Script | Stop | Cause | Now |
|---|---|---|---|
| playtime | Pressing the label opens nothing | Product: `ctx.place`'s exit hides the element, and the label was placed again while still hidden | Core clears the mark now. The script checks that you can see it |
| queuejoin | The manual link, then the queue | Test (from reading): the script-made click stayed inside the shadow root, so nothing kept the page from opening a `roblox:` link, and Windows asked over the page | The click is composed, like a real one |
| roulette | A result beside the dice | Test (from reading): it looked from outside, after the show was over | The page writes down the order and the time |
| servers | Escape leaves the menu on Play open, on the live page only | Test (from the printed state): Escape did close it, but the tab drew no frames, so its fade never ended. A fresh install opens the settings in front of it | The script closes that tab first |

### Gaps the old scripts showed, built in phase 3

- **Escape closes the "Opening Roblox…" notice again.** Not while a menu is open: then it closes the menu.
- **The roulette comes up when the page loads with Simple Charts on.** It waited for the page title, which Simple Charts hides.
- **Automatic region lookups ask only for cards that are really on screen.** They also asked for cards up to 300 px below it.
- The playtime label leaves its old place before it takes the new one, when the overview strip is switched on or off.

### Old checks that changed

Selectors, click paths and waits changed wherever the page did: own cards, kit menus and windows, everything in a shadow root. These checks now expect something else:

| Script | Old check | Now | Why |
|---|---|---|---|
| servers | Cards in Roblox's markup | A whole own card: count, gauge, Join, badges | 0.6 |
| servers | Panel is in the page before the tab opens | It is not there, and nothing is asked | Loads with the tab, 5.2 |
| servers | Arrow is flush with Play | Dice and arrow, each flush with the one before | The dice is on by default |
| servers | A friend's server is a full card | One line with players and one Join link | New design |
| servers | At most 2 list builds | Exactly 20 cards made for 20 servers | Cards are kept now; stricter |
| servers | Region answer has an icon named "US" | The text "US · Seattle, United States" | New design |
| servers | Region button's tooltip | New words, same promise: it does not start the game | Wording |
| servers | "Could not create" after a changed account or a lost connection | Account: nothing was changed. Connection: "No clear answer … may have worked" | After a lost answer nobody knows |
| servers | Remove a saved link, Clear recents: at once | Both ask first; checked that nothing is gone before the yes | Decision 45 |
| servers | Lookup mock takes any token | Only its own | The page's own token now goes along |
| playtime | Accounts listed by id | Signed-in account first | settings-ui's account bar |
| playtime | 5th number "played days" | "Played on 1 day" above the year | New design |
| playtime | Label right under the title | In the overview strip; right under the title when that is off | games' strip has a place for it |
| playtime | Label: weight 600, line 12 px, page font | 12 px, and weight, line and font of the kit | The shared chip style is gone |
| playtime | Class for the streamer blur | `data-rx-private="roxtra"` | Core's masking |
| playtime | Browser's own delete question | ROXTRA's window, which names the account | Kit confirm |
| privateserver | Change buttons are not in the page while read-only | None can be seen | Drawn once, then hidden |
| roulette | Banner and button have Roxtra classes for compact | The words are hidden, the button stays | New design |
| `notice` (unit) | An unknown streamer preset shows names | It hides them | The core's rule |
| `playtime-bg` (unit) | Alarm with `delayInMinutes` | Only `periodInMinutes` | The core sets alarms |

### Needs

- **settings-ui:** the text of `servers.psQuick` in `text/games.ts` says "Each click takes effect immediately". Every tick asks first now.
- **avatar:** the per-game outfit should start the game through `pressPlay` from `servers/public`, so a play mode still counts.
- **FEATURES.md:** add the 7 lines from section 1. The private server ticks now ask first.

### Private parts (streamer mode)

- `friends`: friends' names and faces on cards, in the notice, in the queue card and on private servers.
- `servers`: names, owners and saved links of private servers.
- `robux`: the renewal price where it is masked today.

### Bytes at page start

All areas together, KB, from the last build in Cloud on 2026-12-21.

| Page | 0.8.0 | Limit | Now |
|---|---|---|---|
| game | 182.8 | 91.4 | 79.6 |
| charts | 122.3 | 61.2 | 49.0 |
| private server | 43.1 | 21.5 | **21.1, close** |
| profile | 131.7 | 65.8 | 62.2 |
| home | 132.9 | 66.4 | 36.8 |
