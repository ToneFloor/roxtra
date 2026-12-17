import { itemBlock, syncPrices } from "../shared/itemblock";
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { getCatalogDetails, getResaleData } from "../shared/api";
import { fmtPct, premiumPct, trendPct, windowStats, type Point } from "../shared/market";

const CSS = `
#rx-more #rx-market h2{margin:0;font-size:20px;display:flex;align-items:center;flex-wrap:wrap;gap:8px}
#rx-market{container-type:inline-size;font-variant-numeric:tabular-nums}
#rx-market .rx-cards{display:grid;grid-template-columns:1fr 1.4fr 1fr .8fr;gap:12px;padding:16px 0}
#rx-market .rx-metric .rx-k{font-size:14px;color:var(--rx-text)}
#rx-market .rx-metric .rx-v{font-size:19px;font-weight:700;color:var(--rx-text-strong)}
#rx-market .rx-sub,#rx-market .rx-read{font-size:13px;color:var(--rx-text-muted)}
#rx-market .rx-data{display:grid;grid-template-columns:1fr 1.25fr;gap:28px;border-top:1px solid var(--rx-line);padding:12px 0}
#rx-market .rx-data>div{min-width:0;overflow:auto}
#rx-market table{width:100%;border-collapse:collapse;font-size:13px}
#rx-market th,#rx-market td{padding:7px 1px;text-align:right;white-space:nowrap}
#rx-market td{border-top:1px solid var(--rx-line)}
#rx-market th:first-child,#rx-market td:first-child{text-align:left}
#rx-market .rx-read{min-height:19px}
#rx-market svg{width:100%;height:86px;display:block;cursor:crosshair}
#rx-market .rx-history{display:flex;justify-content:space-between;gap:4px;flex-wrap:wrap;font-weight:700}
@container (width < 800px){#rx-market .rx-data{grid-template-columns:100%;gap:6px}#rx-market .rx-cards{grid-template-columns:1fr 1fr}}
@container (width < 420px){#rx-market table{font-size:12px}#rx-market .rx-rap{grid-column:1/-1;grid-row:2}#rx-market .rx-metric{overflow-wrap:anywhere}#rx-market .rx-metric:last-child{grid-column:2;grid-row:1}#rx-market .rx-metric:nth-child(3){grid-column:1/-1;display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}}
#rx-market .rx-tag{font-size:12px;font-weight:700;padding:2px 9px;border-radius:99px;background:var(--rx-primary);color:var(--rx-on-primary)}
#rx-more #rx-market .rx-btn{cursor:pointer;margin-left:auto;font:600 12px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:4px 10px}
`;
const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const id = Number(/\/catalog\/(\d+)/.exec(location.pathname)?.[1] ?? 0);

function chart(prices: Point[], volumes: Point[], readout: HTMLElement): SVGElement {
  const W = 800, H = 120, pad = 4;
  const pts = prices.slice(-365);
  const vmap = new Map(volumes.map((v) => [v.date.slice(0, 10), v.value]));
  const lo = Math.min(...pts.map((p) => p.value)), hi = Math.max(...pts.map((p) => p.value));
  const x = (i: number) => pad + (i / Math.max(1, pts.length - 1)) * (W - 2 * pad);
  const y = (v: number) => H - pad - ((v - lo) / Math.max(1, hi - lo)) * (H - 2 * pad);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("preserveAspectRatio", "none");
  const mk = (tag: string, a: Record<string, string>) => { const e = document.createElementNS(ns, tag); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const accent = "var(--rx-emph)";
  svg.append(mk("path", { d: `${line}L${x(pts.length - 1)},${H}L${x(0)},${H}Z`, fill: accent, opacity: "0.12" }),
    mk("path", { d: line, fill: "none", stroke: accent, "stroke-width": "2", "vector-effect": "non-scaling-stroke" }));
  const dot = mk("circle", { r: "4", fill: accent, display: "none" }); svg.append(dot);
  svg.setAttribute("tabindex", "0");
  svg.setAttribute("role", "slider");
  svg.setAttribute("aria-label", "Daily sale price");
  svg.setAttribute("aria-valuemin", "0");
  svg.setAttribute("aria-valuemax", String(pts.length - 1));
  let index = pts.length - 1;
  svg.setAttribute("aria-valuenow", String(index));
  const show = (i: number) => {
    index = i;
    const p = pts[i];
    dot.setAttribute("cx", String(x(i))); dot.setAttribute("cy", String(y(p.value))); dot.setAttribute("display", "");
    readout.textContent = `${new Date(p.date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })} · avg ${R(p.value)} · ${vmap.get(p.date.slice(0, 10)) ?? 0} sold`;
    svg.setAttribute("aria-valuenow", String(i));
    svg.setAttribute("aria-valuetext", readout.textContent);
  };
  const reset = () => { dot.setAttribute("display", "none"); readout.textContent = "Hover or use arrow keys for daily detail"; };
  svg.addEventListener("focus", () => show(index));
  svg.addEventListener("blur", reset);
  svg.addEventListener("keydown", e => {
    const last = pts.length - 1;
    const next = ({ Home: 0, End: last, ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1 } as Record<string, number>)[e.key];
    if (next === undefined) return;
    e.preventDefault();
    show(Math.max(0, Math.min(last, next)));
  });
  svg.addEventListener("mousemove", e => {
    const r = svg.getBoundingClientRect();
    show(Math.min(pts.length - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (pts.length - 1)))));
  });
  svg.addEventListener("mouseleave", () => { if (document.activeElement !== svg) reset(); });
  reset();
  return svg;
}

