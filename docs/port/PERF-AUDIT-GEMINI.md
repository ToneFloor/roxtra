# ROXTRA Performance Audit — Second Opinion (2026-12-16)

Base commit: `1eafc62` (`main`). Static code audit + `node build.mjs chrome` bundle measurement + `node --test test/unit/*.test.mjs` (63/63 pass). No source code changed.

## 1. Per-Page Script Footprint (Chrome Minified Build)

Since the 2026-12-15 refactor (684 KB across content scripts), total non-lazy content JS has more than doubled to **1,412,603 B** (33 IIFE bundles), and `background.js` grew from 24.4 KB to **54,851 B**. Between 31% and 55% of JS parsed on every page is duplicated shared modules (`theme.ts`, `settingsDefaults.ts`, `icons.ts`, `api.ts`, `dom.ts`, `discoverUi.ts`).

| Page type | Scripts | Total JS (B) | Duplicated shared (B / %) | Notable waste |
|---|---:|---:|---:|---|
| Other (any roblox.com page) | 3 | 108,418 | 34,928 (32%) | `layout.js` (35 KB) at `document_start`; `coreidle.js` (53 KB) |
| Home (`/home`) | 6 | 282,499 | 121,193 (43%) | `btrextras.js` (65 KB) loaded only for `homePlayerCounts` |
| Game (`/games/N`) | 11 | 480,058 | 245,304 (51%) | `events.js` (38 KB) + `outfitpergame.js` (31 KB) OFF by default; `btrextras.js` (65 KB) only for compact badges |
| Profile (`/users/N/profile`) | 9 | 324,366 | 169,253 (52%) | `queuejoin.js` (23 KB) OFF by default |
| Catalog list (`/catalog`) | 6 | 231,935 | 113,602 (49%) | `itemextras.js` (36 KB) only for collapsible Recently Viewed |
| Catalog item (`/catalog/N`) | 10 | 335,832 | 185,233 (55%) | `watch.js` (21 KB) OFF by default |
| Trades (`/trades`) | 4 | 186,821 | 61,635 (33%) | Floating pill only until clicked (78 KB eager) |
| Avatar (`/my/avatar`) | 5 | 242,784 | 82,337 (34%) | `avatareditor.js` (112 KB) eager for a floating pill |
| Friends (`/users/friends`) | 4 | 209,927 | 65,692 (31%) | `friends.js` (102 KB) eager |
| Charts (`/charts`) | 5 | 208,591 | 76,714 (37%) | `discover.js` (64 KB) + `buyhelpers.js` (37 KB) |
| Account (`/my/account`) | 6 | 162,814 | 75,309 (46%) | `unblock.js` (32 KB) OFF by default |

Top duplicated modules across the 33 non-lazy content scripts (via esbuild metafile):
- `src/shared/theme.ts`: **257,694 B** (32 copies × ~8.05 KB — raw unminified `THEME_CSS` template literal imported by `src/shared/dom.ts:2`)
- `src/shared/settingsDefaults.ts`: **135,017 B** (33 copies × ~4.09 KB)
- `src/shared/icons.ts`: **91,596 B** (17 copies × ~5.39 KB — whole icon table bundled even for 1 icon)
- `src/shared/api.ts`: **71,557 B** (29 copies × ~2.47 KB)
- `src/shared/dom.ts`: **51,725 B** (32 copies × ~1.62 KB)
- `src/shared/discoverUi.ts`: **37,910 B** (4 copies × ~9.48 KB; 3 load together on `/games/*`)

---

## 2. Ranked Findings (Player Impact: Page Load → Scroll/Input Lag → Idle/Memory → API Requests)

