import { hides, type Part } from "../core";
import type { Mask, Real, Seen, Tip, Tooltip } from "./api";

const up = (el: Element): Element | null => el.assignedSlot ?? el.parentElement ?? ((el.getRootNode() as Partial<ShadowRoot>).host ?? null);

export const seen: Seen = (el, min = 0.5) => {
  if (!el.isConnected || !el.checkVisibility({ visibilityProperty: true })) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8 || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return false;
  let shown = 1;
  for (let e: Element | null = el; e; e = up(e)) {
    const cs = getComputedStyle(e);
    shown *= Number(cs.opacity);
    for (const [, v] of cs.filter.matchAll(/opacity\(([\d.]+)\)/g)) shown *= Number(v);
    if (shown < min) return false;
    if (e.matches(":modal,:popover-open")) break; // the top layer is drawn on its own: nothing above it in the tree can fade or hide it
  }
  return true;
};

const hits = (el: Element, x: number, y: number) => { const hit = (el.getRootNode() as Document | ShadowRoot).elementFromPoint(x, y); return !!hit && el.contains(hit); };
/** Something that takes clicks lies over all five points: the user can't be looking at this control. */
function covered(el: Element): boolean {
  const all = el.getBoundingClientRect(), left = Math.max(0, all.left), top = Math.max(0, all.top), w = Math.min(innerWidth, all.right) - left, hh = Math.min(innerHeight, all.bottom) - top; // the part inside the window
  return ![[0.5, 0.5], [0.15, 0.25], [0.85, 0.25], [0.15, 0.75], [0.85, 0.75]].some(([x = 0, y = 0]) => hits(el, left + w * x, top + hh * y));
}

export const real: Real = (e, min) => {
  const el = e.currentTarget;
  if (!e.isTrusted || !(el instanceof Element) || !seen(el, min)) return false;
  const m = e as MouseEvent; // detail 0: a click made with the keyboard. A page can send a click from elsewhere to us with setPointerCapture, so the place counts
  return e.type === "click" && m.detail > 0 ? hits(el, m.clientX, m.clientY) : !covered(el);
};

/** Blurring an element does not blur its tooltip. The words are set when the pointer or the Tab key arrives, so a switch made after this was drawn counts too. */
export const tip: Tip = (el, part, text) => { el.onfocus = el.onpointerenter = (e: Event) => { const words = () => hides(part as Part) ? "" : text; if (later.hint) later.hint(el, words, e); else el.title = words(); }; return el; };
/** Filled in by the float part, which may load later or never. `hint`: what the browser would show as its own. */
export const later: { tooltip?: (anchor: HTMLElement, text: Parameters<Tooltip>[1], e?: Event) => void; hint?: (el: HTMLElement, text: () => string, e?: Event) => void } = {};
export const mask: Mask = (el, part) => { el.setAttribute("data-rx-private", part); el.style.filter = `var(--rx-mask-${part.replace(/[^a-z-]/gi, "")},none)`; return el; };
