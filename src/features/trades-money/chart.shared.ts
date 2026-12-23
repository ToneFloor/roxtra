// The one chart of ROXTRA: bars, lines and an optional strip of small bars below, on the kit's tokens. Point at it or use the arrow keys to
// read a day. The page draws only what is given; an unknown value (null) is a gap, never a zero.
import { h } from "../../core";
import { number } from "../../core/format";
import { EASE, enter, MS, run, uid, use } from "../../ui";

export type Series = { label: string; /** A token: "var(--rx-pos)". */ color: string; values: readonly (number | null)[]; dash?: boolean };
export type ChartData = {
  /** One per point, oldest first: the words under the chart. */
  keys: readonly string[];
  /** The heading of the readout. */
  title(i: number): string;
  bars?: readonly Series[]; /** On top of each other instead of side by side. */ stacked?: boolean;
  lines?: readonly Series[]; strip?: Series;
  /** The scale. Default: from 0 to a round number above the highest bar. */
  lo?: number; hi?: number;
  /** The exact number, in the readout. */
  format(n: number): string;
  /** One more line in the readout. */
  note?(i: number): string;
};
export type Chart = { readonly el: HTMLElement; set(d: ChartData): void };

const CSS = `
.t-ch{--l:48px}.t-ch .t-lg{display:flex;flex-wrap:wrap;gap:4px 16px;margin-bottom:8px;font-size:12px;color:var(--rx-text-muted)}.t-ch .t-lg:empty{display:none}
.t-ch .t-lg span,.t-ch .t-tip div>span:first-child{display:inline-flex;align-items:center;gap:6px}
.t-ch i.t-k{flex:none;width:10px;height:10px;border-radius:3px;background:var(--c)}.t-ch i.t-k.t-ln{height:0;width:14px;border-radius:0;border-top:2px solid var(--c);background:none}.t-ch i.t-k.t-da{border-top-style:dashed}
.t-ch .t-pl{position:relative;margin-inline-start:var(--l);border-radius:var(--rx-r1);cursor:crosshair;touch-action:pan-y}.t-ch .t-pl:focus-visible{outline:2px solid var(--rx-focus);outline-offset:4px}
.t-ch .t-la,.t-ch .t-la svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}.t-ch .t-ba{transform-origin:0 100%}.t-ch .t-la{pointer-events:none}
.t-ch .t-gr{position:absolute;inset-inline:0;height:1px;background:var(--rx-line)}.t-ch .t-gr>span{position:absolute;inset-inline-end:calc(100% + 8px);top:-8px;font-size:11px;line-height:16px;color:var(--rx-text-muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.t-ch .t-xx{display:flex;justify-content:space-between;margin:6px 0 0 var(--l);font-size:11px;line-height:16px;color:var(--rx-text-muted)}
.t-ch .t-cr{position:absolute;inset-block:0;width:1px;background:var(--rx-line-strong)}.t-ch .t-dt{position:absolute;width:8px;height:8px;margin:-4px;border-radius:50%;background:var(--c);box-shadow:0 0 0 2px var(--rx-surface-1)}
.t-ch .t-tip{position:absolute;top:0;z-index:1;min-width:160px;padding:8px 12px;border-radius:var(--rx-r2);background:var(--rx-surface-2);box-shadow:var(--rx-shadow-2);color:var(--rx-text);font-size:12px;line-height:18px;pointer-events:none}
.t-ch .t-tip div{display:flex;justify-content:space-between;gap:16px;white-space:nowrap}.t-ch .t-tip b{color:var(--rx-text-strong);font-variant-numeric:tabular-nums}`;
const NS = "http://www.w3.org/2000/svg", W = 1000;
const svg = (tag: string, a: Record<string, string | number>): SVGElement => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };
/** Three digits, not two as elsewhere: the lines of a scale lie close together (1.23K, 1.26K), and half of 2.5K is 1.25K. */
let scale: Intl.NumberFormat | undefined;
const onScale = (n: number): string => (scale ??= new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3, roundingMode: "trunc" } as Intl.NumberFormatOptions)).format(n);
/** The first of 1, 2, 2.5, 5 or 10 times a power of ten that is not below `v`. */
export function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5].find((m) => m * p >= v) ?? 10) * p;
}

