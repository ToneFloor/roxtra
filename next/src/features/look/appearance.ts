// Every look setting as CSS. Pure: settings in, one string out. `body.rbx-body` makes a rule stronger than Roblox's own.
import type { SettingId, SettingValue } from "../../core";
import { onColor } from "./color";

type Get = <K extends SettingId>(id: K) => SettingValue<K>;
const B = "body.rbx-body";

export const FONTS: Readonly<Record<string, string>> = { system: 'system-ui,-apple-system,"Segoe UI",sans-serif', verdana: 'Verdana,Tahoma,"Segoe UI",sans-serif', mono: "ui-monospace,Consolas,monospace" };
export const CORNERS: Readonly<Record<string, string>> = { square: "0", sharp: "2px", round: "18px" };

const BUTTONS = ".btn-primary-md,.btn-secondary-md,.btn-control-md,.btn-cta-md,.btn-growth-md";
// Guess: the phone and app banner names come from other extensions' lists, not from a live page. A wrong one hides nothing.
const UPSELLS = "#verificationUpsell-container,#phoneVerificationUpsell-container,#contactMethodPrompt-container,#top-app-banner,.premium-upsell,[id*=phoneUpsell i],[id*=phone-upsell i],[class*=phone-upsell i]," +
  "[class*=phoneUpsell i],[data-testid*=phone-upsell i],#desktop-app-banner,.desktop-app-banner,[id*=app-banner i],[class*=app-banner i],[data-testid*=desktop-app-banner i]";
/** The campaign picture under Gift Cards. Its link is the only one in the menu with nothing but the class "flex" (2026-12-17). */
const PROMO = "#left-navigation-container li>a[class=flex],#left-navigation-container li>a>img.width-full.radius-medium";
/** Roblox Plus: the link at once, its row (and the gap) through the tag from nav/plus.feature.ts. */
const PLUS = `#left-navigation-container nav>ul>li>a[href$="/plus"],#left-navigation-container nav>ul>li[data-rx-plus]`;

// Adapted from RoValra (GPL-3.0) @4c2206d, https://github.com/NotValra/RoValra: hidePlayInBrowser.scss, hide_ignore_all_requests.scss,
// hideFriendRequestCount.scss, hideMessageCount.scss, removeDownloadButton.js, hideAddFriendsButton.js. Modified for ROXTRA.
const COUNT = ":is(.foundation-web-badge,.foundation-web-status-indicator,.notification,.nav-item-badge)", MENU = ":is(.left-nav nav,#left-navigation-container)";
/** The link itself, or (older menus) its row. */
const count = (href: string, old: string) => `${MENU} :is(a[href*="${href}"],li:has(a[href*="${href}"])) ${COUNT},${old} ${COUNT}`;
const GONE: readonly (readonly [SettingId, string])[] = [
  ["ui.hideUpsells", UPSELLS],
  ["ui.hideChat", "#chat-container,.chat-container"],
  ["ui.hideSidebarPromo", PROMO],
  ["bar.hidePlus", PLUS],
  ["hide.playInBrowser", "#game-details-play-button-container .play-on-web-button-container"],
  ["hide.ignoreAll", ".request-tab-header .ignore-button"],
  ["hide.friendCount", count("/users/friends", "#nav-friends")],
  ["hide.messageCount", count("/messages", "#nav-message")],
  ["hide.appButton", ".download-app-nav-item"],
  // only the first tile, and only while it leads to nobody's profile
  ["hide.addFriends", "#HomeContainer .friends-carousel-tile:first-child:has(.add-friends-icon-container):not(:has(a[href*='/users/']))"],
];

const RETRO: readonly (readonly [SettingId, string])[] = [
  ["retro.header", `${B} #header.rbx-header,${B} #header.rbx-header .container-fluid{background:#0074bd!important;border-bottom:1px solid #005a93!important}
${B} #header :is(.rbx-navbar>li>a,.rbx-navbar .font-header-2,.rbx-navbar-right a,.rbx-navbar-right .text-header){color:#fff!important}`],
  ["retro.flat", `${B} :is(${BUTTONS},.btn-primary-lg,.btn-secondary-lg,.foundation-web-button){box-shadow:none!important;background-image:none!important;border:1px solid rgba(0,0,0,.35)!important;text-shadow:none!important}`],
  ["retro.compact", `${B} #left-navigation-container nav>ul{gap:0!important}${B} #left-navigation-container nav>ul>li>a{padding-top:3px!important;padding-bottom:3px!important;min-height:0!important}
${B} .container-header{margin-bottom:4px!important}${B} :is(.game-carousel,.game-grid){gap:6px!important}${B} #header .rbx-navbar>li>a{padding-left:8px!important;padding-right:8px!important}`],
];

// "Lighter visuals". Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by ROXTRA's GPL grant.
// styles/v2-main.css (:root.rgu-lighter), src/main-1.js:111087. --rx-lite tells the 3D viewer to turn only under the pointer.
const FX = ":is([class*=effect-],[class*=profile-card-skin-],.profile-banner[class*=banner-fx-])";
const LIGHTER = `:root{--rx-lite:1}:root,:root *,:root ::before,:root ::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}${FX},${FX}::before,${FX}::after{animation-play-state:paused!important}`;

