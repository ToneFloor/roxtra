// What a launch button carries: a call that loads the "Opening Roblox…" notice (launchNotice.ts, its own module) only when used,
// and a check for a thumbnail the page already shows. The launch itself never waits for this.
import type { Launch } from "./launchNotice";

/** Call right after the launch. Fixed extension URL; a failed load (extension reloaded) just shows nothing and never throws into the click. */
export function showLaunch(l: Launch): void {
  void Promise.resolve()
    .then(() => import(/* @vite-ignore */ chrome.runtime.getURL("content/launch-notice.js")) as Promise<typeof import("./launchNotice")>)
    .then((m) => m.showLaunch(l)).catch(() => {});
}

/** An image the page already shows (so the notice makes no request): loaded, from Roblox's CDN. */
export function shownThumb(img: HTMLImageElement | null | undefined): string {
  const src = img?.complete && img.naturalWidth ? img.currentSrc || img.src : "";
  return /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(src) ? src : "";
}
