// "Friends for 1y 1m" beside the friend counts, with the exact date on hover.
import { h, type Feature, type Start } from "../../core";
import { date } from "../../core/format";
import { viewer } from "../../core/net";
import { span } from "./span";
import { insights } from "./insights.shared";
import { COUNTS } from "./page.shared";
import { pill } from "./pill.shared";

export const feature: Feature = { on: { all: ["profileExtras.enabled", "profileExtras.friends"] }, pages: ["profile"], when: { near: COUNTS } }; // ask.feature.ts has asked already

export const start: Start = async (ctx) => {
  const uid = ctx.page.id, me = viewer();
  if (!uid || !me || me === uid) return;
  const { friendsSince: at } = await insights(ctx, uid, "tc_info_boost");
  if (!at) return;
  const long = span(at, Date.now());
  await pill(ctx, h("span", { "data-rx": "friends", title: `Friends since ${date(at)}` }, h("span", { class: "padding-y-xsmall text-no-wrap text-truncate-end" }, long && long !== "today" ? `Friends for ${long}` : "New friend today")), 1);
};
