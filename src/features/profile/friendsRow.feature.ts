// Roblox shows no Friends section on some profiles. There we add one row of friends (friends.ts). Never two lists: when Roblox's comes late, the rule
// in friends.ts hides ours.
import type { Ctx, Feature, Start } from "../../core";
import { afterLoad } from "../../core/loaded";
import { CONTENT, FRIENDS } from "./page.shared";

export const feature: Feature = { on: "profile.friendsRow", pages: ["profile"], when: "dom" };

/** Roblox has finished adding sections: nothing new for half a second, on a slow computer for a tenth of the time the page took to load. A profile without any: six seconds after it has loaded. */
const settled = (ctx: Ctx) => new Promise<void>((done) => {
  let stop = () => {};
  const took = () => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).loadEventEnd || performance.now();
  afterLoad(ctx, 6000, done);
  ctx.each(`${CONTENT}>:not([id^=rx-],[data-rx-slot],[class^=rx-])`, () => { stop(); stop = ctx.after(Math.max(500, took() / 10), done); });
});

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid || !await ctx.find(CONTENT)) return;
  await settled(ctx);
  if (!ctx.signal.aborted && !document.querySelector(FRIENDS)) await (await import("./friends")).friends(ctx, uid);
};
