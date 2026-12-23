# Communities and creator tools

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Owner key: `communities`. Status: built, see section 10. Sections 0 to 9 are the phase 1 spec; where they differ from section 10 or from the decisions in DECISIONS.md, those win. Old code read at 0.8.0 (`8921a19`).

How each claim was checked:

- **ran**: I ran the old module (bundled with esbuild, network and page faked) and saw the result.
- **read**: I followed the code path. Not run.
- **Guess**: not checked. Nothing here was checked on the live site.

## 0. Problems with the brief, read first

1. **Four files are in the wrong area.** They hold no community feature. The build is simpler if the area that calls them writes them:

   | Old file | Only used by | Proposal |
   |---|---|---|
   | `shared/userPicker.ts` | Playtime (`servers`) and Activity (`settings-ui`) option pages | `settings-ui` |
   | `content/copyUniverse.ts` | the right-click copy helper (`profile`) | `profile`: one GET through the core request layer, no file of its own |
   | `options/moderationLink.ts` | the Accounts option page (`accounts`) | `accounts`: one inline link |
   | `content/createStore.ts` | nothing here; it is the item download code on another host | `items` |

   Until the lead decides, I keep them and they stay in section 1.
2. **There is no moderation page.** The brief says my FEATURES rows include "the banned and moderation pages". FEATURES has no such row and the code has none. All that exists is a "Sign in on Roblox" link on the Accounts option page.
3. **`test/e2e-peekgroups-trusted.mjs` is mine but half of it is not.** Lines 65-102 test the Trusted friend control and the card is drawn by `content/peek.ts` (`home-friends`). I supply the card's data only.
4. **`test/e2e-banned.mjs` case 1 calls live Roblox** (lines 22-62). PLAN says tests use mocks. It needs a recorded copy, or it stays a check on the owner's PC.
5. **Shadow roots break the yardstick.** The kit draws every confirm in a closed root, and the rest in open ones. Playwright locators see into open roots, not closed ones. `document.querySelector` inside `page.evaluate` sees into neither, and the old scripts use it a lot. The foundation needs one test-only way in, or the confirm assertions cannot run at all.
6. **The kit cannot draw everything here.** Our pills and badges sit inside Roblox's own rows and use Roblox's own classes. A shadow root loses those classes. They stay in the page's own DOM, with the kit's `real()` guard on every press.
7. **Credits must survive.** `groupadmin.ts`, `groupConfig.ts` and `peekGroup.ts` say they derive from RoGold (used with permission, outside our GPL grant). The new code still uses the same audit action list and permission labels, so the new files keep those source lines. What came from RoValra was written new in December 2026, with weights of its own (`../CLEANROOM.md`).

## 1. Features

Setting defaults come from `src/shared/settings.ts`. C = `/communities/<id>` and `/groups/<id>`, with or without a locale prefix.

| # | Feature | Setting | Default | Pages |
|---|---|---|---|---|
| 1 | Creation date under the owner's name | `groups.createdDate` | on | C |
| 2 | Place visits pill, all public games added up | `groups.placeVisits` | on | C |
| 3 | Funds pill, only if your role may see funds; links to Revenue | `groups.fundsPill` | on | C |
| 4 | Hidden games window: sort, show all, 48 at a time | `groups.hiddenGames` | on | C |
| 5 | Member check for likely bots, newest 100 / 300 / 500 | `groups.memberCheck` | on | C |
| 6 | Page layout: order and hide sections, before first paint | `groups.layout` | on | C |
| 7 | "Edit layout" editor, one layout for all or "Only for this community" | `groups.layout` | on | C |
| 8 | Communities list tools: search, sort, owned first, pins, compact | `groups.listTools` | on | C, `/communities` |
| 9 | Role / Owner badge, member count, funds and quick links on list rows | `groups.listTools` | on | C, `/communities` |
| 10 | Folders and own order in the list; drag, Alt+Up / Alt+Down | `groups.folders` | on | C, `/communities` |
| 11 | Your pending join requests at the end of the list | `groups.pendingRequests` | off | C, `/communities` |
| 12 | Leave several communities (acts on the account) | `groups.bulkLeave` | off | `/communities` only |
| 13 | Configure tools, Members tab: role filter, search, last online, CSV | `groups.configTools` | on | `/communities/configure?id=` |
| 14 | Configure tools, Roles tab: counts, ids, permission table, compare, CSV | `groups.configTools` | on | same |
| 15 | Agent JSON and "Share with MCP" for two picked roles | `groups.configTools` | on | same (share: Chromium only) |
| 16 | Configure tools, Audit log tab: filters, search, CSV | `groups.configTools` | on | same |
| 17 | Configure tools, Revenue tab (view owned by `trades-money`) | `groups.configTools` | on | same |
| 18 | Bulk role change and bulk exile (acts on the account) | `groups.configBulk` | off | same |
| 19 | Creator dashboard: experiences, totals, sort, filter, CSV | `creator.enabled` | on | `/my/account` |
| 20 | Dashboard money: your totals and DevEx value; community funds, pending, revenue, recent transactions | `creator.enabled` | on | `/my/account` |
| 21 | Gear menu item (drawn by `accounts`, opens 19) | `creator.gearItem` | on | every page |
| 22 | Banned profile: redirect from Roblox's error page | `banned.profile` | on | `/request-error` |
| 23 | Banned profile page: header, 3D avatar and worn items, friends, groups, games | `banned.profile` | on | `/banned-users/<id>/profile` |
| 24 | Rebuilt portrait in that header | `friends.revealBanned` | on | same |
| 25 | Banned player as first People search result | `search.bannedUsers` | on | `/search/users` |
| 26 | Community hover card data (card drawn by `home-friends`) | `peek.groups` under `peek.enabled` | on | every page |
| 27 | Download button on Creator Store and creations pages | `item.assetTools` | on | `create.roblox.com` |
| 28 | "Copy universe ID" lookup | none | on | every page, on a click |
| 29 | "Whose data" picker | none | on | Playtime and Activity option pages |
| 30 | "Sign in on Roblox" link for a moderated account | none | on | Accounts option page |

### Compared with FEATURES.md and the parity table

