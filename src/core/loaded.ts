// Limits for what waits until Roblox has drawn its part of a page. A busy computer needs half a minute for that, so they count from when the page has loaded, not from our start.
import type { Ctx } from "./types";

/** `run`, `ms` after the page has loaded. More than 4 s for that is a busy computer: three seconds more for each second over it, 20 at most. A picture without
 *  an answer can hold the load back for minutes: 30 s are enough then. The answer stops it. */
export function afterLoad(ctx: Ctx, ms: number, run: () => void): () => void {
  let stop = () => {}, over = false;
  void new Promise<unknown>((go) => { if (document.readyState === "complete") go(0); else { ctx.on(window, "load", go); ctx.after(30_000, () => go(0)); } }).then(() => {
    const took = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.loadEventStart ?? 0;
    if (!over) stop = ctx.after(ms + Math.max(0, Math.min(20_000, 3 * (took - 4000)) - (performance.now() - took)), run); // a part that starts later has waited already
  });
  return () => { over = true; stop(); };
}
/** Hides what `sel` names, its room kept, while Roblox still draws what goes above it: else it would stand at the top and jump away. `sel` says when that is.
 *  In case Roblox's part never comes, the rule goes after that time (afterLoad). The answer ends it sooner. */
export function unseen(ctx: Ctx, sel: string, ms: number): () => void {
  const css = ctx.style(`${sel}{visibility:hidden}`), show = () => css("");
  afterLoad(ctx, ms, show);
  return show;
}
