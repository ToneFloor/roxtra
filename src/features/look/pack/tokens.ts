// The words of a theme pack: every colour, size, font, picture and icon it can set, and what each one changes on Roblox.
// A public contract: docs/THEMING.md and docs/theme-pack.schema.json name them, and packs people saved use them. A test compares all three.
// Roblox's defaults (light, dark) were measured 2026-12-17.

/** No prototype, so a pack key like "constructor" is simply unknown. */
const dict = <T,>(o: Record<string, T>): Record<string, T> => Object.assign(Object.create(null) as Record<string, T>, o);
export const has = (o: object, k: string): boolean => Object.hasOwn(o, k);
export type Token = { readonly desc: string; readonly light: string; readonly dark: string; readonly vars: readonly string[]; /** `&` is the page's body, `$` the colour. */ readonly rules?: readonly (readonly [selector: string, css: string])[] };
const BTN_PRI = `:is([class*="btn-primary-"],[class*="btn-cta-"],[class*="btn-growth-"])`;
const BTN_CTL = `:is([class*="btn-control-"],[class*="btn-secondary-"])`;
const INPUTS = `:is(input.form-control,.input-field,textarea.form-control,select.form-control,.rbx-select,input[type="text"],input[type="search"],textarea)`;
const NAV = `:is(#navigation,.rbx-left-col,#left-navigation-container .left-nav)`;
const HEADER = `:is(#header.rbx-header,.rbx-header)`;
const CARDS = `:is(.game-card-container,.catalog-item-container,.item-card-container,.sdui-game-tile,.profile-item-card)`;

