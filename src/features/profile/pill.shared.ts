// A pill in the row with the friend counts. Not in page.shared.ts: every profile page loads that at its start, and pills come later.
import type { Ctx } from "../../core";
import { COUNTS, enter, pageCss } from "./page.shared";

// Roblox's own classes for the pills in the row with the friend counts
export const PILL = "relative flex justify-center items-center radius-circle stroke-none padding-left-medium padding-right-medium height-800 text-label-medium bg-shift-300 content-action-utility";
export const PILLS = `.flex-nowrap:has(>.rx-stat){flex-wrap:wrap}.user-profile-header .rx-stat{color:var(--rx-text-strong);opacity:1;gap:4px;border:0;text-decoration:none}.user-profile-header .rx-stat>svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.user-profile-header :is(a,button).rx-stat{cursor:pointer;transition:background-color var(--rx-dur-1) var(--rx-ease)}.user-profile-header :is(a,button).rx-stat:hover{background:var(--rx-press)}.rx-stat:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}`;
/** Puts `el` in that row as a pill. `order`: its place among ours, whichever came first. */
export async function pill(ctx: Ctx, el: HTMLElement, order: number): Promise<void> {
  if (!await ctx.find(COUNTS)) return;
  pageCss(PILLS);
  el.className = `${PILL} rx-stat`; el.style.order = String(order);
  ctx.place(el, { at: () => document.querySelector(COUNTS)?.parentElement ?? null, where: "last" });
  void enter(el);
}
