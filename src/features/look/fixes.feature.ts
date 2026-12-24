// Two small mistakes in Roblox's layout, on Home and profiles. The shop pages' two: shop.feature.ts. The bell and the footer, on every page: page.feature.ts.
import type { Feature, Start } from "../../core";

export const feature: Feature = { on: "ui.siteFixes", pages: ["home", "profile"], when: "now" };

export const FIXES = `a[data-testid=section-header-title-subtitle-container]{flex:0 1 auto!important;width:fit-content!important;max-width:100%!important}
.slide-item-name.games.font-title{line-height:1.4!important}`;

export const start: Start = (ctx) => { ctx.style(FIXES); };