async function mount() {
  const resale = await getResaleData(id).catch(() => null);
  if (!resale?.priceDataPoints?.length) return; // not a Limited: no details call (it is a POST with its own CSRF handshake)
  const prices = resale.priceDataPoints.filter(p => Number.isFinite(Date.parse(p.date))).sort((a, b) => a.date.localeCompare(b.date));
  if (!prices.length) return;
  const block = await itemBlock();
  if (!block || block.querySelector("#rx-market")) return;
  const section = block.querySelector<HTMLElement>(".rx-pricing")!;
  section.id = "rx-market";
  block.querySelector("h2")?.remove();
  const rap = resale.recentAveragePrice ?? 0;
  const trend = trendPct(prices);
  const rows = [30, 90, 365].map((n) => windowStats(prices, resale.volumeDataPoints ?? [], n)).filter((x) => !!x);
  const w30 = rows[0];
  const card = (k: string, v: string, sub = "", cls = "") =>
    h("div", { class: "rx-metric " + cls }, h("div", { class: "rx-k" }, k), h("div", { class: "rx-v" }, v), sub ? h("div", { class: "rx-sub" }, sub) : null);
  const lowCard = card("Lowest listing", "-"); // filled in when the details answer: the panel itself never waits for that POST
  const readout = h("div", { class: "rx-read" });
  const idBtn = h("button", { type: "button", class: "rx-btn" }, `Copy ID ${id}`);
  idBtn.onclick = async () => {
    try { await navigator.clipboard.writeText(String(id)); idBtn.textContent = "Copied"; }
    catch { idBtn.textContent = `Copy failed · ID ${id}`; }
    setTimeout(() => { idBtn.textContent = `Copy ID ${id}`; }, 1600);
  };

  injectStyle("roxtra-item", CSS);
  const history = h("div", { class: "rx-history" }, "Price history (Robux)");
  section.dataset.rap = String(rap);
  section.prepend(
    h("h2", null, "Market insights", idBtn),
    h("div", { class: "rx-cards" }, lowCard,
      card("Recent average price (RAP)", rap ? R(rap) : "-", "", "rx-rap"),
      card("14-day trend", trend !== null ? fmtPct(trend) : "-", "vs. previous 14 days"),
      card("Sold per day", w30 ? String(w30.volPerDay) : "-", "30-day average")));
  section.append(h("div", { class: "rx-data" },
    h("div", null, history, chart(prices, resale.volumeDataPoints ?? [], readout), readout),
    h("div", null, h("table", { "aria-label": "Sales and prices in Robux" },
      h("thead", null, h("tr", null, ["Range", "Low", "High", "Average", "Sold"].map((t) => h("th", null, t)))),
      h("tbody", null, rows.map((r) => h("tr", null, [r!.days + " days", r!.low, r!.high, r!.avg, r!.volume].map(v => h("td", null, v.toLocaleString())))))))));
  syncPrices(section);
  void getCatalogDetails([id]).then((cat) => { // only for a Limited (resale data above); a failed call leaves the "-"
    const d = cat.get(id);
    const lowest = d?.lowestResalePrice || d?.lowestPrice || 0;
    const prem = premiumPct(lowest, rap);
    if (lowest) {
      section.dataset.low = String(lowest);
      lowCard.replaceWith(card("Lowest listing", R(lowest), prem !== null ? fmtPct(prem) + " vs RAP" : ""));
      syncPrices(section);
    }
    if (prem !== null && prem <= -8) section.querySelector("h2")?.insertBefore(h("span", { class: "rx-tag" }, `${Math.abs(prem).toFixed(0)}% under RAP`), idBtn);
    if (d?.totalQuantity) history.append(h("span", { class: "rx-sub" }, d.totalQuantity.toLocaleString() + " made"));
  }).catch(() => {});
}

loadSettings().then((s: Settings) => { if (s["item.insights"] && id) waitFor("#item-details-container, #item-container", 15000).then((el) => el && mount()); });
