// Values on Roblox's own trade page: a line per item, the result with both totals under the two sides, a chip on every row of the list.
// The detail levels and the received-Robux option follow RoGold 2.1.2 (Alrovi ApS), used with the owner's permission; not covered by ROXTRA's
// GPL grant. Nothing here sends anything to Roblox.
import { h, type Ctx, type Feature, type Start } from "../../../core";
import { AGAIN, back, passes } from "../../../core/again";
import { enter, pageCss, tip } from "../../../ui";
import { judge, readOffer, recorded, sameTrades, type Both } from "./opened.shared";
import { appOf, chipPlace, MARK, openedTrade, ROW, rowCount, rowsIn, rowText, tabsIn, under, type ListRow, type Opened, type PageSide } from "./page.shared";
import {
  arrow, brief, chipLabel, detail, gapWords, isAbort, isKnown, itemInfo, itemLink, itemTitle, judging, listing, matchRows, mayAsk, more, myId, noValues, onTrades, partnerNames, price, result, sidesOf, signed, tabOfStatus, tabType, values, verdict, waitAfter, who,
  type ItemInfo, type Only, type Outcome, type ResultItem, type Trade, type TradeDetail, type TradeList,
} from "./store.shared";

export const feature: Feature = { on: { all: ["trades.native", "trades.rolimons", "trades.insights"] }, pages: ["trades"], when: { near: "#content [role=tab],#content a[href*='/catalog/'],#content a[href*='/users/']" } };

const CSS = `
.rx-tn-item{display:flex!important;align-items:center;gap:4px;max-width:100%;height:16px;margin-top:2px;overflow:hidden;font:12px/16px var(--rx-font)!important;color:var(--rx-text)!important;text-decoration:none!important;white-space:nowrap;cursor:pointer}
.rx-tn-item b{font-weight:700;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}.rx-tn-item:hover b{text-decoration:underline}
.rx-tn-item:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-2px;border-radius:4px}
.rx-tn-flag{flex:none;padding:0 5px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text);font-size:12px;font-weight:600;line-height:16px}
.rx-tn-flag[data-flag=Projected]{background:var(--rx-neg-soft);color:var(--rx-neg)}.rx-tn-flag:is([data-flag=Rare],[data-flag=Hyped],[data-trend=Unstable],[data-trend=Fluctuating]){background:var(--rx-warn-soft);color:var(--rx-warn)}.rx-tn-flag[data-trend=Raising]{background:var(--rx-pos-soft);color:var(--rx-pos)}.rx-tn-flag[data-trend=Lowering]{background:var(--rx-neg-soft);color:var(--rx-neg)}
.rx-tn-none{clear:both;margin:12px 0;color:var(--rx-text-muted);font:14px/20px var(--rx-font)}
.rx-tn-chip{flex:none;align-self:center;box-sizing:border-box;min-width:56px;margin-left:auto;padding:0 7px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text);font:700 12px/20px var(--rx-font)!important;text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}
.rx-tn-chip.rx-tn-inl{display:inline-block;margin-left:6px;vertical-align:middle}
.rx-tn-chip[data-verdict=win]{background:var(--rx-pos-soft);color:var(--rx-pos)}.rx-tn-chip[data-verdict=loss]{background:var(--rx-neg-soft);color:var(--rx-neg)}`;
const SIDES = ["give", "get"] as const;

