# Settings, popup and activity pages (`settings-ui`)

Spec for Phase 2. No feature code exists yet. Old code read at commit `8921a19`.

How to read the proof marks:
- **ran**: I executed the old code or built it here and saw this result.
- **read**: confirmed by reading the lines named. Not executed.
- **S** = `test/e2e-settings.mjs`, **R** = `test/e2e-rxsettings.mjs`, **N** = `test/e2e-notify.mjs`. I did not run them: Cloud runs no browser suites.

## 0. Disagreements with the brief

1. **"Every setting has a preview" is not true today.** 72 of 312 settings have one. All 72 stay. I will not invent 240 more unless the owner asks.
2. **The plan and the tests disagree.** `PLAN.md` says long lists render only what is visible. S, R and N count or read rows that are not on screen (all 312 on load, 278 in the panel). Building rows only on visit would change about ten assertions. Plan: draw the visible rows first, then build the rest in short slices. The first paint is fast and the assertions stand.
3. **Two owners share one screen.** The Roblox settings header (`accountHeader.ts`, `accountsettings.ts`) belongs to `accounts`. Its CSS, its search box's results and its only browser test (R) belong here. Suggest: move both files to `settings-ui`. If not, section 5.4 is the contract.
4. **`shared/optionsearch.ts` and its unit test belong to `discover-chat`, but only settings files import them.** Suggest: move both here.
5. **"Twice as light" fits three of the four surfaces.** The activity page is already 26 KB. Its real problem is lost data, not weight.

## 1. Features

### 1.1 Settings this area owns

| Id | Default | Runs on | What it does |
|---|---|---|---|
| `settings.inRoblox` | on | `/my/account` | Adds the Roblox / Roxtra switch and one search over both. Header code: `accounts` |
| `settings.gearItem` (child of the above) | on | every page | "ROXTRA settings" in the gear menu. Code: `accounts` (`gearmenu.ts`); listed here because it opens this UI |
| `adv.customCss` | empty | full page only | The text box and its warning. Applying the CSS: `foundation` |

The other 309 ids are shown here and owned by their features. Totals (**ran**): 312 settings; 280 switches, 21 lists, 8 sliders, 2 text boxes, 1 colour; 134 nested; 33 act on the account, 6 run in the background, 2 can launch Roblox; 4 have a safety flag.

### 1.2 Settings page and panel

"Both" = the full page (`options/options.html`) and the panel inside Roblox.

| # | Feature | Where |
|---|---|---|
| 1 | Quick settings: 6 switches with expandable children (`peek.enabled`, `servers.enabled`, `search.enabled`, `theme.amoled`, `item.insights`, `trades.insights`) | both |
| 2 | 7 topics with tabs: 27 sections over 19 groups | both |
| 3 | Row: title, summary, details, "Works on /page", "Needs you to be logged in", control | both |
| 4 | Badges: account action (with what it can do), background, can launch Roblox | both; the panel has no account actions |
| 5 | Child rows: off while the parent is off, with a link that focuses the switch that blocks them | both |
| 6 | Search over titles, old labels, descriptions, keywords, groups, pages and list choices; highlights; parents shown for context; empty state | both |
| 7 | Search also finds Roblox's own settings tabs, with synonyms ("2fa", "blocked users") | panel |
| 8 | Your changes: count, list, reset per group with Undo; resetting one setting offers Undo | both |
| 9 | Previews for 72 settings: beside the list when wide, under the row when narrow | both |
| 10 | Previews use your own avatar, items, last game, badges and community; other people are placeholders | both |
| 11 | Presets Recommended and Minimal: review the changes first, Undo after | both |
| 12 | Export and import, including friend pins, categories and titles for every saved account | both |
| 13 | Import report: imported, skipped, blocked, kept safety settings; custom CSS shown and applied only on a click | both; CSS apply on the full page only |
| 14 | Reset everything (the panel resets only what it shows) | both |
| 15 | Live sync between open tabs, the panel and the full page | both |
| 16 | Links to Playtime, Activity and Accounts; About with version, licence and credits | both |
| 17 | Theme packs block under Appearance (built by `look`, hosted here) | both |
| 18 | Links in: `#quick`, `#changed`, `#manage-settings`, `#about`, `#g-<Group>`, `#g-<Group>-<n>`, `?q=text`; Back and Forward work | full page |
| 19 | `/` focuses search, Escape clears it, skip link | full page (Escape: both) |

