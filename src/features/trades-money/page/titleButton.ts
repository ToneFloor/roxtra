// A small button in the page's title line that opens one of our windows. The window is loaded by the first press. When Roblox shows no
// title, the button floats at the bottom right, clear of the chat, as in 0.8.0. A title that comes later still gets it.
import { h, type Ctx } from "../../../core";
import { button, mount, type Dialog } from "../../../ui";

type Window = Pick<Dialog, "close" | "closed">;
const TITLE = "#content h1", GRACE = 1200;
// Several of them share the line, side by side at its end. Whichever loads first, the page's own button is the last one and those of a single tab come
// before it. A hidden one leaves no gap.
const SIDE = "[data-rx-title]{margin-inline-start:8px}[data-rx-title=row]{margin-inline-start:auto}[data-rx-title]:not([hidden])~[data-rx-title]{margin-inline-start:8px}";
/** `open` hears if the page has a title. `atOnce`: also open it now, without a press, when there is one. `here`: for one tab of the page only, asked again
 *  when the address changes; elsewhere the button is hidden and its window closes. */
export async function titleButton(ctx: Ctx, id: string, label: string, open: (titled: boolean) => Promise<Window>, atOnce = false, here?: () => boolean): Promise<void> {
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
  let host: HTMLElement | undefined;
  const sync = () => { if (!host) return; host.hidden = here?.() === false; if (host.hidden) now?.close(); };
  const make = (style: string, at?: "row" | "line") => {
    host = h("div", { id, style, "data-rx-title": at });
    sync();
    b = button({ label, size: "s", pressed: !!now, busy, onPress: () => void press() });
    mount(host, { signal: ctx.signal }).box.append(b.el);
    return host;
  };
  ctx.undo(() => now?.close());
  ctx.style(SIDE); ctx.url(() => sync());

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
  // a button that is there already knows which: its window may have made the row tall by now
  const other = () => document.querySelector<HTMLElement>(`[data-rx-title]:not(#${id})`), first = other()?.dataset["rxTitle"], row = title.parentElement;
  const inRow = first ? first === "row" : !!row && row.id !== "content" && getComputedStyle(row).display.endsWith("flex") && row.getBoundingClientRect().height <= 120;
  if (inRow) ctx.place(make("", "row"), { at: () => (here ? other()?.previousElementSibling : null) ?? document.querySelector(TITLE)?.parentElement?.lastElementChild ?? null, where: "after" });
  else ctx.place(make("float:inline-end", "line"), { at: () => (here ? null : other()) ?? document.querySelector<HTMLElement>(TITLE), where: "before" });
  if (atOnce && !now) void press();
}
