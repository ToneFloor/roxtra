// Roblox answered 404 but shows an error page we don't know: after a while the card comes anyway. A normal page ends at the first line.
import { h, type Feature, type Start } from "../../../core";

export const feature: Feature = { on: "items.hidden", pages: ["item", "bundle"], when: "idle" };
export const start: Start = (ctx) => {
  const nav = performance.getEntriesByType("navigation")[0] as (PerformanceNavigationTiming & { responseStatus?: number }) | undefined;
  if (nav?.responseStatus !== 404 || new URL(nav.name).pathname !== location.pathname) return;
  ctx.after(6000, () => void ctx.place(h("i", { "data-rx-lost": "", style: "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none" }), { at: "body", where: "last" }));
};