### 1. [P1 · Page Load] Shared runtime & CSS duplicated 6–11× per page + eager off-by-default/monolithic bundles
- **Where:** `build.mjs:36-73`, `src/shared/dom.ts:2`, `src/shared/theme.ts:24-80`, `src/shared/icons.ts:20-72`, `src/content/btrextras.ts:435-444`, `src/content/layout.ts:268-276`
- **Impact:** Every game page parses **480 KB** across 11 separate scripts (51% duplicated shared modules, including 11 copies of `THEME_CSS` = ~88 KB and 69 KB of `events.js` + `outfitpergame.js` that immediately exit because both default OFF). `btrextras.js` (65 KB, pulling in `outfitView` + `avatarView` + `assetfile`) loads on 7 page types even when only running 15 lines (`compactBadges` on games, `homePlayerCounts` on Home). Always-on scripts (`core.js` + `layout.js` at `document_start`, `coreidle.js` at `document_idle`) total **108.4 KB** on every Roblox page, including the full Layout editor UI (`layout.ts:166-266`) at `document_start`.
- **Fix:** Merge content scripts per page group (`core`, `page-game`, `page-item`, `page-profile`, `page-feed`), emit `THEME_CSS` once via `core.js` (remove the `theme.ts` import from `dom.ts`), split `btrextras.ts` into its page bundles, and lazy-`import()` off-by-default/modal-only UIs (`events`, `outfitpergame`, `queuejoin`, `watch`, `unblock`, `layout` editor, `avatareditor` panel, `trades` panel).

### 2. [P1 · Page Load & Hydration] Unthrottled document-wide `waitFor` observer pinned alive 4–25 s by non-matching selectors
- **Where:** `src/shared/dom.ts:56-59`, `src/content/layout.ts:108-112,280`, `src/content/btrextras.ts:276`, `src/content/gameextras.ts:405`, `src/content/itemextras.ts:258`, `src/content/item3d.ts:56`, `src/content/plus.ts:32`
- **Impact:** `waitFor` observes `document.documentElement` with `{ childList: true, subtree: true }` and runs `document.querySelector(x.sel)` synchronously for every active waiter on every mutation batch during React hydration (no `requestAnimationFrame` coalescing). Several callers keep it active for 4–25 s on pages where the selector can never match: `layout.ts:112,280` waits 15 s for `#HomeContainer > div > div.game-home-page-container > *` on **every non-home page** whenever the user customized Home; `btrextras.ts:276` (25 s) and `gameextras.ts:405` (20 s) wait for badges on badge-less games; `itemextras.ts:258` waits 4 s for `#rx-market` on every non-Limited item (also delaying `#rx-more` mount by 4 s); `item3d.ts:56` waits 8 s for `button.enable-three-dee` on every item without Roblox's 3D button; `plus.ts:32` waits 20 s on off-sale items.
- **Fix:** Coalesce `waitFor`'s observer callback to one `requestAnimationFrame` pass in `src/shared/dom.ts:56`, gate `layout.ts:280` `"home"` region behind `/home`, and replace dead-end waits (`#rx-market`, `button.enable-three-dee`, 20–25 s badge waits) with shorter/scoped checks.

### 3. [P1 · Scroll & Click Lag] Forced synchronous layout (layout thrash) inside per-card loops on Home, Charts, and Friends
- **Where:**
  - `src/content/buyhelpers.ts:196-205,228-232,245` (`/charts`, `/discover`, `/home`, ON by default)
  - `src/content/home.ts:161-169,177-184,234-252,592,599` (`/home`, ON by default)
  - `src/shared/friendcatUi.ts:205-211,287-290` (`/users/friends`, ON by default)
  - `src/content/discover.ts:174,184,211,223-235` (`/charts`, `/discover`, ON by default)
  - `src/content/profile.ts:78-85` (`/users/*/profile`, ON by default)
- **Impact:** All four list decorators interleave DOM writes with `getComputedStyle()` reads inside card loops:
  - `buyhelpers.ts:199-205` deep-clones each paid card subtree (`cloneNode(true)`), mutates DOM, and calls `getComputedStyle(host).position` for up to 50 cards per scroll flush.
  - `home.ts:164,183` appends `.rx-pin` then walks up 4 parents calling `getComputedStyle(node.parentElement).display` on every friend tile, re-run on every carousel mutation (`home.ts:599`).
  - `friendcatUi.ts:288` appends organize buttons/marks/tags then reads `getComputedStyle(tags.parentElement).textAlign` per categorized card.
  - `discover.ts:227-228` writes `style.order` / `data-rx-off` (`display:none`) per carousel group then calls `canOrder(parent)` (`getComputedStyle`) twice on the next group; `discover.ts:174,184` also runs up to 100 full-document `querySelectorAll` scans per vote batch.
- **Fix:** Batch style reads before DOM writes (or check container layout once per parent instead of per card, apply `.rx-paid-host` unconditionally via CSS without `getComputedStyle`, and remove `cloneNode(true)` in `buyhelpers.ts:199`).

