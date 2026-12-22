// The exact numbers behind Roblox's rounded stats and like bar. Nothing is read before you point at one.
import type { Ctx, Feature, Start } from "../../core";
import { feedsOf, gameOf, statsOf, VALUES } from "./game.shared";
import { statTips } from "./logic/stats";

export const feature: Feature = { on: "games.statTips", pages: ["game"], when: { hover: ".game-stat, .voting-panel" } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  const { numbers, votes } = feedsOf(game.universeId), tip = titles(ctx);
  const paint = () => {
    const n = numbers.value, t = statTips(n?.raw, votes.value?.raw);
    if (n) for (const [key, row] of statsOf(n.stats)) if (key !== "updated") tip(row.box, t[key]);
    tip(document.querySelector(".voting-panel"), t.votes);
    tip(document.querySelector(".voting-panel .count-left"), t.up);
    tip(document.querySelector(".voting-panel .count-right"), t.down);
  };
  numbers.follow(ctx, 0, paint); // also after every live read, so the tip never lags behind the number
  votes.follow(ctx, 0, paint);
  ctx.each(VALUES, paint);
};

/** Our titles, taken off again on stop. */
function titles(ctx: Ctx): (el: HTMLElement | null, text: string | null) => void {
  const mine = new Map<HTMLElement, string>();
  ctx.undo(() => { for (const [el, old] of mine) el.title = old; });
  return (el, text) => { if (!el || !text) return; if (!mine.has(el)) mine.set(el, el.title); el.title = text; };
}
