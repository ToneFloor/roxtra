// The filter window of the lists. Loads when it is opened.
import { h } from "../../../../core";
import { button } from "../../../../ui";
import { openPopover, select } from "../../../../ui/float.shared";
import { textField, toggle } from "../../../../ui/forms.shared";
import type { Spot } from "./browse";
import { baseFilter, SORTS, type Filter } from "./lists";

export function openFilters(by: HTMLElement, at: Spot, show: () => void): void {
  let f = { ...at.filter };
  const set = (p: Partial<Filter>) => { f = { ...f, ...p }; }, num = (v: string) => { const n = Number(v); return v.trim() && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null; };
  const use = () => { const own = { ...f, q: at.filter.q }; if (own.min !== null && own.max !== null && own.min > own.max) [own.min, own.max] = [own.max, own.min]; at.filter = own; pop.close(); show(); };
  const pop = openPopover(by, { label: "Filters", side: "down", body: h("div", { class: "form", style: { width: "280px" } },
    toggle({ label: "Show items that are off sale", checked: f.offSale, onChange: (v) => set({ offSale: v }) }).el, toggle({ label: "Only Limiteds", checked: f.limited, onChange: (v) => set({ limited: v }) }).el,
    at.src === "Marketplace" ? select({ label: "Sort by", value: String(f.sort), choices: SORTS.map((s) => ({ value: String(s.v), label: s.label })), onChange: (v) => set({ sort: Number(v) }) }).el : null,
    textField({ label: "Creator", placeholder: "Name of a user or group", value: f.creator, onInput: (v) => set({ creator: v.trim() }), onSubmit: use }).el,
    h("div", { class: "fields" }, textField({ label: "Lowest price", type: "number", value: f.min === null ? "" : String(f.min), onInput: (v) => set({ min: num(v) }), onSubmit: use }).el, textField({ label: "Highest price", type: "number", value: f.max === null ? "" : String(f.max), onInput: (v) => set({ max: num(v) }), onSubmit: use }).el),
    h("div", { class: "actions" }, button({ label: "Clear", kind: "quiet", onPress: () => { f = { ...baseFilter(at.src), q: at.filter.q }; use(); } }).el, button({ label: "Show", onPress: use }).el)) });
}
