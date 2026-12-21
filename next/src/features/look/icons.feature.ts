import type { Feature, Start } from "../../core";
import css from "./classicicons.css";

export const feature: Feature = { on: "ui.classicPlaceIcons", pages: "*", when: "now" };
export const start: Start = (ctx) => { ctx.style(css); };
