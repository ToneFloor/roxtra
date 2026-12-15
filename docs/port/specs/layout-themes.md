# Layout and theme spec (RoGold 2.1.2 reference, clean-room notes)
Research only. No code was copied. Facts below are what RoGold does, taken from its
UI strings, CSS and bundle structure, so Roxtra can build its own version.
Source key used below:

- `LOC:<key>` = `locales/en-us.json` key, with its English text.
- `FS` = `D:\AI Programs\Roxtra-ref\rogold-feature-strings.txt` (feature descriptions).
- `CSS:<file>` = `D:\AI Programs\Roxtra-ref\rogold-2.1.2\styles\<file>`.
- `JS:<file>` = `D:\AI Programs\Roxtra-ref\rogold-2.1.2\src\<file>`. Each is a minified
  line, so only small grep excerpts were read. Names of minified locals are not reused.

## (a) Sidebar editor and top navigation bar editor

### a1. What the user can change
Sidebar ("Customizable Sidebar", `FS` line "Allows you to reorder the sidebar and add/remove items."):

- Reorder items (drag handles). `LOC:t_ac3b5ce7` "Drag to reorder these figures, or hide the ones you do not need."
- Hide or show each item. Hidden items are kept in the list (see model below).
- Add and remove items. Custom links are supported (`LOC:t_146ec43c` "Custom sidebar").
- Entry point is a button labelled "Edit Layout" (`LOC:t_a98f2f83`). Exact placement not traced; `LOC:t_ffa83bcc` says classic sidebar foot items are "hidden or restored from Edit Layout".
- Sidebar-level options that the editor's footer toggles drive (`LOC:` strings):
  - "Pinned Sidebar" (`t_cd7dc557`, `t_85eab586` "Pins the sidebar to the side of the page for all screen sizes.")
  - "Tiny Sidebar" (`t_90199a25`, `t_31df8e6d` "Makes the sidebar small to take up minimum screen space.")
  - "Enable Sidebar Toggle" (`t_110c5e5c`), "Hide Sidebar" (`t_07a0a6ef`), "Collapse Sidebar" (`t_fe849a84`), "Expand Sidebar" (`t_e2141d89`), "Toggle Sidebar" (`t_4d369cc3`).
  - Toggle note: `t_8d06a4f0` "Closes the sidebar completely, icons included, while Enable Sidebar Toggle is on." and `t_ea30ee74` (menu button closes and reopens the whole sidebar, and the bottom bar on a phone).

- Classic-only sidebar extras, listed inside Edit Layout too:
  - "Classic Sidebar Events" (`t_052e4794`, `t_ffa83bcc`): shows soonest events of favourite experiences at the foot of the classic sidebar.
  - "Classic Sidebar Upgrade Button" (`t_b1f5164d`, `t_b08e6846`).
  - "Classic Sidebar" name choice (`t_38089594` "Choose which of your names the sidebar shows while a Classic theme is on.").
Top navigation bar ("Customizable Navbar", `LOC:t_151fe147`; description `LOC:t_8482c27b`:
"Allows you to reorder, hide, and add links in the top navigation bar, and configure the search bar position and style."):

- Reorder and hide left links and right icons.
- Add links. Custom links are supported (entries carry a `custom` value).
- Search bar: position and style.
  - Position choices in the bundle: `left`, `center` (default), `right`.
  - Style choices in the bundle: `bar` (default), `icon`, `hidden`.
  - A separate "Power Search Dropdown with Modern and Classic" (`LOC:t_549856dd`) and
    `LOC:t_fe230a68` "Opens Power Search under the top bar search box while a Modern or Classic theme is on. Turn it off to use the centered Power Search window instead."
  - Search dropdown rule (`JS:main-1.js`): dropdown is used only when the look is Modern or Classic preset, the dropdown setting is on, style is `bar`, and the window is not narrow.