### 1.3 Popup (every tab)

1. Streamer mode switch; remembers the last preset.
2. Power Search shortcut keys; hidden when Power Search or its shortcut is off.
3. Top-level switches for the current Roblox page, then "Reload page".
4. MCP: Connect, Disconnect + revoke, status, and the last 100 calls with Clear. Hidden on Firefox.
5. "All settings" button.

### 1.4 Activity page (`options/activity.html`)

1. Account picker: whose data is shown. Drawn by `userPicker.ts` (`communities`).
2. Notification status: `notify.friends`, `notify.trades`, `notify.items`, `notify.quiet`.
3. Item alerts: newest 100 within 30 days, with Clear.
4. Friend activity log: search, delete all. Storage keeps 500 rows or 30 days.
5. Watched friends, at most 50: chosen plus pinned; pick from your friends list.
6. Watched items, at most 20: target price, remove.
7. Watched creators, at most 10: add by link or id, remove.

### 1.5 Compared with the feature lists

In the code but missing from `FEATURES.md`:
- the settings panel inside `/my/account` and its combined search
- presets, Your changes, Undo, settings export and import, previews
- the popup's Streamer switch and MCP row
- the friend picker, account picker and item alerts list on the Activity page

In `FEATURES.md` but not in the code: line 5 says "A new install opens a welcome card". A new install opens the settings page (`background.ts`, `onInstalled`). No welcome card exists in `src/`. Fix the text or decide to build one.

In `docs/rovalra-parity.md`: `exportSettings`, notes backup and `hideRoValraSettingsNavbarDropdown` are marked as covered here. Two are. **Notes backup is not:** its row says "settings export", but the file holds only settings, friend pins, categories and titles (`friendcat.ts:102`). Private notes (`roxtra.profile.notes`) are left out. Add them or correct the row (question 3 in section 8).

## 2. Data

### 2.1 Storage (`chrome.storage.local`; no shape changes)

| Key | Shape | Used by |
|---|---|---|
| `roxtra.settings` | `{ [id]: boolean / string / number }`, changed values only, plus `streamer.last` | read and write |
| `roxtra.friends.pins@<uid>`, `roxtra.tags.cats@<uid>` | shapes owned by `home-friends` | export reads, import merges |
| `rx.nt.log@<uid>` | `{t,id,n,u,k:"online"/"game",g,rp}[]` | activity: read, delete |
| `rx.nt.alerts@<uid>` | `{t,id,type,name,message}[]` | activity: read, delete |
| `rx.nt.friends@<uid>` | `number[]` | activity: read, write |
| `rx.nt.items@<uid>` | `{id,type,name,target:number/null,added}[]` | activity: read, write; `watch.ts` writes it too |
| `rx.nt.creators@<uid>` | `{id,type:"User"/"Group",name,added}[]` | activity: read, write |
| `rx.nt.names` | `{[id]:{n,u}}`, shared by all accounts | activity: read, write |
| `rx.us.last`, `rx.us.names`, `rx.us.mig.*` | user scope helpers | read, through helpers |
| `rx.pt.recent@<uid>` | playtime runs `{u,e,...}[]` | preview: which game to show |
| `mcp.log` | `{t,tool,target,result,code?,undo?,ms}[]` | popup: read |
| `roxtra.themePack`, `roxtra.themeCss` | owned by `look` | hosted block |

**Export file:** `roxtra-settings.json`. Every setting id at its current value, plus `roxtra.friendData: {v:1, accounts}`. It must stay readable both ways: 0.8.0 files import here, and new files import in 0.8.0. Files with old ids (`retro.corners`, `retro.font`, `perf.lowPowerThumbs`, `store.psRegen`) still import.

### 2.2 Messages

| Message | Direction | Note |
|---|---|---|
| `rx-save-settings {patch, expected?}` | panel to worker | the worker refuses account actions, custom CSS, unknown ids and bad values |
| `rx-reset-settings` | panel to worker | resets only what the panel may show, plus `streamer.last` |
| `rx-panel-write` (port) | panel or page to worker | holds a write turn for friend import and themes |
| `rx-open-page {page, q?}` | content to worker | fixed page names, `q` at most 80 characters, rate limited |
| `rx-mcp {op}` | popup to worker | `status`, `connect`, `disconnect`, `clearLog` |
| `rx-changed` | any writer to worker | sent by the core save helpers |

