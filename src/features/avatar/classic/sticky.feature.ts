// The preview in Roblox's own avatar editor stays in view while the items scroll. CSS keeps it there; this only decides whether, and how high.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: { all: ["avatar.stickyPreview", { id: "avatar.aved", not: true }] }, pages: ["avatar"], when: { near: "#avatar-react-container" } };

/** px under the top bar, and under the column. Eight: Roblox's own small step. */
const GAP = 8;
// data-rx-look takes only our `position` away for a moment, to see Roblox's: the column's own scroll stays where it is
// Roblox floats both columns, so the box around them is only as high as its title: a pinned column could not travel in it
const CSS = `[data-rx-pin]:not([data-rx-look]){position:sticky!important}
#avatar-react-container :has(>[data-rx-pin]){display:flow-root}
[data-rx-pin]{top:var(--rx-pin)!important;align-self:flex-start!important}
[data-rx-pin=tall]{box-sizing:border-box!important;max-height:calc(100vh - var(--rx-pin) - ${GAP}px)!important;overflow:hidden auto!important;scrollbar-width:thin}`;

export const start: Start = (ctx) => {
  ctx.style(CSS);
  const pins = (e: Element | null) => !!e && /fixed|sticky/.test(getComputedStyle(e).position);
  const checks = new Set<() => void>(), checkAll = () => { for (const run of checks) run(); };
  ctx.on(window, "resize", checkAll);
  ctx.each(".right-wrapper", () => { checkAll(); return checkAll; });
  ctx.each(".left-wrapper", (left) => {
    // the grid's neighbour: only that one can travel all the way down beside the items
    const col = left.closest<HTMLElement>(".left-wrapper-placeholder") ?? left, size = new ResizeObserver(() => check());
    const off = () => { col.removeAttribute("data-rx-pin"); col.style.removeProperty("--rx-pin"); };
    let waiting = false;
    const read = () => {
      waiting = false;
      col.setAttribute("data-rx-look", "");
      const theirs = pins(col) || pins(left);
      col.removeAttribute("data-rx-look");
      const items = document.querySelector(".right-wrapper"), bar = document.querySelector("#header,.rbx-header");
      for (const el of [items, bar]) if (el) size.observe(el);
      if (theirs || !items) return null;
      const a = col.getBoundingClientRect(), b = items.getBoundingClientRect();
      if (!a.width || !b.width || (b.left < a.right - 1 && b.right > a.left + 1)) return null; // under each other: it would cover the items
      const top = Math.round((pins(bar) ? Math.max(0, bar!.getBoundingClientRect().bottom) : 0) + GAP);
      return { top: `${top}px`, pin: col.scrollHeight + col.offsetHeight - col.clientHeight > innerHeight - top - GAP ? "tall" : "" };
    };
    const check = () => {
      if (waiting) return;
      waiting = true;
      ctx.frame(read, (to) => {
        if (!checks.has(check)) return;
        if (!to) { if (col.hasAttribute("data-rx-pin")) off(); return; }
        if (col.style.getPropertyValue("--rx-pin") !== to.top) col.style.setProperty("--rx-pin", to.top);
        if (col.getAttribute("data-rx-pin") !== to.pin) col.setAttribute("data-rx-pin", to.pin);
      });
    };
    const styled = new MutationObserver(check);
    for (const el of new Set([col, left])) { size.observe(el); styled.observe(el, { attributes: true, attributeFilter: ["class", "style"] }); }
    checks.add(check); check();
    return () => { checks.delete(check); size.disconnect(); styled.disconnect(); off(); };
  });
};
