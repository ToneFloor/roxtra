// What is in the Events tab. Starts when the tab is first shown.
import { h, type Feature, type Start } from "../../core";
import { showEvents } from "./eventlist.shared";

export const feature: Feature = { on: { all: ["games.events", "games.eventsTab"] }, pages: ["game"], when: { near: "#rx-events" } };
export const start: Start = async (ctx) => {
  const host = h("div");
  ctx.place(host, { at: "#rx-events", where: "first" });
  await showEvents(ctx, host, true);
};
