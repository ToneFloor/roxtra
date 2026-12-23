// A small button in the page's title line that opens one of our windows. The window is loaded by the first press. When Roblox shows no
// title, the button floats at the bottom right, clear of the chat, as in 0.8.0. A title that comes later still gets it.
import { h, type Ctx } from "../../../core";
import { button, mount, type Dialog } from "../../../ui";
import { iChart, iHistory, iSearch, iServer, iTrash } from "../../../ui/icons";

type Window = Pick<Dialog, "close" | "closed">;
const ICONS: Record<string, string> = { "rx-trades": iChart, "rx-spend": iHistory, "rx-inv-open": iSearch, "rx-badges-remove": iTrash, "rx-ps-bulk": iServer };
const TITLE = "#content h1", GRACE = 8000; // Roblox often writes it seconds late, and a button that jumps is worse than one that waits
// Right beside the title's words, inside it, like "Customize Home". Whichever loads first, the page's own button stands first and those of a single tab
// follow it. A hidden one leaves no gap, and one that finds no room starts a line of its own, right below the title's first letter.
const SIDE = "h1:has(>[data-rx-title]){display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px}[data-rx-title]:not([hidden])~[data-rx-title]:not([hidden]){margin-inline-start:-8px}";
/** `open` hears if the page has a title. `atOnce`: also open it now, without a press, when there is one. `here`: for one tab of the page only, asked again
 *  when the address changes; elsewhere the button is hidden and its window closes. */
export async function titleButton(ctx: Ctx, id: string, label: string, open: (titled: boolean) => Promise<Window>, atOnce = false, here?: () => boolean): Promise<void> {
  let now: Window | null = null, titled = false, busy = false, b: ReturnType<typeof button>;
  const press = async () => {
    if (busy) return;
    if (now) return now.close();
    b.set({ busy: busy = true });
    try {
      const d = now = await open(titled);
      b.set({ busy: false, pressed: true, label });
      void d.closed.then(() => { now = null; b.set({ pressed: false }); });
      if (ctx.signal.aborted || here?.() === false) d.close(); // another page or tab came while the file loaded
    } catch { b.set({ busy: false, label: "Couldn't load, try again" }); }
    finally { busy = false; }
  };
  // a new one for each place: the old one is still fading out when the title comes
  let host: HTMLElement | undefined;
  const sync = () => { if (!host) return; host.hidden = here?.() === false; if (host.hidden) now?.close(); };
  const make = (style: string, at?: "row" | "line") => {
    host = h("div", { id, style, "data-rx-title": at });
    sync();
    b = button({ label, icon: ICONS[id], size: "s", pressed: !!now, busy, onPress: () => void press() });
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
  // "row": the title stands in a flex row of Roblox's, and what opens in the page goes below all of it (inventory/panel.ts)
  // a button that is there already knows which: its window may have made the row tall by now
  const other = () => document.querySelector<HTMLElement>(`[data-rx-title]:not(#${id})`), first = other()?.dataset["rxTitle"], row = title.parentElement;
  const inRow = first ? first === "row" : !!row && row.id !== "content" && getComputedStyle(row).display.endsWith("flex") && row.getBoundingClientRect().height <= 120;
  const el = make("", inRow ? "row" : "line");
  ctx.place(el, { at: TITLE, where: "last" });
  if (!here) other()?.before(el);
  if (atOnce && !now) void press();
}
