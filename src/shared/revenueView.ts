// Revenue analytics view, shared by the community Configure > Revenue page (content/groupConfig.ts) and /transactions
// (content/revenueUi.ts). Lives only in lazily imported modules. Read-only: every request is a GET through the shared cached client.
// What it shows: revenue per day or week (inline SVG bars), this period vs the one before, pending vs available, DevEx value,
// revenue by category (Roblox's own summary, exact), best sellers (from transaction records) and CSV downloads.
// Records load newest first, one page of 100 at a time, until the range (twice over, for the comparison) is covered or PAGE_CAP is hit.
// Every page is drawn as it arrives; a 429 is waited out with a visible countdown; Stop halts; a failure shows its error and Retry.
import { h, injectStyle } from "./dom";
import { compact, day, full, robux, PERIODS, type Period } from "./creator";
import type { MoneyCfg } from "./creatorFinance";
import { devexRate } from "./creatorApi";
import { convert, formatMoney } from "./robuxconv";
import { firstTransaction, normalise, type RawTx, type Tx } from "./transactions";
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
  /** short name of `available` for the DevEx tile ("Funds", "Balance") */
  availableShort?: string;
  money: MoneyCfg;
  /** a payout leaves a community: flip its sign there */
  flip?: string[];
};

export const PAGE_CAP = 30; // 3,000 records per run; "Load older" continues one page per click
const PAGE_GAP = 120;       // ms between pages (busy communities have thousands of sales a month)
const RETRIES = 5;          // 429s waited out per page
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
.rx-an .rx-an-tile .rx-an-kind{font-weight:600;color:var(--rx-text)}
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
export function download(name: string, csv: string, type = "text/csv"): void {
  // BOM only for CSV (Excel needs it); JSON readers reject it.
  const url = URL.createObjectURL(new Blob([type === "text/csv" ? "\uFEFF" + csv : csv], { type: `${type};charset=utf-8` }));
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
const errText = (e: unknown) => {
  const st = (e as { status?: number } | null)?.status;
  return st === 429 ? "Roblox is rate limiting this. Try again in a minute." : st === 401 || st === 403 ? "Your role cannot see this." : st ? `Roblox returned an error (${st}).` : "Could not load this from Roblox.";
};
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
  // pages = pages loaded in total; capped = the last run hit PAGE_CAP; status = rate-limit countdown; failed = the last run's error
  let rows: Tx[] = [], seen = new Set<string | number>(), cursor: string | null = null, pages = 0, end = false, gen = 0, busy = false, stopped = false, capped = false;
  let status = "", failed = "", hiddenRole = false;
  let rate: number | null | undefined; // DevEx US$ per Robux; undefined until Roblox answered (null = use the fallback figure)
  const now = () => Date.now();

  const tiles = h("div", { class: "rx-an-tiles" });
  const chartBox = h("div");
  const note = h("p", { class: "rx-an-note", "aria-live": "polite" });
  const catBox = h("div", null, msg("Loading…"));
  const topBox = h("div");
  const stopBtn = h("button", { type: "button", class: "rx-an-btn", hidden: true, onclick: () => { stopped = true; paint(); } }, "Stop");
  const moreBtn = h("button", { type: "button", class: "rx-an-btn", hidden: true, onclick: () => void load(true) }, "Load older");
  let points: Point[] = [];
  const csvChart = h("button", { type: "button", class: "rx-an-btn", onclick: () => download(`roxtra-revenue-${slug(src.label)}-${grain}-${day(now())}.csv`, bucketsCsv(points, grain)) }, "Chart CSV");
  const csvItems = h("button", { type: "button", class: "rx-an-btn", onclick: () => download(`roxtra-top-sellers-${slug(src.label)}-${day(now())}.csv`, itemsCsv(topItems(inRange(), 500))) }, "Best sellers CSV");

  const inRange = () => { const from = now() - days * DAY; return rows.filter((t) => t.at >= from); };
  let available: number | null = null;
  const dvx = (n: number) => { const c = rate === undefined ? null : convert(Math.max(0, n), "devex", src.money.code, rate); return c ? formatMoney(c.value, c.code) : "-"; };

  // Synchronous: every call draws the current state (an older call can never land after a newer one).
  function paint() {
    if (hiddenRole) { chartBox.replaceChildren(msg("Transactions are hidden for your role.")); topBox.replaceChildren(); tiles.replaceChildren(); note.textContent = ""; stopBtn.hidden = moreBtn.hidden = true; return; }
    const t = now();
    const from = t - days * DAY + 1;
    const loaded = pages > 0 || end; // nothing is claimed (R$ 0, $0.00) before the first page answered
    points = buckets(rows, { from, to: t, grain });
    const c = compare(rows, t, days, rows.length ? rows[rows.length - 1].at : null, end);
    const ch = c.change == null || !c.complete ? null : c.change;
    const tile = (label: string, value: string | Node, title = "", extra?: Node | null, kind?: string) =>
      h("div", { class: "rx-an-tile", title: title || null }, kind ? h("span", { class: "rx-an-kind" }, kind) : "", h("b", null, value), h("span", null, label), extra ?? "");
    // still waiting for this range (first page, a 429 retry, or nothing in range yet while pages load): "…", never a made-up R$ 0
    const waiting = busy && (!!status || pages === 0 || c.cur.count === 0);
    const v = (s: string) => (waiting ? "…" : loaded ? s : "-");
    // the headline counts the chosen transaction type only (Roblox's Summary next to it counts every category): say which
    const kind = `${src.types.find(([k]) => k === type)?.[1] ?? type}:`;
    tiles.replaceChildren(
      tile(`Revenue, last ${days} days`, v(robux(c.cur.total)), `${kind} ${busy ? "sum of the records loaded so far" : "sum of the loaded records in this range"}`,
        ch == null || busy ? null : h("i", { class: ch >= 0 ? "rx-an-up" : "rx-an-down" }, `${pct(ch)} vs previous`), kind),
      tile("Previous period", c.complete && loaded && !waiting ? robux(c.prev.total) : v("-"), c.complete ? `The ${days} days before` : "Older records not loaded"),
      tile("Transactions", v(full(c.cur.count)), "", c.cur.count ? h("i", { class: "rx-an-sub" }, `avg ${robux(Math.round(c.cur.avg))}`) : null),
      tile("Pending in range", v(robux(Math.max(0, c.cur.pending))), "Part of this range's revenue that Roblox has not released yet"),
      tile(src.availableLabel, available == null ? "-" : robux(available)),
      tile("At DevEx rate", v(dvx(c.cur.total)), "What this range's revenue (and the Robux available) would cash out for through the Developer Exchange (approximate)",
        available != null && rate !== undefined ? h("i", { class: "rx-an-sub" }, `${src.availableShort ?? src.availableLabel}: ${dvx(available)}`) : null));
    if (rows.length || end) {
      if (!chartBox.firstElementChild?.classList.contains("rx-an-chart") || chartBox.dataset.v !== `${rows.length}|${grain}|${days}|${end}`) chartBox.replaceChildren(barChart(points, grain));
      chartBox.dataset.v = `${rows.length}|${grain}|${days}|${end}`;
    } else {
      delete chartBox.dataset.v;
      chartBox.replaceChildren(failed && !busy
        ? h("div", { class: "rx-an-msg", role: "status" }, failed, " ", h("button", { type: "button", class: "rx-an-btn", onclick: () => void load() }, "Retry"))
        : msg(status || "Loading records…"));
    }
    const oldest = rows.length ? day(rows[rows.length - 1].at) : "";
    note.textContent = `${full(rows.length)} ${type} record${rows.length === 1 ? "" : "s"} loaded${oldest ? `, back to ${oldest}` : ""}.` +
      (status ? ` ${status}` : busy ? " Still loading…" : failed ? ` ${failed}` : end ? " That is everything Roblox has." : capped ? ` Paused after ${full(PAGE_CAP * 100)} records: older days may be missing (Load older continues).` : stopped ? " Stopped." : "");
    if (failed && !busy && (rows.length || end) && !note.querySelector("button")) note.append(" ", h("button", { type: "button", class: "rx-an-btn", onclick: () => void load(false, rows.length > 0 && !!cursor) }, "Retry"));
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

  /** One page; a 429 waits (Retry-After, else 2, 4, 8… s, at most 60 s) with a visible countdown, up to RETRIES times.
   *  undefined = this run was replaced or stopped while waiting. */
  async function fetchPage(my: number): Promise<Page | null | undefined> {
    for (let attempt = 0; ; attempt++) {
      try { return await src.page(type, cursor ?? ""); }
      catch (e) {
        const x = e as { status?: number; retryAfter?: number };
        if (x?.status !== 429 || attempt >= RETRIES || my !== gen || stopped) throw e;
        let wait = Math.ceil(Math.min(60, Math.max(1, x.retryAfter && x.retryAfter > 0 ? x.retryAfter : 2 * 2 ** attempt)));
        for (; wait > 0; wait--) {
          if (my !== gen || stopped) return undefined;
          status = `Roblox is rate limiting, retrying in ${wait}s…`; paint();
          await sleep(1000);
        }
        status = "";
        if (my !== gen || stopped) return undefined;
      }
    }
  }

  /** more = "Load older" (one page); resume = carry on from the cursor after a failure; neither = start over (range or type changed). */
  async function load(more = false, resume = false) {
    if (busy && (more || resume)) return;
    const my = ++gen; // a new range or type replaces a running load
    busy = true; stopped = false; failed = ""; status = ""; capped = false; hiddenRole = false;
    if (!more && !resume) { rows = []; seen = new Set(); cursor = null; pages = 0; end = false; }
    paint();
    try {
      const want = loadFrom(now(), days);
      for (let run = 0; ; run++) {
        if (my !== gen || stopped) break;
        if (run && !more && rows.length && rows[rows.length - 1].at <= want) break;
        if (run >= (more ? 1 : PAGE_CAP)) { capped = !more; break; } // "Load older" = one page per click
        if (run) await sleep(PAGE_GAP); // polite pace for big communities
        const r = await fetchPage(my);
        if (my !== gen) return;
        if (r === undefined) break; // stopped while waiting out a rate limit
        if (r == null) { hiddenRole = true; break; }
        const add: Tx[] = [];
        for (const x of r.data ?? []) {
          const t = normalise(x);
          if (!t || !firstTransaction(x, seen)) continue;
          if (src.flip?.includes(t.type)) t.amount = -Math.abs(t.amount);
          add.push(t);
        }
        rows = rows.concat(add).sort((a, b) => b.at - a.at);
        pages++;
        if (pages === 1 && rate === undefined) void devexRate().then((v) => { rate = v; paint(); }, () => { rate = null; paint(); });
        const next = r.nextPageCursor || null;
        if (!next || next === cursor) { end = true; cursor = null; break; }
        cursor = next;
        paint(); // draw every page as it comes
      }
    } catch (e) {
      if (my === gen) failed = errText(e);
    } finally {
      if (my === gen) { busy = false; status = ""; paint(); }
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
      sel("Bars", [["day", "Per day"], ["week", "Per week"]], grain, (v) => { grain = v as Grain; paint(); }),
      src.types.length > 1 ? sel("Transaction type", src.types, type, (v) => { type = v; void load(); }) : "",
      h("span", { class: "rx-an-sp" }), stopBtn, moreBtn, csvChart, csvItems),
    tiles, chartBox, note,
    h("div", { class: "rx-an-cols" },
      h("section", { "aria-label": "Revenue by category" }, catHead, catBox),
      h("section", { "aria-label": "Best sellers" }, h("div", { class: "rx-an-head" }, h("h4", null, "Best sellers in range")), topBox)));

  void src.available().then((v) => { available = v; paint(); }).catch(() => {});
  void load();
  void loadSummary();
  return root;
}
