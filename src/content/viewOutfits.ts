// The "View outfits" dialog on profiles. NOT a content script: an ES module that content/profileOutfits.ts import()s on the
// first click of its button or menu item. The panel is the Inventory section's Outfits tab (shared/outfitView.ts).
import { h, injectStyle, closeAnimated, waitFor } from "../shared/dom";
import { icon } from "../shared/icons";
import { buildOutfitsPanel, OUTFIT_CSS } from "../shared/outfitView";
import { AVATAR_CSS, CATS_CSS } from "../shared/avatarView";

const CSS = `
.rx-vo-ov{position:fixed;inset:0;z-index:100000;display:flex;align-items:flex-start;justify-content:center;padding:8vh 12px 0;background:var(--rx-scrim);animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-vo-box{box-sizing:border-box;width:min(900px,100%);max-height:84vh;overflow:auto;overscroll-behavior:contain;padding:16px 20px 20px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);border:1px solid var(--rx-line);box-shadow:var(--rx-shadow-2);font:14px/1.4 var(--rx-font);animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
.rx-vo-head{display:flex;align-items:center;gap:8px;margin-bottom:12px}
.rx-vo-head h2{margin:0;font-size:20px;font-weight:700;color:var(--rx-text-strong)}
.rx-vo-x{margin-left:auto;display:inline-flex;border:0;background:none;color:inherit;cursor:pointer;padding:4px;border-radius:50%}
.rx-vo-x:hover{background:var(--rx-hover)}
`;
let dialog: HTMLElement | null = null;
export function openOutfits(uid: number, prices: boolean): void {
  injectStyle("rx-vo-panel", `${CSS}${CATS_CSS}${AVATAR_CSS}${OUTFIT_CSS}`);
  if (dialog?.isConnected) return;
  const panel = buildOutfitsPanel({ uid, showPrices: () => prices, onLabel: () => {} });
  const close = () => { document.removeEventListener("keydown", esc, true); closeAnimated(dialog, { remove: true, backdrop: true }); };
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  const x = h("button", { type: "button", class: "rx-vo-x", "aria-label": "Close", onclick: close }, icon("close", 18));
  dialog = h("div", { class: "rx-vo-ov", "data-rx": "outfits-dialog", onclick: (e: Event) => { if (e.target === dialog) close(); } },
    h("div", { class: "rx-vo-box", role: "dialog", "aria-modal": "true", "aria-label": "Outfits" }, h("div", { class: "rx-vo-head" }, h("h2", null, "Outfits"), x), panel.el));
  document.body.append(dialog);
  document.addEventListener("keydown", esc, true);
  panel.ensureLoaded();
  x.focus({ preventScroll: true });
}


/** "View outfits" at the end of the profile's "..." menu, cloned from Roblox's first item so it looks the same. The menu exists only while open. */
export async function menuItem(uid: number, prices: boolean): Promise<void> {
  const first = await waitFor<HTMLElement>('[role="menu"] [role="menuitem"]', 2000);
  if (!first?.parentElement || first.parentElement.querySelector("[data-rx=vo-item]")) return;
  first.parentElement.append(h("button", { type: "button", role: "menuitem", class: first.className, "data-rx": "vo-item", tabindex: "-1", style: { width: "100%" },
    onclick: () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); openOutfits(uid, prices); } }, "View outfits")); // Escape lets Roblox close its menu
}
