// The community's balance as a pill, only for a viewer whose role may see it.
import type { Feature, Start } from "../../core";
import { robux } from "../../core/format";
import { viewer } from "../../core/net";
import { mask } from "../../ui";
import { funds, fundsPublic, membership } from "./api";
import { pill, ROW } from "./pill";

export const feature: Feature = { on: "groups.fundsPill", pages: ["communities"], when: { near: ROW } };
export const start: Start = async (ctx) => {
  const gid = ctx.page.id, me = viewer();
  if (!gid || !me || !(await membership(ctx, gid, me))?.money) return; // no money request before Roblox said yes
  void fundsPublic(ctx, gid).catch(() => {}); // sent together with the balance; the one below shares this request
  const balance = await funds(ctx, gid);
  if (balance === null || ctx.signal.aborted) return;
  const { el, out } = pill(ctx, "funds", robux(balance), "Community balance", { href: `/communities/configure?id=${gid}#!/revenue/summary` });
  el.classList.add("rx-gx-funds");
  mask(el, "robux");
  let gone = false; // Roblox said no: nobody asks any more
  ctx.back(60_000, () => void ctx.again(async () => {
    if (gone) return;
    const now = await funds(ctx, gid);
    if (now === null) { gone = true; void out(); } else (el.childNodes[0] as Text).data = robux(now); // the next text says who can see it
  }));
  await ctx.again(async () => { // the balance doesn't wait for this answer
    const open = gone ? null : await fundsPublic(ctx, gid);
    if (open === null) return;
    el.title += open ? ". Everybody can see it" : ". Only members who may spend or pay out can see it";
    if (!open) el.append(" (private)"); // text, not an element: in this flex box an element would lose its space
  });
};
