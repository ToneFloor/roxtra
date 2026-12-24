// In a narrow window "Hide owned" and "Block list" stand right above the results (filterButton in marks.shared.ts). They come with the first cards:
// their room is there before, so the results do not move down.
import type { Feature, Start } from "../../../core";
import { afterLoad } from "../../../core/loaded";
import { viewer } from "../../../core/net";

export const feature: Feature = { on: { any: [{ all: ["catalog.ownedMarker", "catalog.hideOwned"] }, "discover.hide"] }, pages: ["catalog"], when: "dom" };
export const start: Start = (ctx) => {
  if (viewer() === null) return; // both belong to an account
  const room = ctx.style("@media (max-width:991px){.catalog-results:not(.rx-filters~*){margin-top:32px}}");
  afterLoad(ctx, 15_000, () => room("")); // neither came
};
