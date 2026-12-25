# Area spec: Themes, layout and streamer mode (`look`)

> Written before and during the rewrite. `src/shared`, `src/content`, `src/background`, `src/options`, `src/avatarapp`, `src/assets`, `test/unit` and line numbers in `scripts/` are 0.8.0's: look in tag `v0.8.0`.

Phase 1 spec, 2026-12-21, written from 0.8.0 (`8921a19`). Line numbers refer to the old files.
Labels: **ran** = I executed the old code and saw it. **read** = seen in the code only. **Guess** = not proven.
Nothing here was checked on a signed-in Roblox page. Most signed-in selectors below were never checked there either.

## 0. Where the brief does not fit (decide before phase 2)

1. **`src/content/global.ts` belongs to `foundation`, but it is all look CSS** (accent, AMOLED, corners, font, width, hide switches, custom CSS, pack injection). Proposal: `look` owns the CSS, core only injects a string.
2. **Home sections are split.** The model and editor are mine, the code that applies them (`homeSections.ts`) is `home-friends`. Two owners write one data shape. Proposal: `look` owns model, apply and editor. `home-friends` only puts `data-rx-hs="<key>"` on the boxes it inserts.
3. **The retro greeting is split** the same way: message rules mine, box `home-friends`. Proposal: I build `motd.ts` and the message list as a small module with no UI; `home-friends` uses it through my `public.ts`.
4. **Three files are shared infrastructure, not look:** `shared/dock.ts` (used by 9+ features), `shared/layoutPanel.ts` (also used by communities), `shared/theme.ts` (all tokens). They should be `ui`. My rules for them are in 3.5 and 6.
5. **Two tests are not mine:** `e2e-item-layout.mjs` tests buy helpers and item values (`catalog-buying`, `trades-money`). `e2e-play-layout.mjs` tests Quick Play (`servers`).
6. **No owner at all:** `docs/THEMING.md`, `docs/theme-pack.schema.json`, `messages/motd.txt`. I will treat them as mine unless told otherwise. A unit test ties the first two to the code.
7. **Simpler build:** most of this area is "settings in, one CSS string out". So compile once when a setting changes, store the string, and inject it. See 5.1.

## 1. Features

Pages: "all" = every `https://www.roblox.com/*` page (not `create.roblox.com`, not our own framed pages).

### 1.1 Appearance

| Setting | Default | What it does | Pages |
|---|---|---|---|
| `theme.amoled` | off | Black surfaces, only while Roblox is in dark mode | all |
| `theme.accentOn`, `theme.accent` | off, `#7c5cff` | Own accent colour on buttons, links, switches | all |
| `theme.roundness` | `default` | `sharp` 2px, `round` 18px, `square` 0 (also inputs, menus, `[class*=radius-]`) | all |
| `theme.font` | `default` | `system`, `verdana`, `mono`; icons (`i`, `[class*=icon]`) are left alone | all |
| `layout.width` | 100 (80 to 140, step 5) | A share of each page's own column (970 to 1338px). Charts, Marketplace and communities fill the window: only narrower | those pages |
| `ui.classicPlaceIcons` | off | Nine small pictures of our own in place of Roblox's `/GameIcon<1-11>/` placeholders | all |
| `theme.creatorMode` | `visual` | Theme creator: `visual` or `classic` | settings |
| `adv.customCss` | empty | User CSS, added last, never blocked | all |
| Theme packs (no setting id; own storage keys) | none | Import, paste, preview, apply, remove, export; 4 built in; creator | settings; applied on all |

### 1.2 Layout

| Setting | Default | What it does | Pages |
|---|---|---|---|
| `layout.editor` | on | "Layout" in the gear menu opens the editor: Sidebar, Top bar, Home, Retro, Share | all |
| `retro.header`, `retro.flat`, `retro.compact` | off | Blue 2016 top bar; flat bordered buttons; tighter spacing | all |
| `bar.sidebarTiny` | off | 73px icon menu, names as tooltips | all |
| `bar.sidebarToggle` | off | Roblox's menu button opens and closes the menu at every width | all |
| `bar.sidebarHidden` | off | Remembers "closed"; does nothing unless the toggle is on | all |
| `bar.sidebarPinned` | off | Menu stays open under 1141px | all |
| `bar.ageGroup` | off | "13+" or "<13" chip beside your name | all |
| `bar.voiceBan` | off | "Voice banned until ..." under your name | all |
| `list.cardSize` | empty | `compact` 0.82, `large` 1.18 zoom of game rows | `/home`, `/charts`, `/discover` |
| `list.lockScroll` | off | Game rows cannot be swiped sideways; Roblox's arrows still work | same |
| `home.order` | on | Friends, Continue, Favorites first | `/home` |
| `home.hideEvent` | on | Hides the event banner | `/home` |
| `home.customizeButton` | on | "Customize Home" next to the title (needs `layout.editor`) | `/home` |
| `home.greeting` and `Avatar` (on), `Username` (off), `Source` (`builtin`), `Mine` (empty) | off | Retro greeting. Mine: message rules only | `/home` |

### 1.3 Cleanup and speed

| Setting | Default | What it does |
|---|---|---|
| `ui.hideAds` | **on** | Ad boxes, and ads in the notifications tray |
| `ui.hideUpsells` | off | Premium, verification, phone and desktop-app banners |
| `ui.hideChat` | off | Roblox chat window |
| `ui.hideSidebarPromo` | off | Campaign picture in the left menu |
| `bar.hidePlus` | off | Roblox Plus row |
| `ui.hideRobuxBonus` | off | Bonus banner on `/upgrades/robux` (CSS file owned by `trades-money`; same mechanism) |
| `hide.playInBrowser`, `hide.ignoreAll`, `hide.friendCount`, `hide.messageCount`, `hide.appButton`, `hide.addFriends` | off | One element each |
| `perf.skipOffscreen` | **on** | `content-visibility:auto` on long lists |
| `perf.reduceMotion` | off | Every animation about 0 ms; also stops `ui.smoothMotion` |
| `ui.smoothMotion` | off | Motion on Roblox's own tiles, menus, dialogs, tabs, buttons, scrolling |
| `perf.lighter` | off | No backdrop blur, looping profile effects paused, `--rx-lite:1` for the 3D viewer |

### 1.4 Streamer mode

| Setting | Default | What it does |
|---|---|---|
| `streamer.preset` | `off` | `streaming` = all 10 parts. `recording` = robux, ownName, friends, chat. `custom` = ticked parts |
| `streamer.p.<part>` (10) | on | Read only under `custom` |
| `streamer.hotkey` | on | Alt+Shift+S switches between off and the last preset |
| `streamer.last` | not registered | Last preset. Only the hotkey, pill, popup and settings page write it |

**Everything it hides.** Blur is `blur(9px)`. Hide is `visibility:hidden`. Both add `user-select:none` and `pointer-events:none`. Hover never reveals.

