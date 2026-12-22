// A smaller picture at the top, so the details column gets more room. CSS only, before Roblox draws.
// Idea from RoGold v2.1.2 (Alrovi ApS).
import type { Feature, Start } from "../../core";

export const feature: Feature = { on: "games.smallThumb", pages: ["game"], when: "now" };

export const start: Start = (ctx) => {
  ctx.style(`#game-details-carousel-container{width:480px!important;height:270px!important;flex:none}
.game-main-content{min-height:0}.game-main-content>.game-calls-to-action{flex:1;min-width:0}.game-main-content>.game-calls-to-action>*{width:auto;max-width:100%}`);
};
