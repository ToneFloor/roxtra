import type { Child, Collapse, EnterAll, Reorder, Swap } from "../api";
import { add, attr, AWAY, EASE, focused, h, isStill as still, moving, MS, onScreen, pose, run, type Job } from "../index";

const isEl = (n: Node): n is HTMLElement => n instanceof HTMLElement;
const own = (c: Element) => !c.hasAttribute("data-rx-leaving");
const place = (r: DOMRect, scaled: boolean) => (scaled ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: r.left, y: r.top });

/** Nobody pressed anything in the last seconds: what appears now is a page filling itself. That fades in with CSS alone, so nothing is measured
 *  and the page is not laid out in between. The tokens make it 0 ms with reduced motion. */
const byItself = () => navigator.userActivation?.isActive === false;
function fade(el: HTMLElement): void {
  el.classList.add("k-new");
  // off again when done, or it would fade once more each time its tab is shown
  const done = (e: AnimationEvent) => { if (e.target === el) { el.classList.remove("k-new"); el.removeEventListener("animationend", done); } };
  el.addEventListener("animationend", done);
}

/** Take a leaving element out of the layout but keep it exactly where it is, unreachable, so it can fade. */
export function ghost(el: HTMLElement, parent: HTMLElement, r: DOMRect, p: DOMRect): void {
  el.inert = true;
  attr(el, "data-rx-leaving", true); attr(el, "aria-hidden", "true");
  if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
  Object.assign(el.style, { position: "absolute", margin: "0", left: `${r.left - p.left - parent.clientLeft + parent.scrollLeft}px`, top: `${r.top - p.top - parent.clientTop + parent.scrollTop}px`, width: `${r.width}px`, height: `${r.height}px` });
}

const wore = new WeakMap<Element, string>(); // the style of an element before it left
/** Whoever kept a removed element may put it back, also while it still leaves. */
const wake = (el: HTMLElement) => { el.inert = false; attr(el, "data-rx-leaving", null); attr(el, "aria-hidden", null); el.style.cssText = wore.get(el)!; };
export const reorder: Reorder = (parent, change) => {
  if (still() || !parent.isConnected) { change(); return Promise.resolve(true); } // off the page every row looks removed
  const kids = () => [...parent.children].filter(isEl).filter(own);
  const before = new Map(kids().map((el) => [el, { r: el.getBoundingClientRect(), p: moving(el) ? pose(el) : null }]));
  const leaving = [...parent.children].filter(isEl).filter((c) => !own(c));
  for (const el of leaving) el.remove();
  change();
  for (const el of leaving) if (el.isConnected) wake(el); else parent.append(el);
  const box = parent.getBoundingClientRect(), jobs: Job[] = [], gone: HTMLElement[] = [];
  for (const [el, b] of before) if (!el.isConnected) { gone.push(el); wore.set(el, el.style.cssText); parent.append(el); ghost(el, parent, b.r, box); }
  let fresh = 0;
  const after = kids().map((el) => { const r = el.getBoundingClientRect(), p = moving(el) ? pose(el) : null; return { el, r, p }; });
  for (const { el, r, p } of after) {
    const b = before.get(el);
    if (!r.width) continue; // hidden by the change
    if (!b?.r.width) { if (onScreen(r)) jobs.push({ el, from: { o: 0, sx: 0.96, sy: 0.96 }, ease: EASE.enter, delay: Math.min(fresh++, 8) * 15 }); continue; }
    if (!onScreen(r) && !onScreen(b.r)) continue;
    // `r` still holds what is left of an older glide: the true new place is without it
    const scaled = !!b.p && b.p.sx !== 1, from = place(b.r, scaled), to = place(r, scaled), dx = from.x - (to.x - (p?.x ?? 0)), dy = from.y - (to.y - (p?.y ?? 0));
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    jobs.push({ el, from: b.p ? { ...b.p, x: dx, y: dy } : { x: dx, y: dy }, exact: true, ms: MS.slow });
  }
  for (const el of gone) void run([{ el, to: { o: 0, sx: 0.96, sy: 0.96 }, ms: MS.fast, ease: EASE.exit }], () => { if (!own(el)) { el.remove(); wake(el); } });
  return jobs.length ? run(jobs) : Promise.resolve(true);
};

/** What moves when `el` changes height: everything after it, up to the shadow root's own neighbours. At most 40, on screen only. */
function below(el: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let e: Element | null = el; e && out.length < 40; ) {
    for (let s = e.nextElementSibling; s && out.length < 40; s = s.nextElementSibling) if (isEl(s) && own(s) && !s.hidden && !s.matches(":popover-open,dialog")) out.push(s);
    const root: Node = e.getRootNode();
    e = root instanceof ShadowRoot ? e.parentElement ?? root.host : null;
  }
  return out;
}

function scrollers(el: Element): [Element, number][] {
  const out: [Element, number][] = [];
  for (let e: Element | null = el; e; e = e.parentElement ?? (e.getRootNode() as Partial<ShadowRoot>).host ?? null) if (e.scrollTop > 0) out.push([e, e.scrollTop]);
  return out;
}

