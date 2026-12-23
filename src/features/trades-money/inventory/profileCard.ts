// The inside of the profile's Limiteds card. It is measured and opened only once there is something to show.
import { h, type Ctx } from "../../../core";
import { number } from "../../../core/format";
import { button, mount } from "../../../ui";
import { collapse } from "../../../ui/flow.shared";
import { previewIn } from "../../catalog-buying/public";
import { viewer } from "../net";
import { rolimonsValues } from "../rolimons/client";
import { playerLink } from "../rolimons/table";
import { limiteds, MOST } from "./limiteds";
import { valuesView, VALUES_CSS } from "./valuesView";

/** false: nothing to show, private or none. Rejects when Roblox did not answer. */
export async function limitedsCard(ctx: Ctx, host: HTMLElement, uid: number): Promise<boolean> {
  const l = await limiteds(ctx, uid, { ask: true });
  if (l.private || !l.rows.length) return false;
  const ask = () => rolimonsValues(l.rows.map((r) => r.assetId)), v = await ask();
  if (ctx.signal.aborted) return false;
  const { box } = mount(host, { signal: ctx.signal, css: `header{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}header>:last-child{margin-inline-end:-10px}.in{padding:8px 0 24px}${VALUES_CSS}` }), body = valuesView(ctx, { best: 24, mine: viewer() === uid, usd: ctx.get("limiteds.usd") });
  const show = (now: typeof v) => body.set(l, now, l.complete ? "" : l.rows.length >= MOST * 100 ? `Counted the first ${number(l.rows.length)}.` : "Roblox stopped before the end.");
  show(v);
  if (!v) void ctx.again(async () => { const late = await ask(); if (!late) throw new Error("Rolimons can't be reached"); if (!ctx.signal.aborted) show(late); });
  const card = h("div", { hidden: true }, h("div", { class: "in" }, h("header", null, h("h2", null, "Limiteds"), button({ label: "Open on Rolimons", size: "s", kind: "quiet", href: playerLink(uid) }).el), body.el));
  box.append(card);
  void collapse(card, true);
  void previewIn(ctx, box, ".tile").catch(() => undefined); // the still pictures stay
  return true;
}