### 4. [P1 · Idle CPU & Battery] Service worker woken on EVERY cookie change and EVERY closed tab across ALL websites
- **Where:** `src/background/rbx.ts:43`, `src/background/accounts.ts:321-322,358`, `src/background/background.ts:5`, `src/background/playtime.ts:149,152,159`, `src/background/notify.ts:94,246,259`, `src/background/contextmenu.ts:28`
- **Impact:** `chrome.cookies.onChanged` (`rbx.ts:43`) has no host/name filter in Chrome, so **every cookie write on every site in the browser** wakes ROXTRA's MV3 service worker. `chrome.tabs.onRemoved` (`accounts.ts:322`) wakes it on **every closed tab on any site** and `webNavigation.onCommitted` (`accounts.ts:321`) wakes it on **every `www.roblox.com` navigation**, even though `accounts.enabled` is OFF by default. Four `storage.onChanged` listeners (`playtime.ts:149,152`, `notify.ts:246`, `contextmenu.ts:28`) also wake the worker on every `storage.local` write from any Roblox tab. Every cold wake immediately runs top-level `migrateSettings()` (`background.ts:5`), `ensureAlarm()` **twice** (`playtime.ts:159` + `notify.ts:94`), `ensureNotifyAlarm()` + `dropStale()` (`notify.ts:259`), and `serial(recover)` (`accounts.ts:358`) — ~8–10 `chrome.storage` ops per wake.
- **Fix:** Drop global `cookies.onChanged`, `tabs.onRemoved`, and `storage.onChanged` listeners (re-check session cookie/switcher state on demand and push settings updates via `runtime.sendMessage`), and move top-level startup routines into `onInstalled`/`onStartup` + message handlers.

### 5. [P1 · Roblox Rate Limits & Load Lag] `/catalog` fires up to 60 sequential `is-owned` requests + wasted CSRF POST per page
- **Where:** `src/content/btrextras.ts:101-119,132-135`, `src/shared/btrextras.ts:25-35`
- **Impact:** Enabled by default (`catalog.ownedMarker: true`). On every logged-in `/catalog` visit, `ownedMarkers()` sends `POST catalog.roblox.com/v1/catalog/items/details` (triggering a 403 CSRF handshake + OPTIONS preflight) and expects a boolean `owned` property (`ownedFromBatch`). Because Roblox's batch `catalog/items/details` payload does not include `owned`, `btrextras.ts:110-118` falls back to up to **60 sequential `GET inventory.roblox.com/v1/users/${uid}/items/${type}/${id}/is-owned` requests** as the user scrolls, risking 429s. Additionally, `scan()` (`btrextras.ts:133`) calls `JSON.parse(sessionStorage.getItem(OWNED_KEY))` and scans all cards on every debounced DOM mutation (250 ms).
- **Fix:** Remove the 60-request per-item `is-owned` fallback (use a batched owned-items/inventory check or gate behind opt-in), and keep the owned cache in memory instead of re-parsing `sessionStorage` on every mutation.

### 6. [P2 · Scroll, Click & Style Recalc Lag] Wide `TreeWalker` observers/click handlers, `querySelectorAll("*")` per friend card, and global substring CSS selectors
- **Where:**
  - `src/content/profilestyle.ts:107-119` (ON by default when profile has `[rx1...]` style)
  - `src/shared/revealRun.ts:75-76`, `src/shared/revealDom.ts:73,89` (ON by default on `/home` and `/users/friends`)
  - `src/shared/theme.ts:52,78-79` (injected on every Roblox page via `ensureTheme()`)
- **Impact:** `profilestyle.ts:110-118` observes `.profile-platform-container` (nearly the whole profile page) with `{ childList, subtree, characterData }` for 30 s running `createTreeWalker` on every added/changed text node, and attaches a permanent capture `click` listener that walks every text node of the entire profile 60 ms after **every click**. `revealRun.ts:75-76` observes Home/Friends lists permanently (including `characterData` and `src`/`href` attributes) and runs `findDeleted()` which executes `card.querySelectorAll("*")` on **every friend card** (`revealDom.ts:89`). `theme.ts:78-79` injects `[id^="rx-"] :is(button,a,select,input,textarea,summary,label), :is(button,a,select,input,summary)[class*="rx-"]` globally, forcing style-recalc substring/ancestor checks against every interactive element on Roblox.
- **Fix:** Scope `profilestyle.ts:107-118` to the About/bio node only, replace `card.querySelectorAll("*")` in `revealDom.ts:89` with targeted label selectors, and replace `[id^="rx-"]`/`[class*="rx-"]` in `theme.ts:52,78-79` with a single `.rx-root` class.

