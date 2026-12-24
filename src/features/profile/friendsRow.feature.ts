// Where Roblox leaves the Friends section out of a profile, we add one row of friends (friends.ts). Never two lists: when Roblox's comes late, the rule
// in friends.ts hides ours.
import type { Feature, Start } from "../../core";
import { CONTENT, FRIENDS } from "./page.shared";
import { settled } from "./settled.shared";

export const feature: Feature = { on: "profile.friendsRow", pages: ["profile"], when: "dom" };

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid || !await ctx.find(CONTENT)) return;
  await settled(ctx);
  if (!ctx.signal.aborted && !document.querySelector(FRIENDS)) await (await import("./friends")).friends(ctx, uid);
};
