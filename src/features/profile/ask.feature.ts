// Asks Roblox before it draws the profile. The parts that show the answers load when their place comes on screen; the answer is there by then
// (the request layer keeps it), so what they add does not push the page aside later. Only the asking is here: their code would double the page's start.
import type { Feature, Start } from "../../core";
import { read, viewer } from "../../core/net";
import { followsBody, followsUrl, insightsBody, insightsUrl, rolesUrl, tradeUrl, wornUrl } from "./urls";

export const feature: Feature = { on: { any: ["profile.wearing", "profile.communityRoles", "profile.sendTrade", "profile.followsYou", { all: ["profileExtras.enabled", "profileExtras.friends"] }] }, pages: ["profile"], when: "dom" };

export const start: Start = (ctx) => {
  const uid = ctx.page.id, me = viewer(), all = { maxAge: 300_000 }, mine = { private: true, retry: false } as const;
  if (!uid) return;
  // our Currently Wearing is higher than Roblox's and comes a moment after it: its room is there from the start
  const room = ctx.style(""), fit = () => room(ctx.get("profile.wearing") ? ".profile-currently-wearing:not(:has(>#rx-wear)){min-height:334px}" : "");
  fit(); ctx.watch(["profile.wearing"], fit);
  const ask = (on: boolean, url: string, o: { maxAge?: number; body?: unknown; private?: true; retry?: false }) => { if (on) void read(ctx, url, { parse: () => null, ...o }).catch(() => {}); }; // a failure is told by the part that needs the answer
  ask(ctx.get("profile.wearing"), wornUrl(uid), all);
  ask(ctx.get("profile.communityRoles"), rolesUrl(uid), all);
  if (!me || me === uid) return;
  ask(ctx.get("profile.sendTrade"), tradeUrl(uid), mine);
  ask(ctx.get("profile.followsYou"), followsUrl, { ...mine, body: followsBody(uid) });
  ask(ctx.get("profileExtras.enabled") && ctx.get("profileExtras.friends"), insightsUrl, { ...mine, body: insightsBody([uid], "tc_info_boost") });
};
