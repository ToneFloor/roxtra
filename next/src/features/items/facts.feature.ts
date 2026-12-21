// "Updated" and "Sales" in Roblox's own list under "Created", in its own style.
import { h, type Feature, type Start } from "../../core";
import { date } from "../../core/format";
import { asker } from "./ask";
import { economyOf } from "./data";
import { itemOf } from "./page.shared";
import { assetFacts, fullDate, wasUpdated } from "./parse.shared";

const ROW = "#item-details .item-info-row-container";
const rows = () => [...document.querySelectorAll<HTMLElement>(ROW)].filter((r) => !r.hasAttribute("data-rx-row"));
const created = () => rows().find((r) => /^\s*Created\s*$/i.test(r.querySelector(".row-label")?.textContent ?? ""));
/** After Created; without it before the description; else at the end. Row ids repeat on Roblox's page, so the label decides. */
export function factsAfter(): Element | null {
  const all = rows(), text = all.findIndex((r) => r.classList.contains("toggle-target"));
  return created() ?? (text > 0 ? all[text - 1] : all.at(-1)) ?? null;
}
const infoRow = (label: string, text: string, title = ""): HTMLElement => h("div", { class: "clearfix item-info-row-container", "data-rx-row": label.toLowerCase() },
  h("div", { class: "font-header-1 text-subheader text-label text-overflow row-label" }, label), h("span", { class: "font-body text", title }, text));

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