export const start: Start = async (ctx) => {
  await who(ctx);
  pageCss(CSS);
  const queue = reader(ctx), host = h("div", { [MARK]: "res", style: "clear:both;margin:12px 0;min-height:120px" }), shown = new Map<Element, { trade: Trade; row: ListRow }>();
  const none = h("div", { class: "rx-tn-none", [MARK]: "none", role: "status" }, "Rolimons values are not available right now.");
  const again = new Set<TradeList>(), retried = new Set<TradeList>(), counts = new Map<TradeList, number>();
  let planned = false, listed: TradeList | null = null, askedAt = 0, opened: number | null | undefined; // the trade that is opened. null: we don't know which one it is, undefined: none is
  const plan = () => { if (planned) return; planned = true; ctx.after(60, () => { planned = false; draw(); }); };

  function draw(): void {
    const bar = tabsIn(document.querySelector("#content") ?? document), app = bar && appOf(bar), o = app && openedTrade(app);
    opened = o ? null : undefined;
    // Roblox takes no trade with a side without items: there it is still drawing, or shows something we can't read. No verdict on half a trade
    if (o && SIDES.every((s) => o[s].cards.length + o[s].bundles.length)) paintOpened(o, bar!.open ?? listed);
    else { host.remove(); none.remove(); result.now = null; queue.first([]); }
    if (app) void paintList(app, bar!.open);
  }

  const put = (el: HTMLElement, o: Both<PageSide>): void => {
    const spot = under(o);
    if (!(spot.where === "last" ? el.parentElement === spot.at : el.previousElementSibling === spot.at)) { if (spot.where === "last") spot.at.append(el); else spot.at.after(el); }
  };
  function paintOpened(o: Opened, tab: TradeList | null): void {
    const ids = [...o.give.cards, ...o.get.cards].map((c) => c.id);
    void price(ctx, ids);
    // never the last trade's result, and never RAP in the place of a value that didn't come. Bundles alone wait for none: Rolimons lists no bundles
    if (ids.length && (values.state !== "ok" || !ids.every(isKnown))) {
      host.remove();
      for (const c of [...o.give.cards, ...o.get.cards]) { const line = c.el.querySelector<HTMLElement>(`[${MARK}=item]`); if (line && !line.dataset.k?.startsWith(`${c.id}:`)) line.remove(); } // Roblox put the next trade's item into this card
      if (values.state === "off" || !noValues()) return none.remove();
      return put(none, o);
    }
    none.remove();
    const same = sameTrades(o, tab), match = same.length === 1 ? same[0]! : null, known = match?.shown ? sidesOf(match.shown, myId()) : null, level = ctx.get("trades.level");
    if (known) opened = match!.id;
    // no record of ours is this trade: then the page has to do, and what has no id there leaves the sum unknown, as in the confirm box
    const j = judge(known ? recorded(known) : { give: readOffer(o.give), get: readOffer(o.get) }, values.items, ctx.get("trades.valueBasis") === "rap" ? "rap" : "value", ctx.get("trades.fairBand"), ctx.get("trades.robuxAfterTax")), infos = {} as Both<ItemInfo[]>;
    for (const side of SIDES) {
      const { cards } = o[side], assets = known?.[side === "give" ? "mine" : "theirs"].userAssets ?? [];
      infos[side] = cards.map((c) => itemInfo(values.items.get(c.id), assets.find((a) => a.assetId === c.id)?.recentAveragePrice ?? null));
      if (level !== "beginner") for (const fit of cards.map((c, i) => itemLine(c.el, c.id, infos[side][i]!))) fit?.(); // all lines first: a look at the size after each would lay the page out each time
      else for (const c of cards) c.el.querySelector(`[${MARK}=item]`)?.remove();
    }
    queue.first(o.who ? same : []);
    const s = match ? verdict(ctx, match.shown) : null;
    const out: Outcome = s ? { basis: s.basis, gave: s.giveTotal, got: s.getTotal, diff: s.diff, pct: s.diffPct, verdict: s.verdict } : j.out;
    // the card itself is card.feature.ts: it loads when this box is almost on the screen
    result.now = { open: tab === "Inbound" || tab === "Outbound", out, sums: { give: j.give, get: j.get }, items: SIDES.flatMap((side) => {
      const offer = known?.[side === "give" ? "mine" : "theirs"], left = [...offer?.userAssets ?? []];
      return [...o[side].cards.map((c, i): ResultItem => { const n = left.findIndex((a) => a.assetId === c.id), a = n < 0 ? null : left.splice(n, 1)[0]!;
        return { side, id: c.id, info: infos[side][i]!, name: values.items.get(c.id)?.name ?? a?.name ?? `Item ${c.id}`, serial: a?.serialNumber ?? null }; }),
      ...(offer?.bundles ?? []).map((b): ResultItem => ({ side, bundle: true, id: b.id, info: itemInfo(undefined, b.recentAveragePrice ?? null), name: b.name || `Bundle ${b.id}`, serial: b.serialNumber ?? null }))];
    }) };
    Object.assign(host.dataset, { verdict: out.verdict, level });
    put(host, o);
    result.draw?.(host);
  }
  const unmark = (el: Element) => { shown.delete(el); el.removeAttribute(ROW); el.querySelector(`[${MARK}=chip]`)?.remove(); queue.forget(el); };
  const retry = (type: TradeList) => { if (listing(type).error) void more(ctx, type, again.has(type)).then(() => { if (!listing(type).error) again.delete(type); plan(); }); };
  /** A failed list, or its next page, is asked for once more by itself; after that when the user presses a tab or comes back to the page. */
  const later = (type: TradeList) => { if (retried.has(type)) return; retried.add(type); ctx.after(30_000, () => retry(type)); };
  const wake = () => back(() => { wake(); const lost = [...retried]; retried.clear(); lost.forEach(retry); queue.anew(); plan(); }, ctx.signal);
  /** Roblox read this list again, so ours may be old: no chip until we did too. */
  function reread(type: TradeList): void {
    again.add(type); retried.delete(type); counts.delete(type); listing(type).error = ""; askedAt = Date.now();
    for (const el of [...shown.keys()]) unmark(el);
    queue.anew(); plan();
  }
  /** Which list Roblox shows is in its tabs, else in the rows' own words, else it is the one whose names fit. */
  async function paintList(app: Element, open: TradeList | null): Promise<void> {
    const order: TradeList[] = open ? [open] : listed ? [listed] : ["Completed", "Inbound", "Outbound", "Inactive"];
    for (const type of order) {
      const l = listing(type);
      if (!l.started || again.has(type)) {
        if (l.error) return later(type);
        if (l.busy) return;
        await more(ctx, type, l.started);
        if (l.error) return later(type);
        again.delete(type);
      }
      const bar = tabsIn(document.querySelector("#content") ?? document);
      if (ctx.signal.aborted || !bar || (open && bar.open !== open)) return;
      const rows = rowsIn(app, partnerNames(l.rows), bar, openedTrade(app)), found = matchRows(rows.map((r) => rowText(r.el)), l.rows);
      if (!found.size && !(open && rows.length)) continue; // rows we can't tell apart lose the chip they had
      if (!open) {
        const says = rows.map((r) => [...r.el.querySelectorAll("span,div,p")].map((e) => tabOfStatus(e.textContent ?? "")).find((x) => x)).filter((x) => x);
        if (says.length ? says.some((x) => x !== type) : found.size < rows.length / 2) continue;
      }
      listed = open ? null : type;
      const count = rowCount(rows), was = counts.get(type) ?? count;
      // rows went, or came while we have the whole list: it changed on Roblox. Not in a row, for a page that takes rows out while it scrolls
      if (count < was || (count > was && count > l.rows.length && !l.cursor)) { if (Date.now() - askedAt > 10_000) return reread(type); } else counts.set(type, count);
      const now = new Set(rows.map((r) => r.el));
      for (const el of shown.keys()) if (!now.has(el as HTMLElement)) unmark(el);
      rows.forEach((row, i) => {
        const trade = l.rows.find((t) => t.id === found.get(i));
        if (!trade) return unmark(row.el);
        if (shown.get(row.el)?.trade !== trade) { shown.set(row.el, { trade, row }); row.el.setAttribute(ROW, String(trade.id)); queue.want(row.el, trade); }
      });
      paintChips();
      // Roblox shows more rows than we read, because somebody scrolls: get the next page. It ends at 500: finding out which row is which trade takes four times as long for twice as many
      if (l.cursor && count > l.rows.length && l.rows.length < 500) { if (l.error) later(type); else void more(ctx, type); }
      return;
    }
  }
  function paintChips(only: Only = null): void {
    for (const { trade, row } of shown.values()) {
      if (only && !only.has(trade.id)) continue;
      const s = verdict(ctx, trade.shown), old = row.el.querySelector<HTMLElement>(`[${MARK}=chip]`);
      if (!s || !row.el.isConnected) { if (old?.dataset.trade !== String(trade.id)) old?.remove(); continue; }
      const label = chipLabel({ verdict: s.verdict, pct: s.diffPct, diff: s.diff });
      if (old?.dataset.trade === String(trade.id) && old.textContent === label && old.dataset.basis === s.basis) continue;
      const place = chipPlace(row), chip = h("span", { class: `rx-tn-chip${place.end ? "" : " rx-tn-inl"}`, [MARK]: "chip", "data-verdict": s.verdict, "data-trade": trade.id, "data-basis": s.basis }, label);
      if (!ctx.get("trades.preview")) tip(chip, "trades", s.verdict === "unknown" ? `Not judged: ${gapWords([s.give, s.get], s.basis)}` : `${signed(s.diff, s.diffPct)} on ${s.basis === "value" ? "Rolimons Value" : "RAP"}`);
      if (old) old.replaceWith(chip); else { place.el.append(chip); void enter(chip, { from: "fade" }); }
    }
  }

  ctx.each("#content a[href*='/catalog/'],#content a[href*='/bundles/'],#content a[href*='/users/'],#content img", () => { plan(); return plan; }, { attrs: ["href", "src"] });
  ctx.on(document, "click", (e) => {
    const to = e.target, tab = to instanceof Element && tabsIn(document.querySelector("#content") ?? document)?.els.find((t) => t.contains(to)), type = tab && tabType(tab.textContent ?? "");
    if (type) { listed = type; reread(type); }
    plan(); ctx.after(500, plan);
  }, { capture: true, passive: true });
  ctx.watch(["trades.level", "trades.fairBand", "trades.valueBasis", "trades.showSerials", "trades.robuxAfterTax", "trades.check", "trades.risk", "limiteds.usd"], plan);
  // finding the opened trade and every row on the page again is most of the work here, and an answer about another trade moves neither
  onTrades(ctx, (only) => { if (!only || opened === null || opened !== undefined && only.has(opened)) plan(); else paintChips(only); queue.prices(); });
  ctx.undo(() => { for (const el of document.querySelectorAll(`[${MARK}]`)) el.remove(); for (const el of shown.keys()) el.removeAttribute(ROW); });
  wake(); plan();
};