/** `height`: of the plot in px, with the strip. `label`: what it shows, read out. */
export function chart(o: { label: string; height: number }): Chart {
  use(CSS);
  const H = o.height, id = uid(), legend = h("div", { class: "t-lg" }), grid = h("div"), bars = h("div", { class: "t-la t-ba" }), lines = h("div", { class: "t-la" }), cross = h("div", { hidden: true }), tip = h("div", { class: "t-tip", hidden: true, id }), under = h("div", { class: "t-xx" });
  const plot = h("div", { class: "t-pl", tabindex: 0, role: "slider", "aria-label": o.label, "aria-valuemin": 0, style: `height:${H}px` }, grid, bars, lines, cross, tip), el = h("div", { class: "t-ch" }, legend, plot, under);
  let d: ChartData | null = null, at = -1, shape = "", x = (_i: number) => 0, y = (_v: number) => 0;
  const key = (s: Series, line: boolean) => h("i", { class: `t-k${line ? " t-ln" : ""}${s.dash ? " t-da" : ""}`, style: `--c:${s.color}` });

  function show(i: number): void {
    if (!d?.keys.length) return;
    at = Math.max(0, Math.min(d.keys.length - 1, i));
    const all = [...(d.lines ?? []).map((s) => [s, true] as const), ...[...d.bars ?? [], ...(d.strip ? [d.strip] : [])].map((s) => [s, false] as const)], left = (x(at) / W) * 100;
    const dots = (d.lines ?? []).filter((s) => !s.dash).flatMap((s) => { const v = s.values[at]; return v === null || v === undefined ? [] : [h("div", { class: "t-dt", style: `--c:${s.color};left:${left}%;top:${y(v)}px` })]; });
    cross.replaceChildren(h("div", { class: "t-cr", style: `left:${left}%` }), ...dots); cross.hidden = false;
    const text = (s: Series) => { const v = s.values[at]; return v === null || v === undefined ? "none" : s === d!.strip ? number(v) : d!.format(v); };
    tip.replaceChildren(h("b", null, d.title(at)), ...all.map(([s, line]) => h("div", null, h("span", null, key(s, line), s.label), h("b", null, text(s)))), ...(d.note?.(at) ? [h("span", { style: "color:var(--rx-text-muted)" }, d.note(at))] : []));
    tip.hidden = false;
    tip.style.left = left > 50 ? "" : `calc(${left}% + 12px)`; tip.style.right = left > 50 ? `calc(${100 - left}% + 12px)` : "";
    plot.setAttribute("aria-valuenow", String(at));
    plot.setAttribute("aria-valuetext", [d.title(at), ...all.map(([s]) => `${s.label} ${text(s)}`), d.note?.(at)].filter(Boolean).join(", "));
  }
  const hide = () => { cross.hidden = tip.hidden = true; };
  plot.addEventListener("pointermove", (e) => { const r = plot.getBoundingClientRect(), n = d?.keys.length ?? 0; if (r.width && n) show(d!.lines?.length ? Math.round(((e.clientX - r.left) / r.width) * (n - 1)) : Math.floor(((e.clientX - r.left) / r.width) * n)); });
  plot.addEventListener("pointerleave", () => { if (!plot.matches(":focus-visible")) hide(); });
  plot.addEventListener("focus", () => { if (plot.matches(":focus-visible")) show(at < 0 ? (d?.keys.length ?? 1) - 1 : at); });
  plot.addEventListener("blur", hide);
  plot.addEventListener("keydown", (e) => {
    const to = ({ Home: 0, End: (d?.keys.length ?? 1) - 1, ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, PageDown: at - 7, PageUp: at + 7 } as Record<string, number>)[e.key];
    if (to !== undefined) { e.preventDefault(); show(to); }
  });

  function set(next: ChartData): void {
    d = next;
    const n = d.keys.length, B = d.bars ?? [], L = d.lines ?? [], low = d.strip ? H - 40 : H, sum = (i: number) => (d!.stacked ? B.reduce((t, s) => t + Math.max(0, s.values[i] ?? 0), 0) : Math.max(0, ...B.map((s) => s.values[i] ?? 0)));
    const lo = d.lo ?? 0, hi = Math.max(lo + 1e-9, d.hi ?? niceMax(Math.max(0, ...d.keys.map((_, i) => sum(i)), ...L.flatMap((s) => s.values.map((v) => v ?? 0))))), slot = W / Math.max(1, n);
    x = L.length ? (i) => (n < 2 ? W / 2 : (i / (n - 1)) * W) : (i) => slot * (i + 0.5);
    y = (v) => low - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (low - 6);
    const many = [...L.map((s) => [s, true] as const), ...[...B, ...(d.strip ? [d.strip] : [])].map((s) => [s, false] as const)];
    legend.replaceChildren(...(many.length > 1 ? many.map(([s, line]) => h("span", null, key(s, line), s.label)) : []));
    grid.replaceChildren(...[0, 0.5, 1].map((f) => { const v = lo + (hi - lo) * f; return h("div", { class: "t-gr", style: `top:${y(v)}px` }, h("span", null, onScale(v))); }));
    const box = () => svg("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true" }), b = box(), l = box();
    const drawn = new Map<Series, string>(); // one shape per series: a rect per day is hundreds of elements
    const rect = (s: Series, left: number, width: number, top: number, height: number) => { if (height > 0) drawn.set(s, `${drawn.get(s) ?? ""}M${left.toFixed(2)} ${top.toFixed(2)}h${width.toFixed(2)}v${height.toFixed(2)}h-${width.toFixed(2)}z`); };
    const wide = Math.max(1.5, Math.min(slot * 0.76, 40));
    for (let i = 0; i < n; i++) {
      let top = low;
      B.forEach((s, j) => {
        const v = Math.max(0, s.values[i] ?? 0), tall = low - y(v), w = d!.stacked ? wide : wide / B.length;
        if (d!.stacked) { rect(s, x(i) - wide / 2, w, top - tall, Math.max(0, tall - (top < low ? 2 : 0))); top -= tall; } else rect(s, x(i) - wide / 2 + w * j, w * 0.94, low - tall, tall);
      });
    }
    if (d.strip) { const most = Math.max(1, ...d.strip.values.map((v) => v ?? 0)), w = Math.max(1, Math.min(14, (W / Math.max(1, n)) * 0.7)); d.strip.values.forEach((v, i) => rect(d!.strip!, x(i) - w / 2, w, H - ((v ?? 0) / most) * 28, v ? Math.max(1.5, (v / most) * 28) : 0)); }
    for (const [s, path] of drawn) b.append(svg("path", { d: path, style: `fill:${s.color}` }));
    for (const s of L) {
      let path = "", pen = false;
      s.values.forEach((v, i) => { if (v === null) { pen = false; return; } path += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; });
      l.append(svg("path", { d: path, fill: "none", style: `stroke:${s.color}`, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round", "vector-effect": "non-scaling-stroke", ...(s.dash ? { "stroke-dasharray": "6 4" } : {}) }));
    }
    bars.replaceChildren(b); lines.replaceChildren(l);
    // three words at most under it: first, middle, last
    under.replaceChildren(...[...new Set(n > 2 ? [0, (n - 1) >> 1, n - 1] : n ? [0, n - 1] : [])].map((i) => h("span", null, d!.keys[i])));
    plot.setAttribute("aria-valuemax", String(Math.max(0, n - 1)));
    const now = `${n}|${d.keys[0]}|${hi}`;
    if (now !== shape) { // another range: the bars grow from the base. A new page of the same range just appears
      shape = now;
      if (B.length || d.strip) void run([{ el: bars, from: { sy: 0 }, ms: MS.long, ease: EASE.enter }]);
      if (L.length) void enter(lines, { from: "fade" });
    }
    if (!tip.hidden) show(at); else at = -1;
  }
  return { el, set };
}
