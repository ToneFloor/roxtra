// The switcher's window: our own page in a frame (pages/switcher.ts). This file holds no account data and can't ask for any; the worker answers
// only that page. Loaded when somebody opens it.
import { h } from "../../../core";
import { failed, skeleton } from "../../../ui/flow.shared";
import { openDialog, unzoom } from "../../../ui/window.shared";
import { tellWindow } from "../link";

/** `closed` runs when it is gone. The result closes it. */
export function open(back: HTMLElement | null, closed: () => void): () => void {
  const src = chrome.runtime.getURL("options/switcher.html"), own = new URL(chrome.runtime.getURL("/")), origin = `${own.protocol}//${own.host}`;
  // A fresh secret per window. The worker answers only the frame that sends it back, so a page that frames our switcher by itself gets nothing.
  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const frame = h("iframe", { title: "Your accounts", "data-rx-first": true }), rows = h("div", { class: "rows" }, [1, 2, 3].map(() => h("div", null, skeleton("circle", { width: 48 }), skeleton("text")))), off = new AbortController(), o = { signal: off.signal, capture: true };
  back?.focus({ preventScroll: true }); // the window gives the focus back to what has it now
  const win = openDialog({
    title: "Switch Accounts", size: "s", closed: true,
    css: ".k-wn>.k-bd{position:relative;padding:0;overflow:hidden}.rows{position:absolute;inset:0;padding:0 16px}.rows>:not(.k-fa){display:flex;align-items:center;gap:var(--rx-s3);min-height:64px;padding:var(--rx-s2)}.rows>:not(.k-fa)>:last-child{width:45%}.rows>.k-fa{padding:var(--rx-s2)}iframe{position:relative;display:block;width:100%;height:min(360px,calc(100dvh - 120px));border:0;border-radius:0 0 var(--rx-r3) var(--rx-r3);color-scheme:normal}",
    // never a filter or a fade on the frame: a confirm inside it would refuse every press. Names are masked inside. Tab past the end comes back to the Close button
    body: [rows, frame, h("div", { tabindex: 0, onfocus: () => win.el.querySelector<HTMLElement>("header button")?.focus() })],
    onClose: () => { off.abort(); closed(); void tellWindow(false); },
  });
  win.root.host.id = "rx-acct-switcher";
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
    rows.remove(); // the page inside draws its own
    frame.focus();
  }, o);
  addEventListener("message", (e) => { if (e.source === frame.contentWindow && e.origin === origin && e.data?.rxAcct === 1 && e.data.close === true) win.close(); }, o);
  addEventListener("pagehide", win.close, o); // coming back with the Back button must not show a window the worker forgot
  const [r = 0, g = 0, b = 0] = getComputedStyle(win.body).color.match(/[\d.]+/g)?.map(Number) ?? [];
  // the worker answers the page inside only once it knows about this window
  const wait = [...rows.childNodes], tell = (): void => void tellWindow(true, token).then((known) => {
    if (off.signal.aborted) return;
    frame.style.visibility = known === undefined ? "hidden" : ""; // it still gives the window its height
    if (known === undefined) return rows.replaceChildren(failed("Couldn't load your accounts.", null, () => { rows.replaceChildren(...wait); tell(); }));
    frame.src = `${src}?t=${r + g + b > 384 ? "dark" : "light"}`;
  });
  tell();
  return win.close;
}
