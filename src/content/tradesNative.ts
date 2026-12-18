// ROXTRA's layer on Roblox's own /trades page (setting trades.native). NOT a content script: an ES module that content/trades.ts
// import()s when the setting is on. Roblox's page (2026 layout, from the owner's screenshots: a left list with the tabs
// Received / Sent / Completed / Closed, a right pane "Trade with <name>" with "Items you gave" / "Items you received", item cards and
// "Total Value") is a logged-in React app this agent could not open, so nothing here depends on its class names:
//  - sides: the element whose own text is "Items you gave/give/received/receive" (shared/tradeNative.ts sideOfHeading) and the
//    biggest ancestor that does not also hold the other side's heading;
//  - items: catalog links (`/catalog/<id>`) inside a side, one card per link (closest li / *card* element);
//  - Robux offered: a number next to a Robux icon inside the side, outside the item cards and outside the "Total Value" line;
//  - list rows: the tab buttons are found by their text; rows are clickable elements with a picture in that column, matched to the
//    trades API list of the selected tab by partner name (shared/tradeNative.ts matchRows).
// Per item: Value, RAP, demand, trend, Projected/Rare/Hyped and a Rolimons link. Per side: Value and RAP totals. The received side
// ends with the result in Robux and % (green gain, red loss). List rows get a compact W/L chip.
// Requests: the Rolimons table through the background worker (one download per 10 minutes at most, shared with Trade insights); for
// row chips the trades list of the selected tab (cached 60 s) and each matched trade once (cached 5 min), 25 rows at most.
// One MutationObserver on the trades app's own container (found from the tab bar), debounced; never on the whole page.
import { h, injectStyle } from "../shared/dom";
import { getTrade, getTrades } from "../shared/api";
import { viewerId } from "../shared/session";
import { getRolimons } from "../shared/rolimonsClient";
import { rolimonsItemLink, type Basis, type RolimonsItem } from "../shared/rolimons";
import { sidesOf } from "../shared/trade";
import {
  history, sparkPath, type HistoryPoint,
  assetIdOf, chipLabel, itemInfo, matchRows, outcome, partnerOf, sideOfHeading, sideSum, signed, tabType, wholeNumber,
  type ItemInfo, type Outcome,
} from "../shared/tradeNative";

const CSS = `
.rx-tn-item{display:flex;flex-wrap:wrap;gap:2px 6px;align-items:center;margin-top:4px;font:12px/1.35 var(--rx-font);color:var(--rx-text)}
.rx-tn-item b{font-weight:700;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
.rx-tn-item .rx-tn-m{color:var(--rx-text-muted)}
.rx-tn-flag{font-size:11px;font-weight:700;line-height:16px;padding:0 6px;border-radius:var(--rx-pill);border:1px solid var(--rx-line-strong);color:var(--rx-text)}
.rx-tn-flag[data-flag=Projected]{border-color:transparent;background:var(--rx-neg-soft);color:var(--rx-neg)}
.rx-tn-flag[data-flag=Rare]{border-color:transparent;background:var(--rx-warn-soft);color:var(--rx-warn)}
.rx-tn-item a{color:var(--rx-text-muted);text-decoration:underline;text-underline-offset:2px}
.rx-tn-tot{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:8px;font:13px/1.4 var(--rx-font);color:var(--rx-text)}
.rx-tn-tot b{color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
.rx-tn-res{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin-top:10px;padding:8px 12px;border-radius:var(--rx-r2);background:var(--rx-surface-2);border:1px solid var(--rx-line);font:13px/1.4 var(--rx-font)}
.rx-tn-res .rx-tn-big{font-size:16px;font-weight:700;font-variant-numeric:tabular-nums}
.rx-tn-res[data-verdict=win] .rx-tn-big,.rx-tn-chip[data-verdict=win]{color:var(--rx-pos)}
.rx-tn-res[data-verdict=loss] .rx-tn-big,.rx-tn-chip[data-verdict=loss]{color:var(--rx-neg)}
.rx-tn-res .rx-tn-m{color:var(--rx-text-muted);font-size:12px}
.rx-tn-chip{flex:none;align-self:center;margin-left:auto;font:700 11px/18px var(--rx-font);padding:0 7px;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text);white-space:nowrap;font-variant-numeric:tabular-nums}
.rx-tn-chip[data-verdict=win]{background:var(--rx-pos-soft)}.rx-tn-chip[data-verdict=loss]{background:var(--rx-neg-soft)}
`;
const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
const MARK = "data-rx-tn";

let basis: Basis = "value", band = 5, myId: number | null = null;
const rol = new Map<number, RolimonsItem>();
let rolOk = false;

