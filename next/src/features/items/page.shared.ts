// What the features of one item page tell each other. Loaded once per page, and small: it is there from the start.
import type { Ctx } from "../../core";
import type { ItemRef } from "./parse";
import type { Ref } from "./files/kind";

export const itemOf = (ctx: Ctx): ItemRef | null => (ctx.page.id ? { type: ctx.page.name === "bundle" ? "Bundle" : "Asset", id: ctx.page.id } : null);
/** Marker elements that start a bigger part. A page script can add one too: that only loads a file. */
export const markOf = (part: string): string => `[data-rx-late="items-${part}"]`;
export const mark = (el: HTMLElement, part: string): void => el.setAttribute("data-rx-late", `items-${part}`);

/** Something one feature knows and others wait for. It is forgotten when the feature that said it stops. */
function news<T>() {
  let now: T | undefined;
  const waits = new Set<(v: T) => void>();
  return {
    tell(ctx: Ctx, v: T): void { now = v; ctx.undo(() => { if (now === v) now = undefined; }); for (const run of [...waits]) run(v); },
    /** `run` now, if it is known, and at every change. */
    hear(ctx: Ctx, run: (v: T) => void): void { waits.add(run); ctx.undo(() => waits.delete(run)); if (now !== undefined) run(now); },
  };
}
/** The numbers the market part shows, so the rest of the card does not say them twice. */
export const marketShows = news<{ readonly low: number | null; readonly rap: number | null }>();
/** This visit is in the history: only then may its price be written. */
export const visited = news<true>();

/** The part that reads and shows files (files/reader.feature.ts), loaded on the first press. */
export type Reader = { refs(bytes: Uint8Array, signal: AbortSignal): Promise<Ref[]>; open(o: { id: number; name: string; tab: "explorer" | "content" }): void };
const readerHere = news<Reader>();
export const provideReader = readerHere.tell;
export const reader = (ctx: Ctx): Promise<Reader> => new Promise((resolve, reject) => {
  const el = document.createElement("i"), end = () => { clearTimeout(timer); el.remove(); };
  const timer = setTimeout(() => { end(); reject(new Error("window")); }, 10_000);
  ctx.undo(() => { end(); reject(new DOMException("stopped", "AbortError")); });
  let done = false;
  readerHere.hear(ctx, (r) => { if (done) return; done = true; end(); resolve(r); });
  if (done) return;
  mark(el, "reader");
  el.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none";
  document.body.append(el);
});
