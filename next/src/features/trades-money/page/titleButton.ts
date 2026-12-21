// A small button in the page's title line that opens one of our windows. The window is loaded by the first press. When Roblox shows no
// title, the button floats at the bottom right, clear of the chat, as in 0.8.0. A title that comes later still gets it.
import { h, type Ctx } from "../../../core";
import { button, mount, type Dialog } from "../../../ui";

type Window = Pick<Dialog, "close" | "closed">;
const TITLE = "#content h1", GRACE = 1200;
/** `open` hears if the page has a title. `atOnce`: also open it now, without a press, when there is one. */
export async function titleButton(ctx: Ctx, id: string, label: string, open: (titled: boolean) => Promise<Window>, atOnce = false): Promise<void> {
  let now: Window | null = null, titled = false, busy = false, b: ReturnType<typeof button>;
  const press = async () => {
    if (busy) return;
    if (now) return now.close();
    b.set({ busy: busy = true });
    try {
      const d = await open(titled);
      if (ctx.signal.aborted) return d.close();
      now = d;
      b.set({ busy: false, pressed: true, label });
      void d.closed.then(() => { now = null; b.set({ pressed: false }); });
    } catch { b.set({ busy: false, label: "Could not load, try again" }); }
    finally { busy = false; }
  };
  // a new one for each place: the old one is still fading out when the title comes
  const make = (style: string) => {
    const host = h("div", { id, style });
    b = button({ label, size: "s", pressed: !!now, busy, onPress: () => void press() });
    mount(host, { signal: ctx.signal }).box.append(b.el);
    return host;
  };
  ctx.undo(() => now?.close());

  let title = await ctx.find(TITLE, GRACE);
  if (!title && !ctx.signal.aborted) {
    const { dock } = await import("../../../ui/toast.shared");
    if (ctx.signal.aborted) return;
    const host = make("border-radius:var(--rx-r2);background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2)"), leave = dock(host, "right");
    ctx.undo(leave);
    title = await ctx.find(TITLE, 2 ** 31 - 1);
    if (title && !ctx.signal.aborted) { host.removeAttribute("id"); leave(); }
  }
  if (!title || ctx.signal.aborted) return;
  titled = true;
  // in Roblox's title row: at its end. Else floated on the title's own line. Either way nothing below it moves
  const row = title.parentElement, inRow = !!row && row.id !== "content" && getComputedStyle(row).display.endsWith("flex") && row.getBoundingClientRect().height <= 120;
  ctx.place(make(inRow ? "margin-inline-start:auto" : "float:inline-end"), inRow ? { at: () => document.querySelector(TITLE)?.parentElement ?? null, where: "last" } : { at: TITLE, where: "before" });
  if (atOnce && !now) void press();
}