/** Under Roblox's item card, whose height is fixed: one line, the rest in its tooltip. */
function itemLine(card: HTMLElement, id: number, i: ItemInfo): (() => void) | void {
  const old = card.querySelector<HTMLElement>(`[${MARK}=item]`), key = `${id}:${i.value}:${i.rap}`;
  if (old?.dataset.k === key) return;
  const url = itemLink(id), nested = !!card.closest("a"), flag = i.flags[0], acronym = values.items.get(id)?.acronym, title = `${acronym ? `Short name: ${acronym}\n` : ""}${itemTitle(i)}`;
  const parts = [i.value ? h("span", null, "Val ", h("b", null, brief(i.value))) : h("span", null, i.rap ? "No value" : "No price"),
    flag && h("span", { class: "rx-tn-flag", "data-flag": flag }, flag), i.demand && h("span", { class: "rx-tn-flag", "data-demand": i.demand }, i.demand), i.trend && h("span", { class: "rx-tn-flag", "data-trend": i.trend }, arrow(i.trend))];
  const props = { class: "rx-tn-item", [MARK]: "item", "data-k": key, "aria-label": title.replaceAll("\n", ". ") };
  // a link inside Roblox's own link is not allowed: then it is a span that opens the same page
  const go = (e: Event) => { e.stopPropagation(); if (nested) { e.preventDefault(); if (e.isTrusted) window.open(url, "_blank", "noopener,noreferrer"); } };
  const line = nested ? h("span", { ...props, role: "link", tabindex: 0, onclick: go, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") go(e); } }, parts) : h("a", { ...props, href: url, target: "_blank", rel: "noopener noreferrer", onclick: go }, parts);
  tip(line, "trades", title);
  if (old) old.replaceWith(line); else { card.append(line); void enter(line, { from: "fade" }); }
  // what doesn't fit goes, last first. Never "Projected": it warns that the price is not real, so it gets shorter, then "Val" goes
  return () => {
    const over = () => line.scrollWidth > line.clientWidth + 1, warns = line.querySelector("[data-flag=Projected]");
    for (const c of [...line.querySelectorAll(".rx-tn-flag")].reverse()) if (c !== warns && over()) c.remove();
    if (warns && over()) warns.textContent = "Proj.";
    if (warns && i.value && over()) line.firstElementChild!.firstChild!.remove();
  };
}

/** Reads the trades of rows on screen, one after another. A row that left before its turn waits until it is back. */
function reader(ctx: Ctx) {
  const rows = new Map<Element, Trade>(), seen = new Set<Element>(), tries = new Map<number, number>(), resting = new Set<number>();
  let busy = false, first: readonly Trade[] = [];
  const io = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); void run(); });
  ctx.undo(() => io.disconnect());
  const pause = (ms: number) => new Promise<void>((done) => { ctx.after(ms, done); });
  const next = () => [...first, ...[...seen].map((el) => rows.get(el))].find((t) => t && (t.shown ? !fresh.has(t.id) && !judging(ctx, t.shown) : !resting.has(t.id)));
  const fresh = new Set<number>();
  /** It can't be read now: the next try is after 15 s, then after a minute, then `anew`. A clear no gets no try by itself. */
  const rest = (t: Trade) => {
    const n = tries.get(t.id) ?? 0, ms = passes(t.why ?? {}) && AGAIN[n];
    tries.set(t.id, n + 1); resting.add(t.id);
    if (ms) ctx.after(ms, () => { resting.delete(t.id); void run(); });
  };
  async function run(): Promise<void> {
    if (busy) return;
    busy = true;
    for (let t = next(), wait = 3000; t && !ctx.signal.aborted; t = next()) {
      if (t.shown) { fresh.add(t.id); await price(ctx, assetsOf(t.shown)); continue; } // only its values are missing
      try { await detail(ctx, t); wait = 3000; if (!t.detail) rest(t); await pause(350); } catch (e) {
        if (isAbort(e)) break;
        await pause(Math.max(wait, waitAfter(e))); wait = Math.min(60_000, wait * 2);
      }
    }
    busy = false;
  }
  return {
    want(el: Element, t: Trade) { rows.set(el, t); io.observe(el); void run(); },
    /** The trades the opened one can be, also off the screen: while one is unread nobody knows which it is. */
    first(list: readonly Trade[]) { first = list; void run(); },
    /** Rolimons may be asked again about the rows without a result. */
    prices() { if (!busy && fresh.size && mayAsk()) { fresh.clear(); void run(); } },
    /** Trades that couldn't be read get their tries back. */
    anew() { tries.clear(); resting.clear(); fresh.clear(); void run(); },
    forget(el: Element) { rows.delete(el); seen.delete(el); io.unobserve(el); },
  };
}
const assetsOf = (d: TradeDetail) => d.offers.flatMap((o) => o.userAssets.map((a) => a.assetId));