- In the code, missing in FEATURES.md: 27 (FEATURES names item pages only), 29, 30.
- In FEATURES.md, missing in the code: nothing.
- FEATURES says "funds of communities you own". The code reads the first 8 owned only.
- FEATURES says the dashboard checks "up to 25 other communities". True, but the page then claims there are no others (bug 9).
- Parity rows in my table (`docs/rovalra-parity.md`, Communities): all 11 exist and all are covered above.
- Parity gaps next to my area, not mine to close unasked: community funds in the top bar (`GroupFundsEnabled`, partial), community filters on profiles (`groupFiltersEnabled`, missing, owned by `profile`), community joined date (skipped: Roblox does not publish it).

## 2. Data

### Storage. Keys and shapes stay exactly as they are

| Key | Where | Shape | Limits |
|---|---|---|---|
| `roxtra.communityLayout` | `storage.local`, all accounts | `{v:1, global:{order,hidden}, per:{"<id>":{order,hidden}}}` | 50 own layouts, 40 keys a list, key pattern `KEY_RE` |
| `rx.groups.org@<userId>` | `storage.local`, per account | `{v:1, top:(communityId or folderId)[], folders:{id,name,ids,open}[]}` | 30 folders, 3,000 ids, name 40 characters |
| `rx.groups.list@<userId>` | `storage.local`, per account | `{v:1, pins:number[], sort, ownedFirst, compact}` | 50 pins; sort is default / name / members / role |
| `rx.groups.cfgOpen@<userId>` | `storage.local`, per account | boolean | |
| `rx.us.names` | `storage.local`, all accounts | `{"<userId>":{n,u}}` | shared with `accounts`; feature 29 |
| `rx.bp.<tabId>` | `storage.session` | `{uid,t}` | used once, trusted for 20 s |
| `rx.cl` | the page's `localStorage` | `{on, cfg}` copy of the layout | no account data; the page can change it, so it is cleaned on read |

### Messages and events

- `rx-take-profile-visit`: page to worker, answers `{uid,t}` or null. The worker keys it by the sender's tab.
- `MCP_SHARE` with a role snapshot: page to worker. Snapshot shape `roxtra.roleCompare` version 1 is read by `scripts/agent.mjs` and must not change.
- `roxtra:open-creator`: page event from the gear item. Opens a read-only window, so a hostile page can only annoy.
- `?roxtra=creator` on `/my/account`: removed from the address after use.
- CSV and JSON file names and column headers are public formats. They stay the same.

### Roblox endpoints

GET unless noted. "Not checked live" means the shape comes from other extensions' code.

| Endpoint | Used for | Limits and quirks |
|---|---|---|
| `groups/v2/groups?groupIds=` | creation date | takes a list |
| `groups/v1/groups/{id}` | hover card | no creation date in it |
| `groups/v1/groups/{id}/membership` | role and permissions | logged-in only |
| `groups/v1/groups/{id}/settings` | are funds public | optional; failure means "unknown" |
| `groups/v1/groups/{id}/roles` | roles | several entry roles can share the lowest rank |
| `groups/v1/groups/{id}/roles/{role}/permissions` | permission table | one call per role; 403 for roles you may not see |
| `groups/v1/groups/{id}/users`, `.../roles/{role}/users` | members | 100 a page, newest first, no join date |
| PATCH / DELETE `groups/v1/groups/{id}/users/{user}` | role change / exile, and leaving (own id) | writes; never run live |
| `groups/v1/groups/{id}/audit-log` | audit log | 100 a page; `actionType` filter |
| `groups/v1/users/{id}/groups/roles?includeLocked=true` | list badges, dashboard, leaving, banned groups | not paged |
| `groups/v1/user/groups/pending` | pending requests | shape is a guess, parsed loosely |
| `economy/v1/groups/{id}/currency` | funds | 401/403 without the role |
| `economy/v1/groups/{id}/revenue/summary/{day,week,month,year}` | revenue | lower case periods; `transaction-totals` wants `Day`, `Week`... |
| `transaction-records/v1/groups/{id}/transactions` | recent transactions | 25 here; payouts arrive positive and are flipped |
| `economy/v1/developer-exchange/info` | DevEx rate | logged-in only |
| `games/v2/groups/{id}/gamesV2?accessFilter=1 or 2` | visits, hidden games | 50 a page; 1 = all, 2 = public |
| `games/v2/groups/{id}/games?accessFilter=2&limit=100` | hover card visits | first 100 only |
| `games/v2/users/{id}/games?accessFilter=Public` | banned user's games | 50, one page |
| `develop/v1/user/universes`, `develop/v1/groups/{id}/universes` | dashboard list with private games | refused without a role; not checked live |
| `games/v1/games`, `games/v1/games/votes` | playing, visits, votes | 50 ids a call |
| `games/v1/games/{id}/favorites/count` | favourites fallback | one id a call, at most 30 |
| `thumbnails/v1/...` icons and headshots | pictures | 100 ids a call; can answer "Pending" |
| POST `presence/v1/presence/users` | last online | reads only; Roblox often leaves the time out |
| POST `users/v1/usernames/users` with `excludeBannedUsers:false` | banned search | reads only |
| `users/v1/users/{id}`, `friends/v1/users/{id}/friends`, `.../friends/count` | banned page | a count of 0 may only mean "hidden" |
| `avatar/v1/users/{id}/avatar` | banned page items | Roblox blocks banned users' own pictures |
| `economy/v2/assets/{id}/details` | create.roblox.com download | |
| `universes/v1/places/{id}/universe` | copy universe id | |

## 3. Rules the old code handles

Test names: `u/x` is `test/unit/x.test.mjs`, `e/x` is `test/e2e-x.mjs`. I ran all ten unit files: all pass. I did not run the browser scripts (Cloud rule).

### Acting on the account

| Rule | Proof |
|---|---|
| Bulk leave is off by default; nothing is sent before the confirm | `e/groupextras` 294-314 |
| Owned communities are never offered for leaving | `u/groupextras`, `e/groupextras` 302, 320 |
| Leaving is one at a time, 1.5 s apart, waits after a 429, reports who failed | `e/groupextras` 319-326 |
| Cancel keeps the selection | `e/groupextras` 314 |
| A script's click on the leave confirm does nothing | untested |
| Closing the leave window stops the run | untested |
| Bulk tools need the setting and an on-page tick that starts off on every load | `e/groupconfig` 96, 121 |
| Never you, the owner, or anyone at or above your rank; no role at or above your own | `u/groupadmin`, `e/groupconfig` 123-125 |
| The confirm names the exact count and who is skipped | `e/groupconfig` 131, 149 |
| Writes at least 1 s apart; Stop ends the run | `e/groupconfig` 139, 155 |
| At most 500 members a run | untested |
| The signed-in account is asked again before every write | untested for writes (tested for Agent JSON, 194) |
| Agent JSON: only two picked roles, no member data, fixed at click time | `u/groupadmin`, `e/groupconfig` 179-194 |

