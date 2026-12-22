// Simple Charts: only the game rows. CSS only.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: "discover.simple", pages: ["charts"], when: "now" };
// our tools and the roulette stand in the same row as the filters, and stay
const OURS = "[data-rx-slot],[data-rx-tools],#rx-roul-banner";
export const start: Start = (ctx) => { ctx.style(`.games-page-container :is(.games-list-header,.filter-items-container>:not(${OURS}),.filters-container:not(:has(${OURS}))){display:none!important}`); };
