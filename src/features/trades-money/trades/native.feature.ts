// Our values on Roblox's own trades page: a line on each item of the opened trade, the box with its result, and a chip on every row. It only reads.
import { h, type Feature, type SettingId, type Start } from "../../../core";
import { AGAIN, back, passes, shown } from "../../../core/again";
import { enter, pageCss, tip } from "../../../ui";
import type { ItemInfo } from "../money/sum";
import { sameTrades } from "./opened.shared";
import { chipPlace, MARK, openedTrade, ROW, rowsIn, tabsIn, type ListRow, type Opened } from "./page.shared";
import { LISTS, sureMatches, type TradeList } from "./reading";
import { arrow, brief, chipLabel, countedBy, detail, gapWords, isKnown, itemInfo, itemLink, itemTitle, listing, mayAsk, more, myId, noValues, onTrades, price, prices, result, sidesOf, signed, values, verdict, waitAfter, type Listing, type Result, type ResultItem, type Trade } from "./store.shared";

export const feature: Feature = { on: { all: ["trades.native", "trades.rolimons", "trades.insights"] }, pages: ["trades"], when: { near: ".trade-filter-chips button,.trade-list-detail-offer" } };

const GATHER = 60; // ms: changes gathered for one drawing
const PAUSE = 300, SLOW = 4000, SLOWEST = 60_000; // between two trades; after a 429 without a time from Roblox
const RETRY = 30_000, MOST = 500; // a failed list; matching gets slow in a longer one
const GAP = 10_000, WIDEST = 600_000; // between two readings for rows we can't explain
const JUST = 10_000; // a list that came this soon after Roblox's own has the same trades
const PAGE = 25; // rows that Roblox adds at a time
const LINE = 18; // px: how high the line on an item card is
const OURS = `[${MARK}],#rx-trades`;
const DRAWN_FROM: SettingId[] = ["trades.level", "trades.fairBand", "trades.valueBasis", "trades.robuxAfterTax", "trades.preview", "trades.showSerials", "trades.check", "trades.risk", "limiteds.usd"];

const CSS = `
[data-rx-tn=res],[data-rx-tn=none]{display:block;clear:both;box-sizing:border-box;margin:16px 0}
.rx-tn-none{padding:12px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text-muted);font:400 14px/20px var(--rx-font)}
[data-rx-tn=item].rx-tn-item{display:flex!important;align-items:center;gap:4px;box-sizing:border-box;width:100%;height:${LINE}px;margin:0;padding:0;overflow:hidden;white-space:nowrap;text-align:start;text-decoration:none!important;font:600 12px/${LINE}px var(--rx-font)!important;font-variant-numeric:tabular-nums!important;color:var(--rx-text-strong)!important;cursor:pointer}
[data-rx-tn=item].rx-tn-item>*{flex:none;margin:0;padding:0;font:inherit!important;color:inherit!important}
[data-rx-tn=item].rx-tn-item>:is(.rx-tn-word,[data-demand]){font-weight:400!important;color:var(--rx-text-muted)!important}
[data-rx-tn=item].rx-tn-item>[data-flag]{padding:0 4px;border-radius:var(--rx-r1);background:var(--rx-warn-soft);color:var(--rx-warn)!important}
[data-rx-tn=item].rx-tn-item>[data-flag=Projected]{padding:0 2px;background:var(--rx-neg-soft);color:var(--rx-neg)!important}
[data-rx-tn=item].rx-tn-item>[data-trend=Raising]{color:var(--rx-pos)!important}[data-rx-tn=item].rx-tn-item>[data-trend=Lowering]{color:var(--rx-neg)!important}[data-rx-tn=item].rx-tn-item>:is([data-trend=Unstable],[data-trend=Fluctuating]){color:var(--rx-warn)!important}
[data-rx-tn=item].rx-tn-item:hover{text-decoration:underline!important}[data-rx-tn=item].rx-tn-item:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-2px}
[data-rx-tn=item].rx-tn-over{position:absolute;left:0;z-index:1;background:var(--rx-surface-1)}
[data-rx-tn=chip].rx-tn-chip{display:inline-block;flex:none;align-self:center;box-sizing:border-box;min-width:56px;padding:0 6px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text-muted)!important;text-align:center;white-space:nowrap;vertical-align:middle;font:600 12px/18px var(--rx-font)!important;font-variant-numeric:tabular-nums!important}
[data-rx-tn=chip].rx-tn-end{margin-inline-start:auto}
[data-rx-tn=chip][data-verdict=win]{background:var(--rx-pos-soft);color:var(--rx-pos)!important}[data-rx-tn=chip][data-verdict=loss]{background:var(--rx-neg-soft);color:var(--rx-neg)!important}`;

