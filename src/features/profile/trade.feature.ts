// "Trade" beside the friend counts, when Roblox says you two can trade. A link to Roblox's own trade page: nothing is sent.
// Adapted from RoValra (GPL-3.0) src/content/features/trading/sendTrade.js, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { COUNTS, icon, pill } from "./page.shared";
import { obj } from "./parse.shared";
import { tradeUrl } from "./urls";

export const feature: Feature = { on: "profile.sendTrade", pages: ["profile"], when: { near: COUNTS } }; // ask.feature.ts has asked already

export const start: Start = async (ctx) => {
  const uid = ctx.page.id, me = viewer();
  if (!uid || !me || me === uid) return;
  const can = await read(ctx, tradeUrl(uid), { private: true, retry: false, parse: (r) => obj(r)?.["canTrade"] === true });
  if (can) await pill(ctx, h("a", { "data-rx": "trade", href: `/users/${uid}/trade` }, icon("M4 9h15M15 5l4 4M20 15H5M9 19l-4-4"), "Trade"), 2);
};