### Communities page and list

| Rule | Proof |
|---|---|
| Saved order is there in the first frame; other tabs untouched | `e/communitylayout` 178, 200-202 |
| Only safe key shapes ever reach the CSS | `u/communitylayout`, `e/communitylayout` 230 |
| Sections Roblox adds later go below the placed ones; keys not on this page are kept | `u/communitylayout` |
| Roblox's nodes are never moved | `e/communitylayout` 170 |
| Panel stays clear of the chat bar | `e/communitylayout` 144 |
| A community missing from Roblox's list is never dropped from a folder | `u/groupfolders` |
| Every community Roblox shows is drawn exactly once | `u/groupfolders`, `u/grouplist` |
| Deleting a folder keeps its communities | `u/groupfolders`, `e/groupextras` 216 |
| Folders are per account | `e/groupextras` 209 |
| Roblox's one-row "Primary" list is left alone | `e/communitylayout` 249 |
| No second "Owned" or member count where Roblox prints one | `e/groupextras` 239-240 |
| Our search box hides when Roblox has its own | `e/communitylayout` 246 |
| Pressing the star must not move focus (the click would open the community) | `e/communitylayout` 262 covers the pin, not the focus cause |
| No `transform`, `filter` or `contain` on the sidebar or its parents: the fixed list would jump onto the header | `e/groupextras` 35, 143, 196, 264 |
| Visits load only when the pill row is on screen | untested |
| No funds request without permission | `e/groupextras` 114 |
| Pending requests: one call, none when off | `e/groupextras` 140, 237 |

`e/groupextras` 42 says "folders are OFF by default". The default has been on since 2026-12-20. The check passes only because that page is logged out.

### Configure, dashboard

| Rule | Proof |
|---|---|
| Only the membership call before the tools are opened | `e/groupconfig` 86 |
| Tabs shown only for what your role may see | untested for a lower role |
| A permission Roblox did not send is "?", never "No" | `u/groupadmin` |
| Repeated page cursor ends the loop | untested here (tested for banned rows) |
| Plain `/my/account` costs no request | `e/creator` 89 |
| Private games tagged; archived ones left out; refused listing falls back to public with a note | `e/creator` 100, 113, 153 |
| Money section vanishes on 401/403 for funds and revenue | `e/creator` 173 |
| Creator income leaves out bought Robux, stipends and trades | `u/creator`, `e/creator` 130 |
| CSV cells that start a formula are defused | `u/creator` |
| Dashboard sends only GET, only to Roblox | `e/creator` 231-232 |

### Banned

| Rule | Proof |
|---|---|
| Redirect only for a visit under 20 s old, used once, and only when Roblox says banned | `u/banned`, `e/banned` 111, 157-160 |
| Opening the page for a player who is not banned says so | `e/banned` 167 |
| Friends and groups load near the screen, once; a refusal is never asked again | `u/bannedviews` |
| "Hidden", "empty" and "rate limited" have different words | `u/bannedviews` |
| A late answer never paints over a newer page of cards | `u/bannedviews` |
| Pictures only from Roblox's image host | `u/bannedviews`, `u/creator` |
| The letter stays until the rebuilt portrait has loaded | `u/bannedportrait`, `e/banned` 141, 248 |
| Banned search card is put back after a React redraw | `test/e2e-navsuggest.mjs` 202-213 (owned by `discover-chat`) |

## 4. Known problems in the old code

### Bugs, worst first

1. **Stop can fail to stop a bulk exile.** `content/groupConfig.ts:200` sets `stopped = false` on every list load. The role filter (`:262`) stays usable during a run and starts one. Press Stop, change the filter, and members keep being removed. **ran:** 6 members picked, Stop pressed after 1. With the filter change all 6 were exiled. Without it, 1.
2. **Two bulk runs at once.** The same load sets `busy = false` (`:214`), so a second run can start beside the first. **ran:** 12 deletes for 6 members, the smallest gap 351 ms instead of 1,100.
3. **Folders can be wiped.** `content/groupList.ts:89` turns a failed read into "no folders". The next click saves that over the real ones (`:97`). **read**
4. **Two tabs overwrite each other's folders and pins.** `groupList.ts:97-98` write the whole object from memory, with no lock and no listener. The last tab wins. **read**
5. **Bulk writes do not check the community on screen.** `groupConfig.ts:244` checks the account only. The tools mount once (`:438`), and `groupextras.ts:474-475` treats list and Configure pages as the same route (both id 0). If Roblox ever changes `?id=` without a reload, the tools act on the first community. Opening Configure from the bare list without a reload shows no tools. **read**; whether Roblox navigates that way is unknown.
6. **Stop waits out a rate limit.** `shared/friends.ts:213` sleeps the full `retry-after`, however long. **ran:** Stop at 0.2 s, runner ended at 4 s with a 4 s limit.
7. **A write that timed out is reported as "failed".** `groupextras.ts:438` and `groupConfig.ts:253`. The member may be gone or the community left. PLAN wants "unknown". **read**
8. **Closing the leave window mid-run hides the result.** A click on the backdrop stops it and says nothing about what was already left (`groupextras.ts:156`, `:433`). **read**
9. **"No other communities share money with you" can be false.** Only 25 are checked (`content/creatorUi.ts:213`) and a failed check counts as "no" (`:221`, `:224`). The button then stays disabled. **read**
10. **Wrong numbers instead of "unknown" in the dashboard.** When the details call fails, playing and visits show 0 (`shared/creatorApi.ts:55-57`). **ran**. The totals add those zeros up.
11. **The same failure causes more calls.** Missing details look like missing favourites, so up to 30 extra requests go out while Roblox is limiting us (`creatorApi.ts:63`). **ran:** 60 games, 60 ids asked, capped at 30.
12. **Any listing error reads as "public only".** `creatorApi.ts:46` catches a rate limit or timeout like a refusal and drops pages already read. **read**
13. **The rate limit message never shows in the money views.** `shared/creatorFinance.ts:36` looks for "429" in the text, but the error text has none. An id containing 429 triggers it by accident. **ran**
14. **"All clear" after a failed member check.** If headshots do not load (`groupextras.ts:294`), the result still says "Nothing suspicious found." **read**
15. **"0% liked" for games without votes or with failed stats.** `shared/groupextras.ts:36`, shown at `content/groupextras.ts:213` and `:249`. **ran**
16. **Dragging in a sorted list rewrites your own order.** The drop saves the order as drawn (`groupList.ts:320`, `:382`). Nothing seems to move, and "Your order" is now the sorted one. **ran**
17. **The wrong community layout is dropped at 50.** `shared/communityLayout.ts:53-54` means "oldest", but number-like keys sort by size, so the lowest id goes. **ran:** the newest entry was deleted. `u/communitylayout` misses it because its ids rise in order.
18. **"Games (50)" on a banned profile can mean more than 50.** One page, no plus sign (`content/banned.ts:75-78`). **read**
19. **A network error on a banned profile says "Roblox blocks avatar renders"** (`banned.ts:124`). **read**
20. **A rate limited role shows as "hidden"** in the permission table (`groupConfig.ts:359`). **read**
21. **Folders cannot be used from the keyboard.** Folder rows are plain boxes, and the delete cross is invisible until hover (`groupList.ts:27`, `:207`). It deletes at once, with no undo. **read**
22. **Double-click to rename also opens and closes the folder** and saves twice (`groupList.ts:401-403`). **read**
23. **Settings need a reload.** `groupextras.ts:470-471` reads settings once. Only the layout CSS follows a change. **read**
24. **Page scripts can tick members or communities.** The row boxes accept made-up events (`groupConfig.ts:152`, `groupextras.ts:393`). The exile confirm lists only 15 names, so extra ones hide behind "and N more" (`groupConfig.ts:228-232`). **read**
25. **People search only works on the first load.** `searchBanned.ts` runs once and stops watching after 20 s. A new search without a reload keeps the old card. **read**; how Roblox navigates there is unknown.

