// Roblox's Active, Favorites and Visits keep counting while the page is open.
// Idea from RoGold v2.1.2 ("Live Update", main-1.js:113030); the code is ROXTRA's own.
import type { Feature, Start } from "../../core";
import { number } from "../../core/format";
import { feedsOf, gameOf, MINUTE, ownValue, statsOf, VALUES } from "./game.shared";
import { statText } from "./logic/stats";

export const feature: Feature = { on: "games.liveStats", pages: ["game"], when: { appears: ".game-stat-container" } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  const { numbers } = feedsOf(game.universeId), show = ownValue(ctx, "rx-live");
  const paint = () => {
    const g = numbers.value?.stats;
    if (!g) return;
    const rows = statsOf(g);
    for (const [key, n] of [["active", g.playing], ["favorites", g.favorites], ["visits", g.visits]] as const) {
      const row = rows.get(key);
      if (row && n !== null) show(row, statText(n, row.text)).title = `${number(n)} (live, ROXTRA)`;
    }
  };
  numbers.follow(ctx, MINUTE, paint);
  ctx.each(VALUES, paint); // Roblox drew the row late, or again
};
