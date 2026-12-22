// Roblox's own list of facts on an item page ("Type", "Created", ...): finding a row, and a new one in the same style.
import { h } from "../../core";

export const ROW = "#item-details .item-info-row-container";
export const rows = () => [...document.querySelectorAll<HTMLElement>(ROW)].filter((r) => !r.hasAttribute("data-rx-row"));
export const created = () => rows().find((r) => /^\s*Created\s*$/i.test(r.querySelector(".row-label")?.textContent ?? "")) ?? null;
/** After Created; without it before the description; else at the end. Row ids repeat on Roblox's page, so the label decides. */
export function factsAfter(): Element | null {
  const all = rows(), text = all.findIndex((r) => r.classList.contains("toggle-target"));
  return created() ?? (text > 0 ? all[text - 1] : all.at(-1)) ?? null;
}
export const infoRow = (label: string, text: string, title = ""): HTMLElement => h("div", { class: "clearfix item-info-row-container", "data-rx-row": label.toLowerCase() },
  h("div", { class: "font-header-1 text-subheader text-label text-overflow row-label" }, label), h("span", { class: "font-body text", title }, text));
