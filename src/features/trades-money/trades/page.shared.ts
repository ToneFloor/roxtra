// Finding things on Roblox's own trade page. Its class names change, so everything is found by words, links and pictures. Not sure: null.
import { assetIdOf, normName, sideOfHeading, tabType, wholeNumber, type TradeList } from "./reading";

export const MARK = "data-rx-tn";
/** On a row of Roblox's list: which trade it is. hover.feature.ts starts from it. */
export const ROW = "data-rx-trade";
const OURS = `[${MARK}],#rx-trades`;
type SideName = "give" | "get";
const ownText = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
/** An element's own words, or all of them when it has no children. */
const words = (el: Element) => ownText(el) || (el.children.length ? "" : el.textContent ?? "");

// ── the opened trade ──
function headings(root: Element): Partial<Record<SideName | "who", Element>> {
  const out: Partial<Record<SideName | "who", Element>> = {};
  for (const el of root.querySelectorAll("h1,h2,h3,h4,h5,h6,span,div,p,strong")) {
    if (el.children.length > 2 || el.closest(OURS)) continue;
    const t = words(el), side = /^trade with\b/i.test(t) ? "who" : t && t.length < 41 ? sideOfHeading(t) : null;
    if (side) out[side] ??= el;
  }
  return out;
}
/** The biggest box around `head` that doesn't hold the other side. */
function boxAround(head: Element, other: Element): HTMLElement {
  let el = head;
  while (el.parentElement && el.parentElement !== document.body && !el.parentElement.contains(other)) el = el.parentElement;
  return el as HTMLElement;
}
export type Card = { el: HTMLElement; id: number };
function cardsIn(box: Element): Card[] {
  const out = new Map<HTMLElement, Card>();
  for (const a of box.querySelectorAll<HTMLAnchorElement>('a[href*="/catalog/"]')) {
    const id = assetIdOf(a.getAttribute("href")), el = a.closest<HTMLElement>('li,[class*="card" i]') ?? a;
    if (id && !a.closest(OURS) && el !== box && box.contains(el) && !out.has(el)) out.set(el, { el, id });
  }
  return [...out.values()];
}
/** A bundle's card, or its link where there is no card. `id` 0: the link names none, so no record of ours fits it. */
function bundlesIn(box: Element): Card[] {
  const out = new Map<HTMLElement, Card>();
  for (const a of box.querySelectorAll<HTMLElement>('a[href*="/bundles/"]')) {
    const card = a.closest<HTMLElement>('li,[class*="card" i]'), el = card && card !== box && box.contains(card) ? card : a;
    if (!a.closest(OURS) && !out.has(el)) out.set(el, { el, id: Number(/\/bundles\/(\d+)/.exec(a.getAttribute("href") ?? "")?.[1] ?? 0) });
  }
  return [...out.values()];
}
export type PageSide = { box: HTMLElement; cards: Card[]; bundles: Card[]; /** null: there is an amount and it can't be read. */ robux: number | null; /** The amount's words: "10K+". */ says: string };
function sideIn(box: HTMLElement): PageSide {
  const cards = cardsIn(box), bundles = bundlesIn(box), priced = [...cards, ...bundles].map((c) => c.el), line = [...box.querySelectorAll("span,div,p")].find((e) => /^total value\b/i.test(ownText(e)) && !e.closest(OURS)), row = line?.parentElement ?? null;
  const icon = [...box.querySelectorAll('[class*="icon-robux"]')].find((i) => !priced.some((el) => el.contains(i)) && !i.closest(OURS) && !row?.contains(i));
  const says = icon?.parentElement?.textContent ?? "";
  return { box, cards, bundles, robux: icon ? wholeNumber(says) : 0, says };
}
/** The words from "Trade with" to the sides: the partner's names are among them. "": the page doesn't say. */
function partnerIn(head: Element, side: Element): string {
  let all = head.parentElement;
  while (all && !all.contains(side)) all = all.parentElement;
  const kids = [...all?.children ?? []], at = (el: Element) => kids.findIndex((k) => k.contains(el));
  return kids.slice(at(head), at(side)).map(rowText).join(" ").replace(/^.*?\btrade with\b/is, "").trim();
}
/** `who`: words with the partner's names, "" when the page doesn't say. */
export type Opened = Record<SideName, PageSide> & { who: string };
export function openedTrade(app: Element): Opened | null {
  const { give, get, who } = headings(app);
  if (!give || !get) return null;
  const mine = sideIn(boxAround(give, get));
  return { give: mine, get: sideIn(boxAround(get, give)), who: who ? partnerIn(who, mine.box) : "" };
}
const inRow = (el: Element) => { const c = getComputedStyle(el); return c.display.includes("grid") || (c.display.includes("flex") && !c.flexDirection.startsWith("column")); };
/** Where a card as wide as both sides goes. In their shared box when that stacks its children, else after it. */
export function under(o: Record<SideName, PageSide>): { at: Element; where: "last" | "after" } {
  let both: Element | null = o.give.box;
  while (both && !both.contains(o.get.box)) both = both.parentElement;
  if (!both || both === document.body) return { at: o.get.box, where: "last" };
  if (!inRow(both)) return { at: both, where: "last" };
  const above = both.parentElement;
  return above && above !== document.body && !inRow(above) ? { at: both, where: "after" } : { at: o.get.box, where: "last" };
}