- Built-in left links that exist but start hidden: Blog, Shop, Gift Cards (`JS:main-1.js` default list, `hidden:!0`). Right icons are a fixed id list: messages, notifications, robux, settings (`JS:main-1.js`).

### a2. Data model (storage keys and shapes)
Stored with RoGold's own settings store (synced to the RoGold account when signed in, `LOC:t_ef840960`).
Navbar key: `NavbarOrders`

- Default (from `JS:main-1.js`): `{ leftLinks: [], rightIcons: [], search: { position: "center", style: "bar" } }`.
- The save path writes:
  - `leftLinks: [{ id, hidden, custom? }]` (`custom` is the custom-link payload when present)
  - `rightIcons: [{ id, hidden }]`
  - `search: { position, style, ... }`
  - `levelBarHidden` (boolean) alongside.

- Missing built-in ids are appended on load (merge step in `JS:main-1.js`), so new built-ins appear for old users.
Sidebar key: `SidebarOrders`

- Default `[]` (`JS:main-1.js`).
- Entries: `{ id, hidden }`, optional `after: <id>` used to place a newly added item after another (`JS:main-1.js` merge step).
- Custom sidebar links carry a `custom` payload.
- New items the user has not seen are merged in on load.

### a3. Roblox DOM selectors the editors and CSS target
Roblox containers (used by RoGold CSS, `CSS:v2-main.css`, counts from grep):

- `#navigation` (379 hits) and `#rgu-navigation` (461): the left sidebar. RoGold uses its own id and keeps Roblox's id as a fallback.
- `#left-navigation-container` (50) and `#rgu-left-navigation-container` (24).
- `#navigation-container` (7).
- `#header` (20) and `#rgu-header` (157): top bar. `#header.rbx-header` is also targeted.
- `#right-navigation-header` (6).
- `#home-header` (63), `#rg-user-header` (333), `#profile-header-container` (58): page headers.
RoGold's own nav elements (`CSS:v2-main.css`, `JS:main-1.js`):

- `.rgu-navbar`, `.rgu-navbar-links`, `.rgu-navbar-link`, `.rgu-navbar-search`, `.navbar-search`, `.rgu-navbar-icon`, `.rgu-navbar-icon-sortable`, `.rgu-navbar-menu-btn`, `.rgu-navbar-sortable-wrapper`, `.rgu-navbar-item-hidden`, `.rgu-navbar-item-not-visible`, `.rgu-navbar-link-item`, `.rgu-navbar-search`.
- `.rgu-sidebar`, `.rgu-sidebar-item` (queried in `JS:main-1.js`), `.rgu-sidebar-user-info`, `.rgu-sidebar-headshot`, `.rgu-sidebar-classic-user`, `.rgu-classic-sidebar-events-title`, `.rgu-classic-sidebar-extras`, `.rgu-classic-upgrade-button`.
- Icons and ids: `#rgu-nav-robux`, `#rgu-nav-settings`, `#rgu-nav-notifications`, `#rgu-nav-messages`, `#rgu-nav-robux` (the Robux pill), `#navbar-messages`, `#navbar-settings`, `#navbar-stream`, `#rgu-shell-navbar`. Nav icon classes are `rgu-icon-nav-*` (e.g. `rgu-icon-nav-shop`, `rgu-icon-nav-giftcards`).
- Desktop-app style layout (`rgu-roblox-app`) uses `#rgu-navigation a[href], #rgu-navigation button` (queried in `JS:main-1.js`).
- Body-level state classes: `body.nav-tiny` (tiny sidebar), `body.rgu-classic-collapsed` (collapsed sidebar), `body.rgu-grid-layout` (grid layout, 62 hits in `CSS:v2-main.css`), `body.rgu-shell-fallback-frame`.
Layout editor overlay classes: `.layout-controls`, `.layout-options`, `.layout-option`, `.layout-btn`, `.layout-preview`, `.layout-step`, `.layout-view-toggle` (these are in `CSS:v2-trades.css` and `CSS:v2-main.css`; the trade-window use is the same name and should not be copied as-is).

