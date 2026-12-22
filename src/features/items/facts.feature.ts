// "Updated" and "Sales" in Roblox's own list under "Created", in its own style.
import type { Feature, Start } from "../../core";
import { date } from "../../core/format";
import { asker } from "./ask";
import { economyOf } from "./data";
import { created, factsAfter, infoRow, ROW } from "./info";
import { itemOf } from "./page.shared";
import { assetFacts, fullDate, wasUpdated } from "./parse.shared";

export const feature: Feature = { on: "item.updatedSales", pages: ["item"], when: { near: ROW } };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx);
  if (!item) return;
  const f = assetFacts(await economyOf(asker(ctx), item.id));
  if (f.created) ctx.each<HTMLElement>(ROW, (r) => { // the exact time on hover; the text stays Roblox's
    const value = r === created() ? r.querySelector<HTMLElement>(".row-label + *") : null;
    if (!value || value.title) return;
    value.title = fullDate(f.created!);
    return () => value.removeAttribute("title");
  });
  const sales = f.sales ? infoRow("Sales", f.sales.toLocaleString("en-US")) : null, updated = wasUpdated(f.created, f.updated) ? infoRow("Updated", date(f.updated!), fullDate(f.updated!)) : null;
  if (updated) ctx.place(updated, { at: factsAfter });
  if (sales) ctx.place(sales, { at: () => (updated?.isConnected ? updated : factsAfter()) });
};