### 2.3 Roblox endpoints (all read-only)

| Endpoint | For | Quirk |
|---|---|---|
| `users/v1/users/authenticated` | previews, activity | previews ask only if ROXTRA has seen a login (`rx.us.last`) |
| `users/v1/users/<id>`, `groups/v1/groups/<id>` | creator names | no cookies, 8 s limit; a failure shows the id |
| `friends/v1/users/<id>/friends` | friend picker | **since 2026-12 it returns empty `name` and `displayName`** (`navSuggest.ts:19`) |
| `users/v1/users` (POST, a lookup) | friend names, 100 ids per call | new for this area; fixes problem 3 |
| `avatar/v2/avatar/users/<id>/avatar`, catalog details, thumbnails | avatar previews | through the shared request layer |
| `games/v2/users/<id>/favorite/games`, `games/v1/games`, `games/v1/games/votes` | game previews | last played game first, else newest favourite |
| `badges/v1/universes/<id>/badges`, `.../awarded-dates` | badge preview | first two badges |
| `groups/v2/users/<id>/groups/roles`, group icons | community preview | a community you own comes first |

Preview data stays in memory, is never stored, and is not retried after a 429.

## 3. Rules and edge cases

### Saving
| Rule | Proof |
|---|---|
| Only changed keys are stored, never all defaults | `settingscore.test` |
| Saves run one at a time across pages; two edits at once both survive | `settingscore.test`, `settingslock.test`, R "overlapping edits" |
| One storage read and one listener per tab | `settingsmemo.test` |
| A late save reply cannot bring back an older value | R "a late save reply" |
| Undo and import never overwrite a newer edit | S "queued Undo", S "a queued import cannot raise" |
| A later edit cancels the earlier Undo | S "a later edit invalidates" |
| A failed save says so and shows the stored value | untested |
| A failed text save keeps the draft and offers Try again | untested |
| Turning Streamer mode off remembers the preset | S "the shortcut remembers" |

### Controls
| Rule | Proof |
|---|---|
| A storage update never interrupts a slider drag | S "does not interrupt a slider drag" |
| A focused slider follows another tab and keeps focus | S "a focused slider follows" |
| A cancelled drag goes back to the stored value | untested |
| The greeting and custom CSS boxes save 500 ms after typing stops, or on blur | S "keeps CSS edits", "survives blur" |
| In Your changes, a row at its default stays until you leave it | S "keeps focus across a slider default" and "dropdown default" |
| Children, grandchildren and list-dependent children disable correctly | S "child disabled", "grandchild", "enabled after choosing Custom"; `optionsearch.test` |
| `search.navPower` also needs `search.enabled` | S "search footer points to" |

### Search and navigation
| Rule | Proof |
|---|---|
| Every setting is reachable through topics, with a readable summary | S "every setting reachable", R "all eligible settings reachable" |
| Everyday words, old labels and list choices match | S "night", "Verdana", "Roblox chooses"; `optionsearch.test` |
| A child match also shows its parent, marked as context | S and R "child with its parent" |
| Reload keeps the tab | S "survives a reload" |
| No layout shift on load (under 0.02) | S "no layout shift" |
| Focus survives Roblox rebuilding its menu | R "keyboard focus survives" |
| Back and Forward change the topic | untested |

### Safety
| Rule | Proof |
|---|---|
| The panel never offers account actions or custom CSS, and the worker refuses them too | R "M1: embedded panel offers no"; worker side: `msglimit.test` (other area) |
| Script-made clicks, changes, files and key presses save nothing | R "M1: script-made" |
| A file cannot turn on account actions, background work or anything that launches Roblox | `settingsimport.test`, S "import: risky options" |
| A file cannot weaken a confirmation or raise the Robux limit | `settingsimport.test`, S "M6" |
| CSS from a file is shown, then applied only on its own click, never in the panel | S "import: CSS", R "embedded import" |
| Presets never turn on a risky setting; they leave the account switcher and safety settings alone | `presets.test`, S presets |
| No content script loads the full settings text | `settingsdefaults.test` |
| Account names, items and pictures from Roblox are shown as text, never as HTML | N "HTML in a name is text" (activity only) |