- **robux**, hide: `#navigation-robux-container`, `#navigation-robux-mobile-container`, `#nav-robux-amount`, `#rx-navbal`, `#nav-robux-balance`, `#navbar-robux`, `#nav-funds-balance`, `#buy-robux-popover-menu .dropdown-wallet-section`, `.modal .text-footer` with a grey Robux icon, `.message-message-block` with a grey Robux icon, `.group-detail-stats` with a 28px Robux icon, `.rx-gx-funds`, and since 2026-12-24 the balance on the transactions page, on the Robux page and in the head of the purchase window.
- **ownName**, blur: sidebar profile links (`.left-nav a[href*='/users/'][href*='/profile']`), the name over the transactions, `#navigation-account-switcher-container`, `#rx-acct-switcher iframe` (must stay clickable), `.age-bracket-label-username`, `.age-bracket-label`, `h1.user-name-container`, greeting avatar, hello line, @username and any message that contains the name (`.rx-motd-av`, `-hi`, `-user`, `-named`).
- **friends**, hide: `#rx-peek[data-kind='player']`. Blur: `.friends-carousel-tile`, `.friend-tile`, `#friends-container .friend-card`, `.avatar-card`, `.avatar-card-container`, `#rx-gx-friends`, `.rx-fr-tile`, `.rx-fr`, `.rx-psf`.
- **chat**, blur: `#chat-container`, `.chat-container`, `#chat-main`, `#chat-friends`.
- **groups**, hide: `#rx-peek[data-kind='community']`. Blur: `.profile-header-details-community-name`, `.profile-header-details-avatar`, `groups-showcase-card`, `.slide-switcher:not(.games) .slide-item-container-left`, `.groups-list-items-container`.
- **amounts**, blur: `#transactions-web-app .summary`, `#transactions-web-app table`.
- **trades**, blur: `.trade-row`, `.trade-list-detail-offer`, `.trade-request-window-offers`, `.trade-request-window-offer`, `.robux-line`, `[data-rx-tn]`.
- **servers**, hide: `#rx-priv-box`, `#rx-ps`. Blur: `.server-id-text`, `.rbx-private-game-server-item`, the rows of Roblox's new private server list, inputs and links holding `privateServerLinkCode`, `#join-link`.
- **personal**, hide: `#settings-container .settings-text-span-visible`, `#account-field-phone`, email and tel inputs in `#settings-container`, `#MonthDropdown`, `#DayDropdown`, `#YearDropdown`, any id containing `birth` there.
- **roxtra**, blur: contents of `#rx-spend`, `#rx-trades`, `#rx-friends` (their `.rx-pill` buttons stay), `.rx-stat`, `#rx-about`, `.rx-playtime-chip`, `.rx-gx-funds`.
- Other code reacts to it: the exact balance and the Robux tip show nothing; the "Opening Roblox" notice drops friend names.

**What it does not hide today** (read; no selector covers it):

- Your balance in our own buy dialogs: `quickBuy.ts:170-171`, `copyOutfit.ts:232-233`, and `shared/buyhelpers.ts:60` inside Roblox's dialog.
- Community funds in the Communities list (`groupList.ts:193`) under `recording`. Only the groups part blurs that list.
- Creator earnings and funds (`creatorUi.ts`), revenue analytics (`revenueUi.ts:48`), Robux spent in a game (`gamestoreUi.ts:293`).
- Friends: the tile player card (`tileButtons.ts:424`), top-bar suggestions (`navSuggest.ts:296`), Power Search results.
- Private messages: Roblox's page and ours (`messages.ts`).
- **Desktop notifications** with friend names, trades and message senders (`background/notify.ts:60`). No code there knows about streamer mode.
- Your own name on your profile page and in the tab title. Roblox's notification tray.

### 1.5 Compared with FEATURES.md and rovalra-parity.md

- FEATURES.md is right on 34 colour tokens, 7 image slots and 25 icon slots (ran).
- FEATURES.md says streamer mode hides "your balance, names, chat, email, phone and birthday". It leaves out communities, transactions, trades, servers and our panels. It also promises too much, see the list above.
- FEATURES.md does not name the presets, the ten parts or the pill.
- Parity row `sidebarCollapseEnabled (+ hover)` says **has**. We have no expand on hover. Should be **partial**.
- Parity row `streamermode (+ reveal on click)` says **has**. We never reveal, on purpose. The row should say so.
- Parity row `customScrollbarEnabled` says **missing**. Pack tokens `scrollbar` and `scrollbarTrack` colour it. Should be **partial**.
- Missing and small, not promised: favicon, thumbnail background and frame switches, top-bar friends and messages buttons, login scam banner. I will not add these unless asked.

## 2. Data

### 2.1 Storage (none of these shapes may change)

| Key | Where | Shape |
|---|---|---|
| `roxtra.settings` | `storage.local` | Only changed values. Owned by core |
| `roxtra.layout` | `storage.local` | `{v:1, sidebar:L, topbar:L, home:L}`, `L = {order:string[], hidden:string[], links:{key,label,url}[]}` |
| `roxtra.themePack` | `storage.local` | `{pack, source, allowCss, revision?}`. `source`: `import`, `creator` or `builtin:<id>`. No `revision` in old saves: the JSON text is the revision |
| `roxtra.themeCss` | `storage.local` | `{css, mode:""\|"light"\|"dark", name}` |
| `rx.streamer.css` | page `localStorage` | Last streamer CSS, for a synchronous start |
| `rx.motd.last`, `rx.motd.head` | page `localStorage` | Last message template; `{uid,url,t}` headshot, kept a day (owned by the greeting). Used only for the same user and an https `*.rbxcdn.com` address |

Limits of a layout: 60 items per list, 12 links, label 40, key 200, url 500 characters. `home.links` is always empty.
Item keys: link path in lower case, numbers as `*`, other hosts keep the host (`/users/*/profile`, `blog.roblox.com/`). Repeats get `#2`. Others: `#<id>`, `text:<label>`, `custom:<n>`.
Home keys: `friends`, `greeting`, `roxtra`, `develop`, `event`, `sort:<name>` (from `/charts/v2/<Name>`), `text:<title>`; repeats get `#2`.
Layout and theme packs are not part of the settings export. Each has its own export.

New, cache only, safe to delete: `roxtra.lookCache` = `{stamp, css}` (5.1).

### 2.2 Messages and events

- To the worker: `rx-save-settings {patch, expected?}`, `rx-reset-settings`; port `rx-panel-write` as a lock around theme writes. `streamer.last` is accepted only with `streamer.preset:"off"`.
- Web Lock `roxtra.layout` puts layout edits from two tabs in order.
- DOM event `roxtra:toggle-layout` (`detail` = tab) opens the editor. Any page script can send it.

### 2.3 Roblox endpoints

| Call | Used by | Quirks |
|---|---|---|
| `GET voice.roblox.com/v1/settings` | `bar.voiceBan` | `{isBanned, bannedUntil}`. `bannedUntil` may be seconds, ms, ISO text or `{Seconds}`. Kept 10 min per account, no retry on 429 |
| `GET users.roblox.com/v1/users/authenticated/age-bracket` | `bar.ageGroup` | `{ageBracket}`: 0 = 13+, 1 = <13, anything else shows nothing. Same cache |

Themes, layout, streamer mode and all hide switches send nothing. Neither answer shape was ever seen live.

### 2.4 The exact theme pack format

Schema: `docs/theme-pack.schema.json`. Guide: `docs/THEMING.md`. The code is stricter or looser in the places marked **!**.

