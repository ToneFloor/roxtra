// The visits of all public games together, once the row is on screen: up to 10 requests.
import { h, type Feature, type Start } from "../../core";
import { number } from "../../core/format";
import { enter } from "../../ui";
import { isAbort, publicGames } from "./api";
import { sum } from "./games";
import { pill, ROW } from "./pill";

export const feature: Feature = { on: "groups.placeVisits", pages: ["communities"], when: { near: ROW } };
export const start: Start = async (ctx) => {
  if (!ctx.page.id) return;
  const text = h("span", null, h("i", { class: "rx-gx-wait" }), "Place Visits"), p = pill(ctx, "visits", text, "Visits of all public games of this community added up");
  try {
    const { list, capped } = await publicGames(ctx, ctx.page.id), all = list.length ? sum(list.map((g) => g.visits)) : 0;
    if (all === null) return void p.out(); // Roblox gave no numbers: no pill, not a 0
    text.textContent = `${number(all)}${capped ? "+" : ""} Place Visits`;
    if (capped) p.el.title += " (first 500 games)";
    p.el.classList.add("rx-gx-visits");
    void enter(text, { from: "fade" });
  } catch (e) { void p.out(); if (!isAbort(e)) throw e; }
};
