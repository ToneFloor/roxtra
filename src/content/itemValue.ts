// Limited value card on item pages: the upgrade of the Market insights panel (content/item.ts builds the panel, its cards and its
// table; this module adds the rest). NOT a content script: an ES module (content/itemvalue-ui.js) that item.ts imports once the
// panel is near the screen, so pages where nobody scrolls to it never download it.
//  - Rolimons strip: Value, Value vs RAP, best price vs value, Demand, Trend, Projected / Hyped / Rare / Limited U badges, credit line.
//    One message to the worker (src/background/rolimons.ts): at most one table fetch per 10 minutes for the whole browser.
//  - Resellers: one GET of the first 100 listings (count, "100+" when there are more), only for a collectible id.
//  - Chart: average sale price, RAP (estimated from the sales, shared/itemValue.ts mergeSeries), Rolimons value (today's, a flat
//    line: Rolimons has no public value history), sales volume bars, 30 / 90 / 180-day ranges, hover / keyboard tooltip with exact
//    numbers. Read only: GET requests and one worker message.
import { h, injectStyle } from "../shared/dom";
import { rbx, type CatalogItem } from "../shared/api";
import type { Point } from "../shared/market";
import { readUsdMode, usdText, usdTitle, type UsdMode } from "../shared/limitedUsd";
import { getRolimons } from "../shared/rolimonsClient";
import { creditParts, demandLabel, rolimonsItemLink, trendLabel, type RolimonsItem } from "../shared/rolimons";
import {
  demandBars, isCollectibleId, lastDays, mergeSeries, pct, ranges, resellerSummary, resellerText, robux, short, signedShort, valueFacts, yRange,
  type Day, type Diff,
} from "../shared/itemValue";

export type ValueCtx = {
  id: number; prices: Point[]; volumes: Point[]; rap: number;
  /** item.ts's one catalog details POST (lowest price, collectible id); undefined when it failed */
  details: Promise<CatalogItem | undefined>;
  /** item.rolimons: Rolimons value strip + value line + link */
  rolimons: boolean;
};

const CSS = `
#rx-market .rx-val{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:12px 14px;padding:14px 0 4px}
#rx-market .rx-vt{min-width:0}
#rx-market .rx-vk{font-size:12px;color:var(--rx-text-muted);display:flex;align-items:center;gap:6px}
#rx-market .rx-vv{font-size:22px;line-height:1.25;font-weight:700;color:var(--rx-text-strong);white-space:nowrap}
#rx-market .rx-vs{font-size:12px;color:var(--rx-text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rx-market .rx-up{color:var(--rx-pos)}#rx-market .rx-down{color:var(--rx-neg)}
#rx-market .rx-meter{display:inline-flex;gap:2px;vertical-align:middle;margin-left:6px}
#rx-market .rx-meter i{width:6px;height:14px;border-radius:2px;background:var(--rx-line-strong)}
#rx-market .rx-meter i.rx-on{background:var(--rx-text-strong)}
#rx-market .rx-flags{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:4px 0 2px}
#rx-market .rx-flag{font:700 11px/1 var(--rx-font);letter-spacing:.02em;text-transform:uppercase;padding:4px 8px;border-radius:var(--rx-pill);border:1px solid var(--rx-line-strong);color:var(--rx-text-strong);background:var(--rx-surface-0)}
#rx-market .rx-flag.rx-warnf{color:var(--rx-warn);border-color:color-mix(in srgb,var(--rx-warn) 40%,transparent);background:var(--rx-warn-soft)}
#rx-market .rx-flag.rx-posf{color:var(--rx-pos);border-color:color-mix(in srgb,var(--rx-pos) 40%,transparent);background:var(--rx-pos-soft)}
#rx-market .rx-credit{font-size:12px;color:var(--rx-text-muted);margin-left:auto}
#rx-market .rx-credit a,#rx-market .rx-ch a{color:var(--rx-link);text-decoration:underline;text-underline-offset:2px}
#rx-market h2 .rx-rl{order:1;margin-left:auto;text-decoration:none}
#rx-more #rx-market h2 .rx-rl~.rx-btn{order:2;margin-left:0}
#rx-market .rx-skel{color:var(--rx-text-muted);font-size:13px;padding:14px 0 4px}
#rx-market .rx-ch{position:relative}
#rx-market .rx-chbar{display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap;margin:4px 0 6px}
#rx-market .rx-leg{display:flex;gap:4px 12px;flex-wrap:wrap;font-size:12px;color:var(--rx-text-muted)}
#rx-market .rx-leg span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
#rx-market .rx-leg i{width:14px;height:0;border-top:2px solid currentColor}
#rx-market .rx-seg{display:inline-flex;margin-left:auto;padding:2px;gap:2px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-pill)}
#rx-market .rx-seg button{cursor:pointer;border:0;background:none;color:var(--rx-text);font:600 12px/1 var(--rx-font);padding:5px 10px;border-radius:var(--rx-pill)}
#rx-market .rx-seg button[aria-pressed=true]{background:var(--rx-primary);color:var(--rx-on-primary)}
#rx-market .rx-plot{position:relative;height:190px;margin-left:44px}
#rx-market .rx-plot svg{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:crosshair;overflow:visible}
#rx-market .rx-plot svg:focus-visible{outline:2px solid var(--rx-brand);outline-offset:2px}
#rx-market .rx-ax{position:absolute;left:-46px;width:40px;text-align:right;font-size:11px;color:var(--rx-text-muted);transform:translateY(-50%);pointer-events:none}
#rx-market .rx-xax{display:flex;justify-content:space-between;margin-left:44px;font-size:11px;color:var(--rx-text-muted);padding-top:4px}
#rx-market .rx-tipbox{position:absolute;top:6px;z-index:3;pointer-events:none;min-width:168px;padding:8px 10px;border-radius:var(--rx-r2);background:var(--rx-surface-0);border:1px solid var(--rx-line-strong);box-shadow:var(--rx-shadow-2);font-size:12px;color:var(--rx-text)}
#rx-market .rx-tipbox b{display:block;margin-bottom:4px;color:var(--rx-text-strong)}
#rx-market .rx-tipbox div{display:flex;justify-content:space-between;gap:14px}
#rx-market .rx-tipbox span:last-child{font-weight:700;color:var(--rx-text-strong)}
#rx-market .rx-tipbox[hidden]{display:none}
#rx-market .rx-cp{color:var(--rx-emph)}#rx-market .rx-cr{color:var(--rx-pos)}#rx-market .rx-cv{color:var(--rx-warn)}
#rx-market .rx-leg .rx-cv i{border-top-style:dashed}
#rx-market .rx-leg .rx-cb i{height:8px;width:8px;border:0;background:var(--rx-text-muted);opacity:.45}
`;

