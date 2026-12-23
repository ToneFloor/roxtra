// A game Roblox says is "not accessible": its public records, under Roblox's own message (game-card.ts). Few games are, so every other game's page only asks for the place.
import type { Feature, Start } from "../../../core";

const SHELL = "#game-details-unavailable-container"; // seen live 2026-12-15, with HTTP 200. Not `near`: that waits for this one element to be on screen, and Roblox may draw it again
export const feature: Feature = { on: "games.restricted", pages: ["game"], when: { appears: SHELL } };
export const start: Start = async (ctx) => (await import("./game-card")).show(ctx, SHELL);
