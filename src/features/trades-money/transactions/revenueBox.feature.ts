// Fills the revenue boxes that revenueView() in public.ts made, here and on a community's Configure page, once they are near the screen.
import type { Feature, Start } from "../../../core";
import { boxOf, type RevenueSource } from "../public";

export const feature: Feature = { on: "always", pages: ["transactions", "communities"], when: { near: "[data-rx-revenue]" } };
export const start: Start = (ctx) => {
  const lives = new WeakMap<Element, AbortController>();
  ctx.each("[data-rx-revenue]", (el) => {
    const src = boxOf<RevenueSource>(el);
    if (!src) return;
    if (lives.get(el)?.signal.aborted !== false) { // new, or back after it was given up
      const life = new AbortController(), stop = () => life.abort();
      lives.set(el, life);
      ctx.signal.addEventListener("abort", stop, { once: true });
      void import("./revenueView").then((m) => { if (!life.signal.aborted) m.drawRevenue(ctx, el as HTMLElement, src, life.signal); }).catch(() => { if (!life.signal.aborted) el.textContent = "Couldn't load this. Reload the page to try again."; });
    }
    // Roblox redraws around it, and then the same box comes back a moment later. Gone for good: nothing goes on reading
    return () => { ctx.after(3000, () => { if (!el.isConnected) lives.get(el)?.abort(); }); };
  });
};
