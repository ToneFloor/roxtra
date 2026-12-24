import type { List, ListOptions } from "./api";
import { ghost } from "./flow.shared";
import { around, attr, EASE, focused, h, moving, MS, pose, run, use, type Job } from "./index";

const CSS = `
.k-vl{position:relative;contain:layout style}
.k-vl>div{position:absolute;inset:0 auto auto 0;contain:layout style}
.k-vl>div>*{height:100%}`;

/** Which items are drawn: those in view plus half a screen on both sides. */
export function range(top: number, viewTop: number, viewBottom: number, step: number, cols: number, count: number): [number, number] {
  const spare = (viewBottom - viewTop) / 2;
  const first = Math.max(0, Math.floor((viewTop - spare - top) / step)), last = Math.ceil((viewBottom + spare - top) / step);
  return [Math.min(count, first * cols), Math.max(0, Math.min(count, last * cols))];
}

interface Cell<T> { el: HTMLElement; item: T; at: number }

/** `role`: what a table needs instead of list and listitem. */
export const rows = <T>(o: ListOptions<T>, role: { all: string | null; one: string } = { all: "list", one: "listitem" }) => {
  use(CSS);
  const el = h("div", { class: "k-vl", role: role.all, "aria-label": role.all && o.label }), gap = o.gap ?? 0, step = o.rowHeight + gap;
  const cells = new Map<string, Cell<T>>();
  let all = o.items, width = 0, cols = 1, due = 0;
  const cellWidth = () => (width - gap * (cols - 1)) / cols;
  const pos = (i: number) => ({ x: (i % cols) * (cellWidth() + gap), y: Math.floor(i / cols) * step });
  const size = () => { cols = o.minWidth ? Math.max(1, Math.floor((width + gap) / (o.minWidth + gap))) : 1; el.style.height = `${Math.max(0, Math.ceil(all.length / cols) * step - gap)}px`; };
  const lay = (c: Cell<T>) => { const p = pos(c.at); Object.assign(c.el.style, { width: `${cellWidth()}px`, height: `${o.rowHeight}px`, transform: `translate(${p.x}px,${p.y}px)` }); if (role.all) { attr(c.el, "aria-posinset", c.at + 1); attr(c.el, "aria-setsize", all.length); } else attr(c.el, "aria-rowindex", c.at + 2); };
  const fill = (c: Cell<T>) => { const had = c.el.contains(focused(c.el)); c.el.replaceChildren(o.row(c.item, c.at)); if (had) c.el.querySelector<HTMLElement>("button,a[href],input")?.focus({ preventScroll: true }); };

  /** Bring the drawn cells in line with what is in view. Returns the keys that were drawn for the first time. */
  const draw = (): Set<string> => {
    due = 0;
    const fresh = new Set<string>();
    if (!width || !el.isConnected) return fresh;
    const box = o.scroller?.getBoundingClientRect(), top = el.getBoundingClientRect().top;
    const [a, b] = range(top, Math.max(0, box?.top ?? 0), Math.min(innerHeight, box?.bottom ?? innerHeight), step, cols, all.length);
    const keep = new Set(all.slice(a, b).map(o.key));
    // first, so that the rows that stay are not moved. The one with the focus stays too
    let stay: Cell<T> | undefined;
    for (const [key, c] of cells) if (!keep.has(key)) { if (c.el.contains(focused(c.el))) stay = c; else { c.el.remove(); cells.delete(key); } }
    let next = el.firstElementChild;
    for (let i = a; i < b; i++) {
      const item = all[i] as T, key = o.key(item);
      let c = cells.get(key);
      if (!c) { c = { el: h("div", { role: role.one }), item, at: i }; cells.set(key, c); fresh.add(key); lay(c); fill(c); }
      // reading order follows the list, also for the keyboard and screen readers
      if (stay && next === stay.el && stay.at < i) next = next.nextElementSibling;
      if (next === c.el) next = next.nextElementSibling; else el.insertBefore(c.el, next);
    }
    return fresh;
  };
  const soon = () => { due ||= requestAnimationFrame(draw); };

  const items = (next: readonly T[]) => {
    const at = new Map(next.map((it, i) => [o.key(it), i])), known = new Set(all.map(o.key)), box = el.getBoundingClientRect(), jobs: Job[] = [];
    // where all of them are, before the first change: a look after each change would lay the page out each time
    const old = new Map([...cells].map(([k, c]) => [k, { ...pos(c.at), m: moving(c.el) ? pose(c.el) : null, r: at.has(k) ? null : c.el.getBoundingClientRect() }]));
    all = next; size();
    for (const [k, c] of cells) {
      const i = at.get(k), was = old.get(k)!;
      if (i === undefined) {
        cells.delete(k);
        ghost(c.el, el, was.r!, box); c.el.style.transform = "";
        el.append(c.el);
        void run([{ el: c.el, to: { o: 0, sx: 0.96, sy: 0.96 }, ms: MS.fast, ease: EASE.exit }], () => c.el.remove());
        continue;
      }
      const item = next[i] as T, changed = item !== c.item;
      c.item = item; c.at = i; lay(c);
      if (changed) { const inner = c.el.firstElementChild; if (o.update && inner instanceof HTMLElement) o.update(inner, item); else fill(c); }
      const now = pos(i), x = was.x - now.x + (was.m?.x ?? 0), y = was.y - now.y + (was.m?.y ?? 0);
      // a long jump glides the last screen only
      if (x || y) jobs.push({ el: c.el, from: { ...was.m, x, y: Math.max(-innerHeight, Math.min(innerHeight, y)) }, exact: true, ms: MS.slow });
    }
    let n = 0;
    for (const k of draw()) { const c = cells.get(k); if (c) jobs.push({ el: c.el, from: known.has(k) ? { o: 0 } : { o: 0, sx: 0.96, sy: 0.96 }, ease: EASE.enter, delay: Math.min(n++, 8) * 15 }); }
    void run(jobs);
  };

  size();
  const opt = { passive: true, capture: true, signal: o.signal };
  const ro = new ResizeObserver((e) => {
    const w = e[0]?.contentRect.width ?? 0;
    if (w === width) return;
    width = w; size(); for (const c of cells.values()) lay(c); draw();
    for (const at of around(el)) at.addEventListener("scroll", soon, opt); // now it is in its place. The same one twice counts once
  });
  ro.observe(el);
  addEventListener("resize", soon, opt);
  o.signal.addEventListener("abort", () => { ro.disconnect(); cancelAnimationFrame(due); cells.clear(); }, { once: true });
  return { el, items, refresh() { for (const c of cells.values()) if (o.update && c.el.firstElementChild instanceof HTMLElement) o.update(c.el.firstElementChild, c.item); else fill(c); } };
};
export const list: List = (o) => rows(o);
