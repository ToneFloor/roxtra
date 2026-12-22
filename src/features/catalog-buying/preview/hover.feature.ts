// Rest the pointer on an item card and it moves. Not for touch, and not with reduced motion. The 3D viewer loads with the first preview.
import type { Feature, Start } from "../../../core";
import { watchCards } from "./watch.shared";

const CARDS = ".catalog-item-container .item-card-container, .current-items .item-card:not(.recommended-item) .item-card-container, .rx-pi-card, #rx-inv .rx-card";
export const feature: Feature = { on: "items.hover", pages: ["catalog", "profile", "inventory"], when: { hover: CARDS } };

export const start: Start = (ctx) => watchCards(ctx, document, CARDS, undefined, ctx.hit);
