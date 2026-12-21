// A long list the user loads bit by bit: members, audit log. One load at a time; Stop ends it and keeps what is there.
import { isAbort, type Page } from "./api";
import type { Life } from "../../core/net";

export type Pager<T> = {
  readonly all: readonly T[]; readonly busy: boolean; readonly more: boolean; readonly error: unknown;
  /** Up to `pages` more. */ load(pages: number): Promise<void>;
  /** Forget everything and load the first page of `ask`. */ restart(ask: Ask): Promise<void>;
  stop(): void; edit(change: (all: readonly T[]) => readonly T[]): void;
};
type Ask = (life: Life, cursor: string) => Promise<Page>;
/** `gap`: ms between pages when several are loaded, so a big community stays a polite one. */
export function pager<T>(life: Life, o: { read(raw: unknown): T[]; add(have: readonly T[], more: T[]): readonly T[]; gap: number; draw(): void }): Pager<T> {
  let ask: Ask | null = null, all: readonly T[] = [], cursor: string | null = "", busy: AbortController | null = null, error: unknown = null;
  const load = async (pages: number): Promise<void> => {
    if (busy || cursor === null || !ask) return;
    const mine = busy = new AbortController(), run = { signal: AbortSignal.any([life.signal, mine.signal]) }, from = ask;
    error = null; o.draw();
    try {
      for (let p = 0; p < pages && cursor !== null; p++) {
        if (p) { await new Promise((r) => { setTimeout(r, o.gap); }); o.draw(); }
        const now: string = cursor, got: Page = await from(run, now);
        if (mine.signal.aborted) return;
        all = o.add(all, o.read(got.raw));
        cursor = got.next && got.next !== now ? got.next : null; // a cursor that repeats would load the same page for ever
      }
    } catch (e) { if (!isAbort(e) && busy === mine) error = e; }
    finally { if (busy === mine) { busy = null; o.draw(); } }
  };
  const stop = () => { const b = busy; busy = null; b?.abort(); if (b) o.draw(); };
  return {
    get all() { return all; }, get busy() { return !!busy; }, get more() { return cursor !== null; }, get error() { return error; },
    load, stop,
    restart(next) { busy?.abort(); busy = null; ask = next; all = []; cursor = ""; return load(1); },
    edit(change) { all = change(all); o.draw(); },
  };
}
