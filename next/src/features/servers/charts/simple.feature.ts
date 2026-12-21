// Simple Charts: only the game rows. CSS only.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: "discover.simple", pages: ["charts"], when: "now" };
export const start: Start = (ctx) => { ctx.style(".games-page-container :is(.games-list-header,.filters-container){display:none!important}"); };