export const collapse: Collapse = (el, open) => {
  const shut = () => { el.hidden = true; el.style.overflow = ""; };
  el.inert = !open;
  if (still()) { if (open) el.hidden = false; else shut(); return Promise.resolve(true); }
  if (open && el.hidden && !moving(el) && byItself()) { el.hidden = false; el.style.overflow = ""; fade(el); return Promise.resolve(true); }
  const near = below(el), was = el.hidden !== false;
  if (was === !open && !moving(el)) return Promise.resolve(true);
  const at = near.map((s) => (moving(s) ? pose(s).y : 0));
  // both layouts, measured the same way, so whatever is mid-glide cancels out. Hiding can shorten the page and move its scroll: put that back
  const scrolls = scrollers(el);
  el.hidden = true;
  const up = near.map((s) => s.getBoundingClientRect().top);
  el.hidden = false;
  const down = near.map((s) => s.getBoundingClientRect()), tall = el.offsetHeight;
  for (const [s, top] of scrolls) if (s.scrollTop !== top) s.scrollTop = top;
  el.style.overflow = "clip";
  // the box slides down while its content slides up by the same amount: the content stands still and is uncovered
  const jobs: Job[] = [{ el, from: { y: -tall } }, ...[...el.children].filter(isEl).map((c) => ({ el: c, from: { y: tall } }))];
  near.forEach((s, i) => { const r = down[i], y = (up[i] ?? 0) - (r?.top ?? 0); if (r && Math.abs(y) > 0.5 && (up[i] ?? 0) < innerHeight && r.bottom > 0) jobs.push({ el: s, from: { y: open && was ? y + (at[i] ?? 0) : y }, exact: open && was }); });
  const ms = tall > 400 ? MS.long : MS.slow;
  if (open) return run(jobs.map((j) => ({ ...j, ms })), () => { el.style.overflow = ""; });
  return run(jobs.map(({ el: e, from }) => ({ el: e, to: from, ms: ms * 0.8 })), shut);
};

export const swap: Swap = (box, next, o = {}) => {
  const pane = h("div", { class: "k-pane" }, next), old = [...box.children].filter(isEl).filter(own);
  const hadFocus = box.contains(focused(box)) && focused(box) !== box;
  for (const g of box.querySelectorAll(":scope > [data-rx-leaving]")) g.remove(); // a third press: only the last two are worth showing
  let last = old[0];
  if (last && (old.length > 1 || !last.classList.contains("k-pane"))) { const wrap = h("div", { class: "k-pane" }, ...box.childNodes); box.append(wrap); last = wrap; }
  if (still() || !last) { box.replaceChildren(pane); if (hadFocus) refocus(box); return still() ? Promise.resolve(true) : run([{ el: pane, from: { o: 0 }, ease: EASE.enter }]); }
  if ((!o.from || o.from === "fade") && !moving(last) && byItself()) { box.replaceChildren(pane); if (hadFocus) refocus(box); fade(pane); return Promise.resolve(true); }
  const leaving = last, r = leaving.getBoundingClientRect(), p = moving(leaving) ? pose(leaving) : null;
  // below the screen nobody sees it move, nor anything after it: moving it anyway would lay out the page twice
  if (r.top >= innerHeight) { box.replaceChildren(pane); if (hadFocus) refocus(box); return Promise.resolve(true); }
  const near = below(box), was = near.map((s) => s.getBoundingClientRect().top);
  ghost(leaving, box, p ? new DOMRect(r.left - p.x, r.top - p.y, r.width, r.height) : r, box.getBoundingClientRect());
  box.append(pane);
  if (hadFocus) refocus(box);
  const x = o.from === "left" ? -12 : o.from === "right" ? 12 : 0, y = o.from === "up" ? -8 : o.from === "down" ? 8 : 0;
  void run([{ el: leaving, to: { x: -x, y: -y, o: 0 }, ms: MS.fast, ease: EASE.exit }], () => leaving.remove());
  const jobs: Job[] = [{ el: pane, from: { x, y, o: 0 }, ms: MS.slow, ease: EASE.enter }];
  near.forEach((s, i) => { const now = s.getBoundingClientRect(), dy = (was[i] ?? 0) - now.top + (moving(s) ? pose(s).y : 0); if (Math.abs(dy) > 0.5 && (now.top < innerHeight || (was[i] ?? 0) < innerHeight)) jobs.push({ el: s, from: { y: dy }, exact: true, ms: MS.slow }); });
  return run(jobs);
};
/** The focused control just left: keep the keyboard user in the same place instead of at the top of the page. */
function refocus(box: HTMLElement): void { box.tabIndex = -1; box.focus({ preventScroll: true }); }

/** Fill `box` the first time, without motion: nothing animates on load. */
export const fill = (box: HTMLElement, kid: Child): void => { const p = h("div", { class: "k-pane" }); add(p, kid); box.replaceChildren(p); };

const STEP = 15, WAIT = 8; // the last one lands after 8 * 15 + 180 = 300 ms, however long the list is
export const enterAll: EnterAll = (els) => {
  if (still()) return Promise.resolve(true);
  // a short list is done in the same 300 ms wherever it is: asking where would make the browser lay out the whole page right now
  const list = [...els], shown = list.length <= WAIT ? list : list.filter((el) => onScreen(el.getBoundingClientRect()));
  return run(shown.map((el, i) => ({ el, from: AWAY.down, ease: EASE.enter, delay: Math.min(i, WAIT) * STEP })));
};