/** Ask the worker for any asset ids not looked up yet (one message; the worker decides whether a download is due). */
const asked = new Set<number>();
async function ensureRol(ids: number[]): Promise<boolean> {
  const need = ids.filter((id) => !asked.has(id));
  if (!need.length) return false;
  need.forEach((id) => asked.add(id));
  const r = await getRolimons(need);
  if (!r) return false;
  r.items.forEach((v, k) => rol.set(k, v));
  rolOk = true;
  return true;
}

// ── the detail pane ──────────────────────────────────────────────────────────
const ownText = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
/** Headings: leaf-ish elements whose own text names a side. Scans text elements only (no `*` walk). */
function sideHeadings(root: Element): { el: Element; side: "give" | "get" }[] {
  const out: { el: Element; side: "give" | "get" }[] = [];
  for (const el of root.querySelectorAll("h1,h2,h3,h4,h5,h6,span,div,p,strong")) {
    if (el.closest(`[${MARK}]`) || el.children.length > 2) continue;
    const t = ownText(el) || (el.children.length ? "" : el.textContent ?? "");
    const side = t && t.length < 41 ? sideOfHeading(t) : null;
    if (side) out.push({ el, side });
  }
  return out;
}
/** The biggest ancestor of `head` that does not contain `other`. */
function sideBox(head: Element, other: Element | null): HTMLElement | null {
  let el: Element | null = head;
  while (el?.parentElement && !(other && el.parentElement.contains(other)) && el.parentElement !== document.body) el = el.parentElement;
  return el as HTMLElement | null;
}
function cardsOf(box: Element): { card: HTMLElement; id: number }[] {
  const seen = new Set<HTMLElement>(), out: { card: HTMLElement; id: number }[] = [];
  for (const a of box.querySelectorAll<HTMLAnchorElement>('a[href*="/catalog/"]')) {
    const id = assetIdOf(a.getAttribute("href"));
    if (!id || a.closest(`[${MARK}]`)) continue;
    const card = a.closest<HTMLElement>('li,[class*="card" i]') ?? a;
    if (!box.contains(card) || card === box || seen.has(card)) continue;
    seen.add(card); out.push({ card, id });
  }
  return out;
}
const totalLine = (box: Element) => [...box.querySelectorAll("span,div,p")].find((e) => !e.closest(`[${MARK}]`) && /^total value\b/i.test(ownText(e) || ""));
/** Robux offered on this side: a number beside a Robux icon that is not inside an item card or the Total Value line. */
function robuxOf(box: Element, cards: HTMLElement[], total: Element | undefined): number {
  const totalRow = total?.parentElement ?? null;
  for (const ic of box.querySelectorAll('[class*="icon-robux"]')) {
    if (cards.some((c) => c.contains(ic)) || ic.closest(`[${MARK}]`) || (totalRow && totalRow.contains(ic))) continue;
    const n = wholeNumber(ic.parentElement?.textContent ?? "");
    if (n !== null) return n;
  }
  return 0;
}

function itemLine(info: ItemInfo, id: number): HTMLElement {
  const bits: (Node | string)[] = [];
  bits.push(h("span", null, "Value ", h("b", null, info.value ? R(info.value) : "none")), h("span", null, "RAP ", h("b", null, info.rap ? R(info.rap) : "?")));
  if (info.demand) bits.push(h("span", { class: "rx-tn-m" }, `Demand ${info.demand}`));
  if (info.trend) bits.push(h("span", { class: "rx-tn-m" }, `Trend ${info.trend}`));
  for (const f of info.flags) bits.push(h("span", { class: "rx-tn-flag", "data-flag": f, title: f === "Projected" ? "Rolimons marks this item as projected: its RAP is being pushed up artificially." : undefined }, f));
  bits.push(h("a", { href: rolimonsItemLink(id), target: "_blank", rel: "noopener noreferrer", onclick: (e: Event) => e.stopPropagation() }, "Rolimons"));
  return h("div", { class: "rx-tn-item", [MARK]: "item" }, ...bits);
}

