// A small button in the page's title line that opens one of our windows. The window is loaded by the first press.
import { h, type Ctx } from "../../../core";
import { button, mount, type Dialog } from "../../../ui";

export function titleButton(ctx: Ctx, id: string, label: string, open: () => Promise<Dialog>): void {
  const row = ctx.hit?.parentElement, host = h("div", { id });
  // in Roblox's title row: at its end. Else floated on the title's own line. Either way nothing below it moves
  const inRow = !!row && row.id !== "content" && getComputedStyle(row).display.endsWith("flex") && row.getBoundingClientRect().height <= 120;
  host.style.cssText = inRow ? "margin-inline-start:auto" : "float:inline-end";
  ctx.place(host, inRow ? { at: () => document.querySelector("#content h1")?.parentElement ?? null, where: "last" } : { at: "#content h1", where: "before" });
  let now: Dialog | null = null;
  const b = button({ label, size: "s", pressed: false, onPress: async () => {
    if (now) return now.close();
    b.set({ busy: true });
    try {
      const d = await open();
      if (ctx.signal.aborted) return d.close();
      now = d;
      b.set({ busy: false, pressed: true, label });
      void d.closed.then(() => { now = null; b.set({ pressed: false }); });
    } catch { b.set({ busy: false, label: "Could not load, try again" }); }
  } });
  mount(host, { signal: ctx.signal }).box.append(b.el);
  ctx.undo(() => now?.close());
}
