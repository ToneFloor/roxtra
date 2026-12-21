// The "Trade insights" button in the page's title line. The panel is loaded by the first press; until then no trade is read for it.
import { h, type Feature, type Start } from "../../../core";
import { button, mount } from "../../../ui";
import type { Dialog } from "../../../ui";

export const feature: Feature = { on: "trades.insights", pages: ["trades"], when: { near: "#content h1" } };
export const start: Start = (ctx) => {
  const title = ctx.hit as HTMLElement, row = title.parentElement, host = h("div", { id: "rx-trades" });
  // in Roblox's title row: at its end. Else floated on the title's own line. Either way nothing below it moves
  const inRow = !!row && row.id !== "content" && getComputedStyle(row).display.endsWith("flex") && row.getBoundingClientRect().height <= 120;
  host.style.cssText = inRow ? "margin-inline-start:auto" : "float:inline-end";
  ctx.place(host, inRow ? { at: () => document.querySelector("#content h1")?.parentElement ?? null, where: "last" } : { at: "#content h1", where: "before" });
  let open: Dialog | null = null;
  const b = button({ label: "Trade insights", size: "s", pressed: false, onPress: async () => {
    if (open) return open.close();
    b.set({ busy: true });
    try {
      const { openInsights } = await import("./insights");
      if (ctx.signal.aborted) return;
      open = openInsights(ctx);
      b.set({ busy: false, pressed: true });
      void open?.closed.then(() => { open = null; b.set({ pressed: false }); });
    } catch { b.set({ busy: false, label: "Could not load, try again" }); }
  } });
  mount(host, { signal: ctx.signal }).box.append(b.el);
  ctx.undo(() => open?.close());
};
