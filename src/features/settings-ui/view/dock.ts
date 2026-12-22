// The example beside the list. It follows the pointer and the keyboard, never the scrolling, and its column keeps its place.
import { h, swap, toast } from "./kit";
import type { Opt, Values } from "../model";
import { PREVIEWS } from "../previews/ids";
import type { Ask } from "../previews/data";
import { loadPreviews, type Previews } from "./parts";

export type Dock = {
  has(id: string): boolean;
  /** The settings on screen now, in order. */
  show(ids: readonly string[]): void;
  sync(cur: Values): void;
  /** Draw it under a row instead (narrow screens). */
  inline(id: string, box: HTMLElement): void;
};
type Env = { box: HTMLElement; root: HTMLElement; list: HTMLElement; signal: AbortSignal; values(): Values; map: ReadonlyMap<string, Opt>; row(id: string): HTMLElement | null; ask: Ask | null };

export function makeDock({ box, root, list, signal, values, map, row, ask }: Env): Dock {
  const known = new Set<string>(PREVIEWS);
  let ids: readonly string[] = [], active = "", wide = false, timer = 0, over: Element | null = null, art: Previews | null = null;
  const load = () => loadPreviews().then((m) => art ??= m.previews({ map, signal, values, ask }));

  const paint = async (id: string) => {
    if (id === active) return;
    row(active)?.classList.remove("previewing");
    active = id;
    row(id)?.classList.add("previewing");
    if (!id) { box.replaceChildren(); return; }
    const p = await load().catch(() => null);
    if (!p || active !== id || signal.aborted) return; // without its example the list still works: stay quiet
    const card = h("div", null);
    p.draw(id, card, values());
    void swap(box, card, { from: "fade" });
  };
  /** Two columns need the room: the page's width, not the window's, because Roblox's sidebar takes some. */
  const roomy = () => root.clientWidth >= 1000 && innerHeight >= 540;
  const fit = () => {
    const now = roomy();
    if (now === wide) return;
    wide = now;
    settle();
  };
  function settle(): void {
    clearTimeout(timer); over = null;
    const can = ids.filter((id) => known.has(id));
    root.classList.toggle("with-examples", wide && can.length > 0);
    const focused = list.querySelector<HTMLElement>(".row:focus-within")?.dataset["id"];
    void paint(!wide ? "" : focused && can.includes(focused) ? focused : can.includes(active) ? active : can[0] ?? "");
  }
  const follow = (e: Event) => {
    const el = (e.target as Element).closest<HTMLElement>(".row"), id = el?.dataset["id"] ?? "";
    if (!wide || !el || (e.type === "pointermove" && el === over)) return;
    clearTimeout(timer);
    const next = known.has(id) ? id : "";
    if (e.type === "focusin") { over = null; if (next) void paint(next); return; }
    over = el;
    if (next) timer = window.setTimeout(() => void paint(next), 110); // crossing rows on the way somewhere draws nothing
  };
  list.addEventListener("pointermove", follow, { signal });
  list.addEventListener("focusin", follow, { signal });
  list.addEventListener("pointerleave", () => { clearTimeout(timer); over = null; }, { signal });
  const ro = new ResizeObserver(fit);
  ro.observe(root);
  addEventListener("resize", fit, { signal });
  signal.addEventListener("abort", () => { ro.disconnect(); clearTimeout(timer); }, { once: true });

  return {
    has: (id) => known.has(id),
    // measured here too: the observer speaks after the first rows were painted, and they would jump. Width 0: the panel is hidden, keep what we know
    show(next) { ids = next; if (root.clientWidth) wide = roomy(); settle(); },
    sync(cur) { art?.sync(cur); },
    inline(id, spot) { load().then((p) => { if (!signal.aborted) p.draw(id, spot, values()); }, () => toast({ text: "The preview could not be loaded.", kind: "bad" })); },
  };
}
