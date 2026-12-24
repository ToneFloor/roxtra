// The modes of Roblox's left menu as CSS, and who its menu button belongs to. No page and no settings here.
import { BODY, time } from "../shapes";

export type BarOpts = { tiny: boolean; toggle: boolean; hidden: boolean; pinned: boolean };
/** Roblox's own numbers: from this window width on its menu always stands open, and this is how wide it is. */
export const LARGE = 1141, FULL_W = 289;
/** Roblox's line of 1 px, and a 40 px icon with 16 px on both sides. */
export const TINY_W = 73;
export const MENU_BTN = ".rbx-nav-collapse .menu-button";

const NAV = "#left-navigation-container .left-nav", ROW = `${NAV} nav>ul>li`, LINK = `${ROW}>:is(a,button)`, WIDE = `(min-width:${LARGE}px)`;
// Weak on purpose: a look that puts the menu along the top keeps 0
const keep = (w: number) => `.no-gutter-ads.logged-in{--left-nav-reserved-width:${w}px!important}`;
const button = (display: string) => `${BODY} ${MENU_BTN}{display:${display}!important}`;

// The column still scrolls, but without a bar: that would take the icons' room. `display` stays weak, so a row that somebody hides stays hidden.
// Roblox draws the user's own picture bigger than an icon
// A count ends 8 px past the icon, measured from the middle: along the top the link is only as wide as the icon, and the next link must not cover the count
const TINY = `${NAV},${NAV}>div{box-sizing:border-box;width:${TINY_W}px!important}
${NAV}>div,${NAV}>div>:first-child{scrollbar-width:none!important;overflow-x:hidden!important}
${NAV}>div>:first-child{width:${TINY_W - 1}px!important}${NAV}>div>:first-child>div{padding-left:0!important;padding-right:0!important}
${LINK}{display:flex;position:relative;box-sizing:border-box;width:100%;justify-content:center;gap:0;padding-left:0!important;padding-right:0!important}
${LINK}>span:first-of-type{flex:none;margin-left:0;margin-right:0}
${ROW}:first-child>a>span:first-of-type,${ROW}:first-child>a>span:first-of-type img{width:40px!important;height:40px!important}
${LINK}>span:nth-of-type(2),${ROW}:first-child>a>div:not([role=presentation]),${ROW}:first-child>button,${ROW}>a[class=flex]{display:none!important}
${LINK}>span:nth-of-type(n+3){position:absolute;top:0;right:calc(50% - 28px);z-index:1;margin:0;pointer-events:none}`;

export function sidebarCss({ tiny, toggle, hidden, pinned }: BarOpts): string {
  const closed = toggle && hidden, css = tiny ? [TINY] : [];
  /** Where the menu is ours, and not Roblox's drawer. */
  const here = (rules: string) => { css.push(pinned ? rules : `@media ${WIDE}{${rules}}`); };
  if (toggle) {
    here(button("inline-block"));
    // Not !important: "Reduce animations" must win
    css.push(`@media ${pinned ? "" : `${WIDE} and `}(prefers-reduced-motion:no-preference){${NAV}{transition:transform ${time(3)},visibility ${time(3)}}}`);
  } else if (pinned) css.push(button("none"));
  if (closed) here(`${NAV}{visibility:hidden!important;transform:translateX(-100%)!important}`);
  else if (pinned) css.push(`${NAV}{visibility:visible!important;transform:none!important}`);
  if (closed || tiny || pinned) here(keep(closed ? 0 : tiny ? TINY_W : FULL_W));
  return css.join("\n");
}

/** Is a press on the menu button ours at this window width? */
export const ownsMenuButton = ({ toggle, pinned }: BarOpts, width: number): boolean => toggle && (pinned || width >= LARGE);
/** Does the menu stand open? null: it is Roblox's drawer, and Roblox decides. */
export const menuShown = (o: BarOpts, width: number): boolean | null => o.hidden && ownsMenuButton(o, width) ? false : o.pinned || width >= LARGE ? true : null;
