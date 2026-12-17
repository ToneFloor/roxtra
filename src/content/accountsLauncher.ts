// Takes over Roblox's own "Switch Accounts" entry while `accounts.enabled` is on: a real click on it opens ROXTRA's switcher in a
// Roblox-style window instead. With the setting off every listener returns at once and Roblox's entry works as before.
// This script holds no account data and cannot ask for any: the window's body is an extension page in an iframe
// (options/switcher.ts), and only that page may talk to the worker. Folded into the always-on coreidle bundle; the window itself
// is accountsWindow.ts (content/accounts-ui.js), imported once the setting is seen on, so it is ready before the first click.
import { loadSettings, watchSettings } from "../shared/settingsCore";

const ID = "rx-acct-switcher";
const GEAR = "#navbar-settings button";

let on = false;
let unmount: (() => void) | null = null;
let opening = false;
type Win = { open: (back: HTMLElement | null, closed: () => void) => () => void };
let win: Promise<Win | null> | null = null;
let ready: Win | null = null; // the loaded window module: until then (or if it fails) Roblox's own entry keeps working
const loadWin = () => (win ??= (import(/* @vite-ignore */ chrome.runtime.getURL("content/accounts-ui.js")) as Promise<Win>)
  .then((m) => (ready = m), (e) => { console.warn("[Roxtra] account switcher failed to load", e); win = null; return null; }));

/** Roblox's "Switch Accounts" control under this event, if any. Never one of ROXTRA's own gear items. */
function switchItem(t: EventTarget | null): Element | null {
  const el = t instanceof Element ? t.closest("button,[role=menuitem]") : null;
  if (!el || el.closest(`[data-rx-gear],[data-rx-gear-creator],#${ID}`)) return null;
  if (/^switch accounts?$/i.test((el.textContent ?? "").trim())) return el;
  if (/^(en|$)/i.test(document.documentElement.lang)) return null;
  // other languages: in the gear menu it is the button right before Logout, the last item (the items above are links)
  const menu = document.getElementById(document.querySelector(GEAR)?.getAttribute("aria-controls") ?? "");
  const last = menu ? [...menu.querySelectorAll("[role=menuitem]")].slice(-2) : [];
  return last.length === 2 && last[0] === el && last.every((x) => x.tagName === "BUTTON") ? el : null;
}

function take(e: Event) {
  // only take the press when the window can really open; no module, or the extension was reloaded under this tab: Roblox's own runs
  if (!on || !e.isTrusted || !ready || !chrome.runtime?.id) return;
  if (e instanceof KeyboardEvent && e.key !== "Enter" && e.key !== " ") return;
  if (e.type === "pointerup" && (e as PointerEvent).button !== 0) return;
  if (!switchItem(e.target)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (opening || unmount) return;
  opening = true;
  // after this press is over, so its own click cannot land on the new window and the menu's focus return comes first
  setTimeout(() => {
    const gear = document.querySelector<HTMLElement>(GEAR);
    if (gear?.getAttribute("data-state") === "open") gear.click();
    setTimeout(() => {
      opening = false;
      if (on && !unmount) unmount = ready!.open(gear, () => { unmount = null; });
    }, 30);
  }, 30);
}

const set = (s: Record<string, unknown>) => { on = s["accounts.enabled"] === true; if (on) void loadWin(); else unmount?.(); };
// pointerup and keydown too: the menu turns those into a click() of its own, which would reach Roblox's switcher
for (const type of ["click", "pointerup", "keydown"]) addEventListener(type, take, true);
void loadSettings().then(set);
watchSettings(set);
