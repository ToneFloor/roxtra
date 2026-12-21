import type { OpenPopover, Tooltip } from "./api";
import { attr, focused, h, uid } from "./dom";
import { float, hide, show } from "./float";
import { use } from "./style";

const CSS = `
.k-fl.k-tip{padding:6px 10px;border-radius:var(--rx-r1);background:var(--rx-text-strong);color:var(--rx-surface-0);font-size:12px;line-height:16px;box-shadow:none;max-width:260px;overflow-wrap:anywhere}
.k-fl.k-pp{padding:16px;min-width:200px}`;

let lastHid = 0; // moving along a row of buttons: after the first, the next one comes at once

export const tooltip: Tooltip = (anchor, text) => {
  let el: HTMLElement | null = null, t = 0;
  const keys = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); off(); } };
  const on = () => {
    const words = typeof text === "function" ? text() : text;
    if (el || !words || !anchor.isConnected) return;
    use(CSS);
    el = h("div", { class: "k-tip", role: "tooltip", id: uid() }, words);
    // stays while the pointer is on it, so long texts can be read and zoomed
    el.addEventListener("pointerenter", () => clearTimeout(t));
    el.addEventListener("pointerleave", () => later(off, 80));
    show(el, anchor, { side: "up", middle: true, passive: true });
    if (words !== anchor.getAttribute("aria-label")) attr(anchor, "aria-describedby", el.id);
    addEventListener("keydown", keys, true);
  };
  const off = () => {
    clearTimeout(t);
    if (!el) return;
    removeEventListener("keydown", keys, true);
    attr(anchor, "aria-describedby", null);
    hide(el, anchor); el = null; lastHid = performance.now();
  };
  const later = (f: () => void, ms: number) => { clearTimeout(t); t = window.setTimeout(f, ms); };
  anchor.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") later(on, performance.now() - lastHid < 300 ? 0 : 400); });
  anchor.addEventListener("pointerleave", () => later(off, 80));
  anchor.addEventListener("focus", () => { if (anchor.matches(":focus-visible")) on(); });
  anchor.addEventListener("blur", off);
  anchor.addEventListener("pointerdown", off);
};

export const openPopover: OpenPopover = (anchor, o) => {
  use(CSS);
  const el = h("div", { class: "k-pp", role: "dialog", "aria-label": o.label, tabindex: -1 }, o.body);
  const stops = () => [...el.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),textarea,a[href],[tabindex='0']")].filter((s) => s.tabIndex >= 0 && s.checkVisibility());
  el.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const all = stops(), edge = e.shiftKey ? all[0] : all.at(-1), now = focused(el);
    if (!all.length || now === edge || now === el) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0])?.focus(); }
  });
  return float(anchor, el, { popup: "dialog", side: o.side, focus: () => (stops()[0] ?? el).focus({ preventScroll: true }) });
};
