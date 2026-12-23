// Pills in Roblox's own row under a community's name (members, visits, ...), drawn with Roblox's own classes so they match every theme.
import { h, type Ctx } from "../../core";
import { enter, oops, pageCss, real } from "../../ui";

export const ROW = ".profile-insights-container";
const LOOK = "flex items-center bg-surface-300 radius-circle text-caption-medium padding-x-medium padding-y-xsmall rx-gx-pill";
const CSS = `${ROW}:has(>.rx-gx-pill){flex-wrap:wrap}.rx-gx-pill{border:0;color:inherit;text-decoration:none;white-space:nowrap}.rx-gx-wait{display:inline-block;width:64px;height:10px;margin-inline-end:6px;border-radius:4px;background:currentColor;opacity:.25}`;
/** Behind Roblox's pills, always in this sequence. The funds come late and only for some, so they are last and push nothing aside. */
const PLACE = { visits: 1, hidden: 2, check: 3, layout: 4, funds: 5 } as const;

/** A fact, a link (`href`) or a button (`press`). Resolves the way to take it out again. */
export function pill(ctx: Ctx, kind: keyof typeof PLACE, text: string | HTMLElement, tip: string, act: { href?: string; press?(el: HTMLElement): Promise<void> } = {}): { el: HTMLElement; out(): Promise<void> } {
  pageCss(CSS);
  const el = h(act.href ? "a" : act.press ? "button" : "span", { class: `${LOOK}${act.href || act.press ? " cursor-pointer profile-insight-pill-button" : ""}`, title: tip, href: act.href, type: act.press && "button", style: { order: String(PLACE[kind]) } }, text) as HTMLElement;
  let on = false; // its window is on the way: a second press opens no second one
  if (act.press) ctx.on(el, "click", (e) => { if (on || !real(e)) return; on = true; void act.press!(el).catch(oops).finally(() => { on = false; }); });
  const out = ctx.place(el, { at: ROW, where: "last" });
  void enter(el, { from: "fade" });
  return { el, out };
}
