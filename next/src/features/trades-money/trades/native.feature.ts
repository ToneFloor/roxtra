// Values on Roblox's own trade page: a line per item, totals per side, the result under both, a chip on every row of the list.
// The detail levels and the received-Robux option follow RoGold 2.1.2 (Alrovi ApS), used with the owner's permission; not covered by ROXTRA's
// GPL grant. Nothing here sends anything to Roblox.
import { h, type Ctx, type Feature, type Start } from "../../../core";
import { enter, pageCss } from "../../../ui";
import { appOf, chipPlace, MARK, openedTrade, rowsIn, tabsIn, under, type ListRow, type PageSide } from "./page";
import {
  chipLabel, detail, isAbort, itemInfo, itemLink, itemTitle, listing, matchRows, more, myId, onTrades, outcome, partnerNames, price, result, robux, short, sidesOf, sideSum, signed, tabOfStatus, values, verdict, waitAfter, who,
  type ItemInfo, type Outcome, type Side, type Trade, type TradeDetail, type TradeList,
} from "./store.shared";

export const feature: Feature = { on: { all: ["trades.native", "trades.rolimons", "trades.insights"] }, pages: ["trades"], when: { near: "#content [role=tab],#content a[href*='/catalog/'],#content a[href*='/users/']" } };

const CSS = `
.rx-tn-item{display:flex!important;align-items:center;gap:4px;max-width:100%;height:16px;margin-top:2px;overflow:hidden;font:12px/16px var(--rx-font)!important;color:var(--rx-text)!important;text-decoration:none!important;white-space:nowrap;cursor:pointer}
.rx-tn-item b{font-weight:700;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}.rx-tn-item:hover b{text-decoration:underline}
.rx-tn-item:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-2px;border-radius:4px}
.rx-tn-flag{flex:none;padding:0 5px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text);font-size:10px;font-weight:600;line-height:14px}
.rx-tn-flag[data-flag=Projected]{background:var(--rx-neg-soft);color:var(--rx-neg)}.rx-tn-flag[data-flag=Rare]{background:var(--rx-warn-soft);color:var(--rx-warn)}
.rx-tn-tot{display:flex;flex-wrap:wrap;gap:2px 14px;margin-top:8px;font:13px/18px var(--rx-font)!important;color:var(--rx-text-muted)}.rx-tn-tot b{color:var(--rx-text-strong);font-weight:600;font-variant-numeric:tabular-nums}
.rx-tn-chip{flex:none;align-self:center;box-sizing:border-box;min-width:56px;margin-left:auto;padding:0 7px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text);font:700 11px/18px var(--rx-font)!important;text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}
.rx-tn-chip.rx-tn-inl{display:inline-block;margin-left:6px;vertical-align:middle}
.rx-tn-chip[data-verdict=win]{background:var(--rx-pos-soft);color:var(--rx-pos)}.rx-tn-chip[data-verdict=loss]{background:var(--rx-neg-soft);color:var(--rx-neg)}`;
type Both<T> = { give: T; get: T };
const SIDES = ["give", "get"] as const;

