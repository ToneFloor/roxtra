// "View outfits" on /users/<id>/profile (setting profile.viewOutfits): a button in the Currently Wearing header and an item in
// the profile's "..." menu. Both open the player's public outfits in a dialog (content/viewOutfits.ts, imported on the first
// click; the panel is the Inventory section's Outfits tab). Nothing is requested until the click.
// Why it was gone: after the overhaul ROXTRA's outfits only lived in the collapsed Inventory section at the very bottom of a
// profile, and the older "View outfits" hooks relied on profile markup Roblox's redesign removed (`.btn-open-outfits`,
// the `.avatar-toggle-button` row). This file hooks only what the 2026-12-15 live check found: ROXTRA's own Currently Wearing
// header (#rx-wear, content/profile.ts adds the button there), else Roblox's `.profile-currently-wearing` heading, and
// `#user-profile-header-contextual-menu-button`.
// The button uses Roblox's own neutral control-button class, so it needs no CSS of ours; the menu item and the dialog live in the lazy module.
import { type Settings } from "../shared/settingsCore";
import { h, waitFor } from "../shared/dom";

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);
const go = (s: Settings, fn: "openOutfits" | "menuItem") => void import(chrome.runtime.getURL("content/viewoutfits-ui.js")).then((m) => m[fn](uid, !!s["profile.prices"])).catch(String);

/** The header button (content/profile.ts puts it in its own Currently Wearing header, pushed to the right). */
export const outfitsButton = (s: Settings, gap = "auto") =>
  h("button", { type: "button", class: "btn-control-xs rx-vo-btn", "data-rx": "view-outfits", style: { marginLeft: gap, alignSelf: "center" }, onclick: () => go(s, "openOutfits") }, "View outfits");

/** Without ROXTRA's Currently Wearing (profile.wearing off) the button goes after Roblox's own heading. The "..." menu item is added when that menu opens. */
export function viewOutfits(s: Settings) {
  if (!uid || s["profile.viewOutfits"] === false) return;
  if (!s["profile.wearing"]) void waitFor(".profile-currently-wearing h2").then((h2) => h2?.after(outfitsButton(s, "12px")));
  document.addEventListener("click", (e) => { if ((e.target as Element | null)?.closest?.("#user-profile-header-contextual-menu-button")) go(s, "menuItem"); }, true);
}
