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
  document.addEventListener(type, run, { capture: true, passive: true });
  return () => document.removeEventListener(type, run, { capture: true });
};
/** Now, or when this tab is looked at again. */
export const shown = (run: () => void): (() => void) => {
  if (!document.hidden) { run(); return () => {}; }
  const off = doc("visibilitychange", () => { if (!document.hidden) { off(); run(); } });
  return off;
};
/** The user comes back to this page, from another tab or from a window or game in front of it, `ms` from now at the earliest: a good moment to ask again. Once, unless `run` gives true.
 *  Up to 10 s too early counts when the pause is over: what changed out there in those seconds must not stay unseen. */
export const back = (run: () => unknown, signal?: AbortSignal, ms = 60_000): void => {
  let from = Date.now() + ms, ran = 0, soon: ReturnType<typeof setTimeout> | undefined;
  const end = () => { off(); removeEventListener("focus", go); clearTimeout(soon); };
  const go = () => {
    const now = Date.now(), left = from - now;
    clearTimeout(soon);
    if (document.hidden || left > 10_000 || now - ran < 1000) return; // one return says both: the tab is seen, the window has the focus
    if (left > 0) { soon = setTimeout(go, left); return; }
    ran = now; from = now + ms; if (!run()) end();
  };
  const off = doc("visibilitychange", go);
  addEventListener("focus", go); signal?.addEventListener("abort", end);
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
