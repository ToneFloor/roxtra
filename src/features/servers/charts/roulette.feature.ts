// The way into Discovery Roulette: one quiet row under the Charts filters. The window and its requests come with the press.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-207.js:3790-4120 (the banner, the window)
import { h, type Feature, type Start } from "../../../core";
import { button, mount } from "../../../ui";
import { iDice } from "../../../ui/icons";

const CHARTS = ".games-page-container", HEADER = ".games-page-container .games-list-header", FILTERS = ".games-page-container .filters-container";
// near the whole list, not its header: Simple Charts hides the header
export const feature: Feature = { on: "discover.roulette", pages: ["charts"], when: { near: CHARTS }, slot: { at: FILTERS, where: "after", height: 56 } };

export const start: Start = (ctx) => {
  const host = ctx.slot ?? h("div"), root = mount(host, { signal: ctx.signal, css: ".row{display:flex;align-items:center;gap:12px;min-height:56px;padding-inline:10px}" });
  host.id = "rx-roul-banner";
  const open = button({ label: "Open roulette", icon: iDice, size: "s", async onPress() {
    open.set({ busy: true });
    try { (await import("./window")).openRoulette(ctx, row); } catch { open.set({ label: "Couldn't open. Try again" }); }
    open.set({ busy: false });
  } });
  open.el.setAttribute("aria-haspopup", "dialog");
  const words = h("span", null, h("b", null, "Discovery Roulette"), h("span", { class: "muted" }, "  A random game from a chart.")), row = h("div", { class: "row" }, open.el, words);
  root.box.append(row);
  const simple = () => { words.hidden = ctx.get("discover.simple"); };
  simple(); ctx.watch(["discover.simple"], simple);
  if (!ctx.slot) ctx.place(host, { at: HEADER, where: "after" });
};
