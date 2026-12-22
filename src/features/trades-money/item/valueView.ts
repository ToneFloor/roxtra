// A Limited's worth: Rolimons' value, what the cheapest copy costs against it, how wanted it is, and what it sold for per day. Four facts
// and one chart. What Rolimons or Roblox did not say is written as "Unknown", never as a number.
import { h, type Ctx } from "../../../core";
import { mount, type Child } from "../../../ui";
import { badge, segments, skeleton, swap } from "../../../ui/flow.shared";
import { tooltip } from "../../../ui/float.shared";
import { chart } from "../chart.shared";
import { percent, robux, short } from "../money/format";
import { usdText, usdTitle } from "../money/usd";
import { isAbort, read } from "../net";
import type { ValueCard } from "../public";
import { rolimonsValues, type Values } from "../rolimons/client";
import { creditParts, demandLabel, flagsOf, itemLink, trendLabel, type RolimonsItem } from "../rolimons/table";
import { demandBars, isCollectibleId, lastDays, mergeSeries, ranges, resellerSummary, resellerText, signedShort, valueFacts, yRange, type Diff, type Resellers } from "./series";

const CSS = `
.v{container-type:inline-size}.four{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}@container (width<560px){.four{grid-template-columns:1fr 1fr}}
.f b{display:flex;flex-wrap:wrap;align-items:center;gap:0 8px;font-size:20px;line-height:26px}.f .small{overflow:hidden;text-overflow:ellipsis}
.pos{color:var(--rx-pos)}.neg{color:var(--rx-neg)}.met{display:inline-flex;gap:2px}.met i{width:6px;height:14px;border-radius:2px;background:var(--rx-line-strong)}.met .on{background:var(--rx-text-strong)}
.line{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;margin:12px 0 0}.line a{color:var(--rx-link)}.line>:last-child{margin-inline-start:auto}
.range{display:flex;justify-content:flex-end;margin:16px 0 8px}`;
// one formatter for all days: toLocaleDateString builds a new one per call, which cost 20 ms per chart
const words = (year: boolean) => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC", ...(year ? { year: "numeric" } : {}) });
let brief: Intl.DateTimeFormat | undefined, full: Intl.DateTimeFormat | undefined;
const day = (d: string, year = false) => (year ? full ??= words(true) : brief ??= words(false)).format(new Date(`${d}T00:00:00Z`));
const FLAGS = ["Projected", "Hyped", "Rare"]; // what makes its price doubtful comes first
const WHY: Record<string, string> = { Projected: "Recent sales pushed its RAP above what it is worth. Go by the value, not by RAP.", Hyped: "Its price is driven by short-term attention.", Rare: "Few copies are around." };

const fact = (label: string, value: Child, sub: Child, tip = "") => { const el = h("div", { class: "f" }, h("span", { class: "small muted" }, label), h("b", { class: "num" }, value), h("span", { class: "small muted", style: "display:block" }, sub || "\u00a0")); if (tip) tooltip(el, tip); return el; };
/** `good`: which direction is good news. */
const change = (d: Diff | null, good: 1 | -1): Child => (d ? h("span", { class: Math.abs(d.pct) < 0.05 ? "" : d.pct * good > 0 ? "pos" : "neg" }, percent(d.pct)) : "Unknown");

