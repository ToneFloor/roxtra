// Between small code that is there from the start and heavy parts that arrive on the first hover or focus. A press that is faster waits here.
import type { Game } from "../public";

type Door<T> = { /** null when the part leaves. */ set(d: T | null): void; get(): Promise<T> };
function door<T>(late: string): Door<T> {
  let open: T | null = null;
  const waiting = new Set<(d: T) => void>();
  return {
    set(d) { open = d; if (d) for (const go of [...waiting]) go(d); },
    get: () => open ? Promise.resolve(open) : new Promise((resolve, reject) => {
      const go = (d: T) => { clearTimeout(timer); waiting.delete(go); resolve(d); };
      const timer = setTimeout(() => { waiting.delete(go); reject(new Error(late)); }, 8000);
      waiting.add(go);
    }),
  };
}
/** windows.feature.ts, on [data-rx-lists] */
export type Lists = { /** Settles once the popover stands, or rejects. */ add(anchor: HTMLElement, game: Game): Promise<void>; block(): void; playlists(): void; hidden(anchor: HTMLElement): void };
export const lists = door<Lists>("Couldn't load your lists. Try again.");
/** charts/tools.feature.ts, on [data-rx-tools] */
export type Tools = { filter(anchor: HTMLElement): void };
export const tools = door<Tools>("Couldn't load the filter. Try again.");
export const LISTS = "data-rx-lists", TOOLS = "data-rx-tools";
