// Takes the game promotion off Buy Robux that stands above the packages with bonus items. The packages stay.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: "ui.hideRobuxBonus", pages: ["other"], when: "now" };

const ROOT = "#robux-redesign-page", SECTION = `${ROOT} [data-section-type$="_PERSONALIZED_BONUS"]`, PACK = "[data-product-id]", THEMED = ":is(.light-theme,.dark-theme)";
/** Never a package, what holds one, or a part of one: also not a part that lies beside the id, in the same themed box. */
const SAFE = `:not(${PACK},${PACK} *,:has(${PACK}),${SECTION} ${THEMED}:has(${PACK}) *)`;
// By theme class only where packages carry ids: without any, a package would look like the banner. The other build's own class needs no section
const RULE = `${SECTION}:has(${PACK}) ${THEMED}${SAFE},${ROOT} .personalized-bonus-items__banner-container${SAFE}{display:none!important}`;

export const start: Start = (ctx) => { if (ctx.page.path.startsWith("/upgrades/robux")) ctx.style(RULE); };