### Panel inside Roblox
| Rule | Proof |
|---|---|
| Nothing but the header loads until Roxtra is opened | R "only the header loads" |
| Roblox's form is hidden, not removed; unsaved input survives | R "unfinished field" |
| Roblox replacing its menu or the whole layout keeps the panel and any draft | R "replacing the menu", "replacing the entire layout" |
| `?roxtra=settings` opens it, then is removed; the hash is never written | R "deep link", "no hash ping-pong" |
| Turning `settings.inRoblox` off removes everything at once | R "disabling the integration" |
| If the import turns the panel off, the report still appears | untested |
| A failed load shows Try again | untested |

### Previews
| Rule | Proof |
|---|---|
| Only the signed-in account's own data; others are placeholders | R preview checks |
| Any Streamer mask on means bundled samples only, with a note | S "Streaming hides"; the note is untested |
| An off setting shows "Preview if enabled" and saves nothing | S "keeps the saved Show outfits choice" |
| The preview follows pointer movement and focus, not page scrolling | S "keyboard scrolling keeps the preview" |
| Under 1000 px the preview moves under the row | S and R narrow checks |

### Popup
| Rule | Proof |
|---|---|
| Language prefix, `/groups`, `/discover` and `/users/<id>` count as the main page | untested in any browser script (**ran** by hand here) |
| A failed save flips the switch back and says so | untested |
| MCP: a failed disconnect keeps the permission and the button | untested in the popup |

### Activity
| Rule | Proof |
|---|---|
| Each account sees only its own data; choosing friends needs the signed-in account | N "account 2" checks |
| Delete all asks first and removes one account's log only | N "Delete all" |
| Typing keeps focus across a redraw | N "typing keeps focus" |
| Follows the signed-in account until you pick another; looks again at most once a minute | untested |
| Old data without an account moves to the signed-in account once | `userscope` and `notify` unit tests (other areas) |

## 4. Problems in the old code

### Can lose or damage data
1. **Two quick clicks undo each other** (read). Each button writes the whole list from memory (`activity.ts:103, 115, 165, 167, 193, 200`). Memory refreshes 250 ms after a write (`:257-261`). Remove two items quickly and the first comes back. An item added from an item page in that gap is lost.
2. **A creator can land on the wrong account** (read). `activity.ts:186-195` waits up to 8 s for a name, then writes to whichever account is showing. While the new account's data is still loading, it writes the old account's list over the new one's.
3. **The friend picker shows "User 123"** (read; the overwritten name: **ran**). It uses the endpoint that now returns empty names (`activity.ts:247`). Search by name finds nobody. "Watch" then saves "User 7" over a good cached name (`activity.ts:114`, `notify.ts:239`). The worker only looks up missing names (`background/notify.ts:91`), so notifications can keep saying "User 7".
4. **Unsaved typing is wiped** (read). Any `rx.nt.*` change rebuilds the page (`activity.ts:257-261`). With friend alerts on, the worker writes one about once a minute (`background/notify.ts:84`). A half-typed target price or creator link disappears. A mistyped creator link is also cleared by its own error message (`:189`).
5. **Importing your own export stores every default** (**ran**). A file of pure defaults writes 303 keys (`settingsImport.ts:98`). After that, improved defaults in later versions never reach that user. `saveSettings` says it exists to prevent exactly this.
6. **An invalid target price becomes "any drop"** and says "Saved" (`activity.ts:164`, read). The item page rejects the same input.
7. **Reset everything has no Undo** and also deletes custom CSS (`settingsUi.ts:512-519`, read).

Other area: "Delete all" on the log can come back if the worker is looking up names at that moment, since it writes the log it read earlier (`background/notify.ts:91-96`, read). For `discover-chat`.

### Wrong or confusing
8. **The popup never offers "Ignore All"** (**ran**). It turns `/users/friends` into `/friends`, but `hide.ignoreAll` is registered for `/users/friends` (`popup.ts:19`, `settings.ts:880`).
9. **The popup uses different names from the settings page**: 98 of its 103 switches (**ran**; `popup.ts:59`).
10. **The panel says "No settings match" for 34 settings that exist** on the full page only, such as Buy from Marketplace cards (`settingsUi.ts:46, 474-484`, read).
11. The log shows 200 of up to 500 rows, and the picker 300 friends, without saying so (`activity.ts:133, 109`, read).
12. `games.serverControls` shows the generic "Can change your account" (**ran**; missing in `labels.ts`).
13. If the first login check fails, previews stay on samples until a reload (`previewData.ts:44-45, 131-140`, read).
14. The activity page ignores the `ui.dateFormat` setting (`activity.ts:82`, read).

