// The sort menu and the filter popover of the Charts row.
import { h, type Feature, type Start } from "../../../core";
import { button } from "../../../ui";
import { openMenu, openPopover } from "../../../ui/float.shared";
import { reorder } from "../../../ui/flow.shared";
import { searchField, textField } from "../../../ui/forms.shared";
import { tools } from "../lists/doors.shared";
import { NO_FILTER, type Dir, type Sort } from "./rules";
import { getView, setMove, setView } from "./view.shared";

export const feature: Feature = { on: "discover.chartTools", pages: ["charts"], when: { hover: "[data-rx-tools]" } };

export const start: Start = (ctx) => {
  setMove(reorder);
  const by = (sort: Sort, label: string) => ({ label, checked: getView().sort === sort, onPress: () => setView({ sort, ...(sort !== getView().sort ? { dir: sort === "name" ? "asc" as const : "desc" as const } : {}) }) });
  const dir = (d: Dir) => { const { sort, dir: now } = getView(); return { label: sort === "name" ? (d === "asc" ? "A to Z" : "Z to A") : d === "asc" ? "Low to high" : "High to low", checked: now === d, disabled: sort === "default", onPress: () => setView({ dir: d }) }; };
  // The kit drops what is typed while the popover still fades in: the field would say 400 and nothing be filtered. This only changes what is
  // shown here, so any real typing counts, seen or not.
  const typed = (input: HTMLInputElement | HTMLTextAreaElement, run: (v: string) => void) => {
    let t = () => {};
    input.addEventListener("input", (e) => { if (e.isTrusted) { t(); t = ctx.after(150, () => run(input.value)); } });
  };
  const number = (label: string, value: number, max: number, set: (n: number) => void) => {
    const f = textField({ label, type: "number", value: value ? String(value) : "", placeholder: "0" });
    typed(f.input, (v) => set(Math.min(max, Math.max(0, Math.floor(Number(v)) || 0))));
    return f;
  };
  tools.set({
    sort: (at) => void openMenu(at, { label: "Sort", items: [by("default", "Roblox order"), by("players", "Players"), by("rating", "Rating"), by("name", "Name"), "line", dir("desc"), dir("asc")] }),
    filter: (at) => {
      const { filter: f } = getView(), set = (p: Partial<typeof f>) => setView({ filter: { ...getView().filter, ...p } });
      const name = searchField({ label: "Name", placeholder: "Name", value: f.q, onSearch: (q) => set({ q }) });
      typed(name.input, (q) => { if (q !== getView().filter.q) set({ q }); });
      const players = number("Players, at least", f.minPlayers, 1e9, (minPlayers) => set({ minPlayers })), rating = number("Rating, at least (%)", f.minRating, 100, (minRating) => set({ minRating }));
      const clear = button({ label: "Clear", kind: "quiet", size: "s", onPress: () => { setView({ filter: NO_FILTER }); name.set({ value: "" }); players.set({ value: "" }); rating.set({ value: "" }); } });
      openPopover(at, { label: "Filter these experiences", body: h("div", { style: { display: "grid", gap: "12px", width: "220px" } }, name.el, players.el, rating.el, clear.el) });
    },
  });
  ctx.undo(() => tools.set(null));
};
