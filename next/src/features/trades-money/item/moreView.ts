// Behind "More" on a Limited: the lowest resale against what it is worth, sales per day with our RAP estimate, and the lows and highs of three periods.
import { h, type Ctx } from "../../../core";
import { use } from "../../../ui";
import { segments } from "../../../ui/flow.shared";
import { tooltip } from "../../../ui/float.shared";
import { chart } from "../chart.shared";
import { grouped } from "../../../core/whole";
import { robux, short } from "../money/format";
import { windowStats } from "../money/market";
import { isAbort, read } from "../net";
import type { ValueCard } from "../public";
import type { Values } from "../rolimons/client";
import { creditParts, itemLink } from "../rolimons/table";
import { change } from "./change";
import { isCollectibleId, lastDays, mergeSeries, ranges, resellerSummary, resellerText, valueFacts, yRange } from "./series";

const CSS = `
.line{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;justify-content:space-between;min-height:20px}.line a{color:var(--rx-link)}
.data{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:24px;margin-top:16px}.range{display:flex;justify-content:flex-end;margin-bottom:8px}
.data table{width:100%;border-collapse:collapse;font-size:13px}.data :is(th,td){padding:8px 0 8px 8px;text-align:right;white-space:nowrap}.data th{font-weight:400;color:var(--rx-text-muted)}.data td{border-top:1px solid var(--rx-line);color:var(--rx-text-strong)}
.data :is(th,td):first-child{text-align:left;padding-left:0;color:var(--rx-text)}
@container (width<800px){.data{grid-template-columns:100%}}`;
// one formatter for all days: toLocaleDateString builds a new one per call, which cost 20 ms per chart
const words = (year: boolean) => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC", ...(year ? { year: "numeric" } : {}) });
let brief: Intl.DateTimeFormat | undefined, full: Intl.DateTimeFormat | undefined;
const day = (d: string, year = false) => (year ? full ??= words(true) : brief ??= words(false)).format(new Date(`${d}T00:00:00Z`));

/** The percentage is against Rolimons' value, or against RAP when there is none. The price itself is on Roblox's page already. */
async function cheapest(ctx: Ctx, o: ValueCard, value: number | null, el: HTMLElement): Promise<void> {
  const d = await o.details.catch(() => undefined), cid = d?.collectibleItemId;
  const sellers = isCollectibleId(cid) ? await read(ctx, `https://apis.roblox.com/marketplace-sales/v1/item/${cid}/resellers?limit=100`, { maxAge: 60_000, retry: false, parse: resellerSummary }).catch((e: unknown) => { if (isAbort(e)) throw e; return null; }) : null;
  const best = d?.lowestResalePrice || d?.lowestPrice || sellers?.best || null, f = valueFacts(value, o.rap, best);
  // under its worth is good for a buyer
  el.replaceChildren(...f.bestVsWorth ? ["Lowest resale ", change(f.bestVsWorth, -1) as Node | string, ` against ${f.worthBasis === "value" ? "value" : "RAP"}`] : [best ? "Worth unknown" : d || sellers ? "No copy for sale" : "Lowest resale unknown"], sellers?.count ? ` · ${resellerText(sellers)}` : "");
  if (best) tooltip(el, `The lowest resale price is ${robux(best)}`);
}

export function moreView(ctx: Ctx, o: ValueCard, v: Values | null | undefined): HTMLElement {
  use(CSS);
  const value = v?.items.get(o.assetId)?.value ?? null, days = mergeSeries(o.prices, o.volumes), c = chart({ label: "Average sale price per day", height: 200 }), copy = h("span", { class: "num", role: "status" });
  let span = 180;
  const draw = () => {
    const rows = lastDays(days, span), { lo, hi } = yRange(rows, [value]);
    c.set({ keys: rows.map((r) => day(r.day)), title: (i) => day(rows[i]!.day, true), format: robux, axis: short, lo, hi,
      lines: [{ label: "Sale price", color: "var(--rx-emph)", values: rows.map((r) => r.price) }, { label: "RAP (our estimate)", color: "var(--rx-text-muted)", values: rows.map((r) => r.rap || null) }, ...(value ? [{ label: "Value today", color: "var(--rx-warn)", dash: true, values: rows.map(() => value) }] : [])],
      strip: { label: "Sold", color: "var(--rx-line-strong)", values: rows.map((r) => r.volume) } });
  };
  draw();
  void cheapest(ctx, o, value, copy).catch(() => undefined);
  const [lead, name, tail] = v ? creditParts(Date.now(), v.at, v.stale) : ["", "", ""], stats = [30, 90, 180].map((n) => windowStats(o.prices, o.volumes, n)).filter((x) => !!x);
  return h("div", null,
    h("div", { class: "line small muted" }, copy, v ? h("span", null, lead, h("a", { href: itemLink(o.assetId), target: "_blank", rel: "noopener noreferrer" }, name), tail) : null),
    h("div", { class: "data" },
      h("div", null, h("div", { class: "range" }, segments({ label: "Period", value: String(span), choices: ranges(days).map((r) => ({ value: String(r.days), label: r.days ? `${r.days} days` : "All" })), onChange: (x) => { span = Number(x); draw(); } }).el), c.el),
      h("div", null, h("table", { "aria-label": "Sales and prices in Robux" }, h("thead", null, h("tr", null, ["Range", "Low", "High", "Average", "Sold"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", null, stats.map((w) => h("tr", null, [`${w.days} days`, w.low, w.high, w.avg, w.volume].map((x) => h("td", { class: "num" }, typeof x === "number" ? grouped(x) : x)))))))));
}
