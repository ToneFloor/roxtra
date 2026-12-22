// "0.3%" instead of "0.3% (Insane)", the word in the tooltip, and grouped award counts. Text only.
import type { Feature, Start } from "../../core";
import { compactBadgeStat } from "./logic/badges";

const STAT = ".badge-container .badge-stats-info, .game-badges-list .badge-stats-info";
export const feature: Feature = { on: { all: ["games.badges", "games.compactBadges"] }, pages: ["game"], when: { near: ".game-badges-list .badge-row" } };

export const start: Start = (ctx) => {
  ctx.each<HTMLElement>(STAT, (el) => {
    const was = el.textContent, title = el.title, now = compactBadgeStat(was);
    if (!now) return;
    el.textContent = now.text; el.title = now.title;
    return () => { if (el.textContent === now.text) { el.textContent = was; el.title = title; } };
  });
};
