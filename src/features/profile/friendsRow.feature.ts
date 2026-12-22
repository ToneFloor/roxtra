// Roblox shows no Friends section on some profiles. There we add one row of friends (friends.ts). Never two lists: when Roblox's comes late, the rule
// in friends.ts hides ours.
import type { Ctx, Feature, Start } from "../../core";
import { CONTENT, FRIENDS } from "./page.shared";

export const feature: Feature = { on: "profile.friendsRow", pages: ["profile"], when: "dom" };

/** Roblox has finished adding sections: nothing new for half a second, six seconds at most. */
const settled = (ctx: Ctx) => new Promise<void>((done) => {
  let stop = ctx.after(500, done);
  ctx.after(6000, done);
  ctx.each(`${CONTENT}>*`, () => { stop(); stop = ctx.after(500, done); });
});

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid || !await ctx.find(CONTENT, 25_000)) return;
  await settled(ctx);
  if (!ctx.signal.aborted && !document.querySelector(FRIENDS)) await (await import("./friends")).friends(ctx, uid);
};
