// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:108765-108873 (voice settings shape, `Cct` bannedUntil parse, 10 min cache), 97667-97696 (age bracket 0 = "13+", 1 = "<13"), 166090-166260 (sidebar modes: Tiny, Enable Sidebar Toggle, Sidebar Hidden, Pinned), 111771-111823 (GameCardSize compact/standard/large, LockScroll)
// Pure half of the sidebar / top bar / game list options (content/bars.ts applies it). No DOM, no chrome.*.
//
// Roblox's own left menu (Navigation bundle, read 2026-12-19; docs/port/specs/live-selectors.md "Left menu modes"):
//   #left-navigation-container > div.left-nav (fixed, z 1001) > div.flex.width-[289px] > [ div.width-[288px] > div.padding-x-large > nav > ul > li* , separator ]
//   At >= 1141px it is always shown (`large:visible large:[transform:unset]`) and the page reserves its width through
//   `.no-gutter-ads.logged-in{--left-nav-reserved-width:289px}` (main.container-main and the footer use that variable as margin-left).
//   Below 1141px it is a drawer: Roblox's menu button (`.rbx-nav-collapse .menu-button`, hidden at >= 1141px) toggles it.
// Every rule here only overrides that variable, the drawer's visibility/transform and the menu link parts: no :has(), no layout of Roblox's own.

export type BarOpts = { tiny: boolean; toggle: boolean; hidden: boolean; pinned: boolean; hidePlus: boolean };
export type ListOpts = { size: string; lock: boolean };

export const LARGE = 1141;          // Roblox's "large" breakpoint: the menu stops being a drawer
export const FULL_W = 289;          // the menu's width (288 + 1 px separator)
export const TINY_W = 73;           // icons only: 40 px icon + 2 x 16 px padding + separator

const B = "body.rbx-body";
const NAV = "#left-navigation-container";
const DRAWER = `${NAV} .left-nav`;
const LI = `${NAV} nav>ul>li`;
const RESERVE = ".no-gutter-ads.logged-in";
const MENU_BTN = `${B} .rbx-header .rbx-nav-collapse .menu-button`;

/** True when the user's menu-button click should be ours (open/close the whole menu) instead of Roblox's drawer toggle. */
export const ownsMenuButton = (o: BarOpts, width: number): boolean => o.toggle && (width >= LARGE || o.pinned);

/** Is the menu shown now under these options (for aria-expanded and tests)? `null` = Roblox decides (its own drawer). */
export function menuShown(o: BarOpts, width: number): boolean | null {
  if (o.toggle && o.hidden) return false;
  if (width >= LARGE || o.pinned) return true;
  return null;
}

/** CSS for the left-menu modes. Empty string = Roblox untouched. */
export function sidebarCss(o: BarOpts): string {
  const css: string[] = [];
  const w = o.tiny ? TINY_W : FULL_W;
  const closed = o.toggle && o.hidden;
  const hide = `${DRAWER}{visibility:hidden!important;transform:translateX(-100%)!important}`;
  if (o.tiny) {
    css.push(`${DRAWER}>div{width:${TINY_W}px!important}`,
      `${DRAWER}>div>div:first-child{width:${TINY_W - 1}px!important}`,
      `${DRAWER}>div>div:first-child>div{padding-left:12px!important;padding-right:12px!important}`,
      `${LI}>:is(a,button){justify-content:center;padding-left:0!important;padding-right:0!important;position:relative}`,
      // text label and Roblox's own account switch button go; the icon stays (each link gets a title tooltip from content/bars.ts)
      `${LI}>:is(a,button)>span:nth-of-type(2),${LI}:first-child>a>div,${LI}:first-child>:not(a),${LI}[data-rx-custom],${LI}>a[class="flex"]{display:none!important}`,
      // the count badge (messages, friend requests, trades) becomes a corner dot on the icon
      `${LI}>a>span:nth-of-type(3){position:absolute;top:-4px;right:-2px;padding:0!important;pointer-events:none}`,
      `${LI}:first-child{justify-content:center}`);
  }
  if (closed) {
    css.push(hide, `${RESERVE}{--left-nav-reserved-width:0px!important}`);
  } else {
    if (o.tiny) css.push(`@media (min-width:${LARGE}px){${RESERVE}{--left-nav-reserved-width:${w}px!important}}`);
    if (o.pinned) css.push(`@media (max-width:${LARGE - 1}px){${DRAWER}{visibility:visible!important;transform:none!important}${RESERVE}{--left-nav-reserved-width:${w}px!important}}`);
  }
  // Roblox hides its menu button at >= 1141px (and while pinned it has nothing to open): show it when it opens and closes the menu
  if (o.toggle) css.push(`@media (min-width:${LARGE}px){${MENU_BTN}{display:inline-block!important}}`);
  else if (o.pinned) css.push(`${MENU_BTN}{display:none!important}`);
  // "Roblox Plus" link (RoGold: Classic Sidebar Upgrade Button): the link goes at once; content/bars.ts tags its row (data-rx-plus) so the
  // list gap goes too. No :has().
  if (o.hidePlus) css.push(`${LI}>a[href$="/plus"],${LI}[data-rx-plus]{display:none!important}`);
  return css.join("\n");
}

