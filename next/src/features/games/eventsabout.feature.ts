// Without a tab of their own, the events are at the end of About. Loads when you scroll there; a game without events gets nothing.
import { h, type Feature, type Start } from "../../core";
import { showEvents } from "./eventlist.shared";

const ROBLOX = "#about .virtual-event-game-details-container"; // read in its public GameDetails bundle, 2026-12-21
export const feature: Feature = { on: { all: ["games.events", { id: "games.eventsTab", not: true }] }, pages: ["game"], when: { near: '[data-rx-slot="games/eventsabout"]' }, slot: { at: ".rbx-tab-content > #about", where: "last", height: 380 } };
export const start: Start = async (ctx) => {
  if (document.querySelector(ROBLOX)) return; // Roblox lists them itself, first in About: the same events would stand there twice
  const host = h("section", { "aria-label": "Events" });
  ctx.slot?.append(host);
  if (!await showEvents(ctx, host, false)) host.remove();
};
