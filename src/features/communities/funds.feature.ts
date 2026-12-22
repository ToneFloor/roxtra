// The community's Robux, when the viewer's role may see it. No place is kept free: most roles never get one.
// Adapted from RoValra (GPL-3.0) features/groups/groupFundsPill.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Feature, Start } from "../../core";
import { viewer } from "../../core/net";
import { mask } from "../../ui";
import { funds, fundsPublic, membership } from "./api";
import { full } from "./format";
import { pill, ROW } from "./pill";

export const feature: Feature = { on: "groups.fundsPill", pages: ["communities"], when: { near: ROW } };
export const start: Start = async (ctx) => {
  const gid = ctx.page.id, me = viewer();
  if (!gid || !me || !(await membership(ctx, gid, me))?.money) return; // no question about money without the right to ask it
  const [robux, open] = await Promise.all([funds(ctx, gid), fundsPublic(ctx, gid)]);
  if (robux === null || ctx.signal.aborted) return;
  const why = open === true ? "visible to all members" : open === false ? "hidden from regular members, you can see them through your role" : "you can see them through your role";
  const p = pill(ctx, "funds", `R$ ${full(robux)}${open === false ? " (private)" : ""}`, `Community funds (${why})`, { href: `/communities/configure?id=${gid}#!/revenue/summary` });
  mask(p.el, "robux").classList.add("rx-gx-funds");
};