/** RoGold's three card sizes as a zoom of the game list rows (see content/bars.ts for which rows). "" / "standard" = Roblox's size. */
export const CARD_ZOOM: Record<string, number> = { compact: 0.82, large: 1.18 };

/** CSS for the game list options. Rows and scrollers are tagged by content/bars.ts (data-rx-gl / data-rx-lock): tags only, no :has(). */
export function listCss(o: ListOpts): string {
  const css: string[] = [];
  const z = CARD_ZOOM[o.size];
  if (z) css.push(`[data-rx-gl]{zoom:${z}}`);
  // Lock Scroll: the row can still be moved by Roblox's arrows (they scroll by script), but not by a trackpad or tilt wheel,
  // so a sideways swipe or a wheel over the row never gets caught by it.
  if (o.lock) css.push(`[data-rx-lock]{overflow-x:hidden!important;overscroll-behavior-x:none!important}`);
  return css.join("\n");
}

// ── voice chat suspension (voice.roblox.com/v1/settings) ─────────────────────────────────────────────────────────
/** RoGold's `Cct`: bannedUntil may be epoch seconds or ms, an ISO string, or a protobuf-style {Seconds}. null = unknown end. */
export function bannedUntilMs(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? (v < 1e12 ? v * 1000 : v) : null;
  if (typeof v === "string") { const t = Date.parse(v); return Number.isNaN(t) ? null : t; }
  if (typeof v === "object") {
    const r = Number((v as { Seconds?: unknown; seconds?: unknown }).Seconds ?? (v as { seconds?: unknown }).seconds);
    return Number.isFinite(r) && r > 0 ? r * 1000 : null;
  }
  return null;
}

export type VoiceBan = { endsAt: number | null };
/** The suspension to show, or null (not banned, ended, or an answer of the wrong shape). */
export function voiceBan(raw: unknown, now: number): VoiceBan | null {
  if (!raw || typeof raw !== "object" || (raw as { isBanned?: unknown }).isBanned !== true) return null;
  const endsAt = bannedUntilMs((raw as { bannedUntil?: unknown }).bannedUntil);
  if (endsAt !== null && endsAt <= now) return null;
  return { endsAt };
}

/** RoGold's wording: "Voice banned" / "Voice banned until Mar 3" (year added when it is not this year). Short: it sits under your name. */
export function voiceBanText(b: VoiceBan, now: number, locale?: string): string {
  if (b.endsAt === null) return "Voice banned";
  const d = new Date(b.endsAt);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return "Voice banned until " + d.toLocaleDateString(locale, sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" });
}
export function voiceBanTitle(b: VoiceBan, locale?: string): string {
  return b.endsAt === null ? "Voice chat is suspended. Roblox has not said when it ends."
    : "Voice chat is suspended. Ends " + new Date(b.endsAt).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }) + ".";
}

// ── age group (users.roblox.com/v1/users/authenticated/age-bracket) ────────────────────────────────────────────────
/** RoGold's map: 0 = "13+", 1 = "<13"; anything else = nothing shown. */
export function ageLabel(raw: unknown): string | null {
  const b = (raw as { ageBracket?: unknown } | null)?.ageBracket;
  return b === 0 ? "13+" : b === 1 ? "<13" : null;
}
