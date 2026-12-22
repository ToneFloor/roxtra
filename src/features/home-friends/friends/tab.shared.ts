// What the parts on the Friends page share: the grid the user is looking at, and the place above it. One copy per page.
import type { Ctx } from "../../../core";

export interface Grid {
  readonly ul: HTMLElement;
  /** Puts `el` above the cards: 1 the notice, 2 the bar. Taken away again when the tab changes. */
  put(el: HTMLElement, rank: number): void;
  /** The right end of the bar, for one more kit button. */
  readonly tools: HTMLElement;
  /** Roblox's card of this person, when it is on this page of the list. */
  card(user: number): HTMLElement | undefined;
  /** These people are gone: their cards leave now, Roblox takes them away at the next load. */
  remove(users: readonly number[]): void;
}
let now: Grid | null = null;
const ears = new Set<(g: Grid | null) => void>();
/** The Friends tab opened, or (null) it is another tab now. */
export function setGrid(g: Grid | null): void { if (g === now) return; now = g; for (const run of [...ears]) run(g); }
/** `run` now and at every change; with null when the caller stops. */
export function onGrid(ctx: Pick<Ctx, "undo">, run: (g: Grid | null) => void): void {
  ears.add(run);
  ctx.undo(() => { ears.delete(run); if (now) run(null); });
  if (now) run(now);
}