Unsure, needs a signed-in look:

- "Leave communities" exists on the bare `/communities` page only. If Roblox sends members straight to a community, nobody sees the button. Guess.
- `parseRevenue` adds up every number Roblox sends (`shared/creator.ts:199-205`). A total among them would be counted twice. No sample proves or rules this out.

### Slow paths

| Where | What |
|---|---|
| `groupextras.ts` | 37.8 KB loads on every community page, even with every option off |
| `groupextras.ts:446-450` | the 31 KB list module loads for logged-out visitors, who get nothing from it |
| four bundles on one community page | each carries its own copy of icons, request layer, settings and DOM helpers |
| `groupextras.ts:352` | three timed repaints; a call that failed is sent again each time |
| `groupextras.ts:131` | the visits pill goes in second place, so Roblox's pills jump sideways |
| `groupextras.ts:205-213` | sorting hidden games by likes: up to 40 requests, one after another |
| `groupList.ts:274-298` | every change in the sidebar and every key in the search box redoes every row; pending rows are rebuilt each time |
| `groupConfig.ts:147-167` | each key rebuilds up to 200 member rows after filtering up to 10,000 |
| `banned.ts:157` | the page shows only its header until both the avatar and the games have answered |
| `banned.ts:9-11` | the error page loads the avatar and 3D code before it knows it needs them |
| `bannedRoute.ts:9-16` | every profile visit wakes the worker and writes storage, even with the option off |
| `createStore.ts:79` | checks the address every 0.7 s for ever, in hidden tabs too |
| `createStore.ts:41` | looks through every button on the page, forcing layout, up to 40 times |

### Duplicate work

- One answer, four parsers: `groups/roles` in `creator.ts`, `grouplist.ts`, `groupextras.ts`, `bannedViews.ts`.
- "May see funds" three times: `groupextras.ts`, `creator.ts`, `groupadmin.ts`.
- Four short-number formats that disagree. **ran:** 1,999 is "2K" in two and "1.9K" in two.
- Two like ratios, two game sorts, two download helpers, three `chunk`, three window shells, four `select` helpers.

## 5. The new design

### Files, in `src/features/communities/`

| File | Job | Loads when |
|---|---|---|
| `early.ts` | layout CSS from the saved copy | `document_start` on community pages |
| `layout-model.ts` | layout rules and CSS, no DOM | with `early.ts` and the editor |
| `layout-editor.ts` | the editor | press on "Edit layout" |
| `page.ts` | decides by route and settings what to load | community pages, one of the options on |
| `header.ts` | date, pills, buttons | on a community, one of 1-5 or 7 on |
| `hidden-games.ts`, `member-check.ts` | the two windows | press |
| `list-model.ts` | folders, pins, sort, search, no DOM | with `list.ts` |
| `list.ts` | the Communities list | signed in, and 8, 10 or 11 on |
| `leave.ts` | leave several | press |
| `configure.ts` | closed card and tabs | Configure page |
| `configure-members.ts`, `-roles.ts`, `-audit.ts` | one tab each | tab opened |
| `bulk.ts` | role change and exile | option on and tick set |
| `creator-hook.ts` | deep link and gear event | `/my/account` |
| `creator.ts`, `creator-money.ts` | dashboard; money views | opened |
| `banned-route.ts` | worker part | worker, only while `banned.profile` is on |
| `banned-redirect.ts` | the redirect | `/request-error` |
| `banned-page.ts` | the page | banned route |
| `banned-search.ts` | search card | `/search/users`, option on |
| `store-download.ts` | download on create.roblox.com | asset pages, unless `items` takes it |
| `api.ts` | every endpoint and parser above, once | split by the bundler |

### How it gets at least twice as light

Old sizes measured from a 0.8.0 build, minified, not gzipped. New sizes are targets, not results. Both leave out core and kit in the new build, because those load once for all areas.

| Page | Old, my scripts | Target |
|---|---|---|
| Community page, default settings | 96,940 B (2,730 + 37,844 + 31,209 + 25,157) | 30,000 B or less |
| Community page, logged out | 96,940 B | 10,000 B or less |
| Community page, all options off | 40,574 B | 0 B |
| Configure, tools closed | 115,131 B | 8,000 B or less |
| Banned profile | 51,380 B | 20,000 B or less |
| Error page | 18,051 B | 2,000 B or less |
| Creator dashboard | 48,510 B | 22,000 B or less |
| Any create.roblox.com page | 22,986 B | 1,500 B, plus the button on asset pages |