### 7. [P2 · Roblox Rate Limits & Redundant Requests] Unneeded CSRF POST on every non-Limited item page + unshared thumbnail queue + oversized Home/Bot bursts
- **Where:**
  - `src/content/item.ts:54-55` (ON by default on `/catalog/:id`)
  - `src/shared/api.ts:145-157`
  - `src/content/home.ts:269-287` (ON by default on `/home`)
  - `src/content/gameextras.ts:538-557,582` (bot detector opt-in; `friendsWhoPlayed` ON by default)
- **Impact:**
  - `item.ts:54` fires `getResaleData(id)` and `getCatalogDetails([id])` (`POST catalog/items/details` → 403 CSRF handshake + OPTIONS + 200 POST) in parallel on **every catalog item**, then discards both on the ~99% of non-Limited items (`item.ts:55`); meanwhile `itemextras.ts:48,211` and `btrextras.ts:247` call two more separate item-details endpoints on the same page.
  - `thumbCache` and `thumbQueue` (`api.ts:145-147`) are bundle-local (not in `shared()`) and `flushThumbs()` passes `ttl: 0` (`api.ts:157`), breaking cross-bundle thumbnail dedupe/batching and leaving `thumbCache` uncapped.
  - `home.ts:269-287` fetches the user's entire friends list plus up to **4 `presence/users` POST batches (400 friends)** even though the Home carousel only shows ~20–50 tiles.
  - `gameextras.ts:538-557` (`games.botDetector`, opt-in) triggers above the fold on load: consumes 1 of the 3 req/min `getServers` quota, sends 3 thumbnail batch POSTs for 250 tokens, and downloads/decodes/hashes up to **250 PNGs on a 2D canvas** on the main thread; `gameextras.ts:582` calls raw `fetch()` for `friendsWhoPlayed`, bypassing `rbx()` cache/concurrency/timeout.
- **Fix:** In `item.ts:54`, await `getResaleData(id)` before calling `getCatalogDetails([id])`; move `thumbCache` (capped) and `thumbQueue` into `shared()`; limit `home.ts:282` presence lookups to visible carousel IDs; run `gameextras.ts:538` on click/idle and route `gameextras.ts:582` through `rbx()`.

### 8. [P2 · Page Load & Storage Fan-out] 6–14 duplicate `loadSettings()` reads, per-bundle `coexist` probes, and `getAuthedUserId()` bypassing `<meta name="user-data">`
- **Where:** `src/shared/settingsCore.ts:11-14,49-53`, `src/content/global.ts:67`, `src/content/streamer.ts:55`, `src/content/peek.ts:191`, `src/content/powersearch.ts:61`, `src/content/accountsLauncher.ts:88`, `src/content/layout.ts:283`, `src/shared/coexist.ts:13-27`, `src/content/trades.ts:538`, `src/content/transactions.ts:165`, `src/content/friends.ts:348`, `src/content/groupextras.ts:376`, `src/content/inventory.ts:257`, `src/content/avatareditor.ts:486`
- **Impact:** `settingsCore.ts` does not cache settings or fan out `storage.onChanged` via `shared()`, so even inside the 3 always-on bundles `loadSettings()` runs **6 times** (rising to **14** on `/games/*` and **13** on `/catalog/*`) and registers 6–9 `storage.onChanged` listeners per tab. `coexist.ts:13` caches RoGold detection per bundle, firing repeated failing `chrome-extension://` fetches (`net::ERR_FAILED`) across 7 bundles. Six page panels call `getAuthedUserId()` directly instead of `viewerId()`, paying an unnecessary `users/authenticated` request when `<meta name="user-data">` is already on the page.
- **Fix:** Memoize `loadSettings()` and a single `storage.onChanged` dispatcher on `shared()` in `settingsCore.ts`, memoize `coexist.ts:13` on `shared().facts` (or background `storage.session`), and replace direct `getAuthedUserId()` calls with `viewerId()`.

