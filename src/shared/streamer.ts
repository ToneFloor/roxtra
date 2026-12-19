// Adapted from RoValra (GPL-3.0) features/sitewide/streamermode.js (Robux and settings-page selectors only) @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Streamer mode: preset -> parts -> one CSS string. Pure, no DOM, unit-tested.
//
// Design (the better half of each reference):
//  - RoGold: presets that list "parts", each part its own control, root-level rules (no per-element JS).
//  - RoValra: hides settings-page email/phone/birthday and the Robux balance, but with a MutationObserver
//    that rewrites text. Roxtra does CSS only: nothing watches the page, so it costs nothing and cannot lag
//    behind Roblox's re-renders.
// Technique: `filter: blur()` for names/avatars/panels, `visibility: hidden` for short text that blur can leak
// (digits, e-mail, phone), plus `user-select: none` and `pointer-events: none` (so hover tooltips, `title`
// popups and clicks never reveal anything). There is deliberately NO :hover rule that reveals.
import type { Settings } from "./settingsCore";
import { partKey, type PartId } from "./streamerParts";
export { partKey, type PartId } from "./streamerParts";

export const STYLE_ID = "roxtra-streamer";
export const PILL_ID = "rx-streamer-pill";
/** localStorage mirror of the generated CSS so the next page load applies it synchronously (before first paint). */
export const CACHE_KEY = "rx.streamer.css";

export const PRESETS = ["off", "streaming", "recording", "custom"] as const;
export type Preset = (typeof PRESETS)[number];

export type Part = {
  id: PartId;
  /** Selectors whose element is blurred. */
  blur?: string[];
  /** Selectors whose element is made invisible (text that blur can leak). */
  hide?: string[];
};

// Selector provenance: "live" = found on a logged-out roblox.com page by this project's probe (2026-12-15);
// "ours" = an id/class Roxtra itself creates; everything else is copied from RoGold styles / RoValra source and is
// UNVERIFIED while logged in (listed in the report so the owner can check them in the real browser).
export const PARTS: Part[] = [
  { id: "robux",
    hide: [
      "#navigation-robux-container", "#navigation-robux-mobile-container",            // live (empty logged out)
      "#nav-robux-amount", "#rx-navbal", "#nav-robux-balance", "#navbar-robux", "#nav-funds-balance", // RoValra/RoGold, unverified logged in
      "#buy-robux-popover-menu .dropdown-wallet-section",                              // RoGold
      ".modal .text-footer:has(.icon-robux-gray-16x16)",                               // RoGold: balance after purchase
      ".message-message-block:has(.icon-robux-gray-16x16)", ".group-detail-stats:has(.icon-robux-28x28)", // RoGold
      ".rx-gx-funds",                                                                  // ours: community funds pill
    ] },
  { id: "ownName",
    blur: [
      "#left-navigation-container a[href*='/users/'][href*='/profile']",              // sidebar profile entry, unverified logged in
      "#navigation-account-switcher-container",                                        // live (empty logged out)
      "#rx-acct-switcher iframe",                                                      // ours: the same list (still clickable, see accountsLauncher.ts)
      ".age-bracket-label-username", ".age-bracket-label",                             // RoValra header selectors
      "h1.user-name-container",                                                        // RoGold Home greeting
      "#rx-motd :is(.rx-motd-av,.rx-motd-hi,.rx-motd-user,.rx-motd-named)",             // ours: retro Home greeting (homeGreeting.ts)
    ] },
  { id: "friends",
    hide: ["#rx-peek[data-kind='player']"],
    blur: [
      ".friends-carousel-tile", ".friend-tile", "#friends-container .friend-card",      // RoValra / RoGold
      ".avatar-card", ".avatar-card-container",                                        // RoValra friends page
      "#rx-gx-friends", ".rx-fr-tile", ".rx-fr", ".rx-psf",                           // ours: game, profile and server friends
    ] },
  { id: "chat",
    blur: ["#chat-container", ".chat-container", "#chat-main", "#chat-friends"] },    // RoValra / RoGold, unverified logged in
  { id: "groups",
    hide: ["#rx-peek[data-kind='community']"],
    blur: [
      ".profile-header-details-community-name", ".profile-header-details-avatar",     // live (community page)
      "groups-showcase-card", ".slide-switcher:not(.games) .slide-item-container-left", // RoGold
      ".groups-list-items-container",                                                  // RoValra
    ] },
  { id: "amounts",
    blur: ["#transactions-web-app .summary", "#transactions-web-app table"] },         // RoValra, unverified logged in
  { id: "trades",
    blur: [".trade-row", ".trade-list-detail-offer", ".trade-request-window-offers", ".trade-request-window-offer", ".robux-line", "[data-rx-tn]"] },
  { id: "servers",
    hide: ["#rx-priv-box", "#rx-ps"], // ROXTRA's private list (including saved links) and server summary
    blur: [".server-id-text", ".rbx-private-game-server-item",                        // RoValra
      "input[value*='privateServerLinkCode']", "a[href*='privateServerLinkCode']"] },
  { id: "personal",
    hide: [
      "#settings-container .settings-text-span-visible", "#account-field-phone",       // RoValra
      "#settings-container :is(input[type='email'], input[type='tel'])",
      "#MonthDropdown", "#DayDropdown", "#YearDropdown", "#settings-container [id*='birth' i]",
    ] },
  { id: "roxtra",
    blur: [
      "#rx-spend > :not(.rx-pill)", "#rx-trades > :not(.rx-pill)", "#rx-friends > :not(.rx-pill)", // ours
      ".rx-stat", "#rx-about", ".rx-playtime-chip", ".rx-gx-funds",
    ] },
];

