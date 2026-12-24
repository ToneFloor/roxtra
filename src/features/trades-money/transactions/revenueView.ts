// Revenue: one number for the range against the one before, a chart, then categories and best sellers. Read only.
// Records load newest first, a page of 100 at a time, until twice the range is there (for the comparison) or 3,000 were read. Each page is
// drawn as it comes. A rate limit is waited out in view; Stop ends it. Nothing is called R$ 0 before Roblox answered.
import { h, type Ctx } from "../../../core";
import { date, many, number, robux } from "../../../core/format";
import { sleep } from "../../../core/net";
import { button, enter, mask, mount, tip } from "../../../ui";
import { emptyState, failed, rollingNumber, segments, skeleton, swap, tabs } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { chart } from "../chart.shared";
import { dayKey, download } from "../money/csv";
import { convert, formatMoney } from "../money/fiat";
import { percent } from "../money/format";
import { ApiError, isAbort, statusOf } from "../net";
import { devexRate, type Period, type RevenueSource } from "../public";
import { firstTransaction, normalise, type Tx } from "./parse";
import { isRobux } from "./records";
import { buckets, bucketsCsv, compare, DAY, itemsCsv, linesCsv, loadFrom, shares, topItems, type Grain } from "./revenue";

const PAGE_CAP = 30, PAGE_GAP = 120, RETRIES = 5;
const CSS = `
.bar{display:flex;flex-wrap:wrap;gap:12px;align-items:end;margin:8px 0 24px}.bar>:last-child{margin-inline-start:auto}
.big{font-size:28px;line-height:34px;font-weight:700;color:var(--rx-text-strong)}.up{color:var(--rx-pos)}.down{color:var(--rx-neg)}
.facts{display:flex;flex-wrap:wrap;gap:4px 24px;margin:4px 0 24px}.says{display:flex;flex-wrap:wrap;gap:8px;align-items:center;min-height:32px;margin:12px 0 24px}
.line{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 16px;padding:10px 0;border-top:1px solid var(--rx-line)}.line .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mt{grid-column:1/-1;height:4px;border-radius:2px;background:var(--rx-surface-3);overflow:hidden}.mt>i{display:block;height:100%;border-radius:2px;background:var(--rx-emph)}
.tools{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}`;
const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "export";
const why = (e: unknown) => { const s = statusOf(e); return s === 429 ? "Roblox is limiting requests. Try again in a minute." : s === 401 || s === 403 ? "Your role can't see this." : "Couldn't load this from Roblox."; };
/** 401 and 403 mean "hidden for this role", as null does. */
const orHidden = <T>(p: Promise<T | null>): Promise<T | null> => p.catch((e: unknown) => { if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null; throw e; });
/** What the records add up to. The balance beside it is another private part. */
const count = (t: string) => mask(h("span", null, t), "amounts");

