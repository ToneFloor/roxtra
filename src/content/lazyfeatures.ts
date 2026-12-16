// Always-on gate (folded into coreidle.js) for features that need no code on a page unless their setting is on:
// the Robux hover tip (content/robuxconv-ui.js: real-money value and the exact balance) and the outfit rotator runner (content/outfitrotator-ui.js).
// Both ship as ES modules in web_accessible_resources, pulled in with import() the first time the setting is seen on,
// the same pattern as the Power Search window (powersearch.ts) and the 3D viewer (shared/view3dLoader.ts). While a
// setting is off this adds nothing: no DOM, no listener, no storage read of its own (it is called from powersearch.ts
// with the settings that hook already loaded and re-uses its one change listener). Each module reads and watches the
// settings itself once loaded, so turning a feature off later still tears its listeners down.
import type { Settings } from "../shared/settingsCore";

const BALANCE = "#nav-robux-amount, #navbar-robux, #nav-robux-balance";
const loaded = new Set<string>();
function load(file: string): void {
  if (loaded.has(file)) return;
  loaded.add(file);
  // fixed extension URL: nothing from the page reaches it. A failed import (extension reloaded) may be retried by the next settings change.
  (import(/* @vite-ignore */ chrome.runtime.getURL(file)) as Promise<unknown>).catch(() => loaded.delete(file));
}

// The exact balance alone (money tip off) costs one passive listener until the balance is first hovered; then the tip module takes over.
let waiting = false;
function onFirstHover(e: Event): void {
  if (!(e.target as Element | null)?.closest?.(BALANCE)) return;
  document.removeEventListener("mouseover", onFirstHover); waiting = false;
  load("content/robuxconv-ui.js");
}

// Game-page videos (the media carousel) start themselves, muted. A play with no click or key press behind it is paused at once;
// a click on play has user activation, so it goes through. Videos already playing when this runs are paused too.
const GAME_PAGE = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\//i;
let noAutoplay = false;
function onPlay(e: Event): void {
  const v = e.target;
  if (noAutoplay && v instanceof HTMLVideoElement && !navigator.userActivation?.isActive) v.pause();
}
function gateAutoplay(on: boolean): void {
  if (on && !GAME_PAGE.test(location.pathname)) return;
  if (on === noAutoplay) return;
  noAutoplay = on;
  if (on) { document.addEventListener("play", onPlay, true); document.querySelectorAll("video").forEach((v) => { if (!v.paused) v.pause(); }); }
  else document.removeEventListener("play", onPlay, true);
}

export function gateLazy(s: Settings): void {
  gateAutoplay(s["ui.noVideoAutoplay"] === true);
  const money = s["money.mode"];
  const moneyOn = typeof money === "string" && money !== "off";
  if (moneyOn) load("content/robuxconv-ui.js");
  else if (s["ui.robuxExact"] === true && !loaded.has("content/robuxconv-ui.js") && !waiting) { waiting = true; document.addEventListener("mouseover", onFirstHover, { passive: true }); }
  if (s["avatar.tools"] && s["avatar.rotator"]) load("content/outfitrotator-ui.js");
}
