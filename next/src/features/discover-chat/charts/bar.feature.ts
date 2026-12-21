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
  const root = mount(host, { signal: ctx.signal, css: `.bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s2);min-height:48px}.bar>[role=status]{margin-left:var(--rx-s1)}.bar>i{flex:1}` });
  const note = h("span", { class: "muted small", role: "status" });
  const say = (e: unknown) => { note.textContent = e instanceof Error ? e.message : "That did not work."; };
  const kids: HTMLElement[] = [];
  const has = ctx.get;
  if (has("discover.chartTools")) {
    const sort = button({ label: "Sort: Roblox order", size: "s", onPress: () => void tools.get().then((t) => t.sort(sort.el), say) });
    const filter = button({ label: "Filter", size: "s", onPress: () => void tools.get().then((t) => t.filter(filter.el), say) });
    const draw = () => {
      const { sort: by, filter: f } = getView(), set = [f.q.trim(), f.minPlayers, f.minRating].filter(Boolean).length;
      sort.set({ label: `Sort: ${SORT[by]}` }); filter.set({ label: set ? `Filter (${set})` : "Filter", pressed: set ? true : null });
    };
    ctx.undo(onView(draw)); draw(); // the view outlives a restart of this row
    kids.push(sort.el, filter.el);
  }
  kids.push(note, h("i"));
  if (has("discover.playlists")) {
    const b = button({ label: "Playlists", kind: "quiet", size: "s", onPress: () => void lists.get().then((l) => l.playlists(), say) });
    kids.push(b.el);
    void countLists((n) => b.set({ label: n ? `Playlists (${n})` : "Playlists" })).then((stop) => ctx.undo(stop), () => {}); // no number is fine
  }
  if (has("discover.hide")) {
    const b = button({ label: "Hidden", kind: "quiet", size: "s", onPress: () => void lists.get().then((l) => l.hidden(b.el), say) }), draw = () => b.set({ label: hiddenCount() ? `Hidden (${hiddenCount()})` : "Hidden" });
    ctx.undo(onView(draw)); draw();
    kids.push(b.el);
  }
  const line = () => { const s = status(); if (note.textContent !== s) note.textContent = s; };
  ctx.undo(onView(line)); line();
  root.box.append(h("div", { class: "bar", role: "toolbar", "aria-label": "ROXTRA tools for these experiences" }, ...kids));
};