## (b) Classic (retro) look, "Roblox look" and Modern

### b1. The four looks (what the look is)
Look is decided from the active theme (`JS:main-1.js`, function that returns `{look, tone}`):

- `classic` (Classic Roblox preset, classic theme check).
- `app` (app layout).
- `modern` (Modern Roblox preset).
- `rogold` (RoGold look, the default when no preset matches).
Strings for the choices:

- `LOC:t_f9381b7f` "RoGold look".
- `LOC:t_a6c819e0` "Roblox Classic, the layout you remember." (classic).
- `LOC:t_0c7c24ee` "Laid out like the Roblox desktop app" (app layout; `JS` class `rgu-roblox-app`).
- `LOC:t_2ec74b4b` "The Roblox look, Roblox's normal look as it is today." and `LOC:t_01c20d5f` "Roblox's normal look, as it is today".
- `LOC:t_c5fb1afa`: "Switch between the RoGold look, Classic Roblox and the Roblox look, which keeps Roblox looking as it normally does while RoGold's features stay on. You can also change it in Themes, in the sidebar."
- Modern: `LOC:t_9d14fa5a` "Modern"; `LOC:t_433ba776` "Your Closed Chat Style with Modern Roblox"; `LOC:t_dcfcc8be` shows Robux balance precision "while a Modern Roblox theme is on".
- "Roblox look" feature toggles (each "while the Roblox look is on"): Friend details (`LOC:t_27d40e6d`), Playtime on Home (`LOC:t_20beef70`), Game Completion (`LOC:t_30ce8286`), Profile Statistics (`LOC:t_f14a4c73`), Level Bar (`LOC:t_8028791a`), Communities Panel (`LOC:t_630ac95e`), Chat (`LOC:t_743e5093`), Private Servers on experiences (`LOC:t_7e4602f9`), Roblox look on Home (`LOC:t_3bdd74e8`), Roblox look on experiences (`LOC:t_38b8414a`). Also `LOC:t_e6b8ceec`: the Roblox look sets Home Layout to Wide and hides the Profile Header card.

### b2. Root classes that switch the look (`JS:main-1.js` toggles on `document.documentElement`)

- `rgu-classic`, `rgu-classic-dark` (dark tone of classic).
- `rgu-modern`, `rgu-modern-light`, `rgu-modern-variant`, `rgu-modern-backdrop`.
- `rgu-roblox-app` (app layout).
- `rgu-classic-place-icons` (Classic Default Place Icons, `LOC:t_6ca12089`).
- `rgu-classic-bold-page` (set on `/info/roblox-badges`).
- `rgu-vanilla-content` (marks Roblox-owned content that RoGold should not restyle; 341 hits in `CSS:v2-main.css`).
- `body.rgu-classic-collapsed` (sidebar collapsed state).
- `classic-launch-logo` / `classic-login-logo` (CSS vars set by JS for splash art).

### b3. What makes up the retro (Classic) look (concrete CSS ideas, all from `CSS:v2-main.css`)
Colours and tokens (defined on `html.rgu-classic` and `html.rgu-classic.rgu-classic-dark`):

- Light: `--classic-blue: #00a2ff`, `--classic-link: #1675a9`, `--classic-price: #007a3d`, `--classic-border: #ccc`, `--classic-track: #ddd`, `--classic-muted-surface: #eee`, `--classic-rating: #777`, `--classic-search-text: #555`, `--classic-topbar-ink: #fff`.
- Dark: `--classic-blue: #0876b9`, `--classic-link: #79baff`, `--classic-price: #6fdca0`, `--classic-border: #3c4352`, `--classic-muted-surface: #282d38`, `--classic-search-text: #e4e8f0`, `--classic-track: #414855`.
- Shape and shadow: `--classic-card-radius: 2px`, `--classic-shadow: 0 3px 8px rgb(0 0 0 / 18%)`, `--classic-card-shadow: 0 2px 3px rgb(0 0 0 / 15%)`.
- Header height: `--classic-header-height: 40px` on the base; a 78px value is set inside a `max-width:1240px` block when the modern account is present (`CSS:v2-main.css`).
Layout and chrome:

- Top bar: `html.rgu-classic #rgu-header` set to `border-radius:0`, a 2px-ish shadow `0 2px 4px`, background from `--theme-color-topbar` with a glass `color-mix`.
- Navbar links: `font-size:14px; font-weight:400; border-radius:0; color: var(--classic-topbar-ink)`, hover tints `color-mix(... 15%)`.
- Navbar icons: square (`border-radius:0`), 32px height, `min-width:32px`.
- Logo: `html.rgu-classic .rgu-navbar .classic-logo img` at `width:120px; height:30px; object-fit:contain`, and 26px wide at a narrow breakpoint.
- Search: `html.rgu-classic .navbar-search` at `width:420px`, `border:1px solid var(--classic-border)`, `border-radius:0`, `margin-left:8px`.
- Sidebar: `html.rgu-classic #rgu-navigation` with `border-radius:0`, no shadow, `border-right:1px solid var(--classic-border)`, dividers as 1px lines in `--classic-border`.
- Robux icon: `.classic-robux` a 24px circle with `border:2px solid currentColor`.
- Notification badge: `background: var(--classic-blue)`.
- Dialog buttons: `--classic-dialog-primary: var(--theme-buttons-action-background, var(--classic-blue))`.
- Upgrade button in sidebar (`.rgu-classic-upgrade-button`): action colour `#1d69e3`, `font-weight:600`.
- Fonts: RoGold classic text uses the theme's typography tokens (`--theme-typography-primary-fontFamily`, `--theme-typography-secondary-fontFamily`, applied with `!important` in 844 and 875 places). Fallback family in the file is `Builder Sans`, then `Helvetica Neue`, Helvetica, Arial (`CSS:v2-main.css`).
- Desktop-app layout (`rgu-roblox-app`, not a Classic preset) uses an icon rail with pages in panels; see `LOC:t_c8fa0517`.
Optional retro bits (each toggled by its own setting):

- Classic Ads: a 2016-style banner above the footer (`LOC:t_fb0b7c97`, setting "Classic Ads").
- Classic Headshots: head shot instead of full body on profiles and friend cards (`LOC:t_7f035c66`).
- Classic Default Place Icons: old dark place icon with tilted logo (`LOC:t_33704672`, `LOC:t_6ca12089`).
- Classic themes disable RoGold banner cosmetics while equipped (`LOC:t_d627241b`, `LOC:t_67e5aedf`).

## (c) Streamer mode and privacy mode

### c1. Setting (`JS:main-1.js`, group "RoGold Privacy")

- Key: `StreamerMode`. Shape: `{ enabled: false, items: { keybind: [] } }`. Type `toggleWithList`.
- Label `LOC:t_5769d96d` "Streamer Mode". Description `LOC:t_88eeaa3f` "Hides personal details across Roblox and RoGold while you stream, record or share your screen. Pick a preset, then adjust what each part hides."
- Temporary reveal: `LOC:t_9ca485fe` "Streamer mode protections lifted for {{seconds}} seconds." and `LOC:t_61dbf20e` "Streamer mode protections are back." Stored as a timed value.
- Hover label on hidden items: `LOC:t_767a59d2` "Hidden by streamer mode." and `LOC:t_0b590a7c`. Click reveals until page leave (`LOC:t_e65ad6f2`).
- Panel: `components/privacy/PrivacySettingsPanel.tsx` (lazy-loaded). Also a separate "Privacy Audit Log" feature (`FS`: "Shows recent failures and state changes from the privacy workers").

### c2. Presets (`JS:main-1.js`)
Each preset is a list of control ids. "Custom" is the free choice.