const NS = "http://www.w3.org/2000/svg";
const svgEl = (tag: string, a: Record<string, string>) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); return e; };
const longDate = (day: string) => new Date(day + "T00:00:00Z").toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const shortDate = (day: string) => new Date(day + "T00:00:00Z").toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const tone = (d: Diff | null) => (!d ? "" : d.pct > 0.05 ? "rx-up" : d.pct < -0.05 ? "rx-down" : "");

/** A figure with its exact value in the tooltip. */
const fig = (n: number) => h("span", { title: robux(n) }, "R$ " + short(n));

// ── the chart ────────────────────────────────────────────────────────────────
function chart(all: Day[], readout: HTMLElement) {
  const W = 800, H = 200, PRICE_H = 150, VOL_TOP = 158;
  let days = 180, value: number | null = null, rows: Day[] = [], index = -1;
  let x = (_i: number) => 0, y = (_v: number) => 0;

  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", tabindex: "0", role: "slider", "aria-label": "Daily sale price, RAP and value" }) as SVGSVGElement;
  const plot = h("div", { class: "rx-plot" });
  const tip = h("div", { class: "rx-tipbox", hidden: true, "aria-hidden": "true" });
  const xax = h("div", { class: "rx-xax" });
  plot.append(svg, tip);
  const valueLeg = h("span", { class: "rx-cv", hidden: true, title: "Rolimons' value today (Rolimons publishes no value history)" }, h("i"), "Value (Rolimons)");
  const legend = h("div", { class: "rx-leg" },
    h("span", { class: "rx-cp", title: "Average price of each day's sales" }, h("i"), "Avg sale price"),
    h("span", { class: "rx-cr", title: "Estimated from each day's sales (every sale moves RAP 10% toward its price)" }, h("i"), "RAP (est.)"),
    valueLeg,
    h("span", { class: "rx-cb", title: "Units sold per day" }, h("i"), "Sold"));
  const seg = h("div", { class: "rx-seg", role: "group", "aria-label": "Chart range" });
  for (const r of ranges(all)) {
    const b = h("button", { type: "button", "aria-pressed": String(r.days === days), "data-days": String(r.days) }, r.label);
    b.onclick = () => { days = r.days; for (const o of seg.children) o.setAttribute("aria-pressed", String(o === b)); draw(); };
    seg.append(b);
  }
  const el = h("div", { class: "rx-ch" }, h("div", { class: "rx-chbar" }, legend, seg), plot, xax);

  const pathOf = (get: (d: Day) => number | null) => {
    let d = "", pen = false;
    rows.forEach((r, i) => { const v = get(r); if (v === null || !(v > 0)) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    return d;
  };
  const cross = svgEl("line", { y1: "0", y2: String(H), stroke: "var(--rx-line-strong)", "stroke-width": "1", "vector-effect": "non-scaling-stroke", display: "none" });
  const dotP = svgEl("circle", { r: "4", fill: "var(--rx-emph)", display: "none" });
  const dotR = svgEl("circle", { r: "3.5", fill: "var(--rx-pos)", display: "none" });

  function draw() {
    rows = lastDays(all, days);
    const { lo, hi } = yRange(rows, [value]);
    const n = rows.length, step = (W - 8) / Math.max(1, n - 1);
    x = (i) => 4 + (n === 1 ? (W - 8) / 2 : i * step);
    y = (v) => PRICE_H - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (PRICE_H - 6); // outliers outside the fences sit on the edge
    const vmax = Math.max(1, ...rows.map((r) => r.volume));
    const bw = Math.max(1, Math.min(14, step * 0.7));
    svg.replaceChildren();
    for (const f of [0.25, 0.5, 0.75]) svg.append(svgEl("line", { x1: "0", x2: String(W), y1: String(PRICE_H * f), y2: String(PRICE_H * f), stroke: "var(--rx-line)", "stroke-width": "1", "vector-effect": "non-scaling-stroke" }));
    const bars = svgEl("g", { fill: "var(--rx-text-muted)", opacity: "0.4" });
    rows.forEach((r, i) => { if (r.volume > 0) { const bh = Math.max(1.5, (r.volume / vmax) * (H - VOL_TOP)); bars.append(svgEl("rect", { x: (x(i) - bw / 2).toFixed(1), y: (H - bh).toFixed(1), width: bw.toFixed(1), height: bh.toFixed(1) })); } });
    svg.append(bars);
    const price = pathOf((r) => r.price);
    svg.append(svgEl("path", { d: price ? `${price}` : "", fill: "none", stroke: "var(--rx-emph)", "stroke-width": "2", "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" }));
    svg.append(svgEl("path", { d: pathOf((r) => r.rap || null), fill: "none", stroke: "var(--rx-pos)", "stroke-width": "1.5", "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke" }));
    if (value) svg.append(svgEl("line", { x1: "0", x2: String(W), y1: y(value).toFixed(1), y2: y(value).toFixed(1), stroke: "var(--rx-warn)", "stroke-width": "1.5", "stroke-dasharray": "6 4", "vector-effect": "non-scaling-stroke" }));
    svg.append(cross, dotP, dotR);
    // y labels: three short figures (exact numbers live in the tooltip)
    plot.querySelectorAll(".rx-ax").forEach((a) => a.remove());
    for (const f of [0, 0.5, 1]) {
      const v = hi - (hi - lo) * f;
      plot.append(h("div", { class: "rx-ax", style: { top: (y(v) / H) * 100 + "%" } }, short(v)));
    }
    xax.replaceChildren(h("span", null, rows[0] ? shortDate(rows[0].day) : ""), h("span", null, rows.length ? shortDate(rows[rows.length - 1].day) : ""));
    svg.setAttribute("aria-valuemin", "0"); svg.setAttribute("aria-valuemax", String(Math.max(0, n - 1)));
    index = Math.min(index, n - 1);
    if (index >= 0 && tip.hidden === false) show(index); else reset();
  }

  function show(i: number) {
    if (!rows.length) return;
    index = Math.max(0, Math.min(rows.length - 1, i));
    const r = rows[index], cx = x(index);
    for (const e of [cross]) { e.setAttribute("x1", String(cx)); e.setAttribute("x2", String(cx)); e.setAttribute("display", ""); }
    if (r.price) { dotP.setAttribute("cx", String(cx)); dotP.setAttribute("cy", String(y(r.price))); dotP.setAttribute("display", ""); } else dotP.setAttribute("display", "none");
    if (r.rap) { dotR.setAttribute("cx", String(cx)); dotR.setAttribute("cy", String(y(r.rap))); dotR.setAttribute("display", ""); } else dotR.setAttribute("display", "none");
    const line = (k: string, v: string, cls = "") => h("div", { class: cls }, h("span", null, k), h("span", null, v));
    tip.replaceChildren(h("b", null, longDate(r.day)),
      line("Avg sale price", r.price ? robux(r.price) : "no sales", "rx-cp"),
      line("RAP (est.)", r.rap ? robux(r.rap) : "-", "rx-cr"),
      ...(value ? [line("Value (today)", robux(value), "rx-cv")] : []),
      line("Sold", r.volume.toLocaleString("en-US")));
    tip.hidden = false;
    const at = cx / W;
    tip.style.left = at > 0.55 ? "" : `calc(${(at * 100).toFixed(2)}% + 12px)`;
    tip.style.right = at > 0.55 ? `calc(${((1 - at) * 100).toFixed(2)}% + 12px)` : "";
    readout.textContent = `${longDate(r.day)} · ${r.price ? `avg ${robux(r.price)}` : "no sales"} · ${r.volume.toLocaleString("en-US")} sold · RAP ≈ ${robux(r.rap)}`;
    svg.setAttribute("aria-valuenow", String(index));
    svg.setAttribute("aria-valuetext", readout.textContent);
  }
  function reset() {
    for (const e of [cross, dotP, dotR]) e.setAttribute("display", "none");
    tip.hidden = true;
    readout.textContent = "Hover or use arrow keys for daily detail";
  }
  svg.addEventListener("focus", () => show(index < 0 ? rows.length - 1 : index));
  svg.addEventListener("blur", reset);
  svg.addEventListener("keydown", (e) => {
    const last = rows.length - 1;
    const next = ({ Home: 0, End: last, ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, PageDown: index - 7, PageUp: index + 7 } as Record<string, number>)[e.key];
    if (next === undefined) return;
    e.preventDefault();
    show(next);
  });
  svg.addEventListener("mousemove", (e) => {
    const r = svg.getBoundingClientRect();
    if (!r.width || !rows.length) return;
    const fx = ((e.clientX - r.left) / r.width) * W;
    show(Math.round((fx - 4) / ((W - 8) / Math.max(1, rows.length - 1))));
  });
  svg.addEventListener("mouseleave", () => { if (document.activeElement !== svg) reset(); });
  draw();
  return {
    el,
    setValue(v: number | null) { value = v && v > 0 ? v : null; valueLeg.hidden = !value; draw(); },
  };
}

// ── the Rolimons strip ───────────────────────────────────────────────────────
function tile(k: string | Node, v: Node | string, sub: Node | string = "", cls = "", title = ""): HTMLElement {
  return h("div", { class: "rx-vt " + cls, title: title || null }, h("div", { class: "rx-vk" }, k), h("div", { class: "rx-vv" }, v), sub ? h("div", { class: "rx-vs" }, sub) : null);
}
const TREND_GLYPH = ["↘", "↕", "→", "↗", "∿"];

let usd: UsdMode = "off"; // limiteds.usd
const usdReady = readUsdMode().then((m) => { usd = m; }, () => {});

function stripFor(it: RolimonsItem | undefined, rap: number, best: number | null, fetchedAt: number, stale: boolean, id: number): HTMLElement[] {
  const value = it?.value ?? null;
  const f = valueFacts(value, rap, best);
  const tiles: HTMLElement[] = [];
  tiles.push(value
    ? tile("Value", fig(value), usdText(value, usd) || "Rolimons", "rx-value", `Rolimons value: ${robux(value)}${usd === "off" ? "" : `\n${usdTitle(usd)}`}`)
    : tile("Value", "—", it ? "Not valued: worth = RAP" : "Not on Rolimons", "rx-value"));
  const vr = f.valueVsRap;
  tiles.push(tile("Value vs RAP", vr ? h("span", { class: tone(vr) }, pct(vr.pct)) : "—", vr ? signedShort(vr.abs) : "", "rx-vsrap",
    vr ? `Value ${robux(value!)} − RAP ${robux(rap)} = ${vr.abs >= 0 ? "" : "−"}${robux(Math.abs(vr.abs))}` : ""));
  const bw = f.bestVsWorth;
  tiles.push(tile(f.worthBasis === "rap" ? "Best price vs RAP" : "Best price vs value", bw ? h("span", { class: tone(bw && { ...bw, pct: -bw.pct }) }, pct(bw.pct)) : "—", // under the worth = a deal (green)
    best ? h("span", { title: robux(best) }, "Best R$ " + short(best)) : "No listing", "rx-best",
    bw && best ? `Best price ${robux(best)} vs ${f.worthBasis === "rap" ? "RAP" : "value"} ${robux(f.worthBasis === "rap" ? rap : value!)}` : ""));
  const dl = demandLabel(it?.demand ?? null);
  const bars = demandBars(it?.demand ?? null);
  tiles.push(tile("Demand", h("span", null, dl ?? "—", h("span", { class: "rx-meter", "aria-hidden": "true" }, [0, 1, 2, 3, 4].map((i) => h("i", { class: i < bars ? "rx-on" : "" })))), dl ? `${bars} of 5` : "Not rated", "rx-demand"));
  const tl = trendLabel(it?.trend ?? null);
  const tcls = it?.trend === 3 ? "rx-up" : it?.trend === 0 ? "rx-down" : "";
  tiles.push(tile("Trend", tl ? h("span", { class: tcls }, `${TREND_GLYPH[it!.trend!]} ${tl}`) : "—", tl ? "Rolimons" : "Not rated", "rx-trend"));

  const flags: HTMLElement[] = [];
  const flag = (text: string, cls: string, title: string) => flags.push(h("span", { class: "rx-flag " + cls, title }, text));
  if (it?.projected) flag("Projected", "rx-warnf", "Rolimons marks this item's RAP as projected: recent sales were pushed above its real worth. Trade on value, not RAP.");
  if (it?.hyped) flag("Hyped", "rx-warnf", "Rolimons marks this item as hyped: its price is driven by short-term attention.");
  if (it?.rare) flag("Rare", "rx-posf", "Rolimons marks this item as rare (few copies in circulation).");
  if (it) flag(it.version === 2 ? "Limited U" : "Limited", "", it.version === 2 ? "Limited Unique: every copy has a serial number" : "Limited");
  const [lead, link, tail] = creditParts(Date.now(), fetchedAt, stale);
  const credit = h("span", { class: "rx-credit" }, lead + link + tail); // plain text: the one link is "Rolimons ↗" in the heading (keeps the tab order short)
  return [h("div", { class: "rx-val", "data-rx": "value" }, tiles), h("div", { class: "rx-flags" }, flags, credit)];
}

// ── mount ────────────────────────────────────────────────────────────────────
export function mount(section: HTMLElement, ctx: ValueCtx): void {
  if (section.dataset.rxValue) return;
  section.dataset.rxValue = "1";
  injectStyle("rx-itemvalue", CSS);

  // chart into the slot item.ts left (keeps its readout line)
  const slot = section.querySelector<HTMLElement>(".rx-chart");
  const readout = section.querySelector<HTMLElement>(".rx-read") ?? h("div", { class: "rx-read" });
  const rows = mergeSeries(ctx.prices, ctx.volumes);
  const ch = rows.length ? chart(rows, readout) : null;
  if (slot && ch) { slot.replaceChildren(ch.el); slot.classList.add("rx-ready"); }

  // best price from the details item.ts already asked for; resellers only for a collectible id
  const details = ctx.details.catch(() => undefined);
  const best = details.then((d) => (d?.lowestResalePrice || d?.lowestPrice || null) as number | null);
  void details.then(async (d) => {
    const cid = (d as { collectibleItemId?: unknown } | undefined)?.collectibleItemId;
    if (!isCollectibleId(cid)) return;
    const r = resellerSummary(await rbx<unknown>(`https://apis.roblox.com/marketplace-sales/v1/item/${cid}/resellers?limit=100`, { ttl: 60_000, retry429: false }).catch(() => null));
    if (!r) return;
    const low = section.querySelector<HTMLElement>(".rx-low");
    if (!low || low.querySelector(".rx-resellers")) return;
    low.append(h("div", { class: "rx-sub rx-resellers", title: r.best ? `Cheapest of the listed copies: ${robux(r.best)}` : "" }, resellerText(r)));
  });

  if (!ctx.rolimons) return;
  const head = section.querySelector("h2");
  const idBtn = head?.querySelector(".rx-btn");
  if (head && !head.querySelector(".rx-rl"))
    head.insertBefore(h("a", { class: "rx-btn rx-rl", href: rolimonsItemLink(ctx.id), target: "_blank", rel: "noopener noreferrer", title: "Open this item on Rolimons (new tab)" }, "Rolimons ↗"), idBtn ?? null);
  const box = h("div", { class: "rx-vbox" }, h("div", { class: "rx-skel", role: "status" }, "Loading Rolimons value…"));
  if (head) head.after(box); else section.prepend(box);
  void Promise.all([getRolimons([ctx.id]), best, usdReady]).then(([rol, b]) => {
    if (!rol) { box.replaceChildren(h("div", { class: "rx-skel" }, "Rolimons value unavailable right now.")); return; }
    const it = rol.items.get(ctx.id);
    box.replaceChildren(...stripFor(it, ctx.rap, b, rol.fetchedAt, rol.stale, ctx.id));
    if (it?.value) ch?.setValue(it.value);
  });
}
