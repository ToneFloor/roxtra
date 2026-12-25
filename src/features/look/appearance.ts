// Every look setting as CSS. Pure: settings in, one string out. BODY makes a rule stronger than Roblox's own.
import type { SettingId, SettingValue } from "../../core";
import { BODY, CORNERS, FONTS, MENU, time, VERIFIED } from "./shapes";
import { onColor } from "../../ui/color";
import { cleanImageUrl } from "./pack/css";

type Get = <K extends SettingId>(id: K) => SettingValue<K>;
const B = BODY, BB = B + B.slice(4);

const BUTTONS = ".btn-primary-md,.btn-secondary-md,.btn-control-md,.btn-cta-md,.btn-growth-md";
// Seen in Roblox's own page scripts (2026-12-22): the three containers, phoneUpsell and phone-upsell. Of the app banner only the height variable --top-app-banner-height
// was seen, so its names are guesses, and so is premium-upsell. A wrong one hides nothing. On the account settings the same containers are the dialogs behind
// "add a phone number" and "add an email", which somebody asked for: there they stay.
const UPSELLS = "body:not(:has(#settings-container)) :is(#verificationUpsell-container,#phoneVerificationUpsell-container,#contactMethodPrompt-container,#top-app-banner,.premium-upsell,[id*=phoneUpsell i],[id*=phone-upsell i],[class*=phone-upsell i]," +
  "[class*=phoneUpsell i],[data-testid*=phone-upsell i]),#desktop-app-banner,.desktop-app-banner,[id*=app-banner i],[class*=app-banner i],[data-testid*=desktop-app-banner i]";
/** The campaign picture under Gift Cards. Its link is the only one in the menu with nothing but the class "flex" (2026-12-17). */
const PROMO = `${MENU} li>a[class=flex],${MENU} li>a>img.width-full.radius-medium`;
/** Roblox Plus: the link at once, its row (and the gap) through the tag from nav/plus.feature.ts. */
const PLUS = `${MENU} nav>ul>li>a[href$="/plus"],${MENU} nav>ul>li[data-rx-plus]`;

const PLAY = "#game-details-play-button-container";
/** The number at a link of the left menu: one element inside the link (live menu, 2026-12-22). */
const count = (path: string) => `${MENU} a[href*="${path}"] .foundation-web-status-indicator`;
/** Whole beginnings: a game called "plus" ends in /plus too. Not a link in someone's own words. */
const TO_PLUS = `a:is([href^="/plus"],[href^="https://www.roblox.com/plus"]):not(.text-link)`;

const GONE: readonly (readonly [SettingId, string])[] = [
  ["ui.hideUpsells", UPSELLS],
  ["ui.hideChat", "#chat-container,.chat-container,.react-chat-root"],
  ["ui.hideSidebarPromo", PROMO],
  ["bar.hidePlus", PLUS],
  // These adverts were never seen signed in. So by the link: what directly holds one goes, unless it holds a button or a price too. The Plus page itself: lookCss
  ["hide.plusAds", `#content :has(>${TO_PLUS}):not(:has(button,[class*=robux],.private-server-price))`],
  ["hide.playInBrowser", `${PLAY} .play-on-web-button-container`],
  ["hide.ignoreAll", ".request-tab-header :is(.ignore-button,.foundation-web-button)"],
  ["hide.friendCount", count("/users/friends")],
  ["hide.messageCount", count("/my/messages")],
  ["hide.appButton", ".download-app-nav-item"],
  // the list's own child around the tile, or the row would keep a gap
  ["hide.addFriends", `#HomeContainer .react-friends-carousel-container [class*="friends-carousel-list-container"]>:has(.friends-carousel-tile .add-friends-icon-container)`],
];

