// Where Roblox keeps the rows of the Communities list. It draws them flat first and puts them into a nested list a moment later.
import type { Ctx } from "../../core";

export const SIDE = ".groups-list-sidebar", BOX = ".groups-list-items-container", ITEM = ".groups-list-item";

/** Roblox draws a one-row "Primary" list above "My Communities". Only the list with the most rows is arranged: `order` works among siblings only. */
export function biggest(side: HTMLElement, rows: readonly HTMLElement[]): HTMLElement | null {
  const n = new Map<HTMLElement, number>();
  for (const r of rows) if (r.parentElement) n.set(r.parentElement, (n.get(r.parentElement) ?? 0) + 1);
  let best: HTMLElement | null = null;
  for (const [p, c] of n) if (!best || c >= n.get(best)!) best = p;
  return best ?? side.querySelector<HTMLElement>(BOX);
}
/** Roblox's own rows, never ours. */
export const theirRows = (side: HTMLElement): HTMLElement[] => [...side.querySelectorAll<HTMLElement>(ITEM)].filter((r) => !r.closest("[data-rx-row]"));

/** Calls `soon` when rows come, go or change, and when the same rows are moved into a new list: `each` does not report a moved row, but it does report the list. */
export function followRows(ctx: Pick<Ctx, "each">, soon: () => void): void {
  const tell = (el: HTMLElement) => { if (el.closest("[data-rx-row]")) return; soon(); return soon; };
  ctx.each<HTMLElement>(`${SIDE} ${ITEM}`, tell, { attrs: ["href"] });
  ctx.each<HTMLElement>(`${BOX}>div,${BOX}>div>div`, tell);
}

// ── the place of our bar, kept free from the first paint (list.early.ts) when it stood there on the last visit ──
const ROOM = "rx.gl.room", HOLD = "rx-gl-room";
/** `px`: how high the bar is. 0: there is none. */
export function keepRoom(px: number): void { try { if (px) localStorage.setItem(ROOM, String(px)); else localStorage.removeItem(ROOM); } catch { /* blocked: the list moves down when the bar comes */ } }
export function holdRoom(): void {
  let px = 0;
  try { px = Number(localStorage.getItem(ROOM)); } catch { /* blocked */ }
  if (!(px > 0 && px < 200)) return; // the page can write there too
  const el = document.createElement("style");
  el.id = HOLD; el.textContent = `${BOX}::before{content:"";display:block;height:${px}px}`;
  (document.head ?? document.documentElement).append(el);
}
export const freeRoom = (): void => { document.getElementById(HOLD)?.remove(); };
