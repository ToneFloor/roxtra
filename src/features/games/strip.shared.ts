// Between the overview strip and the part that loads when you point at it.
import { compact, type Sample } from "./logic/stats";

export const FIGURES = { playing: "Playing now", visits: "Visits", favorites: "Favorites" } as const;
export type FigureKey = keyof typeof FIGURES;
/** One number of the strip. Plain text until `paint` is replaced by the rolling one. */
export class Figure {
  value: number | null = null;
  paint: (n: number) => void;
  constructor(readonly el: HTMLElement) { this.paint = (n) => { el.textContent = compact(n); }; }
  /** Unknown now: the last known number stays. */
  show(n: number | null): void { if (n === null || n === this.value) return; this.value = n; this.paint(n); }
}
export const figures = new Map<FigureKey, Figure>();
/** Players of this visit, by universe. */
export const sessions = new Map<number, readonly Sample[]>();