const RETRO: readonly (readonly [SettingId, string])[] = [
  ["retro.header", `${B} #header.rbx-header,${B} #header.rbx-header .container-fluid{background:#0074bd!important;border-bottom:1px solid #005a93!important}
${B} #header :is(.rbx-navbar>li>a,.rbx-navbar .font-header-2,.rbx-navbar-right a,.rbx-navbar-right .text-header,#rx-ps-btn,.rx-age){color:#fff!important}${B} #header .rx-bar{--rx-bar-ink:#fff;--rx-bar-paper:#0074bd}`],
  ["retro.flat", `${B} :is(${BUTTONS},.btn-primary-lg,.btn-secondary-lg,.foundation-web-button){box-shadow:none!important;background-image:none!important;border:1px solid rgba(0,0,0,.35)!important;text-shadow:none!important}`],
  ["retro.compact", `${B} ${MENU} nav>ul{gap:0!important}${B} ${MENU} nav>ul>li>a{padding-top:3px!important;padding-bottom:3px!important;min-height:0!important}
${B} .container-header{margin-bottom:4px!important}${B} :is(.game-carousel,.game-grid){gap:6px!important}${B} #header .rbx-navbar>li>a{padding-left:8px!important;padding-right:8px!important}`],
  // Light mode only: there was no dark one in 2016. Colours through Roblox's own names and weak rules, so corners and a worn pack win.
  ["retro.page2016", `${B}:where(.light-theme){--color-surface-0:#e3e3e3;--color-surface-300:#fff;--color-content-muted:#5d6275}
${B}:where(.light-theme) :where(.section-content:not(.remove-panel),.game-home-page-container>div){background-color:var(--color-surface-300);border-radius:var(--rx-radius,0);box-shadow:0 1px 4px rgba(25,25,25,.3)}`],
];

// "Lighter visuals": no frosted glass, and Roblox's looping decorations stop where they are. The id matches nothing: it makes the rules stronger than Roblox's own !important.
const ANY = ":is(*,#rx-any)", EFFECT = ":is([class*=effect-],#rx-any):not([class*=rx-effect-])";
const withParts = (sel: string, more = "") => [sel, `${sel}::before`, `${sel}::after`].join() + more;
const LIGHTER = `:root{--rx-lite:1}${withParts(ANY, `,${ANY}::backdrop`)}{backdrop-filter:none!important}${withParts(EFFECT)}{animation-play-state:paused!important}`;

const CALM = "*,::before,::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}";

// "Smoother animations" for Roblox's own elements. Weakest possible selectors (:where), so anything Roblox or ROXTRA already animates wins.
// Opacity and transforms only; the times are the kit's tokens, with the same numbers for pages where the kit is not loaded.
const TILES = ":where(li.game-card,.game-cards>li,li.item-card,.catalog-item-container,.friends-carousel-tile,li.avatar-card)";
const PRESS = `:where(${BUTTONS},.btn-primary-sm,.btn-secondary-sm,.btn-control-sm,.btn-cta-sm,.btn-growth-sm,.btn-primary-lg,.btn-cta-lg,.btn-common-play-game-lg,.game-play-button-lg,.foundation-web-button,.rbx-tab-heading)`;
const NOT_OURS = ":not([class*=rx-],[id^=rx-])";
const SMOOTH = `@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}
@keyframes rx-m-fade{from{opacity:0}}@keyframes rx-m-drop{from{opacity:0;translate:0 -4px}}@keyframes rx-m-pop{from{opacity:0;scale:.97}}
:where(#container-main>.content,#content){animation:rx-m-fade ${time(3)}}
${TILES}{transition:translate ${time(2)}}${TILES}:hover{translate:0 -2px}
:where(:is(.dropdown-menu,.popover,[role=menu],[role=listbox],[data-radix-popper-content-wrapper]>*)${NOT_OURS}){animation:rx-m-drop ${time(2)}}
:where(:is(.modal-dialog,[role=dialog],[role=alertdialog])${NOT_OURS}){animation:rx-m-pop ${time(3)}}
:where(.modal-backdrop,.tab-content>.tab-pane.active,[role=tabpanel]){animation:rx-m-fade ${time(2)}}
${PRESS}{transition:scale ${time(1)},background-color ${time(1)}}${PRESS}:active:not(:disabled){scale:.97}}`;

/** Percent of the theme's own colour over the picture where there is text: the lowest with 4.5 to 1 for every Roblox text colour, on all white and on all black (test/look/appearance.test.mjs). */
export const VEIL = 92;
/** A number in its range. Nonsense is its lowest. */
const within = (v: unknown, min: number, max: number) => Math.min(max, Math.max(min, Number(v) || 0));

