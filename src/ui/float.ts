import { elsewhere } from "../core/pages";
import type { Floating, Side } from "./api";
import { around, attr, EASE, focused, h, mount, MS, pose, run, uid, use, windows, type Pose } from "./index";

// Everything that floats next to a control: menu, select, popover, tooltip. The browser's top layer keeps it above Roblox's own z-indexes and out of reach of clipping parents.
const CSS = `
.k-fl{position:fixed;inset:auto;margin:0;padding:6px;border:0;border-radius:var(--rx-r3);background:var(--rx-surface-2);color:var(--rx-text);box-shadow:var(--rx-shadow-2);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;max-width:min(360px,calc(100vw - 16px))}`;

/** `under`: how many windows were open before it. Any more lie over it, mostly its own question: presses and keys are for that one. */
interface Open { el: HTMLElement; anchor: HTMLElement; at: number; under: number; close(): void }
const stack: Open[] = [];
const leaving = new WeakMap<HTMLElement, HTMLElement>(); // anchor -> its float that is still fading out
let ears: AbortController | null = null;

let due = 0;
/** Next to its button again after a scroll or a new window size. The button may be hidden, many stand on a card only while the pointer does: then it stays where it is. A button that is gone takes it along. */
const follow = (): void => { due ||= requestAnimationFrame(() => { due = 0; for (const f of [...stack]) { const r = f.anchor.getBoundingClientRect(); if (!f.anchor.isConnected || r.bottom < 0 || r.top > innerHeight) f.close(); else if (r.width) place(f.el, f.anchor); } }); };
const inside = (e: PointerEvent, el: Element) => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
/** Listeners on the page exist only while something floats. */
function listen(): void {
  if (ears) return;
  ears = new AbortController();
  const opt = { signal: ears.signal, capture: true };
  addEventListener("pointerdown", (e) => {
    if (e.composedPath().some((n) => n instanceof Element && n.classList.contains("k-ts"))) return; // "Undo" in a message is not a press beside it
    for (const f of [...stack].reverse()) { if (windows.length > f.under || inside(e, f.el) || inside(e, f.anchor)) return; f.close(); }
  }, opt);
  addEventListener("keydown", (e) => {
    const top = stack.at(-1), at = top && focused(top.el) as HTMLInputElement | null;
    if (e.key !== "Escape" || !top || windows.length > top.under || at && top.el.contains(at) && at.value !== (at.type === "search" ? "" : at.dataset.was ?? at.value)) return; // a filled search field is emptied first, and a changed name goes back
    e.preventDefault(); e.stopImmediatePropagation(); top.close();
  }, opt);
  navigation.addEventListener("currententrychange", (e) => { if (elsewhere(e)) stack[0]?.close(); }, opt); // the others opened from it and go with it
  addEventListener("scroll", follow, { ...opt, passive: true });
  addEventListener("resize", follow, opt);
  ears.signal.addEventListener("abort", () => { cancelAnimationFrame(due); due = 0; });
}

export interface Spot { left: number; top: number; origin: string }
/** Below, above or beside the anchor: on the wished side if it fits, else on the other, never outside the window. */
export function spot(a: { left: number; top: number; right: number; bottom: number }, w: number, hh: number, view: { w: number; h: number }, side: Side = "down", gap = 6, middle = false): Spot {
  const edge = 8, clamp = (v: number, max: number) => Math.max(edge, Math.min(v, max - edge));
  if (side === "left" || side === "right") {
    const right = side === "right" ? a.right + gap + w <= view.w - edge || a.left - gap - w < edge : a.left - gap - w < edge && a.right + gap + w <= view.w - edge;
    return { left: clamp(right ? a.right + gap : a.left - gap - w, view.w - w), top: clamp(middle ? (a.top + a.bottom - hh) / 2 : a.top, view.h - hh), origin: right ? "left center" : "right center" };
  }
  const roomDown = view.h - a.bottom - gap - edge, roomUp = a.top - gap - edge;
  const down = side === "down" ? hh <= roomDown || roomDown >= roomUp : hh > roomUp && roomDown > roomUp;
  const left = clamp(middle ? (a.left + a.right - w) / 2 : a.left + w > view.w - edge ? a.right - w : a.left, view.w - w);
  return { left, top: clamp(down ? a.bottom + gap : a.top - gap - hh, view.h - hh), origin: `${Math.round((a.left + a.right) / 2 - left)}px ${down ? "top" : "bottom"}` };
}
const wish = new WeakMap<HTMLElement, { side?: Side; middle?: boolean; wide?: boolean }>();
export function place(el: HTMLElement, anchor: HTMLElement): void {
  const o = wish.get(el), a = anchor.getBoundingClientRect();
  if (o?.wide) el.style.minWidth = `${a.width}px`;
  el.style.maxHeight = `${Math.round(Math.max(a.top, innerHeight - a.bottom) - 22)}px`;
  const s = spot(a, el.offsetWidth, el.offsetHeight, { w: document.documentElement.clientWidth, h: innerHeight }, o?.side, 6, o?.middle);
  Object.assign(el.style, { left: `${Math.round(s.left)}px`, top: `${Math.round(s.top)}px`, transformOrigin: s.origin });
}