function facts(o: ValueCard, v: Values, it: RolimonsItem | undefined, best: number | null, sellers: Resellers | null, asked: boolean, mode: string): HTMLElement {
  const value = it?.value ?? null, f = valueFacts(value, o.rap, best), demand = demandLabel(it?.demand ?? null), trend = trendLabel(it?.trend ?? null), n = demandBars(it?.demand ?? null), basis = f.worthBasis === "rap" ? "RAP" : "value";
  const [lead, name, tail] = creditParts(Date.now(), v.at, v.stale), usd = usdText(value, mode);
  return h("div", null, h("div", { class: "four" },
    fact("Value", value ? [`R$ ${short(value)}`, usd && h("span", { class: "small muted" }, usd)] : "Not valued", value ? (f.valueVsRap ? [change(f.valueVsRap, 1), ` against RAP (${signedShort(f.valueVsRap.abs)})`] : "RAP unknown") : it ? "Worth is its RAP" : "Rolimons doesn't list it", value ? `Rolimons value ${robux(value)}${o.rap ? `, RAP ${robux(o.rap)}` : ""}${usd && `. ${usd}: ${usdTitle(mode)}`}` : ""),
    // under its worth is good for a buyer
    fact(`Cheapest copy vs ${basis}`, best ? change(f.bestVsWorth, -1) : asked ? "None for sale" : "Unknown", [best ? `R$ ${short(best)}` : "", sellers ? resellerText(sellers) : ""].filter(Boolean).join(" · "), best ? `The cheapest copy costs ${robux(best)}` : ""),
    fact("Demand", demand ? [demand, h("span", { class: "met", "aria-hidden": "true" }, [0, 1, 2, 3, 4].map((i) => h("i", { class: i < n ? "on" : "" })))] : "Not rated", demand ? `${n} of 5` : ""),
    fact("Trend", trend ?? "Not rated", "")),
    h("div", { class: "line small muted" }, flagsOf(it).sort((a, b) => FLAGS.indexOf(a) - FLAGS.indexOf(b)).map((x) => { const b = badge(x, { tone: x === "Rare" ? "good" : "warn" }); tooltip(b, WHY[x] ?? x); return b; }), it ? badge(it.version === 2 ? "Limited U" : "Limited") : null,
      h("span", null, lead, h("a", { href: itemLink(o.assetId), target: "_blank", rel: "noopener noreferrer" }, name), tail)));
}

export function drawValue(ctx: Ctx, host: HTMLElement, o: ValueCard): void {
  const box = h("div"), root = mount(host, { signal: ctx.signal, css: CSS }), days = mergeSeries(o.prices, o.volumes);
  let value: number | null = null, span = 180, draw = () => {};
  root.box.append(h("div", { class: "v" }, box));
  if (days.length) {
    const c = chart({ label: "Average sale price per day", height: 200 });
    draw = () => {
      const rows = lastDays(days, span), { lo, hi } = yRange(rows, [value]);
      c.set({ keys: rows.map((r) => day(r.day)), title: (i) => day(rows[i]!.day, true), format: robux, axis: short, lo, hi,
        lines: [{ label: "Sale price", color: "var(--rx-emph)", values: rows.map((r) => r.price) }, { label: "RAP (our estimate)", color: "var(--rx-text-muted)", values: rows.map((r) => r.rap || null) }, ...(value ? [{ label: "Value today", color: "var(--rx-warn)", dash: true, values: rows.map(() => value) }] : [])],
        strip: { label: "Sold", color: "var(--rx-line-strong)", values: rows.map((r) => r.volume) } });
    };
    root.box.firstElementChild!.append(h("div", { class: "range" }, segments({ label: "Period", value: String(span), choices: ranges(days).map((r) => ({ value: String(r.days), label: r.days ? `${r.days} days` : "All" })), onChange: (v) => { span = Number(v); draw(); } }).el), c.el);
    draw();
  }
  if (!ctx.get("item.rolimons")) return;
  box.append(skeleton("box", { height: 96 }));
  void (async () => {
    const [v, d] = await Promise.all([rolimonsValues([o.assetId]), o.details.catch(() => undefined)]);
    if (ctx.signal.aborted) return;
    if (!v) return void swap(box, h("p", { class: "muted" }, "Rolimons can't be reached right now, so there is no value to show."));
    const it = v.items.get(o.assetId), cid = d?.collectibleItemId, best = d?.lowestResalePrice || d?.lowestPrice || null;
    const sellers = isCollectibleId(cid) ? await read(ctx, `https://apis.roblox.com/marketplace-sales/v1/item/${cid}/resellers?limit=100`, { maxAge: 60_000, retry: false, parse: resellerSummary }).catch((e: unknown) => { if (isAbort(e)) throw e; return null; }) : null;
    value = it?.value ?? null;
    void swap(box, facts(o, v, it, best ?? sellers?.best ?? null, sellers, !!d || !!sellers, ctx.get("limiteds.usd")));
    if (value) draw();
  })().catch(() => undefined);
}
