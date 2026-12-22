// "Market insights" on a Limited: four numbers, the ranges, and the place for the value card and chart of the trades area.
import { grouped } from "../../core/whole";
import { h, type Feature, type Start } from "../../core";
import { enter, mount } from "../../ui";
import { badge } from "../../ui/flow.shared";
import { percent, premiumPct, trendPct, valueCard, windowStats } from "../trades-money/public";
import { asker } from "./ask";
import { copyButton, CSS, fact } from "./bits";
import { detailsAnyway, resaleOf } from "./data";
import { itemOf, marketShows } from "./page.shared";
import { isLimitedItem, listedPrice, resalePrice, robux } from "./parse.shared";
import { itemRow } from "./card.shared";

const LOOK = `${CSS}
.m{container-type:inline-size}
.m header{display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-height:32px}.m header>.k-btn{margin-left:auto}
.four{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;padding:16px 0}
.data{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:24px;border-top:1px solid var(--rx-line);padding-top:16px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{padding:8px 0 8px 8px;text-align:right;white-space:nowrap}th{font-weight:400;color:var(--rx-text-muted)}td{border-top:1px solid var(--rx-line);color:var(--rx-text-strong)}
:is(th,td):first-child{text-align:left;padding-left:0;color:var(--rx-text)}
@container (width<800px){.data{grid-template-columns:100%}}@container (width<560px){.four{grid-template-columns:1fr 1fr}}`;

// Roblox draws this container for resellable items only: on every other item nothing is loaded or asked
export const feature: Feature = { on: "item.insights", pages: ["item"], when: { near: "#asset-resale-data-container" } };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx), ask = asker(ctx);
  if (!item) return;
  const d = await detailsAnyway(ask, item);
  if (!isLimitedItem(d)) return;
  const r = await resaleOf(ask, item.id, d);
  if (!r.prices.length || ctx.signal.aborted) return;
  const low = resalePrice(d) ?? listedPrice(d), { rap } = r, prem = low && rap ? premiumPct(low, rap) : null, trend = trendPct(r.prices);
  const ranges = [30, 90, 180].map((n) => windowStats(r.prices, r.volumes, n)).filter((x) => !!x);

  const host = itemRow(ctx, "market"), root = mount(host, { signal: ctx.signal, css: LOOK });
  // the chart's box stays in the page itself: the trades area finds and fills it there
  host.append(valueCard({ assetId: item.id, prices: r.prices, volumes: r.volumes, rap: rap ?? 0, details: Promise.resolve(d) }));
  const box = h("div", { class: "m" },
    h("header", null, h("h2", null, "Market insights"), prem !== null && prem <= -8 ? badge(`${Math.abs(prem).toFixed(0)}% under RAP`, { tone: "good" }) : null,
      copyButton(`Copy ID ${item.id}`, () => String(item.id), { title: "Copy this item's number", failed: `Copy failed · ID ${item.id}` }).el),
    h("div", { class: "four" },
      fact("Lowest listing", low ? robux(low) : "None", prem === null ? null : `${percent(prem)} vs RAP`),
      fact("Recent average price (RAP)", rap ? robux(rap) : "Unknown", d.totalQuantity ? `${grouped(d.totalQuantity)} made` : null),
      fact("14-day trend", trend === null ? "Unknown" : percent(trend), "vs. the 14 days before"),
      fact("Sold per day", ranges[0] ? String(ranges[0].volPerDay) : "Unknown", "30-day average")),
    h("div", { class: "data" }, h("div", null, h("slot")),
      h("div", null, h("table", { "aria-label": "Sales and prices in Robux" }, h("thead", null, h("tr", null, ["Range", "Low", "High", "Average", "Sold"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", null, ranges.map((w) => h("tr", null, [`${w.days} days`, w.low, w.high, w.avg, w.volume].map((v) => h("td", { class: "num" }, typeof v === "number" ? grouped(v) : v)))))),
        r.old ? h("p", { class: "small muted" }, "Roblox stopped updating the sales of this item on January 31, 2025.") : null)));
  root.box.append(box);
  void enter(box, { from: "up" });
  marketShows.tell(ctx, { low, rap });
};
