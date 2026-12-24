// The five looks as CSS. Pure: choices in, one string out. The colours are new values for Roblox's own names, so every part of Roblox and ROXTRA
// follows. Weights stay low and !important rare: these sheets stand before all others, so a worn pack and the user's own choices win.
import { BODY, MENU, time, VERIFIED } from "../shapes";

const B = BODY, LINE = "var(--color-stroke-default,rgba(128,128,128,.3))", R = "var(--rx-radius,14px)", R2 = `calc(${R}*.7)`, EMPH = "var(--rx-emph,currentColor)";
/** Page, card, floating, filled block; small text; lines; corners; the top bar (else the page's colour). */
type Look = { readonly light?: true; readonly surface: readonly [string, string, string, string]; readonly text: string; readonly muted: string; readonly line: string; readonly radius: number; readonly bar?: string };
const DARK = { text: "#d5d7dd", muted: "#bcbec8", line: "rgba(255,255,255,.1)" };
export const LOOKS: Readonly<Record<string, Look>> = {
  stage: { ...DARK, surface: ["#111113", "#1a1a1d", "#232327", "#2d2d32"], radius: 14 },
  ember: { surface: ["#1d0c0d", "#2b1314", "#38191b", "#472224"], text: "#efd6d3", muted: "#d3aca8", line: "rgba(255,190,180,.16)", radius: 20 },
  black: { ...DARK, surface: ["#000000", "#0e0e0f", "#19191b", "#242427"], radius: 10 },
  daylight: { light: true, surface: ["#ffffff", "#f3f3f4", "#e9e9eb", "#dedee1"], text: "#494d5a", muted: "#5d6275", line: "rgba(0,0,0,.13)", radius: 14 },
  block: { light: true, surface: ["#dedfe1", "#ffffff", "#f1f1f2", "#e4e4e6"], text: "#494d5a", muted: "#5d6275", line: "#9b9da3", radius: 2, bar: "#ffffff" },
};
/** `fill` with `on` written on it; `dark` and `light`: the same colour as text, icon or line on a dark and on a light look. */
export const ACCENTS: Readonly<Record<string, { readonly fill: string; readonly on: string; readonly dark: string; readonly light: string }>> = {
  red: { fill: "#d92b2f", on: "#ffffff", dark: "#ff7a75", light: "#b3161d" },
  orange: { fill: "#f2802b", on: "#1b1007", dark: "#ffa564", light: "#9a4600" },
  gold: { fill: "#eab830", on: "#1b1505", dark: "#f3cb5c", light: "#765600" },
  green: { fill: "#23804a", on: "#ffffff", dark: "#62cf8d", light: "#1a6638" },
  pink: { fill: "#d6336c", on: "#ffffff", dark: "#ff86ae", light: "#ad1a50" },
};

/** Only without a worn theme pack: then the colours are the pack's. `accent`: "" when the user has a highlight colour of their own. */
export function lookColours(style: string, accent: string): string {
  const l = LOOKS[style], a = ACCENTS[accent];
  if (!l) return "";
  const [page, card, float, block] = l.surface, ink = a?.[l.light ? "light" : "dark"];
  return `${B},${B} :where(.light-theme,.dark-theme){--color-surface-0:${page};--color-surface-100:${card};--color-surface-200:${float};--color-surface-300:${block};--color-common-navigation-bar:${l.bar ?? page};--color-content-default:${l.text};--color-content-muted:${l.muted};--color-stroke-default:${l.line}${a ? `;--rx-accent:${a.fill};--rx-accent-on:${a.on};--rx-emph:${ink};--color-system-emphasis:${ink};--color-content-link:${ink};--color-action-emphasis-background:${a.fill};--color-action-emphasis-border:${a.fill};--color-action-emphasis-foreground:${a.on};--color-selection-start:${a.fill};--color-selection-end:${a.fill}` : ""}}
${B},${B} :is(#wrap,.container-main,.content,.scroller:not(:hover,:focus)){background-color:var(--color-surface-0)}${a ? `
${B} :is(.btn-primary-md,.btn-cta-md,.btn-growth-md){background-color:${a.fill}!important;border-color:${a.fill}!important;color:${a.on}!important}${B} .bg-action-emphasis .icon{background-color:${a.on}}.btn-primary-md .icon-expand-arrow-selected{filter:brightness(0)${a.on === "#ffffff" ? " invert(1)" : ""}}` : ""}`; // that arrow is a picture
}

