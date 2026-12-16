// Takes over Roblox's own "Switch Accounts" entry while `accounts.enabled` is on: a real click on it opens ROXTRA's switcher in a
// Roblox-style window instead. With the setting off every listener returns at once and Roblox's entry works as before.
// This script holds no account data and cannot ask for any: the window's body is an extension page in an iframe
// (options/switcher.ts), and only that page may talk to the worker. Folded into the always-on coreidle bundle.
import { closeAnimated, h, injectStyle } from "../shared/dom";
import { loadSettings, watchSettings } from "../shared/settingsCore";

const ID = "rx-acct-switcher";
const GEAR = "#navbar-settings button";
const CSS = `#${ID}{position:fixed;inset:0;z-index:1050;display:grid;place-items:center;overflow-y:auto;padding:var(--padding-medium,12px);background:var(--color-common-backdrop,rgba(0,0,0,.5));animation:rx-fade-in var(--rx-dur-2,180ms)}
#${ID} .rx-as-card{position:relative;width:100%;max-width:400px;background:var(--color-surface-100,var(--rx-surface-1));color:var(--color-content-emphasis,var(--rx-text-strong));border:var(--stroke-standard,1px) solid var(--color-stroke-muted,var(--rx-line));border-radius:var(--radius-large,12px);animation:rx-pop-in var(--rx-dur-2,180ms)}
#${ID} h1{margin:0;padding:24px 64px 12px 24px;font:var(--typography-heading-small-font,700 20px/1.4 "Builder Sans",system-ui,sans-serif);color:inherit}
#${ID} .rx-as-x{position:absolute;top:16px;right:16px;display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:none;color:inherit;cursor:pointer}
#${ID} .rx-as-x:hover{background:var(--color-state-hover,var(--rx-hover))}
#${ID} .rx-as-x:focus-visible{outline:2px solid currentColor;outline-offset:-2px}
#${ID} iframe{display:block;width:100%;height:180px;max-height:calc(100dvh - 110px);border:0;border-radius:0 0 var(--radius-large,12px) var(--radius-large,12px);color-scheme:normal}
#${ID}#${ID} iframe{pointer-events:auto!important}`; // the id twice: it must beat Streamer mode's blur rule (shared/streamer.ts)

let on = false;
let unmount: (() => void) | null = null;
let opening = false;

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
  if (!on || !e.isTrusted) return;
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
    setTimeout(() => { opening = false; mount(gear); }, 30);
  }, 30);
}

const tell = async (open: boolean) => { try { await chrome.runtime.sendMessage({ type: "rx-acct-window", open }); } catch { /* the page inside says what is wrong */ } };

function mount(back: HTMLElement | null) {
  injectStyle(ID + "-style", CSS);
  const src = chrome.runtime.getURL("options/switcher.html");
  const frame = h("iframe", { title: "Your accounts" });
  const x = h("button", { type: "button", class: "rx-as-x", "aria-label": "Close", onclick: () => unmount?.() });
  x.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>';
  const turn = (to: HTMLElement) => h("div", { tabindex: "0", onfocus: () => to.focus() }); // Tab past either end comes back into the window
  const box = h("div", { id: ID }, h("div", { class: "rx-as-card", role: "dialog", "aria-modal": "true", "aria-labelledby": ID + "-title" }, h("h1", { id: ID + "-title" }, "Switch Accounts"), turn(frame), x, frame, turn(x)));
  const off = new AbortController(), opt = { signal: off.signal, capture: true };
  box.addEventListener("pointerdown", (e) => { if (e.target === box) unmount?.(); });
  frame.addEventListener("load", () => frame.focus());
  addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopImmediatePropagation(); unmount?.(); } }, opt);
  addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow || e.origin !== new URL(src).origin || e.data?.rxAcct !== 1) return;
    if (e.data.close === true) unmount?.();
    else if (Number.isFinite(e.data.h)) frame.style.height = Math.min(2000, Math.max(40, e.data.h)) + "px";
  }, opt);
  addEventListener("pagehide", () => unmount?.(), opt); // coming back with the Back button must not show a window the worker forgot
  const scroll = document.documentElement.style.overflow;
  document.documentElement.style.overflow = "hidden";
  unmount = () => {
    unmount = null; off.abort(); document.documentElement.style.overflow = scroll;
    closeAnimated(box, { remove: true, backdrop: true }); back?.focus();
    void tell(false);
  };
  document.body.append(box);
  // the page inside must match this card whatever theme is on, so follow the card's real text color
  const rgb = getComputedStyle(box.firstElementChild!).color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  // the worker answers the page inside only in a tab where this script said the window is open
  void tell(true).then(() => { frame.src = src + "?t=" + (rgb[0] + rgb[1] + rgb[2] > 384 ? "dark" : "light"); });
}

const set = (s: Record<string, unknown>) => { on = s["accounts.enabled"] === true; if (!on) unmount?.(); };
// pointerup and keydown too: the menu turns those into a click() of its own, which would reach Roblox's switcher
for (const type of ["click", "pointerup", "keydown"]) addEventListener(type, take, true);
void loadSettings().then(set);
watchSettings(set);
