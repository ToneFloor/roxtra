// Roblox's Updated stat as "12 minutes ago", counting while the page is open.
import type { Feature, Start } from "../../core";
import { feedsOf, gameOf, MINUTE, ownValue, statsOf, VALUES } from "./game.shared";
import { agoText, exactText } from "./logic/ago";

export const feature: Feature = { on: "games.updatedAgo", pages: ["game"], when: { appears: ".game-stat-container" } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  const { numbers } = feedsOf(game.universeId), show = ownValue(ctx, "rx-upd");
  const paint = () => {
    const g = numbers.value?.stats, row = g && statsOf(g).get("updated");
    if (!g?.updated || !row) return;
    const el = show(row, agoText(g.updated, Date.now()));
    el.title = `Updated ${exactText(g.updated)}`; el.dataset.rxTime = new Date(g.updated).toISOString();
  };
  numbers.follow(ctx, 5 * MINUTE, paint); // catches a new upload
  ctx.every(30_000, paint);
  ctx.each(VALUES, paint);
};
