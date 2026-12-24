// In a window under 1500 px "Hide owned" and "Block list" stand right above the results (filterButton in marks.shared.ts). They come with the first cards:
// their room is there before, so the results do not move down.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: { any: [{ all: ["catalog.ownedMarker", "catalog.hideOwned"] }, "discover.hide"] }, pages: ["catalog"], when: "now" };
export const start: Start = async (ctx) => {
  await ctx.find('meta[name="user-data"]'); // both belong to an account
  ctx.style("@media (max-width:1499px){body:not(:has(.rx-filters)) .catalog-results{margin-top:32px!important}}"); // no hits, no buttons: it stays, and nothing moves
};
