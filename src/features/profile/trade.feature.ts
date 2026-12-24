// "Trade" beside the friend counts when Roblox says you two can: a plain link to Roblox's own page.
import { h, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { COUNTS, icon } from "./page.shared";
import { pill } from "./pill.shared";
import { obj } from "./parse.shared";
import { tradeUrl } from "./urls";

export const feature: Feature = { on: "profile.sendTrade", pages: ["profile"], when: { near: COUNTS } };

export const start: Start = async (ctx) => {
  const uid = ctx.page.id, me = viewer();
  if (!uid || !me || me === uid) return;
  // a lost answer goes up: the core starts this again later
  if (!await read(ctx, tradeUrl(uid), { private: true, retry: false, parse: (v) => obj(v)?.["canTrade"] === true })) return;
  await pill(ctx, h("a", { "data-rx": "trade", href: `/users/${uid}/trade` }, icon("M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"), "Trade"), 2);
};
