// The tools of Charts, in Roblox's own row of filters. Only the buttons: what they open arrives when the pointer or the focus reaches the row.
import { h, type Feature, type Start } from "../../../core";
import { button, mount } from "../../../ui";
import { select } from "../../../ui/float.shared";
import { iFilter } from "../../../ui/icons";
import { lists, LISTS, tools, TOOLS } from "../lists/doors.shared";
import { countLists } from "../lists/store.shared";
import { LIST, UNIT } from "./gamecard.shared";
import type { Dir, Sort } from "./rules";
import { getView, hiddenCount, onView, setView, status } from "./view.shared";

const PILLS = ".games-page-container .filter-items-container", ROW = "flex:1 1 auto;min-width:0";

export const feature: Feature = {
  on: { any: ["discover.playlists", "discover.chartTools", "discover.hide"] }, pages: ["charts"], when: { near: UNIT }, // the cards first; the slot keeps the place
  slot: { at: PILLS, where: "last", height: 32 },
};

const SORTS = [["default-desc", "Roblox order"], ["players-desc", "Most players"], ["players-asc", "Fewest players"], ["rating-desc", "Highest rating"], ["rating-asc", "Lowest rating"], ["name-asc", "Name: A to Z"], ["name-desc", "Name: Z to A"]] as const;
type By = (typeof SORTS)[number][0];
export const start: Start = async (ctx) => {
  const host = ctx.slot?.isConnected ? ctx.slot : h("div");
  if (host === ctx.slot) host.style.cssText += ROW;
  else { // no filters on this page, or not yet
    const title = document.querySelector(".games-list-header"), list = document.querySelector(LIST);
    ctx.place(host, list ? { at: LIST, where: "before" } : title ? { at: ".games-list-header" } : { at: () => document.querySelector(UNIT)?.closest("#content,main") ?? null, where: "first" });
    host.style.cssText = `padding:8px ${list ? 12 : 0}px 8px 10px`; // the grid of a full list has 12 px at its sides
    ctx.each(PILLS, (row) => { host.style.cssText = ROW; row.append(host); });
  }
  host.setAttribute(LISTS, ""); host.setAttribute(TOOLS, ""); // reaching for the row loads both parts
  const root = mount(host, { signal: ctx.signal, css: `.bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s2);min-height:32px}.bar>[role=status]{margin-left:var(--rx-s1)}.bar>i{flex:1}` });
  const note = h("span", { class: "muted small", role: "status" });
  let said = "";
  const say = (e: Error) => { note.textContent = e.message; };
  /** Shows that the press counted while the part it needs still loads. */
  const wait = <T>(b: ReturnType<typeof button>, part: Promise<T>, use: (t: T) => void) => { b.set({ busy: true }); note.textContent = said; void part.finally(() => b.set({ busy: false })).then(use, say); };
  const sort = select<By>({ label: "Sort", hideLabel: true, size: "s", value: "default-desc", choices: SORTS.map(([value, label]) => ({ value, label })), onChange: (v) => { const [by, dir] = v.split("-") as [Sort, Dir]; setView({ sort: by, dir }); } });
  const filter = button({ label: "Filter", icon: iFilter, size: "s", onPress: () => wait(filter, tools.get(), (t) => t.filter(filter.el)) });
  const saved = button({ label: "Playlists", size: "s", onPress: () => wait(saved, lists.get(), (l) => l.playlists()) });
  const hide = button({ label: "Hidden", size: "s", onPress: () => wait(hide, lists.get(), (l) => l.hidden(hide.el)) });
  const draw = () => {
    const { sort: by, dir, filter: f } = getView(), set = [f.q.trim(), f.minPlayers, f.minRating].filter(Boolean).length, n = hiddenCount(), s = status();
    sort.set({ value: `${by}-${dir}` as By }); filter.set({ label: set ? `Filter (${set})` : "Filter", pressed: set ? true : null });
    hide.set({ label: n ? `Hidden (${n})` : "Hidden" });
    if (said !== s) note.textContent = said = s; // only what is new: "Couldn't load your lists" stays when the next card comes
  };
  let counted = false;
  /** One of the three going on or off does not restart this row: its buttons come and go. */
  const which = () => {
    const chart = ctx.get("discover.chartTools"), play = ctx.get("discover.playlists"), hides = ctx.get("discover.hide");
    if (!chart && !play && !hides) return; // the whole row is on its way out
    sort.el.hidden = filter.el.hidden = !chart; saved.el.hidden = !play; hide.el.hidden = !hides;
    if (!play || counted) return;
    counted = true;
    void countLists((n) => saved.set({ label: n ? `Playlists (${n})` : "Playlists" })).then((stop) => ctx.undo(stop), () => { counted = false; }); // no number is fine
  };
  ctx.undo(onView(draw)); draw(); // the view outlives a restart of this row
  which(); ctx.watch(["discover.chartTools", "discover.playlists", "discover.hide"], which);
  // the slot: Discovery Roulette (servers/charts) puts its button inside [data-rx-tools]
  root.box.append(h("div", { class: "bar", role: "toolbar", "aria-label": "ROXTRA tools for these games" }, filter.el, sort.el, h("slot"), note, h("i"), saved.el, hide.el));
};