export const start: Start = async (ctx) => {
  const tabs = tabsIn(document.querySelector("#content") ?? document) ?? await ctx.find("#content [role=tab],#content button").then(() => tabsIn(document.querySelector("#content") ?? document));
  await who();
  pageCss(CSS);
  const queue = reader(ctx), host = h("div", { [MARK]: "res", style: "clear:both;margin:12px 0;min-height:120px" }), shown = new Map<Element, { trade: Trade; row: ListRow }>();
  let planned = false, listed: TradeList | null = null;
  const plan = () => { if (planned) return; planned = true; ctx.after(60, () => { planned = false; draw(); }); };

  function draw(): void {
    const bar = tabsIn(document.querySelector("#content") ?? document);
    if (!bar) return;
    const app = appOf(bar), opened = openedTrade(app);
    if (opened) paintOpened(opened);
    void paintList(app, bar.open);
  }

  function paintOpened(o: Both<PageSide>): void {
    const ids = [...o.give.cards, ...o.get.cards].map((c) => c.id);
    void price(ctx, ids);
    if (values.state !== "ok") return;
    const match = sameItems(o), known = match?.shown ? sidesOf(match.shown, myId()) : null, level = ctx.get("trades.level");
    const sums = {} as Both<Side>, infos = {} as Both<ItemInfo[]>;
    for (const side of SIDES) {
      const { cards, box, robux: amount, total } = o[side], assets = known?.[side === "give" ? "mine" : "theirs"].userAssets ?? [];
      infos[side] = cards.map((c) => itemInfo(values.items.get(c.id), assets.find((a) => a.assetId === c.id)?.recentAveragePrice ?? null));
      sums[side] = sideSum(infos[side], known ? known[side === "give" ? "mine" : "theirs"].robux : amount, side === "get", ctx.get("trades.robuxAfterTax"));
      if (level !== "beginner") cards.forEach((c, i) => itemLine(c.el, c.id, infos[side][i]!));
      else for (const c of cards) c.el.querySelector(`[${MARK}=item]`)?.remove();
      totals(sums[side], side, total, box);
    }
    const s = match ? verdict(ctx, match.shown) : null, basis = ctx.get("trades.valueBasis") === "rap" ? "rap" : "value";
    const out: Outcome = s ? { basis: s.basis, gave: s.giveTotal, got: s.getTotal, diff: s.diff, pct: s.diffPct, verdict: s.verdict } : outcome(sums.give, sums.get, basis, ctx.get("trades.fairBand"));
    // the card itself is card.feature.ts: it loads when this box is almost on the screen
    result.now = { out, sums, items: SIDES.flatMap((side) => { const left = [...known?.[side === "give" ? "mine" : "theirs"].userAssets ?? []];
      return o[side].cards.map((c, i) => { const n = left.findIndex((a) => a.assetId === c.id), a = n < 0 ? null : left.splice(n, 1)[0]!;
        return { side, id: c.id, info: infos[side][i]!, name: values.items.get(c.id)?.name ?? a?.name ?? `Item ${c.id}`, serial: a?.serialNumber ?? null }; }); }) };
    Object.assign(host.dataset, { verdict: out.verdict, level });
    const spot = under(o);
    if (!(spot.where === "last" ? host.parentElement === spot.at : host.previousElementSibling === spot.at)) { if (spot.where === "last") spot.at.append(host); else spot.at.after(host); }
    result.draw?.(host);
  }
  /** The trade that has exactly these items. Two that do: only good when their Robux are the same too. */
  function sameItems(o: Both<PageSide>): Trade | null {
    const key = (ids: number[]) => ids.sort((a, b) => a - b).join(), give = key(o.give.cards.map((c) => c.id)), get = key(o.get.cards.map((c) => c.id));
    if (!give && !get) return null;
    const hits = (["Inbound", "Outbound", "Completed", "Inactive"] as const).flatMap((l) => listing(l).rows).filter((t) => {
      const s = t.shown && sidesOf(t.shown, myId());
      return s && key(s.mine.userAssets.map((a) => a.assetId)) === give && key(s.theirs.userAssets.map((a) => a.assetId)) === get
        && (o.give.robux === null || o.give.robux === s.mine.robux) && (o.get.robux === null || o.get.robux === s.theirs.robux);
    });
    return hits.length === 1 ? hits[0]! : null;
  }

  /** Which list Roblox shows is in its tabs, else in the rows' own words, else it is the one whose names fit. */
  async function paintList(app: Element, open: TradeList | null): Promise<void> {
    const order: TradeList[] = open ? [open] : listed ? [listed] : ["Completed", "Inbound", "Outbound", "Inactive"];
    for (const type of order) {
      const l = listing(type);
      if (!l.started) { if (l.error) return; await more(ctx, type); }
      const bar = tabsIn(document.querySelector("#content") ?? document);
      if (ctx.signal.aborted || !bar || (open && bar.open !== open)) return;
      const rows = rowsIn(app, partnerNames(l.rows), bar, openedTrade(app)), found = matchRows(rows.map((r) => r.el.textContent ?? ""), l.rows);
      if (!found.size) continue;
      if (!open) {
        const says = rows.map((r) => [...r.el.querySelectorAll("span,div,p")].map((e) => tabOfStatus(e.textContent ?? "")).find((x) => x)).filter((x) => x);
        if (says.length ? says.some((x) => x !== type) : found.size < rows.length / 2) continue;
      }
      listed = open ? null : type;
      const now = new Set(rows.map((r) => r.el));
      for (const el of shown.keys()) if (!now.has(el as HTMLElement)) { shown.delete(el); queue.forget(el); }
      rows.forEach((row, i) => {
        const trade = l.rows.find((t) => t.id === found.get(i));
        if (!trade) { shown.delete(row.el); row.el.querySelector(`[${MARK}=chip]`)?.remove(); return; }
        if (shown.get(row.el)?.trade !== trade) { shown.set(row.el, { trade, row }); queue.want(row.el, trade); }
      });
      paintChips();
      // Roblox shows more rows than we read: get the next page, at most 4 for a page nobody scrolls
      if (l.cursor && rows.length > found.size && found.size === l.rows.length && l.rows.length < 100) void more(ctx, type);
      return;
    }
  }
  function paintChips(): void {
    for (const { trade, row } of shown.values()) {
      const s = verdict(ctx, trade.shown), old = row.el.querySelector<HTMLElement>(`[${MARK}=chip]`);
      if (!s || !row.el.isConnected) { if (old?.dataset.trade !== String(trade.id)) old?.remove(); continue; }
      const label = chipLabel({ verdict: s.verdict, pct: s.diffPct, diff: s.diff });
      if (old?.dataset.trade === String(trade.id) && old.textContent === label) continue;
      const place = chipPlace(row), chip = h("span", { class: `rx-tn-chip${place.end ? "" : " rx-tn-inl"}`, [MARK]: "chip", "data-verdict": s.verdict, "data-trade": trade.id,
        title: `${s.verdict === "unknown" ? "Some items have no price" : signed(s.diff, s.diffPct)} on ${s.basis === "value" ? "Rolimons Value" : "RAP"}` }, label);
      if (old) old.replaceWith(chip); else { place.el.append(chip); void enter(chip, { from: "fade" }); }
    }
  }

  ctx.each("#content a[href*='/catalog/'],#content a[href*='/users/'],#content img", () => { plan(); return plan; }, { attrs: ["href", "src"] });
  ctx.on(document, "click", () => { plan(); ctx.after(500, plan); }, { capture: true, passive: true });
  ctx.watch(["trades.level", "trades.fairBand", "trades.valueBasis", "trades.showSerials", "trades.robuxAfterTax"], plan);
  onTrades(ctx, plan);
  ctx.undo(() => { for (const el of document.querySelectorAll(`[${MARK}]`)) el.remove(); });
  if (tabs) plan();
};

