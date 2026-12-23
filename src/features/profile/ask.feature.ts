// Asks Roblox before it draws the profile. The parts that show the answers load when their place comes on screen; the answer is there by then
// (the request layer keeps it), so what they add does not push the page aside later. Only the asking is here: their code would double the page's start.
import type { Feature, Start } from "../../core";
import { read, viewer } from "../../core/net";
import { followsBody, followsUrl, insightsBody, insightsUrl, rolesUrl, tradeUrl, wornUrl } from "./urls";

export const feature: Feature = { on: { any: ["profile.wearing", "profile.communityRoles", "profile.sendTrade", "profile.followsYou", { all: ["profileExtras.enabled", "profileExtras.friends"] }] }, pages: ["profile"], when: "dom" };

export const start: Start = (ctx) => {
  const uid = ctx.page.id, me = viewer(), parse = (): null => null, no = (): void => {}; // a failure is told by the part that needs the answer
  if (!uid) return;
  if (ctx.get("profile.wearing")) void read(ctx, wornUrl(uid), { parse, maxAge: 300_000 }).catch(no);
  if (ctx.get("profile.communityRoles")) void read(ctx, rolesUrl(uid), { parse, maxAge: 300_000 }).catch(no);
  if (!me || me === uid) return;
  if (ctx.get("profile.sendTrade")) void read(ctx, tradeUrl(uid), { private: true, retry: false, parse }).catch(no);
  if (ctx.get("profile.followsYou")) void read(ctx, followsUrl, { body: followsBody(uid), private: true, retry: false, parse }).catch(no);
  if (ctx.get("profileExtras.enabled") && ctx.get("profileExtras.friends")) void read(ctx, insightsUrl, { body: insightsBody([uid], "tc_info_boost"), private: true, retry: false, parse }).catch(no);
};
