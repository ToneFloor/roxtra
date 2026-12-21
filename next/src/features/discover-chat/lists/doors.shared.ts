// Between the small public file and the windows (windows.feature.ts), which arrive on the first hover or focus.
import type { Game } from "../public.shared";

export type Doors = { add(anchor: HTMLElement, game: Game): void; block(): void };
let open: Doors | null = null;
const waiting = new Set<(d: Doors) => void>();

export function setDoors(d: Doors | null): void {
  open = d;
  if (d) for (const go of [...waiting]) go(d);
}
/** The windows, once they are here. */
export const doors = (): Promise<Doors> => open ? Promise.resolve(open) : new Promise((resolve, reject) => {
  const go = (d: Doors) => { clearTimeout(timer); waiting.delete(go); resolve(d); };
  const timer = setTimeout(() => { waiting.delete(go); reject(new Error("Your lists did not load. Try again.")); }, 8000);
  waiting.add(go);
});
