// ROXTRA theme packs: one JSON document that re-colours the whole Roblox site (format: docs/THEMING.md, schema:
// docs/theme-pack.schema.json). Packs are UNTRUSTED (people share them), so everything passes through validatePack():
// colours, sizes and fonts are checked against strict patterns, images must be raster data: URLs or https://*.rbxcdn.com,
// SVG icons are rebuilt from an allow-list (DOMParser), and the free-form CSS is rejected on @import, foreign url(), etc.
// compilePack() turns a clean pack into ONE CSS string. Only the settings UI (options page, lazy settings tab) imports this
// module; the content script just injects the stored string (content/global.ts), so the always-on bundles stay small.
// Selectors and variable names it relies on were checked on the live site: docs/port/specs/live-selectors.md.

export const PACK_FORMAT = 1;
/** Storage: the compiled CSS read at document_start by content/global.ts, and the clean pack the settings UI shows/exports. */
export const PACK_CSS_KEY = "roxtra.themeCss";
export const PACK_KEY = "roxtra.themePack";

/** Size caps (characters of the JSON/strings, which is bytes for the ASCII these fields allow). */
export const LIMITS = { pack: 1_000_000, dataImage: 300_000, svg: 16_000, css: 64_000, name: 60, author: 60, description: 300, version: 20 } as const;

export type Mode = "light" | "dark" | "both";
export type ImageFit = "cover" | "contain" | "tile" | "stretch";
export type ImageSlotValue = { url: string; fit?: ImageFit; position?: string; dim?: number; height?: number };
export type IconValue = { url: string; mono: boolean };
export type Palette = Record<string, string>;
export type ThemePack = {
  roxtraTheme: 1; name: string; author: string; version: string; description?: string; mode: Mode;
  colors: Palette; darkColors?: Palette;
  sizes: Record<string, number>; fonts: Record<string, string>;
  images: Record<string, ImageSlotValue>; icons: Record<string, IconValue>; css?: string;
};
export type CheckResult = { pack: ThemePack | null; errors: string[]; warnings: string[] };

// ───────── the vocabulary (every name here is documented in docs/THEMING.md; a unit test checks that) ─────────
/** Token maps have no prototype, so a pack key like "constructor" or "__proto__" is simply unknown (security report 2026-12-19). */
const dict = <T,>(o: Record<string, T>): Record<string, T> => Object.assign(Object.create(null) as Record<string, T>, o);
const has = (o: object, k: string): boolean => Object.hasOwn(o, k);
type Tok = { desc: string; light: string; dark: string; vars: string[]; rules?: [sel: string, decl: string][] };
const BTN_PRI = `:is([class*="btn-primary-"],[class*="btn-cta-"],[class*="btn-growth-"])`;
const BTN_CTL = `:is([class*="btn-control-"],[class*="btn-secondary-"])`;
const INPUTS = `:is(input.form-control,.input-field,textarea.form-control,select.form-control,.rbx-select,input[type="text"],input[type="search"],textarea)`;
const NAV = `:is(#navigation,.rbx-left-col,#left-navigation-container .left-nav)`;
const HEADER = `:is(#header.rbx-header,.rbx-header)`;
const CARDS = `:is(.game-card-container,.catalog-item-container,.item-card-container,.sdui-game-tile,.profile-item-card)`;

