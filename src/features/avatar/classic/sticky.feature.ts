// The preview column of Roblox's own editor stays on screen while the items scroll. Plain CSS (position: sticky), nothing runs on scroll. A column
// taller than the window (small screens, the quick tools of side.feature.ts) scrolls by itself, so nothing in it gets out of reach. Not with
// avatar.aved: that fills the same column with a 3D view and lists of its own.
// Derived from RoValra (GPL-3.0) src/content/features/avatar/R6Warning.js (stickyAvatarEnabled) @4c2206d, https://github.com/NotValra/RoValra. Written new for Roxtra.
import type { Feature, Start } from "../../../core";

const PIN = "data-rx-pin", GAP = 8;
export const feature: Feature = { on: { all: ["avatar.stickyPreview", { id: "avatar.aved", not: true }] }, pages: ["avatar"], when: { near: "#avatar-react-container" } };

export const start: Start = (ctx) => {
  ctx.style(`[${PIN}]{position:sticky;top:var(--rx-pin);align-self:flex-start}
[${PIN}=tall]{max-height:calc(100vh - var(--rx-pin) - ${GAP}px);overflow:hidden auto;scrollbar-width:thin}`);
  ctx.each(".left-wrapper", (left: HTMLElement) => {
    const column = left.closest<HTMLElement>(".left-wrapper-placeholder") ?? left; // the one whose neighbour is the grid: it can travel all the way down
    const fit = () => ctx.frame(() => {
      const pos = getComputedStyle(left).position, theirs = pos === "fixed" || (pos === "sticky" && !left.hasAttribute(PIN)); // Roblox pins it itself, maybe only once you scroll
      const right = document.querySelector(".right-wrapper")?.getBoundingClientRect(), head = document.querySelector("#header, .rbx-header");
      const top = (head && getComputedStyle(head).position === "fixed" ? head.getBoundingClientRect().bottom : 0) + GAP;
      return { top, beside: !theirs && !!right?.width && right.left >= column.getBoundingClientRect().right - 1, tall: left.scrollHeight > innerHeight - top - GAP };
    }, ({ top, beside, tall }) => {
      if (!beside) return column.removeAttribute(PIN); // theirs, or under each other: it would cover the items
      if (column.style.getPropertyValue("--rx-pin") !== `${top}px`) column.style.setProperty("--rx-pin", `${top}px`);
      if (column.getAttribute(PIN) !== (tall ? "tall" : "")) column.setAttribute(PIN, tall ? "tall" : "");
    });
    const size = new ResizeObserver(fit), look = new MutationObserver(fit), stop = new AbortController();
    size.observe(left); size.observe(document.documentElement); look.observe(left, { attributes: true, attributeFilter: ["class", "style"] });
    addEventListener("resize", fit, { signal: stop.signal });
    return () => { size.disconnect(); look.disconnect(); stop.abort(); column.removeAttribute(PIN); column.style.removeProperty("--rx-pin"); };
  });
};