### Slow
15. **The popup loads 137 KB, of which 119 KB is the settings text**, to show up to 20 names (**ran**).
16. **Opening settings parses 292 KB on the full page, 331 KB in the panel** (**ran**). 159 KB is text; the theme pack code is about 45 KB, even when closed.
17. All 312 rows are built before anything shows (`settingsUi.ts:314-341, 617-622`, read).
18. Every change re-syncs all 312 rows and works out both presets (`settingsUi.ts:354-400`, `options.ts:162-163`, read).
19. **Dragging in the colour picker saves on every movement** (`settingsUi.ts:206`, read). Each save writes storage, wakes the worker and restyles every open Roblox tab.
20. Previews first load up to 9 sample pictures (202 KB) of an invented player, then swap to yours (`examples.ts:49-56`, read).
21. The activity page rebuilds everything on every key press and storage change (`activity.ts:215-223`, read).

## 5. New design

### 5.1 Files (`next/src/features/settings-ui/`)

| File | Job | Loads |
|---|---|---|
| `text/<topic>.ts` (7) | title, summary, details, keywords, choice names and action text per id | build time only |
| `gen.mjs` | writes the three JSON files below; fails on a missing or unknown id | build time only |
| `model.ts` | topics, sections, order, nesting, active / blocked, changed. Pure | first |
| `search.ts` | matching and highlights. Pure | first |
| `save.ts` | pending edits, late replies, Undo. Pure, storage passed in | first |
| `view/app.ts`, `row.ts`, `controls.ts`, `nav.ts` | the page | first |
| `presets.ts`, `view/manage.ts`, `view/backup.ts` | presets, export, import report, reset | on opening Manage settings |
| `previews/index.ts`, `scenes/*.ts` (5), `data.ts` | previews | after first paint, one scene file at a time |
| `panel.ts` | the panel inside Roblox | on opening Roxtra |
| `options.html/.ts`, `popup.html/.ts`, `activity.html/.ts` | page entries | |
| `activity/store.ts` | read-change-write under one lock. Pure, storage passed in | activity |

Generated text:
- `index.json`: id, title, summary, group, section, type, parent, risk. For the first paint.
- `details.json`: details, old label, old description, keywords. On first search focus or first "details" click.
- `popup.json`: id, title and page for the 103 popup switches.

The full page and the panel share the same modules, so the package no longer carries the code twice.

### 5.2 Size targets (minified, our code plus text; guesses until built)

| Surface | 0.8.0 | Target | How |
|---|---|---|---|
| Popup | 137 KB | 25 KB | `popup.json` instead of the registry |
| Full page, first view | 292 KB | 110 KB | details, themes, manage and previews on demand |
| Panel, first view (with the 19 KB header) | 350 KB | 120 KB | same modules; CSS from the UI kit |
| Settings pages CSS | 26 KB | 10 KB | controls come from the UI kit |
| Activity | 26 KB | 20 KB | shared helpers; redraw only what changed |
| Sample pictures | 202 KB | 60 KB | resize to twice the shown size; loaded only when used |

With `settings.inRoblox` off, `/my/account` loads nothing from this area, as today.

### 5.3 Behaviour that changes

- **First paint:** build the visible rows, show the page, then build the rest in slices of at most 8 ms. Searching builds any missing match at once.
- **Syncing:** a change updates its own row, its children and the counters only.
- **Colour picker:** the preview follows live; saving happens when you stop for 150 ms or close it.
- **Import:** skip ordinary values that already match (fixes 5). Risky settings are still written as off, as the tests require.
- **Reset everything:** keeps the question and adds Undo.
- **Panel search:** adds "3 more in full settings", which opens the full page with the same search. It is a link, never a control.
- **Popup:** same names as the settings page; `/users/friends` fixed.
- **Activity writes:** one helper reads the newest list, changes one entry and saves, under a lock shared with the item page. The account is fixed at the click, not after the wait.
- **Activity redraw:** each section updates its own rows by id. Inputs are never replaced while in use.
- **Friend picker:** looks up names 100 at a time; never saves a made-up name; says when a list is cut, and scrolls through all of it.
- **Target price:** a bad value shows a message and saves nothing.
- **Previews:** when a login is known, show an empty frame of the same size until your data arrives. Samples only when logged out, offline or masked. A failed login check is tried again on the next preview.

### 5.4 Contract with the Roblox settings header

