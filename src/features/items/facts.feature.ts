// "Updated" and "Sales" in Roblox's own list under "Created", in its own style. Asked for before Roblox draws that list: a row that comes later pushes
// the whole page down.
import type { Feature, Start } from "../../core";
import { date, dateTime, number } from "../../core/format";
import { asker } from "./ask";
import { economyOf } from "./data";
import { created, factsAfter, infoRow, ROW } from "./info";
import { itemOf } from "./page.shared";
import { assetFacts, wasUpdated } from "./parse.shared";

export const feature: Feature = { on: "item.updatedSales", pages: ["item"], when: "dom" };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx);
  if (!item) return;
  const f = assetFacts(await economyOf(asker(ctx), item.id));
  if (f.created) ctx.each<HTMLElement>(ROW, (r) => { // the exact time on hover; the text stays Roblox's
    const value = r === created() ? r.querySelector<HTMLElement>(".row-label + *") : null;
    if (!value || value.title) return;
    value.title = dateTime(f.created!);
    return () => value.removeAttribute("title");
  });
  const sales = f.sales ? infoRow("Sales", number(f.sales)) : null, updated = wasUpdated(f.created, f.updated) ? infoRow("Updated", date(f.updated!), dateTime(f.updated!)) : null;
  if (updated) ctx.place(updated, { at: factsAfter });
  if (sales) ctx.place(sales, { at: () => (updated?.isConnected ? updated : factsAfter()) });
};
