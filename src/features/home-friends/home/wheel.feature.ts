// The wheel over the friends row scrolls the page. The row still moves with its scrollbar, its arrows and a sideways wheel.
import type { Feature, Start } from "../../../core";
import { LIST, ROW } from "./dom";
import { wheelIsVertical } from "./row-model";

export const feature: Feature = { on: "home.friendsWheel", pages: ["home"], when: { appears: ROW } };

export const start: Start = (ctx) => {
  ctx.style(`${ROW} ${LIST}{overflow-x:auto!important;overscroll-behavior-x:contain;scrollbar-width:thin}`);
  // window comes before Roblox's own handlers, which would turn the wheel sideways. The page itself still scrolls: nothing is cancelled.
  ctx.on(window, "wheel", (e) => { if (wheelIsVertical(e.deltaX, e.deltaY) && (e.target as Element | null)?.closest?.(ROW)) e.stopPropagation(); }, { capture: true, passive: true });
};