A fair comparison must also count the core and kit bytes each page loads. The build check should do that, not this table.

What makes it lighter:

- Shared code is loaded once. About half of every old bundle was copies of it.
- Windows and editors load on a press.
- `list.ts` keeps a map of rows and touches only what changed. A key press in the search changes `display` on rows whose match changed.
- Members, audit log and games use the kit's list, so only visible rows exist.
- Funds on owned rows load when the row is on screen, still at most 8.
- One route event replaces the timed repaints, the 0.7 s check and the address observers.
- Turning an option off removes its UI and aborts its requests at once.

### How the serious bugs are ruled out

- **Bulk runs are their own object.** A run owns its member list, its community id, its account and its own abort signal. The table cannot reach them. One run at a time per page. Stop aborts the wait too.
- **The filter, search and paging are disabled during a run.**
- **Before every write:** same account, same `?id=` on screen, not stopped.
- **Every write ends as done, failed or unknown.** Unknown is shown apart and never sent again.
- **The confirm lists every name**, in a scrolling list.
- **Closing a window during a run asks first**, and a run that ends early always shows its result.
- **Folders and pins are saved as a change, not as a whole object:** lock, read, apply, write. Other tabs follow. If the read fails, editing is off and the list says so. Nothing is written.
- **The 50-layout cap refuses** and says why. The saved shape cannot hold an age, and the shape may not change.
- **Drag works only in "Your order"**, and the sort menu says so.
- **Unknown is never shown as 0.** A number is loaded, missing or refused, and each has its own look.

### What it looks like and how it moves

One accent and one filled button per view. All motion comes from the kit.

- **Header.** The date line and the visits pill keep their space from the start with a grey block, then `swap` to the value. Our pills go after Roblox's, so nothing jumps. The funds pill has no reserved space, because most roles never get one; it fades in at the end of the row. Two tools sit in one "More" pill menu: Hidden games, Check members. "Edit layout" is a small icon button beside Roblox's "..." menu.
- **Layout editor.** A popover under the button, two groups of rows: top of the page, Home tab. Each row has a grip, a name and a show switch. Rows glide on `reorder`. The page behind changes with each step.
- **Communities list.** One line: sort menu and a "..." menu with Owned first, Compact, New folder and Leave communities. Badges are quiet text; only "Owner" is a chip. Folder rows open with `collapse`, the arrow turns. Pin, sort and drop glide the rows with `reorder`. A drop target gets a line or a frame. Quick links move from hover into the row's "..." menu, so touch and keyboard reach them. Deleting a folder shows a toast with Undo.
- **Hidden games.** A large window. Grid of cards, search, one sort menu. Cards enter staggered; changing the sort glides them.
- **Member check.** A window with one button. A progress bar while it scans, then rows with a plain reason. If pictures failed, it says the check is incomplete.
- **Leave.** Search and tick list, then a danger confirm with every name, then live rows: waiting, left, failed, unknown.
- **Configure tools.** A closed card under Roblox's content, with tabs. Opens with `collapse`; tabs slide. Bulk actions appear as a bar when members are picked. During a run the bar becomes progress and Stop.
- **Dashboard.** A large window. Owner tabs on top, four totals with rolling numbers, one table. Money is a second tab, "Money", not a section below the fold.
- **Banned profile.** Header first, then each section has its grey blocks and fills on its own. Same order as now: Currently Wearing, Friends, Groups, Games.
- **Banned search card.** Roblox's own card markup plus one chip. Fades in.

Moving quick links, tools and Leave into menus changes where old tests look for them. See section 7.

## 6. Needs

### From core

1. A `document_start` slot for `early.ts`, without the settings runtime.
2. One route event with path, search and hash, and an abort signal that ends with the route. A change of `?id=` counts as a route change.
3. A feature entry: setting ids, page match, "signed in only", loader. Loads on, tears down off, live.
4. Requests: cache, dedupe, per-account cache, and an error with `status` and `retryAfter`. Refused, rate limited and failed must be tellable apart.
5. A cursor pager that stops on a repeated cursor and can be aborted between pages.
6. Batched pictures, including community icons (the old one lacked them).
7. A write call: expected account, no automatic repeat, and `done`, `failed` or `unknown` as the answer.
8. A sequential runner on top of it: gap, retry only on 429, a wait that aborts at once, progress. `home-friends` needs the same for bulk unfriend.
9. `viewer()` and `freshViewer()`.
10. A per-account store with `update(key, fn)` under a lock, a change event, and a failed read that is not the same as "empty".
11. A way to keep one element at a place in a React page: put it, put it back after a redraw, remove it.
12. One short-number format, one date, one Robux format, `csv()` and `download()`.
13. Worker: a navigation listener that exists only while its setting is on, and typed messages with the sender's tab id.
14. Core on `create.roblox.com`, if feature 27 stays.
15. A test-only way into closed roots (section 0, point 5).

### From ui

In the published signatures and used here: `mount`, `seen`, `real`, `enter`, `exit`, `enterAll`, `reorder`, `collapse`, `swap`, `sortable`, button, icon button, toggle, checkbox, select, text field, search field, tabs, menu, popover, tooltip, dialog, confirm, toast, list, rolling number, skeleton, empty state, badge, progress, `private`.

Missing in them:

1. **A table.** Sticky header, sort by column, number columns, visible rows only. Used by experiences, members, roles, permissions, audit log and transactions.
2. **A date field** for the audit log's from and to.
3. **A paged row of cards:** as many as fit, arrows, "1-6 of 21". Used by the banned page three times; `profile` probably wants it too.
4. **`reorder` on nodes that are not ours**, when only their CSS `order` changes and they sit in the page's own DOM. It must use no lasting `transform` on the sidebar or its parents.
5. **Drag with "into".** `sortable` moves from one index to another. A folder needs before, after and into, on Roblox's own rows.

### From other areas

| Area | What |
|---|---|
| `trades-money` | the revenue view, DevEx rate, transaction parser |
| `avatar` | 3D viewer with its failure reasons, worn item tile and groups |
| `profile` | rebuilt portrait for a banned player, headshot hash and clusters |
| `items` | asset download, if feature 27 stays here |
| `mcp` | the share message |
| `accounts` | the gear item that opens the dashboard |
| `discover-chat` | the username lookup and its parser |

