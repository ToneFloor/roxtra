import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: "bar.hidePlus", pages: "*", when: "now" };
/** Mark the Roblox Plus row, so appearance.ts can take the whole row away without a :has(). */
export const start: Start = (ctx) => ctx.each('#left-navigation-container nav>ul>li>a[href$="/plus"]', (a) => {
  const li = a.parentElement;
  li?.setAttribute("data-rx-plus", "");
  return () => li?.removeAttribute("data-rx-plus");
}, { attrs: ["href"] });
