import { h, type Ctx } from "../../core";

/** One of the area's own style elements, with a fixed id. `before`: stay in front of that one, so its rules win. */
export function sheet(ctx: Pick<Ctx, "undo">, id: string, before?: string): (css: string) => void {
  const el = h("style", { id });
  ctx.undo(() => el.remove());
  return (css) => {
    if (el.textContent !== css) el.textContent = css;
    if (!css) return el.remove();
    if (el.isConnected) return;
    document.getElementById(id)?.remove();
    const next = before ? document.getElementById(before) : null;
    if (next) next.before(el); else (document.head ?? document.documentElement).append(el);
  };
}
