// In a narrow window "Hide owned" and "Block list" stand right above the results (filterButton in marks.shared.ts). They come with the first cards:
// their room is there before, so the results do not move down.
import type { Feature, Start } from "../../../core";
import { afterLoad } from "../../../core/loaded";

export const feature: Feature = { on: { any: [{ all: ["catalog.ownedMarker", "catalog.hideOwned"] }, "discover.hide"] }, pages: ["catalog"], when: "now" };
export const start: Start = async (ctx) => {
  await ctx.find('meta[name="user-data"]'); // both belong to an account
  const room = ctx.style("@media (max-width:991px){.catalog-results:not(.rx-filters~*){margin-top:32px!important}}");
  afterLoad(ctx, 15_000, () => room("")); // neither came
};