const CALM = "*,::before,::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}";

// "Smoother animations" for Roblox's own elements. Weakest possible selectors (:where), so anything Roblox or ROXTRA already animates wins.
// Opacity and transforms only; the times are the kit's tokens, with the same numbers for pages where the kit is not loaded.
const TILES = ":where(li.game-card,li.item-card,.catalog-item-container,.friends-carousel-tile,li.avatar-card)";
const PRESS = `:where(${BUTTONS},.btn-primary-sm,.btn-secondary-sm,.btn-control-sm,.btn-cta-sm,.btn-growth-sm,.btn-primary-lg,.btn-cta-lg,.btn-common-play-game-lg,.game-play-button-lg,.foundation-web-button,.rbx-tab-heading)`;
const time = (n: 1 | 2 | 3) => `var(--rx-dur-${n},${[120, 180, 240][n - 1]}ms) var(--rx-ease,cubic-bezier(.2,0,0,1))`, NOT_OURS = ":not([class*=rx-],[id^=rx-])";
const SMOOTH = `@media (prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}
@keyframes rx-m-fade{from{opacity:0}}@keyframes rx-m-drop{from{opacity:0;translate:0 -4px}}@keyframes rx-m-pop{from{opacity:0;scale:.97}}
:where(#container-main>.content,#content){animation:rx-m-fade ${time(3)}}
${TILES}{transition:translate ${time(2)}}${TILES}:hover{translate:0 -2px}
:where(:is(.dropdown-menu,.popover,[role=menu],[role=listbox],[data-radix-popper-content-wrapper]>*)${NOT_OURS}){animation:rx-m-drop ${time(2)}}
:where(:is(.modal-dialog,[role=dialog],[role=alertdialog])${NOT_OURS}){animation:rx-m-pop ${time(3)}}
:where(.modal-backdrop,.tab-content>.tab-pane.active,[role=tabpanel]){animation:rx-m-fade ${time(2)}}
${PRESS}{transition:scale ${time(1)},background-color ${time(1)}}${PRESS}:active:not(:disabled){scale:.97}}`;

/** Order matters: later rules win, the user's own CSS is last. */
export function lookCss(get: Get): string {
  const css: string[] = [];
  if (get("theme.amoled")) css.push(`${B}.dark-theme{--color-surface-0:#000;--color-surface-100:#0a0a0b;--color-surface-200:#101012;--color-surface-300:#18181b;--color-common-navigation-bar:#000}
${B}.dark-theme,${B}.dark-theme :is(#wrap,.content,.container-main){background-color:#000!important}`);
  const a = get("theme.accent");
  if (get("theme.accentOn") && /^#[0-9a-f]{6}$/i.test(a)) {
    const on = onColor(a);
    css.push(`${B}{--rx-accent:${a};--rx-accent-on:${on};--color-system-emphasis:${a};--color-action-emphasis-background:${a};--color-action-emphasis-border:${a};--color-action-emphasis-foreground:${on};--color-selection-start:${a};--color-selection-end:${a};--color-content-link:${a}}
${B} :is(.btn-primary-md,.btn-cta-md,.btn-growth-md){background-color:${a}!important;border-color:${a}!important;color:${on}!important}`);
  }
  const shape = get("theme.roundness"), r = CORNERS[shape];
  if (r) {
    css.push(`${B}{--rx-radius:${r}}${B} :is(${BUTTONS},.game-card-thumb-container,.thumbnail-2d-container,.card,.rbx-tab,.modal-content,input,textarea){border-radius:${r}!important}`);
    if (shape === "square") css.push(`${B} :is(.input-field,.form-control,select,.dropdown-menu,.popover,.navbar-search,.section-content,.game-card-thumb,[class*=radius-]){border-radius:0!important}`);
  }
  const font = FONTS[get("theme.font")];
  if (font) css.push(`${B}{--rx-font:${font}}${B},${B} *:not(i):not([class*=icon]){font-family:${font}!important}`);
  const w = get("layout.width");
  if (w !== 100 && w >= 80 && w <= 140) css.push(`${B} .content,${B} .container-main>.content{max-width:${Math.round(10.4 * w)}px!important}`);
  if (get("perf.reduceMotion")) css.push(CALM); else if (get("ui.smoothMotion")) css.push(SMOOTH);
  if (get("perf.lighter")) css.push(LIGHTER);
  for (const [id, rules] of RETRO) if (get(id)) css.push(rules);
  for (const [id, list] of GONE) if (get(id)) css.push(`:is(${list}){display:none!important}`);
  if (get("hide.playInBrowser")) css.push("#game-details-play-button-container .stacked-play-buttons-container{flex:1 1 auto}");
  const own = get("adv.customCss");
  if (own.trim()) css.push(own);
  return css.join("\n");
}
export const LOOK_IDS = ["theme.amoled", "theme.accentOn", "theme.accent", "theme.roundness", "theme.font", "layout.width", "perf.reduceMotion", "ui.smoothMotion", "perf.lighter", "adv.customCss", ...RETRO.map((x) => x[0]), ...GONE.map((x) => x[0])] as const;