| Preset | What it hides (control ids) | Notes |
|---|---|---|
| Sensitive | identity.ids, users.ids, groups.ids, financials.robux, financials.amounts, financials.revenue, chat.messages, chat.previews, notifications.content, servers.details, links.sensitive, dev.metrics | names and avatars stay |
| Anti snipe | identity.names, identity.ids, users.ids, users.presence, servers.details, servers.players, links.mask, links.sensitive, notifications.content, chat.previews | hides name, presence, server details |
| Full privacy | all controls | "Hides everything streamer mode can protect." |
| Recording | identity.names, identity.ids, users.names, users.ids, users.presence, users.details, groups.names, groups.ids, financials.robux, financials.amounts, financials.revenue, chat.messages, chat.previews, notifications.content, notifications.counts, servers.details, servers.players, links.mask, links.sensitive, dev.metrics | keeps avatars and pictures |
| Demo | almost all, plus identity.avatar, users.avatars, groups.emblems; `demo: true` | replaces with sample content |
| Developer demo | like Sensitive, plus dev.metrics; `demo: true` | shows sample figures for own experiences |
| Custom | user picks | "Choose exactly what is hidden below." |

### c3. What it hides (full control list, `JS:main-1.js`)
Groups (`Qr`): Your identity, Other users, Communities, Robux and money, Chat and messages, Notifications, Servers, Links, Experiences, Developer data.

| Control id | Label | What it covers |
|---|---|---|
| identity.names | Your name | display name and username in nav, sidebar, home, own profile |
| identity.avatar | Your avatar | headshot and 3D avatar |
| identity.ids | Your user ID | user ID wherever RoGold prints it |
| identity.cosmetics | Your RoGold cosmetics | borders, name effects, titles, badges on own profile |
| users.names | Names | other users' display names and usernames |
| users.avatars | Avatars | headshots, previews, 3D avatars of others |
| users.ids | User IDs | other users' IDs |
| users.presence | Presence | online status and the experience someone plays |
| users.details | Profile details | about text, social links, friendship details |
| users.cosmetics | RoGold cosmetics | borders, name effects, titles, badges of others |
| groups.names | Names | community names |
| groups.emblems | Emblems | community icons |
| groups.ids | Community IDs | community IDs |
| financials.robux | Robux balance | balance and pending Robux |
| financials.amounts | Amounts | transaction amounts, spending, trade values, offers |
| financials.revenue | Revenue and funds | community revenue, funds, sales, payouts |
| chat.messages | Message contents | RoGold and Roblox message text |
| chat.previews | Previews | last-message previews in lists |
| notifications.content | Notification text | names and text in notifications |
| notifications.counts | Counts | friend request, message, notification counts |
| servers.details | Server details | server names, IDs, regions, private server names, subscriptions |
| servers.players | Players in servers | who is in a server |
| links.mask | Mask link addresses | hides link targets on hover; click still works |
| links.sensitive | Sensitive links | private server, share and join links |
| games.names | Names | experience names |
| games.thumbnails | Thumbnails | experience icons and thumbnails |
| dev.metrics | Metrics | visits, players, favourites, charts in developer panel |
| dev.names | Project names | names of own experiences and items |

Also (feature-level, `JS:main-1.js` `Ia` list): navbar, home, profile, friends, communities, experience pages, servers, trades, transactions, community revenue, community funds, RoGold chat, messages page, notifications. Each has a `data-rg-privacy-feature` marker (see c4).
Other streamer-specific strings: `LOC:t_d8138a4f` "Streamer mode hides your QR code.", (QR on friend-card modal, `JS:main-2.js`), `LOC:t_6de9601c` "Whitelist: usernames or IDs, comma separated" (per-item override list), `LOC:t_9189508e` "An override decides one protection on one part of RoGold, whatever the preset says."
Aliases: `LOC:t_32c1ad63` "While streamer mode is on, an alias replaces that name everywhere RoGold shows it." Alias list is a Streamer-mode item (`LOC:t_0c421b93` "Alias", `LOC:t_34372da2` "No aliases yet.").

