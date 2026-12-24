// What the user set for the cards on this page (order, filter, hidden) and putting it on them. Roblox's cards are never moved or removed in the
// page: the order is CSS `order`, hiding is an attribute. Shared by the bar, its menus and the cards.
import { many } from "../../../core/format";
import type { HiddenState, Maker } from "../lists/hidden";
import { blockedBy } from "../lists/hidden";
import { nameOf, percentOf, playersOf, UNIT, universeOf } from "./gamecard.shared";
import { isFiltering, likePercent, NO_FILTER, orderCards, passes, type Dir, type Filter, type Sort, type Votes } from "./rules";

export const HIDDEN = "data-rx-hide", OFF = "data-rx-off";
export type View = { sort: Sort; dir: Dir; filter: Filter };
export const START: View = { sort: "default", dir: "desc", filter: NO_FILTER };
type Move = (parent: HTMLElement, change: () => void) => unknown;

let view = START, hidden: HiddenState | null = null, stuck = 0, frame = 0;
/** The kit's `reorder`, once a tool that carries it is there. */
let move: Move = (_parent, change) => change();
/** Exact ratings are on: a card without votes gets them once it is near the screen, so it must not be hidden before that. */
let rated = false;
export const setRated = (on: boolean): void => { rated = on; };
export const votes = new Map<number, Votes>(), makers = new Map<number, Maker>();
/** Asked, and no votes came (yet): Roblox's own number on the card has to do. Without one it stays hidden behind a minimum rating. */
export const unrated = new Set<number>();
const told = new Set<() => void>();

export const getView = (): View => view;
export const setMove = (m: Move): void => { move = m; };
const active = () => view.sort !== "default" || isFiltering(view.filter);
export const hasCreatorRules = (): boolean => !!hidden?.creators.length;
/** `run` after anything the bar shows has changed. Returns the way to stop. */
export const onView = (run: () => void): (() => void) => { told.add(run); return () => told.delete(run); };
const tell = () => { for (const run of [...told]) run(); };

const cards = () => [...document.querySelectorAll<HTMLElement>(UNIT)];
function isHidden(card: Element): boolean {
  if (!hidden || (!hidden.creators.length && !hidden.keywords.length && !hiddenCount())) return false; // most people hide nothing: don't read 200 cards for it
  const id = universeOf(card);
  return !!id && (id in hidden.items || !!blockedBy(hidden, nameOf(card), makers.get(id)));
}
const mark = (card: Element, name: string, on: boolean) => { if (card.hasAttribute(name) !== on) card.toggleAttribute(name, on); };

const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };
function groups(list: readonly HTMLElement[]): Map<HTMLElement, HTMLElement[]> {
  const out = new Map<HTMLElement, HTMLElement[]>();
  for (const c of list) if (c.parentElement) { const g = out.get(c.parentElement); if (g) g.push(c); else out.set(c.parentElement, [c]); }
  return out;
}
/** Run every change, those on screen last and in motion, so measuring them happens once. */
function put(changes: readonly { parent: HTMLElement; on: boolean; run(): void }[], glide: boolean): void {
  for (const c of changes) if (!glide || !c.on) c.run();
  if (glide) for (const c of changes) if (c.on) move(c.parent, c.run);
}

/** Order and filter on every card. All reading first, then all writing. */
export function apply(glide = false): void {
  cancelAnimationFrame(frame); frame = stuck = 0;
  const on = active(), sorted = view.sort !== "default";
  put([...groups(cards())].map(([parent, list]) => {
    const rows = on ? list.map((c, key) => { const id = universeOf(c), v = rated ? votes.get(id ?? 0) : undefined, own = percentOf(c); return { waits: rated && !!id && !v && !unrated.has(id), key, index: key, name: nameOf(c), players: playersOf(c), ratio: (v && likePercent(v.up, v.down)) ?? own }; }) : [];
    const canOrder = !sorted || /^(inline-)?(flex|grid)$/.test(getComputedStyle(parent).display);
    if (!canOrder) stuck++;
    const at = sorted && canOrder ? new Map(orderCards(rows, view.sort, view.dir).map((key, i) => [key, String(i)])) : null;
    return { parent, on: glide && visible(parent), run: () => list.forEach((c, i) => {
      const order = at?.get(i) ?? "";
      if (c.style.order !== order) c.style.order = order;
      mark(c, OFF, on && !passes(rows[i]!, view.filter, rows[i]!.waits));
    }) };
  }), glide);
  tell();
}
export function setView(next: Partial<View>): void { view = { ...view, ...next }; apply(true); }

/** A card came, or Roblox put another game into it. Runs before it is painted. */
export function meet(card: Element): void {
  mark(card, HIDDEN, isHidden(card));
  frame ||= requestAnimationFrame(() => { frame = 0; if (active()) apply(); else tell(); });
}
export function setHidden(s: HiddenState | null, glide = false): void {
  hidden = s;
  put([...groups(cards())].map(([parent, list]) => { const was = list.map((c) => isHidden(c)); return { parent, on: glide && visible(parent), run: () => list.forEach((c, i) => mark(c, HIDDEN, was[i]!)) }; }), glide);
  tell();
}
export const hiddenCount = (): number => Object.keys(hidden?.items ?? {}).length;

/** "3 filtered out, 2 hidden". Empty when there is nothing to say. */
export function status(): string {
  const all = cards(), hide = new Set(all.filter((c) => c.hasAttribute(HIDDEN)).map(universeOf)).size, off = all.filter((c) => c.hasAttribute(OFF) && !c.hasAttribute(HIDDEN)).length;
  return [off ? `${off} filtered out` : "", hide ? `${hide} hidden` : "", stuck ? `${many(stuck, "row")} can't be sorted` : ""].filter(Boolean).join(", ");
}
/** Everything as Roblox made it. */
export function clear(): void {
  cancelAnimationFrame(frame); frame = stuck = 0; view = START; hidden = null;
  for (const c of cards()) { c.style.order = ""; c.removeAttribute(OFF); c.removeAttribute(HIDDEN); }
}