// ── the list ──
/** All words in a row, with a space between two elements: Roblox writes "<span>Bob</span><span>Pending</span>", and "BobPending" is nobody's name. */
export const rowText = (el: Node): string => [...el.childNodes].map((n) => (n.nodeType === 3 ? n.textContent ?? "" : rowText(n))).join(" ");
const TABS = '[role="tab"],button,a';
export type Tabs = { els: Element[]; open: TradeList | null };
export function tabsIn(root: ParentNode): Tabs | null {
  const els = [...root.querySelectorAll(TABS)].filter((e) => { const t = (e.textContent ?? "").trim(); return t.length < 12 && tabType(t) && !e.closest(OURS); });
  return els.length < 3 ? null : { els, open: openTab(els) };
}
/** Which tab is open: what it says, a class name, the one that looks different, the address. */
function openTab(tabs: Element[]): TradeList | null {
  const type = (t?: Element) => (t ? tabType(t.textContent ?? "") : null);
  const says = tabs.find((t) => ["aria-selected", "aria-pressed", "aria-current"].some((a) => (t.getAttribute(a) ?? "false") !== "false") || t.hasAttribute("data-selected") || /^(active|open|on)$/.test(t.getAttribute("data-state") ?? ""));
  if (says) return type(says);
  const named = tabs.filter((t) => /active|selected|current/i.test(t.getAttribute("class") ?? ""));
  if (named.length === 1) return type(named[0]);
  const look = tabs.map((t) => { const c = getComputedStyle(t), a = getComputedStyle(t, "::after"); return [c.color, c.fontWeight, c.backgroundColor, c.borderBottomColor, c.borderBottomWidth, c.boxShadow, c.textDecorationLine, c.opacity, a.content, a.backgroundColor, t.children.length].join("|"); });
  const odd = tabs.filter((_, i) => look.filter((l) => l === look[i]).length === 1);
  return odd.length === 1 ? type(odd[0]) : tabType(/received|inbound|sent|outbound|completed|closed|inactive/i.exec(location.hash + location.search)?.[0] ?? "");
}
/** The trade app: the highest box around the tabs inside #content. */
export function appOf(tabs: Tabs): Element {
  let el = tabs.els[0]!;
  while (el.parentElement && el.parentElement.id !== "content" && el.parentElement !== document.body) el = el.parentElement;
  return el;
}
/** Parts of the opened trade: a name in there is no row of the list. */
function openedParts(app: Element, o: Record<SideName, PageSide> | null): Element[] {
  const out: Element[] = o ? [o.give.box, o.get.box] : [];
  for (const el of app.querySelectorAll("h1,h2,h3,h4,h5,h6,span,div,p")) if (el.children.length <= 4 && /^trade with\b/i.test(words(el)) && !el.closest(OURS)) out.push(el.parentElement && el.parentElement !== app ? el.parentElement : el);
  return out;
}
export type ListRow = { el: HTMLElement; name: HTMLElement };
/** How many rows Roblox shows, also those of partners we don't know yet. */
export function rowCount(rows: readonly ListRow[]): number {
  let row = rows[0]?.el;
  if (!row || rows.length < 2) return rows.length;
  while (row.parentElement && !row.parentElement.contains(rows[1]!.el)) row = row.parentElement;
  return [...row.parentElement!.children].filter(rowish).length;
}
const rowish = (el: Element) => !!el.querySelector("img") || [...el.querySelectorAll("*")].filter((e) => !e.children.length && e.textContent?.trim()).length >= 2;
/** The rows, found from the partners' names: the box that has the most children with a name and a picture (or two texts). */
export function rowsIn(app: Element, names: ReadonlySet<string>, tabs: Tabs, o: Record<SideName, PageSide> | null): ListRow[] {
  if (!names.size) return [];
  const parts = openedParts(app, o);
  const hits = [...app.querySelectorAll<HTMLElement>("span,div,p,a,strong,b,h3,h4,h5,h6")].filter((el) => el.children.length <= 2 && names.has(normName(words(el))) && !el.closest(OURS) && !tabs.els.some((t) => t.contains(el)) && !parts.some((p) => p.contains(el)));
  const other = (el: Element) => tabs.els.some((t) => el.contains(t)) || parts.some((p) => el.contains(p) || p.contains(el));
  let best: HTMLElement[] = [], high = Infinity;
  const seen = new Set<Element>();
  for (const hit of hits) {
    const chain: Element[] = [];
    for (let el = hit.parentElement; el && el !== document.body; el = el.parentElement) { chain.push(el); if (el === app) break; }
    for (const [i, el] of chain.entries()) {
      if (seen.has(el)) break;
      seen.add(el);
      const kids = ([...el.children] as HTMLElement[]).filter((k) => hits.some((x) => k.contains(x)) && rowish(k) && !other(k)), depth = chain.length - i;
      if (kids.length >= 2 && (kids.length > best.length || (kids.length === best.length && depth < high))) { best = kids; high = depth; }
    }
  }
  const down = (el: HTMLElement) => { while (el.children.length === 1 && !el.querySelector(":scope > img")) el = el.firstElementChild as HTMLElement; return el; };
  if (!best.length) { // a single row: climb from the name while the box holds nothing else
    const first = hits.find((x) => !other(x));
    let el = first;
    while (el?.parentElement && el.parentElement !== app && !other(el.parentElement)) el = el.parentElement;
    return first && el && el !== first ? [{ el, name: first }] : [];
  }
  return best.map(down).flatMap((el) => { const name = hits.find((x) => el.contains(x)); return name ? [{ el, name }] : []; });
}
/** The highest box around the name that lays its children in a row, so that the chip ends up at the right end of the name's line. */
export function chipPlace(row: ListRow): { el: Element; end: boolean } {
  let best: Element | null = null;
  for (let el: Element | null = row.name; el && row.el.contains(el); el = el.parentElement) { const c = getComputedStyle(el); if (c.display.includes("flex") && !c.flexDirection.includes("column")) best = el; }
  return best ? { el: best, end: true } : { el: row.name.parentElement && row.el.contains(row.name.parentElement) ? row.name.parentElement : row.el, end: false };
}
