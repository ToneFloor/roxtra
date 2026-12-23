// The Filters window of the grid search. Loaded on the first press. Every change counts at once.
import { h } from "../../../core";
import { button } from "../../../ui";
import { segments } from "../../../ui/flow.shared";
import { openPopover } from "../../../ui/float.shared";
import { checkbox, textField } from "../../../ui/forms.shared";
import { type Filter, NONE, typedPrice } from "./gridFilter";

export function openFilters(at: HTMLElement, f: Filter, use: (f: Filter) => void): void {
  const put = (p: Partial<Filter>) => { f = { ...f, ...p }; use(f); };
  const creator = textField({ label: "Creator", placeholder: "Name of a player or community", value: f.creator, onInput: (v) => put({ creator: v }) });
  const price = (label: string, key: "min" | "max") => textField({ label, type: "number", maxLength: 12, value: f[key] === null ? "" : String(f[key]), onInput: (v) => put({ [key]: typedPrice(v) }) });
  const min = price("Lowest price", "min"), max = price("Highest price", "max");
  const sale = segments<Filter["sale"]>({ label: "Availability", value: f.sale, choices: [{ value: "all", label: "All" }, { value: "on", label: "On sale" }, { value: "off", label: "Off sale" }], onChange: (v) => put({ sale: v }) });
  const limited = checkbox({ label: "Limiteds only", checked: f.limited, onChange: (v) => put({ limited: v }) });
  const clear = button({ label: "Clear filters", kind: "quiet", size: "s", onPress: () => {
    put(NONE);
    for (const t of [creator, min, max]) t.set({ value: "" });
    sale.set({ value: "all" }); limited.set({ checked: false });
  } });
  openPopover(at, { label: "Filters", side: "down", body: h("div", { style: { display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: "12px", width: "280px" } },
    h("div", { style: { display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: "12px" } }, min.el, max.el), creator.el, sale.el, limited.el, h("div", null, clear.el)) });
}