### c4. Technique (how it hides or replaces)
1. Root attributes. JS sets `data-streamer` on `<html>` and one `data-streamerhide-<group>` per active group: `robux`, `users`, `groups`, `counts`. A reveal attribute `data-streamerreveal-robux-on-click` exists (`CSS:v2-main.css`, 2 hits). Counts from `CSS:v2-main.css`: `data-streamer` 67, `data-streamerhide-users` 26, `data-streamerhide-robux` 17, `data-streamerhide-groups` 9, `data-streamerhide-counts` 15.
2. CSS hide. Rules are of the form `[data-streamer]:not([data-rg-privacy])[data-streamerhide-robux] #rgu-nav-robux { display:none!important }` (`CSS:v2-main.css`). Targets seen: `#rgu-nav-robux`, `.rgu-robux-dropdown`, `#buy-robux-popover-menu .dropdown-wallet-section`, `#nav-robux-icon span:has(.rgu-converted)`, `.rgu-mobile-nav-badge`, `#rgu-navigation .notification`, `.rg-profile-container .header-details`, `.spin[class*=effect]`, `profile-description`, `#security-tab`, `.tab-content:has(.settings-personal-container)`.
3. Opt-out marker. Elements that a feature owns are marked `data-rg-privacy-own` or `data-rg-privacy-feature=<feature>` (features: `home`, `servers`, `communityRevenue`, `groupFunds`, and others). Rules use `:not([data-rg-privacy])` so that a marked feature element is not hidden by the generic rule. Marker helper: `closest("[data-rg-privacy-feature]")` in `JS:main-1.js`.
4. Placeholder. Hidden items show an icon with `aria-label="Hidden by streamer mode"` (`.streamer-placeholder-icon`, `display:none!important` in `CSS:v2-main.css`; the icon is rendered via the JS in `JS:main-1.js`).
5. Text swap. A JS helper keeps the original text in `dataset.originalData`, writes replacement text to `innerText`, and restores it when streamer mode is off (`JS:main-1.js`, function that sets `innerText` and deletes `dataset.originalData`). Aliases use this path.
6. No blur. `LOC:t_7c80d84c` "Blur" is the sidebar background slider, not streamer mode.
7. Demo presets set `demo: true` and replace names, avatars, money and messages with sample content.

## (d) Theme CSS files and their main hooks

### d1. Files in `styles/` (grep counts from `CSS:` files)

| File | Size (approx) | Role | Look-class hits (classic / modern / roblox-app) | `--theme-` var uses |
|---|---|---|---|---|
| v2-main.css | 5.4 MB | nearly all look CSS: navbar, sidebar, cards, classic/modern/app chrome, privacy, streamer rules | 5754 / 2778 / 586 | 32810 |
| v2-trades.css | 1.0 MB | trade page, has its own `.classic-trade-*` and `.layout-*` blocks | 231 / 519 / 0 | 9205 |
| v2-game.css | 0.7 MB | game page, `.classic` game blocks | 30 / 6 / 0 | 6819 |
| v2-group.css | 0.5 MB | community pages | 0 / 6 / 0 | 5170 |
| v2-shop.css | 0.5 MB | shop | 0 / 9 / 0 | 4661 |
| v2-settings.css | 0.4 MB | settings UI (layout-option panels) | 0 / 0 / 0 | 3655 |
| v2-catalog.css | 0.3 MB | catalog | 3 / 3 / 0 | 3034 |
| v2-calendar.css | 0.2 MB | calendar | 0 / 4 / 0 | 2576 |
| v2-playtime.css | 0.3 MB | playtime section | 0 / 0 / 0 | 2945 |
| v2-devpanel.css | 0.2 MB | developer panel | 0 / 0 / 0 | 2239 |
| v2-themecreator.css | 0.3 MB | theme editor UI (`.theme-*`, `.themes-*`, `.sidebar-*` inside the editor) | 0 / 8 / 0 | 2615 |
| v2-transactions.css | 0.1 MB | transactions | 0 / 0 / 0 | 911 |
| v2-discover.css | 0.1 MB | discover | 0 / 0 / 0 | 756 |
| v2-creatorstore.css | 0.07 MB | creator store | 0 / 0 / 0 | 650 |
| dev.css | 0.34 MB | shared modal and UI base (`.rgu-modal-overlay`), dev and common | 19 / 0 / 0 | 3190 |
| legacy-ultimate.css | 11 KB | `.rgu-btn` button base (`.rgu-btn.default` with `--text-action`, `--text-default`) | 0 | 94 |
| effects.css | 6 KB | Ultimate effect rings (`.effect-1:before`, `spin-effect` keyframe) | 0 | 0 |
| v2-cosmetics.css | 31 KB | cosmetics | 0 | 0 |