export const COLOR_TOKENS: Record<string, Token> = dict({
  background: { desc: "Page background behind everything.", light: "#ffffff", dark: "#121215", vars: ["--color-surface-0", "--rx-surface-0"], rules: [["&", "background-color:$!important"]] },
  surface: { desc: "Panels and boxes that sit on the page (settings sections, popovers, ROXTRA panels).", light: "#f7f7f8", dark: "#191a1f", vars: ["--color-surface-100", "--rx-surface-1"] },
  surfaceRaised: { desc: "Menus and dropdowns that float above other things.", light: "#ffffff", dark: "#202227", vars: ["--color-surface-200", "--rx-surface-2"], rules: [["& :is(.dropdown-menu,.popover-content,.rbx-popover-content)", "background-color:$!important"]] },
  surfaceInset: { desc: "Sunken areas: tab strips, wells, the old left column.", light: "#f7f7f8", dark: "#272930", vars: ["--color-surface-300", "--rx-surface-3"] },
  text: { desc: "Normal body text (descriptions, paragraphs).", light: "#494d5a", dark: "#d5d7dd", vars: ["--color-content-default", "--rx-text"] },
  textStrong: { desc: "Headings, names and the default page text colour.", light: "#202227", dark: "#f7f7f8", vars: ["--color-content-emphasis", "--color-system-contrast", "--rx-text-strong"], rules: [["&", "color:$"]] },
  textMuted: { desc: "Secondary text: dates, counts, labels, placeholders.", light: "#6a6f81", dark: "#bcbec8", vars: ["--color-content-muted", "--color-system-neutral", "--rx-text-muted"], rules: [["& :is(.text-secondary,.text-label)", "color:$!important"]] },
  link: { desc: "Text links (creator names, 'See All' links).", light: "#1446ff", dark: "#528bff", vars: ["--color-content-link", "--rx-link"], rules: [["& a.text-link", "color:$!important"]] },
  accent: { desc: "Highlight colour: primary buttons (Buy, Play), selected tabs, switches, checkboxes.", light: "#335fff", dark: "#335fff",
    vars: ["--color-action-emphasis-background", "--color-system-emphasis", "--color-selection-start", "--color-selection-end", "--rx-accent"],
    rules: [["&", "accent-color:$;--color-action-soft-emphasis-background:color-mix(in srgb,$ 30%,transparent)"], [`& ${BTN_PRI}`, "background-color:$!important;border-color:$!important"]] },
  accentText: { desc: "Text and icons on top of the accent colour.", light: "#f7f7f8", dark: "#f7f7f8", vars: ["--color-action-emphasis-foreground", "--rx-accent-on"], rules: [[`& ${BTN_PRI}`, "color:$!important"]] },
  button: { desc: "Normal (grey) buttons: Follow, Notify, the carousel arrows.", light: "rgba(27,37,75,.12)", dark: "rgba(208,217,251,.12)", vars: ["--color-action-standard-background"], rules: [["& [class*=\"btn-control-\"]", "background-color:$!important"]] },
  buttonText: { desc: "Text on normal and outlined buttons.", light: "#202227", dark: "#f7f7f8", vars: ["--color-action-standard-foreground"], rules: [[`& ${BTN_CTL}`, "color:$!important"]] },
  input: { desc: "Text boxes, search boxes and drop-down selects.", light: "rgba(27,37,75,.08)", dark: "rgba(208,217,251,.08)", vars: [], rules: [[`& ${INPUTS}`, "background-color:$!important"]] },
  inputText: { desc: "Text typed into inputs (placeholders use textMuted).", light: "#202227", dark: "#f7f7f8", vars: [], rules: [[`& ${INPUTS}`, "color:$!important"]] },
  inputBorder: { desc: "Outline of inputs.", light: "rgba(27,37,75,.12)", dark: "rgba(208,217,251,.12)", vars: [], rules: [[`& ${INPUTS}`, "border-color:$!important"]] },
  border: { desc: "Dividers and card outlines.", light: "rgba(27,37,75,.12)", dark: "rgba(208,217,251,.12)", vars: ["--color-stroke-default", "--color-stroke-muted", "--rx-line"] },
  borderStrong: { desc: "Stronger outlines (focused fields, selected cards).", light: "rgba(27,37,75,.16)", dark: "rgba(208,217,251,.16)", vars: ["--color-stroke-emphasis", "--rx-line-strong"] },
  hover: { desc: "Tint laid over things under the mouse.", light: "rgba(27,37,75,.08)", dark: "rgba(208,217,251,.08)", vars: ["--color-state-hover", "--rx-hover"] },
  press: { desc: "Tint while a button is pressed.", light: "rgba(27,37,75,.12)", dark: "rgba(208,217,251,.12)", vars: ["--color-state-press", "--rx-press"] },
  topBar: { desc: "The top navigation bar.", light: "#f7f7f8", dark: "#191a1f", vars: ["--color-common-navigation-bar"], rules: [[`& ${HEADER}`, "background-color:$!important"]] },
  topBarText: { desc: "Links, text and icons in the top bar.", light: "#202227", dark: "#f7f7f8", vars: [], rules: [[`& ${HEADER} :is(a,button,.nav-menu-title,.text-header,.font-header-2):not([class*="btn-"]):not([class*="bg-"])`, "color:$!important"]] },
  sidebar: { desc: "The left sidebar (logged in).", light: "#f7f7f8", dark: "#272930", vars: [], rules: [[`& ${NAV}`, "background-color:$!important"]] },
  sidebarText: { desc: "Links and icons in the left sidebar.", light: "#202227", dark: "#f7f7f8", vars: [], rules: [[`& ${NAV} :is(a,span,.font-header-2):not([class*="btn-"]):not([class*="bg-"])`, "color:$!important"]] },
  card: { desc: "Background of game, item and profile tiles (Roblox: none). Give it a colour to box the tiles.", light: "transparent", dark: "transparent", vars: [], rules: [[`& ${CARDS}`, "background-color:$!important;border-radius:var(--rxt-radius,8px)"]] },
  modal: { desc: "Pop-up dialog boxes.", light: "#f7f7f8", dark: "#272930", vars: ["--color-inline-challenge-content-background"], rules: [["& .modal-content", "background-color:$!important"]] },
  scrollbar: { desc: "Scrollbar handle.", light: "(browser)", dark: "(browser)", vars: [] },
  scrollbarTrack: { desc: "Scrollbar track behind the handle.", light: "(browser)", dark: "(browser)", vars: [] },
  success: { desc: "Good news: gains, 'online', success messages.", light: "#39c582", dark: "#39c582", vars: ["--color-system-success", "--rx-pos"] },
  warning: { desc: "Warnings.", light: "#f2ba2a", dark: "#f2ba2a", vars: ["--color-system-warning", "--rx-warn"] },
  danger: { desc: "Errors, losses, destructive buttons.", light: "#d91c15", dark: "#f04433", vars: ["--color-system-alert", "--color-action-alert-foreground", "--rx-neg"] },
  selection: { desc: "Background of selected (highlighted) text.", light: "(browser)", dark: "(browser)", vars: [], rules: [["& ::selection", "background-color:$"]] },
  selectionText: { desc: "Selected text colour.", light: "(browser)", dark: "(browser)", vars: [], rules: [["& ::selection", "color:$"]] },
  focus: { desc: "Keyboard focus ring.", light: "(browser)", dark: "(browser)", vars: [], rules: [["& :focus-visible", "outline-color:$!important"]] },
  iconColor: { desc: "Colour of one-colour (mono) icons you replace with icon slots.", light: "(text colour)", dark: "(text colour)", vars: ["--rxt-icon"] },
});

