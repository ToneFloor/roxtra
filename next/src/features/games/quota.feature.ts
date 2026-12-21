// "Free badges: 3 left today" in Roblox's stats row.
// Adapted from RoValra (GPL-3.0) src/content/features/games/freeBadgeQuota.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { gameOf } from "./game.shared";
import { parseQuota, quotaText } from "./logic/manage";

export const feature: Feature = { on: "games.badgeQuota", pages: ["game"], when: { appears: ".game-stat-container" } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  const left = await read(ctx, `https://badges.roblox.com/v1/universes/${game.universeId}/free-badges-quota`, { maxAge: 300_000, retry: false, parse: parseQuota });
  if (left === null) return; // unreadable: say nothing rather than 0
  ctx.place(h("li", { class: "game-stat rx-bq", title: "Badges this experience can still create for free. Roblox allows 5 free badges per experience every 24 hours." },
    h("p", { class: "text-label text-overflow font-caption-header" }, "Free badges"), h("p", { class: "text-lead font-caption-body rx-own" }, quotaText(left))), { at: ".game-stat-container", where: "last" });
};
