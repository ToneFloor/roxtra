// A small button in the page's title line that opens one of our windows. The window is loaded by the first press.
import { h, type Ctx } from "../../../core";
import { button, mount, type Dialog } from "../../../ui";

type Window = Pick<Dialog, "close" | "closed">;
/** `atOnce`: also open it now, without a press. */
export function titleButton(ctx: Ctx, id: string, label: string, open: () => Promise<Window>, atOnce = false): void {
  const row = ctx.hit?.parentElement, host = h("div", { id });
  // in Roblox's title row: at its end. Else floated on the title's own line. Either way nothing below it moves
  const inRow = !!row && row.id !== "content" && getComputedStyle(row).display.endsWith("flex") && row.getBoundingClientRect().height <= 120;
  host.style.cssText = inRow ? "margin-inline-start:auto" : "float:inline-end";
  ctx.place(host, inRow ? { at: () => document.querySelector("#content h1")?.parentElement ?? null, where: "last" } : { at: "#content h1", where: "before" });
  let now: Window | null = null;
  const b = button({ label, size: "s", pressed: false, onPress: () => void press() }), press = async () => {
    if (now) return now.close();
    b.set({ busy: true });
    try {
      const d = await open();
      if (ctx.signal.aborted) return d.close();
      now = d;
      b.set({ busy: false, pressed: true, label });
      void d.closed.then(() => { now = null; b.set({ pressed: false }); });
    } catch { b.set({ busy: false, label: "Could not load, try again" }); }
  };
  mount(host, { signal: ctx.signal }).box.append(b.el);
  ctx.undo(() => now?.close());
  if (atOnce) void press();
}
