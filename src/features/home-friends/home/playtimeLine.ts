// One quiet line under the friends row: how long you played today, this week and this month, and your top games. Only numbers kept on this device.
import { h, type Ctx } from "../../../core";
import { send } from "../../../core/messages";
import { button, mask, mount, tip } from "../../../ui";
import { rollingNumber } from "../../../ui/flow.shared";
import { toast } from "../../../ui/toast.shared";
import { openPage } from "../../foundation/public";
import { formatDuration } from "../../servers/public";
import { games } from "../data/api.shared";
import { homeBox } from "./box";
import type { PlaytimeSummary } from "./playtime-model";

const CSS = `.line{display:flex;flex-wrap:wrap;align-items:center;gap:4px 20px;min-height:40px;color:var(--rx-text-muted)}
.top{flex:1 1 200px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.end{margin-left:auto;margin-right:-10px}`;

/** Puts the line there. The result takes newer numbers. */
export function playtimeLine(ctx: Ctx, sum: PlaytimeSummary): (sum: PlaytimeSummary) => void {
  let seen = false;
  const host = h("section", { "data-rx": "playtime", "aria-label": "Your playtime" }), root = mount(host, { signal: ctx.signal, css: CSS });
  const spans = (["today", "week", "month"] as const).map((k) => ({ k, n: rollingNumber(sum[k], formatDuration) })), top = h("span", { class: "top" });
  root.box.append(mask(h("div", { class: "line" }, h("b", null, "Your playtime"),
    spans.map(({ k, n }) => h("span", null, { today: "Today ", week: "7 days ", month: "30 days " }[k], h("b", { class: "num" }, n.el))), top,
    h("span", { class: "end" }, button({ label: "Open Playtime", kind: "quiet", size: "s", onPress: () => { send(openPage, { page: "playtime" }).catch((e: Error) => { toast({ text: e.message, kind: "bad" }); }); } }).el)), "roxtra"));
  const names = () => {
    const s = sum;
    if (!s.top.length) { top.textContent = ""; return; }
    void ctx.again(() => games(ctx, s.top.map((t) => Number(t.u))).then((g) => { // names are extra: without them the line just ends earlier
      if (s !== sum) return; // newer numbers have asked for themselves
      const best = s.top.flatMap((t) => { const name = g.get(Number(t.u))?.name; return name ? [`${name} ${formatDuration(t.minutes)}`] : []; });
      top.textContent = best.length ? `Most played: ${best.join(", ")}` : ""; tip(top, "roxtra", top.textContent);
    }));
  };
  void homeBox(ctx, host);
  ctx.near(host, () => { seen = true; names(); });
  return (s) => {
    sum = s;
    for (const { k, n } of spans) n.set({ value: s[k] });
    if (seen) names();
  };
}
