// The social links a player added, under their bio. Roblox sends them to signed-in viewers only.
import type { Feature, Start } from "../../core";
import { viewer } from "../../core/net";
import { obj } from "./parse.shared";
import { profilePart } from "./parts.shared";

export const feature: Feature = { on: "profile.socialLinks", pages: ["profile"], when: "now" }; // it pushes the page: asked long before Roblox draws it

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid || !await ctx.find("body") || !viewer()) return; // the head says who is logged in
  const found = obj((await profilePart(ctx, uid, "About"))?.["socialLinks"]);
  if (found && Object.keys(found).length) await (await import("./socialLinks")).socialLinks(ctx, found);
};
