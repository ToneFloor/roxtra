// Limits for what waits until Roblox has drawn its part of a page. A busy computer needs half a minute for that, so they count from when the page has loaded, not from our start.
import type { Ctx } from "./types";

/** `run`, `ms` after the page has loaded; where that took long, after three times as long as it took (30 s at most). The answer stops it. */
export function afterLoad(ctx: Ctx, ms: number, run: () => void): () => void {
  let stop: (() => void) | null = () => {};
  const go = () => {
    const took = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.loadEventEnd || performance.now();
    if (stop) stop = ctx.after(Math.max(ms, Math.min(30_000, 3 * took)), run);
  };
  if (document.readyState === "complete") go(); else ctx.on(window, "load", go);
  return () => { stop?.(); stop = null; };
}
/** Hides what `sel` names, its room kept, while Roblox still draws what goes above it: else it would stand at the top and jump away. `sel` says when that is.
 *  In case Roblox's part never comes, the rule goes after that time (afterLoad). */
export function unseen(ctx: Ctx, sel: string, ms: number): void {
  const css = ctx.style(`${sel}{visibility:hidden}`);
  afterLoad(ctx, ms, () => css(""));
}
