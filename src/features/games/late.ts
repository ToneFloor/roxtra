// An answer for one row of a list that draws only what is in view.
import type { Ctx } from "../../core";
import { again, passes } from "../../core/again";

/** null: Roblox did not say. A lost answer is asked for again as long as `row` is in the page: scrolled away and back it is a new row, which asks for itself. */
export const late = <T>(life: Pick<Ctx, "name" | "signal">, row: Element, ask: () => Promise<T>): Promise<T | null> => new Promise((ok) => {
  let first = true; // the row is not in the page yet
  void again(life, life.name, async () => {
    if (!first && !row.isConnected) return;
    first = false;
    ok(await ask().catch((e: unknown) => { if (passes(e)) throw e; return null; }));
  });
});