type Mark = { trade: Trade; chip: HTMLElement | null; key: string };
type Line = { id: number; key: string; el: HTMLElement; parts: Record<"word" | "flag" | "demand" | "trend", HTMLElement | null> };

// When Roblox read the rows on the page: at the last press on the tab, else as the page loaded. Too early only costs a mark, too late gives a wrong one.
// It outlives a restart, as the rows do
const since = new Map<TradeList, number>();

export const start: Start = (ctx) => {
  pageCss(CSS);
  const { open, els } = tabsIn();
  if (open && els.length && !document.querySelector(".trade-row")) since.set(open, Date.now()); // Roblox is still reading
  let waiting = false;
  const schedule = () => {
    if (waiting) return;
    waiting = true;
    ctx.after(GATHER, () => shown(() => { waiting = false; if (!ctx.signal.aborted) draw(); }));
  };

  // ── reading the lists ──
  const off = new Set<TradeList>(), lost = new Map<TradeList, number>(); // not to be asked now; how often it failed
  const stale = new Set<TradeList>(); // pressed after our reading began
  const asked = new Map<TradeList, { at: number; gap: number }>(), tried = new WeakSet<Element>(); // the last reading for rows our list didn't explain, and those it didn't explain either
  let wake = () => {};
  function read(list: TradeList, again: boolean, done?: () => void): void {
    const l = listing(list);
    if (l.busy || off.has(list)) return;
    const pressed = stale.delete(list);
    void more(ctx, list, again).then(() => {
      if (ctx.signal.aborted) return;
      if (l.error) {
        const n = (lost.get(list) ?? 0) + 1;
        if (pressed) stale.add(list);
        lost.set(list, n); off.add(list);
        if (n === 1) ctx.after(RETRY, () => { off.delete(list); schedule(); });
      } else { lost.delete(list); done?.(); }
      schedule();
    });
  }
  /** The page has rows that our list doesn't explain: it is read again, at once the first time after a press, then more and more rarely, and once for each row. */
  function check(list: TradeList, l: Listing, rows: ListRow[]): void {
    const odd = rows.filter((r) => !marks.has(r.el) && !unsure.has(r.el));
    if (!odd.length || off.has(list)) return;
    if (l.cursor && l.rows.length < MOST && l.rows.length <= rows.length && odd.at(-1) === rows.at(-1)) return read(list, false); // the user scrolled further than we have read
    const fresh = odd.filter((r) => !tried.has(r.el)), was = asked.get(list), now = Date.now(), wait = was ? was.at + was.gap - now : 0;
    wake();
    if (!fresh.length) return;
    if (wait > 0) { wake = ctx.after(wait, schedule); return; }
    asked.set(list, { at: now, gap: was ? Math.min(was.gap * 2, WIDEST) : GAP });
    read(list, true, () => { for (const { el } of fresh) tried.add(el); });
  }

  // ── the rows ──
  const marks = new Map<HTMLElement, Mark>(), seen = new Set<Element>(); // a row stays the trade it is for as long as it stands
  const unsure = new Set<Element>(); // no reading can say which trade these are
  const eye = new IntersectionObserver((all) => { for (const { target, isIntersecting } of all) if (isIntersecting) seen.add(target); else seen.delete(target); ask(); pump(); });
  function match(list: TradeList, l: Listing, rows: ListRow[]): void {
    unsure.clear();
    if (rows.every((r) => marks.has(r.el))) return;
    const had = new Set([...marks.values()].map((m) => m.trade.id)), at = since.get(list) ?? performance.timeOrigin, late = l.got! - at > JUST;
    const same = ({ el, partner }: ListRow, t: Trade) => { const m = marks.get(el); return m ? m.trade.id === t.id : partner === t.user.id && !had.has(t.id) && !(late && Date.parse(t.created) > at); }; // one made since is not on the page yet
    const found = [...sureMatches(rows.length, l.rows.length, (r, t) => same(rows[r]!, l.rows[t]!))], end = rows[found.at(-1)?.[0] ?? -1];
    // Read late, with more behind the last row: when a trade at the end is gone since, an older one with the same partner has moved up to its place. Only a row of somebody else after it speaks against that
    if (end && late && (l.cursor || document.querySelectorAll(".trade-row").length % PAGE === 0))
      for (let r; (r = rows[found.at(-1)?.[0] ?? -1]) && r.partner === end.partner && !marks.has(r.el); found.pop()) unsure.add(r.el);
    for (const [i, j] of found) {
      const { el } = rows[i]!, trade = l.rows[j]!;
      if (marks.has(el)) continue;
      marks.set(el, { trade, chip: null, key: "" });
      el.setAttribute(ROW, String(trade.id)); eye.observe(el);
    }
  }
  function chip(row: HTMLElement, m: Mark): void {
    const v = m.trade.shown && verdict(ctx, m.trade.shown);
    if (!v) { m.chip?.remove(); m.chip = null; m.key = ""; return; }
    const words = chipLabel({ verdict: v.verdict, pct: v.diffPct, diff: v.diff }), gaps = gapWords([v.give, v.get], v.basis);
    const title = ctx.get("trades.preview") ? "" : v.verdict === "unknown" ? `Can't tell${gaps && `: ${gaps}`}` : `${signed(v.diff, v.diffPct)}, counted by ${countedBy(v.basis)}`; // else the card beside the row says it
    const key = JSON.stringify([words, v.verdict, v.basis, title]), there = !!m.chip && row.contains(m.chip);
    if (there && key === m.key) return;
    m.key = key;
    const el = m.chip ??= h("span", { [MARK]: "chip" });
    for (const [k, x] of Object.entries({ "data-verdict": v.verdict, "data-trade": m.trade.id, "data-basis": v.basis })) el.setAttribute(k, String(x));
    if (el.textContent !== words) el.textContent = words;
    el.removeAttribute("title"); tip(el, "trades", title);
    const place = there ? null : chipPlace(row);
    if (!place) return;
    el.setAttribute("class", `rx-tn-chip${place.where === "beforeend" ? " rx-tn-end" : ""}`);
    place.at.insertAdjacentElement(place.where, el); void enter(el, { from: "fade" });
  }

  // ── reading the trades ──
  const tries = new Map<number, { n: number; at: number; no: boolean }>(); // what failed, and from when it may be asked again
  let first: Trade[] = [], reading = false, slow = SLOW;
  const next = (): Trade | undefined => {
    const now = Date.now(), may = (t: Trade) => !t.shown && (tries.get(t.id)?.at ?? 0) <= now;
    return first.find(may) ?? [...marks].find(([el, m]) => seen.has(el) && may(m.trade))?.[1].trade;
  };
  /** One trade; the next one after its pause. A trade that Roblox was too busy for is still the next. */
  function pump(): void {
    const t = reading || ctx.signal.aborted ? undefined : next();
    if (!t) return;
    reading = true;
    void readOne(t).then((wait) => { if (!ctx.signal.aborted) ctx.after(wait, () => { reading = false; pump(); }); });
  }
  /** Gives the pause that must follow, in ms. */
  async function readOne(t: Trade): Promise<number> {
    try { await detail(ctx, t); } catch (e) { // only a 429 gets here
      const wait = Math.max(waitAfter(e), slow);
      slow = Math.min(slow * 2, SLOWEST);
      return wait;
    }
    if (t.detail) { tries.delete(t.id); slow = Math.max(SLOW, slow / 2); } else if (!ctx.signal.aborted) {
      const n = (tries.get(t.id)?.n ?? 0) + 1, no = !passes(t.why ?? {}), ms = no ? Infinity : AGAIN[n - 1] ?? Infinity;
      tries.set(t.id, { n, at: Date.now() + ms, no });
      if (ms < Infinity) ctx.after(ms + 50, pump);
    }
    return PAUSE;
  }
  const want = (ids: number[]) => { const need = ids.filter((id) => !isKnown(id)); if (need.length && mayAsk()) void price(ctx, need); return need.length > 0; };
  /** The values that rows on the screen still lack. */
  const ask = () => {
    const ids: number[] = [];
    for (const [el, { trade }] of marks) if (seen.has(el)) for (const { userAssets } of trade.shown?.offers ?? []) for (const { assetId } of userAssets) ids.push(assetId);
    return want(ids);
  };

  // ── the opened trade ──
  const box = h("div", { [MARK]: "res" }), none = h("div", { [MARK]: "none", role: "status", class: "rx-tn-none" }, "Rolimons' values are not available right now, so this trade has no result.");
  box.style.minHeight = "120px"; // about its smallest form; the card takes it off
  let openId: number | null = 0; // 0: no trade is open. null: nobody knows yet which one it is
  function put(el: HTMLElement | null, o?: Opened): void {
    for (const x of [box, none]) if (x !== el) x.remove();
    if (el !== box) result.now = null;
    const at = o?.get.box.parentElement;
    if (el && at) { // as wide as both sides together: a look can put them next to each other. The expert's table needs all the room there is
      const [a, b] = [o.give.box.getBoundingClientRect(), o.get.box.getBoundingClientRect()], wide = Math.max(a.right, b.right) - Math.min(a.left, b.left);
      el.style.maxWidth = wide > 0 && ctx.get("trades.level") !== "expert" ? `${wide}px` : "";
    }
    if (el && at && (el.parentElement !== at || el.nextElementSibling)) at.append(el);
  }
  /** Marks only on a trade whose record of ours is what the page shows. */
  function show(o: Opened | null, list: TradeList | null): void {
    const same = o ? sameTrades(o, list) : [], one = same.length === 1 ? same[0]! : null, record = one && one.shown && sidesOf(one.shown, myId());
    first = same.filter((t) => !t.shown);
    openId = one ? one.id : same.length ? null : 0;
    if (!o || !one || !record) { draws(new Map()); return put(null); }
    const basis = prices(ctx).basis ?? "rap", items: ResultItem[] = [], ids: number[] = [], lines = new Map<HTMLElement, { id: number; info: ItemInfo }>();
    for (const [side, offer] of [["give", record.mine], ["get", record.theirs]] as const) {
      for (const { assetId: id, name, serialNumber, recentAveragePrice } of offer.userAssets) {
        const it = values.items.get(id), info = itemInfo(it, recentAveragePrice ?? null);
        ids.push(id); items.push({ side, id, info, name: it?.name || name || `Item ${id}`, serial: serialNumber || null });
        if (isKnown(id)) for (const c of o[side].cards) if (c.id === id) lines.set(c.el, { id, info });
      }
      for (const b of offer.bundles) items.push({ side, id: b.id, info: { ...itemInfo(undefined, b.recentAveragePrice ?? null), ...(basis === "rap" ? {} : { worth: 0 }), bundle: true }, name: b.name || `Bundle ${b.id}`, serial: b.serialNumber || null, bundle: true }); // Rolimons lists none: its RAP counts only by RAP
    }
    draws(ctx.get("trades.level") === "beginner" ? new Map() : lines);
    if (want(ids)) return put(noValues() ? none : null, o);
    const v = verdict(ctx, one.shown);
    if (!v) return put(null);
    result.now = { open: one.list === "Inbound" || one.list === "Outbound", out: { basis: v.basis, gave: v.giveTotal, got: v.getTotal, diff: v.diff, pct: v.diffPct, verdict: v.verdict }, sums: { give: v.give, get: v.get }, items };
    box.setAttribute("data-verdict", v.verdict); box.setAttribute("data-level", ctx.get("trades.level"));
    put(box, o); result.draw?.(box);
  }

  // ── the line on an item card ──
  const drawn = new Map<HTMLElement, Line>();
  function draws(lines: Map<HTMLElement, { id: number; info: ItemInfo }>): void {
    const made: { at: Element; line: Line; top: number | null }[] = [];
    for (const [card, line] of drawn) if (!lines.has(card)) { line.el.remove(); drawn.delete(card); }
    for (const [card, { id, info }] of lines) {
      const at = card.querySelector(".item-card-container");
      if (!at) continue;
      const short = values.items.get(id)?.acronym ?? "", key = JSON.stringify([id, info, short]), had = drawn.get(card);
      if (had?.key === key && card.contains(had.el)) continue;
      had?.el.remove();
      const line = lineOf(id, info, short, key);
      drawn.set(card, line); made.push({ at, line, top: null });
    }
    // all are measured together: once each would make the browser lay out the page for every item
    for (const m of made) {
      const box = m.at.getBoundingClientRect(), end = (of: string) => m.at.querySelector(of)?.getBoundingClientRect().bottom ?? box.bottom;
      if (box.bottom - end(".item-card-link") < LINE) m.top = end(".item-card-thumb-container") - LINE - box.top; // no room under the price: over the foot of the picture. Its `img` comes later than we do
    }
    for (const { at, line, top } of made) {
      if (top !== null) { line.el.setAttribute("class", "rx-tn-item rx-tn-over"); line.el.style.top = `${top}px`; }
      at.append(line.el);
    }
    let wide = made.map((m) => m.line);
    for (const part of ["trend", "demand", "flag", "word"] as const) {
      wide = wide.filter(({ el }) => el.scrollWidth > el.clientWidth);
      for (const { parts } of wide) if (part === "flag" && parts.flag?.getAttribute("data-flag") === "Projected") parts.flag.textContent = "Proj."; else parts[part]?.remove(); // a price that isn't real is always said
    }
  }
  function lineOf(id: number, info: ItemInfo, short: string, key: string): Line {
    const flag = info.flags[0], part = (attr: string, v: string | null | undefined, text = v) => (v ? h("span", { [attr]: v }, text) : null);
    const parts = { word: info.value ? h("span", { class: "rx-tn-word" }, "Value") : null, flag: part("data-flag", flag), demand: part("data-demand", info.demand), trend: part("data-trend", info.trend, info.trend && arrow(info.trend)) };
    const title = `${short ? `${short}\n` : ""}${itemTitle(info)}`;
    const el = h("a", { [MARK]: "item", class: "rx-tn-item", "aria-label": title.replace(/\n/g, ". "), href: itemLink(id), target: "_blank", rel: "noopener noreferrer", onClick: (e: Event) => e.stopPropagation() },
      parts.word, h("span", null, info.value ? brief(info.value) : info.rap ? "No value" : "No price"), parts.flag, parts.demand, parts.trend);
    return { id, key, el: tip(el, "trades", title), parts };
  }

  function draw(): void {
    const list = tabsIn().open, l = list && listing(list), rows = rowsIn().slice(0, MOST);
    for (const el of marks.keys()) if (!el.isConnected) { marks.delete(el); eye.unobserve(el); seen.delete(el); }
    if (list && l) {
      if (!l.started || stale.has(list)) read(list, true);
      else if (!l.busy) { match(list, l, rows); check(list, l, rows); }
    }
    for (const [el, m] of marks) chip(el, m);
    show(openedTrade(), list);
    ask(); pump();
  }

  // ── what makes it draw ──
  onTrades(ctx, (only) => {
    if (!only || openId === null || only.has(openId)) return schedule();
    for (const [el, m] of marks) if (only.has(m.trade.id)) chip(el, m);
    ask(); pump();
  });
  const ours = (n: Node) => !!(n instanceof Element ? n : n.parentElement)?.closest(OURS);
  ctx.each("#content", (root) => {
    const watch = new MutationObserver((all) => { if (all.some(({ target, addedNodes, removedNodes }) => !ours(target) && [...addedNodes, ...removedNodes].some((n) => !ours(n)))) schedule(); });
    watch.observe(root, { childList: true, subtree: true });
    schedule();
    return () => watch.disconnect();
  });
  // a press on a tab, also on the open one: Roblox reads its list again, so we do too
  ctx.on(document, "click", (e) => {
    const list = LISTS[tabsIn().els.findIndex((b) => b.contains(e.target as Node))];
    if (!list) return;
    stale.add(list); since.set(list, Date.now()); off.delete(list); lost.delete(list); asked.delete(list); schedule();
  }, { capture: true, passive: true });
  ctx.on(window, "resize", () => { for (const line of drawn.values()) line.key = ""; schedule(); }); // other room for the lines
  ctx.watch(DRAWN_FROM, schedule);
  back(() => { for (const [id, t] of tries) if (!t.no) tries.delete(id); off.clear(); lost.clear(); schedule(); return true; }, ctx.signal);
  ctx.undo(() => {
    eye.disconnect(); result.now = null;
    for (const el of document.querySelectorAll(`[${MARK}]`)) el.remove();
    for (const el of document.querySelectorAll(`[${ROW}]`)) el.removeAttribute(ROW);
  });
  schedule();
};