/** From a plain name, a page or sheet address of Google Fonts, or a pasted import line. Nothing but a clean name comes out. */
export function googleFamily(v: string): string | null {
  const link = /(?:fonts\.google\.com\/(?:noto\/)?specimen\/|fonts\.googleapis\.com\/css2?\?(?:[^\s"')]*&)?family=)([^?&:#/"')|\s]+)/i.exec(v), name = (link?.[1] ?? v).replace(/\+|%20/g, " ").trim();
  return name.length <= 64 && /^[a-z\d]+(?: [a-z\d]+)*$/i.test(name) ? name : null;
}
const googleFont = (get: Get) => get("theme.font") === "google" ? googleFamily(get("theme.googleFont")) : null;
/** A sheet of its own: rules beside an import wait until Google has answered. The older address also takes weights the font does not have. */
export function fontCss(get: Get): string {
  const name = googleFont(get);
  return name ? `@import url("https://fonts.googleapis.com/css?family=${name.replace(/ /g, "+")}:400,600,700&display=swap");` : "";
}

/** The picture stands still behind the page: in the body's own layer, so never over a window. It takes the place of a worn pack's. Where text lies on it, a plate adds what the dimming lacks. */
function background(url: string, get: Get): string {
  const dim = Math.round(within(get("theme.backgroundDim"), 0, 90)), blur = get("perf.lighter") ? 0 : within(get("theme.backgroundBlur"), 0, 20);
  const veil = (n: number) => `color-mix(in srgb,var(--color-surface-0,#fff) ${n}%,transparent)`, plate = veil(Math.ceil((VEIL - dim) / (100 - dim) * 100));
  // three times the blur beyond the window: no pale edge. 12 px of plate around the text: clear of the letters, inside Roblox's own margins
  return `${BB}{isolation:isolate;background-image:none!important}${BB}::before{content:"";position:fixed;inset:-${3 * blur}px;z-index:-1;pointer-events:none;background:linear-gradient(${veil(dim)} 0 0),url("${url}") center/cover no-repeat var(--color-surface-0,#fff)${blur ? `;filter:blur(${blur}px)` : ""}}
${BB} :is(#wrap,#container-main,.container-main,:where(#container-main,.container-main)>.content){background:none!important}
${BB} :is(#content,.private-message-page,.container-footer){--color-content-muted:var(--color-content-default);background-color:${plate}!important;box-shadow:0 0 0 12px ${plate}!important}`;
}

const HEX = /^#[0-9a-f]{6}$/i;
function scrollbar(get: Get): string {
  const kind = get("theme.scrollbar");
  // 3.9 to 1 on white, 4.7 to 1 on Roblox's dark page. :where, so a pack's own colours win; never color-scheme, that makes see-through frames solid
  if (kind === "theme") return ":where(html){scrollbar-color:#7d808c transparent}";
  // the friends row on Home moves only by its bar
  if (kind === "hidden") { const all = `:not(#HomeContainer [class*="friends-carousel-list-container"])`; return `${all}{scrollbar-width:none!important}${all}::-webkit-scrollbar{display:none!important}`; }
  const thumb = get("theme.scrollbarThumb"), track = get("theme.scrollbarTrack");
  if (kind !== "custom" || !HEX.test(thumb) || !HEX.test(track)) return "";
  const w = within(get("theme.scrollbarWidth"), 1, 32);
  // Chrome ignores its own rules where the standard ones are set, so those are taken back, but in the two rows our looks scroll without a bar. Firefox knows only the standard ones
  return `@supports selector(::-webkit-scrollbar){:where(:not(#horizontal-tabs,.left-nav nav>ul)){scrollbar-color:auto!important;scrollbar-width:auto!important}}::-webkit-scrollbar{width:${w}px;height:${w}px}::-webkit-scrollbar-thumb{background:${thumb};border-radius:${within(get("theme.scrollbarRadius"), 0, 12)}px}::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:${track}}
@supports not selector(::-webkit-scrollbar){html{scrollbar-color:${thumb} ${track}!important}${w < 10 ? "html{scrollbar-width:thin!important}html :where(*){scrollbar-width:thin}" : ""}}`;
}

/** Order matters: later rules win, the user's own CSS is last. */
/** What fills the column of a page, and Roblox's own width of that column on a wide screen (2542 px, 2026-12-24). The second list fills the window: it can only get narrower. */
const COLUMN: readonly (readonly [string, number])[] = [[".profile-platform-container,#friends-web-app,#inventory-container", 970], ["#game-detail-page,#item-details-container", 1154], ["#trades-web-app", 1200], ["#transactions-web-app", 1338]];
const WHOLE = "#game-carousel-web-app,#catalog-react-container,#group-container";
function pageWidth(w: number): string {
  if (w === 100 || !(w >= 80 && w <= 140)) return "";
  const page = (of: string, max: string) => `${B} #content:has(>:is(${of})){max-width:${max}!important}`, px = (own: number) => `${Math.round(own * w / 100)}px`;
  return COLUMN.map(([of, own]) => page(of, px(own))).join("") + `${B} :is(#game-detail-page,#item-details-container .page-content){max-width:${px(970)}!important}${B} #item-details-container>.content{max-width:${px(1154)}!important}` + (w < 100 ? page(WHOLE, `${w}%`) : "");
}
export function lookCss(get: Get, onPlus = false): string {
  const css: string[] = [];
  if (get("theme.amoled")) css.push(`${B}.dark-theme{--color-surface-0:#000;--color-surface-100:#0a0a0b;--color-surface-200:#101012;--color-surface-300:#18181b;--color-common-navigation-bar:#000}
${B}.dark-theme,${B}.dark-theme :is(#wrap,.content,.container-main){background-color:#000!important}`);
  const a = get("theme.accent");
  if (get("theme.accentOn") && /^#[0-9a-f]{6}$/i.test(a)) {
    const on = onColor(a);
    css.push(`${B}{--rx-accent:${a};--rx-accent-on:${on};--color-system-emphasis:${a};--color-action-emphasis-background:${a};--color-action-emphasis-border:${a};--color-action-emphasis-foreground:${on};--color-selection-start:${a};--color-selection-end:${a};--color-content-link:${a}}${VERIFIED}
${B} :is(.btn-primary-md,.btn-cta-md,.btn-growth-md){background-color:${a}!important;border-color:${a}!important;color:${on}!important}`);
  }
  const shape = get("theme.roundness"), r = CORNERS[shape];
  if (r) {
    // Our own corners (ui/tokens.ts) go through --rx-radius: a worn pack's own radius wins for them too
    css.push(`${B}{--rx-radius:${r};--rx-r1:min(6px,var(--rx-radius));--rx-r2:var(--rx-radius)}${B} :is(${BUTTONS},.game-card-thumb-container,.thumbnail-2d-container,.card,.rbx-tab,.modal-content,input,textarea){border-radius:${r}!important}`);
    if (shape === "square") css.push(`${B} :is(.input-field,.form-control,select,.dropdown-menu,.popover,.navbar-search,.section-content,.game-card-thumb,[class*=radius-]){border-radius:0!important}`);
  }
  const google = googleFont(get), font = google ? `"${google}","Builder Sans",sans-serif` : FONTS[get("theme.font")];
  if (font) css.push(`${BB}{--rx-font:${font}}${BB},${BB} *:not(i):not([class*=icon]){font-family:${font}!important}`); // twice the class: your choice beats a worn pack
  const width = pageWidth(get("layout.width"));
  if (width) css.push(width);
  if (get("perf.reduceMotion")) css.push(CALM); else if (get("ui.smoothMotion")) css.push(SMOOTH);
  if (get("perf.lighter")) css.push(LIGHTER);
  for (const [id, rules] of RETRO) if (get(id)) css.push(rules);
  const logo = cleanImageUrl(get("theme.logo")), picture = cleanImageUrl(get("theme.background"));
  if (logo) css.push(`${BB} :is(#header.rbx-header,.rbx-header) :is(.icon-logo,.icon-logo-r){background:url("${logo}") center/contain no-repeat!important;filter:none!important}`); // a theme pack may turn Roblox's own logo light or dark
  if (picture) css.push(background(picture, get));
  const bars = scrollbar(get);
  if (bars) css.push(bars);
  for (const [id, list] of GONE) if (get(id) && !(onPlus && id === "hide.plusAds")) css.push(`:is(${list}){display:none!important}`);
  if (get("hide.playInBrowser")) css.push(`${PLAY} .stacked-play-buttons-container{flex:1 1 auto!important;width:100%!important;max-width:none!important}`);
  return css.join("\n");
}
export const LOOK_IDS = ["theme.amoled", "theme.accentOn", "theme.accent", "theme.roundness", "theme.font", "theme.googleFont", "theme.logo", "theme.background", "theme.backgroundDim", "theme.backgroundBlur",
  "theme.scrollbar", "theme.scrollbarWidth", "theme.scrollbarRadius", "theme.scrollbarThumb", "theme.scrollbarTrack", "layout.width", "perf.reduceMotion", "ui.smoothMotion", "perf.lighter", "adv.customCss", ...RETRO.map((x) => x[0]), ...GONE.map((x) => x[0])] as const;
