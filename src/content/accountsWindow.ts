// The "Switch Accounts" window: an ES module (content/accounts-ui.js) that accountsLauncher.ts (always-on, coreidle) imports
// with import() once `accounts.enabled` is seen on. The window's body is an extension page in an iframe (options/switcher.ts);
// this module holds no account data either.
import { closeAnimated, h, injectStyle } from "../shared/dom";

const ID = "rx-acct-switcher";
const CSS = `#${ID}{position:fixed;inset:0;z-index:1050;display:grid;place-items:center;overflow-y:auto;padding:var(--padding-medium,12px);background:var(--color-common-backdrop,rgba(0,0,0,.5));animation:rx-fade-in var(--rx-dur-2,180ms)}
#${ID} .rx-as-card{position:relative;width:100%;max-width:400px;background:var(--color-surface-100,var(--rx-surface-1));color:var(--color-content-emphasis,var(--rx-text-strong));border:var(--stroke-standard,1px) solid var(--color-stroke-muted,var(--rx-line));border-radius:var(--radius-large,12px);animation:rx-pop-in var(--rx-dur-2,180ms)}
#${ID} h1{margin:0;padding:24px 64px 12px 24px;font:var(--typography-heading-small-font,700 20px/1.4 "Builder Sans",system-ui,sans-serif);color:inherit}
@media(max-width:383px){#${ID} h1{padding-left:16px}}
#${ID} .rx-as-x{position:absolute;top:16px;right:16px;display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:none;color:inherit;cursor:pointer}
#${ID} .rx-as-x:hover{background:var(--color-state-hover,var(--rx-hover))}
#${ID} .rx-as-x:focus-visible{outline:2px solid currentColor;outline-offset:-2px}
#${ID} iframe{display:block;width:100%;height:180px;max-height:calc(100dvh - 110px);border:0;border-radius:0 0 var(--radius-large,12px) var(--radius-large,12px);color-scheme:normal}
#${ID}#${ID} iframe{pointer-events:auto!important}`; // the id twice: it must beat Streamer mode's blur rule (shared/streamer.ts)

const tell = async (open: boolean, token?: string) => { try { await chrome.runtime.sendMessage({ type: "rx-acct-window", open, ...(token ? { token } : {}) }); } catch { /* the page inside says what is wrong */ } };

/** Open the window; returns its close function. `closed` runs once it is shut (by either side). */
export function open(back: HTMLElement | null, closed: () => void): () => void {
  let unmount: (() => void) | null = null;
  injectStyle(ID + "-style", CSS);
  const src = chrome.runtime.getURL("options/switcher.html");
  const frame = h("iframe", { title: "Your accounts" });
  const x = h("button", { type: "button", class: "rx-as-x", "aria-label": "Close", onclick: () => unmount?.() });
  x.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg>';
  const turn = (to: HTMLElement) => h("div", { tabindex: "0", onfocus: () => to.focus() }); // Tab past either end comes back into the window
  const card = h("div", { class: "rx-as-card", role: "dialog", "aria-modal": "true", "aria-labelledby": ID + "-title" }, h("h1", { id: ID + "-title" }, "Switch Accounts"), turn(frame), x, frame, turn(x));
  const box = h("div", { id: ID }, card);
  const off = new AbortController(), opt = { signal: off.signal, capture: true };
  box.addEventListener("pointerdown", (e) => { if (e.target === box) unmount?.(); });
  // A fresh secret per window: the worker answers only the switcher frame that sends it back. It goes to the frame by postMessage,
  // addressed to the extension's origin, so roblox.com's scripts never see it (they share this DOM, so a URL parameter would leak).
  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  // the empty frame fires its own load before src is set: only the switcher page gets the token
  frame.addEventListener("load", () => { if (!frame.getAttribute("src")) return; frame.contentWindow?.postMessage({ rxAcct: 1, token }, new URL(src).origin); frame.focus(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopImmediatePropagation(); unmount?.(); } }, opt);
  addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow || e.origin !== new URL(src).origin || e.data?.rxAcct !== 1) return;
    if (e.data.close === true) unmount?.();
    else if (Number.isFinite(e.data.h)) frame.style.height = Math.min(2000, Math.max(40, e.data.h)) + "px";
  }, opt);
  addEventListener("pagehide", () => unmount?.(), opt); // coming back with the Back button must not show a window the worker forgot
  // The page (it shares the DOM) removes or moves the window, or swaps the frame inside it: the window is over, and the worker
  // forgets it. Only the two parents are observed (childList, no subtree), so the rest of the page costs nothing.
  const gone = new MutationObserver(() => { if (box.parentNode !== document.body || frame.parentNode !== card || !box.isConnected) unmount?.(); });
  off.signal.addEventListener("abort", () => gone.disconnect());
  const scroll = document.documentElement.style.overflow;
  document.documentElement.style.overflow = "hidden";
  unmount = () => {
    unmount = null; closed(); off.abort(); document.documentElement.style.overflow = scroll;
    if (box.isConnected) closeAnimated(box, { remove: true, backdrop: true }); back?.focus();
    void tell(false);
  };
  document.body.append(box);
  gone.observe(document.body, { childList: true }); gone.observe(document.documentElement, { childList: true }); gone.observe(card, { childList: true });
  // the page inside must match this card whatever theme is on, so follow the card's real text color
  const rgb = getComputedStyle(box.firstElementChild!).color.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  // the worker answers the page inside only in a tab where this script said the window is open
  void tell(true, token).then(() => { if (unmount) frame.src = src + "?t=" + (rgb[0] + rgb[1] + rgb[2] > 384 ? "dark" : "light"); });
  return () => unmount?.();
}