`mountPanel(host, { query, list, open, showRoblox })` returns `{ setQuery, refresh, destroy }`. The header owns the switch and the search box. This area draws everything below. All handlers accept real user events only.

### 5.5 Look and motion

All motion comes from `ui/motion`, uses transform and opacity, can be reversed midway, and is off with reduced motion or `perf.reduceMotion`.

| Piece | Look | Motion |
|---|---|---|
| Page frame | Topics on the left, one column of settings, preview on the right. No boxes around rows, thin dividers. Roblox's font inside Roblox | none on load |
| Topic list | Icon and name; one neutral highlight on the current topic | highlight slides to the new topic |
| Topic and tab change | Title, then tabs, then rows | new rows fade in and rise 6 px; tab underline slides |
| Row | Title and summary left, control right; "Details" and "Preview" as quiet text | details open by fading in; rows below slide |
| Switch, slider, list, colour | UI kit controls; accent only when on | thumb slides and squashes slightly on press; slider number counts |
| Blocked child | Dimmed, with "Turn on Hover cards" | fades; the link scrolls to the switch, which pulses once |
| Search | Matches highlighted, grouped, parent marked | rows leave and enter without moving the search box |
| Your changes | Count beside the name; reset per row and per group | count rolls; a reset row slides out |
| Preview | Fixed column, never moves the list | cross-fade between scenes; values change in place |
| Presets | Two choices, each with its list of changes; one filled button after you pick | the change list opens in place |
| Import report | UI dialog, one filled button | UI dialog motion |
| Undo and saved | UI toast | UI toast motion |
| Panel | Same as the page, narrower; "Browse" menu under 740 px | menu slides from its button |
| Popup | 340 px: Streamer, this page's switches, All settings (the filled button). MCP and the shortcut behind "More" | switches as above; Reload slides in when needed |
| Activity | Account picker, then tabs: Log, Friends, Items, Creators, Alerts. Notification status is one line on top | rows slide out on remove and in on add; tabs as above |

Long lists (log, friends) draw only visible rows. N reads all 60 log rows at once, so up to 100 rows are drawn plainly and longer lists switch to the visible window.

### 5.6 Old files

| Old file | What happens |
|---|---|
| `content/settings.d.ts` | dropped: HTML and CSS are no longer imported as text |
| `content/settingsPanel.ts` | rewritten as `panel.ts`; Roblox synonyms move to `search.ts` |
| `options/main.ts`, `options.html`, `options.ts` | rewritten as `options.html/.ts`, `view/app.ts`, `view/nav.ts` |
| `options/topics.ts` | merged into `model.ts` |
| `options/labels.ts` | merged into `text/*.ts` |
| `options/options.css`, `shared/settingsUiCss.ts` | dropped: UI kit plus a small layout file. The CSS that restyles Roblox's own menu goes with the header |
| `options/examples.ts` | split into `previews/scenes/*.ts` |
| `options/previewData.ts` | rewritten as `previews/data.ts` |
| `options/popup.html`, `popup.ts` | rewritten under the same names |
| `options/activity.html`, `activity.ts` | rewritten, plus `activity/store.ts` |
| `shared/settingsUi.ts` | split into `save.ts`, `view/*.ts`, `view/backup.ts` |
| `shared/presets.ts` | rewritten as `presets.ts`, same results |
| `settings-assets/outfit-0.png` to `outfit-8.png` (9) | used, resized |
| `settings-assets/Inter.woff2`, `Inter-OFL.txt` | dropped inside Roblox. Kept on our own pages only if the design lead picks Inter; the licence stays with the font |
| `test/e2e-settings.mjs`, `test/e2e-rxsettings.mjs` | used, see section 7 |
| `test/unit/presets.test.mjs` | used against `presets.ts` |
| `test/unit/settingscore.test.mjs`, `settingsdefaults.test.mjs`, `settingsimport.test.mjs`, `settingslock.test.mjs`, `settingsmemo.test.mjs` | used against the new core. They test `foundation` code, so the core author needs them green first |

## 6. Needs