### d2. Main CSS custom properties the themes override (consumed in `v2-main.css`)
Theme tokens (set by the theme JSON, consumed by the CSS). Each is read with a fallback chain:

- Colours: `--theme-color-primary`, `--theme-color-secondary`, `--theme-color-topbar`, `--theme-color-sidebar`, `--theme-color-third`, `--theme-surface-card`, `--background`, `--primary`, `--third`.
- Typography: `--theme-typography-primary-color`, `--theme-typography-secondary-color`, `--theme-typography-primary-fontFamily`, `--theme-typography-secondary-fontFamily`, `--theme-typography-secondary-italic`, `--theme-typography-primary-fontSize` (used in classic sidebar user).
- Buttons: `--theme-buttons-action-background`, `--theme-buttons-default-background`, `--theme-buttons-danger-background`.
- Effects: `--theme-effects-glassOpacity` (default 60%), `--theme-effects-glassBlur` (default 18px), `--theme-effects-corners`, `--theme-effects-topbarCorners` (default 10px), `--theme-effects-cardGlass`, `--theme-effects-topbarGlass`, `--theme-effects-sidebarGlass`, `--theme-effects-liquidGlass`.
- Site flags (these are booleans set as CSS vars, read with `style()` queries): `--theme-site-topbarFloating`, `--theme-site-sidebarFloating`, `--theme-site-topbarBlur`, `--theme-site-sidebarBackgroundUrl`, `--theme-site-topbarBackgroundUrl`, `--theme-site-sidebarBackgroundBlendMode` (the theme's sidebar background image and blend mode).
Look-local variables (defined per look in `v2-main.css`):

- Classic: `--classic-header-height`, `--classic-blue`, `--classic-link`, `--classic-price`, `--classic-border`, `--classic-track`, `--classic-muted-surface`, `--classic-rating`, `--classic-search-text`, `--classic-topbar-ink`, `--classic-topbar-icon-filter`, `--classic-sidebar-icon-filter` (`brightness(0) invert(1)` for dark), `--classic-shadow`, `--classic-card-shadow`, `--classic-card-radius`, `--classic-obc-color-scheme`, `--classic-dialog-primary`, `--classic-dialog-secondary`, `--classic-presence-icon` and `--classic-presence-game|studio|online`, `--classic-vote-row`, `--classic-login-backdrop`, `--classic-login-logo`, `--classic-launch-logo`.
- Modern: `--modern-surface-200`, `--modern-tab-hover`, and others prefixed `--modern-`.
- Shared colour scale (8 definitions each): `--color-surface-0|100|200|300`, `--color-shift-100|200|300`, `--color-stroke-default|muted|emphasis|contrast-alpha`, `--color-content-default|muted|emphasis`, `--color-state-hover|press`, `--color-action-standard-background`, `--color-action-subtle-background`.

**Not verified:** preset colour values (in theme JSON) not extracted; custom link payload and levelBarHidden UI not traced. Static code and strings only, no browser run, owner account untouched.
