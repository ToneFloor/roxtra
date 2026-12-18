// In-page entry points for ROXTRA launchers (the preferred fix for floating pills that sat on Roblox's chat): put the launcher
// next to the page title or inside Roblox's own toolbar, styled like Roblox's own outlined pill buttons. Only when no spot shows up
// does it float, through shared/dock.ts, loaded as its own lazy module (content/dock.js) so page bundles carry only this file.
import { injectStyle, waitFor } from "./dom";
import type { Side } from "./dock";

const CSS = `.rx-inpage{position:static!important;inset:auto!important;z-index:auto!important;transform:none!important;display:block;margin:8px 0 12px!important}
.rx-inpage[hidden]{display:none!important}
.rx-inpage>.rx-panel{width:auto!important;max-width:none!important;box-shadow:var(--rx-shadow-1)!important}
:is(.rx-pagebtn,.rx-inpage>.rx-pill){display:inline-flex!important;align-items:center;height:32px;padding:0 14px!important;border:1px solid var(--rx-line-strong)!important;border-radius:var(--rx-pill)!important;background:none!important;color:var(--rx-text-strong)!important;font:700 14px/1 var(--rx-font)!important;white-space:nowrap;box-shadow:none!important;cursor:pointer;transform:none!important}
.rx-pagebtn.rx-inpage{flex:none;margin:0!important}
:is(.rx-pagebtn,.rx-inpage>.rx-pill):hover{background:var(--rx-hover)!important}
:is(.rx-pagebtn,.rx-inpage>.rx-pill):active{background:var(--rx-press)!important}`;

/** Float `el` on `side` through the lazy dock module (clear of Roblox's chat, the left menu and other ROXTRA floaters). */
export function dockLater(el: HTMLElement, side: Side = "right"): void {
  el.classList.remove("rx-inpage");
  (import(/* @vite-ignore */ chrome.runtime.getURL("content/dock.js")) as Promise<typeof import("./dock")>)
    .then((m) => m.dock(el, side))
    .catch(() => { if (!el.isConnected) document.body.append(el); }); // extension reloaded: at least keep it reachable
}

const released = new WeakSet<Element>();
/** ROXTRA removed `el` on purpose (feature turned off, tab left): `inPage` must not put it back. */
export function release(el: Element | null | undefined): void { if (el) released.add(el); }

/** Put `el` in the page at `at` (first match; `where` relative to it, default right after it). When `at` is not there after `grace`
 *  ms (default 1200), `el` floats on `side` meanwhile, and still moves into the page if `at` shows up before `wait` ms (default 8000).
 *  Roblox's React pages can re-render and drop foreign nodes: when both `el` and its anchor left the page, it is put back (checked
 *  on hashchange and three times shortly after mounting, not polled). */
export function inPage(el: HTMLElement, opts: { at: string; where?: InsertPosition; side?: Side; wait?: number; grace?: number }): Promise<"page" | "dock"> {
  injectStyle("roxtra-inpage", CSS);
  const where = opts.where ?? "afterend";
  released.delete(el);
  let cur: HTMLElement | null = null;
  const put = (a: HTMLElement) => { cur = a; el.classList.remove("rx-docked"); el.classList.add("rx-inpage"); a.insertAdjacentElement(where, el); };
  const grace = setTimeout(() => { if (!cur && !released.has(el)) dockLater(el, opts.side ?? "right"); }, opts.grace ?? 1200);
  return waitFor<HTMLElement>(opts.at, opts.wait ?? 8000).then((anchor) => {
    clearTimeout(grace);
    if (released.has(el)) return "dock" as const;
    if (!anchor) { if (!el.isConnected) dockLater(el, opts.side ?? "right"); return "dock" as const; }
    put(anchor);
    const again = () => {
      if (el.isConnected || cur?.isConnected || released.has(el)) return;
      const a = document.querySelector<HTMLElement>(opts.at);
      if (a) put(a);
    };
    addEventListener("hashchange", () => setTimeout(again, 300));
    for (const ms of [2500, 6000, 12000]) setTimeout(again, ms);
    return "page" as const;
  });
}
