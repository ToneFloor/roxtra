// Three small mistakes in Roblox's layout. The fourth, the bell in the top bar, is on every page: page.feature.ts.
import type { Feature, Start } from "../../core";

export const feature: Feature = { on: "ui.siteFixes", pages: ["home", "profile", "catalog", "item", "bundle"], when: "now" };

// 24 px: the smallest target WCAG 2.2 calls easy to hit, and it still fits the corner of a cart row
export const FIXES = `a[data-testid=section-header-title-subtitle-container]{flex:0 1 auto!important;width:fit-content!important;max-width:100%!important}
.slide-item-name.games.font-title{line-height:1.4!important}
.cart-item-container .rm-item-btn-container button{box-sizing:border-box!important;width:24px!important;height:24px!important;padding:0!important}`;

export const start: Start = (ctx) => { ctx.style(FIXES); };
