// Roblox's "Switch Accounts" opens ROXTRA's switcher. Loaded when the pointer or the focus reaches one of the two entries; until then, or if it
// can't load, Roblox's own switcher opens. This file holds no account data and can't ask for any: the window's content is our own page in a
// frame (pages/switcher.ts), and the worker answers only that page.
import type { Feature, Start } from "../../../core";
import { h } from "../../../core";
import { openDialog, unzoom } from "../../../ui/window.shared";
import { tellWindow } from "../link";
import { gate } from "./gate";

export const feature: Feature = { on: "accounts.enabled", pages: "*", when: { hover: "#navbar-settings,#left-navigation-container li>button" } }; // short: this line is part of every page

const ID = "rx-acct-switcher";
let shut: (() => void) | null = null;

function open(back: HTMLElement | null, closed: () => void): () => void {
  const src = chrome.runtime.getURL("options/switcher.html"), own = new URL(chrome.runtime.getURL("/")), origin = `${own.protocol}//${own.host}`;
  // A fresh secret per window. The worker answers only the frame that sends it back, so a page that frames our switcher by itself gets nothing.
  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const frame = h("iframe", { title: "Your accounts", "data-rx-first": true }), off = new AbortController(), o = { signal: off.signal, capture: true };
  back?.focus({ preventScroll: true }); // the window gives the focus back to what has it now
  const win = openDialog({
    title: "Switch Accounts", size: "s", closed: true,
    css: ".k-wn>.k-bd{padding:0;overflow:hidden}iframe{display:block;width:100%;height:min(360px,calc(100dvh - 120px));border:0;border-radius:0 0 var(--rx-r3) var(--rx-r3);color-scheme:normal}",
    // never a filter or a fade on the frame: a confirm inside it would refuse every press. Names are masked inside. Tab past the end comes back to the Close button
    body: [frame, h("div", { tabindex: 0, onfocus: () => win.el.querySelector<HTMLElement>("header button")?.focus() })],
    onClose: () => { shut = null; off.abort(); closed(); void tellWindow(false); },
  });
  win.root.host.id = ID;
  shut = win.close;
  let loads = 0;
  // Every frame: the page can zoom our window to nothing, and the frame inside can't see that. So we undo it and tell the frame how it stands; the
  // secret comes along, so the page can't say it for us. Addressed to our page: Roblox's scripts never see it.
  const beat = () => {
    if (off.signal.aborted) return;
    requestAnimationFrame(beat);
    const full = !unzoom(win.root.host, frame) && frame.getBoundingClientRect().width > 0.9 * Math.min(400, innerWidth - 24);
    if (loads) frame.contentWindow?.postMessage({ rxAcct: 1, token, full }, origin);
  };
  beat();
  frame.addEventListener("load", () => {
    if (!frame.getAttribute("src")) return; // the empty frame
    if (loads++) return win.close(); // something else was loaded into it, or the page moved the window
    frame.focus();
  }, o);
  addEventListener("message", (e) => { if (e.source === frame.contentWindow && e.origin === origin && e.data?.rxAcct === 1 && e.data.close === true) win.close(); }, o);
  addEventListener("pagehide", win.close, o); // coming back with the Back button must not show a window the worker forgot
  const [r = 0, g = 0, b = 0] = getComputedStyle(win.body).color.match(/[\d.]+/g)?.map(Number) ?? [];
  // the worker answers the page inside only once it knows about this window
  void tellWindow(true, token).then(() => { if (!off.signal.aborted) frame.src = `${src}?t=${r + g + b > 384 ? "dark" : "light"}`; });
  return win.close;
}

export const start: Start = (ctx) => {
  if (chrome.extension?.inIncognitoContext) return; // saved accounts belong to normal windows
  gate(ctx, open);
  ctx.each(`#${ID}`, () => () => shut?.()); // the page threw the window out: it is over, and the worker forgets it
};
