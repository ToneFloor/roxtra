// Streamer mode's masks as one style sheet. Adapted from RoValra (GPL-3.0) features/sitewide/streamermode.js (Robux and settings-page
// selectors only) @284a706, https://github.com/NotValra/RoValra; part names after RoGold. Modified for ROXTRA.
// CSS only, so nothing can lag behind Roblox drawing again. Names are blurred; short text a blur can give away (digits, e-mail) is invisible.
// Nothing here may ever react to :hover, and no mask fades in or out.
import { setting, watchSettings } from "../../../core";
import { DIGITS } from "../../../core/digits";
import { hiddenParts, type Get, type Part } from "./parts";

export const STYLE_ID = "roxtra-streamer";
/** localStorage: the last sheet, so the next page is masked before anything is read. */
export const CACHE_KEY = "rx.streamer.css";

type Masks = { readonly blur?: string; readonly hide?: string };
/** Roblox's own elements. Ours carry data-rx-private. Seen live 2026-12-15 (logged out): the navigation-* ids and the community header.
 *  The others come from RoGold and RoValra and were never checked signed in. */
const ROBLOX: Readonly<Record<Part, Masks>> = {
  robux: { hide: "#navigation-robux-container,#navigation-robux-mobile-container,#nav-robux-amount,#rx-navbal,#nav-robux-balance,#navbar-robux,#nav-funds-balance,#buy-robux-popover-menu .dropdown-wallet-section," +
    ".modal .text-footer:has(.icon-robux-gray-16x16),.message-message-block:has(.icon-robux-gray-16x16),.group-detail-stats:has(.icon-robux-28x28),.rx-gx-funds" },
  ownName: { blur: "#left-navigation-container a[href*='/users/'][href*='/profile'],#navigation-account-switcher-container,.age-bracket-label-username,.age-bracket-label,h1.user-name-container," +
    "#rx-motd :is(.rx-motd-av,.rx-motd-hi,.rx-motd-user,.rx-motd-named)" },
  friends: { hide: "#rx-peek[data-kind='player']", blur: ".friends-carousel-tile,.friend-tile,#friends-container .friend-card,.avatar-card,.avatar-card-container,#rx-gx-friends,.rx-fr-tile,.rx-fr,.rx-psf" },
  chat: { blur: ".private-message-page,#chat-container,.chat-container,#chat-main,#chat-friends,.react-chat-root:not(.chat-container *)" },
  groups: { hide: "#rx-peek[data-kind='community']", blur: ".profile-header-details-community-name,.profile-header-details-avatar,groups-showcase-card,.slide-switcher:not(.games) .slide-item-container-left,.groups-list-items-container" },
  amounts: { blur: "#transactions-web-app .summary,#transactions-web-app table" },
  trades: { blur: ".trade-row,.trade-list-detail-offer,.trade-request-window-offers,.trade-request-window-offer,.robux-line,[data-rx-tn]" },
  servers: { hide: "#rx-priv-box,#rx-ps", blur: ".server-id-text,.rbx-private-game-server-item,input[value*='privateServerLinkCode'],a[href*='privateServerLinkCode']" },
  personal: { hide: "#settings-container :is(.settings-text-span-visible,.text-body-medium.text-truncate-end,:has(>.text-truncate-end)+.text-body-small),#account-field-phone,#settings-container :is(input[type='email'],input[type='tel']),#MonthDropdown,#DayDropdown,#YearDropdown,#settings-container [id*='birth' i]" },
  roxtra: { blur: "#rx-spend > :not(.rx-pill),#rx-trades > :not(.rx-pill),#rx-friends > :not(.rx-pill),.rx-stat:is([data-rx=friends],[data-rx=rolimons]),#rx-about,.rx-playtime-chip,.rx-gx-funds" },
};

/** :is() forgives: one selector the browser refuses can't switch the whole rule off. */
const rule = (list: string, look: string) => `:is(${list}){${look}!important;-webkit-user-select:none!important;user-select:none!important;pointer-events:none!important;}`;

export function buildPartsCss(ids: readonly Part[]): string {
  const out: string[] = [];
  for (const [id, m] of Object.entries(ROBLOX) as [Part, Masks][]) {
    if (!ids.includes(id)) continue;
    if (m.blur) out.push(rule(m.blur, "filter:blur(9px)"));
    if (m.hide) out.push(rule(m.hide, "visibility:hidden"));
  }
  return out.join("\n");
}
/** Our own UI, also inside closed roots: the kit's `mask` reads --rx-mask-<part>, which inherits. */
const ours = (ids: readonly Part[]): string => !ids.length ? "" : `:root{${ids.map((p) => `--rx-mask-${p}:${DIGITS.includes(p) ? "opacity(0)" : "blur(9px)"}!important`).join(";")}}
${rule(ids.map((p) => `[data-rx-private=${p}]`).join(","), "caret-color:transparent")}`;

/** For our own pages and frames (the account windows, the settings page): Roblox's page can't pass its masks on to them, and a frame that asks
 *  for a confirm must never be blurred from outside. Call it once, after settingsReady(). It follows every change. */
export function maskOwnPage(): void {
  const el = document.createElement("style"), draw = () => { el.textContent = ours(hiddenParts(setting)); };
  document.head.append(el);
  draw();
  watchSettings(draw);
}

/** "" = streamer mode is off, or Custom with nothing ticked. */
export function maskCss(get: Get): string {
  const ids = hiddenParts(get);
  return ids.length ? `${buildPartsCss(ids)}\n${ours(ids)}` : "";
}
