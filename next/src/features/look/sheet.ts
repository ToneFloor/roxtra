import { h, type Ctx } from "../../core";

/** Later wins: ours, the look settings, the worn pack, the user's own CSS. */
const ORDER = ["page", "global", "pack", "custom"].map((x) => `roxtra-${x}`);
/** One of the area's own style elements, always in this order, whichever comes first. Takes over from an element with that id, also when
 *  there is nothing to say: an early script may have put it there, and not in its place. An id that is not listed goes in front. */
export function sheet(ctx: Pick<Ctx, "undo">, id: string): (css: string) => void {
  const el = h("style", { id });
  ctx.undo(() => el.remove());
  return (css) => {
    if (el.textContent !== css) el.textContent = css;
    if (css && el.isConnected) return;
    document.getElementById(id)?.remove();
    if (!css) return;
    const i = ORDER.indexOf(id), there = (ids: string[]) => ids.map((x) => document.getElementById(x)).find(Boolean), next = there(ORDER.slice(i + 1)), last = there(ORDER.slice(0, i).reverse());
    if (next) next.before(el); else if (last) last.after(el); else (document.head ?? document.documentElement).append(el);
  };
}