/** Size tokens: number of pixels. */
export const SIZE_TOKENS: Record<string, { desc: string; min: number; max: number; def: string }> = dict({
  radius: { desc: "Corner roundness of cards, buttons, inputs, thumbnails and dialogs.", min: 0, max: 32, def: "8 to 12" },
  radiusSmall: { desc: "Corner roundness of small things (chips, tags, small buttons).", min: 0, max: 16, def: "4" },
  pageWidth: { desc: "Maximum width of the main content column.", min: 900, max: 1800, def: "1040" },
});
/** Font tokens: a CSS font-family list of fonts already installed on the computer (no downloads). */
export const FONT_TOKENS: Record<string, { desc: string; def: string }> = dict({
  body: { desc: "All text on Roblox pages.", def: "\"Builder Sans\", \"Helvetica Neue\", Helvetica, Arial, sans-serif" },
  heading: { desc: "Headings and titles only (applied after body).", def: "same as body" },
});

type Slot = { desc: string; size: string; sel: string; kind: "background" | "banner" | "replace" };
export const IMAGE_SLOTS: Record<string, Slot> = dict({
  pageBackground: { desc: "Picture behind the whole page. Use dim so text stays readable.", size: "1920x1080 or larger, JPEG/WebP (or a small tile with fit: tile)", sel: "&", kind: "background" },
  topBarBackground: { desc: "Picture inside the top bar.", size: "1920x80, JPEG/WebP/PNG", sel: `& ${HEADER}`, kind: "background" },
  sidebarBackground: { desc: "Picture inside the left sidebar (logged in).", size: "240x1080, JPEG/WebP/PNG", sel: `& ${NAV}`, kind: "background" },
  homeBanner: { desc: "Banner shown at the top of the Home page (logged in).", size: "1200x200, JPEG/WebP", sel: "& #HomeContainer::before", kind: "banner" },
  profileBanner: { desc: "Banner shown at the top of every profile page.", size: "1200x200, JPEG/WebP", sel: "& .user-profile-header::before", kind: "banner" },
  loadingSpinner: { desc: "Replaces Roblox's loading spinner (animated GIF works).", size: "48x48 GIF/PNG/WebP with transparent background", sel: "& .spinner", kind: "replace" },
  logo: { desc: "Replaces the Roblox logo in the top bar.", size: "about 4:1 for the wide logo (e.g. 320x64) PNG/WebP with transparency", sel: `& ${HEADER} :is(.icon-logo,.icon-logo-r)`, kind: "replace" },
});

