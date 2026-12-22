// Which game tiles are hidden, on this page: the stored list plus what was pressed a moment ago. Tiles are marked, never removed: they are Roblox's.
import { changeHidden } from "../../discover-chat/public";
import { lastWins, TILE, tileIds } from "./logic";

export const GONE = "data-rx-gone";
const universeOf = (tile: Element) => tileIds(tile.querySelector('a[href*="/games/"], a[href*="niverseId="]')?.getAttribute("href"), tile.querySelector("a.game-card-link[id]")?.id).universeId;
let stored: ReadonlySet<number> = new Set();
/** `leaving`: these fade out first; their place closes with `change`. */
export type Move = (row: HTMLElement, change: () => void, leaving: HTMLElement[]) => unknown;
const leaving = new Set<Element>(); // on their way out: marked when that is over, not by a save that ends sooner
const wish = new Map<number, boolean>(), saves = new Map<number, (hidden: boolean) => Promise<void>>();
const isGone = (id: number) => !!id && (wish.get(id) ?? stored.has(id));

/** A tile came, or Roblox put another game into it. Runs before it is painted. */
export function mark(tile: Element): void { const on = isGone(universeOf(tile)); if (tile.hasAttribute(GONE) !== on) tile.toggleAttribute(GONE, on); }
/** Rows on screen glide with `move` (the kit's reorder); the rest just changes. */
function markAll(move?: Move): void {
  const rows = new Map<HTMLElement, HTMLElement[]>();
  for (const tile of document.querySelectorAll<HTMLElement>(TILE)) if (tile.parentElement && !leaving.has(tile) && tile.hasAttribute(GONE) !== isGone(universeOf(tile))) rows.set(tile.parentElement, [...rows.get(tile.parentElement) ?? [], tile]);
  for (const [row, tiles] of rows) {
    const r = row.getBoundingClientRect(), change = () => tiles.forEach(mark);
    if (!move || r.bottom <= 0 || r.top >= innerHeight) { change(); continue; }
    const out = tiles.filter((t) => isGone(universeOf(t)));
    for (const t of out) leaving.add(t);
    const end = () => { for (const t of out) { leaving.delete(t); mark(t); } };
    void Promise.resolve(move(row, change, out)).then(end, end);
  }
}
export function setStored(ids: Iterable<number>): void { stored = new Set(ids); markAll(); }
/** Hide a game or bring it back: on the page now, then on the list. Rejects with a sentence, and the tile is as before. */
export async function setGone(g: { universeId: number; name: string }, on: boolean, move: Move): Promise<void> {
  const id = g.universeId;
  let save = saves.get(id);
  if (!save) saves.set(id, save = lastWins((hidden) => changeHidden(hidden ? { type: "hide", universeId: id, name: g.name } : { type: "unhide", universeId: id }), !on)); // the first press is always saved: what this page knows can be old, or gone with the feature
  wish.set(id, on);
  markAll(move);
  try { await save(on); if (wish.get(id) === on) { stored = new Set(on ? [...stored, id] : [...stored].filter((x) => x !== id)); } }
  finally { if (wish.get(id) === on) { wish.delete(id); saves.delete(id); markAll(move); } }
}
export function showAll(): void { stored = new Set(); wish.clear(); saves.clear(); for (const tile of document.querySelectorAll(`[${GONE}]`)) tile.removeAttribute(GONE); }