What others take from me: `parseRevenue` and community funds (`trades-money`, `mcp`), the role snapshot and Configure page id (`mcp`), community card data (`home-friends`), "is this a profile path" and "is banned" (`servers`, `home-friends`, `profile`).

## 7. Test plan

### Old browser scripts, to run on the owner's PC against `RX_OUT`

`test/e2e-groupextras.mjs`, `test/e2e-communitylayout.mjs`, `test/e2e-groupconfig.mjs`, `test/e2e-creator.mjs`, `test/e2e-banned.mjs`, `test/e2e-peekgroups-trusted.mjs`. Also `test/e2e-navsuggest.mjs` (banned search) and `test/e2e-btrextras.mjs` (copy universe id), owned by others.

Expected changes. No assertion gets weaker:

| Where | Change | Reason |
|---|---|---|
| `e/groupextras` 43 | the two buttons are menu items of one pill | fewer pills |
| `e/groupextras` 258-261 | quick links are found in the row's menu, same four links | reachable by keyboard and touch |
| `e/groupextras` 294-299 | Leave is a menu item; still absent when the option is off | one place for list actions |
| `e/groupextras` 88-90 | selectors only | |
| `e/communitylayout` 205 | also checks the header styles for `:has()` | the old header CSS used it unseen |
| `e/creator` 130-132, 154-173 | open the Money tab first | money is a tab |
| all confirms | read through the test way into closed roots | kit design |

### Unit tests to add

The ten old unit files move over with the same assertions. New ones, each failing on the old code or on a named break:

| Test | Fails when |
|---|---|
| Stop, then a filter change, then wait: no further write | bug 1 returns |
| A second run cannot start while one is alive | bug 2 returns |
| Stop during a 60 s rate limit ends within 100 ms | the wait is not abortable |
| A timed-out write is "unknown" and is sent once | it is retried or called failed |
| `?id=` changes mid-run: no further write | the community check is removed |
| Account changes mid-run: no further write | the account check is removed |
| 501 members are refused | the cap is removed |
| A made-up click or change event cannot tick a row or confirm | the guard is removed |
| Folder read fails: nothing is written | bug 3 returns |
| Two tabs edit folders: both edits survive | bug 4 returns |
| Drag in a sorted view leaves "Your order" alone | bug 16 returns |
| 51st own layout: refused, 50 kept, ids in falling order | bug 17 returns |
| Saved 0.8.0 objects for all four stores load and save unchanged | a shape changes |
| Community funds: 401/403, 429 and a timeout give three different states | they are merged |
| A failed details call gives "unknown", not 0, and no favourites calls | bugs 10, 11 return |
| A payout out of a community is negative; an unknown total key is not added twice | the money rule breaks (needs a real sample) |
| Worker visit record: once per tab, 20 s, nothing written while the option is off | the listener is always on |

### Needs a signed-in look by the owner

Configure page markup, `/communities` for a member of several communities, real revenue summary keys, the develop listings, and how Roblox moves between Configure pages. Bulk leave, role change and exile were never run against Roblox and will not be.

## 8. Every listed file

| Old file | What happens |
|---|---|
| `src/background/bannedRoute.ts` | used: `banned-route.ts` |
| `src/content/banned.ts` | split: `banned-redirect.ts`, `banned-page.ts` |
| `src/content/bannedPanel.ts` | merged into `banned-page.ts` |
| `src/content/communityEarly.ts` | used: `early.ts` |
| `src/content/copyUniverse.ts` | dropped here: one core request in the copy helper (`profile`) |
| `src/content/createStore.ts` | used: `store-download.ts`, or handed to `items` |
| `src/content/creator.ts` | used: `creator-hook.ts` |
| `src/content/creatorUi.ts` | used: `creator.ts` |
| `src/content/groupConfig.ts` | split: `configure.ts`, its three tabs, `bulk.ts` |
| `src/content/groupLayoutUi.ts` | used: `layout-editor.ts` |
| `src/content/groupList.ts` | used: `list.ts` |
| `src/content/groupextras.ts` | split: `page.ts`, `header.ts`, `hidden-games.ts`, `member-check.ts`, `leave.ts` |
| `src/content/searchBanned.ts` | used: `banned-search.ts` |
| `src/options/moderationLink.ts` | dropped here: inline link in the Accounts page (`accounts`) |
| `src/shared/banned.ts` | merged into `api.ts` and `banned-page.ts`; path helpers offered to others |
| `src/shared/bannedViews.ts` | parsers to `api.ts`; paging to the kit's card row if it comes, else `banned-page.ts` |
| `src/shared/communityLayout.ts` | used: `layout-model.ts` |
| `src/shared/creator.ts` | parsers to `api.ts`; sort, totals and CSV to `creator.ts` |
| `src/shared/creatorApi.ts` | merged into `api.ts` |
| `src/shared/creatorFinance.ts` | used: `creator-money.ts` |
| `src/shared/groupadmin.ts` | parsers to `api.ts`; guard to `bulk.ts`; the rest to its tab |
| `src/shared/groupextras.ts` | split over `api.ts`, `hidden-games.ts`, `member-check.ts`, `leave.ts` |
| `src/shared/groupfolders.ts` | merged into `list-model.ts` |
| `src/shared/grouplist.ts` | merged into `list-model.ts` |
| `src/shared/peekGroup.ts` | merged into `api.ts`; the card stays with `home-friends` |
| `src/shared/userPicker.ts` | handed to `settings-ui` if agreed, else kept as one file |
| `test/e2e-banned.mjs` | kept; case 1 needs a recording |
| `test/e2e-communitylayout.mjs` | kept |
| `test/e2e-creator.mjs` | kept |
| `test/e2e-groupconfig.mjs` | kept |
| `test/e2e-groupextras.mjs` | kept |
| `test/e2e-peekgroups-trusted.mjs` | kept; the trusted half belongs to `home-friends` |
| `test/unit/banned.test.mjs` | moves over |
| `test/unit/bannedportrait.test.mjs` | moves over |
| `test/unit/bannedviews.test.mjs` | moves over |
| `test/unit/communitylayout.test.mjs` | moves over; the cap test changes with bug 17 |
| `test/unit/creator.test.mjs` | moves over |
| `test/unit/groupadmin.test.mjs` | moves over |
| `test/unit/groupextras.test.mjs` | moves over |
| `test/unit/groupfolders.test.mjs` | moves over |
| `test/unit/grouplist.test.mjs` | moves over |
| `test/unit/peekgroups.test.mjs` | moves over |

