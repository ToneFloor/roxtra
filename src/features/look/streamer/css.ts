// Streamer mode's masks as one style sheet, made from the settings alone. Nothing here may touch the page when the file loads: the worker uses it too.
import { setting, watchSettings } from "../../../core";
import { DIGITS } from "../../../core/digits";
import { hiddenParts, type Get, type Part } from "./parts";

/** first.early.ts writes both of these out itself. */
export const STYLE_ID = "roxtra-streamer", CACHE_KEY = "rx.streamer.css";

/** What each part covers. `gone`: invisible, its room stays. `blur`: blurred. An element in both is gone: the two looks share no property. */
const COVERS: Record<Part, { gone?: readonly string[]; blur?: readonly string[] }> = {
  robux: { gone: [
    "#navigation-robux-container", "#navigation-robux-mobile-container", "#nav-robux-amount", "#nav-robux-balance", "#navbar-robux", "#nav-funds-balance",
    "#buy-robux-popover-menu .dropdown-wallet-section", ".modal .text-footer:has(.icon-robux-gray-16x16)", ".message-message-block:has(.icon-robux-gray-16x16)",
    ".group-detail-stats:has(.icon-robux-28x28)", "#rx-navbal", ".rx-gx-funds",
    "#transactions-web-app .balance-label > span", "#rbx-unified-purchase-heading :is([class*=robux],[class*=robux] + span)", // the purchase window's heading holds the balance
    ":is(.balance-disclaimer-text,.foundation-web-dialog-content .text-caption-medium) :is([class*=robux],[class*=robux] + span)", // the cart and its last window: "Your balance after this ..."
    "#robux-redesign-page [data-section-type$='_TRANSFERS'] .icon-filled-robux + *",
  ] },
  ownName: { blur: [
    ":is(#left-navigation-container,.left-nav) a[href*='/users/'][href*='/profile']", "#navigation-account-switcher-container",
    ".age-bracket-label-username", ".age-bracket-label", "h1.user-name-container", "#transactions-web-app .transactions-title-with-input > a",
  ] },
  friends: { gone: ["#rx-peek[data-kind='player']"], blur: [
    ".friends-carousel-tile", ".friend-tile", "#friends-container .friend-card", ".avatar-card", ".avatar-card-container",
    "#rx-gx-friends", ".rx-fr-tile", ".rx-fr", ".rx-psf",
  ] },
  chat: { blur: [
    // not the container itself: it is empty, and a filter on it would pull the chat window out of its corner to the end of the page
    ".private-message-page", "#chat-container > *", ".chat-container > *", "#chat-main", "#chat-friends",
    ".react-chat-root:not(.chat-container *)", // Messages and Avatar have only this one
  ] },
  groups: { gone: ["#rx-peek[data-kind='community']"], blur: [
    ".profile-header-details-community-name", ".profile-header-details-avatar", "groups-showcase-card", ".groups-list-items-container",
    ".slide-switcher:not(.games) .slide-item-container-left",
  ] },
  amounts: { blur: ["#transactions-web-app .summary", "#transactions-web-app table"] },
  trades: { blur: [".trade-row", ".trade-list-detail-offer", ".trade-request-window-offers", ".trade-request-window-offer", ".robux-line", "[data-rx-tn]"] },
  servers: { gone: ["#rx-priv-box", "#rx-ps"], blur: [
    ".server-id-text", ".rbx-private-game-server-item", "input[value*=privateServerLinkCode]", "#join-link", "a[href*=privateServerLinkCode]",
    "#running-game-instances-container .justify-between:has(a[href*='/users/'])", // the new list has no class of its own: a row is the one with its owner
  ] },
  personal: { gone: [
    "#account-field-phone", "#MonthDropdown", "#DayDropdown", "#YearDropdown", // anywhere on the site
    "#settings-container .settings-text-span-visible", "#settings-container .text-body-medium.text-truncate-end",
    "#settings-container :is(.text-truncate-end,:has(.text-truncate-end)) + .text-body-small",
    "#settings-container input:is([type=email],[type=tel],[name*=email i],[id*=email i],[name*=phone i],[id*=phone i])", "#settings-container [id*=birth i]",
  ] },
  roxtra: { blur: [
    "#rx-spend > :not(.rx-pill)", "#rx-trades > :not(.rx-pill)", "#rx-friends > :not(.rx-pill)", // the pills open the panels
    ".rx-stat[data-rx=friends]", "[data-rx=rolimons]", "#rx-about", ".rx-playtime-chip", ".rx-gx-funds",
  ] },
};

const BLUR = "blur(16px)"; // at 10 a name in a 32 px heading could still be read
const css = (...all: string[]) => all.map((x) => `${x}!important`).join(";");
const SHUT = /* @__PURE__ */ css("-webkit-user-select:none", "user-select:none", "pointer-events:none"), STILL = /* @__PURE__ */ css("transition:none", "animation:none");
/** `#_` is no element: it lends every rule the weight of an id, so a rule of the page with a few classes and !important loses. */
const any = (all: readonly string[]) => `:is(#_,${all.join()})`;
/** A child may have its own say in selecting and pressing. One entry per selector: a browser can skip those fast, a single :is() with all of them cost 60 times as much. */
const inside = (all: readonly string[]) => `${all.map((one) => `:is(${one}) :not(#_)`).join()}{${SHUT}}\n`;
const GONE = /* @__PURE__ */ css("visibility:hidden", "opacity:0"); // opacity too: a child can make itself visible again, but not opaque

/** Roblox's elements and ours in its pages. In :is(), a selector the browser refuses doesn't take the others with it. */
export function buildPartsCss(ids: readonly Part[]): string {
  const rule = (kind: "gone" | "blur", look: string) => {
    const all = ids.flatMap((id) => COVERS[id][kind] ?? []);
    return all.length ? `${any(all)}{${look};${SHUT};${STILL}}\n${inside(all)}` : "";
  };
  return rule("gone", GONE) + rule("blur", css(`filter:${BLUR}`));
}

/** The other end of the kit's `mask`: the switches also reach into closed shadow roots, the marks only where a sheet does. */
function ownCss(ids: readonly Part[]): string {
  if (!ids.length) return "";
  const marks = (of: readonly Part[]) => of.map((id) => `[data-rx-private=${id}]`), digits = ids.filter((id) => DIGITS.includes(id));
  return `:root{${css(...ids.map((id) => `--rx-mask-${id}:${DIGITS.includes(id) ? "opacity(0)" : BLUR}`))}}\n${any(marks(ids))}{${css("caret-color:transparent")};${SHUT};${STILL}}\n${inside(marks(ids))}`
    + (digits.length ? `${any(marks(digits))}{${css("opacity:0")}}\n` : ""); // a blur from the list above replaces the element's own filter, but not this
}

export const maskCss = (get: Get): string => { const ids = hiddenParts(get); return ownCss(ids) + buildPartsCss(ids); };

/** For our own pages and frames, once, after settingsReady(). Nothing of Roblox is there. */
export function maskOwnPage(): void {
  const sheet = document.createElement("style");
  document.head.append(sheet);
  function refresh() { sheet.textContent = ownCss(hiddenParts(setting)); }
  watchSettings(refresh);
  refresh();
}