const THUMB = ":is(.game-card-thumb-container,.featured-game-icon-container,[data-testid=sdui-tile-image-container],.item-card-thumb-container)", LINKS = `${MENU} nav>ul>li:not(:first-child)>a`;
/** The menu's link to this page, marked by look.feature.ts: Roblox only shows it with a class that also means "pointed at". */
export const HERE = "data-rx-here";
/** Bars, menu and cards, on every page. `tiny`: the user wants the menu's icons only (bar.sidebarTiny). */
export function lookShape(style: string, top: boolean, tiny = false): string {
  return `${B}{--rx-radius:${LOOKS[style]?.radius ?? 14}px}${VERIFIED}
#header.rbx-header{background:var(--color-common-navigation-bar);border-bottom:1px solid ${LINE};box-shadow:none}#header .navbar-search{background:var(--color-surface-100);border-radius:${R}}
${LINKS}{color:var(--color-content-muted);border-radius:${R2}}${LINKS}:is(:hover,[${HERE}]){color:var(--color-content-emphasis)}${LINKS}[${HERE}]{background:var(--color-surface-200)}${LINKS}[${HERE}] .icon{background-color:${EMPH}}
${B} ${THUMB},${B} ${THUMB} :is(.thumbnail-2d-container,img){border-radius:${R}!important}${THUMB}{overflow:hidden}${B} .game-card-name{font-size:16px;line-height:1.3}${B} .foundation-web-button{border-radius:${R2}}
${B} :is(.container-header h2,[data-testid=section-header-title-subtitle-container] h2){font-size:22px;font-weight:700;letter-spacing:-.01em}${style === "block" ? `
${THUMB}{border:2px solid ${LINE}}` : ""}
@media (prefers-reduced-motion:no-preference){${LINKS}{transition:color ${time(1)},background-color ${time(2)}}${THUMB} img{transition:scale ${time(3)}}:is(.game-card-link,.sdui-game-tile-primary,.item-card-link):is(:hover,:focus-visible) ${THUMB} img{scale:1.04}}${top ? TOP + (tiny ? "" : NAMES) : ""}`;
}
// Along the top from the width where Roblox's menu always shows; below that it stays Roblox's drawer. Too many links for the window: the row scrolls.
const NAV = `${B} ${MENU}`;
const TOP = `
@media (min-width:1141px){${NAV}{width:100%!important;height:54px!important;border-bottom:1px solid ${LINE}}${NAV} :is(div,nav){width:100%!important;height:auto}${NAV}>div{overflow:hidden;height:54px!important}${NAV}>div>div>div{padding:0 16px!important}
${NAV} nav>ul{flex-direction:row;align-items:center;gap:2px;height:54px;overflow:auto hidden;scrollbar-width:none}${NAV} nav>ul>li{flex:none}${NAV} nav>ul>li>a{padding-right:12px;position:relative;white-space:nowrap}${NAV} nav>ul>li:first-child,${NAV} nav>ul>li>a[class=flex]{display:none}
${B}.logged-in,${B} .no-gutter-ads.logged-in{--left-nav-reserved-width:0px!important}${B} .container-main{margin-left:0!important;padding-top:54px}${B} .left-nav-offset{padding-top:70px}}`;
/** Not wide enough for icons and names: the names stay. */
const NAMES = `@media (min-width:1141px) and (max-width:1500px){${NAV} nav>ul>li>a>span:first-of-type:not(:only-of-type){display:none}${NAV} nav>ul>li>a{padding:0 8px}}`;

