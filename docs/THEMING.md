# ROXTRA theme packs: the complete guide

A **theme pack** is one small JSON file that re-colours the whole Roblox website when ROXTRA is installed: page background,
panels, text, links, buttons, inputs, the top bar, the sidebar, game and item tiles, pop-up dialogs, borders and scrollbars.
It can also add pictures (a page background, banners, a logo) and swap Roblox's icons for your own.

**This file is written so you can give it to any AI chat.** Paste the whole file, then ask for example:

> Make me a ROXTRA theme pack that looks like a cosy autumn forest. Dark mode. Reply with only the JSON.

Save the answer as a `.json` file (or copy it) and install it (see [Install a pack](#install-a-pack)).

---

## Instructions for the AI (read all of this before you answer)

1. Reply with **one JSON object only**, no comments, no trailing commas, nothing before or after it (a ```json code block is fine).
2. Always include `"roxtraTheme": 1`, `"name"`, `"author"`, `"version"` and `"mode"`.
3. `"mode"` is `"light"` (a light theme), `"dark"` (a dark theme) or `"both"` (you give light colours in `"colors"` AND dark colours in `"darkColors"`; ROXTRA follows the user's Roblox light/dark setting). A light-only or dark-only pack switches Roblox to that mode while it is on.
4. Use **only the token and slot names listed below**. Anything else is ignored.
5. Colours must be written as `#rrggbb` (preferred), `#rgb`, `#rrggbbaa`, `rgb(r,g,b)`, `rgba(r,g,b,a)`, `hsl(h,s%,l%)`, `hsla(...)` or `transparent`. **No** colour names (`red`), **no** `var(...)`, **no** gradients.
6. **Readability is required.** These pairs must have a contrast ratio of at least **4.5:1** (WCAG AA), or ROXTRA shows a warning:
   `textStrong`, `text`, `textMuted` and `link` on `background`; `textStrong` and `text` on `surface`; `accentText` on `accent`; `buttonText` on `button`;
   `inputText` on `input`; `topBarText` on `topBar`; `sidebarText` on `sidebar`; `textStrong` on `card` and on `modal`.
   Rule of thumb: on a dark background keep text lightness above 80%, muted text above 65%; on a light background keep text below 30%, muted text below 42%.
7. Give a value for **every colour token** for a complete look. A token you leave out keeps Roblox's own colour, which may clash.
8. Translucent tokens (`button`, `input`, `border`, `hover`, `press`) work best as `rgba(...)` of your text colour at 6% to 30%.
9. Fonts must already be installed on most computers (Arial, Verdana, Georgia, Tahoma, Trebuchet MS, Times New Roman, Courier New, Consolas, Segoe UI, system-ui, ui-monospace, serif, sans-serif, monospace). Web fonts can't be downloaded.
10. Pictures: only `data:image/png|jpeg|webp|gif;base64,...` (each under 300,000 characters as text, about 225 KB as a file) or addresses on `https://<something>.rbxcdn.com/...` (Roblox's own image servers). Other websites are blocked. **If you can't produce a real image, leave the `images` section out**; never invent an address.
11. Icons: give a small SVG string (`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">...</svg>`). Use `stroke="currentColor"` or `fill="currentColor"` for one-colour icons; ROXTRA tints those with `iconColor`. Keep each under 16 KB. Only shapes are kept (see [Safety](#safety-what-gets-removed)).
12. Put extra CSS in `"css"` only when the user asks for something the tokens can't do. Selectors should start with `body.rbx-body`. The user has to tick a box to allow it.
13. The whole file must be under 1 MB.

---

## The file at a glance

```json
{
  "roxtraTheme": 1,
  "name": "Pack name (max 60 characters)",
  "author": "Who made it",
  "version": "1.0",
  "description": "One or two sentences (optional, max 300)",
  "mode": "dark",
  "colors":     { "background": "#101010", "textStrong": "#f2f2f2", "...": "..." },
  "darkColors": { "...": "only when mode is both" },
  "sizes":  { "radius": 8, "radiusSmall": 4, "pageWidth": 1200 },
  "fonts":  { "body": "Verdana, sans-serif", "heading": "Georgia, serif" },
  "images": { "pageBackground": { "url": "data:image/webp;base64,...", "fit": "cover", "dim": 0.6 } },
  "icons":  { "navHome": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\">...</svg>" },
  "css": "body.rbx-body h1 { letter-spacing: .02em }"
}
```

The formal JSON Schema is in [`docs/theme-pack.schema.json`](theme-pack.schema.json).

| Field | Required | What it is |
|---|---|---|
| `roxtraTheme` | yes | Always the number `1` (the format version). |
| `name` | yes | Shown in ROXTRA. Plain text, max 60 characters. |
| `author` | no | Plain text, max 60. |
| `version` | no | Letters, digits, dots and dashes, max 20 (e.g. `1.2`). |
| `description` | no | Plain text, max 300. |
| `mode` | yes | `light`, `dark` or `both`. |
| `colors` | no | Colour tokens (with `both`: the light colours). |
| `darkColors` | no | Only with `both`: the dark colours. |
| `sizes` | no | Size tokens, numbers in pixels. |
| `fonts` | no | Font tokens. |
| `images` | no | Image slots. |
| `icons` | no | Icon slots. |
| `css` | no | Extra CSS, applied only if the user allows it. |

---

## Colour tokens (`colors`, `darkColors`)

Each token changes Roblox's own colour variables (so everything built with them follows), ROXTRA's own panels, and the
specific Roblox parts listed. Defaults are Roblox's current look, measured on the live site.

| Token | What it changes | Roblox default (light / dark) |
|---|---|---|
| `background` | Page background behind everything. | `#ffffff` / `#121215` |
| `surface` | Panels and boxes that sit on the page (settings sections, popovers, ROXTRA panels). | `#f7f7f8` / `#191a1f` |
| `surfaceRaised` | Menus and dropdowns that float above other things. | `#ffffff` / `#202227` |
| `surfaceInset` | Sunken areas: tab strips, wells, the old left column. | `#f7f7f8` / `#272930` |
| `text` | Normal body text (descriptions, paragraphs). | `#494d5a` / `#d5d7dd` |
| `textStrong` | Headings, names and the default page text colour. | `#202227` / `#f7f7f8` |
| `textMuted` | Secondary text: dates, counts, labels, placeholders. | `#6a6f81` / `#bcbec8` |
| `link` | Text links (creator names, 'See All' links). | `#1446ff` / `#528bff` |
| `accent` | Highlight colour: primary buttons (Buy, Play), selected tabs, switches, checkboxes. | `#335fff` / `#335fff` |
| `accentText` | Text and icons on top of the accent colour. | `#f7f7f8` / `#f7f7f8` |
| `button` | Normal (grey) buttons: Follow, Notify, the carousel arrows. | `rgba(27,37,75,.12)` / `rgba(208,217,251,.12)` |
| `buttonText` | Text on normal and outlined buttons. | `#202227` / `#f7f7f8` |
| `input` | Text boxes, search boxes and drop-down selects. | `rgba(27,37,75,.08)` / `rgba(208,217,251,.08)` |
| `inputText` | Text typed into inputs (placeholders use textMuted). | `#202227` / `#f7f7f8` |
| `inputBorder` | Outline of inputs. | `rgba(27,37,75,.12)` / `rgba(208,217,251,.12)` |
| `border` | Dividers and card outlines. | `rgba(27,37,75,.12)` / `rgba(208,217,251,.12)` |
| `borderStrong` | Stronger outlines (focused fields, selected cards). | `rgba(27,37,75,.16)` / `rgba(208,217,251,.16)` |
| `hover` | Tint laid over things under the mouse. | `rgba(27,37,75,.08)` / `rgba(208,217,251,.08)` |
| `press` | Tint while a button is pressed. | `rgba(27,37,75,.12)` / `rgba(208,217,251,.12)` |
| `topBar` | The top navigation bar. | `#f7f7f8` / `#191a1f` |
| `topBarText` | Links, text and icons in the top bar. | `#202227` / `#f7f7f8` |
| `sidebar` | The left sidebar (logged in). | `#f7f7f8` / `#272930` |
| `sidebarText` | Links and icons in the left sidebar. | `#202227` / `#f7f7f8` |
| `card` | Background of game, item and profile tiles (Roblox: none). Give it a colour to box the tiles. | `transparent` / `transparent` |
| `modal` | Pop-up dialog boxes. | `#f7f7f8` / `#272930` |
| `scrollbar` | Scrollbar handle. | `(browser)` / `(browser)` |
| `scrollbarTrack` | Scrollbar track behind the handle. | `(browser)` / `(browser)` |
| `success` | Good news: gains, 'online', success messages. | `#39c582` / `#39c582` |
| `warning` | Warnings. | `#f2ba2a` / `#f2ba2a` |
| `danger` | Errors, losses, destructive buttons. | `#d91c15` / `#f04433` |
| `selection` | Background of selected (highlighted) text. | `(browser)` / `(browser)` |
| `selectionText` | Selected text colour. | `(browser)` / `(browser)` |
| `focus` | Keyboard focus ring. | `(browser)` / `(browser)` |
| `iconColor` | Colour of one-colour (mono) icons you replace with icon slots. | `(text colour)` / `(text colour)` |

Tip: `background` is the page, `surface` the boxes on it. Make them a little different (3% to 8% lightness) so panels stand out.
Roblox's own logo turns light or dark by itself, so it fits `topBarText`.

## Sizes and fonts at a glance

| Token | What it changes | Allowed | Roblox default |
|---|---|---|---|
| `radius` | Corner roundness of cards, buttons, inputs, thumbnails and dialogs. | 0 to 32 | 8 to 12 |
| `radiusSmall` | Corner roundness of small things (chips, tags, small buttons). | 0 to 16 | 4 |
| `pageWidth` | Maximum width of the main content column. | 900 to 1800 | 1040 |

| Token | What it changes | Roblox default |
|---|---|---|
| `body` | All text on Roblox pages. | "Builder Sans", "Helvetica Neue", Helvetica, Arial, sans-serif |
| `heading` | Headings and titles only (applied after body). | same as body |

## Images (`images`)

Each slot takes either the address as a string, or an object:

```json
"pageBackground": { "url": "https://tr.rbxcdn.com/...", "fit": "cover", "position": "center", "dim": 0.6 }
```

| Option | Values | Meaning |
|---|---|---|
| `url` | required | a `data:image/...;base64,...` address (PNG, JPEG, WebP or GIF, max 300,000 characters, about 225 KB as a file) or `https://*.rbxcdn.com/...` |
| `fit` | `cover` (default), `contain`, `tile`, `stretch` | How the picture fills its area. `tile` repeats a small pattern. |
| `position` | `top left`, `top`, `top right`, `left`, `center` (default), `right`, `bottom left`, `bottom`, `bottom right` | Which part stays visible when cropped. |
| `dim` | 0 to 0.95 | Backgrounds only: lays the `background` colour over the picture at this strength so text stays readable. 0.5 to 0.8 is usual for busy pictures. |
| `height` | 40 to 400 | Banners only: height in pixels (default 180). |

Getting an `rbxcdn` address: upload the picture to Roblox as a Decal, open the decal's page, right-click the picture and choose *Copy image address* (it starts with `https://tr.rbxcdn.com/`). Or turn a small file into a `data:` address with any "image to base64" tool on your own computer. JPEG or WebP keeps big backgrounds small.

### Image slots

| Slot | Where it shows | Recommended size and format |
|---|---|---|
| `pageBackground` | Picture behind the whole page. Use dim so text stays readable. | 1920x1080 or larger, JPEG/WebP (or a small tile with fit: tile) |
| `topBarBackground` | Picture inside the top bar. | 1920x80, JPEG/WebP/PNG |
| `sidebarBackground` | Picture inside the left sidebar (logged in). | 240x1080, JPEG/WebP/PNG |
| `homeBanner` | Banner shown at the top of the Home page (logged in). | 1200x200, JPEG/WebP |
| `profileBanner` | Banner shown at the top of every profile page. | 1200x200, JPEG/WebP |
| `loadingSpinner` | Replaces Roblox's loading spinner (animated GIF works). | 48x48 GIF/PNG/WebP with transparent background |
| `logo` | Replaces the Roblox logo in the top bar. | about 4:1 for the wide logo (e.g. 320x64) PNG/WebP with transparency |

## Icons (`icons`)

Each slot takes an SVG string, an image address (same rules as images), or an object `{ "svg": "...", "mono": true }` / `{ "url": "...", "mono": false }`.

- **Mono icons** (`mono: true`, the default when the SVG uses `currentColor`) are drawn as a silhouette in `iconColor` (or the text colour around them). Best for line icons.
- **Colour icons** (`mono: false`, the default for image addresses and SVGs without `currentColor`) are shown as they are.
- Use a square `viewBox` (`0 0 24 24` is ideal). Icons are scaled to Roblox's icon size (16 to 28 px).

### Icon slots

| Slot | Icon |
|---|---|
| `navHome` | Sidebar: Home |
| `navProfile` | Sidebar: Profile |
| `navMessages` | Sidebar: Messages |
| `navFriends` | Sidebar: Friends |
| `navAvatar` | Sidebar: Avatar |
| `navInventory` | Sidebar: Inventory |
| `navTrade` | Sidebar: Trade |
| `navCommunities` | Sidebar: Communities (groups) |
| `navBlog` | Sidebar: Blog |
| `navShop` | Sidebar: Official Store / Shop |
| `navGiftCards` | Sidebar: Gift Cards |
| `navPremium` | Sidebar: Premium / Roblox Plus |
| `navMenu` | Top bar: the menu (three lines) button |
| `topRobux` | Top bar: Robux |
| `topNotifications` | Top bar: notifications bell |
| `topSettings` | Top bar: settings gear |
| `topSearch` | Top bar: search magnifier |
| `robux` | Robux sign next to prices |
| `like` | Thumbs up (ratings) |
| `dislike` | Thumbs down |
| `favorite` | Favourite star |
| `players` | Players / playing count |
| `play` | Play triangle |
| `close` | Close (X) |
| `more` | More (three dots) |

The sidebar and the top-bar Robux, notifications and settings icons only exist when you are logged in.

## Sizes (`sizes`) and fonts (`fonts`)

Sizes are plain numbers (pixels), for example `"radius": 0` for square corners.
Fonts are a normal CSS font list: `"Trebuchet MS, Verdana, sans-serif"`. Only names, commas, spaces, dashes and quotes are allowed.

## Extra CSS (`css`)

For anything the tokens can't do. The user must tick **"Also apply this pack's extra CSS"** when importing; without it the CSS is ignored.
Start selectors with `body.rbx-body` so they win over Roblox's own rules, e.g. `body.rbx-body .game-card-name { font-weight: 700 }`.
You may read ROXTRA's colour variables (`var(--rx-text)`) but not target ROXTRA's panels, dialogs or modals.
ROXTRA wraps the css in `@scope (html) to (dialogs, modals, ROXTRA panels) { ... }`, so no rule reaches inside a dialog, a modal or a ROXTRA panel, and `html`/`:root` rules do not apply (start at `body`). Braces must balance.

## Safety: what gets removed

Theme packs are shared between people, so ROXTRA treats every pack as untrusted and checks it before anything is used. Nothing in a pack is ever downloaded by ROXTRA itself, and a pack can't run code.

- **Size**: the whole pack max 1 MB; each `data:` image max 300,000 characters (about 225 KB as a file); each SVG max 16 KB; `css` max 64 KB; names and descriptions are cut to length and stripped of `< > \` and control characters.
- **Colours**: only the formats listed above; anything else (names, `var()`, `url()`, `;`, `}`) is dropped.
- **Images**: only raster `data:image/png|jpeg|webp|gif;base64` or `https` addresses whose host ends in `.rbxcdn.com` (no user names, ports, quotes, brackets or spaces). SVG files can't be used as images (use icon slots).
- **SVG icons**: read with the browser's XML parser and rebuilt from an allow-list of shapes (`svg`, `g`, `path`, `circle`, `ellipse`, `rect`, `line`, `polyline`, `polygon`, `defs`, gradients, `stop`, `clipPath`, `mask`, `symbol`, `use`, `title`, `desc`). Removed: `<script>`, `<style>`, `<foreignObject>`, `<image>`, `<a>`, animations (`animate`, `set`), any HTML, every `on...` attribute, `style` attributes, links to anything outside the icon (`href` other than `#id`, `url()` other than `url(#id)`), `javascript:` and `data:` values. Files with a `<!DOCTYPE>`/entities or a stylesheet instruction are refused. A `<use>` may only point at an element that holds no `<use>` itself (at most 32 per icon); icons deeper than 32 levels or with more than 1000 elements are refused. The icon is then used only as a CSS image, where browsers never run scripts.
- **CSS**: refused (the whole `css` field is removed, with a message) if it contains `@import`, `url(...)` to anything except `data:image/png|jpeg|webp|gif` or `https://*.rbxcdn.com`, `image-set()`, `image()`, `cross-fade()`, `element()`, `src()`, `expression(`, `-moz-binding`, `behavior:`, `javascript:` / `vbscript:`, `@scope`, unbalanced `{ }`, anything aimed at ROXTRA's own panels (`rx-`, `rxs-`, `roxtra`), or at dialogs and confirm buttons (`dialog`, `modal`, `confirm`, `popup`, `purchase`, `prompt`, `[role...]`, `[aria-...]`). Escapes such as `\75 rl(` are decoded before checking, after turning CR LF, CR and form feeds into newlines exactly as the browser does. Even when it passes, the user has to allow it.
- **Unknown names** are ignored with a message.

ROXTRA also checks the readability pairs and shows a warning (not a block) for any pair under 4.5:1.

## Install a pack

1. Open ROXTRA's settings: the Roblox **gear** menu (top right) > **ROXTRA settings**, or the ROXTRA toolbar button > settings.
2. Open the **Appearance** group. **Theme packs** is at the top.
3. Click **Import file** and pick the `.json` file, or **Paste JSON**, paste, and click **Check this pack**.
4. Look at the preview and the notes. If the pack has extra CSS, tick the box only if you trust who made it.
5. Click **Apply**. Open Roblox pages change at once.

To go back to Roblox's look, click **Remove** next to the active pack (reload Roblox tabs if the pack had switched you to light or dark).
**Export current look** saves the active pack together with your Appearance settings (accent colour, font, corners, page width, AMOLED, custom CSS that passes the checks) as a pack you can share.
Built-in packs: Classic 2012, Midnight Red, Paper and Terminal.

Your own Appearance settings still apply on top of a pack: AMOLED black and custom CSS with `!important` win over it. Turn them off if they clash.

## Complete worked example

A "both" pack: green forest colours in light mode, a dark forest at night, a small banner, two line icons and one line of extra CSS.

<!-- example-start -->
```json
{
  "roxtraTheme": 1,
  "name": "Forest Cabin",
  "author": "Example",
  "version": "1.0",
  "description": "Moss and bark by day, a dark pine forest at night.",
  "mode": "both",
  "colors": {
    "background": "#f3f1ea", "surface": "#fbfaf6", "surfaceRaised": "#ffffff", "surfaceInset": "#e8e5da",
    "text": "#3b4036", "textStrong": "#1d2119", "textMuted": "#596151", "link": "#2f6b3a",
    "accent": "#2f6b3a", "accentText": "#ffffff", "button": "rgba(40,60,30,.10)", "buttonText": "#1d2119",
    "input": "#ffffff", "inputText": "#1d2119", "inputBorder": "rgba(40,60,30,.30)",
    "border": "rgba(40,60,30,.14)", "borderStrong": "rgba(40,60,30,.26)", "hover": "rgba(40,60,30,.06)", "press": "rgba(40,60,30,.10)",
    "topBar": "#2f3b2a", "topBarText": "#f3f1ea", "sidebar": "#e8e5da", "sidebarText": "#1d2119",
    "card": "#fbfaf6", "modal": "#fbfaf6", "scrollbar": "#a5ad97", "scrollbarTrack": "#f3f1ea",
    "success": "#2f6b3a", "warning": "#8a5a00", "danger": "#a8231b",
    "selection": "#cfe0c3", "selectionText": "#1d2119", "focus": "#2f6b3a", "iconColor": "#2f6b3a"
  },
  "darkColors": {
    "background": "#121510", "surface": "#191d16", "surfaceRaised": "#20251c", "surfaceInset": "#252b21",
    "text": "#d3d8cc", "textStrong": "#f0f3ea", "textMuted": "#a9b19f", "link": "#9fd18b",
    "accent": "#9fd18b", "accentText": "#10140d", "button": "rgba(220,240,200,.10)", "buttonText": "#f0f3ea",
    "input": "#191d16", "inputText": "#f0f3ea", "inputBorder": "rgba(220,240,200,.20)",
    "border": "rgba(220,240,200,.12)", "borderStrong": "rgba(220,240,200,.22)", "hover": "rgba(220,240,200,.06)", "press": "rgba(220,240,200,.10)",
    "topBar": "#0d100b", "topBarText": "#f0f3ea", "sidebar": "#0d100b", "sidebarText": "#e3e8dc",
    "card": "#191d16", "modal": "#20251c", "scrollbar": "#3d4a35", "scrollbarTrack": "#121510",
    "success": "#7fd08a", "warning": "#e5a823", "danger": "#ff8a80",
    "selection": "#3d5a30", "selectionText": "#f0f3ea", "focus": "#9fd18b", "iconColor": "#9fd18b"
  },
  "sizes": { "radius": 10, "radiusSmall": 6, "pageWidth": 1200 },
  "fonts": { "body": "\"Trebuchet MS\", Verdana, sans-serif", "heading": "Georgia, \"Times New Roman\", serif" },
  "images": {
    "profileBanner": { "url": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "fit": "stretch", "height": 120 }
  },
  "icons": {
    "navHome": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\"><path d=\"M12 3 3 11h3v9h5v-6h2v6h5v-9h3z\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linejoin=\"round\"/></svg>",
    "favorite": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\"><path d=\"M12 2 4 14h5l-2 8 9-13h-5l3-7z\" fill=\"currentColor\"/></svg>"
  },
  "css": "body.rbx-body .game-card-name { font-weight: 700 }"
}
```
<!-- example-end -->

The banner here is a 1x1 green pixel stretched into a bar, just to show the format; use a real 1200x200 picture.