/** Under Roblox's item card, whose height is fixed: one line, the rest in its tooltip. */
function itemLine(card: HTMLElement, id: number, i: ItemInfo): void {
  const old = card.querySelector<HTMLElement>(`[${MARK}=item]`), key = `${id}:${i.value}:${i.rap}`;
  if (old?.dataset.k === key) return;
  const url = itemLink(id), nested = !!card.closest("a"), flag = i.flags[0], title = itemTitle(i);
  const parts = [i.value ? h("span", null, "Val ", h("b", null, short(i.value, 100_000))) : h("span", null, i.rap ? "No value" : "No price"),
    flag && h("span", { class: "rx-tn-flag", "data-flag": flag }, flag), i.demand && h("span", { class: "rx-tn-flag", "data-demand": i.demand }, i.demand)];
  const props = { class: "rx-tn-item", [MARK]: "item", "data-k": key, title, "aria-label": title.replaceAll("\n", ". ") };
  // a link inside Roblox's own link is not allowed: then it is a span that opens the same page
  const go = (e: Event) => { e.stopPropagation(); if (nested) { e.preventDefault(); if (e.isTrusted) window.open(url, "_blank", "noopener,noreferrer"); } };
  const line = nested ? h("span", { ...props, role: "link", tabindex: 0, onclick: go, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") go(e); } }, parts) : h("a", { ...props, href: url, target: "_blank", rel: "noopener noreferrer", onclick: go }, parts);
  if (old) old.replaceWith(line); else { card.append(line); void enter(line, { from: "fade" }); }
  for (const c of [...line.querySelectorAll(".rx-tn-flag")].reverse()) if (line.scrollWidth > line.clientWidth + 1) c.remove();
}
function totals(s: Side, side: "give" | "get", after: Element | null, box: Element): void {
  const old = box.querySelector(`[${MARK}=tot]`), robuxNote = s.unknownRobux ? "Robux amount not readable" : !s.robux ? null : s.robuxNet !== s.robux ? `incl. ${robux(s.robuxNet)} after Roblox's 30% fee` : `incl. ${robux(s.robux)} Robux`;
  const el = h("div", { class: "rx-tn-tot", [MARK]: "tot", "data-side": side }, h("span", null, "Value ", h("b", null, robux(s.value + s.robuxNet))), h("span", null, "RAP ", h("b", null, robux(s.rap + s.robuxNet))), robuxNote && h("span", null, robuxNote));
  if (old?.textContent === el.textContent) return;
  if (old) old.replaceWith(el); else { if (after) after.after(el); else box.append(el); void enter(el, { from: "fade" }); }
}

/** Reads the trades of rows on screen, one after another. A row that left before its turn waits until it is back. */
function reader(ctx: Ctx) {
  const rows = new Map<Element, Trade>(), seen = new Set<Element>(), tries = new Map<number, number>();
  let busy = false;
  const io = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); void run(); });
  ctx.undo(() => io.disconnect());
  const pause = (ms: number) => new Promise<void>((done) => { ctx.after(ms, done); });
  const next = () => [...seen].map((el) => rows.get(el)).find((t) => t && !t.detail && (!t.shown || !fresh.has(t.id)) && (tries.get(t.id) ?? 0) < 3);
  const fresh = new Set<number>();
  async function run(): Promise<void> {
    if (busy) return;
    busy = true;
    for (let t = next(), wait = 3000; t && !ctx.signal.aborted; t = next()) {
      if (t.shown) { fresh.add(t.id); await price(ctx, assetsOf(t.shown)); continue; } // this tab still knows it: only its values are missing
      try { await detail(ctx, t); wait = 3000; if (!t.detail) tries.set(t.id, (tries.get(t.id) ?? 0) + 1); await pause(350); } catch (e) {
        if (isAbort(e)) break;
        await pause(Math.max(wait, waitAfter(e))); wait = Math.min(60_000, wait * 2);
      }
    }
    busy = false;
  }
  return {
    want(el: Element, t: Trade) { rows.set(el, t); io.observe(el); void run(); },
    forget(el: Element) { rows.delete(el); seen.delete(el); io.unobserve(el); },
  };
}
const assetsOf = (d: TradeDetail) => d.offers.flatMap((o) => o.userAssets.map((a) => a.assetId));
