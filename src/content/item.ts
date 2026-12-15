// Market insights on /catalog/:id (Limited items only; others have no resale data).
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { getCatalogDetails, getResaleData } from "../shared/api";
import { fmtPct, premiumPct, trendPct, windowStats, type Point } from "../shared/market";

const CSS = `
#rx-market{margin:20px 0;padding:16px;border-radius:var(--rx-radius,12px);background:var(--color-surface-100,#f5f5f7);color:var(--color-content-default,#333)}
#rx-market h2{margin:0 0 12px;font-size:20px;font-weight:700;color:var(--color-content-emphasis,inherit);display:flex;gap:10px;align-items:center}
#rx-market .rx-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:14px}
#rx-market .rx-card{background:var(--color-surface-200,#fff);border-radius:10px;padding:10px 12px}
#rx-market .rx-k{font-size:12px;opacity:.65}#rx-market .rx-v{font-size:18px;font-weight:700;font-variant-numeric:tabular-nums}
#rx-market .rx-sub{font-size:12px;opacity:.7}
#rx-market .rx-up{color:#d6453d}#rx-market .rx-down{color:#2e9e4f}
#rx-market table{width:100%;border-collapse:collapse;font-size:13px;margin-top:6px}
#rx-market th,#rx-market td{padding:5px 6px;text-align:right;border-top:1px solid var(--color-common-divider,rgba(128,128,128,.2))}
#rx-market th:first-child,#rx-market td:first-child{text-align:left}
#rx-market .rx-read{font-size:13px;min-height:18px;margin:4px 0;font-variant-numeric:tabular-nums}
#rx-market svg{width:100%;height:120px;display:block;cursor:crosshair}
#rx-market .rx-tag{font-size:12px;font-weight:700;padding:2px 9px;border-radius:99px;background:var(--color-selection-start,#335fff);color:#fff}
#rx-market .rx-btn{cursor:pointer;margin-left:auto;font:600 12px system-ui,sans-serif;color:inherit;background:var(--color-surface-200,#fff);border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));border-radius:8px;padding:4px 10px}
`;
const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const id = Number(/\/catalog\/(\d+)/.exec(location.pathname)?.[1] ?? 0);

function chart(prices: Point[], volumes: Point[], readout: HTMLElement): SVGElement {
  const W = 800, H = 120, pad = 4;
  const pts = [...prices].sort((a, b) => a.date.localeCompare(b.date)).slice(-365);
  const vmap = new Map(volumes.map((v) => [v.date.slice(0, 10), v.value]));
  const lo = Math.min(...pts.map((p) => p.value)), hi = Math.max(...pts.map((p) => p.value));
  const x = (i: number) => pad + (i / Math.max(1, pts.length - 1)) * (W - 2 * pad);
  const y = (v: number) => H - pad - ((v - lo) / Math.max(1, hi - lo)) * (H - 2 * pad);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("preserveAspectRatio", "none");
  const mk = (tag: string, a: Record<string, string>) => { const e = document.createElementNS(ns, tag); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const accent = "var(--color-selection-start,#335fff)";
  svg.append(mk("path", { d: `${line}L${x(pts.length - 1)},${H}L${x(0)},${H}Z`, fill: accent, opacity: "0.12" }),
    mk("path", { d: line, fill: "none", stroke: accent, "stroke-width": "2", "vector-effect": "non-scaling-stroke" }));
  const dot = mk("circle", { r: "4", fill: accent, display: "none" }); svg.append(dot);
  svg.addEventListener("mousemove", (e) => {
    const r = svg.getBoundingClientRect();
    const i = Math.min(pts.length - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (pts.length - 1))));
    const p = pts[i];
    dot.setAttribute("cx", String(x(i))); dot.setAttribute("cy", String(y(p.value))); dot.setAttribute("display", "");
    readout.textContent = `${new Date(p.date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })} · avg ${R(p.value)} · ${vmap.get(p.date.slice(0, 10)) ?? 0} sold`;
  });
  svg.addEventListener("mouseleave", () => { dot.setAttribute("display", "none"); readout.textContent = "Hover the chart for daily detail"; });
  return svg;
}

async function mount() {
  const [resale, cat] = await Promise.all([getResaleData(id).catch(() => null), getCatalogDetails([id])]);
  if (!resale?.priceDataPoints?.length) return; // not a Limited
  const d = cat.get(id);
  const rap = resale.recentAveragePrice ?? 0;
  const lowest = d?.lowestResalePrice || d?.lowestPrice || 0;
  const prem = premiumPct(lowest, rap);
  const trend = trendPct(resale.priceDataPoints);
  const w30 = windowStats(resale.priceDataPoints, resale.volumeDataPoints, 30);
  const rows = [30, 90, 365].map((n) => windowStats(resale.priceDataPoints, resale.volumeDataPoints, n)).filter((x) => !!x);
  const card = (k: string, v: string, sub = "", cls = "") =>
    h("div", { class: "rx-card" }, h("div", { class: "rx-k" }, k), h("div", { class: "rx-v " + cls }, v), sub ? h("div", { class: "rx-sub" }, sub) : null);
  const readout = h("div", { class: "rx-read" }, "Hover the chart for daily detail");
  const idBtn = h("button", { class: "rx-btn", onclick: async () => { await navigator.clipboard.writeText(String(id)).catch(() => {}); idBtn.textContent = "Copied"; setTimeout(() => (idBtn.textContent = `Copy ID ${id}`), 1200); } }, `Copy ID ${id}`);

  const section = h("section", { id: "rx-market" },
    h("h2", null, "Market insights", prem !== null && prem <= -8 ? h("span", { class: "rx-tag" }, `${Math.abs(prem).toFixed(0)}% under RAP`) : null, idBtn),
    h("div", { class: "rx-cards" },
      card("RAP", rap ? R(rap) : "-", "recent average price"),
      card("Lowest listing", lowest ? R(lowest) : "-", prem !== null ? `${fmtPct(prem)} vs RAP` : "", prem !== null ? (prem < 0 ? "rx-down" : "rx-up") : ""),
      card("14-day trend", trend !== null ? fmtPct(trend) : "-", "avg price vs previous 14d", trend !== null ? (trend > 0 ? "rx-up" : "rx-down") : ""),
      card("Sold / day (30d)", w30 ? String(w30.volPerDay) : "-", w30 ? `${w30.volume.toLocaleString()} in 30 days` : ""),
      d?.totalQuantity ? card("Total made", d.totalQuantity.toLocaleString(), "limited-unique supply") : null),
    h("table", null,
      h("thead", null, h("tr", null, ["Range", "Low", "High", "Average", "Sold"].map((t) => h("th", null, t)))),
      h("tbody", null, rows.map((r) => h("tr", null, h("td", null, `${r!.days} days`), h("td", null, R(r!.low)), h("td", null, R(r!.high)), h("td", null, R(r!.avg)), h("td", null, r!.volume.toLocaleString()))))),
    readout, chart(resale.priceDataPoints, resale.volumeDataPoints, readout));

  injectStyle("roxtra-item", CSS);
  // Roblox hydrates late: #item-average-price exists only after hydration. Mount under the full-width resale block.
  await waitFor("#item-average-price", 12000);
  const anchor = document.getElementById("asset-resale-data-container");
  if (anchor) anchor.insertAdjacentElement("afterend", section);
  else ((await waitFor<HTMLElement>("#item-details-container, #item-container", 4000)) ?? document.body).append(section);
}

loadSettings().then((s: Settings) => { if (s["item.insights"] && id) waitFor("#item-details-container, #item-container", 15000).then((el) => el && mount()); });
