// Asking again after a lost answer: for a feature that could not start, and for a part of one.
import { report } from "./dom";

export const AGAIN = [15_000, 60_000];
/** No answer, a busy Roblox or a file that did not come: mostly over a moment later. A clear no (4xx) stays a no. */
export const passes = (e: unknown): boolean => {
  const { name, status = 0 } = e as { name?: string; status?: number };
  return name !== "AbortError" && !(status > 399 && status < 500 && status !== 429);
};
/** See Ctx.again. */
export async function again({ signal }: { signal: AbortSignal }, name: string, go: () => Promise<unknown>): Promise<void> {
  for (const ms of [...AGAIN, 0]) {
    try { await go(); return; } catch (e) {
      if (signal.aborted) return;
      if (!ms || !passes(e)) { report(name, e); return; }
    }
    await new Promise((next) => setTimeout(next, ms));
    while (document.hidden && !signal.aborted) await new Promise((next) => document.addEventListener("visibilitychange", next, { once: true, signal }));
    if (signal.aborted) return;
  }
}
