// Banned friends show as "Account Deleted". This looks for such cards and loads the part that gives them their name and picture back.
// Most people have none: then nothing else loads and nothing is asked.
import type { Feature, Start } from "../../../core";
import { CARDS, inspect, WATCHED } from "./find";

export const feature: Feature = { on: "friends.revealBanned", pages: ["home", "friends"], when: "idle" };
export const start: Start = (ctx) => {
  let found = false;
  ctx.each(CARDS, (card) => {
    /** true: nothing more to wait for here. */
    const look = (): boolean => {
      const hit = !found && inspect(card);
      if (hit) { found = true; void ctx.again(async () => (await import("./reveal")).reveal(ctx)); } // from then on that one looks at every card
      return found || hit === null;
    };
    if (look()) return;
    const words = new MutationObserver(() => { if (look()) words.disconnect(); }); // Roblox puts a card there before it writes the name
    words.observe(card, { childList: true, characterData: true, subtree: true });
    return () => words.disconnect();
  }, { attrs: WATCHED });
};
