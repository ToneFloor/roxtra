// Roblox's trades page and the window where an offer is made: tabs, rows, both sides of a trade. By Roblox's own class names, which are the same in
// every language. It changes nothing. When Roblox changes the page nothing is found, and that is right: no mark is better than a wrong one.
import { itemIn, LISTS, userIn, wholeNumber, type TradeList } from "./reading";

export const MARK = "data-rx-tn", ROW = "data-rx-trade";
/** `id` 0: something is there, and its link can't be read. `rap`: only where an offer is made. */
export type Card = { el: HTMLElement; id: number; rap: number | null };
/** `robux`: in an opened trade what is left after the fee, in an offer that is being made what was typed. 0: none. null: it can't be read. */
export type PageSide = { box: HTMLElement; cards: Card[]; bundles: Card[]; robux: number | null };
/** `who`: the partner's user id. `row`: the trade's row, when the list stands beside it. */
export type Opened = { give: PageSide; get: PageSide; who: number | null; row: Element | null };
export type Tabs = { els: Element[]; open: TradeList | null };
export type ListRow = { el: HTMLElement; partner: number };

let last: TradeList | null = null; // on a phone the opened trade stands in the place of the list: it is from the tab that was open then
export function tabsIn(root: ParentNode = document): Tabs {
  const els = [...root.querySelectorAll(".trade-filter-chips button[aria-pressed]")], on = els.flatMap((e, i) => (e.getAttribute("aria-pressed") === "true" ? [i] : []));
  if (els.length) last = els.length === LISTS.length && on.length === 1 ? LISTS[on[0]!]! : null;
  return { els: els.length === LISTS.length ? els : [], open: last };
}
/** One without a link to its partner is left out, as in our own lists: Roblox names nobody there. */
export const rowsIn = (root: ParentNode = document): ListRow[] => [...root.querySelectorAll<HTMLElement>(".trade-row")].flatMap((el) => {
  const partner = userIn(el.querySelector(".avatar-card-link"));
  return partner ? [{ el, partner }] : [];
});
/** The user's own side is always the first of the two. */
export function openedTrade(root: ParentNode = document): Opened | null {
  const [give, get, ...more] = root.querySelectorAll<HTMLElement>(".trade-list-detail-offer,.trade-request-window-offer");
  return give && get && !more.length ? { give: sideOf(give), get: sideOf(get), who: userIn(root.querySelector("a.paired-name")), row: root.querySelector(".trade-row.selected") } : null;
}
const EMPTY = ".blank-item,.draggable-border";
function sideOf(box: HTMLElement): PageSide {
  const side: PageSide = { box, cards: [], bundles: [], robux: robuxIn(box) };
  for (const el of box.querySelectorAll<HTMLElement>(".trade-item-card,.trade-request-item")) {
    const a = el.querySelector('a[href*="/catalog/"],a[href*="/bundles/"]'), { id, bundle } = itemIn(a);
    if (a || !(el.matches(EMPTY) || el.querySelector(EMPTY))) (bundle ? side.bundles : side.cards).push({ el, id, rap: wholeNumber(el.querySelector(".item-value .text-robux")?.textContent) });
  }
  return side;
}
function robuxIn(box: HTMLElement): number | null {
  if (box.matches(".trade-request-window-offer")) { const typed = box.querySelector<HTMLInputElement>("input[name=robux]")?.value.trim(); return typed === "" ? 0 : wholeNumber(typed); }
  // "Total Value" has a line of the same form, and another icon
  const line = [...box.querySelectorAll(".robux-line")].find((l) => l.querySelector(".icon-robux-gray-16x16"));
  return line ? wholeNumber(line.querySelector(".robux-line-value")?.textContent) : 0;
}
/** Behind the row's date: at the end of the line it stands in, or right after it. Roblox's date floats to the right, so there the chip has a line of its own under the status. */
export function chipPlace(row: HTMLElement): { at: Element; where: "beforeend" | "afterend" } | null {
  const date = row.querySelector(".trade-sent-date");
  let line: Element | null = null;
  for (let e = date?.parentElement; e && row.contains(e); e = e.parentElement) { const s = getComputedStyle(e); if (s.display.includes("flex") && s.flexDirection === "row" && s.flexWrap === "nowrap") line = e; }
  return line ? { at: line, where: "beforeend" } : date && { at: date, where: "afterend" };
}
