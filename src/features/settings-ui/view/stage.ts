// What a setting does, shown: its clip and its words. Big beside the list, where it follows the pointer and the keyboard, or under a row when
// there is no room beside it. The clips are recordings of ROXTRA on real Roblox pages with made-up people (scripts/clips).
import { iBolt, iWarn } from "../../../ui/icons";
import type { Opt } from "../model";
import { badge, disclosure, h, isStill, swap } from "./kit";
import { clip, loadMore } from "./parts";

const TIMES = 3;
export type Film = { readonly el: HTMLElement; play(): void; /** Rest on its last picture, the one that shows what the setting does. */ stop(): void; /** Its first picture is there, or it takes too long. */ readonly ready: Promise<void> };
/** A clip. `auto`: it plays three times by itself, then rests. */
export function film(id: string, label: string, auto: boolean, press?: () => void): Film {
  const v = h("video", { src: clip(id), playsinline: true, preload: "auto", tabindex: -1, "aria-hidden": "true" });
  v.muted = true; // the attribute alone does not count on an element a script made
  let left = 0;
  const last = () => { if (Number.isFinite(v.duration)) v.currentTime = Math.max(0, v.duration - 0.05); };
  const play = () => { left = TIMES; v.currentTime = 0; void v.play().catch(() => {}); }, stop = () => { left = 0; v.pause(); last(); };
  v.addEventListener("ended", () => { if (--left > 0 && v.isConnected) void v.play().catch(() => {}); });
  v.addEventListener("loadedmetadata", () => { if (auto && !isStill()) play(); else last(); }, { once: true });
  const el = h("button", { type: "button", class: "film", "aria-label": label, onclick: press ?? play }, v);
  const ready = new Promise<void>((go) => { v.addEventListener("loadeddata", () => go(), { once: true }); v.addEventListener("error", () => { el.hidden = true; go(); }, { once: true }); setTimeout(go, 600); });
  return { el, play, stop, ready };
}

/** The setting whose clip shows this one: itself, or what it hangs on. */
export function clipOf(o: Opt | undefined, map: ReadonlyMap<string, Opt>): string {
  for (let x = o, n = 0; x && n < 8; x = x.parent ? map.get(x.parent) : undefined, n++) if (x.clip) return x.id;
  return "";
}

let details = false; // opened once, they stay open for the next setting
/** Its name, what it does, what to be careful with, and the small print behind "Details". */
function words(o: Opt, titled: boolean): HTMLElement {
  const small = h("p", { class: "muted" }), more = disclosure({ label: "Details", open: details, body: small, onToggle: (on) => { details = on; } });
  more.el.hidden = true;
  loadMore().then((m) => { small.textContent = m[o.id]?.more ?? ""; more.el.hidden = !small.textContent; }, () => {}); // without it the first line still says what it does
  const notes = [o.does ? badge(o.does, { tone: "warn", icon: iWarn }) : null, o.risk === "launches" ? badge("Can launch Roblox", { tone: "warn", icon: iWarn }) : null, o.risk === "background" ? badge("Works in the background", { icon: iBolt }) : null].filter((x) => !!x);
  return h("div", { class: "words" }, titled ? h("h2", null, o.title) : null, h("p", { class: "lead" }, o.short), notes.length ? h("div", { class: "notes" }, notes) : null, more.el);
}

export type Stage = {
  /** The settings on screen now, in order. */
  show(ids: readonly string[]): void;
  /** Under a row instead. */
  into(id: string, box: HTMLElement): void;
};
type Env = { box: HTMLElement; /** Its width decides if there is room. */ root: HTMLElement; list: HTMLElement; signal: AbortSignal; map: ReadonlyMap<string, Opt>; row(id: string): HTMLElement | null };

export function makeStage({ box, root, list, signal, map, row }: Env): Stage {
  const screen = h("div", { class: "screen" }), text = h("div");
  box.append(screen, text);
  let ids: readonly string[] = [], active = "", playing = "", wide = false, timer = 0, over: Element | null = null;

  async function paint(id: string): Promise<void> {
    if (id === active) return;
    row(active)?.classList.remove("on");
    active = id;
    row(id)?.classList.add("on");
    const o = map.get(id);
    if (!o) { playing = ""; void swap(screen, null); void swap(text, null); return; } // nothing found, or no room: no old picture beside it
    const next = clipOf(o, map);
    if (next !== playing) {
      playing = next;
      const f = next ? film(next, `Play again: ${map.get(next)!.title}`, true) : null;
      await f?.ready; // the old picture stays until the new one is there
      if (playing !== next || signal.aborted) return;
      screen.hidden = !f;
      void swap(screen, f?.el, { from: "fade" });
    }
    if (active === id) void swap(text, words(o, true), { from: "fade" });
  }
  /** Two columns need the room: the page's width, not the window's, because Roblox's sidebar takes some. */
  const roomy = () => root.clientWidth >= 1000 && innerHeight >= 540;
  const fit = () => { const now = roomy(); if (now !== wide) { wide = now; settle(); } };
  function settle(): void {
    clearTimeout(timer); over = null;
    root.classList.toggle("staged", wide);
    if (!wide || !ids.length) return void paint("");
    const focused = list.querySelector<HTMLElement>(".row:focus-within")?.dataset["id"] ?? "";
    void paint(ids.includes(focused) ? focused : ids.includes(active) ? active : ids.find((id) => clipOf(map.get(id), map)) ?? ids[0]!);
    row(active)?.classList.add("on"); // the row may be drawn only now
  }
  const follow = (e: Event) => {
    const el = (e.target as Element).closest<HTMLElement>(".row"), id = el?.dataset["id"];
    if (!wide || !el || !id || (e.type === "pointermove" && el === over)) return;
    clearTimeout(timer);
    if (e.type === "focusin") { over = null; void paint(id); return; }
    over = el;
    timer = window.setTimeout(() => void paint(id), 110); // crossing rows on the way somewhere shows nothing
  };
  list.addEventListener("pointermove", follow, { signal });
  list.addEventListener("focusin", follow, { signal });
  list.addEventListener("pointerleave", () => { clearTimeout(timer); over = null; }, { signal });
  const ro = new ResizeObserver(fit);
  ro.observe(root);
  addEventListener("resize", fit, { signal });
  signal.addEventListener("abort", () => { ro.disconnect(); clearTimeout(timer); }, { once: true });

  return {
    // measured here too: the observer speaks after the first rows were painted, and they would jump. Width 0: the panel is hidden, keep what we know
    show(next) { ids = next; if (root.clientWidth) wide = roomy(); settle(); },
    into(id, spot) { const o = map.get(id)!, at = clipOf(o, map); spot.replaceChildren(...(at ? [film(at, `Play again: ${map.get(at)!.title}`, true).el] : []), words(o, false)); },
  };
}
