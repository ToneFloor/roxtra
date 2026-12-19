# Roxtra performance audit (2026-12-15)

Scope: audit only, no source changed. Build: `RX_OUT=dist-perf node build.mjs chrome` (27 content bundles at build time, since deleted). A 28th bundle, `content/gamestore`, landed in build.mjs while this ran: it is NOT in the numbers below, so game pages are now 11 bundles, not 10.
Method: headless Playwright Chromium, logged out, fresh profile per load, 3 loads per cell, medians, one browser at a time, 6 s gap. Raw data and scripts live in the audit scratchpad (`scratchpad/perf/`), not in the repo.

## 0. Verdict

Roxtra is cheap in absolute terms. Medians over 3 loads, with versus without the extension, on 5 live pages:
- Heap: +0.5 to +0.9 MB (tight, reliable: every run within 0.1 MB).
- DOMContentLoaded: +84 to +100 ms. Load: +90 to +224 ms. At or just above the noise floor (see section 3).
- Extension DOM: 13 to 87 nodes per page.
- Long tasks: not distinguishable from Roblox's own (Roblox alone blocks 550 to 1480 ms per load).
- No timer or observer found that runs forever or scales with page activity. Every always-on listener is passive or cheap.

The real costs are structural, not hot loops: (a) a 40.6 KB settings registry copied into every bundle, (b) per-bundle API caches, so the same Roblox calls are repeated by different bundles, (c) up to 10 to 11 separate document-wide `waitFor` observers on a game or item page, (d) a 13-request burst on every profile load.

## 1. Static inventory (from build.mjs:26-53 and dist-perf)

Bundle bytes are minified. "Real" is bytes minus the 40,623 B settings registry that esbuild inlines into every bundle (measured by bundling `settings.ts` alone).

