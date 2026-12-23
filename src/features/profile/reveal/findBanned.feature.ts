// Banned friends show as "Account Deleted". This looks for such cards and loads the part that gives them their name and picture back.
// Most people have none: then nothing else loads and nothing is asked.
import type { Feature, Start } from "../../../core";
import { CARDS, inspect, WATCHED } from "./find";

export const feature: Feature = { on: "friends.revealBanned", pages: ["home", "friends"], when: "idle" };
export const start: Start = (ctx) => {
  let found = false;
  ctx.each(CARDS, (card) => {
    const look = () => { if (found || !inspect(card)) return; found = true; void import("./reveal").then((m) => { if (!ctx.signal.aborted) m.reveal(ctx); }, () => { found = false; }); };
    const words = new MutationObserver(look); // Roblox puts a card there before it writes the name
    words.observe(card, { childList: true, characterData: true, subtree: true });
    look();
    return () => words.disconnect();
  }, { attrs: WATCHED });
};
