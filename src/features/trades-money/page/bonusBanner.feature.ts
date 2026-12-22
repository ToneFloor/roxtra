// Hides the experience banner above the bonus packages on Buy Robux. The packages stay. Selectors from RoGold (CREDITS.md); the bonus
// section only shows signed in and was never seen by us.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: "ui.hideRobuxBonus", pages: ["other"], when: "now" };
export const start: Start = (ctx) => {
  if (!ctx.page.path.startsWith("/upgrades/robux")) return;
  ctx.style("#robux-redesign-page [data-section-type$=_PERSONALIZED_BONUS] :is(.dark-theme,.light-theme):not(:has([data-product-id])),#robux-redesign-page .personalized-bonus-items__banner-container{display:none!important}");
};