| bundle | run_at | bytes | real | matches |
|---|---|---|---|---|
| global | start | 43,744 | 3 K | ALL |
| layout | start | 56,895 | 16 K | ALL |
| streamer | start | 45,630 | 5 K | ALL |
| peek | idle | 54,070 | 13 K | ALL |
| powersearch | idle | 76,259 | 36 K | ALL |
| servers | idle | 66,906 | 26 K | /games/* |
| gameextras | idle | 73,049 | 32 K | /games/* |
| playtime | idle | 44,659 | 4 K | /games/* |
| events | idle | 69,189 | 29 K | /games/* |
| buyhelpers | idle | 63,384 | 23 K | /games /catalog /bundles /game-pass /library /charts /discover /home |
| item | idle | 49,143 | 9 K | /catalog/* |
| item3d | idle | 50,532 | 10 K | /catalog/* |
| itemextras | idle | 57,080 | 17 K | /catalog/* /bundles/* /catalog /catalog?* |
| plus | idle | 49,721 | 9 K | catalog, bundles, /my/avatar |
| watch | idle | 45,272 | 5 K | /catalog/* /bundles/* |
| profile | idle | 66,681 | 26 K | /users/*/profile* |
| profileextras | idle | 54,982 | 14 K | /users/*/profile* |
| usertags | idle | 57,669 | 17 K | /users/*/profile* |
| outfit3d | idle | 48,682 | 8 K | /users/*/profile* |
| trades | idle | 84,304 | 44 K | /trades* |
| transactions | idle | 58,007 | 17 K | /transactions* |
| banned | idle | 58,727 | 18 K | /banned-users/*, /request-error* |
| friends | idle | 75,892 | 35 K | /users/friends*, /users/*/friends* |
| groupextras | idle | 64,570 | 24 K | /communities*, /groups* |
| inventory | idle | 64,127 | 24 K | /users/*/inventory*, favorites |
| home | idle | 68,155 | 28 K | /home* |
| discover | idle | 78,160 | 38 K | /charts*, /discover* |
| avatareditor | idle | 87,644 | 47 K | /my/avatar* |
| (lazy) view3d | on demand | 23,583 | n/a | web_accessible, import() |
| background | n/a | 61,606 | n/a | service worker |

Scripts and bytes that load per page type (all bundles, minified):

| page | scripts | bytes | of which settings copies |
|---|---|---|---|
| any other page (about, etc.) | 5 | 276,598 | 203 K (73%) |
| community /communities/1/x | 6 | 341,168 | 244 K |
| /trades | 6 | 360,902 | 244 K |
| /transactions | 6 | 334,605 | 244 K |
| /catalog | 7 | 383,399 | 284 K (74%) |
| /my/avatar | 7 | 413,963 | 284 K |
| /charts | 7 | 418,142 | 284 K |
| home | 7 | 408,137 | 284 K |
| profile | 9 | 504,612 | 366 K (72%) |
| item /catalog/N/x | 11 | 591,730 | 447 K (76%) |
| game /games/N/x | 10 (now 11) | 593,785 | 406 K (68%) |

All content bundles total 1,713,133 B; 27 x 40,623 = 1,096,821 B of it (64%) is the same settings array.

Injected on ALL pages (5 bundles, 276,598 B) and what each does at load:
- global (start): reads settings, writes one tiny `<style>` (412 B by default). No observer, timer or network. global.ts:67.
- layout (start): one `storage.get` for layout + settings; injects the "Layout" editor button (a fixed div plus 2.4 KB CSS) on every page, plus 4 EMPTY `<style>` nodes (roxtra-retro and 3 roxtra-layout-*, layout.ts:84, :285). Also 2 `storage.onChanged` listeners. layout.ts:282-300.
- streamer (start): sync `localStorage` read, one `storage.get`, one capture keydown listener. Nothing if off. streamer.ts:46-62.
- peek (idle): `mouseover`, `mouseout`, `keydown`, `scroll` listeners (mouseover and mouseout are passive; keydown and scroll registered per setEnabled). Per mouseover runs `closest("a[href*='/users/']")`. peek.ts:167.
- powersearch (idle): 36 KB of real code parsed on every page for a toolbar button and a hotkey; keydown capture on window, up to 3 `setTimeout` retries to find the header. powersearch.ts:441-475. The search UI is not used until the user opens it.

## 2. Findings ranked by impact

### F1. Profile page fires a 13-request burst at load; 4 of them are duplicates or handshakes
Evidence (CDP initiator = chrome-extension, logged out, same 13 every run): `users/authenticated` 401, `profiles/batch/get`, `get-profiles`, `groups/v2/users/N/groups/roles`, `users/N` TWICE, `profiles/get`, `games/v2/users/N/games`, `avatar/v1/users/N/avatar`, `groups/v1/users/N/groups/roles`, `catalog/items/details` POST (403 CSRF handshake, then 200), `thumbnails/v1/assets`. The with-minus-without diff is +16 API requests; add the OPTIONS preflight per JSON POST. Logged in it is more (friend and mutual facts, creator stats).
Causes:
- `users/N` fetched by usertagsApi.ts:93 and by profileextras.ts:173 (`getUser`). Separate bundles, separate caches.
- Group roles fetched twice via different API versions: usertagsApi.ts:78 (v2) and profileextras.ts:84 (v1).
- `creatorStats` loops up to 4 pages of games plus up to 4 batches of `games?universeIds` (profileextras.ts:48, :70-85) for every profile, unprompted, once the card is visible (it sits at the top, so always).
- 4 bundles (profile, profileextras, usertags, outfit3d) each do their own `waitFor` and settings read.
Fix: the session-facts module (section 5) answers `getUser(uid)`, `groupRoles(uid)`, `authedId()` once per tab; creator stats only on click ("Show creator stats") or after `requestIdleCallback` and only with `profileExtras.creator` on; merge the two group-role calls to one version.

### F2. Per-bundle API cache and CSRF state: dedupe does not work across bundles
api.ts:8-11 keeps `csrf`, `cache`, `inflight` as module state, but every content script is its own IIFE, so every bundle has its own copy. Consequences seen live: each bundle that POSTs pays its own 403 handshake (profile page: one wasted POST round trip, item page: one), and identical GETs from different bundles are not merged. Item page: `catalog/items/N/details` is fetched by itemextras.ts:52 and (Plus members) plus.ts:64; `users/authenticated` and `get-profiles` can be fetched independently by plus.ts:25-45, buyhelpers.ts:43-62, itemextras.ts:43-48, gameextras.ts:131-141 (4 copy-pasted `viewerId`/`userId`, 2 copy-pasted `hasPlus`; the `<meta name="user-data">` shortcut avoids it logged in, but logged-out game pages still make a failing `users/authenticated` call, 401, measured on /games: 1 extra request every load, because the meta tag is absent; the `rx.noUser` sessionStorage flag only helps the next page).
Also: JSON POSTs from a content script are cross-origin, so each costs an OPTIONS preflight (measured: OPTIONS count rises by 1 per ext POST).
Fix: tab-wide cache in one place (section 5). Cheap interim: have `rbx()` mirror `ttl >= 60 s` GET/POST results into `sessionStorage` under `rx.c.<hash>` and share the CSRF token via `sessionStorage`; or route all calls through the service worker (one cache, one CSRF) with `runtime.sendMessage`.

### F3. 40.6 KB settings registry inlined into every bundle
settings.ts:22 (`OPTIONS`, 122 options with long `desc` strings) is imported by every bundle only to build `DEFAULTS` (settings.ts:444) and to call `loadSettings` (:448). Nothing in `content/*` or `background/*` uses `OPTIONS` or `GROUPS` (grep: only the options page does). Cost: 1.1 MB of the 1.7 MB shipped; on a game page about 400 KB of identical strings is read, parsed and allocated 10 to 11 times per navigation (the +0.5 to +0.9 MB heap delta is plausibly this plus per-bundle module state; not separated).
Fix: split `settings.ts` into `settingsDefaults.ts` (`{id: default}` map, roughly 3 KB, used by content and background) and `settingsMeta.ts` (labels, descriptions, groups; options page only). Same API (`loadSettings`, `watchSettings`, `Settings`). Expected: every content bundle drops by about 37 KB (about 65% of total bytes).

### F4. Up to 10 to 11 simultaneous document-wide MutationObservers on game and item pages
`waitFor` (dom.ts:35-48) puts one observer per call on `document.documentElement` with `{childList, subtree}` and runs `document.querySelector(sel)` on every mutation batch until found or timeout (8 to 20 s). Roblox's pages hydrate with thousands of mutations. Concurrent calls at page load (static count):
- game: servers.ts:416, :418; gameextras.ts:91, :165, :166, :390, :599; events.ts:137, :141; playtime.ts:27, :46 (about 9 to 10 live in the first seconds, plus gamestore).
- item: item.ts:82-88, itemextras.ts:142, :255, item3d.ts:35, plus.ts:55, watch.ts:55 (5 to 6).
- profile: profile.ts:100, profileextras.ts:221, usertags.ts:20, outfit3d.ts:103 (4).
- charts/home: buyhelpers.ts:278 (20 s), discover.ts:409, home.ts:412, :414.
This is the only place where cost scales with Roblox's own activity. It could not be isolated from outside (content-script observers are invisible to the page world), so there is no measured number: the aggregate ScriptDuration delta stays within noise (-122 to +116 ms across pages), which bounds it, not proves it free.
Fix: one shared `waitFor` registry per bundle group: a single observer, a `Map<selector, resolvers>`, checks coalesced into one `requestAnimationFrame`, disconnect when the map is empty. Better, if bundles are merged per page (section 5), the registry is automatically shared. Cheapest interim fix: have `waitFor` poll with `requestAnimationFrame`-throttled `querySelector` only after `DOMContentLoaded`, and drop the 20 s ceilings to 8 s.

### F5. Always-on bundles: 5 content scripts on every page, 276 KB, of which `powersearch` is a 36 KB UI used rarely
Measured fixed injection cost on /catalog (3 loads each, DCL / load ms): extension loaded but no content scripts 2890 / 2965; global only 2973 / 3097; the 5 always-on 2929 / 3042; all 7 for that page 2976 / 3083; no extension 2907 / 2984. So the whole extension on a quiet page is about +70 ms DCL and +100 ms load, and most of it is present even with 1 bundle: noise (+/-60 ms, one 3684 ms outlier) is the same size as the effect. Fixed per-script overhead is the likely driver, which merging helps.
Fix: merge global, layout, streamer, peek and a 3 KB powersearch stub (button plus hotkey) into one `core.js`; `powersearch` UI (36 KB) and the layout editor panel load via `import()` of a web-accessible module on first open, same pattern as view3dLoader (build.mjs:24). Saves 4 injections per page, and about 160 KB of duplicated settings parsing per page if F3 is not done first.

### F6. Settings read and `storage.onChanged` listener per bundle
Each bundle calls `loadSettings()` once (a `storage.local.get`) and some register `watchSettings`: global.ts:67, peek.ts:179, layout.ts:282 (plus a second `get`), streamer.ts:55, powersearch.ts:471, playtime.ts:41, profile.ts:114, home.ts:464, discover.ts:402, gameextras.ts:594, watch.ts:65 and others. Reads per page = bundle count: other 5, community 6, trades 6, transactions 6, catalog 7, charts 7, home 7, my/avatar 7, profile 9, game 10 (11), item 11. Extra reads at load: layout (layout key), discover (bookmarks, playtime), powersearch on open only. Each read is async and sub-millisecond, so low impact by itself, but a settings change then fans out as 11 `onChanged` callbacks per tab and wakes every open Roblox tab.
Fix: one read per page: the merged core reads settings once, caches them on a shared `window.__rx` object that the lazily loaded feature modules read synchronously.

### F7. Failed-extension probe `fetch(chrome-extension://<RoGold id>/...)` per bundle
coexist.ts:21-30 probes once per bundle (cached in the bundle's own memory, deliberately not in page storage). Six bundles call it (banned, friends, groupextras, itemextras, servers, transactions), so game and item pages each issue a request that fails (shows as `net::ERR_FAILED` in DevTools) with a 1.5 s abort timer. The failure is immediate when RoGold is absent, so the cost is a few ms and a noisy console, not a delay. Low impact.
Fix: ask the service worker (`runtime.sendMessage({type:"rx-has-rogold"})`), which probes once and keeps the answer in `storage.session`.

### F8. Persistent small observers and listeners (low, but never stop)
- outfit3d.ts:107: `childList` observer on the profile container, never disconnected (profile.ts:108 and profileextras.ts:225 disconnect after 20 and 15 s).
- gameextras.ts:416 (badge list subtree, 250 ms debounce) and home.ts:435 (friend carousel subtree, 300 ms debounce): permanent, scoped to a list, debounced. Acceptable.
- scroll listeners: buyhelpers.ts:275 (capture, passive, 250 ms debounce), discover.ts:412 (capture, passive, 350 ms), plus.ts:124 (passive, 250 ms), peek.ts:170 (passive). All debounced and passive. No `mousemove` page listeners (item.ts:41 and powersearch.ts:310 are on own elements).
- timers: `setInterval` only at servers.ts:80 (cooldown tick, cleared when done) and view3d.ts:532 (1 s countdown, cleared). Nothing that never stops.
Fix: give outfit3d the same 15 s disconnect as its siblings.

### F9. Empty `<style>` nodes and always-on editor button
`injectStyle` (dom.ts:25-33) creates a node even for empty CSS: roxtra-retro, roxtra-layout-sidebar/topbar/home exist on every page with 0 bytes (layout.ts:84, :285). Total injected CSS on every page about 3.4 KB (global 412, layout editor 2,456, power search button 512); item page about 10.6 KB (adds buy 1,461, itemextras 2,260, item 1,615, item3d 1,930). Negligible; fix is `if (!css) { remove; return; }`.

### F10. Service worker (see section 4)
Listener set is lean. The only recurring costs are opt-in (playtime and notifications alarms) and the `storage.onChanged` wake-ups.

## 3. Runtime measurement (logged-out headless Chromium 1280x900, 3 loads each, medians; value in brackets = spread of the 3 runs)

Settle = 11 s after navigation start, heap read after `HeapProfiler.collectGarbage`. Pages: /charts, /users/156/profile, /games/920587237/Adopt-Me, /catalog/1028606/Red-Baseball-Cap, /catalog. (`/home` logged out redirects to a login page, so /charts stands in for it.)

| page | DCL base to ext (ms) | load base to ext (ms) | heap MB | ext DOM nodes (marked rx) | ext API requests |
|---|---|---|---|---|---|
| charts | 2773 to 2857 (+84) | 2824 to 2914 (+90) | 61.5 to 62.1 | +94 (87) | 2 |
| profile | 3190 to 3285 (+95) | 3316 to 3540 (+224) | 59.5 to 60.1 | +84 (73) | 13 |
| game | 2845 to 2945 (+100) | 2895 to 3016 (+121) | 50.8 to 51.5 | +81 (54) | 1 (401) |
| item | 3020 to 3112 (+92) | 3073 to 3202 (+129) | 60.1 to 61.0 | +99 (56) | 5 |
| catalog | 3001 to 3098 (+97) | 3091 to 3230 (+139) | 65.1 to 65.6 | +19 (13) | 0 |

Other deltas (ext minus base, medians):
- Script time (CDP ScriptDuration): charts +78 ms, profile +116, game -122, item +111, catalog -98. Run-to-run spread is 100 to 300 ms, so none of these is significant.
- Long tasks over 50 ms: base 8/8/8/7/12, ext 9/8/6/8/11 (count); blocking time ext minus base: -12, +86, -63, +98, +30 ms. Within noise; Roblox's own scripts produce 550 to 1480 ms of blocking time.
- Style plus layout time: +21, +52, +17, +47, +73 ms (highest on profile and catalog; layout editor and button insertion plus empty style nodes are candidates).
- JS event listeners: +85, +21, +34, +19, +7.
- Extension network requests in the first 10 s (initiator = extension): charts 2 (`games/v1/games`, `games/votes`), profile 13, game 1, item 5 (`resale-data`, `items/details` 403 then 200, `items/N/details`, `assets/N/bundles`), catalog 0. 0 requests were rate limited; the logged-out 401s are `users/authenticated` and the CSRF 403s. Roblox's own beacon traffic differs by +/-14 requests between identical loads (catalog diff +14 with 0 ext requests), so diffs of whole-page counts are noise; only the initiator-based count is trustworthy.
- Heap and DOM-node deltas were identical across all 3 runs of each cell (reliable).

Honest noise statement: base loads alone vary by up to +/-300 ms (item DCL 2895 to 3549). The consistent +84 to +100 ms DCL across five pages is about one standard deviation of that noise. Reading: extension overhead on DCL is somewhere between +20 and +100 ms, load +60 to +220 ms, and not separable from noise on a single page. Logged-in cost is higher than measured (profile facts, friends, presence, resale data); not measurable here because the owner's account is off limits.

## 4. Background service worker

- Alarms by default: NONE. `chrome.alarms.getAll()` is `[]` on a fresh profile and still `[]` after loading an item page. Storage in use at install: 0 bytes. After one item page: one key (`roxtra.recentItems`).
- Alarms that exist only when the user opts in (all default false): `rx-playtime` every 1 min when `playtime.track` or `notify.friends` is on (playtime.ts:119-125); `rx-notify` every 5 min when `notify.trades` or watched items (notify.ts:197-202). With playtime tracking on, the worker wakes 1,440 times a day, each tick doing 2 to 3 `storage.local` writes plus 1 to 2 POSTs even when no Roblox tab is open (no `chrome.idle` or tab check anywhere in background/*). Suggest skipping a tick when `chrome.idle` says locked/idle for more than 5 min, and adding a Roblox-tab-open check.
- Listeners registered at top level: `action.onClicked`; `webNavigation.onBeforeNavigate` filtered to www.roblox.com paths containing /profile (bannedRoute.ts:10, cheap); `runtime.onMessage` x5 (bannedRoute, playtime, openpage, outfitTabs, rolimons); `alarms.onAlarm` x2; `storage.onChanged` x2 (playtime.ts:129, notify.ts:206); `onInstalled`/`onStartup` x4; `notifications.onClicked`.
- Wake sources with default settings: `storage.onChanged` fires the worker for EVERY `storage.local` write from any tab, including the item "recently viewed" writes, search history, layout, Servers recents, even though both handlers filter by key inside (they only act when the settings key or the watched-item key changes). Chrome cannot filter this listener by key. Each wake runs 0 network, but the worker startup cost is paid. Fix: move the "settings changed, re-evaluate alarms" signal to a `runtime.sendMessage` from the options page after save (`options/options.ts` is the only writer that matters), and delete the `onChanged` listeners.
- `chrome.storage.local.get(null)` in `pruneStorage` (playtime.ts:106) reads everything, including the Rolimons table, once per day when playtime tracking is on. Replace with key listing via `getKeys` or by remembering a shard index.
- Storage caps present: playtime MAX_PER_DAY 80, MAX_RECENT 1500, MAX_GAMES 300, plus 13-month shard prune; usertags CACHE_MAX 4000 and 1-day TTL; powersearch HISTORY_MAX 50; recent items 30; servers PRIVATE_CAP 200 and 15 recents per game; notify MAX_LOG 500, MAX_SEEN 400, MAX_NAMES 300; trade rule AUDIT_CAP 200; discover MAX_HIDDEN 2000, playlists 50 lists x 200 items, reminders 200; inventory ARCHIVE_CAP 5000. Not capped by count: the Rolimons item table (`rx.rol.items`, bounded only by what Rolimons returns, and the extension does not request `unlimitedStorage`; default quota is 10 MB). Worst case sizes were not measured; usertags at 4000 entries and inventory at 5000 are the largest and should be checked against real entry sizes.
- The 61.6 KB worker bundle includes the settings registry too (another 40.6 KB; F3 fixes it).

## 5. Consolidation plan (not implemented)

A. `shared/session.ts` ("session facts"), one per tab, owned by the merged core script: `authedId()` (meta tag, else one `users/authenticated`), `hasPlus()`, `getUser(uid)`, `groupRoles(uid)`, `csrf()`. All promise-memoised on `window.__rx.session` so lazily imported feature modules share it. Replaces 4 copy-pasted `viewerId` and 2 `hasPlus` (plus.ts:25, buyhelpers.ts:43, itemextras.ts:43, gameextras.ts:131, and the new gamestore.ts). Expected effect on a profile: 13 to about 9 requests; no duplicate `users/N`, no second CSRF handshake.
B. One settings read per page in the core (`window.__rx.settings`), `watchSettings` fan-out inside one listener. Fan-out is then one callback, not 11.
C. One shared `IntersectionObserver` helper `onVisible(el, fn, {rootMargin})` replacing the 6 hand-rolled copies (gameextras.ts:143, home.ts:109, profileextras.ts:198, itemextras.ts:260, servers.ts:405, plus the card observers in buyhelpers.ts:257, plus.ts:98, discover.ts:117). Same for `waitFor` (F4): one observer, many waiters.
D. Merge by page group, not by feature. Proposed manifest (document_start, one injection each):
   - `core.js` (ALL pages): global + layout + streamer + peek + powersearch stub. About 45 KB real instead of 5 bundles x about 45 KB.
   - `page-game.js`: servers, gameextras, playtime, events, gamestore, buyhelpers (games part).
   - `page-item.js`: item, itemextras, plus, watch, item3d (lazy 3D already), buyhelpers (item part).
   - `page-profile.js`: profile, profileextras, usertags, outfit3d.
   - `page-feed.js` (/charts, /discover, /home): discover, home, buyhelpers (paid price).
   - keep `trades`, `transactions`, `friends`, `inventory`, `groupextras`, `banned`, `avatareditor` as they are (one or two bundles per page already).
   Net per page: other 5 to 1, game 10 to 2, item 11 to 2, profile 9 to 2, charts/home 7 to 2.
E. Lazy code, loaded with `import()` of a web-accessible module (same as view3dLoader) on first interaction or visibility: powersearch UI (36 KB, on Ctrl+K or button), layout editor panel, servers UI (on Servers tab visible), gameextras bookmarks modal and badge tools, events panel, trades risk and rules panels, avatareditor panels, inventory archive, discover roulette and playlists windows, creator stats (profileextras), usertags "+ Category" menu. Rule: what runs at load is only the hook that decides whether to load the rest.
F. Gate heavy startup work on idle: `requestIdleCallback` for profile creator stats, charts like-ratio votes, item `bundles` and `price-floor` calls. The first paint should not wait on, or compete with, extension fetches.
G. Order of work by value per effort: F3 (settings split, small, safe, -65% bytes), F2 sessionStorage cache or session module (medium), F1 creator stats on demand (small), F4 shared `waitFor` (small), F5 core merge plus powersearch lazy (large, do last).
H. Guard rails to keep it from regressing: a unit test that fails if `OPTIONS` descriptions leak into a content bundle (size budget per bundle, e.g. fail above 25 KB real), and a Playwright check that counts `chrome-extension` initiated requests per page type against a budget (charts 2, profile 9, game 1, item 5, catalog 0). Both can run from `scratchpad/perf/measure.mjs` logic.

## 6. Not found / ruled out

- No `setInterval` or polling on page load; no page-wide `subtree` observer that lives longer than its timeout, except the two scoped permanent ones listed in F8.
- No `scroll`, `resize`, `mousemove` listener without passive or debounce on the page.
- No synchronous `chrome.storage` use; `localStorage` and `sessionStorage` reads are tiny and one-shot (streamer.ts:46, gameextras bot cache, buyhelpers paid cache).
- Features fetch lazily where it counts: Servers (IntersectionObserver on a hidden tab), Events (on click), 3D viewers (on click), Power Search (on open), Rolimons (only when asked, 10 min floor), Plus prices (only for Plus members). `buyhelpers` restricted-game and hidden-item probes only fire when the page is already an error page.
- The service worker does nothing at default settings.

## After refactor (2026-12-15, same day)

Steps done: F3 settings split, F2 tab-wide shared state + session facts, F4 one shared `waitFor` observer, F5 partial (Power Search UI lazy, always-on bundles merged 5 to 3, no empty `<style>` nodes), F1 profile diet. Not done: page-group merging (plan D), shared `onVisible` helper (plan C), F6 single settings read, F7 coexist via worker, F8 outfit3d disconnect, worker `onChanged` wake-ups.

What changed (behaviour, settings ids, defaults and storage keys unchanged):
- `src/shared/settingsCore.ts` (defaults + load/save/watch) is what content scripts and the worker import; `settings.ts` (labels, descriptions) only reaches the options page. `settingsDefaults.ts` is GENERATED from `OPTIONS` by `scripts/gen-defaults.mjs`, which `build.mjs` runs first; `test/unit/settingsdefaults.test.mjs` fails on drift, on any content script importing `settings.ts`, and if `settingsCore` passes 8 KB.
- `src/shared/shared.ts`: `globalThis.__roxtraShared` (versioned) in the extension's isolated world holds the `rbx()` cache, in-flight map, CSRF token (+ a handshake lock so concurrent first POSTs pay one 403), the 4 concurrency slots, session facts and the `waitFor` registry. Page scripts cannot see it. `src/shared/session.ts` has `viewerId()`, `metaViewerId()`, `hasPlus()`; the 5 copied viewer-id and 3 copied hasPlus functions are gone (plus, buyhelpers, itemextras, gameextras, home, gamestore, item3d, powersearch, profileextras). `test/unit/shared.test.mjs` bundles api.ts several times (as separate content scripts are) and checks one request, one handshake, one session answer.
- `waitFor` keeps its signature; all callers in all bundles share one `MutationObserver`, disconnected when the last waiter resolves or times out.
- Power Search: `content/powersearch.ts` is now only the key listener + button; the window is `content/powersearch-ui.js` (web_accessible, `import()` on first open, same pattern and notes as `view3dLoader.ts`). Always-on: `core.js` (global + streamer, start), `coreidle.js` (peek + Power Search hook, idle), `layout.js` unchanged. `injectStyle("", ...)` no longer creates empty nodes.
- Profile: viewer id via session (no `users/authenticated` when the page answers it), usertags uses the same `groups/v1/.../roles?includeLocked=true` URL as the profile card (one request), friend/mutual `profiles/batch/get` skipped for logged-out visitors (it returns nothing for them), creator stats start on `requestIdleCallback` (same rows appear, after the page's own work).

Bytes per page type (minified content scripts, chrome build; "before" is the tree as committed this morning incl. gamestore, the registry had grown to about 45 KB per copy):

| page | scripts before | bytes before | scripts after | bytes after | change |
|---|---|---|---|---|---|
| other | 5 | 315,978 | 3 | 51,667 | -84% |
| community | 6 | 388,393 | 4 | 79,707 | -79% |
| trades | 6 | 408,158 | 4 | 99,332 | -76% |
| transactions | 6 | 381,829 | 4 | 72,994 | -81% |
| catalog | 7 | 438,500 | 5 | 86,119 | -80% |
| my/avatar | 7 | 469,095 | 5 | 116,240 | -75% |
| charts | 7 | 474,449 | 5 | 121,751 | -74% |
| home | 7 | 463,400 | 5 | 111,066 | -76% |
| profile | 9 | 575,498 | 7 | 135,018 | -77% |
| item | 11 | 678,466 | 9 | 149,271 | -78% |
| game | 11 | 748,233 | 9 | 218,742 | -71% |

All content scripts 2,010,238 to 684,157 B; background 69,482 to 24,388 B; options page 69,581 to 72,829 B (carries both the registry and the generated map); Power Search UI 34 KB is fetched only when opened.

Runtime (same `measure2.mjs` method plus an isolated-world probe, `scratchpad/perf/measure3.mjs`, 3 loads per page, logged out, medians; "ext requests" counts chrome-extension-initiated requests in the first 10 s incl. the coexist probe on both sides):

| page | ext requests before | after | DCL ext before / after (ms) | load ext before / after (ms) | heap MB before / after |
|---|---|---|---|---|---|
| charts | 2 | 2 | 2857 / 2700 | 2914 / 2751 | 62.1 / 62.0 |
| profile | 13 | 9 | 3285 / 2956 | 3540 / 3174 | 60.1 / 60.1 |
| game | 2 | 1 | 2945 / 2776 | 3016 / 2831 | 51.5 / 51.5 |
| item | 6 | 6 | 3112 / 2926 | 3202 / 3002 | 61.0 / 60.9 |
| catalog | 0 | 0 | 3098 / 2827 | 3230 / 2925 | 65.6 / 65.5 |

- Profile now: `get-profiles`, `users/156`, `games/v2/users/156/games`, `profiles/get`, `groups/v1 roles`, `avatar`, `items/details` 403 + 200 (the only handshake of the tab), `thumbnails/assets`. Every call once (`test/e2e-profile-requests.mjs`, budget 9). Game: the logged-out `users/authenticated` 401 is gone. Item: unchanged count (its calls are distinct endpoints; one handshake).
- Document-wide `waitFor` observers: before, one per pending call per bundle (static count: game 9 to 11, item 5 to 6, profile 4, charts/home 1 to 3). After: at most 1 per page; probe at 1 s / 3 s / 11 s shows 1 live observer serving 1 to 3 waiters, 0 by 11 s on every page. The scoped observers in F8 are unchanged and not in this count.
- DCL/load: the "after" loads ran about an hour after the "before" loads and are even below the old no-extension baseline (charts 2773, profile 3190), so the drop is mostly network/time-of-day drift. Honest reading: not separable from noise; no regression. Heap: unchanged within 0.1 MB (the registry copies were not the heap driver).

## After polish (2026-12-15, later the same day)

Always-on content scripts (matches `https://www.roblox.com/*`): `content/robuxconv.js` (18,283 B) and `content/outfitrotator.js` (25,550 B) were two more separate scripts on every page (5 scripts, 120,959 B with core 18,256, coreidle 31,352, layout 27,518). Both are now ES modules (`content/robuxconv-ui.js`, `content/outfitrotator-ui.js`, web_accessible) that `src/content/lazyfeatures.ts` pulls in with `import()` only when `money.mode` is not `off` / `avatar.tools` + `avatar.rotator` are on. The gate is called from the Power Search hook (`powersearch.ts`) with the settings it already loaded and re-uses its one change listener: no new storage read, no new listener, no DOM while the features are off. Always-on now: 3 scripts, 77,558 B (core 18,256, coreidle 31,707, layout 27,595); -2 scripts, -43,401 B (-36%) on every page at default settings. When a feature is on it costs the module (18 / 26 KB) once per page, same as before.

## Floating UI placement (2026-12-17)

shared/inpage.ts (about 1 KB minified, in the page bundles that have a launcher) waits for one anchor through the shared `waitFor`, then re-checks three times (2.5 / 6 / 12 s) and on `hashchange` whether Roblox's re-render dropped the launcher; no observer of its own. shared/dock.ts (about 3 KB) is its own lazy module (`content/dock.js`), loaded only when something really floats; lazy modules that always float (tile toasts, launch notice, layout editor, rotator badge, Queue to join, embedded settings toast) bundle it. Cost while something is docked: ONE ResizeObserver (chat container, its direct children, the docked elements), one `childList` observer on `#chat-container` (no subtree), one click listener on the chat container, one window `resize` listener; re-placing is coalesced into one microtask and reads at most 24 chat boxes. No page-wide observer, no polling, no `:has()`. Not added to core/coreidle: the copy toast (coreidle) and the Streamer Mode pill (core) keep their own centred spot.

## Copy outfit (2026-12-18)

Profile bundle cost: about 450 B minified (the Copy outfit button + "..." item hook in profileOutfits.ts, one optional button in outfitView.ts). Everything else is the lazy module `content/copyoutfit-ui.js` (about 68 KB raw / 24 KB gzip, mostly shared avatar/quickbuy/plus code), imported only on a Copy outfit click. Requests on open: target look (1), one batched catalog details POST for all items (+1 for bundles), is-owned per item (4 at a time through `rbx()`'s pool, private 60 s cache, `retry429: false`: a 429 leaves the item "unknown", never "owned"), at most 8 bundle look-ups (one answer covers every part of that bundle), balance (1), thumbnails through the batched `thumb()`. No observers; no `:has()`. Buying is sequential by design (one line at a time).
