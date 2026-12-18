// Revenue analytics view, shared by the community Configure > Revenue page (content/groupConfig.ts) and /transactions
// (content/revenueUi.ts). Lives only in lazily imported modules. Read-only: every request is a GET through the shared cached client.
// What it shows: revenue per day or week (inline SVG bars), this period vs the one before, pending vs available, DevEx value,
// revenue by category (Roblox's own summary, exact), best sellers (from transaction records) and CSV downloads.
// Records load newest first, one page of 100 at a time, until the range (twice over, for the comparison) is covered or PAGE_CAP is hit.
import { h, injectStyle } from "./dom";
import { compact, day, full, robux, PERIODS, type Period } from "./creator";
import { devexText, type MoneyCfg } from "./creatorFinance";
import { normaliseAll, type RawTx, type Tx } from "./transactions";
import { DAY, buckets, bucketsCsv, compare, itemsCsv, linesCsv, loadFrom, niceMax, shares, topItems, type Grain, type Point } from "./revenue";

export type Page = { data?: RawTx[]; nextPageCursor?: string | null };
export type RevenueSource = {
  /** used in file names */
  label: string;
  /** transaction types the records part can show: [value, label]; the first is the default */
  types: [string, string][];
  /** one page of records, newest first; null = hidden for this role (401/403) */
  page(type: string, cursor: string): Promise<Page | null>;
  /** revenue by category for a period; null = hidden */
  summary(p: Period): Promise<{ lines: { key: string; label: string; value: number }[]; pending: number | null } | null>;
  /** Robux available now (community funds or the user's balance); null = unknown or hidden */
  available(): Promise<number | null>;
  availableLabel: string;
  money: MoneyCfg;
  /** a payout leaves a community: flip its sign there */
  flip?: string[];
};

