// Fills the box that valueCard() in public.ts made on a Limited's page: Rolimons' value and the price chart. The items area decides where
// it stands and hands over the numbers it already read.
import type { Feature, Start } from "../../../core";
import { boxOf, type ValueCard } from "../public";

export const feature: Feature = { on: "item.insights", pages: ["item"], when: { near: "[data-rx-value]" } };
export const start: Start = (ctx) => {
  const done = new WeakSet<Element>();
  ctx.each<HTMLElement>("[data-rx-value]", (el) => {
    const o = boxOf<ValueCard>(el);
    if (!o || done.has(el)) return; // not ours, or Roblox only moved it
    done.add(el);
    void import("./valueView").then((m) => { if (!ctx.signal.aborted) m.drawValue(ctx, el, o); }).catch(() => { done.delete(el); });
  });
};
