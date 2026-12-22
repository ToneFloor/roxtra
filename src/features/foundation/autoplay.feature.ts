// Game pages start their videos by themselves. A video that starts without a click or key press is paused at once; pressing play works.
import type { Feature, Start } from "../../core";

export const feature: Feature = { on: "ui.noVideoAutoplay", pages: ["game"], when: "now" };

export const start: Start = (ctx) => {
  ctx.on(document, "play", (e) => { if (e.target instanceof HTMLVideoElement && !navigator.userActivation?.isActive) e.target.pause(); }, { capture: true });
  for (const v of document.querySelectorAll("video")) if (!v.paused) v.pause();
};
