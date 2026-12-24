// The setting "Smaller game picture": 480 by 270 at the top of a game page, and the width it gives up goes to the title, Play and votes.
import type { Feature, Start } from "../../core";

const TOP = ".game-main-content", PICTURE = "#game-details-carousel-container", SIDE = `${TOP}>.game-calls-to-action`;
const CSS = [
  `${PICTURE}{flex:none;width:480px!important;height:270px!important}`,
  `${TOP}{min-height:0}`, // or the row stays as high as the large picture
  `${SIDE}{flex:1 1 0%;min-width:0}`,
  `${SIDE}>*{max-width:100%;width:auto}`, // Roblox gives them the width of its narrow column
].join("");

export const feature: Feature = { on: "games.smallThumb", pages: ["game"], when: "now" };
export const start: Start = (ctx) => { ctx.style(CSS); };