function paintDetail(root: Element): number[] {
  const heads = sideHeadings(root);
  const give = heads.find((x) => x.side === "give"), get = heads.find((x) => x.side === "get");
  if (!give || !get) return [];
  const boxes = { give: sideBox(give.el, get.el), get: sideBox(get.el, give.el) };
  if (!boxes.give || !boxes.get) return [];
  const ids: number[] = [];
  const sums = {} as Record<"give" | "get", ReturnType<typeof sideSum>>;
  for (const side of ["give", "get"] as const) {
    const box = boxes[side]!;
    const cards = cardsOf(box);
    const infos = cards.map(({ card, id }) => {
      ids.push(id);
      const info = itemInfo(rol.get(id));
      const key = `${id}:${info.value}:${info.rap}`;
      const old = card.querySelector<HTMLElement>(`:scope > [${MARK}=item]`);
      if (rolOk && old?.dataset.k !== key) { const n = itemLine(info, id); n.dataset.k = key; old ? old.replaceWith(n) : card.append(n); }
      return info;
    });
    const total = totalLine(box);
    sums[side] = sideSum(infos, robuxOf(box, cards.map((c) => c.card), total), side === "get");
    if (!rolOk) continue;
    const s = sums[side];
    const tot = h("div", { class: "rx-tn-tot", [MARK]: "tot" },
      h("span", null, "Value ", h("b", null, R(s.value + s.robuxNet))), h("span", null, "RAP ", h("b", null, R(s.rap + s.robuxNet))),
      s.robux ? h("span", { class: "rx-tn-m" }, side === "get" ? `incl. ${R(s.robuxNet)} after Roblox's 30% fee` : `incl. ${R(s.robux)} Robux`) : null);
    swap(box, "tot", tot, () => {
      const row = total && total !== box ? (total.parentElement && total.parentElement !== box ? total.parentElement : total) : null;
      if (row) row.after(tot); else box.append(tot);
    });
  }
  if (rolOk) {
    const o = outcome(sums.give, sums.get, basis, band);
    const res = result(o);
    swap(boxes.get, "res", res, () => boxes.get!.append(res));
  }
  return ids;
}

/** Put our node in, replacing the previous one only when its text changed (no needless DOM churn on every Roblox update). */
function swap(box: Element, kind: string, node: HTMLElement, insert: () => void) {
  const old = box.querySelector<HTMLElement>(`[${MARK}=${kind}]`);
  if (old && old.textContent === node.textContent && old.dataset.verdict === node.dataset.verdict) return;
  old?.remove(); insert();
}

function result(o: Outcome): HTMLElement {
  const word = o.verdict === "win" ? "Win" : o.verdict === "loss" ? "Loss" : o.verdict === "fair" ? "Fair" : "Incomplete prices";
  return h("div", { class: "rx-tn-res", [MARK]: "res", "data-verdict": o.verdict },
    h("span", null, `${word}:`), h("span", { class: "rx-tn-big" }, signed(o.diff, o.pct)),
    h("span", { class: "rx-tn-m" }, `You give ${R(o.gave)} · you get ${R(o.got)} on ${o.basis === "value" ? "Rolimons Value (RAP where there is no Value)" : "RAP"}`));
}

// ── the list ─────────────────────────────────────────────────────────────────
const TAB_SEL = '[role="tab"],button,a';
function tabBar(root: ParentNode): { tabs: Element[]; active: ReturnType<typeof tabType> } | null {
  const tabs = [...root.querySelectorAll(TAB_SEL)].filter((e) => tabType(e.textContent ?? "") && (e.textContent ?? "").trim().length < 12);
  if (tabs.length < 3) return null;
  const on = tabs.find((t) => t.getAttribute("aria-selected") === "true" || t.getAttribute("aria-current") || /\b(active|selected)\b/i.test(t.className)) ?? null;
  return { tabs, active: on ? tabType(on.textContent ?? "") : null };
}
/** The list column: the smallest ancestor of the tab bar that holds pictures outside the tabs and no "Items you ..." heading. */
function listColumn(tabs: Element[]): HTMLElement | null {
  let el: Element | null = tabs[0].parentElement;
  while (el && el !== document.body) {
    if (tabs.every((t) => el!.contains(t)) && [...el.querySelectorAll("img")].some((i) => !tabs.some((t) => t.contains(i)))) return sideHeadings(el).length ? null : (el as HTMLElement);
    el = el.parentElement;
  }
  return null;
}
function listRows(col: HTMLElement, tabs: Element[]): HTMLElement[] {
  const cand = [...col.querySelectorAll<HTMLElement>('[role="button"],[role="option"],[role="listitem"],[role="row"],li,button,a')]
    .filter((e) => !tabs.some((t) => t.contains(e) || e.contains(t)) && !e.closest(`[${MARK}]`) && e.querySelector("img"));
  return cand.filter((e) => !cand.some((o) => o !== e && o.contains(e))); // outermost only
}

