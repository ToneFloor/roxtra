// Limits for what waits until Roblox has drawn its part of a page. A busy computer needs half a minute for that, so they count from when the page has loaded, not from our start.
import type { Ctx } from "./types";

/** `run`, `ms` after the page has loaded. The answer stops it. */
export function afterLoad(ctx: Ctx, ms: number, run: () => void): () => void {
  let stop: (() => void) | null = () => {};
  const go = () => { if (stop) stop = ctx.after(ms, run); };
  if (document.readyState === "complete") go(); else ctx.on(window, "load", go);
  return () => { stop?.(); stop = null; };
}
/** Hides what `sel` names, its room kept, while Roblox still draws what goes above it: else it would stand at the top and jump away. `sel` says when that is.
 *  In case Roblox's part never comes, the rule goes `ms` after the page has loaded. */
export function unseen(ctx: Ctx, sel: string, ms: number): void {
  const css = ctx.style(`${sel}{visibility:hidden}`);
  afterLoad(ctx, ms, () => css(""));
}
