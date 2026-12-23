// A Limited's worth in one row: Rolimons' value, how wanted it is, where its price goes, and what it sold per day. The chart and the ranges are
// behind "More": Roblox's own chart stands right above. What Rolimons or Roblox did not say is written as "Unknown", never as a number.
import { h, type Ctx } from "../../../core";
import { robux } from "../../../core/format";
import { button, mount, type Child } from "../../../ui";
import { badge, disclosure, failed, skeleton, swap } from "../../../ui/flow.shared";
import { tooltip } from "../../../ui/float.shared";
import { brief, percent } from "../money/format";
import { trendPct, windowStats } from "../money/market";
import { usdText, usdTitle } from "../money/usd";
import type { ValueCard } from "../public";
import { rolimonsValues, type Values } from "../rolimons/client";
import { demandLabel, FLAG_TONE, flagsOf, trendLabel } from "../rolimons/table";
import { change } from "./change";
import { demandBars, signedShort, valueFacts } from "./series";

const CSS = `
.v{container-type:inline-size}.four{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}@container (width<560px){.four{grid-template-columns:1fr 1fr}}
.f b{display:flex;flex-wrap:wrap;align-items:center;gap:0 8px;font-size:16px;line-height:24px;font-weight:600}.f .small{overflow:hidden;text-overflow:ellipsis}.f .k-btn{margin:-4px 0}
.pos{color:var(--rx-pos)}.neg{color:var(--rx-neg)}.met{display:inline-flex;gap:2px}.met i{width:6px;height:14px;border-radius:2px;background:var(--rx-line-strong)}.met .on{background:var(--rx-text-strong)}
.k-ds{margin-top:8px}`;
const FLAGS = ["Projected", "Hyped", "Rare"]; // what makes its price doubtful comes first
const WHY: Record<string, string> = { Projected: "Recent sales pushed its RAP above what it is worth. Go by the value, not by RAP.", Hyped: "Its price is driven by short-term attention.", Rare: "Few copies are around." };

const fact = (label: string, value: Child, sub: Child, tip = "") => { const el = h("div", { class: "f" }, h("span", { class: "small muted" }, label), h("b", { class: "num" }, value), h("span", { class: "small muted", style: "display:block" }, sub || "\u00a0")); if (tip) tooltip(el, tip); return el; };

/** `v`: null when Rolimons can't be reached, undefined when its values are switched off. `again`: "Try again" was pressed. */
function facts(o: ValueCard, v: Values | null | undefined, mode: string, again: () => void): HTMLElement {
  const it = v?.items.get(o.assetId), value = it?.value ?? null, usd = usdText(value, mode), over = valueFacts(value, o.rap, null).valueVsRap, demand = demandLabel(it?.demand ?? null), n = demandBars(it?.demand ?? null);
  const trend = trendPct(o.prices), says = trendLabel(it?.trend ?? null), sold = windowStats(o.prices, o.volumes, 30);
  const flags = flagsOf(it).sort((a, b) => FLAGS.indexOf(a) - FLAGS.indexOf(b)).map((x) => { const b = badge(x, { tone: FLAG_TONE[x] }); tooltip(b, WHY[x] ?? x); return b; });
  return h("div", { class: "four" },
    v === undefined ? null : [
      fact("Value", [value ? brief(value) : v ? "Not valued" : "Unknown", !v && button({ label: "Try again", size: "s", onPress: again }).el, value && usd ? h("span", { class: "small muted" }, usd) : null, flags],
        !v ? "Rolimons can't be reached right now" : value ? (over ? [change(over, 1), ` against RAP (${signedShort(over.abs)})`] : "RAP unknown") : it ? "Worth is its RAP" : "Rolimons doesn't list it",
        value ? `Rolimons value ${robux(value)}${o.rap ? `, RAP ${robux(o.rap)}` : ""}${usd && `. ${usd}: ${usdTitle(mode)}`}` : ""),
      fact("Demand", demand ? [demand, h("span", { class: "met", "aria-hidden": "true" }, [0, 1, 2, 3, 4].map((i) => h("i", { class: i < n ? "on" : "" })))] : v ? "Not rated" : "Unknown", demand ? "Rolimons rating" : "", demand ? `${n} of 5` : "")],
    fact("Trend", trend === null ? says ?? "Unknown" : percent(trend), trend === null ? "" : `in 14 days${says ? ` · ${says}` : ""}`, trend === null ? "" : `The average sale price of the last 14 days against the 14 before.${says ? ` Rolimons calls its price "${says}".` : ""}`),
    fact("Sold per day", sold ? String(sold.volPerDay) : "Unknown", "30-day average"));
}

export function drawValue(ctx: Ctx, host: HTMLElement, o: ValueCard): void {
  const root = mount(host, { signal: ctx.signal, css: CSS }), wait = () => skeleton("box", { height: 62 }), box = h("div", null, wait());
  let v: Values | null | undefined, chart = () => {};
  const draw = () => void swap(box, facts(o, v, ctx.get("limiteds.usd"), () => { v = undefined; void swap(box, wait()); void ask().catch(() => undefined); }));
  /** Runs until Rolimons gave its values. */
  const ask = async (): Promise<void> => {
    if (v) return; // "Try again" was faster
    const got = await rolimonsValues([o.assetId]);
    if (v || ctx.signal.aborted) return;
    if (got !== v) { v = got; draw(); } // the second miss in a row draws nothing: the row would blink with every try
    if (!v) throw new Error("Rolimons can't be reached");
    chart(); // "More" was opened without them
  };
  // drawn, and its sellers asked for, only when somebody opens it
  const more = disclosure({ label: "More", body: () => {
    const el = h("div", null, skeleton("box", { height: 320 }));
    const load = () => void Promise.all([import("./moreView"), first]).then(([m]) => { if (!ctx.signal.aborted) (chart = () => void swap(el, m.moreView(ctx, o, v)))(); }).catch((e: unknown) => { if (!ctx.signal.aborted) void swap(el, failed("Couldn't load the chart.", e, () => { void swap(el, skeleton("box", { height: 320 })); load(); })); });
    load();
    return el;
  } });
  root.box.append(h("div", { class: "v" }, box, more.el));
  const first = ctx.get("item.rolimons") ? new Promise<void>((said) => void ctx.again(() => ask().finally(said))) : draw();
}