/** Colour tokens. `&` = the body selector of the active mode, `$` = the value. Roblox defaults (light / dark) measured 2026-12-17. */
export const COLOR_TOKENS: Record<string, Tok> = dict({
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

const KEYS = ["roxtraTheme", "name", "author", "version", "description", "mode", "colors", "darkColors", "sizes", "fonts", "images", "icons", "css"];

// ───────── value checks ─────────
const NUM = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)`;
const PCT = `${NUM}%?`;
const FN_RGB = new RegExp(String.raw`^rgba?\(\s*${PCT}\s*(?:,\s*${PCT}\s*,\s*${PCT}\s*(?:,\s*${PCT}\s*)?|\s+${PCT}\s+${PCT}\s*(?:/\s*${PCT}\s*)?)\)$`, "i");
const FN_HSL = new RegExp(String.raw`^hsla?\(\s*${NUM}(?:deg)?\s*(?:,\s*${PCT}\s*,\s*${PCT}\s*(?:,\s*${PCT}\s*)?|\s+${PCT}\s+${PCT}\s*(?:/\s*${PCT}\s*)?)\)$`, "i");
/** A colour as CSS: #rgb, #rgba, #rrggbb, #rrggbbaa, rgb()/rgba(), hsl()/hsla() with plain numbers, or `transparent`. Null otherwise. */
export function cleanColor(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  if (s.length > 64) return null;
  if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s) || s === "transparent" || FN_RGB.test(s) || FN_HSL.test(s)) return s;
  return null;
}

/** [r,g,b,a] (0-255, a 0-1) for a cleanColor() value; null for anything else. */
export function parseColor(c: string): [number, number, number, number] | null {
  const s = cleanColor(c);
  if (!s) return null;
  if (s === "transparent") return [0, 0, 0, 0];
  if (s[0] === "#") {
    let h = s.slice(1);
    if (h.length <= 4) h = [...h].map((x) => x + x).join("");
    const n = [0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2) || "ff", 16));
    return [n[0], n[1], n[2], n[3] / 255];
  }
  const parts = s.slice(s.indexOf("(") + 1, -1).split(/[\s,/]+/).filter(Boolean);
  const num = (x: string, scale: number) => (x.endsWith("%") ? (parseFloat(x) / 100) * scale : parseFloat(x));
  const a = parts[3] != null ? Math.min(1, Math.max(0, num(parts[3], 1))) : 1;
  if (s.startsWith("rgb")) return [num(parts[0], 255), num(parts[1], 255), num(parts[2], 255), a].map((x, i) => (i < 3 ? Math.min(255, Math.max(0, x)) : x)) as [number, number, number, number];
  const hh = (((parseFloat(parts[0]) % 360) + 360) % 360) / 360, sat = Math.min(1, num(parts[1], 1)), lig = Math.min(1, num(parts[2], 1));
  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat, p = 2 * lig - q;
  const ch = (t: number) => { t = (t + 1) % 1; return 255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p); };
  return [ch(hh + 1 / 3), ch(hh), ch(hh - 1 / 3), a];
}
const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
/** Lay a colour with alpha over an opaque one. */
const over = (fg: number[], bg: number[]) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]));
/** WCAG 2.x contrast of fg over bg (bg itself laid over `base`, the page). Null when a colour does not parse. */
export function contrast(fg: string, bg: string, base = "#ffffff"): number | null {
  const f = parseColor(fg), b = parseColor(bg), p = parseColor(base);
  if (!f || !b || !p) return null;
  const pb = over([...p.slice(0, 3), 1], [255, 255, 255]);
  const bb = over(b, pb), fb = over(f, bb);
  const x = lum(fb), y = lum(bb);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Plain text for names and labels: no control characters, no markup brackets, trimmed and capped. */
const plain = (v: unknown, max: number): string => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>`\\]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "";

const RASTER = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
/** An image address a pack may use: a raster data: URL (size-capped) or https on a *.rbxcdn.com host. Returned in a form safe inside url("..."). */
export function cleanImageUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (s.startsWith("data:")) return s.length <= LIMITS.dataImage && RASTER.test(s) ? s : null;
  if (!/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9\-._~/%?=&+]*$/i.test(s)) return null; // no quotes, parens, spaces, backslashes, @, :port
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  if (!u.hostname.endsWith(".rbxcdn.com")) return null;
  return u.href.length <= 2000 && !/["'()\\\s]/.test(u.href) ? u.href : null;
}