export const PART_IDS: PartId[] = PARTS.map((p) => p.id);

export const PRESET_PARTS: Record<"streaming" | "recording", PartId[]> = {
  streaming: PART_IDS,                                       // everything
  recording: ["robux", "ownName", "friends", "chat"],        // balance + names + chat
};

export const isPreset = (v: unknown): v is Preset => typeof v === "string" && (PRESETS as readonly string[]).includes(v);

/** Parts hidden under the current settings. Custom reads each part's toggle; the other presets ignore the toggles. */
export function enabledParts(s: Settings): PartId[] {
  const p = s["streamer.preset"];
  if (p === "streaming" || p === "recording") return PRESET_PARTS[p];
  if (p === "custom") return PART_IDS.filter((id) => s[partKey(id)] === true);
  return [];
}

/** `:is()` is forgiving: one selector the browser rejects (say a `:has` variant) cannot invalidate the whole rule. */
const rule = (sels: string[], decl: string) =>
  `:is(${sels.join(",")}){${decl}!important;-webkit-user-select:none!important;user-select:none!important;pointer-events:none!important;}`;

/** CSS for exactly these parts. Empty string when there are none. */
export function buildPartsCss(ids: PartId[]): string {
  const out: string[] = [];
  for (const p of PARTS) {
    if (!ids.includes(p.id)) continue;
    if (p.blur) out.push(rule(p.blur, "filter:blur(9px)"));
    if (p.hide) out.push(rule(p.hide, "visibility:hidden"));
  }
  return out.join("\n");
}

const PILL_CSS = `#${PILL_ID}{position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:2147483647;display:flex;gap:6px;align-items:center;` +
  `padding:5px 12px;border:0;border-radius:99px;background:#c0392b;color:#fff;font:700 12px/1.2 system-ui,sans-serif;cursor:pointer;user-select:none;` +
  `box-shadow:0 2px 10px rgba(0,0,0,.35);opacity:.92}#${PILL_ID}:hover,#${PILL_ID}:focus-visible{opacity:1;outline:2px solid #fff}` +
  `#${PILL_ID}::before{content:"";width:8px;height:8px;border-radius:50%;background:#fff}`;

/** Full stylesheet for the settings (parts + the pill). "" means streamer mode is off. */
export function streamerCss(s: Settings): string {
  const ids = enabledParts(s);
  return ids.length ? buildPartsCss(ids) + "\n" + PILL_CSS : "";
}

/** Preset the shortcut/pill switches to. `last` is the preset that was active before it was switched off. */
export function togglePreset(current: unknown, last: unknown): Preset {
  if (isPreset(current) && current !== "off") return "off";
  return isPreset(last) && last !== "off" ? last : "streaming";
}

