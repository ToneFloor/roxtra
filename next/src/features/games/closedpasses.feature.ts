// The passes of a game you can't open, under what catalog-buying's card says about it (games.restricted). Links only, nothing is bought here.
// Derived from RoValra (GPL-3.0) src/content/features/games/gamePassViewer.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Feature, Start } from "../../core";

const SHELL = "#game-details-unavailable-container"; // `appears`, not `near`: Roblox may draw it again
export const feature: Feature = { on: { all: ["games.restricted", "games.restrictedPasses"] }, pages: ["game"], when: { appears: SHELL } };
export const start: Start = async (ctx) => (await import("./closed")).passes(ctx, () => document.querySelector(`${SHELL} .flex.flex-col.items-center`) ?? document.querySelector(SHELL));
