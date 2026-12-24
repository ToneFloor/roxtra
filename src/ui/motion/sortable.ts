import type { Sortable } from "../api";
import { reorder } from "../flow.shared";
import { attr, h, MS, run, use } from "../index";

const CSS = `
[data-rx-grip]{cursor:grab;touch-action:none}
[data-rx-lifted]{position:relative;z-index:2;cursor:grabbing}
[data-rx-lifted]::after{content:"";position:absolute;inset:0;border-radius:var(--rx-r2);box-shadow:var(--rx-shadow-2);pointer-events:none;animation:rx-fade var(--rx-dur-1)}`;

/** Where the dragged item lands: past the middle of a neighbour means taking its place. */
export function slot(mids: readonly number[], from: number, middle: number): number {
  let to = from;
  while (to > 0 && middle < (mids[to - 1] ?? -Infinity)) to--;
  while (to < mids.length - 1 && middle > (mids[to + 1] ?? Infinity)) to++;
  return to;
}

export const sortable: Sortable = (list, o) => {
  use(CSS);
  const say = h("span", { class: "sr", role: "status" }), name = (el: HTMLElement) => o.label?.(el) ?? "Item";
  const items = () => [...list.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.hasAttribute("data-rx-leaving"));
  const itemOf = (e: Event) => { const g = e.target instanceof Element ? e.target.closest(o.grip) : null; return g && e.isTrusted ? items().find((i) => i.contains(g)) : undefined; };
  const put = (el: HTMLElement, to: number) => { const rest = items().filter((i) => i !== el); if (rest[to]) rest[to].before(el); else rest.at(-1)?.after(el); };
  const lift = (el: HTMLElement | null, on: boolean) => { if (el) attr(el, "data-rx-lifted", on); };
  list.addEventListener("focusin", () => { if (!say.isConnected) list.after(say); }, { signal: o.signal }); // not now: the list may not be on the page yet, and then it would never be
  list.addEventListener("focusout", () => { setTimeout(() => { if (!list.matches(":focus-within")) say.remove(); }, 1000); }, { signal: o.signal }); // read out by then, and it can hold a name
  let drag: AbortController | null = null, held: { el: HTMLElement; from: number } | null = null;
  o.signal?.addEventListener("abort", () => { drag?.abort(); say.remove(); }, { once: true });

  list.addEventListener("pointerdown", (e) => {
    const el = itemOf(e);
    if (!el || e.button !== 0 || drag || held) return;
    e.preventDefault();
    const all = items(), from = all.indexOf(el), rects = all.map((i) => i.getBoundingClientRect()), top = list.getBoundingClientRect().top;
    const mids = rects.map((r) => r.top + r.height / 2), size = (rects[1]?.top ?? 0) - (rects[0]?.top ?? 0) || (rects[from]?.height ?? 0);
    const off = (drag = new AbortController()), opt = { signal: off.signal }, start = e.clientY;
    let to = from, dy = 0;
    el.setPointerCapture(e.pointerId);
    lift(el, true);
    const shift = (i: number) => (i === from ? 0 : i > from && i <= to ? -size : i < from && i >= to ? size : 0);
    const end = (keep: boolean) => {
      if (!drag) return;
      off.abort(); drag = null;
      // commit the order and let every row glide from where it is drawn now
      void reorder(list, () => { for (const i of all) i.style.translate = ""; if (keep && to !== from) put(el, to); }).then(() => lift(el, false));
      if (keep && to !== from) o.onMove(from, to);
    };
    el.addEventListener("pointermove", (m) => {
      dy = m.clientY - start + top - list.getBoundingClientRect().top; // still right when the page scrolls under the pointer
      el.style.translate = `0 ${dy}px`;
      const next = slot(mids, from, (mids[from] ?? 0) + dy);
      if (next === to) return;
      const old = all.map((_, i) => shift(i));
      to = next;
      const jobs = all.flatMap((i, n) => { const a = old[n] ?? 0, b = shift(n); if (n === from || a === b) return []; i.style.translate = b ? `0 ${b}px` : ""; return [{ el: i, from: { y: a }, ms: MS.base }]; });
      if (jobs.length) void run(jobs);
    }, opt);
    el.addEventListener("pointerup", () => end(true), opt);
    el.addEventListener("pointercancel", () => end(false), opt);
    addEventListener("lostpointercapture", (l) => { if (l.pointerId === e.pointerId) end(false); }, opt); // on the window: a row that was drawn anew meanwhile hears nothing
    addEventListener("keydown", (k) => { if (k.key === "Escape") { k.preventDefault(); k.stopImmediatePropagation(); end(false); } }, { ...opt, capture: true });
  }, { signal: o.signal });

  list.addEventListener("keydown", (e) => {
    const el = itemOf(e), all = items(), i = el ? all.indexOf(el) : -1;
    if (!el || drag) return;
    const grip = e.target as HTMLElement, tell = (t: string) => { say.textContent = `${name(el)} ${t}`; };
    const move = (to: number) => { void reorder(list, () => put(el, to)); grip.focus(); tell(`is at ${to + 1} of ${all.length}`); };
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (e.repeat) return;
      if (!held) { held = { el, from: i }; lift(el, true); tell("picked up. Arrows move it, Space drops it, Escape puts it back"); return; }
      const { from } = held; held = null; lift(el, false); tell(`dropped at ${i + 1}`);
      if (from !== i) o.onMove(from, i);
    } else if (held && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const to = i + (e.key === "ArrowUp" ? -1 : 1);
      if (to >= 0 && to < all.length) move(to);
    } else if (held && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); const { from } = held; held = null; lift(el, false); move(from); }
  }, { signal: o.signal });
  // leaving the grip while holding an item drops it where it is
  list.addEventListener("focusout", (e) => { if (!held || drag || (e.relatedTarget instanceof Node && held.el.contains(e.relatedTarget))) return; queueMicrotask(() => { if (!held || held.el.matches(":focus-within")) return; const h2 = held; held = null; lift(h2.el, false); const to = items().indexOf(h2.el); if (to !== h2.from && to >= 0) o.onMove(h2.from, to); }); }, { signal: o.signal });
};