const navIcon = (cls: string, ...hrefs: string[]) => [`.${cls}`, ...hrefs.map((h) => `${NAV} a[href*="${h}"] :is(.icon,[class*="icon-"])`)].join(",");
export const ICON_SLOTS: Record<string, { desc: string; sel: string }> = dict({
  navHome: { desc: "Sidebar: Home", sel: navIcon("icon-nav-home", "/home") },
  navProfile: { desc: "Sidebar: Profile", sel: navIcon("icon-nav-profile", "/users/profile") },
  navMessages: { desc: "Sidebar: Messages", sel: navIcon("icon-nav-message", "/my/messages") },
  navFriends: { desc: "Sidebar: Friends", sel: navIcon("icon-nav-friends", "/users/friends") },
  navAvatar: { desc: "Sidebar: Avatar", sel: navIcon("icon-nav-charactercustomizer", "/my/avatar") },
  navInventory: { desc: "Sidebar: Inventory", sel: navIcon("icon-nav-inventory", "/inventory") },
  navTrade: { desc: "Sidebar: Trade", sel: navIcon("icon-nav-trade", "/trades") },
  navCommunities: { desc: "Sidebar: Communities (groups)", sel: navIcon("icon-nav-group", "/communities", "/groups") },
  navBlog: { desc: "Sidebar: Blog", sel: navIcon("icon-nav-blog", "blog.roblox.com") },
  navShop: { desc: "Sidebar: Official Store / Shop", sel: navIcon("icon-nav-shop", "/shop") },
  navGiftCards: { desc: "Sidebar: Gift Cards", sel: navIcon("icon-nav-giftcards", "/giftcards") },
  navPremium: { desc: "Sidebar: Premium / Roblox Plus", sel: `${NAV} a[href*="/plus"] :is(.icon,[class*="icon-"]),${NAV} a[href*="/premium"] :is(.icon,[class*="icon-"])` },
  navMenu: { desc: "Top bar: the menu (three lines) button", sel: ".icon-nav-menu" },
  topRobux: { desc: "Top bar: Robux", sel: ".icon-nav-robux,#navbar-robux :is(.icon,[class*=\"icon-\"])" },
  topNotifications: { desc: "Top bar: notifications bell", sel: ".icon-nav-notification-stream,#navbar-stream :is(.icon,[class*=\"icon-\"])" },
  topSettings: { desc: "Top bar: settings gear", sel: ".icon-nav-settings,#navbar-settings :is(.icon,[class*=\"icon-\"])" },
  topSearch: { desc: "Top bar: search magnifier", sel: ".icon-nav-search-white,#header .icon-regular-magnifying-glass,.icon-search" },
  robux: { desc: "Robux sign next to prices", sel: ".icon-robux-16x16,.icon-robux-gray-16x16,.icon-robux-28x28,.icon-robux-gold-16x16,.icon-filled-robux,.icon-regular-robux" },
  like: { desc: "Thumbs up (ratings)", sel: ".icon-like,.icon-like-gray-16x16,.icon-votes-gray,.icon-filled-thumb-up,.icon-regular-thumb-up" },
  dislike: { desc: "Thumbs down", sel: ".icon-dislike,.icon-dislike-gray-16x16,.icon-filled-thumb-down,.icon-regular-thumb-down" },
  favorite: { desc: "Favourite star", sel: ".icon-favorite,.icon-regular-star,.icon-filled-star" },
  players: { desc: "Players / playing count", sel: ".icon-playing-counts-gray,.icon-filled-person-play" },
  play: { desc: "Play triangle", sel: ".icon-common-play,.icon-filled-play-large,.icon-regular-play-large" },
  close: { desc: "Close (X)", sel: ".icon-close,.icon-close-16x16,.icon-close-gray-16x16,.icon-close-white,.icon-filled-x,.icon-regular-x" },
  more: { desc: "More (three dots)", sel: ".icon-more,.icon-filled-three-dots-horizontal,.icon-regular-three-dots-horizontal" },
});