export function drawRevenue(ctx: Ctx, host: HTMLElement, src: RevenueSource, signal: AbortSignal): void {
  const root = mount(host, { signal, css: CSS }), life = { signal };
  let days = 30, grain: Grain = "day", type = src.types[0]?.[0] ?? "Sale", rows: Tx[] = [], other = 0, seen = new Set<string | number>(), cursor: string | null = null, pages = 0, end = false, hidden = false, capped = false, stopped = false, error = "", bad: unknown, wait = "", since = 0;
  let run: AbortController | null = null, funds: number | null = null, rate: number | null | undefined;
  const inRange = () => { const from = Date.now() - days * DAY; return rows.filter((t) => t.at > from); };
  const points = () => { const to = Date.now(); return buckets(rows, { from: to - days * DAY + 1, to, grain }); };
  const money = (n: number) => { const c = rate === undefined ? null : convert(Math.max(0, n), "devex", src.currency, rate); return c && formatMoney(c.value, c.code); };

  const kindName = h("div", { class: "muted" }), total = rollingNumber(0, robux), dash = h("span", null, "…"), change = h("span"), facts = h("div", { class: "facts muted num" }), says = h("span", { class: "small muted", role: "status" }), plot = chart({ label: "Revenue", height: 180 }), plotBox = h("div", null, skeleton("box", { height: 180 }));
  const stop = button({ label: "Stop", size: "s", onPress: () => { stopped = true; run?.abort(); } }), older = button({ label: "Load more", size: "s", onPress: () => load(end ? "new" : error ? "resume" : "more") });
  const best = h("div"), cats = h("div");
  let drew = false, waits = false;

  const reading = () => !!run && !run.signal.aborted;
  /** The line below the chart. */
  function tell(): void {
    const last = rows.at(-1);
    says.replaceChildren(...wait ? [wait] : [pages ? count(`${many(rows.length, "record")} loaded${last ? `, back to ${date(last.at)}` : ""}.`) : "", reading() ? "Reading more…" : error && pages ? error : end ? "That is everything Roblox has." : stopped ? "Stopped." : capped ? `Paused after ${number(PAGE_CAP * 100)}, so older days may be missing.` : "", other ? count(`${number(other)} in another currency ${other === 1 ? "is" : "are"} not counted.`) : ""].flatMap((x) => (x ? [x, " "] : [])));
  }
  function paint(): void {
    const busy = reading(), now = Date.now(), c = compare(rows, now, days, rows.at(-1)?.at ?? null, end), known = pages > 0 && !(busy && !c.cur.count);
    kindName.textContent = src.types.find(([v]) => v === type)?.[1] ?? type;
    dash.hidden = known; total.el.hidden = !known; total.set({ value: c.cur.total });
    dash.textContent = hidden ? "Hidden" : error && !pages ? "?" : "…";
    const ch = c.complete && !busy && known ? c.change : null;
    change.className = ch === null ? "muted" : ch >= 0 ? "up" : "down";
    change.textContent = !known ? "" : ch !== null ? `${percent(ch * 100)} against ${robux(c.prev.total)} in the ${days} days before` : c.complete || busy ? "" : "Older records are needed to compare";
    const at = money(c.cur.total), bank = funds === null ? null : money(funds);
    facts.replaceChildren(...[known && many(c.cur.count, "transaction"), known && c.cur.count > 0 && `${robux(c.cur.avg)} each`, known && c.cur.pending > 0 && `${robux(c.cur.pending)} still pending`, known && at && `${at} at the DevEx rate`].filter(Boolean).map((t) => count(t as string)), ...(funds === null ? [] : [mask(h("span", null, `${src.availableShort ?? src.availableLabel}: ${robux(funds)}${bank ? ` (${bank})` : ""}`), "robux")]));
    if (hidden) { plotBox.replaceChildren(emptyState({ title: "Hidden for your role", text: "Roblox does not show these transactions to you." })); best.replaceChildren(); waits = false; says.textContent = ""; stop.el.hidden = older.el.hidden = true; return; }
    if (pages) {
      const p = points(), settled = p.map((x) => Math.max(0, Math.abs(x.total) - Math.abs(x.pending))), pending = p.map((x) => Math.abs(x.pending));
      plot.set({ keys: p.map((x) => x.key), title: (i) => `${grain === "day" ? "" : "Week of "}${date(`${p[i]!.key}T00:00`)}`, format: robux, stacked: true, note: (i) => many(p[i]!.count, "transaction"),
        bars: [{ label: pending.some((v) => v) ? "Arrived" : "Revenue", color: "var(--rx-emph)", values: settled }, ...(pending.some((v) => v) ? [{ label: "Pending", color: "var(--rx-text-muted)", values: pending }] : [])] });
      if (!drew) { drew = true; void swap(plotBox, mask(plot.el, "amounts")); }
    } else if (error && !busy) { drew = false; plotBox.replaceChildren(failed(error, bad, () => void load("resume"))); } else if (drew) { drew = false; plotBox.replaceChildren(skeleton("box", { height: 180 })); }
    tell();
    stop.el.hidden = !busy; older.el.hidden = busy || (end && !error) || (!pages && !!error); older.set({ label: error ? "Try again" : "Load more" });
    const top = topItems(inRange(), 10), most = top[0] ? Math.abs(top[0].total) : 0;
    const first = busy && !top.length;
    if (first && waits) return;
    waits = first;
    best.replaceChildren(...first ? [skeleton("text", { count: 3 })] : top.length ? top.map((i) => h("div", { class: "line" }, h("div", { class: "nm" }, tip(h("b", null, i.name), "amounts", i.name), h("span", { class: "small muted" }, `  ${i.type || "Item"}, ${number(i.count)} sold`)), h("b", { class: "num" }, robux(i.total)), h("div", { class: "mt" }, h("i", { style: `width:${most ? (Math.abs(i.total) / most) * 100 : 0}%` })))) : [h("p", { class: "muted" }, pages ? "No sales in this range." : "")]);
  }

  /** One page. A 429 is waited out with a countdown. */
  async function page(life: AbortSignal) {
    for (let n = 0; ; n++) {
      if (!host.checkVisibility()) await new Promise<void>((go) => { const off = ctx.near(host, go); life.addEventListener("abort", () => { off(); go(); }, { once: true }); }); // hidden: nobody waits for the rest. It goes on when it is shown again
      try { return await orHidden(src.page(type, cursor ?? "", life)); } catch (e) {
        if (life.aborted || !(e instanceof ApiError) || e.status !== 429 || n >= RETRIES) throw e;
        for (let s = Math.ceil(Math.min(60, Math.max(1, e.retryAfter ?? 2 * 2 ** n))); s > 0; s--) { wait = `Roblox is limiting requests. Going on in ${s} s…`; tell(); await sleep({ signal: life }, 1000); }
        wait = "";
      }
    }
  }
  /** new: from the newest on. range: as far back as this range needs. more: one older page. resume: go on after a failure. */
  async function load(how: "new" | "range" | "more" | "resume"): Promise<void> {
    run?.abort();
    const mine = run = new AbortController(), off = () => mine.abort();
    signal.addEventListener("abort", off, { once: true });
    error = wait = ""; capped = hidden = stopped = false;
    if (how === "new") { rows = []; seen = new Set(); cursor = null; pages = other = 0; end = false; since = Date.now(); }
    paint();
    try {
      const want = loadFrom(Date.now(), days), most = how === "more" ? 1 : how === "range" ? PAGE_CAP - pages : PAGE_CAP;
      for (let n = 0; ; n++) {
        const last = rows.at(-1);
        if ((n || how === "range") && how !== "more" && (end || last && last.at <= want)) break;
        if (n >= most) { capped = how !== "more"; break; }
        if (n) await sleep({ signal: mine.signal }, PAGE_GAP);
        const p = await page(mine.signal);
        if (mine !== run || mine.signal.aborted) return;
        if (!p) { hidden = true; break; }
        if (!Array.isArray(p.data)) throw new Error("No list");
        for (const x of p.data) {
          const t = normalise(x);
          if (!t || !firstTransaction(x, seen)) continue;
          if (!isRobux(t)) { other++; continue; }
          if (src.flip?.includes(t.type)) t.amount = -Math.abs(t.amount);
          rows.push(t);
        }
        rows.sort((a, b) => b.at - a.at);
        pages++;
        if (!p.nextPageCursor || p.nextPageCursor === cursor) { end = true; cursor = null; break; }
        cursor = p.nextPageCursor;
        paint();
      }
    } catch (e) { if (mine === run && !isAbort(e)) { error = why(e); bad = e; } } finally {
      signal.removeEventListener("abort", off);
      if (mine === run && !signal.aborted) { run = null; wait = ""; paint(); }
    }
  }

  // ── categories: Roblox's own sums ──
  let period: Period = "Month", asked = 0;
  async function categories(): Promise<void> {
    const mine = ++asked;
    cats.replaceChildren(skeleton("text", { count: 5 }));
    let next: HTMLElement;
    try {
      const s = await orHidden(src.summary(period, signal));
      const lines = s && shares(s.lines);
      next = !lines ? emptyState({ title: "Hidden for your role" }) : !lines.length ? emptyState({ title: "Nothing in this period", text: "Pick a longer one." }) : h("div", null,
        lines.map((l) => h("div", { class: "line" }, l.label, h("b", { class: "num" }, robux(l.value)), h("div", { class: "mt" }, h("i", { style: `width:${l.share * 100}%` })))), s.pending !== null ? h("div", { class: "line muted" }, "Pending, not available yet", h("span", { class: "num" }, robux(s.pending))) : null,
        h("div", { style: "margin-top:12px" }, button({ label: "Download CSV", size: "s", onPress: () => download(`roxtra-revenue-categories-${slug(src.label)}-${period.toLowerCase()}-${dayKey(Date.now())}.csv`, linesCsv(lines)) }).el));
    } catch (e) { if (isAbort(e)) return; next = failed(why(e), e, () => void categories()); }
    if (mine === asked && !signal.aborted) void swap(cats, next);
  }
  const bottom = tabs({ label: "Details", value: "best", tabs: [{ value: "best", label: "Best sellers" }, { value: "cats", label: "Categories" }], panel: (t) => {
    if (t === "best") return h("div", null, h("div", { class: "tools" }, h("span", { class: "small muted" }, "In the chosen range"), button({ label: "Download CSV", size: "s", onPress: () => download(`roxtra-top-sellers-${slug(src.label)}-${dayKey(Date.now())}.csv`, itemsCsv(topItems(inRange(), 500))) }).el), best);
    if (!asked) void categories();
    return h("div", null, h("div", { class: "tools" }, segments<Period>({ label: "Period", size: "s", value: period, choices: [{ value: "Day", label: "Day" }, { value: "Week", label: "Week" }, { value: "Month", label: "Month" }, { value: "Year", label: "Year" }], onChange: (v) => { period = v; void categories(); } }).el), cats);
  } });

  root.box.append(
    h("div", { class: "bar" }, segments({ label: "Range", size: "s", value: String(days), choices: [7, 30, 90, 365].map((n) => ({ value: String(n), label: `${n} days` })), onChange: (v) => { days = Number(v); if (days > 90) grain = "week"; else if (days < 30) grain = "day"; bars.set({ value: grain }); void load(Date.now() - since < 300_000 ? "range" : "new"); } }).el,
      src.types.length > 1 ? select({ label: "Kind", hideLabel: true, size: "s", value: type, choices: src.types.map(([value, label]) => ({ value, label })), onChange: (v) => { type = v; void load("new"); } }).el : null),
    mask(h("div", null, kindName, h("div", { class: "big num" }, dash, total.el), change), "amounts"), facts);
  const bars = segments<Grain>({ label: "Bars", size: "s", value: grain, choices: [{ value: "day", label: "Per day" }, { value: "week", label: "Per week" }], onChange: (v) => { grain = v; paint(); } });
  root.box.querySelector(".bar")!.append(bars.el);
  root.box.append(plotBox, h("div", { class: "says" }, says, stop.el, older.el, button({ label: "Download CSV", kind: "quiet", size: "s", onPress: () => download(`roxtra-revenue-${slug(src.label)}-${grain}-${dayKey(Date.now())}.csv`, bucketsCsv(points(), grain)) }).el), mask(bottom.el, "amounts"));
  void enter(root.box, { from: "up" });

  void src.available(signal).then((v) => { funds = v; paint(); }).catch(() => undefined); // hidden or unknown: no line about it
  void devexRate(ctx).then((v) => { rate = v; paint(); });
  void load("new");
}
