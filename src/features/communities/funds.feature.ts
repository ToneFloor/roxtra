// The community's balance as a pill, only for a viewer whose role may see it.
import type { Feature, Start } from "../../core";
import { viewer } from "../../core/net";
import { mask } from "../../ui";
import { funds, fundsPublic, membership } from "./api";
import { full } from "./format";
import { pill, ROW } from "./pill";

export const feature: Feature = { on: "groups.fundsPill", pages: ["communities"], when: { near: ROW } };
export const start: Start = async (ctx) => {
  const gid = ctx.page.id, me = viewer();
  if (!gid || !me || !(await membership(ctx, gid, me))?.money) return; // no money request before Roblox said yes
  const [robux, open] = await Promise.all([funds(ctx, gid), fundsPublic(ctx, gid)]);
  if (robux === null || ctx.signal.aborted) return;
  const tip = open ? "Community balance. Everybody can see it"
    : open === false ? "Community balance. Only members who may spend or pay out can see it"
    : "Community balance";
  const { el } = pill(ctx, "funds", `R$ ${full(robux)}${open === false ? " (private)" : ""}`, tip, { href: `/communities/configure?id=${gid}#!/revenue/summary` });
  el.classList.add("rx-gx-funds");
  mask(el, "robux");
};
