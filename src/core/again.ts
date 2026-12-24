// Asking again after a lost answer: for a feature that could not start, and for a part of one.
import { report } from "./dom";

export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const AGAIN = [15_000, 60_000];
/** No answer, a busy Roblox or a file that did not come: mostly over a moment later. A clear no (4xx) stays a no. */
export const passes = (e: unknown): boolean => {
  const { name, status = 0 } = e as { name?: string; status?: number };
  return name !== "AbortError" && !(status > 399 && status < 500 && status !== 429);
};
/** What Roblox says of a picture or model it is still drawing: ask again. */
export const isDrawing = (state: unknown): boolean => state === "Pending" || state === "TemporarilyUnavailable";
/** A listener on the document that comes before Roblox's. */
export const doc = <K extends keyof DocumentEventMap>(type: K, run: (e: DocumentEventMap[K]) => void) => {
  document.addEventListener(type, run, true);
  return () => document.removeEventListener(type, run, true);
};
/** Now, or when this tab is looked at again. */
export const shown = (run: () => void): (() => void) => {
  if (!document.hidden) { run(); return () => {}; }
  const off = doc("visibilitychange", () => { if (!document.hidden) { off(); run(); } });
  return off;
};
/** The user comes back to this page, from another tab or from a window or game in front of it: a good moment to ask again. Once, unless `run` gives true.
 *  Not within `ms` of the last time: then when that is over, because what changed out there must not stay unseen. */
export const back = (run: () => unknown, signal?: AbortSignal, ms = 60_000): void => {
  if (signal?.aborted) return;
  let from = Date.now() + ms, away = document.hidden || !document.hasFocus(), soon: ReturnType<typeof setTimeout> | undefined;
  const hear = (on: "addEventListener" | "removeEventListener") => { for (const t of ["focus", "blur", "visibilitychange"]) window[on](t, here); };
  const end = () => { hear("removeEventListener"); clearTimeout(soon); };
  const look = () => {
    clearTimeout(soon);
    const left = from - Date.now();
    if (document.hidden) return; // the next return
    if (left > 0) { soon = setTimeout(look, left); return; }
    from = Date.now() + ms; if (!run()) end();
  };
  const here = (e: Event) => { if (document.hidden || e.type === "blur") away = true; else if (away) { away = false; look(); } }; // one return says it twice: the tab is seen, the window has the focus
  hear("addEventListener"); signal?.addEventListener("abort", end);
};
/** See Ctx.again. */
export async function again({ signal }: { signal: AbortSignal }, name: string, go: () => Promise<unknown>): Promise<void> {
  for (const ms of [...AGAIN, 0]) {
    try { await go(); return; } catch (e) {
      if (signal.aborted) return;
      const over = !passes(e);
      if (over || !ms) { report(name, e); if (!over) back(() => void again({ signal }, name, go), signal); return; }
    }
    await Promise.race([wait(ms), new Promise((stop) => signal.addEventListener("abort", stop))]); // a closed window is let go of at once
    await new Promise<void>((next) => { shown(next); });
    if (signal.aborted) return;
  }
}