## 9. Questions to the lead, answered

1. The four files move to the areas that use them (decision 18). Features 27 to 30 are theirs, 26 stay here.
2. A test build opens closed roots (decision 19).
3. A full list refuses with a message (decision 21).
4. "Leave communities" stays on the bare `/communities` page (decision 22).

## 10. Status

**Built: 26 of 26 features.** Nothing was looked at in a browser: built, not yet checked in the app.

### Files, in `src/features/communities/`

- Community page: `layout.early`, `layout.feature`, `layout-editor`, `layout-parts`, `created`, `visits`, `funds`, `hidden-button`, `check-button` (each `.feature.ts`), `pill`, `hidden-games`, `member-check`.
- List: `list.feature`, `list-rows`, `list-folders`, `pending.feature`, `leave.feature`, `leave-window`.
- Configure: `configure.feature`, `config-tabs`, `config-members`, `config-bulk`, `config-roles`, `config-audit`, `config-revenue`.
- Dashboard: `creator.feature`, `dashboard`, `dashboard-games`, `dashboard-money`.
- Banned: `worker`, `messages`, `banned.feature`, `banned-page`, `banned-cards`, `banned-wearing`, `banned-api`, `banned-search.feature`.
- Rules without a page, all unit-tested: `layout`, `folders`, `list`, `moves`, `games`, `members`, `roles`, `audit`, `suspects`, `outcome`, `leaving`, `runs`, `money`, `banned`, `visit`, `saved`, `pager`, `format`, `parse`.
- Small shared parts: `picture`, `event`, `settings`.
- For others: `public.ts`. The hover card data (`hover`: `loadGroup`, `groupIcon`) loads with the first card.

### What works differently from 0.8.0, on purpose

- The numbered bugs of section 4 are fixed, except 25 where only an address change can be noticed.
- The dashboard has one "Owner" menu instead of a tab per community, because the kit's tabs can't grow and a menu holds any number. Experiences and Money are its two tabs.
- "Find more communities" checks 25 at a time and goes on with the rest. A check that failed is asked again next time and is never called a "no".
- A community that refuses its money says so in the Money tab. 0.8.0 removed the section.
- Banned page: "Show all" instead of page arrows, so nothing is behind a page. A busy or failed list has "Try again". A refused one is not asked again.
- The rebuilt picture in the People search card follows `friends.revealBanned`. 0.8.0 ignored that setting there.
- Bulk exile and role change skip a member whose rank Roblox did not give. 0.8.0 read that as rank 0, so below everybody.
- Closing the leave window stops the run, and a message still says what was done. The same goes for bulk exile and role change: closing the card, another tab of it, another community or the setting ends the run.
- A member whose change may have worked is unticked, so it is not sent again by accident.
- The 51st pin is refused with a message. 0.8.0 dropped it in silence.
- Saved folders, pins or layouts of a newer version, or with a part of another kind, are shown as empty and never written over.
- A community where Roblox gives neither your rank nor an owner is not offered for leaving.
- An answer without any amount is "could not load", not "R$ 0". Payouts always count as money that leaves. The `mcp` answer keeps Roblox's own sign.
- Transactions that can't be read are counted in a line above the list.

### Review

One reviewer read everything that acts on the account, money and saved data. Ten findings, all real, all fixed. Unit tests cover 4 and 6 to 9; `list` and `configure.browser.mjs` cover 1, 2 and 4. By reading only: 3 (the setting switched while the page is open), 5 (unticking) and 10 (the line about unreadable transactions).

### Private parts (streamer mode)

- `robux`: funds pill, funds on list rows, dashboard income, DevEx value, funds, revenue and pending.
- `amounts`: "Spent on purchases" and the latest transactions of a community.
- `groups`: the dashboard's owner menu.
- `friends`: friends of a banned player.
- Tips never repeat a masked number.

### Needs

- Kit: `table` doesn't tell which column it is sorted by. The CSV reads that from the header's `aria-sort`.
- Worker: `background.js` is 13 bytes under its 60 KB limit (61,427 of 61,440). The next area that adds to it will go over.
- `/my/account` is at its limit (34.9 of 34.9 KB). My part there is about 0.5 KB.

### FEATURES.md, to correct at cut-over

- "Funds of communities you own": the first 8 owned ones only.
- Dashboard: "up to 25 other communities" is now 25 per press.
- Banned page: "Show all" instead of arrows.
- Create page download, copy universe id, the "Whose data" picker and the sign-in link are missing there. They belong to `items`, `profile`, `settings-ui` and `accounts` now.

### Old checks that changed

| Old check | Now | Why |
|---|---|---|
| `u/communitylayout`: the 51st own layout drops the oldest | it is refused, all 50 stay | decision 21, bug 17 |
| `u/groupextras`: no votes count as 0% | unknown, sorted last | decision 15, bug 15 |
| `u/groupextras`: hidden games ratio `33` | `33.3%`, one format everywhere | one function instead of two |
| `u/creator`: `earnedFromTotals("x")` is 0 | null | decision 15 |
| `u/banned`: a game without a visit count has 0 visits | null, no text | decision 15 |
| `u/banned`: `compactCount(-4)` is "0" | a negative count is unknown before it is formatted | core's `short` replaces it |
| `u/bannedviews`: `Feed`, `createRow`, `perPage`, `pageState`, `nameFiller`, `iconFiller`, `initialOf`, `iconMap` | gone, with their checks | the kit's `list`, core's `batch`, `person` and `thumb` do this and have their own tests |
| `u/bannedviews`: built page asks no outfit or inventory service | not ported | `banned.browser.mjs` lists every request that has no mock |
| `u/bannedportrait` | not ported | it tests DOM order with stubs; the picture is swapped in on `load`, to be seen on the PC |
| sequential runner tests | gone here | core's `bulk` and `write`; mine are in `runs.test.mjs` |

Not covered by any check: the picture swap in the banned header, and that a page script can't press the pills (the kit's `real` guard has its own test).

### Browser scripts

First `node build.mjs --test`, then each with `RX_OUT=dist-test`:

