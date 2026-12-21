// The only part of the ROXTRA card that is on the page from the start: an empty Details row with its height kept free. The rest (block.feature.ts)
// loads when this row is almost on screen.
import type { Feature, Start } from "../../core";
import { mark } from "./page.shared";
import { itemRow } from "./public.shared";

export const feature: Feature = { on: "items.extras", pages: ["item", "bundle"], when: { appears: "#item-details-container, #item-container" } };
export const start: Start = (ctx) => {
  if (!ctx.page.id) return;
  const row = itemRow(ctx, "details");
  row.style.minHeight = "92px";
  mark(row, "block");
};
