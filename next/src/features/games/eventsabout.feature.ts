// Without a tab of their own, the events are at the end of About. Loads when you scroll there; a game without events gets nothing.
import { h, type Feature, type Start } from "../../core";
import { showEvents } from "./eventlist.shared";

export const feature: Feature = { on: { all: ["games.events", { id: "games.eventsTab", not: true }] }, pages: ["game"], when: { near: '[data-rx-slot="games/eventsabout"]' }, slot: { at: ".rbx-tab-content > #about", where: "last", height: 380 } };
export const start: Start = async (ctx) => {
  const host = h("section", { "aria-label": "Events" });
  ctx.slot?.append(host);
  if (!await showEvents(ctx, host, false)) host.remove();
};
