// The list at the left: where to start, the sections, and under the open one its groups. While you scroll, the group you are at is marked.
import { iGear, iHistory } from "../../../ui/icons";
import { SECTIONS } from "../sections";
import { button, collapse, h, rollingNumber } from "./kit";
import { iSpark, SECTION_ICON } from "./icons";
import type { Card } from "./cards";

export function makeNav(cards: readonly Card[], go: (key: string) => void, signal: AbortSignal) {
  const count = rollingNumber(0), links = new Map<string, HTMLElement>(), subs = new Map<string, HTMLElement>(), leaves = new Map<string, HTMLElement>();
  count.el.classList.add("ct");
  const nav = h("nav", { id: "nav", "aria-label": "Settings" });
  const link = (key: string, icon: string, label: string, extra?: HTMLElement) => {
    const b = button({ label, icon, kind: "quiet", wide: true, onPress: () => go(key) }).el;
    b.id = `nav-${key}`;
    if (extra) b.append(extra);
    links.set(key, b); nav.append(b);
  };
  link("start", iSpark, "Highlights");
  link("changed", iHistory, "Your changes", count.el);
  for (const s of SECTIONS) {
    link(s.key, SECTION_ICON[s.icon], s.title);
    const box = h("div", { class: "subs", hidden: true }, h("div", null, cards.filter((c) => c.section === s).map((c) => { const b = button({ label: c.group.title, kind: "quiet", size: "s", onPress: () => { go(c.key); pin(c); } }).el; leaves.set(c.key, b); return b; })));
    subs.set(s.key, box); nav.append(box);
  }
  link("manage", iGear, "Presets & backup");

  // ── the group you are at: the first one that is not yet scrolled out at the top ──
  const near = new Set<Element>();
  let pinned: Card | null = null, at = "";
  const here = (key: string) => { if (key === at) return; leaves.get(at)?.removeAttribute("aria-current"); at = key; leaves.get(key)?.setAttribute("aria-current", "location"); };
  const look = () => here((pinned ?? cards.find((c) => near.has(c.el)))?.key ?? "");
  const io = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) near.add(e.target); else near.delete(e.target); look(); }, { rootMargin: "-14% 0px -66% 0px" });
  for (const c of cards) io.observe(c.el);
  /** The last groups of a page never get to the top: after a press on one it is the marked one, until the user scrolls. */
  function pin(c: Card): void { pinned = c; look(); }
  for (const type of ["wheel", "touchmove", "keydown", "pointerdown"]) addEventListener(type, () => { pinned = null; }, { signal, passive: true, capture: true });
  signal.addEventListener("abort", () => io.disconnect(), { once: true });

  return {
    el: nav, count,
    /** Where we are. null: in a search, so nowhere. */
    mark(key: string | null): void {
      for (const [k, box] of subs) if (box.hidden === (k === key)) void collapse(box, k === key);
      for (const [k, b] of links) if (k === key) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    },
    open: (on: boolean) => { const was = nav.classList.contains("open"); nav.classList.toggle("open", on); return was; },
  };
}