const tradeOutcome = new Map<number, Outcome | null>();
async function paintList(col: HTMLElement, tabs: Element[], type: NonNullable<ReturnType<typeof tabType>>) {
  const rows = listRows(col, tabs).slice(0, 25);
  if (!rows.length) return;
  const page = await getTrades(type).catch(() => null);
  if (!page?.data?.length) return;
  const map = matchRows(rows.map((r) => r.textContent ?? ""), page.data);
  for (const [i, id] of map) {
    const row = rows[i];
    if (!tradeOutcome.has(id)) {
      const d = await getTrade(id).catch(() => null);
      const sides = d ? sidesOf(d, myId) : null;
      if (sides) await ensureRol([...sides.mine.userAssets, ...sides.theirs.userAssets].map((a) => a.assetId));
      tradeOutcome.set(id, sides && rolOk ? outcome(
        sideSum(sides.mine.userAssets.map((a) => itemInfo(rol.get(a.assetId), a.recentAveragePrice ?? null)), sides.mine.robux, false),
        sideSum(sides.theirs.userAssets.map((a) => itemInfo(rol.get(a.assetId), a.recentAveragePrice ?? null)), sides.theirs.robux, true), basis, band) : null);
    }
    const o = tradeOutcome.get(id);
    if (!o || !row.isConnected) continue;
    const label = chipLabel(o);
    const old = row.querySelector<HTMLElement>(`[${MARK}=chip]`);
    if (old?.textContent === label) continue;
    const chip = h("span", { class: "rx-tn-chip", [MARK]: "chip", "data-verdict": o.verdict, "data-trade": String(id), title: `${signed(o.diff, o.pct)} on ${o.basis === "value" ? "Rolimons Value" : "RAP"}` }, label);
    old ? old.replaceWith(chip) : row.append(chip);
  }
}

// ── wiring ───────────────────────────────────────────────────────────────────
export async function start(opts: { basis: Basis; band: number }): Promise<void> {
  basis = opts.basis; band = opts.band;
  myId = await viewerId();
  injectStyle("rx-tn-style", CSS);
  // Roblox renders the app after load: look for the tab bar for up to 20 s (twice a second, text checks only), then watch its container.
  let bar: ReturnType<typeof tabBar> = null;
  for (let i = 0; i < 40 && !bar; i++) { bar = tabBar(document.querySelector("#content") ?? document); if (!bar) await new Promise((r) => setTimeout(r, 500)); }
  if (!bar) return;
  let app: Element = bar.tabs[0];
  while (app.parentElement && app.parentElement.id !== "content" && app.parentElement !== document.body) app = app.parentElement;
  let timer = 0, busy = false, again = false;
  const run = async () => {
    if (busy) { again = true; return; }
    busy = true;
    try {
      do {
        again = false;
        const b = tabBar(app);
        const ids = paintDetail(app);
        if (await ensureRol(ids)) paintDetail(app);
        const col = b ? listColumn(b.tabs) : null;
        if (b?.active && col) await paintList(col, b.tabs, b.active);
      } while (again);
    } finally { busy = false; }
  };
  new MutationObserver((recs) => {
    const ours = (n: Node) => n instanceof Element && n.hasAttribute(MARK);
    if (recs.every((r) => r.type === "childList" && [...r.addedNodes, ...r.removedNodes].every(ours))) return; // only our own nodes changed
    clearTimeout(timer); timer = window.setTimeout(() => void run(), 250);
  }).observe(app, { childList: true, subtree: true, characterData: true });
  void run();
}

// ── Trade insights, Completed tab: best and worst trade, net over time (called by content/trades.ts) ──
const sgn = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${R(Math.abs(n))}`;
export function historyParts(points: HistoryPoint[]): Node[] {
  const hs = history(points);
  if (!hs.best || !hs.worst) return [];
  injectStyle("rx-tn-hist", "#rx-trades .rx-spark{display:block;width:100%;height:36px;margin-top:6px;fill:none;stroke-width:2}");
  const { d, zero } = sparkPath(hs.series, 240, 36);
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 240 36"); svg.setAttribute("class", "rx-spark"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", `Net over time: ${sgn(hs.net)}`);
  const up = hs.net >= 0;
  for (const [k, cls, css] of [[`M0 ${zero}H240`, "rx-zero", "var(--rx-line-strong);stroke-width:1;stroke-dasharray:3"], [d, up ? "rx-up" : "rx-dn", up ? "var(--rx-pos)" : "var(--rx-neg)"]]) {
    const p = document.createElementNS(NS, "path"); p.setAttribute("d", k); p.setAttribute("class", cls); p.setAttribute("style", `stroke:${css}`); svg.append(p);
  }
  const who = (p: HistoryPoint) => `${sgn(p.diff!)} with ${p.partner}`;
  return [h("div", null, "Best ", h("b", { class: "rx-chip rx-win" }, who(hs.best)), " · Worst ", h("b", { class: `rx-chip ${hs.worst.diff! < 0 ? "rx-loss" : "rx-fair"}` }, who(hs.worst))), ...(d ? [svg] : [])];
}
