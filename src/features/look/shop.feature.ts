// Two small mistakes in Roblox's layout on the Marketplace and item pages. Not in fixes.feature.ts: Home and profiles would load them for nothing.
import type { Feature, Start } from "../../core";

export const feature: Feature = { on: "ui.siteFixes", pages: ["catalog", "item", "bundle"], when: "now" };

// 24 px: the smallest target WCAG 2.2 calls easy to hit, and it still fits the corner of a cart row
// While the Marketplace loads, its search bar and filter row take no room; a second later they pushed the list down by 32 to 54 px. 56 px: that row, drawn
const FIXES = `.cart-item-container .rm-item-btn-container button{box-sizing:border-box!important;width:24px!important;height:24px!important;padding:0!important}
#catalog-content:has(#catalog-react-shimmer-container) .search-bars>[hidden]{display:block;visibility:hidden}
#catalog-content:has(#catalog-react-shimmer-container) .catalog-heading-container{min-height:56px}`;

export const start: Start = (ctx) => { ctx.style(FIXES); };
