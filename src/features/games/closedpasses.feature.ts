// The passes of a game Roblox does not open, under the card of games.restricted. The list itself is in closed.ts.
import type { Feature, Start } from "../../core";

const NOTICE = "#game-details-unavailable-container";
export const feature: Feature = { on: { all: ["games.restricted", "games.restrictedPasses"] }, pages: ["game"], when: { appears: NOTICE } };

export const start: Start = async (ctx) => {
  const { passes } = await import("./closed");
  await passes(ctx, () => document.querySelector(`${NOTICE} .flex.flex-col.items-center`) ?? document.querySelector(NOTICE));
};