### 9. [P3 · Memory & Storage Quota] Full-storage `get(null)` prune, uncapped `localStorage`/`thumbCache`, and unguarded 1-min playtime alarm
- **Where:** `src/background/playtime.ts:122,143`, `src/background/rolimons.ts:45`, `src/shared/api.ts:145`, `src/content/gameextras.ts:559`
- **Impact:** `pruneStorage()` (`playtime.ts:122`) reads the entire `chrome.storage.local` via `get(null)` (pulling in the uncapped Rolimons table `rx.rol.items`, up to 4,000 `roxtra.tags.cache` entries, `roxtra.tags.roster`, and 5,000 `roxtra.inventory.archive` items into worker memory). The 1-min playtime alarm (`playtime.ts:143`) runs 1,440×/day even when the user is idle/locked with no Roblox tab open. `rx.bot.${placeId}` (`gameextras.ts:559`) accumulates in `localStorage` without eviction, and `thumbCache` (`api.ts:145`) grows without a cap on long SPA sessions.
- **Fix:** Store playtime shard keys in `K_META` (or use `chrome.storage.local.getKeys()`) instead of `get(null)`, skip playtime ticks when `chrome.idle` is idle/locked without Roblox tabs, cap `thumbCache` (e.g., 500 entries) and `rx.bot.*` (e.g., 50 entries), and slim stored Rolimons rows to used fields only.

### 10. [P3 · Localized Input / Observer / Burst Issues]
- `src/content/unblock.ts:103-109`: `oninput` calls `renderList()` on every keystroke, destroying and recreating the search `<input>` itself and re-focusing it — **Fix:** update only the `.rx-list` container on input instead of rebuilding the search bar.
- `src/content/gameextras.ts:431-432`: permanent `.game-badges-list` `MutationObserver` attaches even when both `games.badgeDate` and `games.badgeOwnership` are off — **Fix:** guard observer creation behind `if (s["games.badgeDate"] || s["games.badgeOwnership"])`.
- `src/shared/friendcatUi.ts:136-137`: `storage.onChanged` on `ck` triggers `schedule()` immediately before `loadCats()` resolves, then again after — **Fix:** run `schedule()` only inside the `.then(...)` branch for `ck` and synchronously only for `pk`.
- `src/shared/usertagsApi.ts:68-78,126-154`: opening Friend tools with >40 uncached friends (`PAGE = 60 > ROSTER_BREAKEVEN = 40`) fetches up to 120 paginated group-user requests sequentially (`getRoster`) — **Fix:** lower default page/batch lookup or defer staff/star roster fetch behind an explicit "Check staff/star" click.
- `src/content/groupextras.ts:103,354`: `addVisits` fetches up to 10 pages (500 games) eagerly on every community page load, and `setTimeout(paint, ms)` at `[2500, 6000, 12000]` can trigger overlapping runs while `addVisits` is still in flight — **Fix:** guard each `add*` helper with an in-flight flag and trigger `addVisits` on visibility/idle.

---

## 3. Status of Earlier `docs/port/PERF-AUDIT.md` Items

