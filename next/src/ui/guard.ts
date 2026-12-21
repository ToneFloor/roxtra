import type { Mask, Real, Seen } from "./api";

const up = (el: Element): Element | null => el.assignedSlot ?? el.parentElement ?? ((el.getRootNode() as Partial<ShadowRoot>).host ?? null);

export const seen: Seen = (el, min = 0.5) => {
  if (!el.isConnected || !el.checkVisibility({ visibilityProperty: true })) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8 || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return false;
  let shown = 1;
  for (let e: Element | null = el; e; e = up(e)) {
    const cs = getComputedStyle(e);
    shown *= Number(cs.opacity);
    if (shown < min || cs.filter.includes("opacity(")) return false;
    if (e.matches(":modal,:popover-open")) break; // the top layer is drawn on its own: nothing above it in the tree can fade or hide it
  }
  return true;
};

/** Something that takes clicks lies over all five points: the user can't be looking at this control. */
function covered(el: Element): boolean {
  const all = el.getBoundingClientRect(), root = el.getRootNode() as Document | ShadowRoot;
  const left = Math.max(0, all.left), top = Math.max(0, all.top), w = Math.min(innerWidth, all.right) - left, hh = Math.min(innerHeight, all.bottom) - top; // the part inside the window
  return ![[0.5, 0.5], [0.15, 0.25], [0.85, 0.25], [0.15, 0.75], [0.85, 0.75]].some(([x = 0, y = 0]) => { const hit = root.elementFromPoint(left + w * x, top + hh * y); return !!hit && el.contains(hit); });
}

export const real: Real = (e, min) => e.isTrusted && e.currentTarget instanceof Element && seen(e.currentTarget, min) && !covered(e.currentTarget);

export const mask: Mask = (el, part) => { el.setAttribute("data-rx-private", part); el.style.filter = `var(--rx-mask-${part.replace(/[^a-z-]/gi, "")},none)`; return el; };
