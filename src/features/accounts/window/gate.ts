// Roblox's own two "Switch Accounts" entries: the item in the gear menu and the arrow beside your name in the sidebar. A real press on one
// opens our window instead. Nothing else on the page can: a page script could lay a look-alike under the cursor, or press by itself.
import type { Ctx } from "../../../core";

const GEAR = "#navbar-settings button", ARROW = "#left-navigation-container nav li > button";
const lang = () => document.documentElement.lang;

function isGearItem(el: Element): boolean {
  const gear = document.querySelector(GEAR), menu = gear?.getAttribute("data-state") === "open" && document.getElementById(gear.getAttribute("aria-controls") ?? "");
  if (!menu || !menu.contains(el) || el.getAttribute("role") !== "menuitem") return false;
  if (/^switch accounts?$/i.test((el.textContent ?? "").trim())) return true;
  if (/^(en|$)/i.test(lang())) return false;
  const last = [...menu.querySelectorAll("[role=menuitem]")].slice(-2); // other languages: the button right before Logout; what is above are links
  return last.length === 2 && last[0] === el && last.every((x) => x.tagName === "BUTTON");
}
function isArrow(el: Element): boolean {
  if (el.matches(":disabled,[aria-disabled=true]") || !el.querySelector(".icon-regular-chevron-small-down") || !el.parentElement?.querySelector('a[href*="/users/"][href*="/profile"]')) return false;
  const label = el.getAttribute("aria-label") ?? "";
  if (/^(en|fr|$)/i.test(lang())) return /^(switch accounts|changer de compte)$/i.test(label);
  return !!label && el.parentElement.querySelector("button") === el; // other languages: by its place, the first button beside the profile link
}

/** `load` gives what opens the window: `open(back, closed)` gives the way to close it, `closed` runs when it is gone. The result closes it. */
export function gate(ctx: Pick<Ctx, "on" | "after" | "undo">, load: () => Promise<(back: HTMLElement | null, closed: () => void) => () => void>): () => void {
  let shut: (() => void) | null = null, opening = false;
  const take = (e: Event) => {
    if (!e.isTrusted || !chrome.runtime?.id) return; // no id: the extension was updated under this tab, so nothing could open
    if (e instanceof KeyboardEvent && e.key !== "Enter" && e.key !== " ") return;
    if (e.type === "pointerup" && (e as PointerEvent).button !== 0) return;
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>("button,[role=menuitem]") : null;
    if (!el || el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) === false) return;
    const arrow = el.matches(ARROW);
    if (!(arrow ? isArrow(el) : isGearItem(el))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (opening || shut) return;
    opening = true;
    // after this press is over: its own click must not land on the window, and the menu gives the focus back first
    ctx.after(30, () => void load().then((open) => {
      const gear = document.querySelector<HTMLElement>(GEAR);
      if (gear?.getAttribute("data-state") === "open") gear.click();
      ctx.after(30, () => { opening = false; shut = open(arrow ? el : gear, () => { shut = null; }); });
    }, () => { opening = false; el.click(); })); // no window: the gear menu is still open, and a script's click passes this gate to Roblox's own switcher
  };
  // pointerup and keydown too: the menu turns those into a click of its own, which would reach Roblox's switcher
  for (const type of ["click", "pointerup", "keydown"]) ctx.on(window, type, take, { capture: true });
  const close = () => shut?.();
  ctx.undo(close);
  return close;
}
