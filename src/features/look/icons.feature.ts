import type { Feature, Start } from "../../core";
import { ICONS } from "./classicicons";

export const feature: Feature = { on: "ui.classicPlaceIcons", pages: "*", when: "now" };
export const start: Start = (ctx) => { ctx.style(ICONS); };