| Field | Rule |
|---|---|
| `roxtraTheme` | Must be the number `1`, else refused |
| `name` | Required after cleaning. Max 60. Control characters and `< > \` and backticks removed |
| `author`, `version`, `description` | Max 60, 20, 300. Empty author = `Unknown`. Version keeps `0-9A-Za-z.-`, empty = `1.0` |
| `mode` | `light`, `dark` or `both`, else refused |
| `colors`, `darkColors` | 34 tokens. `darkColors` only counts with `both` |
| `sizes` | `radius` 0-32, `radiusSmall` 0-16, `pageWidth` 900-1800. **!** Text like `"8px"` is accepted. One decimal |
| `fonts` | `body`, `heading`. Letters, digits, space, comma, dash, paired quotes. Max 200 |
| `images` | 7 slots. Address string or `{url, fit, position, dim, height}` |
| `icons` | 25 slots. SVG string, address, or `{svg, mono}` / `{url, mono}` |
| `css` | Max 64,000 characters. Refused as a whole on any problem. Applied only when ticked |
| Whole pack | Max 1,000,000 characters. File picker stops at 1,100,000 bytes. Unknown names: dropped with a note |

- **Colours:** `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`, `hsl()`, `hsla()` with plain numbers, `transparent`. Max 64 characters. Stored in lower case.
- **Images:** `data:image/png|jpeg|jpg|webp|gif;base64,` or `https://*.rbxcdn.com/` (no user, port, quotes, brackets, spaces; max 2000). **!** The cap is 300,000 characters of base64, about 225 KB of picture. The docs say 300 KB.
- `fit`: cover, contain, tile, stretch. `position`: center, top, bottom, left, right and the four corners. `dim` 0 to 0.95. `height` 40 to 400 (banners, default 180).
- **Image slots:** `pageBackground`, `topBarBackground`, `sidebarBackground`, `homeBanner`, `profileBanner`, `loadingSpinner`, `logo`.
- **Icon slots:** `navHome`, `navProfile`, `navMessages`, `navFriends`, `navAvatar`, `navInventory`, `navTrade`, `navCommunities`, `navBlog`, `navShop`, `navGiftCards`, `navPremium`, `navMenu`, `topRobux`, `topNotifications`, `topSettings`, `topSearch`, `robux`, `like`, `dislike`, `favorite`, `players`, `play`, `close`, `more`.
- **SVG:** max 16,000 characters, 1000 elements, 32 deep, 32 `<use>`. Rebuilt from the tag and attribute allow-list in `themePack.ts:203-204`. `mono` defaults to true when the SVG uses `currentColor`. Address icons default to false.
- **CSS refused:** `@import`, `@scope`, `expression(`, `-moz-binding`, `behavior:`, `javascript:`, `vbscript:`, `image-set()`, `image()`, `cross-fade()`, `element()`, `src()`, foreign `url()`, `rx-`, `rxs-`, `roxtra`, the words dialog, modal, confirm, popup, purchase, prompt, `[role`, `[aria-`, unbalanced braces. Checked after undoing escapes, with and without comments. Then wrapped in `@scope (html) to (<dialogs, modals, our panels>)`.
- **Contrast notes under 4.5:1:** the 13 pairs in `themePack.ts:452-457`. A note, never a block.

Token to CSS variable. These names are a public contract: stored packs and users' custom CSS use them.

| Token | Variables | Also sets directly |
|---|---|---|
| `background` | `--color-surface-0` `--rx-surface-0` | body background |
| `surface` | `--color-surface-100` `--rx-surface-1` | |
| `surfaceRaised` | `--color-surface-200` `--rx-surface-2` | dropdowns, popovers |
| `surfaceInset` | `--color-surface-300` `--rx-surface-3` | |
| `text` | `--color-content-default` `--rx-text` | |
| `textStrong` | `--color-content-emphasis` `--color-system-contrast` `--rx-text-strong` | body colour |
| `textMuted` | `--color-content-muted` `--color-system-neutral` `--rx-text-muted` | `.text-secondary`, `.text-label` |
| `link` | `--color-content-link` `--rx-link` | `a.text-link` |
| `accent` | `--color-action-emphasis-background` `--color-system-emphasis` `--color-selection-start` `--color-selection-end` `--rx-accent` | `accent-color`, soft accent at 30%, primary buttons |
| `accentText` | `--color-action-emphasis-foreground` `--rx-accent-on` | primary button text |
| `button`, `buttonText` | `--color-action-standard-background`, `-foreground` | control and secondary buttons |
| `input`, `inputText`, `inputBorder` | none | inputs, selects, textareas |
| `border` | `--color-stroke-default` `--color-stroke-muted` `--rx-line` | |
| `borderStrong` | `--color-stroke-emphasis` `--rx-line-strong` | |
| `hover`, `press` | `--color-state-hover` `--rx-hover`, `--color-state-press` `--rx-press` | |
| `topBar`, `topBarText` | `--color-common-navigation-bar`, none | header |
| `sidebar`, `sidebarText` | none | left menu |
| `card` | none | tiles, plus a corner radius |
| `modal` | `--color-inline-challenge-content-background` | `.modal-content` |
| `scrollbar`, `scrollbarTrack` | none | `scrollbar-color` |
| `success` | `--color-system-success` `--rx-pos` | |
| `warning` | `--color-system-warning` `--rx-warn` | |
| `danger` | `--color-system-alert` `--color-action-alert-foreground` `--rx-neg` | |
| `selection`, `selectionText`, `focus` | none | `::selection`, `:focus-visible` outline |
| `iconColor` | `--rxt-icon` | mono icons |

Sizes set `--rxt-radius --rx-radius --radius-medium --radius-large`, `--radius-small --radius-xsmall --rx-r1`, and the content max width. `fonts.body` sets `--rx-font`.

## 3. Rules and edge cases to keep

### 3.1 Streamer mode

| Rule | Proof |
|---|---|
| Off, unknown preset or `custom` with nothing ticked: no style, no pill, no mirror | `unit/streamer`, e2e A1, A5, A6 |
| Each part alone hides only itself. Presets ignore the ticks | `unit/streamer`, A4, A5 |
| CSS is in before `<body>` and before first paint on a reload | e2e A3 |
| Hover and select-all never reveal | e2e A2 |
| Pill and hotkey ignore page-made events; holding the key switches once | e2e A6, A7 |
| Hotkey restores the last preset; the settings page also stores it | A7, `e2e-settings` 224 |
| One bad selector must not kill the rule (forgiving `:is()`) | shape only, `unit/streamer`; behaviour untested |
| Switch Accounts window is blurred but still works | `e2e-accounts` 446-453 |
| Precise balance and Robux tip show nothing | `e2e-navbal` 56, `e2e-btrextras` 210 |
| Live logged-out community page is masked | e2e B (live, PC only) |
| Signed-in selectors match real pages | **untested** |
| First load after site data was cleared: no mirror, so a short unmasked moment is possible | **untested** |

### 3.2 Theme packs and appearance

| Rule | Proof |
|---|---|
| Colour, address, CSS and SVG injection cases; CR/LF/FF escapes; `<use>` bombs; prototype names | `unit/themepack`, `unit/themepack-svg` (needs Chromium) |
| Pack CSS cannot leave its `@scope` or reach dialogs and our panels | same |
| Pack CSS off unless ticked; never tickable inside the Roblox settings tab; built-in packs always on | `e2e-themepacks` 92-96; tab half untested here |
| Stored CSS is re-checked at compile | **untested** |
| Pack is in the page before `DOMContentLoaded`. Light-only or dark-only switches Roblox's body class, again when the page writes it later (at most 20 times) | `test/look/page.test.mjs`, `e2e-themepacks` 119-121 (live, PC only) |
| Order: settings CSS, then pack, then the user's own CSS. AMOLED still wins | `appearance.browser`, `sheet.test`. In 0.8.0 the pack came after the user's CSS and won when both were equally specific |
| A pack changed in another tab while a preview is open: not overwritten, user told | **untested by my scripts** |
| Creator: light and dark edited apart, undo, clamp, keep alpha, two clicks to discard, no colour lost | `unit/themecreator`, `e2e-themecreator` |
| Bar icons, magnifier and Roblox's logo fit the bar, also when a light theme has a dark bar | `packs.test` |
| Built-in packs have no warnings and are not blue or purple | `unit/themepack` |
| Docs and schema name every token | `unit/themepack` |
| Reduce animations beats Smoother animations, as does the system setting | `e2e-motion`, `e2e-lookextras` |
| Lighter visuals leaves our spinners alone | `e2e-lookextras` 55 |
| Classic icons: only `/GameIcon<n>/`, real icons untouched | `e2e-lookextras` |
| `hide.*`: links stay, only counts go; `addFriends` only hits a first tile with no profile link | `e2e-rovalraports` 159-217 |
| `skipOffscreen` never targets `.section` (it broke the community header) | **untested** |
| Tokens pass AA on every Roblox surface; no blue, purple or gradients; no raw durations | `unit/theme` |

