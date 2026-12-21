// "Friends for 1y 1m" beside the friend counts, with the exact date on hover.
import { h, type Feature, type Start } from "../../core";
import { viewer } from "../../core/net";
import { span } from "./parse.shared";
import { COUNTS, dateText, enter, insights, pageCss } from "./page.shared";

export const feature: Feature = { on: { all: ["profileExtras.enabled", "profileExtras.friends"] }, pages: ["profile"], when: "dom" };

// Roblox's own classes for the pills in that row
const PILL = "relative flex justify-center items-center radius-circle stroke-none padding-left-medium padding-right-medium height-800 text-label-medium bg-shift-300 content-action-utility";

export const start: Start = async (ctx) => {
  const uid = ctx.page.id, me = viewer();
  if (!uid || !me || me === uid) return;
  const { friendsSince: at } = await insights(ctx, uid, "tc_info_boost");
  if (!at || !await ctx.find(COUNTS)) return;
  const long = span(at, Date.now());
  pageCss(`.flex-nowrap:has(>.rx-stat){flex-wrap:wrap}.user-profile-header .rx-stat[data-rx=friends]{color:var(--rx-text-strong);opacity:1}`);
  const pill = h("span", { class: `${PILL} rx-stat`, "data-rx": "friends", title: `Friends since ${dateText(at)}` }, h("span", { class: "padding-y-xsmall text-no-wrap text-truncate-end" }, long && long !== "today" ? `Friends for ${long}` : "Friends since today"));
  ctx.place(pill, { at: () => document.querySelector(COUNTS)?.parentElement ?? null, where: "last" });
  void enter(pill);
};
