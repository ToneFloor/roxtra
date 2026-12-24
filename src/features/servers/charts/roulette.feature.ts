// The way into the roulette: one button beside the filters of Charts and Discover. Its window (window.ts) loads at the press.
import { h, type Feature, type SettingId, type Start } from "../../../core";
import { button, mount } from "../../../ui";
import { iDice } from "../../../ui/icons";

const AREA = ".games-page-container", FILTERS = `${AREA} .filter-items-container`, TOOLS = "[data-rx-tools]";
const TOOL_SETTINGS: SettingId[] = ["discover.chartTools", "discover.playlists", "discover.hide"];

export const feature: Feature = { on: "discover.roulette", pages: ["charts"], when: { near: AREA } };

export const start: Start = (ctx) => {
  let off = false; // the ctx ends only after the button has left, and a window must not open meanwhile
  ctx.watch(["discover.roulette"], () => { off = true; });
  const b = button({ label: "Roulette", icon: iDice, size: "s", async onPress() {
    b.set({ busy: true });
    try {
      const { openRoulette } = await import("./window");
      if (!off && !ctx.signal.aborted) openRoulette(ctx, b.el);
    } finally { b.set({ busy: false }); }
  } });
  b.el.title = "Get a random game to play";
  b.el.setAttribute("aria-haspopup", "dialog");
  const host = h("div", { id: "rx-roul-banner", style: { flex: "none", alignSelf: "center" } });
  mount(host, { signal: ctx.signal, css: ".rx{display:flex}" }).box.append(b.el);

  let at = "", out: (() => Promise<void>) | null = null, moving = false, noFilters = false, wait: (() => void) | null = null;
  /** Where it belongs now. null: that place is still to come. */
  const seat = (): string | null => {
    const want = TOOL_SETTINGS.some((id) => ctx.get(id)) ? TOOLS : noFilters && !document.querySelector(FILTERS) ? AREA : FILTERS;
    if (document.querySelector(want)) return want;
    // Roblox may draw its filters a moment after the rest: the button would push the page down and then jump
    if (want === FILTERS) wait ??= ctx.after(1000, () => { wait = null; noFilters = true; void move(); });
    return null;
  };
  const move = async (): Promise<void> => {
    if (moving || ctx.signal.aborted) return;
    moving = true;
    for (let to = seat(); to && (to !== at || !host.isConnected); to = seat()) {
      await out?.(); // it leaves first, and by then another place may be the right one
      out = null; at = "";
      const now = seat();
      if (ctx.signal.aborted || !now) break;
      at = now; out = ctx.place(host, { at: now, where: now === AREA ? "first" : "last" });
      if (!host.isConnected) break;
    }
    moving = false;
  };
  ctx.watch(TOOL_SETTINGS, () => void move());
  // `attrs`: our row of tools gets its name only when its code has loaded, on a box that was there before
  ctx.each(`${AREA},${FILTERS},${TOOLS}`, () => { void move(); return () => { noFilters = false; void move(); }; }, { attrs: ["data-rx-tools"] });
};