### 3.3 Sidebar, top bar and editor

| Rule | Proof |
|---|---|
| Roblox's nodes are never moved: only `order` and `display:none` | `e2e-layout` 72, `e2e-homelayout` 97 |
| Links: https `roblox.com` and subdomains, or `/path`. No `//`, `\`, user, port, spaces | `unit/layout`, `e2e-layout` 80 |
| Links are cleaned on read, import and save | `unit/layout` |
| Profile row stays first and is not editable; duplicate rows stay apart; absolute and relative links match | `unit/layout`, `e2e-layout` 97-102 |
| New Roblox items go after the arranged ones | same |
| Focus stays on the moved row; at the end it flips to the other arrow | `e2e-layout` 66 (first half) |
| Not signed in: "Your saved layout is kept", nothing saved | **untested** |
| A failed save puts the tick back | **untested** |
| Menu button is ours only at 1141px and up, or when pinned. Roblox's drawer state must not flip | `unit/bars`, `e2e-bars` 53-65 |
| Closed beats pinned. `sidebarHidden` alone does nothing | `unit/bars` |
| Tiny: tooltip on each link, removed when off; counts become a corner badge | `e2e-bars` 44-49 |
| Voice ban: only a real `true`; ended bans show nothing; no end date = "Voice banned" | `unit/bars` |
| One request each per 10 minutes, also across reloads | `e2e-bars` 92-94 |
| Card size never touches the friends row; a locked row still moves by script | `e2e-bars` 101-104 |
| All off: page is exactly Roblox's again | `e2e-bars` 180 |

### 3.4 Home sections and greeting

| Rule | Proof |
|---|---|
| **No `:has()` over Home.** It froze a real tab with 300 tiles | `unit/homelayout`, `e2e-homelayout` 73, 130, `e2e-bars` 163 |
| Layouts with only `text:` keys (before 2026-12-17) are ignored | `unit/homelayout`, `e2e-homelayout` 166 |
| Banner visibility lives in `home.hideEvent`, never in the layout | both |
| Unplaced ROXTRA boxes stay on top; new Roblox sections go last | both |
| Keys with quotes, backslashes or line breaks are dropped (CSS safety) | `unit/homelayout` |
| "Reset to Roblox's order" also turns `home.order` off; "ROXTRA default" turns it on. Reset and moves share one lock | `e2e-homelayout` 158-161; the race itself untested |
| A redrawn section keeps its place | `e2e-homelayout` 133 |
| Messages: `#` comments, `\#` escape, 140 characters, known placeholders, no repeats, names never re-expanded | `unit/motd` |
| A bad line in `messages/motd.txt` fails the build; the user's own bad lines are skipped | `unit/motd`, `e2e-motd` 117 |

### 3.5 Floating boxes (hand over to `ui`)

| Rule | Proof |
|---|---|
| Never cover Roblox's chat. The left menu may be covered as a last resort | `unit/dock`, `e2e-dock` |
| Stack per side, bottom up, 16px margin, 8px gap; slide past a tall chat; centred ones only rise | `unit/dock` |
| Use the chat's visible boxes, not its class names; skip wrappers over 60% of the screen | `e2e-dock` (stand-in chat) |
| Too small a window: base spot, no crash | `unit/dock` |

## 4. Problems in the old code

### Bugs

1. **Editing or re-importing a theme deletes its SVG icons** (ran). The clean pack stores icons as `data:image/svg+xml` addresses. `validatePack` accepts only raster addresses (`themePack.ts:187`, `:426`). So "Edit in creator" then Apply saves a pack without icons (`themeCreatorUi.ts:267`). The creator shows only contrast notes, so nobody is told (`:269`). "Export current look" then import loses them too. Terminal lost 3 of 3.
2. **Arranging Home before every section has loaded forgets the rest** (ran). `toSaved(rows(...))` stores only sections on the page (`layoutEditor.ts:52`, `homeLayout.ts:138-151`). With 2 of 4 loaded, two places and one "hidden" were gone. A hidden section comes back.
3. **The same for sidebar and top bar** (ran). `fromEntries(mergeLive(...))`, `layoutEditor.ts:94`. A hidden row Roblox does not show at that moment is forgotten.
4. **Late sidebar rows ignore the layout** (read). CSS is built once from the rows present (`layout.ts:63-100`). A hidden row drawn later stays visible. If Roblox replaces the list, custom links are gone until a reload.
5. **Streamer mode leaks**, listed in 1.4 (read).
6. **White text on a light accent** (ran). `--rx-accent-on` is always `#fff` (`global.ts:33`, `themePackUi.ts:92`). On `#ffee00` that is 1.20:1.
7. **One-mode packs switch Roblox's class only at `DOMContentLoaded`** (read, `global.ts:106`). Parts the pack does not colour can flash. Removing the pack needs a reload to restore the mode.
8. **"Curlz MT" is refused** as a font, because its name contains `url` (ran, `themePack.ts:399`). The pattern already bans brackets.
9. **Pack CSS can paint over a confirm dialog** (ran). `body.rbx-body::after{position:fixed;z-index:2147483647;content:"Price: 5 Robux"}` passes every check. The user must tick the CSS box first. See 6.
10. **A row whose scroller has no overflow style yet is never locked** (read, `bars.ts:140`): it is marked as seen before the check.
11. **Card size and lock start only on the first matching page** (read, `bars.ts:149-162`). `global.ts` also never unloads `bars.js`: its click, resize and scroll listeners stay after switching off.

### Slow or double work

1. **Look code is 15.6 of core's 22.9 KB** on every page (measured with esbuild: global 4.3, layout 4.2 + 2.7, streamer 3.4 + 1.0). Almost none of it runs at default settings.
2. **Three storage reads and three change listeners** at page start: settings, `roxtra.themeCss`, `roxtra.layout`.
3. **Themes code ships twice:** `themePack.ts` (24 to 28 KB) is in the options page or settings tab and again in `themecreator-ui.js` (42.2 KB).
4. **`@import` of small sheets** (hide, motion, lighter) loads after the page starts, so hidden parts can show first. Guess: not measured.
5. **`dock.placeNow` reads, writes and reads again per box** (`dock.ts:125-131`), so each box forces a layout. Three passes per chat click (`:148`).
6. **Every theme or layout redraw rebuilds everything:** `replaceChildren` in `layoutEditor.ts:169`, whole preview on each colour drag. That is why rows cannot animate.
7. **Same rule written twice:** streamer presets in `shared/launchNotice.ts:38-39`; "is the balance hidden" by searching the CSS text for `nav-robux` (`navbal.ts:21`, `robuxconv.ts:63`); font lists in `global.ts` and `themePackUi.ts:82`.
8. **`:has()` in the sidebar rules** and in `hide.css`, only when customised. Dead streamer selectors on Home: `.friend-tile`, `#chat-main`, `#chat-friends`, `#nav-robux-balance` (seen absent live, 2026-12-15).

## 5. New design

### 5.1 One stored CSS string

`compile(settings, layout) -> css` is pure. Its result is stored in `roxtra.lookCache` with a stamp (the changed look settings, the layout and the extension version, as text).

Page start, in core: one `storage.local.get` for settings, layout, pack and cache together.

1. No look setting changed: inject the small built-in default (hide ads, skip off-screen). No look module loads.
2. Stamp matches: inject the stored string.
3. Stamp differs (first page after a change or update): `import()` the compiler, inject, store.

