// Fills the revenue boxes that revenueView() in public.ts made, here and on a community's Configure page, once they are near the screen.
import { h, type Feature, type Start } from "../../../core";
import { mount } from "../../../ui";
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
      const load = () => void import("./revenueView").then((m) => { if (life.signal.aborted) return; const box = h("div"); el.replaceChildren(box); m.drawRevenue(ctx, box, src, life.signal); }).catch(async (e: unknown) => {
        const { failed } = await import("../../../ui/flow.shared"), box = h("div");
        if (life.signal.aborted) return;
        mount(box, { signal: life.signal }).box.append(failed("Couldn't load the revenue.", e, load));
        el.replaceChildren(box);
      }).catch(() => undefined);
      load();
    }
    // Roblox redraws around it, and then the same box comes back a moment later. Gone for good: nothing goes on reading
    return () => { ctx.after(3000, () => { if (!el.isConnected) lives.get(el)?.abort(); }); };
  });
};