const TABS = (at: string, tab: string, on: string) => `${at}{background:none!important;border-bottom:1px solid ${LINE}}${at} ${tab}{background:none!important;box-shadow:none!important;border-bottom:3px solid transparent}${at} ${on}{border-color:${EMPH}}`;
/** Without Roblox's clearing boxes: a grid would give each of them a cell. */
const bare = (at: string) => `${at}::before,${at}::after{content:none}`;
const TITLE = "font-weight:800;letter-spacing:-.02em", WIDTH: Readonly<Record<string, number>> = { game: 1480, trades: 1560, profile: 1400, friends: 1480, inventory: 1480 };
const SIDES = ".trades-list-detail div:has(>.trade-list-detail-offer)", EMPTY = ":has(.trades-empty-state)", C = "#game-details-carousel-container", G = "#game-detail-page", T = "#trades-web-app";
const PAGE: Readonly<Record<string, string>> = {
  // the picture big on the left, everything you press on the right
  game: `${G}.page-content{width:auto!important;max-width:none!important;margin:0;padding:0}${G}>.game-main-content{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:28px;float:none;width:100%;height:auto;padding:0;background:none}${bare(`${G}>.game-main-content`)}
${C}{width:100%!important;height:auto!important;aspect-ratio:16/9;border-radius:${R};overflow:hidden;float:none}${C} :is(.carousel-item,video){max-width:none}${C}>div,${C} :is(.carousel-item,.carousel-item img){width:100%!important;height:100%!important}${C} :is(video,img){object-fit:cover}
${C} :is(.video-preview-wrapper,.video-preview-wrapper>div,.video-preview-wrapper>div>div,video){position:absolute!important;inset:0;width:100%!important;height:100%!important;max-height:none!important}
${G} .game-calls-to-action{position:static;width:auto;height:auto;float:none;padding:22px;display:flex;flex-direction:column;justify-content:space-between;gap:18px;background:var(--color-surface-100);border-radius:${R}}${G} :is(.game-title-container,.game-buttons-container){position:static;width:100%;margin:0;padding:0}${G} .game-name{font-size:32px;line-height:1.12;${TITLE}}
${TABS("#horizontal-tabs", ".rbx-tab-heading", ".rbx-tab.active .rbx-tab-heading")}#horizontal-tabs{display:flex;gap:6px;overflow:auto hidden;scrollbar-width:none}#horizontal-tabs .rbx-tab{width:auto;flex:none}#horizontal-tabs .rbx-tab-heading{padding:10px 20px}${G} .rbx-tabs-horizontal{float:none;width:100%;padding:0;margin-top:22px}
@media (max-width:1100px){${G}>.game-main-content{grid-template-columns:minmax(0,1fr)!important}}`,
  // the list on the left, both sides of the trade next to each other; without trades one panel
  trades: `${T} .trades-react{display:grid;grid-template-columns:400px minmax(0,1fr);gap:24px;align-items:start}${bare(`${T} .trades-react`)}${bare(SIDES)}
${T} :is(.trade-row-list,.trades-list-detail){width:auto;float:none;border:0;background:var(--color-surface-100);border-radius:${R};padding:22px;margin:0;min-height:calc(100vh - 110px)}${T} h1{font-size:34px;${TITLE}}${T} .trade-row{border-radius:${R2}}
${SIDES}{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;float:none;width:100%;padding-top:14px}${SIDES}>*{grid-column:1/-1}${SIDES}>.trade-list-detail-offer{grid-column:auto;width:auto;float:none;min-width:0}
${T} .trades-react${EMPTY}{grid-template-columns:minmax(0,1fr)}${T} .trades-react${EMPTY} .trades-list-detail{display:none}${T} .trades-react${EMPTY} .trade-row-list{min-height:0;padding-bottom:60px}${T} #trade-row-scroll-container${EMPTY}{width:100%;height:auto!important}${T} .trades-empty-state{width:100%;display:grid;justify-items:center}
@media (min-width:1301px){${SIDES} .trade-offer-divider{display:none}}@media (max-width:1300px){${SIDES}{grid-template-columns:minmax(0,1fr)}}@media (max-width:1100px){${T} .trades-react{grid-template-columns:minmax(0,1fr)}}`,
  profile: `.profile-platform-container .currently-wearing-avatar-with-background :is(.profile-avatar-left,.thumbnail-holder){border-radius:${R};overflow:hidden}.profile-platform-container #profile-header-title-container-name{font-size:34px;line-height:1.15;${TITLE}}`,
  friends: `${TABS("#friends-web-app .nav-tabs", ".rbx-tab-heading", ".rbx-tab-heading.active")}#friends-web-app .avatar-card-container{border-radius:${R};background:var(--color-surface-100)}`,
  inventory: ":is(#inventory-container,#favorites-container) .assets-explorer-main-content{width:100%;padding:0}:is(#inventory-container,#favorites-container) .rbx-tab-content{width:calc(100% - 185px)}",
};
/** One page's own layout. `small`: the user wants the small picture on game pages (games.smallThumb), so the details get the room. */
export const lookPage = (page: string, small: boolean): string =>
  `${B} .content{max-width:${WIDTH[page]}px!important;width:auto;padding-inline:24px}${PAGE[page]}${page === "game" && small ? `${G}>.game-main-content{grid-template-columns:480px minmax(0,1fr)}` : ""}`;
