// "Free badges today: 3" at the end of Roblox's stats row, in Roblox's own markup.
import { h, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { gameOf, MINUTE, noIs } from "./game.shared";
import { parseQuota } from "./logic/manage";

const ROW = "ul.game-stat-container";
export const feature: Feature = { on: "games.badgeQuota", pages: ["game"], when: { appears: ROW } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  const left = await read(ctx, `https://badges.roblox.com/v1/universes/${game.universeId}/free-badges-quota`, { maxAge: 5 * MINUTE, retry: false, parse: parseQuota }).catch(noIs(null));
  if (left === null) return;
  ctx.place(h("li", { class: "game-stat rx-bq", title: "After these, a badge costs 100 Robux. The count starts again at midnight GMT." }, // Roblox's help page on badges, read 2026-12-22
    h("p", { class: "text-label text-overflow font-caption-header" }, "Free badges today"), h("p", { class: "text-lead font-caption-body rx-own" }, String(left))), { at: ROW, where: "last" });
};
