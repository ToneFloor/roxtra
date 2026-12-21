// Banned friends show as "Account Deleted". This looks for such cards and loads the part that gives them their name and picture back.
// Most people have none: then nothing else loads and nothing is asked.
import type { Feature, Start } from "../../../core";
import { wake } from "../late.shared";
import { CARDS, inspect, WATCHED } from "./find";

export const feature: Feature = { on: "friends.revealBanned", pages: ["home", "friends"], when: "idle" };
export const start: Start = (ctx) => {
  let woken = false;
  ctx.each(CARDS, (card) => { if (!woken && inspect(card)) { woken = true; ctx.undo(wake("reveal")); } }, { attrs: WATCHED });
};