### Needs from core
1. **Settings registry** without text: id, type, default, choices, range, parent, `parentValue`, `requires`, risk, safety, page, login. My text files are checked against it.
2. **A build step** that runs `gen.mjs` and ships the three JSON files. The panel must be able to read the first two on `/my/account`.
3. **Shared modules** for extension pages and lazily loaded content code, so the page and the panel share files.
4. **Settings store:** `load`, `save(patch, expected?)`, `reset(ids?)`, `watch`. Same lock, same worker checks and same messages as today.
5. **Import planner** (`settingsImport.ts`) with one fix: leave out ordinary values that already match.
6. **`updateScoped(uid, key, change)`**: read, change and write one account's list under a lock. `watch.ts` must use it too, or problem 1 stays for item pages.
7. **Request layer** usable from extension pages and `/my/account`, with thumbnails, catalog details and a names lookup (100 per call).
8. **Kept as they are:** `rx-open-page`, `rx-panel-write`, the friend data export and merge, `shortcutLabel`, `togglePreset`, `enabledParts`, `mcpCall`.

### Needs from ui
1. Switch, slider, list, colour input, text box, button, search box, tabs, badge, "Details" disclosure.
2. Dialog with a promise-based confirm, and a toast with one action. Both must work inside a shadow root.
3. List motion: enter, leave and move by key; a visible-rows-only list.
4. Rolling number, cross-fade between two nodes, sliding highlight.
5. Page tokens for our own pages (light and dark follow the computer) and for the panel (follow Roblox's theme).
6. Icons already in use, including Roblox's logo mark for the header switch.
7. Theme pack block: a function that mounts into an element I provide, loaded when opened.

## 7. Test plan

### Browser scripts that cover this area
For the owner's PC, after `RX_OUT=dist-next node next/build.mjs`:
```
RX_OUT=dist-next node test/e2e-settings.mjs
RX_OUT=dist-next node test/e2e-rxsettings.mjs
RX_OUT=dist-next node test/e2e-notify.mjs
```
Also touching these pages: `e2e-friendcat` (export and import), `e2e-playtime` (links and search), `e2e-themepacks` and `e2e-themecreator` (Appearance), `e2e-accounts`, `e2e-social` (opens on install).

Baseline still needed: the same three with 0.8.0. `e2e-settings` prints build time, search time and layout shift; those are the numbers to beat.

### Expected test changes (no assertion weakened)
| Script | Change | Reason |
|---|---|---|
| S, first check | wait for `#shell.ready` instead of the first row | remaining rows are built just after the first paint |
| S, R, N: reset, clear and delete questions | click the button in our dialog instead of the browser's | UI dialog replaces `confirm()` |
| N: activity sections | open the tab first | sections become tabs |

I will keep `data-id`, `#q`, `#nav-*`, `#tabs`, `#toast`, `#imp*`, `#shell.ready`, `.row`, `.ctx`, `.lbl`, `.short` and the `ac-*` ids, so the scripts change as little as possible.

### New unit tests
Each fails if the named code breaks.

| Test | Guards |
|---|---|
| `activity-store` | two removals at once both stick; an add from an item page survives; a slow creator lookup writes to the account that was clicked; a list is never written to another account |
| `friend-names` | empty Roblox names are looked up; a made-up "User 7" is never saved over a real name |
| `save` | late reply, failed save, Undo after a newer edit, draft kept after a failure |
| `import-defaults` | importing an unchanged export stores nothing new; risky settings are still forced off |
| `popup-pages` | every page in the registry shows its own switches, including `/users/friends`; other sites show none |
| `text-complete` | every id has a title, summary, topic and section; every account action says what it does; no text for unknown ids |
| `panel-guard` | the panel's list never contains an account action or custom CSS (`msglimit.test` already covers the worker) |
| `search` | every setting is found by its own title and by its old label |

New browser check needed: the popup has none today. Smallest useful one: open it for a game page, flip a switch, see it saved, see Reload appear.

## 8. Open questions

1. **Recommended turns off seven features that are on by default** (**ran**): Copy outfit, the ROXTRA avatar editor, quick avatar tools, stacking accessories, Advanced, Buy from Marketplace cards, Mark all chats as read. It is documented and tested, but odd for a button called Recommended. I keep it unless the owner says otherwise.
2. Do the header files and `optionsearch.ts` move to this area (section 0)?
3. Should the export include private profile notes, as the parity table suggests?
4. Welcome card: correct `FEATURES.md`, or build one?

## 9. Not checked

- No browser was opened. Load times, first paint and layout shift of the old pages are unknown here.
- The empty friend names come from a comment and handling in `navSuggest.ts`, not from a live call.
- Size targets are guesses until the core and UI kit exist.
- Live Roblox markup for `/my/account` was last recorded in the repo on 2026-12-16.
