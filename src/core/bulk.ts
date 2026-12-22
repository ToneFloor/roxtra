// Many account changes in a row: unfriend, unblock, leave, decline. One run at a time for an account, over all tabs, the list is fixed when it starts, and Stop is
// checked before every single request (plan decision 20).
import { alone } from "./alone";
import { sleep, type Life, type Outcome } from "./net";

export type BulkResult<T> = { readonly item: T; readonly outcome: Outcome<unknown> };

/** `step` does one item, with write(). A rate limit waits and tries that item again, up to three times; nothing else is ever repeated.
 *  Ends early when `life` ends: what is not in the result was not sent. null: another run is still going for `as`, here or in another tab. */
export function bulk<T>(life: Life, list: readonly T[], step: (item: T) => Promise<Outcome<unknown>>, o: { as: number; gap: number; onResult?(r: BulkResult<T>, done: number, total: number): void; onWait?(seconds: number): void }): Promise<BulkResult<T>[] | null> {
  const items = [...list], out: BulkResult<T>[] = [];
  return alone(`account@${o.as}`, async () => { try {
    for (const [i, item] of items.entries()) {
      let outcome: Outcome<unknown> | undefined;
      for (let tries = 0; tries < 4; tries++) {
        if (i || tries) await sleep(life, o.gap);
        if (life.signal.aborted) return out;
        outcome = await step(item);
        if (outcome.state !== "refused" || outcome.why !== "rate" || tries === 3) break;
        const wait = Math.min(outcome.retryAfter ?? 30, 300);
        o.onWait?.(wait);
        await sleep(life, wait * 1000);
      }
      if (!outcome || (outcome.state === "refused" && outcome.why === "cancelled")) return out;
      const r = { item, outcome };
      out.push(r); o.onResult?.(r, i + 1, items.length);
      if (outcome.state === "refused" && (outcome.why === "account" || outcome.why === "challenge")) return out; // every next one would fail the same way
    }
    return out;
  } catch (e) {
    if ((e as Error).name === "AbortError") return out;
    throw e;
  } });
}