A change while pages are open goes through step 3 live. The pack stays its own `<style>` after it, as today.
After an extension update the compiler also rebuilds `roxtra.themeCss` from `roxtra.themePack`, in the same shape. So new security rules reach old packs.
If anything fails, the page keeps Roblox's own look. Streamer mode does not depend on this path (5.3).

### 5.2 Files in `src/features/look/`

| File | Job | Loads |
|---|---|---|
| `public.ts` | The only file others import: open the editor, themes block for `settings-ui`, streamer part ids and preset switch, Home model, greeting messages. Types and lazy imports only | nothing runs on import |
| `boot.ts` | Inject cache and pack, mode class, streamer mirror, open the editor | with core, target 3 KB or less |
| `compile.ts`, `hideRules.ts` | Settings and layout to CSS, small sheets inlined | after a change |
| `classicicons.ts` | nine drawings of our own, about 3 KB | only while on |
| `streamer/parts.ts`, `streamer/mode.ts` | Selector lists, pill, toggle | only while streamer mode is on, or on the first switch |
| `nav.ts` | Tags sidebar and top-bar rows, custom links, tooltips, menu button, age chip, voice line | only while one of these is used |
| `lists.ts` | Card size and lock | those pages, while on |
| `layout/model.ts` | Clean, merge, move, import, export | with `nav`, `compile`, editor |
| `home/model.ts`, `home/apply.ts` | Section keys, plan, tags, "Customize Home" | `/home` |
| `editor/*` | Layout editor | on open |
| `pack/format.ts` | Tokens, validate, compile | settings and creator, shared once |
| `pack/svg.ts` | SVG cleaner | with `format` |
| `pack/builtin.ts`, `pack/panel.ts`, `pack/creator.ts` | The UI | settings; creator on click |
| `motd.ts`, `motdData.ts`, `test/look/motd-build` hook | Greeting messages | greeting on |

How it gets lighter (targets, to be measured in phase 2):

| | 0.8.0 | Target |
|---|---|---|
| Look code in core | 15.6 KB | 3 KB |
| Storage reads at start | 3 | 1, shared |
| Change listeners | 3 | 1, shared |
| Opening the theme creator | 42.2 KB | about 17 KB (format is already loaded) |
| Opening the layout editor | 31.9 KB | under 14 KB on top of core and ui |

### 5.3 How the hard parts work

- **Sidebar and top bar:** each row gets `data-rx-key` from its link. CSS uses only that tag, so it is built from the saved layout alone. Rows are tagged in the shared page observer, which runs before the next paint, so late rows obey and no `:has()` is needed. The same tags serve hide counts and Roblox Plus.
- **Saving a layout:** keys that are not on the page keep their place (after their old neighbour) and their hidden state. Only Reset or the 60-item cap removes them.
- **Streamer mode:** core reads the mirror synchronously and injects it. Then settings confirm or clear it. If settings cannot be read, the mask stays. Masks are never animated in or out.
- **One marker for our own UI:** the kit's `Private(el)`, but with a part: `Private(el, "robux")`, which writes `data-rx-private="robux"`. **As drafted in `src/ui/api.ts` it takes no part.** Then Recording and Custom could only mask all of our UI or none of it, and the ticks would stop working for our panels. With the part, streamer mode needs no list of our ids any more.
- **One question for code:** `privacy.hides(part)` replaces the text search and the copied rule.
- **Icons:** `validatePack` accepts our own SVG addresses on icon slots only, decodes them and cleans them again. Export writes `{svg, mono}`, which 0.8.0 can read too.
- **Accent text:** black or white, whichever has more contrast.
- **Mode class:** switch as soon as `<body>` exists, remember Roblox's class, put it back on removal.
- **Big files:** a pack is refused by size before it is parsed. Checking runs in our own settings page or on "Import", one icon at a time with pauses, and stops after 2 seconds with a clear message. The SVG cleaner needs `DOMParser`, which workers do not have, so it cannot leave the main thread completely.
- **Clicks:** every control that saves checks for a real user click, also in the editor. The open event only opens.

### 5.4 The UI and how it moves

All motion comes from `ui/motion`. With reduced motion everything is instant.

- **Layout editor:** a 380px side sheet on the left, clear of chat and menu. Title, close, four tabs: Sidebar, Top bar, Home, More. The sheet slides 16px and fades in (180 ms); a second click reverses it.
  - Rows: grip, name, arrows on hover or focus, eye switch. No boxes, only space and a hairline. Hidden rows fade to 45%.
  - Drag lifts the row, neighbours glide aside, drop settles. Arrow keys do the same glide. The page behind updates at once, without animation.
  - "Add link" opens in place under the list. One filled button: Add.
  - More: the three retro switches, Copy, Import, Reset all. Reset asks in our own dialog and offers Undo in a toast.
  - Tab underline slides; content cross-fades, height does not jump.
- **Theme packs:** the active theme on top with its preview, then a grid of cards with five swatches. Picking one opens the preview in place with a cross-fade. One filled button: Apply. Import, Paste, Export and Create sit in one quiet row. Notes fold behind a count.
- **Theme creator:** preview left, properties right (under it when narrow). Hover outlines a part with its name; click moves one outline to it. Colours in the preview change at once while dragging. Undo flashes the changed field.
- **Streamer pill:** solid red, white text (5.4:1), bottom centre in the shared floating stack, so it never covers a toast. Fades in after the mask is on. Fades out after switching off.
- **Sidebar:** opening, closing and tiny mode slide with transform. The page width changes in one step, never animated.
- **Age chip and voice line:** fade in, their space is reserved first.
- **Customize Home:** a quiet button right of the title.
- **Smoother animations:** stays one stylesheet for Roblox's own elements, zero specificity, using `ui` durations.

## 6. Needs

The core and the kit now cover almost everything this list asked for. Still open:

- **ui:** `mask` could take the ten part ids as its type. Inside a closed root it only sets the filter, so masked text there can still be selected and copied.
- **settings-ui:** host the theme packs with `themes()` from `look/public.ts`. `previews/index.ts` and `previews/scenes.ts` still import the old `public.shared.ts`.
- **accounts:** call `maskOwnPage()` in the Accounts page and its frame. Without it nothing in there is masked. Take `mask` off the frame itself (decision 44). `gear.ts` still imports the old `public.shared.ts`.
- **home-friends:** apply the saved Home order (`watchLayout`, `homeFrom`, `homePlan`, `homeCss`, `tagSections`), "Hide the event banner", the "Customize Home" button (`openLayout("home")`) and the greeting itself (`greetings()`).
- **trades-money:** `ui.hideRobuxBonus`.
- **trades-money**, for `e2e-dock`: without Roblox's title there is no "Spending" button at all. 0.8.0 let it float above the chat bar. The check "without Roblox's title the Spending button is still there" fails until it does; the position checks after it are skipped and say so.
- **ui:** `dock` or `reorder` on an element that is still fading out leaves it `inert`. The streamer pill now makes a new one each time; others can fall into it too.
- **ui:** the floating stack only watches the chat boxes that exist when it is made. A chat window added later does not lift the right column. Nothing of ours stands there today.
- **Everyone:** mark private values with `mask(el, part)`. A scan that finds a balance without a mark is not written.

## 7. Tests

