// Small mistakes in Roblox's own layout. Pure CSS. The bell is on every page, so its line is in page.feature.ts.
// Derived from RoValra (GPL-3.0) @4c2206d, https://github.com/NotValra/RoValra: cssfixes.js. Modified for ROXTRA.
// Guess: these names were not checked on signed-in pages. A wrong one changes nothing.
import type { Feature, Start } from "../../core";

export const feature: Feature = { on: "ui.siteFixes", pages: ["home", "profile", "catalog", "item", "bundle"], when: "now" };

const ROWS = ":is(.profile-favorite-experiences,.profile-experiences)";
export const FIXES = `a[data-testid=section-header-title-subtitle-container]{width:fit-content!important;max-width:100%}
.slide-item-name.games.font-title{line-height:normal!important}
.cart-item-container .rm-item-btn-container button{width:18px;height:18px}
${ROWS} [class$=-carouselContainer]{height:250px!important}${ROWS} [class$=-carousel]{height:250px!important;box-sizing:content-box!important;padding-block:8px!important;margin-block:-8px!important}`;
export const start: Start = (ctx) => { ctx.style(FIXES); };
