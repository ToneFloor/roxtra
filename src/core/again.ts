// Asking again after a lost answer: for a feature that could not start, and for a part of one.
import { report } from "./dom";

export const AGAIN = [15_000, 60_000];
/** No answer, a busy Roblox or a file that did not come: mostly over a moment later. A clear no (4xx) stays a no. */
export const passes = (e: unknown): boolean => {
  const { name, status = 0 } = e as { name?: string; status?: number };
  return name !== "AbortError" && !(status > 399 && status < 500 && status !== 429);
};
/** What Roblox says of a picture or model it is still drawing: ask again. */
export const isDrawing = (state: unknown): boolean => state === "Pending" || state === "TemporarilyUnavailable";
/** The user comes back to this tab, a minute from now at the earliest: a good moment to ask again for what we gave up. */
export const back = (run: () => void, signal?: AbortSignal): void => {
  const from = Date.now() + 60_000, done = new AbortController();
  document.addEventListener("visibilitychange", () => { if (document.hidden || Date.now() < from) return; done.abort(); run(); }, { signal: signal ? AbortSignal.any([signal, done.signal]) : done.signal });
};
/** See Ctx.again. */
export async function again({ signal }: { signal: AbortSignal }, name: string, go: () => Promise<unknown>): Promise<void> {
  for (const ms of [...AGAIN, 0]) {
    try { await go(); return; } catch (e) {
      if (signal.aborted) return;
      const over = !passes(e);
      if (over || !ms) { report(name, e); if (!over) back(() => void again({ signal }, name, go), signal); return; }
    }
    await new Promise((next) => setTimeout(next, ms));
    while (document.hidden && !signal.aborted) await new Promise((next) => document.addEventListener("visibilitychange", next, { once: true, signal }));
    if (signal.aborted) return;
  }
}
