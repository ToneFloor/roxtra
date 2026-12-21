// The one file other areas may import from the item pages. Nothing runs on import.
//
// A row in the ROXTRA card on /catalog/<id> and /bundles/<id> (Watch, Wear):
//   const host = itemRow(ctx, "watch");                          // when you have something to show, or a skeleton of the same height
//   mount(host, { signal: ctx.signal }).box.append(control.el);
// The card, the label on the left, the order and the place on the page are done here, whoever comes first. The row goes when your feature stops.
//
// The value card and the chart of a Limited:
//   whenMarket(ctx, (m) => { mount(m.card, ...); mount(m.chart, ...); });
import { h, type Ctx } from "../../core";

export type { ItemDetails, ItemRef, ItemType } from "./parse";
export type { Recent } from "./recent";
/** Links and paths to an item; a typed price; one checked item out of a catalog answer (null when it has another shape). */
export { cardItem, itemHref, itemKey, parseDetails, parsePrice } from "./parse";
/** The recently viewed items of an account, newest first. Rejects when what is stored can't be read. */
export { readRecent } from "./recent";

// ── the card ──
const ROWS = { market: "", details: "Details", wear: "Avatar", file: "File", watch: "Watch", history: "History" } as const;
export type ItemRow = keyof typeof ROWS;

const CSS = `
:host{display:block;clear:both;container-type:inline-size}
section{margin:16px 0;padding:16px;border-radius:var(--rx-r3,12px);background:var(--rx-surface-1);color:var(--rx-text);font:400 14px/20px var(--rx-font)}
h2{margin:0 0 4px;font:700 20px/26px var(--rx-font);color:var(--rx-text-strong)}
[hidden]{display:none}
div{display:grid;grid-template-columns:76px minmax(0,1fr);gap:12px;padding:12px 0;border-top:1px solid var(--rx-line)}
div.wide{display:block;padding:0 0 12px;border:0}
div:last-child{padding-bottom:0}
b{font-weight:600;line-height:32px;color:var(--rx-text-strong)}
@container (width<600px){div{display:block;padding:12px 0}b{display:block;line-height:24px}}`;

let card: HTMLElement | null = null;
function draw(): HTMLElement {
  const host = h("div", { id: "rx-item" }), title = h("h2", null, "ROXTRA");
  const rows = Object.entries(ROWS).map(([key, label]) => {
    const slot = h("slot", { name: key }), row = h("div", { class: label ? null : "wide", hidden: true }, label ? h("b", null, label) : null, slot);
    slot.addEventListener("slotchange", () => { row.hidden = !slot.assignedElements().length; if (!label) title.hidden = !row.hidden; }); // the market part has a title of its own, as high as this one
    return row;
  });
  host.attachShadow({ mode: "open" }).append(h("style", null, CSS), h("section", { "aria-label": "ROXTRA" }, title, ...rows));
  return host;
}

/** Where the card goes. Signed in, Roblox puts the price chart, "Owned Items" and every reseller in one container: right under the chart, above
 *  the resellers. Signed out, or without that list: after the container. Not a Limited: at the end of the item's details. */
export function cardPlace(): readonly [Element, InsertPosition] | null {
  const box = document.getElementById("asset-resale-data-container"), chart = document.getElementById("price-chart");
  if (!box) { const page = document.querySelector("#item-details-container, #item-container"); return page && [page, "beforeend"]; }
  const list = [...box.querySelectorAll("h1,h2,h3,h4")].find((x) => /^(owned items|resellers)\b/i.test((x.textContent ?? "").trim()));
  let part: Element | undefined = list;
  while (chart && part?.parentElement && part !== box && !part.parentElement.contains(chart)) part = part.parentElement;
  return chart && part && part !== box && !part.contains(chart) ? [part, "beforebegin"] : [box, "afterend"];
}
function putCard(): HTMLElement | null {
  const at = cardPlace();
  card ??= draw();
  if (!at) return card.isConnected ? card : null;
  const [el, where] = at, there = where === "beforebegin" ? el.previousElementSibling : where === "afterend" ? el.nextElementSibling : card.isConnected ? card : null;
  // moving it would drop the focus of someone who is typing in it
  if (there !== card && !(card.isConnected && card.contains(document.activeElement))) el.insertAdjacentElement(where, card);
  return card;
}

export function itemRow(ctx: Ctx, row: ItemRow): HTMLElement {
  const host = h("div", { slot: row });
  ctx.undo(() => { if (card && !card.childElementCount) { card.remove(); card = null; } });
  ctx.place(host, { at: putCard, where: "last" });
  // Roblox draws the resale part later than the rest: then the card moves up to it
  ctx.each("#asset-resale-data-container, #price-chart, #asset-resale-data-container :is(h1,h2,h3,h4)", () => { putCard(); });
  return host;
}

// ── the market part ──
export type MarketPoint = { readonly value: number; readonly date: string };
/** What the item page already knows about a Limited. `card` and `chart` are empty elements for `mount()`; they are gone when the page changes. */
export type Market = {
  readonly id: number; readonly collectibleItemId: string | null; readonly name: string;
  readonly rap: number | null; readonly lowest: number | null;
  /** Oldest first. */ readonly prices: readonly MarketPoint[]; readonly volumes: readonly MarketPoint[];
  readonly card: HTMLElement; readonly chart: HTMLElement;
};
let market: Market | null = null;
const waiting = new Set<(m: Market) => void>();
/** `run` once, now or as soon as the market part is there. Never on items that are not Limited. */
export function whenMarket(ctx: Ctx, run: (m: Market) => void): void {
  if (market) return run(market);
  waiting.add(run);
  ctx.undo(() => { waiting.delete(run); });
}
/** For the item pages only. */
export function openMarket(ctx: Ctx, m: Market): void {
  market = m;
  ctx.undo(() => { if (market === m) market = null; });
  const all = [...waiting]; waiting.clear();
  for (const run of all) run(m);
}
