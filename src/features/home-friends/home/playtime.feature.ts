// One quiet line under the friends row: how long you played today, this week and this month, and your top games. Only numbers kept on this device.
import { h, type Feature, type Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { send } from "../../../core/messages";
import { button, mask, mount, tip } from "../../../ui";
import { rollingNumber } from "../../../ui/flow.shared";
import { toast } from "../../../ui/toast.shared";
import { openPage } from "../../foundation/public";
import { dayKey, formatDuration } from "../../servers/public";
import { games } from "../data/api.shared";
import { homeBox } from "./box";
import { FRIENDS } from "./dom";
import { playtimeSummary, type PlaytimeSummary } from "./playtime-model";
import { myDays, onMyDays } from "./playtime-store";

export const feature: Feature = { on: "home.playtime", pages: ["home"], when: { near: FRIENDS } };

const CSS = `.line{display:flex;flex-wrap:wrap;align-items:center;gap:4px 20px;min-height:40px;color:var(--rx-text-muted)}
.top{flex:1 1 200px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.end{margin-left:auto;margin-right:-10px}`;

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me) return; // there is no account whose playtime this could be
  const read = async () => { const today = dayKey(Date.now()); return playtimeSummary(await myDays(me), today); };
  let sum = await read(), shown: ((s: PlaytimeSummary) => void) | null = null;
  const show = () => {
    if (!sum || ctx.signal.aborted) return; // nothing recorded: no empty box
    if (shown) return shown(sum);
    const host = h("section", { "data-rx": "playtime", "aria-label": "Your playtime" }), root = mount(host, { signal: ctx.signal, css: CSS });
    const spans = (["today", "week", "month"] as const).map((k) => ({ k, n: rollingNumber(sum![k], formatDuration) })), top = h("span", { class: "top" });
    root.box.append(mask(h("div", { class: "line" }, h("b", null, "Your playtime"),
      spans.map(({ k, n }) => h("span", null, { today: "Today ", week: "7 days ", month: "30 days " }[k], h("b", { class: "num" }, n.el))), top,
      h("span", { class: "end" }, button({ label: "Open Playtime", kind: "quiet", size: "s", onPress: () => { send(openPage, { page: "playtime" }).catch((e: Error) => { toast({ text: e.message, kind: "bad" }); }); } }).el)), "roxtra"));
    homeBox(ctx, host);
    shown = (s) => {
      for (const { k, n } of spans) n.set({ value: s[k] });
      if (!s.top.length) { top.textContent = ""; return; }
      void ctx.again(() => games(ctx, s.top.map((t) => Number(t.u))).then((g) => { // names are extra: without them the line just ends earlier
        if (s !== sum) return; // newer numbers have asked for themselves
        const best = s.top.flatMap((t) => { const name = g.get(Number(t.u))?.name; return name ? [`${name} ${formatDuration(t.minutes)}`] : []; });
        top.textContent = best.length ? `Most played: ${best.join(", ")}` : ""; tip(top, "roxtra", top.textContent);
      }));
    };
    shown(sum);
  };
  show();
  onMyDays(ctx, me, () => { void read().then((s) => { sum = s; show(); }).catch(() => {}); });
};