| Earlier item | Status | Evidence on `main` (`1eafc62`) |
|---|---|---|
| **F1** Profile 13-request burst (dup `users/N`, v1+v2 groups, eager `creatorStats`) | **Fixed** | `users/N` deduped via `shared().cache` (`src/shared/api.ts:10-13`), group roles unified to v1 (`src/shared/usertagsApi.ts:82`, `src/content/profileextras.ts:71`), `creatorStats()` gated behind About dialog click (`src/content/profileextras.ts:188,206`), logged-out `profiles/batch/get` skipped (`src/content/usertags.ts:96`). |
| **F2** Per-bundle API cache, CSRF handshake, copy-pasted `viewerId`/`hasPlus` | **Partially fixed** | `rbx()` cache/inflight/CSRF/slots moved to `shared()` (`src/shared/shared.ts:13-16`, `src/shared/api.ts:10-13,36-38`); `viewerId()`/`hasPlus()` unified (`src/shared/session.ts:29,48`). **Still open:** `thumbCache`/`thumbQueue` still per-bundle (`src/shared/api.ts:145-147`), 6 files still call `getAuthedUserId()` directly (`trades.ts:538`, `transactions.ts:165`, `friends.ts:348`, `groupextras.ts:376`, `inventory.ts:257`, `avatareditor.ts:486`), and `gameextras.ts:582` uses raw `fetch()`. |
| **F3** 40.6 KB `OPTIONS` settings registry inlined into every bundle | **Fixed (regressed via new dupes)** | `OPTIONS` split out (`src/shared/settingsCore.ts`, `settingsDefaults.ts` = 4.1 KB). **New regression:** `theme.ts` (8.05 KB × 32 = 258 KB), `icons.ts` (5.4 KB × 17 = 92 KB), `settingsDefaults.ts` (135 KB), and `btrextras.js` (65 KB) pushed total content JS back to 1.41 MB. |
| **F4** 10–11 simultaneous document-wide `waitFor` observers | **Partially fixed** | Consolidated to one shared observer (`src/shared/dom.ts:47-60`). **Still open:** unthrottled synchronous `querySelector` on every mutation batch (`dom.ts:56-58`) and 4–25 s dead-end waits (`layout.ts:112`, `btrextras.ts:276`, `gameextras.ts:405`, `itemextras.ts:258`, `item3d.ts:56`, `plus.ts:32`). |
| **F5** 5 always-on bundles (276 KB), Power Search 36 KB eager | **Partially fixed (regressed)** | Power Search UI, `robuxconv`, and `outfitrotator` are now lazy ES modules (`powersearch.ts:17`, `lazyfeatures.ts:16`). **Still open:** still 3 always-on scripts (`core.js` + `layout.js` + `coreidle.js`), `layout.js` (35 KB) still runs at `document_start` with full editor inline, and `coreidle.js` grew from 31.7 KB to 52.7 KB (total 108.4 KB on every page). |
| **F6** Per-bundle `loadSettings()` read & `storage.onChanged` fan-out | **Still open** | `src/shared/settingsCore.ts:11-14,49-53` has no `shared()` cache/dispatcher; 6–14 `storage.local.get` calls and 6–9 `onChanged` listeners per page. |
| **F7** Per-bundle failed `fetch(chrome-extension://<RoGold>/...)` probe | **Still open** | `src/shared/coexist.ts:13-27` still caches only in bundle-local `let cached` across 7 bundles. |
| **F8** Persistent `outfit3d.ts` observer never disconnected | **Fixed (new observers added)** | `outfit3d.ts` was removed (`486c730`). **New open observers:** `profilestyle.ts:110-118`, `revealRun.ts:75-76`, `btrextras.ts:65-70,146,287,431`, `gameextras.ts:431`, `profile.ts:86`. |
| **F9** Empty `<style>` nodes and always-on Layout editor button | **Partially fixed** | Empty `<style>` nodes fixed (`src/shared/dom.ts:32`). **Still open:** `#rx-lay` button + 2.4 KB CSS + 35 KB `layout.js` still injected on every page (`src/content/layout.ts:268-276`). |
| **F10 / §4** Service worker `storage.onChanged` wake-ups, `get(null)` prune, playtime idle check, uncapped Rolimons table | **Still open (worsened)** | Now 4 `storage.onChanged` listeners (`playtime.ts:149,152`, `notify.ts:246`, `contextmenu.ts:28`) **plus** global `cookies.onChanged` (`rbx.ts:43`), `tabs.onRemoved` (`accounts.ts:322`), and `webNavigation.onCommitted` (`accounts.ts:321`); `pruneStorage` still calls `get(null)` (`playtime.ts:122`); playtime alarm has no idle/tab check (`playtime.ts:143`); `rx.rol.items` still uncapped (`rolimons.ts:45`). |
| **Plan A–H** Consolidation items | **Mixed** | **Done:** A (`shared/session.ts`, partial), E (partial: Power Search / `robuxconv` / `outfitrotator` / `settings-ui` / `creator-ui` / `explorer-ui`), H (`settingsdefaults.test.mjs`, `shared.test.mjs`). **Still open:** B (single settings read/watch), C (shared `onVisible`), D (page-group merging), E (remaining eager panels: `layout` editor, `avatareditor`, `trades`, `events`, `outfitpergame`, `queuejoin`, `watch`, `unblock`), F (idle gating for `discover` votes / `itemextras` / `groupextras`). |
