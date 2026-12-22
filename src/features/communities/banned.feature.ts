// Banned players have no profile on Roblox. From Roblox's error page this goes to our own address, /banned-users/<id>/profile, and draws the page there.
import type { Feature, Start } from "../../core";
import { send } from "../../core/messages";
import { takeVisit } from "./messages";
import { bannedPathUserId, bannedProfilePath } from "./public";

export const feature: Feature = { on: "banned.profile", pages: ["banned"], when: "dom" };
export const start: Start = async (ctx) => {
  const id = bannedPathUserId(location.pathname);
  if (id) return (await import("./banned-page")).draw(ctx, id);
  if (!/\/request-error\/?$/i.test(location.pathname)) return;
  const uid = await send(takeVisit).catch(() => 0);
  if (!uid || ctx.signal.aborted) return;
  const who = await import("./banned-api").then((m) => m.account(ctx, uid)).catch(() => null); // no answer is no ban
  if (who?.banned && !ctx.signal.aborted) location.replace(bannedProfilePath(uid));
};
