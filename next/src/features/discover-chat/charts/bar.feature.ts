// The row of tools under the Charts title. Only the buttons: what they open arrives when the pointer or the focus reaches the row.
import { h, type Feature, type Start } from "../../../core";
import { button, mount } from "../../../ui";
import { lists, LISTS, tools, TOOLS } from "../lists/doors.shared";
import { countLists } from "../lists/store.shared";
import { UNIT } from "./gamecard.shared";
import { getView, hiddenCount, onView, status } from "./view.shared";

export const feature: Feature = {
  on: { any: ["discover.playlists", "discover.chartTools", "discover.hide"] }, pages: ["charts"], when: { near: UNIT }, // the cards first; the slot keeps the row's place
  slot: { at: ".games-list-header", where: "after", height: 48 },
};

const SORT = { default: "Roblox order", players: "players", rating: "rating", name: "name" };
export const start: Start = async (ctx) => {
  const host = ctx.slot?.isConnected ? ctx.slot : h("div");
  if (host !== ctx.slot) ctx.place(host, { at: () => document.querySelector(UNIT)?.closest("#content,main") ?? null, where: "first" }); // no title on this page
  host.setAttribute(LISTS, ""); host.setAttribute(TOOLS, ""); // reaching for the row loads both parts
  const root = mount(host, { signal: ctx.signal, css: `.bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s2);min-height:48px;padding-inline:10px 0}.bar>[role=status]{margin-left:var(--rx-s1)}.bar>i{flex:1}` });
  const note = h("span", { class: "muted small", role: "status" });
  const say = (e: unknown) => { note.textContent = e instanceof Error ? e.message : "That did not work."; };
  const sort = button({ label: "Sort: Roblox order", size: "s", onPress: () => void tools.get().then((t) => t.sort(sort.el), say) });
  const filter = button({ label: "Filter", size: "s", onPress: () => void tools.get().then((t) => t.filter(filter.el), say) });
  const saved = button({ label: "Playlists", kind: "quiet", size: "s", onPress: () => void lists.get().then((l) => l.playlists(), say) });
  const hide = button({ label: "Hidden", kind: "quiet", size: "s", onPress: () => void lists.get().then((l) => l.hidden(hide.el), say) });
  const draw = () => {
    const { sort: by, filter: f } = getView(), set = [f.q.trim(), f.minPlayers, f.minRating].filter(Boolean).length, n = hiddenCount(), s = status();
    sort.set({ label: `Sort: ${SORT[by]}` }); filter.set({ label: set ? `Filter (${set})` : "Filter", pressed: set ? true : null });
    hide.set({ label: n ? `Hidden (${n})` : "Hidden" });
    if (note.textContent !== s) note.textContent = s;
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
  root.box.append(h("div", { class: "bar", role: "toolbar", "aria-label": "ROXTRA tools for these experiences" }, sort.el, filter.el, h("slot"), note, h("i"), saved.el, hide.el));
};