// ───────── SVG icons: rebuilt from an allow-list ─────────
const SVG_NS = "http://www.w3.org/2000/svg";
const SVG_TAGS = new Set(["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "lineargradient", "radialgradient", "stop", "clippath", "mask", "title", "desc", "symbol", "use"]);
const SVG_ATTRS = new Set(["viewbox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "d", "points", "fill", "fill-rule", "fill-opacity", "clip-rule", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "stroke-opacity", "opacity", "transform", "id", "offset", "stop-color", "stop-opacity", "gradientunits", "gradienttransform", "spreadmethod", "fx", "fy", "fr", "clip-path", "mask", "maskunits", "maskcontentunits", "clippathunits", "preserveaspectratio", "xmlns", "href", "xlink:href", "xmlns:xlink", "vector-effect", "shape-rendering", "color", "display", "visibility", "patternunits"]);
/** Attribute values: url() only to an in-document #id, never a scheme or an escape. */
const badValue = (name: string, v: string) => {
  const s = v.toLowerCase().replace(/[\s\u0000-\u001f]+/g, "");
  if (/javascript:|vbscript:|data:|expression\(|@import|\\/.test(s)) return true;
  if (name === "href" || name === "xlink:href") return !/^#[\w-]+$/.test(v.trim());
  for (const m of s.matchAll(/url\(([^)]*)\)/g)) if (!/^['"]?#[\w-]+['"]?$/.test(m[1])) return true;
  return false;
};
/** Caps against <use> expansion and tree bombs (security report 2026-12-19). Real icons are a few dozen elements, 3-5 deep. */
const SVG_MAX_NODES = 1000, SVG_MAX_DEPTH = 32, SVG_MAX_USES = 32;
/**
 * <use> may only reference an element that holds no <use> itself (and is not one), so every reference expands at most
 * one level: no chains, no self/ancestor loops, no exponential fan-out. Uses past SVG_MAX_USES and uses of a missing id go.
 */
function limitUses(root: Element) {
  const ids = new Map<string, Element>();
  for (const e of [root, ...Array.from(root.getElementsByTagName("*"))]) { const id = e.getAttribute("id"); if (id && !ids.has(id)) ids.set(id, e); }
  const uses = Array.from(root.getElementsByTagNameNS(SVG_NS, "use"));
  const drop = uses.filter((u) => {
    const ref = (u.getAttribute("href") ?? u.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? "").trim();
    const t = ref.startsWith("#") ? ids.get(ref.slice(1)) : undefined;
    return !t || t.localName === "use" || t.getElementsByTagNameNS(SVG_NS, "use").length > 0;
  });
  const keep = uses.filter((u) => !drop.includes(u));
  for (const u of [...drop, ...keep.slice(SVG_MAX_USES)]) u.remove();
}
/**
 * Sanitize an SVG icon (string). Parsed with DOMParser as image/svg+xml, then COPIED element by element into a fresh
 * document from an allow-list: <script>, <style>, <foreignObject>, <image>, <a>, animation elements, every on* attribute,
 * external href/url() references and javascript:/data: values are dropped. Returns a data:image/svg+xml URL, or null.
 */
export function sanitizeSvg(src: unknown, parser?: DOMParser): string | null {
  if (typeof src !== "string" || !src.trim() || src.length > LIMITS.svg) return null;
  if (/<!doctype|<!entity|<\?xml-stylesheet/i.test(src)) return null; // no DTDs (entity expansion), no stylesheet PIs
  const P = parser ?? (typeof DOMParser !== "undefined" ? new DOMParser() : null);
  if (!P) return null;
  const doc = P.parseFromString(src.trim(), "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.namespaceURI !== SVG_NS || root.localName !== "svg" || doc.getElementsByTagName("parsererror").length) return null;
  const out = document.implementation.createDocument(SVG_NS, "svg", null);
  let count = 0, tooBig = false;
  const copy = (from: Element, to: Element, depth = 0) => {
    if (depth > SVG_MAX_DEPTH || ++count > SVG_MAX_NODES) { tooBig = true; return; }
    for (const a of Array.from(from.attributes)) {
      const n = a.name.toLowerCase();
      if (n.startsWith("on") || !SVG_ATTRS.has(n) || n === "xmlns" || n === "xmlns:xlink" || badValue(n, a.value)) continue;
      if (n === "xlink:href") to.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", a.value);
      else to.setAttribute(a.name, a.value);
    }
    for (const c of Array.from(from.childNodes)) {
      if (c.nodeType === 3) { if (from.localName === "title" || from.localName === "desc") to.appendChild(out.createTextNode(c.nodeValue ?? "")); continue; }
      if (c.nodeType !== 1) continue; // comments, CDATA, processing instructions: dropped
      const e = c as Element;
      if (e.namespaceURI !== SVG_NS || !SVG_TAGS.has(e.localName.toLowerCase())) continue; // script, style, foreignObject, image, a, animate, set, ...
      const n = out.createElementNS(SVG_NS, e.localName);
      to.appendChild(n);
      copy(e, n, depth + 1);
      if (tooBig) return;
    }
  };
  copy(root, out.documentElement);
  if (tooBig) return null; // deep or huge trees: refused, not trimmed
  limitUses(out.documentElement);
  if (!out.documentElement.hasAttribute("viewBox") && !out.documentElement.hasAttribute("viewbox")) {
    const w = parseFloat(out.documentElement.getAttribute("width") ?? "24") || 24, h = parseFloat(out.documentElement.getAttribute("height") ?? "24") || 24;
    out.documentElement.setAttribute("viewBox", `0 0 ${w} ${h}`);
  }
  const xml = new XMLSerializer().serializeToString(out.documentElement);
  const bytes = new TextEncoder().encode(xml);
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
  return "data:image/svg+xml;base64," + btoa(bin);
}

// ───────── free-form CSS ─────────
/** CSS input preprocessing (css-syntax-3 §3.3): CR LF, CR and FF become LF, NUL becomes U+FFFD. Browsers do this before tokenizing. */
export const preprocessCss = (css: string): string => css.replace(/\r\n?|\f/g, "\n").replace(/\u0000/g, "\ufffd");
/** Undo CSS escapes (\75 rl( -> url(), so the checks below see what the browser will see. With `stripComments`, comments go too. */
export function decodeCss(css: string, stripComments = false): string {
  const pre = preprocessCss(css); // without this, "\75<CR><LF>rl(" decodes to "u\nrl(" here but to "url(" in the browser (report H1)
  return (stripComments ? pre.replace(/\/\*[\s\S]*?(\*\/|$)/g, " ") : pre).replace(/\\([0-9a-f]{1,6})[ \t\n]?|\\([\s\S])/gi, (_, hex, ch) => {
    if (hex) { const cp = parseInt(hex, 16); return cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff) ? String.fromCodePoint(cp) : "\ufffd"; }
    return ch === "\n" ? "" : ch;
  });
}
/**
 * True when every `{` `}` outside strings, comments and escapes pairs up and never closes more than it opened, so the css
 * cannot end the @scope block compilePack wraps it in. Tokenizes like the browser (a newline ends an unclosed string).
 */
export function bracesBalanced(css: string): boolean {
  const s = preprocessCss(css);
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") { if (s[i + 1] !== "\n") i++; continue; }
    if (c === "/" && s[i + 1] === "*") { const end = s.indexOf("*/", i + 2); if (end < 0) break; i = end + 1; continue; }
    if (c === "\"" || c === "'") {
      for (i++; i < s.length && s[i] !== c && s[i] !== "\n"; i++) if (s[i] === "\\") i++;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}" && --depth < 0) return false;
  }
  return depth === 0;
}
/** Elements the pack's css never reaches (the @scope limit): Roblox's and ROXTRA's dialogs, modals and panels hold the confirm buttons. */
export const PACK_CSS_LIMIT = "[role=dialog],[role=alertdialog],dialog,[aria-modal=true],.modal,.modal-dialog,.modal-content,.modal-backdrop,#simplemodal-container,.simplemodal-wrap,[id^=rx-],[class*=rx-],.rxs,[class*=rxs-],[id^=roxtra],[class*=roxtra]";
/** Problems in a pack's css string (empty = allowed). Strict on purpose: a sentence of reasons, not a fix-up. */
export function checkCss(css: string): string[] {
  const why: string[] = [];
  if (css.length > LIMITS.css) return [`css is longer than ${LIMITS.css} characters`];
  // checked twice: with comments removed, and as written (a "/*" inside a string is not a comment, so stripping alone could hide a url())
  const d = (decodeCss(css, true) + "\n" + decodeCss(css)).toLowerCase();
  const plainD = d.replace(/\s+/g, "");
  if (plainD.includes("@import")) why.push("@import is not allowed (it loads other files)");
  if (plainD.includes("@scope")) why.push("@scope is not allowed (ROXTRA scopes the pack's css itself)");
  if (plainD.includes("expression(")) why.push("expression() is not allowed");
  if (plainD.includes("-moz-binding")) why.push("-moz-binding is not allowed");
  if (/behavior:/.test(plainD)) why.push("behavior: is not allowed");
  if (/javascript:|vbscript:/.test(plainD)) why.push("javascript: and vbscript: are not allowed");
  if (/(^|[^\w-])(-webkit-)?(image-set|image|cross-fade|element|src)\(/.test(plainD)) why.push("image-set(), image(), cross-fade(), element() and src() are not allowed (use url())");
  if (/(^|[^\w-])(rxs?-|roxtra)/.test(d.replace(/rxt-/g, ""))) why.push("css may not touch ROXTRA's own panels (rx-, rxs-, roxtra): they hold the confirm buttons");
  if (/dialog|modal|confirm|popup|purchase|prompt/.test(plainD) || /\[(role|aria-)/.test(plainD))
    why.push("css may not touch dialogs, modals or confirm buttons (dialog, modal, confirm, popup, purchase, prompt, [role], [aria-*])");
  if (!bracesBalanced(css)) why.push("css has unbalanced { } braces");
  // every url(...) argument, read from the decoded text with its case kept (base64 is case-sensitive). Second guard: also
  // "u r l (" spelled out with whitespace, which is not a url() in CSS but costs nothing to refuse when its argument is bad.
  const D = decodeCss(css, true) + "\n" + decodeCss(css);
  for (const m of D.matchAll(/u\s*r\s*l\s*\(/gi)) {
    let i = m.index! + m[0].length;
    while (/\s/.test(D[i] ?? "")) i++;
    const q = D[i];
    let arg: string;
    if (q === "'" || q === "\"") { const end = D.indexOf(q, i + 1); arg = end < 0 ? D.slice(i + 1) : D.slice(i + 1, end); }
    else { const end = D.indexOf(")", i); arg = (end < 0 ? D.slice(i) : D.slice(i, end)).trim(); }
    if (!cleanImageUrl(arg)) why.push(`url(${arg.slice(0, 40)}${arg.length > 40 ? "..." : ""}) is not allowed: only data:image/png|jpeg|webp|gif or https://*.rbxcdn.com`);
  }
  return [...new Set(why)];
}
/** The pack's own css as compilePack emits it: inside @scope, so no rule matches an element in a dialog, modal or ROXTRA panel. */
export const scopePackCss = (css: string): string => `@scope (html) to (${PACK_CSS_LIMIT}) {\n${css}\n}`;

// ───────── the whole pack ─────────
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const FONT_RE = /^[A-Za-z0-9 ,"'\-]+$/;
const FITS: ImageFit[] = ["cover", "contain", "tile", "stretch"];
const POSITIONS = ["center", "top", "bottom", "left", "right", "top left", "top right", "bottom left", "bottom right"];

export type CheckOptions = { svg?: (s: string) => string | null };

/** Validate an untrusted pack (parsed JSON or a JSON string). Unknown or bad entries are dropped with a warning; errors mean nothing can be applied. */
export function validatePack(input: unknown, o: CheckOptions = {}): CheckResult {
  const errors: string[] = [], warnings: string[] = [];
  let raw = input;
  if (typeof input === "string") {
    if (input.length > LIMITS.pack) return { pack: null, errors: [`The pack is larger than ${Math.round(LIMITS.pack / 1000)} KB.`], warnings };
    try { raw = JSON.parse(input); } catch (e) { return { pack: null, errors: ["That is not valid JSON: " + String((e as Error).message).slice(0, 120)], warnings }; }
  } else {
    try { if (JSON.stringify(input).length > LIMITS.pack) return { pack: null, errors: [`The pack is larger than ${Math.round(LIMITS.pack / 1000)} KB.`], warnings }; } catch { return { pack: null, errors: ["The pack could not be read."], warnings }; }
  }
  const p = obj(raw);
  if (!p) return { pack: null, errors: ["A theme pack is a JSON object: { \"roxtraTheme\": 1, ... }."], warnings };
  if (p.roxtraTheme !== PACK_FORMAT) errors.push(`"roxtraTheme" must be ${PACK_FORMAT}.`);
  const name = plain(p.name, LIMITS.name);
  if (!name) errors.push("\"name\" is missing.");
  const mode = p.mode;
  if (mode !== "light" && mode !== "dark" && mode !== "both") errors.push("\"mode\" must be \"light\", \"dark\" or \"both\".");
  for (const k of Object.keys(p)) if (!KEYS.includes(k)) warnings.push(`Unknown field "${k}" was ignored.`);

  const palette = (v: unknown, label: string): Palette => {
    const out: Palette = {};
    const src = obj(v);
    if (v != null && !src) { warnings.push(`"${label}" must be an object.`); return out; }
    for (const [k, c] of Object.entries(src ?? {})) {
      if (!has(COLOR_TOKENS, k)) { warnings.push(`${label}.${k}: unknown colour token, ignored.`); continue; }
      const cc = cleanColor(c);
      if (!cc) { warnings.push(`${label}.${k}: "${String(c).slice(0, 30)}" is not a colour (use #rrggbb, rgb(), hsl() or transparent), ignored.`); continue; }
      out[k] = cc;
    }
    return out;
  };
  const colors = palette(p.colors, "colors");
  const darkColors = p.darkColors != null ? palette(p.darkColors, "darkColors") : undefined;
  if (darkColors && mode !== "both") warnings.push("\"darkColors\" is only used with \"mode\": \"both\"; ignored.");

  const sizes: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(p.sizes) ?? {})) {
    const t = has(SIZE_TOKENS, k) ? SIZE_TOKENS[k] : undefined, n = typeof v === "string" ? parseFloat(v) : v;
    if (!t) { warnings.push(`sizes.${k}: unknown size token, ignored.`); continue; }
    if (typeof n !== "number" || !Number.isFinite(n) || n < t.min || n > t.max) { warnings.push(`sizes.${k}: must be a number from ${t.min} to ${t.max} (pixels), ignored.`); continue; }
    sizes[k] = Math.round(n * 10) / 10;
  }
  const fonts: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(p.fonts) ?? {})) {
    if (!has(FONT_TOKENS, k)) { warnings.push(`fonts.${k}: unknown font token, ignored.`); continue; }
    if (typeof v !== "string" || !v.trim() || v.length > 200 || !FONT_RE.test(v) || /url|expression|\\/i.test(v) || v.split("\"").length % 2 === 0 || v.split("'").length % 2 === 0) { warnings.push(`fonts.${k}: only font names, commas and (paired) quotes are allowed, ignored.`); continue; }
    fonts[k] = v.trim();
  }
  const images: Record<string, ImageSlotValue> = {};
  for (const [k, v] of Object.entries(obj(p.images) ?? {})) {
    if (!has(IMAGE_SLOTS, k)) { warnings.push(`images.${k}: unknown image slot, ignored.`); continue; }
    const iv = typeof v === "string" ? { url: v } : obj(v);
    const url = cleanImageUrl(iv?.url);
    if (!iv || !url) { warnings.push(`images.${k}: the image must be a data:image/png|jpeg|webp|gif URL under ${Math.round(LIMITS.dataImage / 1000)} KB or an https://*.rbxcdn.com address; removed.`); continue; }
    const slot: ImageSlotValue = { url };
    if (iv.fit != null) { if (FITS.includes(iv.fit as ImageFit)) slot.fit = iv.fit as ImageFit; else warnings.push(`images.${k}.fit: use cover, contain, tile or stretch.`); }
    if (iv.position != null) { if (POSITIONS.includes(String(iv.position))) slot.position = String(iv.position); else warnings.push(`images.${k}.position: use ${POSITIONS.join(", ")}.`); }
    if (iv.dim != null) { const d = Number(iv.dim); if (d >= 0 && d <= 0.95) slot.dim = Math.round(d * 100) / 100; else warnings.push(`images.${k}.dim: a number from 0 to 0.95.`); }
    if (iv.height != null) { const h = Number(iv.height); if (h >= 40 && h <= 400) slot.height = Math.round(h); else warnings.push(`images.${k}.height: 40 to 400 pixels.`); }
    images[k] = slot;
  }
  const icons: Record<string, IconValue> = {};
  const svgFn = o.svg ?? ((s: string) => sanitizeSvg(s));
  for (const [k, v] of Object.entries(obj(p.icons) ?? {})) {
    if (!has(ICON_SLOTS, k)) { warnings.push(`icons.${k}: unknown icon slot, ignored.`); continue; }
    const iv = typeof v === "string" ? (v.trim().startsWith("<") ? { svg: v } : { url: v }) : obj(v);
    if (!iv) { warnings.push(`icons.${k}: give an SVG string or an image URL; removed.`); continue; }
    if (typeof iv.svg === "string") {
      const url = svgFn(iv.svg);
      if (!url) { warnings.push(`icons.${k}: the SVG could not be used (broken, over ${LIMITS.svg / 1000} KB, or nothing safe left); removed.`); continue; }
      icons[k] = { url, mono: typeof iv.mono === "boolean" ? iv.mono : /currentcolor/i.test(iv.svg) };
    } else {
      const url = cleanImageUrl(iv.url);
      if (!url) { warnings.push(`icons.${k}: the image must be a data:image/png|jpeg|webp|gif URL or an https://*.rbxcdn.com address; removed.`); continue; }
      icons[k] = { url, mono: iv.mono === true };
    }
  }
  let css: string | undefined;
  if (p.css != null) {
    if (typeof p.css !== "string") warnings.push("\"css\" must be a string; removed.");
    else if (p.css.trim()) {
      const why = checkCss(p.css);
      if (why.length) warnings.push("The pack's css was removed: " + why.join("; ") + ".");
      else css = p.css;
    }
  }
  if (errors.length) return { pack: null, errors, warnings };
  const pack: ThemePack = { roxtraTheme: 1, name, author: plain(p.author, LIMITS.author) || "Unknown", version: plain(p.version, LIMITS.version).replace(/[^0-9A-Za-z.\-]/g, "") || "1.0", mode: mode as Mode,
    colors, sizes, fonts, images, icons };
  const description = plain(p.description, LIMITS.description);
  if (description) pack.description = description;
  if (darkColors && mode === "both") pack.darkColors = darkColors;
  if (css) pack.css = css;
  warnings.push(...contrastWarnings(pack));
  return { pack, errors, warnings };
}

/** Readability pairs (foreground, background, what) checked against WCAG AA 4.5:1. */
const PAIRS: [string, string, string][] = [
  ["textStrong", "background", "Headings on the page"], ["text", "background", "Body text on the page"], ["textMuted", "background", "Muted text on the page"],
  ["textStrong", "surface", "Headings on panels"], ["text", "surface", "Body text on panels"], ["link", "background", "Links"],
  ["accentText", "accent", "Text on accent buttons"], ["buttonText", "button", "Text on normal buttons"], ["inputText", "input", "Text in inputs"],
  ["topBarText", "topBar", "Top bar text"], ["sidebarText", "sidebar", "Sidebar text"], ["textStrong", "card", "Tile text"], ["textStrong", "modal", "Dialog text"],
];
/** Pairs below 4.5:1, using Roblox's defaults for any token the pack leaves out. */
export function contrastWarnings(pack: ThemePack): string[] {
  const out: string[] = [];
  const sets: [string, Palette][] = pack.mode === "both" ? [["light", pack.colors], ["dark", pack.darkColors ?? {}]] : [[pack.mode, pack.colors]];
  for (const [m, pal] of sets) {
    const get = (k: string) => pal[k] ?? (m === "dark" ? COLOR_TOKENS[k].dark : COLOR_TOKENS[k].light);
    for (const [fg, bg, what] of PAIRS) {
      if (!(fg in pal) && !(bg in pal)) continue; // both Roblox's own: not the pack's business
      const r = contrast(get(fg), get(bg), get("background"));
      if (r != null && r < 4.5) out.push(`${what} (${m}): ${fg} on ${bg} is ${r.toFixed(2)}:1, below the 4.5:1 needed to read easily.`);
    }
  }
  return out;
}

// ───────── compile ─────────
const BODY = "body.rbx-body";
const scopes = (pre: string) => `${pre},${pre} :is(.light-theme,.dark-theme)`;
const FIT_CSS: Record<ImageFit, string> = { cover: "background-size:cover;background-repeat:no-repeat", contain: "background-size:contain;background-repeat:no-repeat", tile: "background-size:auto;background-repeat:repeat", stretch: "background-size:100% 100%;background-repeat:no-repeat" };

function paletteCss(pal: Palette, pre: string, htmlSel: string): string {
  const vars: string[] = [], rules: string[] = [];
  for (const [k, v] of Object.entries(pal)) {
    if (!has(COLOR_TOKENS, k)) continue; // a stored pack that skipped validatePack
    const t = COLOR_TOKENS[k];
    for (const n of t.vars) vars.push(`${n}:${v}`);
    for (const [sel, decl] of t.rules ?? []) rules.push(`${sel.split("&").join(pre)}{${decl.split("$").join(v)}}`);
  }
  if (pal.scrollbar || pal.scrollbarTrack) rules.push(`${htmlSel}{scrollbar-color:${pal.scrollbar ?? "auto"} ${pal.scrollbarTrack ?? "transparent"}}`);
  return (vars.length ? `${scopes(pre)}{${vars.join(";")}}\n` : "") + rules.join("\n");
}

/** One CSS string for a clean pack (from validatePack). `allowCss`: append the pack's own css (the user ticked it). */
export function compilePack(pack: ThemePack, allowCss = false): string {
  const out: string[] = [`/* ROXTRA theme pack: ${pack.name.replace(/[^\w .,'-]/g, "")} */`];
  const P = BODY, html = `html:has(>${BODY})`;
  if (pack.mode === "both") {
    out.push(paletteCss(pack.colors, `${P}.light-theme`, `html:has(>${P}.light-theme)`));
    if (pack.darkColors) out.push(paletteCss(pack.darkColors, `${P}.dark-theme`, `html:has(>${P}.dark-theme)`));
  } else {
    out.push(`${P}{color-scheme:${pack.mode}}`);
    out.push(paletteCss(pack.colors, P, html));
  }
  const s = pack.sizes;
  if (s.radius != null) out.push(`${P}{--rxt-radius:${s.radius}px;--rx-radius:${s.radius}px;--radius-medium:${s.radius}px;--radius-large:${s.radius}px}
${P} :is([class*="btn-primary-"],[class*="btn-secondary-"],[class*="btn-control-"],[class*="btn-cta-"],[class*="btn-growth-"],.game-card-thumb-container,.card,.rbx-tab,.input-field,.form-control,textarea,.modal-content,.dropdown-menu,.popover){border-radius:${s.radius}px!important}`);
  if (s.radiusSmall != null) out.push(`${P}{--radius-small:${s.radiusSmall}px;--radius-xsmall:${s.radiusSmall}px;--rx-r1:${s.radiusSmall}px}`);
  if (s.pageWidth != null) out.push(`${P} .content,${P} .container-main>.content{max-width:${s.pageWidth}px!important}`);
  if (pack.fonts.body) out.push(`${P}{--rx-font:${pack.fonts.body}}\n${P},${P} *:not(i):not([class*="icon"]){font-family:${pack.fonts.body}!important}`);
  if (pack.fonts.heading) out.push(`${P} :is(h1,h2,h3,h4,h5,[class*="font-header"],[class*="text-title"],[class*="text-heading"],[class*="text-display"]){font-family:${pack.fonts.heading}!important}`);
  for (const [k, v] of Object.entries(pack.images)) {
    if (!has(IMAGE_SLOTS, k)) continue;
    const slot = IMAGE_SLOTS[k], sel = slot.sel.split("&").join(P), url = `url("${v.url}")`;
    const pos = `background-position:${v.position ?? "center"}`;
    if (slot.kind === "background") {
      const dim = v.dim ? `linear-gradient(color-mix(in srgb,var(--color-surface-0) ${Math.round(v.dim * 100)}%,transparent),color-mix(in srgb,var(--color-surface-0) ${Math.round(v.dim * 100)}%,transparent)),` : "";
      out.push(`${sel}{background-image:${dim}${url}!important;${FIT_CSS[v.fit ?? (k === "pageBackground" ? "cover" : "cover")]};${pos}${k === "pageBackground" ? ";background-attachment:fixed" : ""}}`);
    } else if (slot.kind === "banner") {
      out.push(`${sel}{content:"";display:block;height:${v.height ?? 180}px;margin:0 0 16px;border-radius:var(--rxt-radius,12px);background-image:${url};${FIT_CSS[v.fit ?? "cover"]};${pos}}`);
    } else {
      out.push(`${sel}{background-image:${url}!important;background-size:${k === "logo" ? "contain" : "auto 100%"}!important;background-position:center!important;background-repeat:no-repeat!important;-webkit-mask:none!important;mask:none!important}`);
    }
  }
  for (const [k, v] of Object.entries(pack.icons)) {
    if (!has(ICON_SLOTS, k)) continue;
    const sel = ICON_SLOTS[k].sel.split(",").map((x) => `${P} ${x}`).join(",");
    const m = `url("${v.url}") center/contain no-repeat`;
    out.push(v.mono
      ? `${sel}{background:var(--rxt-icon,currentColor)!important;-webkit-mask:${m}!important;mask:${m}!important}`
      : `${sel}{background:${m}!important;-webkit-mask:none!important;mask:none!important}`);
  }
  if (allowCss && pack.css && !checkCss(pack.css).length) out.push(scopePackCss(pack.css)); // re-checked: a stored pack may predate a rule
  return out.filter(Boolean).join("\n");
}

/** What content/global.ts stores and injects. `mode` is the Roblox mode the pack needs ("" = either). */
export type StoredCss = { css: string; mode: "" | "light" | "dark"; name: string };
export const storedCss = (pack: ThemePack, allowCss: boolean): StoredCss => ({ css: compilePack(pack, allowCss), mode: pack.mode === "both" ? "" : pack.mode, name: pack.name });
