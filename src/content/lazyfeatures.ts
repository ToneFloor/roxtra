// Always-on gate (folded into coreidle.js) for two features that need no code on a page unless their setting is on:
// the Robux-to-money hover tip (content/robuxconv-ui.js) and the outfit rotator runner (content/outfitrotator-ui.js).
// Both ship as ES modules in web_accessible_resources, pulled in with import() the first time the setting is seen on,
// the same pattern as the Power Search window (powersearch.ts) and the 3D viewer (shared/view3dLoader.ts). While a
// setting is off this adds nothing: no DOM, no listener, no storage read of its own (it is called from powersearch.ts
// with the settings that hook already loaded and re-uses its one change listener). Each module reads and watches the
// settings itself once loaded, so turning a feature off later still tears its listeners down.
import type { Settings } from "../shared/settingsCore";
import { setRobuxExact } from "./robuxprecise"; // tiny: one passive listener once on, one request on the first hover

const loaded = new Set<string>();
function load(file: string): void {
  if (loaded.has(file)) return;
  loaded.add(file);
  // fixed extension URL: nothing from the page reaches it. A failed import (extension reloaded) may be retried by the next settings change.
  (import(/* @vite-ignore */ chrome.runtime.getURL(file)) as Promise<unknown>).catch(() => loaded.delete(file));
}

export function gateLazy(s: Settings): void {
  const money = s["money.mode"];
  if (typeof money === "string" && money !== "off") load("content/robuxconv-ui.js");
  if (s["avatar.tools"] && s["avatar.rotator"]) load("content/outfitrotator-ui.js");
  // the money tip (robuxconv) already shows its own box on the balance: never stack a second tooltip on it
  setRobuxExact(s["ui.robuxExact"] === true && (typeof money !== "string" || money === "off"));
}