export const PAGE_CAP = 20; // 2000 records at most per type and range
const RANGES: [string, string][] = [["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["365", "Last 365 days"]];

export const AN_CSS = `
.rx-an{font:13px/1.4 var(--rx-font);color:var(--rx-text)}
.rx-an *{box-sizing:border-box}
.rx-an [hidden]{display:none!important}
.rx-an .rx-an-bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s2);margin:0 0 var(--rx-s3)}
.rx-an .rx-an-bar .rx-an-sp{flex:1 1 auto}
.rx-an select{font:inherit;height:32px;padding:0 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:var(--rx-text-strong)}
.rx-an .rx-an-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:var(--rx-text-strong);font:600 13px/1 var(--rx-font);cursor:pointer;white-space:nowrap}
.rx-an .rx-an-btn:hover{background:var(--rx-hover)}
.rx-an .rx-an-btn:disabled{opacity:.5;cursor:default}
.rx-an .rx-an-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:var(--rx-s2);margin:0 0 var(--rx-s3)}
.rx-an .rx-an-tile{background:var(--rx-surface-1);border:1px solid var(--rx-line);border-radius:var(--rx-r2);padding:10px 12px;min-width:0}
.rx-an .rx-an-tile b{display:block;font-size:20px;line-height:1.25;font-weight:700;color:var(--rx-text-strong);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rx-an .rx-an-tile span{display:block;font-size:12px;color:var(--rx-text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rx-an .rx-an-tile i{display:block;font-style:normal;font-weight:600;font-size:12px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rx-an .rx-an-up{color:var(--rx-pos)}.rx-an .rx-an-down{color:var(--rx-neg)}
.rx-an .rx-an-chart{position:relative;border:1px solid var(--rx-line);border-radius:var(--rx-r2);background:var(--rx-surface-0);padding:12px 12px 6px;margin:0 0 var(--rx-s3)}
.rx-an .rx-an-chart svg{display:block;width:100%;height:auto;overflow:visible}
.rx-an .rx-an-chart text{fill:var(--rx-text-muted);font:11px var(--rx-font)}
.rx-an .rx-an-chart .rx-an-grid{stroke:var(--rx-line)}
.rx-an .rx-an-chart .rx-an-b{fill:var(--rx-text-strong);opacity:.78}
.rx-an .rx-an-chart .rx-an-p{fill:var(--rx-text-strong);opacity:.32}
.rx-an .rx-an-chart g.rx-an-on .rx-an-b{opacity:1}
.rx-an .rx-an-chart g.rx-an-on .rx-an-p{opacity:.5}
.rx-an .rx-an-chart .rx-an-hit{fill:transparent;cursor:default}
.rx-an .rx-an-tip{position:absolute;pointer-events:none;z-index:1;transform:translate(-50%,-100%);margin-top:-8px;background:var(--rx-surface-2);color:var(--rx-text-strong);border:1px solid var(--rx-line);border-radius:var(--rx-r1);box-shadow:var(--rx-shadow-1);padding:6px 8px;font-size:12px;white-space:nowrap}
.rx-an .rx-an-tip[hidden]{display:none}
.rx-an .rx-an-legend{display:flex;gap:16px;font-size:12px;color:var(--rx-text-muted);margin:4px 0 0}
.rx-an .rx-an-legend span::before{content:"";display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:-1px;background:var(--rx-text-strong);opacity:.78}
.rx-an .rx-an-legend span.rx-an-lp::before{opacity:.32}
.rx-an .rx-an-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:var(--rx-s4)}
.rx-an h4{margin:0;font-size:15px;font-weight:700;color:var(--rx-text-strong)}
.rx-an .rx-an-head{display:flex;align-items:center;gap:var(--rx-s2);margin:0 0 var(--rx-s2);min-height:32px}
.rx-an .rx-an-head h4{flex:1 1 auto}
.rx-an table{width:100%;border-collapse:collapse;font-size:13px}
.rx-an th{font-weight:600;color:var(--rx-text-muted);text-align:left;padding:6px 8px;border-bottom:1px solid var(--rx-line);white-space:nowrap}
.rx-an td{padding:6px 8px;border-bottom:1px solid var(--rx-line);vertical-align:middle}
.rx-an tr:last-child td{border-bottom:0}
.rx-an .rx-n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.rx-an .rx-an-name{max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-an .rx-an-sub{color:var(--rx-text-muted);font-size:12px}
.rx-an .rx-an-meter{display:block;height:6px;border-radius:3px;background:var(--rx-surface-3);margin-top:4px;overflow:hidden}
.rx-an .rx-an-meter i{display:block;height:100%;border-radius:3px;background:var(--rx-text-strong);opacity:.7}
.rx-an .rx-an-note{font-size:12px;color:var(--rx-text-muted);margin:0 0 var(--rx-s2)}
.rx-an .rx-an-msg{color:var(--rx-text-muted);padding:12px 0;text-align:center}
`;

const NS = "http://www.w3.org/2000/svg";
function svg(tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const k of kids) el.append(k);
  return el as SVGElement;
}
export function download(name: string, csv: string): void {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const a = h("a", { href: url, download: name, style: { display: "none" } });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "export";
const sel = (label: string, opts: [string, string][], v: string, on: (v: string) => void) => {
  const s = h("select", { "aria-label": label }, ...opts.map(([k, l]) => h("option", { value: k }, l)));
  s.value = v; s.addEventListener("change", () => on(s.value));
  return s;
};
const msg = (t: string) => h("div", { class: "rx-an-msg", role: "status" }, t);
const errText = (e: unknown) => (e instanceof Error && /429/.test(e.message) ? "Roblox is rate limiting this. Try again in a minute." : "Could not load this from Roblox.");
const pct = (x: number) => `${x > 0 ? "+" : ""}${Math.round(x * 1000) / 10}%`;

/** Bars per day/week. Revenue that is still pending sits on top of the settled part in a lighter tone. */
export function barChart(points: Point[], grain: Grain): HTMLElement {
  const W = 720, H = 170, L = 48, B = 22, T = 6;
  const max = niceMax(Math.max(0, ...points.map((p) => p.total)));
  const y = (v: number) => T + (H - T - B) * (1 - Math.max(0, v) / max);
  const slot = (W - L) / Math.max(1, points.length), bw = Math.max(2, Math.min(28, slot - 2));
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Revenue per ${grain}, ${points.length} ${grain}s, highest ${robux(max)}` });
  for (const v of [0, max / 2, max]) {
    root.append(svg("line", { class: "rx-an-grid", x1: L, x2: W, y1: y(v), y2: y(v), "stroke-width": 1 }),
      svg("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" }, compact(v)));
  }
  const tip = h("div", { class: "rx-an-tip", hidden: true });
  const box = h("div", { class: "rx-an-chart" });
  const fmt = (p: Point) => grain === "day" ? p.key : `Week of ${p.key}`;
  points.forEach((p, i) => {
    const x = L + slot * i + (slot - bw) / 2;
    const settled = Math.max(0, p.total - Math.max(0, p.pending)), pend = Math.max(0, Math.min(p.total, p.pending));
    const g = svg("g", { "data-key": p.key });
    if (settled > 0) g.append(svg("rect", { class: "rx-an-b", x, y: y(settled), width: bw, height: y(0) - y(settled), rx: Math.min(3, bw / 2) }));
    if (pend > 0) g.append(svg("rect", { class: "rx-an-p", x, y: y(settled + pend), width: bw, height: Math.max(0, y(settled) - y(settled + pend) - (settled > 0 ? 2 : 0)), rx: Math.min(3, bw / 2) }));
    const hit = svg("rect", { class: "rx-an-hit", x: L + slot * i, y: T, width: slot, height: H - T - B });
    const text = `${fmt(p)}: ${robux(p.total)} from ${full(p.count)} transaction${p.count === 1 ? "" : "s"}${pend > 0 ? `, ${robux(pend)} pending` : ""}`;
    hit.append(svg("title", {}, text));
    g.append(hit);
    g.addEventListener("mouseenter", () => {
      g.classList.add("rx-an-on");
      tip.textContent = text; tip.hidden = false;
      const r = box.getBoundingClientRect(), sv = root.getBoundingClientRect();
      tip.style.left = `${sv.left - r.left + ((L + slot * i + slot / 2) / W) * sv.width}px`;
      tip.style.top = `${sv.top - r.top + (y(p.total) / H) * sv.height}px`;
    });
    g.addEventListener("mouseleave", () => { g.classList.remove("rx-an-on"); tip.hidden = true; });
    root.append(g);
  });
  // x labels: first, middle, last (never crowded)
  const marks = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])].filter((i) => i >= 0 && points[i]);
  for (const i of marks) root.append(svg("text", { x: L + slot * i + slot / 2, y: H - 6, "text-anchor": i === 0 && points.length > 1 ? "start" : i === points.length - 1 && points.length > 1 ? "end" : "middle" }, points[i].key));
  const hasPending = points.some((p) => p.pending > 0);
  box.append(root, tip, hasPending ? h("div", { class: "rx-an-legend" }, h("span", null, "Settled"), h("span", { class: "rx-an-lp" }, "Pending")) : "");
  return box;
}

export function revenueView(src: RevenueSource): HTMLElement {
  injectStyle("roxtra-analytics", AN_CSS);
  let days = 30, grain: Grain = "day", type = src.types[0]?.[0] ?? "Sale", period: Period = "month";
  let rows: Tx[] = [], raw: RawTx[] = [], cursor: string | null = null, pages = 0, end = false, gen = 0, busy = false, stopped = false;
  const now = () => Date.now();

  const tiles = h("div", { class: "rx-an-tiles" });
  const chartBox = h("div");
  const note = h("p", { class: "rx-an-note" });
  const catBox = h("div", null, msg("Loading…"));
  const topBox = h("div");
  const stopBtn = h("button", { type: "button", class: "rx-an-btn", hidden: true, onclick: () => { stopped = true; } }, "Stop");
  const moreBtn = h("button", { type: "button", class: "rx-an-btn", hidden: true, onclick: () => void load(true) }, "Load older");
  let points: Point[] = [];
  const csvChart = h("button", { type: "button", class: "rx-an-btn", onclick: () => download(`roxtra-revenue-${slug(src.label)}-${grain}-${day(now())}.csv`, bucketsCsv(points, grain)) }, "Chart CSV");
  const csvItems = h("button", { type: "button", class: "rx-an-btn", onclick: () => download(`roxtra-top-sellers-${slug(src.label)}-${day(now())}.csv`, itemsCsv(topItems(inRange(), 500))) }, "Best sellers CSV");

  const inRange = () => { const from = now() - days * DAY; return rows.filter((t) => t.at >= from); };
  let available: number | null = null;

  async function paint() {
    const t = now();
    const from = t - days * DAY + 1;
    points = buckets(rows, { from, to: t, grain });
    const c = compare(rows, t, days, rows.length ? rows[rows.length - 1].at : null, end);
    const ch = c.change == null || !c.complete ? null : c.change;
    const dv = await devexText(Math.max(0, c.cur.total), src.money).catch(() => "");
    const tile = (label: string, value: string | Node, title = "", extra?: Node | null) => h("div", { class: "rx-an-tile", title: title || null }, h("b", null, value), h("span", null, label), extra ?? "");
    tiles.replaceChildren(
      tile(`Revenue, last ${days} days`, robux(c.cur.total), "Sum of the loaded records in this range",
        ch == null ? null : h("i", { class: ch >= 0 ? "rx-an-up" : "rx-an-down" }, `${pct(ch)} vs previous`)),
      tile("Previous period", c.complete ? robux(c.prev.total) : "-", c.complete ? `The ${days} days before` : "Older records not loaded"),
      tile("Transactions", full(c.cur.count), "", c.cur.count ? h("i", { class: "rx-an-sub" }, `avg ${robux(Math.round(c.cur.avg))}`) : null),
      tile("Pending in range", robux(Math.max(0, c.cur.pending)), "Part of this range's revenue that Roblox has not released yet"),
      tile(src.availableLabel, available == null ? "-" : robux(available)),
      ...(dv ? [tile("At DevEx rate", dv, "What this range's revenue would cash out for through the Developer Exchange (approximate)")] : []));
    chartBox.replaceChildren(rows.length || end ? barChart(points, grain) : msg("Loading records…"));
    const oldest = rows.length ? day(rows[rows.length - 1].at) : "";
    note.textContent = `${full(rows.length)} ${type} record${rows.length === 1 ? "" : "s"} loaded${oldest ? `, back to ${oldest}` : ""}.` +
      (end ? " That is everything Roblox has." : pages >= PAGE_CAP ? ` Stopped at ${PAGE_CAP * 100} records: older days may be missing.` : stopped ? " Stopped." : "");
    moreBtn.hidden = busy || end || !cursor;
    stopBtn.hidden = !busy;
    const top = topItems(inRange(), 10);
    topBox.replaceChildren(top.length ? h("table", null,
      h("tr", null, h("th", null, "Item"), h("th", { class: "rx-n" }, "Sales"), h("th", { class: "rx-n" }, "Robux")),
      ...top.map((i) => h("tr", null,
        h("td", null, h("div", { class: "rx-an-name", title: i.name }, i.name), h("div", { class: "rx-an-sub" }, i.type || "Item", ` · ${Math.round(i.share * 100)}%`),
          h("span", { class: "rx-an-meter", "aria-hidden": "true" }, h("i", { style: { width: `${Math.round((top[0].total ? i.total / top[0].total : 0) * 100)}%` } }))),
        h("td", { class: "rx-n" }, full(i.count)), h("td", { class: "rx-n" }, robux(i.total))))) : msg(busy ? "Loading…" : "No sales in this range."));
  }

  async function load(more = false) {
    if (busy) return;
    const my = ++gen;
    busy = true; stopped = false;
    if (!more) { rows = []; raw = []; cursor = null; pages = 0; end = false; }
    void paint();
    try {
      const want = loadFrom(now(), days);
      let firstPage = true;
      for (;;) {
        if (my !== gen || stopped) break;
        if (!firstPage && !more && rows.length && rows[rows.length - 1].at <= want) break;
        if (pages >= PAGE_CAP) break;
        const r = await src.page(type, cursor ?? "");
        if (my !== gen) return;
        if (r == null) { chartBox.replaceChildren(msg("Transactions are hidden for your role.")); topBox.replaceChildren(); busy = false; tiles.replaceChildren(); note.textContent = ""; return; }
        raw = raw.concat(r.data ?? []); pages++;
        rows = normaliseAll(raw);
        for (const t of rows) if (src.flip?.includes(t.type)) t.amount = -Math.abs(t.amount);
        const next = r.nextPageCursor || null;
        if (!next || next === cursor) { end = true; cursor = null; break; }
        cursor = next;
        firstPage = false;
        if (more) break; // "Load older" = one page per click
        void paint();
      }
    } catch (e) {
      if (my === gen) note.textContent = errText(e);
    } finally {
      if (my === gen) { busy = false; void paint(); }
    }
  }

  async function loadSummary() {
    catBox.replaceChildren(msg("Loading…"));
    try {
      const s = await src.summary(period);
      if (s == null) { catBox.replaceChildren(msg("Hidden for your role.")); return; }
      const lines = shares(s.lines);
      catBox.replaceChildren(lines.length ? h("table", null,
        h("tr", null, h("th", null, "Category"), h("th", { class: "rx-n" }, "Robux")),
        ...lines.map((l) => h("tr", null, h("td", null, l.label, h("span", { class: "rx-an-meter", "aria-hidden": "true" }, h("i", { style: { width: `${Math.round(l.share * 100)}%` } }))),
          h("td", { class: "rx-n" }, robux(l.value)))),
        s.pending != null ? h("tr", null, h("td", { class: "rx-an-sub" }, "Pending (not yet available)"), h("td", { class: "rx-n rx-an-sub" }, robux(s.pending))) : "") : msg("Nothing in this period."));
      const csvBtn = h("button", { type: "button", class: "rx-an-btn", onclick: () => download(`roxtra-revenue-categories-${slug(src.label)}-${period}-${day(now())}.csv`, linesCsv(lines)) }, "CSV");
      catHead.querySelector(".rx-an-btn")?.remove();
      if (lines.length) catHead.append(csvBtn);
    } catch (e) { catBox.replaceChildren(msg(errText(e))); }
  }

  const catHead = h("div", { class: "rx-an-head" }, h("h4", null, "By category"), sel("Category period", PERIODS, period, (v) => { period = v as Period; void loadSummary(); }));
  const root = h("div", { class: "rx-an" },
    h("div", { class: "rx-an-bar" },
      sel("Range", RANGES, String(days), (v) => { days = Number(v); void load(); }),
      sel("Bars", [["day", "Per day"], ["week", "Per week"]], grain, (v) => { grain = v as Grain; void paint(); }),
      src.types.length > 1 ? sel("Transaction type", src.types, type, (v) => { type = v; void load(); }) : "",
      h("span", { class: "rx-an-sp" }), stopBtn, moreBtn, csvChart, csvItems),
    tiles, chartBox, note,
    h("div", { class: "rx-an-cols" },
      h("section", { "aria-label": "Revenue by category" }, catHead, catBox),
      h("section", { "aria-label": "Best sellers" }, h("div", { class: "rx-an-head" }, h("h4", null, "Best sellers in range")), topBox)));

  void src.available().then((v) => { available = v; void paint(); }).catch(() => {});
  void load();
  void loadSummary();
  return root;
}
