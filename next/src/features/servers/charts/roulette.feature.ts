// The way into Discovery Roulette: one small button in a row that is already there. The window and its requests come with the press.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-207.js:3790-4120 (the banner, the window)
import { h, type Feature, type Start } from "../../../core";
import { button, mount } from "../../../ui";
import { iDice } from "../../../ui/icons";

const CHARTS = ".games-page-container", PILLS = `${CHARTS} .filter-items-container`;
// near the whole list, not its header: Simple Charts hides the header
export const feature: Feature = { on: "discover.roulette", pages: ["charts"], when: { near: CHARTS } };

export const start: Start = (ctx) => {
  const host = h("div", { id: "rx-roul-banner", style: { display: "inline-block", verticalAlign: "top" } }), root = mount(host, { signal: ctx.signal });
  const open = button({ label: "Roulette", icon: iDice, size: "s", async onPress() {
    open.set({ busy: true });
    try { (await import("./window")).openRoulette(ctx, open.el); } catch { open.set({ label: "Couldn't open. Try again" }); }
    open.set({ busy: false });
  } });
  open.el.setAttribute("aria-haspopup", "dialog"); open.el.title = "Discovery Roulette: a random game from a chart";
  root.box.append(open.el);

  let gone: (() => unknown) | null = null, spot = "", moves: Promise<unknown> = Promise.resolve();
  /** ROXTRA's row of tools (discover-chat/charts/bar), else Roblox's row of filters. Only without both a row of its own. */
  const seat = () => {
    const bar = ctx.get("discover.chartTools") || ctx.get("discover.playlists") || ctx.get("discover.hide");
    const at = bar ? "[data-rx-tools]" : !ctx.get("discover.simple") && document.querySelector(PILLS) ? PILLS : CHARTS;
    if (at === spot) return;
    spot = at;
    moves = moves.then(() => gone?.()).then(() => { if (spot === at) gone = ctx.place(host, { at, where: at === CHARTS ? "first" : "last" }); }); // leaving fades, and takes the host out at its end
  };
  seat(); ctx.watch(["discover.chartTools", "discover.playlists", "discover.hide", "discover.simple"], seat);
  ctx.each(PILLS, seat); // Roblox may draw its filters later than its page
};
