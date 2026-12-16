// Market chart on /catalog/:id (Limited items only; others have no resale data). Sits below the ROXTRA block (shared/itemblock.ts).
import { ORDER_MARKET } from "../shared/itemanchor";
import { addPanel } from "../shared/itemblock";
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { getCatalogDetails, getResaleData } from "../shared/api";
import { fmtPct, premiumPct, trendPct, windowStats, type Point } from "../shared/market";

const CSS = `
#rx-market{margin:20px 0;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text)}
#rx-market h2{margin:0 0 12px;font-size:20px;font-weight:700;color:var(--rx-text-strong);display:flex;gap:10px;align-items:center}
#rx-market .rx-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-bottom:14px}
#rx-market .rx-card{background:var(--rx-surface-2);border-radius:var(--rx-r2);padding:10px 12px}
#rx-market .rx-k{font-size:12px;color:var(--rx-text-muted)}#rx-market .rx-v{font-size:18px;font-weight:700;font-variant-numeric:tabular-nums}
#rx-market .rx-sub{font-size:12px;color:var(--rx-text-muted)}
#rx-market .rx-up{color:var(--rx-neg)}#rx-market .rx-down{color:var(--rx-pos)}
#rx-market table{width:100%;border-collapse:collapse;font-size:13px;margin-top:6px}
#rx-market th,#rx-market td{padding:5px 6px;text-align:right;border-top:1px solid var(--rx-line)}
#rx-market th:first-child,#rx-market td:first-child{text-align:left}
#rx-market .rx-read{font-size:13px;min-height:18px;margin:4px 0;font-variant-numeric:tabular-nums}
#rx-market svg{width:100%;height:120px;display:block;cursor:crosshair}
#rx-market .rx-tag{font-size:12px;font-weight:700;padding:2px 9px;border-radius:99px;background:var(--rx-primary);color:var(--rx-on-primary)}
#rx-market .rx-btn{cursor:pointer;margin-left:auto;font:600 12px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:4px 10px}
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
  const accent = "var(--rx-emph)";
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
  const resale = await getResaleData(id).catch(() => null);
  if (!resale?.priceDataPoints?.length) return; // not a Limited: no details call (it is a POST with its own CSRF handshake)
  const rap = resale.recentAveragePrice ?? 0;
  const trend = trendPct(resale.priceDataPoints);
  const w30 = windowStats(resale.priceDataPoints, resale.volumeDataPoints, 30);
  const rows = [30, 90, 365].map((n) => windowStats(resale.priceDataPoints, resale.volumeDataPoints, n)).filter((x) => !!x);
  const card = (k: string, v: string, sub = "", cls = "") =>
    h("div", { class: "rx-card" }, h("div", { class: "rx-k" }, k), h("div", { class: "rx-v " + cls }, v), sub ? h("div", { class: "rx-sub" }, sub) : null);
  const lowCard = card("Lowest listing", "-"); // filled in when the details answer: the panel itself never waits for that POST
  const readout = h("div", { class: "rx-read" }, "Hover the chart for daily detail");
  const idBtn = h("button", { class: "rx-btn", onclick: async () => { await navigator.clipboard.writeText(String(id)).catch(() => {}); idBtn.textContent = "Copied"; setTimeout(() => (idBtn.textContent = `Copy ID ${id}`), 1200); } }, `Copy ID ${id}`);

  const section = h("section", { id: "rx-market" },
    h("h2", null, "Market insights", idBtn),
    h("div", { class: "rx-cards" },
      card("RAP", rap ? R(rap) : "-", "recent average price"),
      lowCard,
      card("14-day trend", trend !== null ? fmtPct(trend) : "-", "avg price vs previous 14d", trend !== null ? (trend > 0 ? "rx-up" : "rx-down") : ""),
      card("Sold / day (30d)", w30 ? String(w30.volPerDay) : "-", w30 ? `${w30.volume.toLocaleString()} in 30 days` : "")),
    h("table", null,
      h("thead", null, h("tr", null, ["Range", "Low", "High", "Average", "Sold"].map((t) => h("th", null, t)))),
      h("tbody", null, rows.map((r) => h("tr", null, h("td", null, `${r!.days} days`), h("td", null, R(r!.low)), h("td", null, R(r!.high)), h("td", null, R(r!.avg)), h("td", null, r!.volume.toLocaleString()))))),
    readout, chart(resale.priceDataPoints, resale.volumeDataPoints, readout));

  injectStyle("roxtra-item", CSS);
  void getCatalogDetails([id]).then((cat) => { // only for a Limited (resale data above); a failed call leaves the "-"
    const d = cat.get(id);
    const lowest = d?.lowestResalePrice || d?.lowestPrice || 0;
    const prem = premiumPct(lowest, rap);
    if (lowest) {
      lowCard.replaceWith(card("Lowest listing", R(lowest), prem !== null ? `${fmtPct(prem)} vs RAP` : "", prem !== null ? (prem < 0 ? "rx-down" : "rx-up") : ""));
    }
    if (prem !== null && prem <= -8) section.querySelector("h2")?.insertBefore(h("span", { class: "rx-tag" }, `${Math.abs(prem).toFixed(0)}% under RAP`), idBtn);
    if (d?.totalQuantity) section.querySelector(".rx-cards")?.append(card("Total made", d.totalQuantity.toLocaleString(), "limited-unique supply"));
  }).catch(() => {});
  await addPanel(section, ORDER_MARKET); // the shared stack waits for Roblox to draw the chart block, then orders this under the ROXTRA block
}

loadSettings().then((s: Settings) => { if (s["item.insights"] && id) waitFor("#item-details-container, #item-container", 15000).then((el) => el && mount()); });