- New: `test/communities/{community,list,configure,creator,banned}.browser.mjs`.
- Old, all six ported: `test/e2e-communitylayout`, `e2e-groupextras`, `e2e-groupconfig`, `e2e-creator`, `e2e-banned` (its first case reads live Roblox, as before), `e2e-peekgroups-trusted`.
- The old ones share `test/communities/kit.mjs`: press, pick, switch, drag, read a table, colours as people see them.

First run on the PC (build 948f8c0): all five new scripts stopped at their first problem. By reading, all five causes were in the scripts:

- The settings tab of a new install covered ours. A covered tab holds its requests and draws no lists (`banned`, probably `community`). It is closed first now.
- A press in the moment a control fades in does not count, on purpose (`configure`, `creator`, maybe `community`). The scripts now wait for the fade.
- `list` counted our own "New folder" row, which stands first on purpose, as one of Roblox's.

Second run on the PC (build 22f9d81, without the two pushes that rewrote and split the scripts):

- Passed: `configure`, `e2e-peekgroups-trusted`.
- `banned`, `community`, `list` and `creator` in `test` stopped at lines that were already replaced. They need a run on a newer build.
- Product, one fault: the layout panel opened downward over Roblox's chat bar. It opens upward now, or ends above the bar. Passed in the third run.
- Scripts: `e2e-communitylayout` found every button of the open panel; `e2e-creator` read the middle of a long table; `e2e-groupconfig` expected other words for "still pending"; `e2e-groupextras` waited for a button that is pale until the mouse is on it; `e2e-banned` had half an avatar in its mocks.
- `e2e-creator`, Spending button: nothing changed here. trades-money made it float clear of the chat after that build.

Third run on the PC (build 253e7af): nine scripts passed. `e2e-peekgroups-trusted` was not in this run's report; it passed in the second run. `e2e-groupconfig` passed 54 of 55; the last one is the trades-money line under Needs. The layout panel, the 3D view of a banned player and the worn items against Roblox's own answer passed in the browser.

`e2e-banned`, `e2e-groupconfig` and `e2e-groupextras` print details only for a failed check now, so a cut report still shows each FAIL.

All eleven scripts now go on after a part that stops. In the five new ones a read without a mock is listed and no longer fails the script: other areas ask for things too. A write without a mock still fails it.

### Phase 3: gaps the old scripts found, built

- "Pending requests" stays the last thing in the list when Roblox adds rows or moves them to a nested list, and is not asked twice.
- Folders and "New folder" move along when Roblox puts the rows in a nested list. Nothing of ours stays behind.
- The layout editor ends above Roblox's chat bar and scrolls inside.
- The dashboard asks for 25 transactions, not 100.
- The dashboard's filter matches the text as typed: "game 1" is not "Game 21".
- Banned page: the gaps between the cards and the crop and size of the portrait did not apply, because the kit's `swap` wraps what it draws.

### Phase 3: assertions that changed

| Script | Before | Now | Why |
|---|---|---|---|
| communitylayout | empty Events says "nothing to show" | "Events (empty now)" | new text in the editor |
| communitylayout | Enter on an arrow button moves a part | Space and arrows on the grip, and the focus stays | arrow buttons are gone |
| communitylayout | no `:has()` in one style of ours | in every style that has our class names | there is more than one style now |
| communitylayout, peekgroups | a colour as written in the style | the colour people see, see-through ones laid over what is behind | the kit uses see-through colours |
| groupextras | "+ New folder" | "New folder" with a plus icon | kit button |
| groupextras | contrast of the delete x | contrast of the folder button and "Delete folder" | it is a menu item now |
| groupextras | error 500 while leaving is "failed" | "may or may not have worked", with the name listed | decision 24: an unclear answer is not a "no" |
| groupconfig | a closed card draws its tabs | it draws none and asks nothing, not even membership | stricter |
| groupconfig | "bulk controls disabled" counts every button | the hidden Stop button is left out | it is not on screen |
| groupconfig | "Choose a second role." | the same without the full stop | new text |
| groupconfig | revenue tiles | one total, its change, one line of facts; same numbers | the view of trades-money |
| groupconfig | "Pending in range", "Funds available" | "Pending", "Funds" | the same line of facts |
| creator | a tab per owner | the owner menu | see "What works differently" |
| creator | money is on the page | it has its own tab and is asked for only when opened | stricter |
| creator | a community that hides its money has no money part | the tab says "Hidden for your role"; no amounts, no transactions asked | it says why |
| creator | 26 rows with the head | 25 rows | the head is not a row of data |
| creator | old tile names, "Group payouts" | Visits, At DevEx rate, Pending, Revenue; "Payouts" | new texts |
| banned | all 21 worn items are drawn at once | the chip counts them all, 12 cards first, all of them after "Show all" | "Show all" instead of arrows |
| banned | exactly 21 worn items | exactly the items in Roblox's own answer in that run, each id with its card, and more than 12 | this is a live account: 21 items on 2026-12-15, 20 cards in the second run. A dropped item still fails |
| banned | page errors, except from Roblox's CDN scripts | also not those of Roblox's live error page, unless a frame of the extension is in them | that page comes through the faked redirect, and its scripts are stopped |
| banned | one page has no arrows | a short list has no "Show all" | the same |
| banned | game address ends after the id | it may go on with `/-` | the address our games use everywhere |
| banned | the viewer comes before the grid in one parent | before it in the page, and above it on screen | the viewer has its own box |
| peekgroups | a script click on the confirm sends nothing | the same, once the button is awake, and the window stays | else the half second of sleep would prove it |

### Phase 3: stand-in pages that changed

- groupextras: the funds part is signed in; plain `/communities` has the signed-in mark and the side list.
- creator: the transactions page has `#transactions-web-app`.
- banned: the mocked avatar has all six scales. It had one, and the avatar reader refuses half an answer on purpose.
- banned: mocked pages carry Roblox's signed-in mark. Without it no portrait and no 3D is asked for.
- banned and peekgroups: a request without a mock is stopped. It never reaches live Roblox.

### Phase 3: Needs, words I can't see from here

- trades-money: a negative amount reads "R$ -50" in the revenue view. 0.8.0 showed "-R$ 50", and `signed` in the same file still does. The cause is `robux` in `trades-money/money/format.ts`; it needs the minus in front, like `robux` in our `format.ts`. Until then `e2e-groupconfig` fails one check: "by category from Roblox's summary". The check is right and stays.
- Correction: after the second run this list said that all words of the revenue view were proven. They were not. The report was cut after 22 lines, and this failure was below the cut.
