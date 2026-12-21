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

export const real: Real = (e, min) => e.isTrusted && e.currentTarget instanceof Element && seen(e.currentTarget, min);

export const mask: Mask = (el) => { el.setAttribute("data-rx-private", ""); return el; };
