// The left menu's modes as CSS. Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by ROXTRA's GPL
// grant. src/main-1.js:166090-166260 (Tiny, Enable Sidebar Toggle, Sidebar Hidden, Pinned).
// Roblox's menu (read 2026-12-19): #left-navigation-container > .left-nav (fixed) > div 289px > div 288px > div > nav > ul > li. From 1141px
// on it is always shown and --left-nav-reserved-width keeps its place in the page. Below, it is a drawer behind Roblox's menu button.
import { BODY } from "../shapes";

export type BarOpts = { tiny: boolean; toggle: boolean; hidden: boolean; pinned: boolean };
export const LARGE = 1141, FULL_W = 289, TINY_W = 73;
export const MENU_BTN = ".rbx-nav-collapse .menu-button";

const DRAWER = "#left-navigation-container .left-nav", LI = "#left-navigation-container nav>ul>li", RESERVE = ".no-gutter-ads.logged-in", BTN = `${BODY} .rbx-header ${MENU_BTN}`;
const reserve = (w: number) => `${RESERVE}{--left-nav-reserved-width:${w}px!important}`;

/** A press on Roblox's menu button is ours: it opens and closes the whole menu instead of the drawer. */
export const ownsMenuButton = (o: BarOpts, width: number): boolean => o.toggle && (width >= LARGE || o.pinned);
/** null: Roblox decides, it is its drawer. */
export const menuShown = (o: BarOpts, width: number): boolean | null => o.toggle && o.hidden ? false : width >= LARGE || o.pinned ? true : null;

export function sidebarCss(o: BarOpts): string {
  const css: string[] = [], w = o.tiny ? TINY_W : FULL_W;
  if (o.tiny) css.push(`${DRAWER}>div{width:${w}px!important}${DRAWER}>div>div:first-child{width:${w - 1}px!important}${DRAWER}>div>div:first-child>div{padding-left:12px!important;padding-right:12px!important}`,
    `${LI}>:is(a,button){justify-content:center;padding-left:0!important;padding-right:0!important;position:relative}`,
    // the label, the account switch button, our own links (they have no icon) and the promo go; a count becomes a mark on the icon's corner
    `${LI}>:is(a,button)>span:nth-of-type(2),${LI}:first-child>a>div,${LI}:first-child>:not(a),${LI}[data-rx-custom],${LI}>a[class=flex]{display:none!important}`,
    `${LI}>a>span:nth-of-type(3){position:absolute;top:-4px;right:-2px;padding:0!important;pointer-events:none}${LI}:first-child{justify-content:center}`);
  if (o.toggle && o.hidden) css.push(`${DRAWER}{visibility:hidden!important;transform:translateX(-100%)!important}`, reserve(0));
  else {
    if (o.tiny) css.push(`@media (min-width:${LARGE}px){${reserve(w)}}`);
    if (o.pinned) css.push(`@media (max-width:${LARGE - 1}px){${DRAWER}{visibility:visible!important;transform:none!important}${reserve(w)}}`);
  }
  if (o.toggle) css.push(`@media (min-width:${LARGE}px){${BTN}{display:inline-block!important}}`,
    // the menu slides, the page takes the space in one step; the times are the kit's
    `@media (prefers-reduced-motion:no-preference){${DRAWER}{transition:transform var(--rx-dur-3,240ms) var(--rx-ease,cubic-bezier(.2,0,0,1)),visibility var(--rx-dur-3,240ms)}}`);
  else if (o.pinned) css.push(`${BTN}{display:none!important}`);
  return css.join("\n");
}