**Old browser scripts that cover me** (run on the owner's PC with `RX_OUT=dist-test`; what changed in them is in section 10):
`e2e-streamer`, `e2e-layout`, `e2e-homelayout`, `e2e-bars`, `e2e-motion`, `e2e-lookextras`, `e2e-themepacks`, `e2e-themecreator`, `e2e-motd`, `e2e-dock`. Also `e2e-rovalraports` (hide switches), and streamer checks in `e2e-accounts`, `e2e-navbal`, `e2e-btrextras`, `e2e-settings`.
`e2e-streamer` part B and `e2e-themepacks` open live logged-out Roblox pages. `unit/themepack-svg` starts Chromium. None of these three run in Cloud.

**Checks that must change, with the reason**

| Test | Change | Why |
|---|---|---|
| `unit/layout` "fromEntries forgets removed items" | Expect the key to stay | It protects bug 3 |
| `e2e-lookextras` 40-66, `e2e-motion` 53-75 "imports" | Check the rule's effect, not the `@import` line | Small sheets are inlined; the effect checks stay |
| `e2e-streamer` mock of our panels | Add `data-rx-private` | New marker; same expectations |
| `e2e-streamer` A8 | Read the four built files that hide things | Path. Still no observer, timer or request |
| `e2e-btrextras` 208 | Turn the real setting on | It fakes our style tag |
| `e2e-layout`, `e2e-homelayout`, `e2e-dock` | Editor selectors | New UI |

**Unit tests to add**, each named by the break it catches:

- Data loss: icons survive validate, creator apply, and export then import. Layout edits keep unseen keys (sidebar, top bar, Home). A `roxtra.layout`, `roxtra.themePack` without `revision` and `roxtra.themeCss` saved by 0.8.0 load unchanged. A failed save restores the control. Two tabs editing at once lose nothing.
- Privacy: settings read fails, mask stays. Every part has a marker rule. `privacy.hides` agrees with the CSS for all presets. A source scan fails when a node that prints a balance has no marker.
- Safety: stored pack CSS that breaks a newer rule is dropped at compile. Page-made clicks save nothing. An SVG address inside a hostile pack is cleaned again.
- Cache: a changed setting, layout or version changes the stamp; equal input does not.
- Outside files: a pack at every size limit finishes or is refused inside the time limit.
- Small: accent text contrast; "Curlz MT" accepted; pack removal restores the mode class.

Money and logins: this area makes no purchase and reads no login. Its only risks are lost layouts and themes, and showing private data.

## 8. Every file accounted for

| Old file | Fate |
|---|---|
| `scripts/icons.mjs` | Used as reference; build step, hand to `foundation`. Icon output must not change |
| `scripts/motd.mjs` | Merged into the message build step |
| `src/content/bars.ts` | Split: `nav.ts`, `lists.ts` |
| `src/content/css/classicicons.css` | Gone: nine new pictures of our own in `look/classicicons.ts` |
| `src/content/css/hide.css` | Merged into `hideRules.ts`, without `:has()` |
| `src/content/css/lighter.css` | Merged into `compile.ts` |
| `src/content/css/motion.css` | Merged into `compile.ts`, on `ui` tokens |
| `src/content/layout.ts` | Split: `boot.ts`, `nav.ts`, `compile.ts` (retro) |
| `src/content/layoutEditor.ts` | Rewritten as `editor/*` |
| `src/content/motdData.ts` | Used as `motdData.ts` |
| `src/content/rx-motd.d.ts` | Dropped if the build writes a typed file, else kept |
| `src/content/streamer.ts` | Split: `boot.ts` (mirror), `streamer/mode.ts` |
| `src/shared/bars.ts` | Split: `compile.ts` (CSS), `nav.ts` (parsers) |
| `src/shared/dock.ts` | Hand to `ui` as the floating stack |
| `src/shared/homeLayout.ts` | `home/model.ts` |
| `src/shared/layout.ts` | `layout/model.ts`; `:has()` selectors dropped |
| `src/shared/layoutPanel.ts` | Dropped: `ui` sortable list |
| `src/shared/motd.ts` | `motd.ts` |
| `src/shared/streamer.ts` | `streamer/parts.ts` |
| `src/shared/streamerParts.ts` | Labels to the settings registry, ids stay in `parts.ts` |
| `src/shared/theme.ts` | Hand to `ui`; names frozen |
| `src/shared/themeCreator.ts` | Model inside `pack/creator.ts` |
| `src/shared/themeCreatorUi.ts` | `pack/creator.ts` |
| `src/shared/themePack.ts` | `pack/format.ts`, `pack/svg.ts` |
| `src/shared/themePackUi.ts` | `pack/panel.ts` |
| `src/shared/themePacks.ts` | `pack/builtin.ts`, same four packs and ids |
| `test/e2e-bars.mjs` | Used. Its "Games you develop" and friends checks are `trades-money` and `home-friends` |
| `test/e2e-dock.mjs` | Used; launcher checks belong to their areas |
| `test/e2e-homelayout.mjs` | Used |
| `test/e2e-item-layout.mjs` | Not this area (section 0). Hand over |
| `test/e2e-layout.mjs` | Used |
| `test/e2e-lookextras.mjs` | Used, changed as listed |
| `test/e2e-motd.mjs` | Used, shared with `home-friends` |
| `test/e2e-motion.mjs` | Used, changed as listed |
| `test/e2e-play-layout.mjs` | Not this area (section 0). Hand over |
| `test/e2e-streamer.mjs` | Used, changed as listed |
| `test/e2e-themecreator.mjs` | Used |
| `test/e2e-themepacks.mjs` | Used, live, PC only |
| `test/unit/bars.test.mjs` | Used; its Home helpers go to their owner |
| `test/unit/dock.test.mjs` | Goes with the floating stack to `ui` |
| `test/unit/homelayout.test.mjs` | Used |
| `test/unit/layout.test.mjs` | Used, one check changed |
| `test/unit/motd.test.mjs` | Used |
| `test/unit/streamer.test.mjs` | Used |
| `test/unit/theme.test.mjs` | Contrast, colour and motion scans go to `ui`, over all of `src` |
| `test/unit/themecreator.test.mjs` | Used |
| `test/unit/themepack-svg.test.mjs` | Used, needs Chromium |
| `test/unit/themepack.test.mjs` | Used, plus the icon round trip |

## 9. Unsure

- Plan decision 14 says every Robux amount we draw is masked. I read that as amounts that belong to the user (balance, spent, earnings, funds), not public prices.
- Every signed-in selector: sidebar rows, trades, transactions, chat, account settings. A wrong one means streamer mode silently hides nothing there.
- Whether the shared observer can always tag top-bar rows before the first paint. To measure.
- Whether one stored string beats compiling on each page by enough. If compiling takes under 1 ms, drop the cache and keep only the lazy import.
- Whether hiding names in desktop notifications should come with the presets or be its own switch.
- Whether Roblox answers the age and voice calls in the shapes we expect.

## 10. Status (2026-12-21)

**Built: 33 of the 38 lines in section 1.** The other five are `home.order`, `home.hideEvent`, `home.customizeButton`, `home.greeting` and `ui.hideRobuxBonus`. Their rules, messages and the editor are here; showing them on the page belongs to `home-friends` and `trades-money` (section 6).

**Checked on the PC (Chromium, mocks, 2026-12-21):** `streamer` 6/6 and `svg` 7/7 pass. `appearance`, `layout` and `themes` had failures. Their fixes are in and wait for the next run:
- Product: a worn theme pack came after the settings and the page file. `first.early.ts` (it was `streamer/mask.early.ts`) now also puts it in at document start, and `page.feature.ts` takes it over.
- Test: a script presses or types while something is still fading in, and the kit refuses that. The scripts now wait with `settled` and `press`.
- Test: the made-up gear menu was always in the page. Roblox draws it on opening, and `accounts` waits for that.
- Test: the ads and long-list check looked once, right after loading. It now waits.

**Not checked:** selectors for signed-in pages were never checked on the real site.

**Different from the spec**
- No stored CSS string (5.1): building all of it takes 0.6 ms, so there is nothing to save.
- A pack worn since 0.8.0 is checked and turned into CSS again on the first page after the update, once. The first line of the CSS carries the mark.
- Text on the accent is swapped for black or white when a pack leaves it under 4.5:1, also on Roblox's own buttons.
- The creator has a colour picker, a hex code and an opacity slider. Typing `rgb()` or `hsl()` by hand is gone; pack files still take them.
- Checking a pack stays on the main thread (the SVG cleaner needs `DOMParser`). It is refused over 1 MB, or after 2 seconds.
- An unknown streamer preset hides everything. 0.8.0 showed everything.
- After the site data is cleared, the first page can show private values for a moment: the early mask reads its copy from there.

**Bytes at page start** (all areas together, new / limit / 0.8.0, KB): other pages 19.8 / 21.3 / 42.6, home 25.6 / 66.4 / 132.9, charts 46.8 / 61.2 / 122.3. Look itself: 3.7 KB on every page (15.6 in 0.8.0). On demand: theme packs 47 KB, the creator 15 KB more, the layout editor 15 KB, plus kit parts.

**Old checks that changed**

| Old check | Now | Why |
|---|---|---|
| `unit/layout` "forgets removed items" | They are kept | Decision 33 |
| `unit/layout` `regionCss`, `linkItemSel`, `keyLinks` | The same outcomes on `orderCss`, `numberKeys` | Rows carry a tag, no `:has()` |
| `unit/streamer` pill is in the style sheet | Pill checked in the browser script | It lives in the kit's stack |
| `unit/streamer` unknown preset hides nothing | It hides everything | The core's rule |
| `unit/bars` Roblox Plus | Reads the look CSS | Moved |
| `unit/bars` Home helpers | Not ported | `home-friends` |

`unit/themepack`, `themepack-svg`, `themecreator`, `motd` and `homelayout` are ported with their checks unchanged.

**Browser scripts to run on the PC**

```
node build.mjs --test
RX_OUT=dist-test node test/look/streamer.browser.mjs
RX_OUT=dist-test node test/look/layout.browser.mjs
RX_OUT=dist-test node test/look/appearance.browser.mjs
SHOTS=<folder> node test/look/themes.browser.mjs
node --test test/look/svg.browser.mjs
```

**Old browser scripts (phase 3).** All ten of mine fit the new pages: `e2e-bars`, `dock`, `homelayout`, `layout`, `lookextras`, `motd`, `motion`, `streamer`, `themecreator`, `themepacks`. Syntax-checked only, never run. Same build, then `RX_OUT=dist-test node test/e2e-<name>.mjs`. `layout`, `themepacks` and part B of `streamer` open live logged-out Roblox pages.

- They share `closeWelcome` (the settings tab of a fresh install lies over the page), `press`, `soon` and `deepPages` from `test/look/page.mjs`.
- `e2e-rovalraports` and the streamer checks in `e2e-accounts`, `e2e-navbal`, `e2e-btrextras` and `e2e-settings` belong to other areas.

Checks that differ, apart from selectors and waits:

| Script | Now | Why |
|---|---|---|
| `motion`, `lookextras` | "The rules are in our style elements" instead of "the file is imported" | There are no separate files any more. Every effect check stays |
| `dock` | Distance to the chat bar at most 16 px, was 10 (and exactly 8) | The kit has one spacing |
| `dock` | The editor opens from the gear menu, not from the page event `roxtra:toggle-layout` | Page events are not trusted |
| `dock` | New: with everything open, the chat bar can be clicked | It was only implied by the script going on |
| `layout`, `homelayout` | Rows move with Space and the arrows, or by dragging the grip. Focus stays on the grip | The up and down buttons are gone |
| `bars` | "No `:has()`" reads every style element of ours, not five | Stricter |
| `bars` | A real mouse wheel, and the page has to scroll | A made-up wheel event proves less |
| `bars` | "After a reload" is now "on the next page" | F5 asks for new answers on purpose |
| `bars` | "Edit in Studio" may be a button: it is pressed, and the address it opens is checked | The kit's button takes no `roblox-studio:` links |
| `streamer` | New: one element per part with the kit's own mark. Digits are gone (`opacity(0)`), names are blurred | New marker. The old class names are still checked |
| `streamer` | "No observer, timer or request" reads the four built files that hide things | `src/content` is not in the new build |
| `themecreator` | "Active, with Edit" is checked after closing the creator | The creator takes the panel's place |
| `themecreator` | The neutral-colour check covers the whole creator, not three elements | Stricter |
| all six below | A part that breaks off is one failed check, and the next part still runs. A single wait is 10 s at most | One run shows everything |
| `dock` | "Spending" stands on the title's own line, before the `h1`; it was after it | `trades-money` floats it there, so nothing below moves |
| `dock` | "Spending" opens as a modal window in view, and the page behind stays; it was a box in the page | `trades-money`'s design. It covers the chat on purpose, so it is closed before the overlap checks |
| `dock` | The overlap checks with chat and menu use the streamer pill and the layout editor | They float on every page; the Spending button does not |
| `homelayout` | "Stored" compares the sections that are on the page | The greeting is not on the page and keeps its place in the saved order (decision 33) |
| `homelayout`, `bars`, `themecreator` | "No blue" judges a see-through colour as seen on the page's background | Roblox's own greys are blue at 8%; the limits are the same |
| `bars` | Each press on "Edit in Studio" gets its own tab | The browser's "open this app?" question blocks the tab |
| `bars`, `motd` | Friends' names, and in `bars` their pictures, are answered by the mock | Home asks for them by design; before, they counted as stray requests |
| `motd` | A line that is fading out is not read; "late picture" counts one request more than before | The old and the new line exist together for a moment; the count no longer hangs on the check before it |
| `streamer` | The pill is the one that is not fading out | Same reason |
| `streamer` | "No observer, timer or request" also reads `f/look-toggle.js` | The switching moved there from the shortcut's file |
| `themepacks` | The example pack may have no note at all; removed parts are read in the note fold | Notes are folded |
| `dock` | The streamer pill is shown with only "servers" hidden | Streaming and Recording mask the chat, and a masked chat takes no clicks on purpose, as in 0.8.0 |
| `bars` | The mock's wheel handler is not passive, and the wheel is turned once the row's own scroll style is there | With only passive handlers the browser scrolls the page first and then picks the target: the box below the row. A handler that turns the wheel sideways can't be passive |

**Start bytes.** Every page pays for `look/page` and `look/hotkey`. So `look/worn` (watching the mode class, renewing an old pack) loads only when a pack is worn, and `look/toggle` with the first Alt+Shift+S. The first switch of the mode stays in `look/page`: before the first paint nothing may wait for another file.

Gaps these scripts showed, now built:
- Age group and voice notice asked Roblox again on every page. The answer is kept for the tab for 10 minutes again (`nav/fact.ts`, `test/look/fact.test.mjs`).
- Pressing Customize Home again did not refresh an open editor.

**For FEATURES.md at cut-over** (decision 41): section 1.5, all lines.

### Your own pictures, scrollbar, pasted links (features RoValra has too; PR #34, 2026-12-21)

The code was written new in December 2026, from descriptions only: `../CLEANROOM.md`.

Built: all 18 settings. `theme.scrollbar` (+ 4), `theme.favicon`, `theme.font` = Google Font + `theme.googleFont`, `theme.logo`, `theme.background` (+ 2), `theme.noThumbBackground`, `theme.noProfileFrame`, `retro.page2016`, `ui.siteFixes`, `ui.richLinks`, `hide.plusAds`.

**Where:** most of it is CSS in `appearance.ts`, loaded only while one is on. Own files: `favicon`, `fixes`, `richlinks` (+ `richlink.ts`), `pictures.ts` (avatar pictures, called by `worker.ts`).

**Read on Roblox's public pages, signed out (2026-12-21)**
- Its security policy has no rule for style sheets or fonts, so Google Fonts load. Pictures may come from `data:`, rbxcdn.com and roblox.com.
- The address of an avatar picture says what is on it: `…-Png/`, `…-Png-Background/`, `…-Png-ProfileFrame/`, `…-Png-Background-ProfileFrame/`. Without those words it is the plain picture: 36 of 36 answered, for players nobody had asked plain ones for.
- Its text colours, for the contrast test.

**Better than the reference**
- Avatar pictures: one browser rule sends a decorated picture's address to the plain one, only while a switch is on. No script in Roblox's page, nothing on a page's start, and no request of Roblox is rewritten. (The plan was a page-world script: about 670 bytes on every page, and it had to run before Roblox's.) If Roblox ever changes these addresses the pictures simply keep their backgrounds.
- Layout fixes load only on the pages that have those elements. The bell's line is in `page.feature.ts`.
- Background: text sits on a plate that adds what the dimming lacks, so any picture keeps 4.5 to 1. The reference had no such floor.
- Pictures come from `data:` or rbxcdn.com only (the theme packs' own check). A link on www.roblox.com would be a signed-in request to any address there.
- The Google font has a sheet of its own: rules beside an `@import` wait for Google. It also gets the real bold.
- Pasted links keep Roblox's own text inside, so its page code can still change them. Both the text and the address must lead to the same place. Games are looked up together, not two requests each.
- Scrollbar "Match the theme" no longer changes the page's `color-scheme`, which turns see-through frames solid.

**Overlaps, and who wins**

| Neighbour | Decision |
|---|---|
| Theme pack: logo, page background, font, scrollbar colours | Your own choice wins; take it away and the pack's is back. Only one is ever drawn. "Match the theme" keeps the pack's scrollbar colours: they are the theme |
| `perf.lighter` | No blur on the background picture while it is on |
| `theme.roundness` | It also rounds the boxes of the 2016 page, which itself uses the weakest rules of all |
| `home.friendsWheel` | Its row moves by its scrollbar only, so "Hidden" leaves that one |
| `theme.amoled` | It paints the page boxes black; a background picture makes them see-through again. The colour behind the picture stays AMOLED's |
| `retro.header`, `retro.flat`, `retro.compact` | `retro.page2016` only does page and boxes; no rule is shared |
| `bar.hidePlus` | It alone hides the link in the sidebar. `hide.plusAds` only does adverts on pages |
| Private server price (`plus.psTooltip`) | A box with the price, its text or any button is never hidden |
| ROXTRA's own avatar pictures | On a page the rule covers them too. They are asked for plain anyway |
| `ui.hideUpsells`, `ui.hideRobuxBonus` | Other elements: phone, app and Premium notes; the bonus picture |
| Hover cards (`peek.*`), right-click copy | They work on the link itself, so a named link gets the same card and menu. No second card |
| Streamer mode | Names of players and communities in a named link are masked |
| Home sections (`home.order`) | It reads the heading that `ui.siteFixes` narrows. Nobody else styles it |

**Not checked on the real site:** the names in `fixes.feature.ts` and `PLUS_ADS` (only shown signed in).

### Top bar and left menu (features RoValra has too; 2026-12-21)

The code was written new in December 2026, from descriptions only: `../CLEANROOM.md`.
Built: `bar.friendsButton`, `bar.messagesButton`, `bar.privacy`, `bar.betaPrograms`, `bar.ageTheme`, `bar.ageBadge`, `bar.ageBadgeText`, `bar.webClient`, `ui.verifiedBadge`.
- One group in the top bar, `nav/button.shared.ts`, left of your name: friends, messages, funds, privacy, beta, whichever loads first. Other areas add theirs with `(await topBar()).topBarButton(ctx, {...})` from `public.ts`. Keys `bar:<id>` are in the top bar's saved layout; Roblox's own icons are not. The blue retro bar colours them too.
- No number while `hide.friendCount` or `hide.messageCount` is on.
- `bar.privacy` opens the two buttons of `home-friends` (one code, one state). Beta programs: unreadable is an error, never "none"; the one you are in can always be left.
- The verified mark is only in the left menu: Roblox's top bar shows its own (its Navigation bundle, not seen signed in).
- Test: `node test/look/topbar.browser.mjs`, `topbar.test.mjs`.
- Only on real Roblox: every signed-in selector, the shapes of `test-pilot-api`, the two counts, and the classes of the Normal and Select looks (only `age-kids-theme` is in Roblox's public stylesheet).

### Looks (draft PR #35, written new; 2026-12-21)
Built: `look.style`, `look.accent`, `look.menu`, `look.hero`. Folder `looks/`: `looks.ts` (all rules, pure), `look.feature.ts` (every page), `lookPage.feature.ts` (game, trades, profile, friends, inventory), `hero.feature.ts` (Home).

**Who owns what**

| Thing | Owner |
|---|---|
| Colours | The worn pack, else the look. With a pack on, the look draws no colour at all, only shape and layout. Its sheets stand before all others and use low weights, so `theme.*`, `layout.width`, `retro.*` win. With `theme.accentOn` it names no accent |
| Light or dark | `pack/worn.ts`, as for packs. The look only says which it needs (`door.look`), and a worn pack decides alone. `packMode()` answers for looks too, so the theme switch in Account info says why this browser stays dark |
| Menu along the top | From 1141 px, where Roblox's menu always shows; below that it is Roblox's drawer. Up to 1500 px it shows names without icons, so Roblox's own links fit at 1280. Tiny gives icons only, a menu closed by `bar.sidebarToggle` keeps no room, a saved order stays. Too many links: the row scrolls |
| Banner | A section of Home (`hero`), so Customize Home moves and hides it. Its game is the first of Continue, else of the first game row, and it goes with that row. Play is `servers`' `join` |
| Small game picture (`games.smallThumb`) | Stays 480 px; the details get the rest |
| Avatar editor | Nothing here touches it |

**Changed against the draft**
- Unreadable there: orange (1.98 to 1) and gold (1.37) as icons and marks on Daylight and Block. Under 4.5 as text on both: red 3.61, green 3.67, pink 3.44. Red, green and pink as lines on the dark looks: 2.8 to 2.97. Now each accent has its own tone for text and marks on dark and on light looks. Small text on Daylight and Block went from 3.7 to 4.5 (`#5d6275`). `looks.test.mjs` measures all 25 pairs.
- The banner has its words beside the picture, on a plain surface: no gradient over the picture.
- No `:has()` over whole pages (it froze Home once): widths come from the page's name. Only the trades box still uses it.
- The menu along the top cut off what did not fit.

**Seen on roblox.com, signed out (2026-12-21):** all five looks on a game, a profile, Charts and Marketplace; no page scrolls sideways.
**Not checked on the real site:** Home with the banner, trades, friends, inventory and the menu, all signed in. Their names come from the draft, whose author looked at them in Stage only.

### Everything on at once (2026-12-21, `test/all-on.browser.mjs`)

- **Top bar:** Roblox's bar floats, so with three or more of our buttons its right side dropped onto the page at 1141 and 1280 px. `nav/button.shared.ts` owns the fix: from 992 px the links take only their own width and the search box gives way. One `:has()`, inside `#header` only.
- **Verified badge:** on profiles it has the highlight's class, so a look or your own highlight colour painted it. It stays Roblox's blue (`VERIFIED` in `shapes.ts`). On game and community pages it is a picture. A theme pack without a look can still colour it.