/** Where a float for `anchor` is put: its own kit root, or a new root when the anchor is one of Roblox's elements. */
function home(anchor: HTMLElement): { box: HTMLElement; gone(): void } {
  const near = anchor.closest<HTMLElement>(".k-wn,.rx");
  if (near && near.getRootNode() instanceof ShadowRoot) return { box: near, gone() {} };
  const host = h("div");
  (anchor.closest("dialog") ?? document.body).append(host);
  const root = mount(host);
  return { box: root.box, gone: root.destroy };
}

export function show(el: HTMLElement, anchor: HTMLElement, o: { side?: Side; middle?: boolean; wide?: boolean; passive?: boolean }): void {
  use(CSS);
  wish.set(el, o);
  const at = home(anchor);
  goneOf.set(el, at.gone);
  el.classList.add("k-fl");
  el.popover = "manual";
  at.box.append(el);
  el.showPopover();
  place(el, anchor);
  const old = leaving.get(anchor);
  let from: Pose = { sx: 0.96, sy: 0.96, o: 0 };
  if (old) { from = pose(old); drop(old, anchor); } // pressed again while it was closing: go on from there
  void run([{ el, from, ease: EASE.enter, ms: MS.base }]);
}
const goneOf = new WeakMap<HTMLElement, () => void>();
function drop(el: HTMLElement, anchor: HTMLElement): void { if (leaving.get(anchor) === el) leaving.delete(anchor); el.remove(); goneOf.get(el)?.(); }
export function hide(el: HTMLElement, anchor: HTMLElement): void {
  el.inert = true;
  leaving.set(anchor, el);
  void run([{ el, to: { sx: 0.98, sy: 0.98, o: 0 }, ms: MS.fast, ease: EASE.exit }], () => drop(el, anchor));
}

/** An open float with focus inside. Opening it again from the same control closes it. */
export function float(anchor: HTMLElement, el: HTMLElement, o: { side?: Side; wide?: boolean; popup: string; focus(): void }): Floating {
  const same = stack.find((f) => f.anchor === anchor);
  if (same) { if (performance.now() - same.at > 300) same.close(); return { el, closed: Promise.resolve(), close() {} }; } // both presses while its file was loading: it stays open
  let done = () => {};
  const closed = new Promise<void>((r) => { done = r; });
  // a redraw took it away or moved it: the browser hides it then, and tells nobody. Or what it shows came late and made it larger
  const sized = new ResizeObserver(() => { if (!el.matches(":popover-open")) me.close(); else if (anchor.getBoundingClientRect().width) place(el, anchor); });
  const me: Open = { el, anchor, at: performance.now(), under: windows.length, close() {
    const i = stack.indexOf(me);
    if (i < 0) return;
    for (const child of stack.slice(i + 1).reverse()) child.close();
    stack.splice(i, 1); sized.disconnect();
    if (!stack.length) { ears?.abort(); ears = null; }
    const back = el.contains(focused(el));
    attr(anchor, "aria-expanded", "false"); attr(anchor, "aria-controls", null);
    hide(el, anchor);
    if (back) anchor.focus({ preventScroll: true });
    done();
  } };
  el.id ||= uid();
  show(el, anchor, o);
  stack.push(me); sized.observe(el);
  listen();
  for (const at of around(anchor)) at.addEventListener("scroll", follow, { signal: ears!.signal, capture: true, passive: true });
  attr(anchor, "aria-haspopup", o.popup); attr(anchor, "aria-expanded", "true"); attr(anchor, "aria-controls", el.id);
  o.focus();
  return { el, closed, close: me.close };
}
export const floating = (): number => stack.length;
