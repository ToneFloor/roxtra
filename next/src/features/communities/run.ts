// Account actions in a row: leaving communities, role changes, exile. One run at a time in the whole browser. The list is fixed when the run
// starts. Stop, the account and the page are checked before every single request. A request that may have worked is never sent again.
export type Status = "done" | "refused" | "unknown" | "skipped";
export type Result<T> = { readonly item: T; readonly status: Status; /** HTTP status of a refusal, else 0. */ readonly code: number };
export type Run<T> = {
  readonly items: readonly T[];
  /** Sends one request. Rejects with { status, retryAfter } when Roblox answered, with anything else when it is not known what happened. */
  readonly send: (item: T) => Promise<unknown>;
  /** Asked right before every request, also after a wait: same account, same community. false ends the run. */
  readonly allowed: () => boolean | Promise<boolean>;
  readonly gap: number;
  readonly stop: AbortSignal;
  readonly step?: (r: Result<T>, n: number) => void;
  readonly wait?: (ms: number, stop: AbortSignal) => Promise<void>;
};
/** Ends early, without an error, when `stop` fires. */
export const pause = (ms: number, stop: AbortSignal): Promise<void> => new Promise((done) => {
  if (stop.aborted) return done();
  const end = () => { clearTimeout(timer); stop.removeEventListener("abort", end); done(); }, timer = setTimeout(end, ms);
  stop.addEventListener("abort", end);
});
const LOCK = "rx.groups.run", TRIES = 4;
/** null: another run is still going, here or in another tab. */
export async function runAll<T>(o: Run<T>): Promise<Result<T>[] | null> {
  return navigator.locks.request(LOCK, { ifAvailable: true }, async (lock) => lock ? each(o) : null);
}
async function each<T>({ items, send, allowed, gap, stop, step, wait = pause }: Run<T>): Promise<Result<T>[]> {
  const out: Result<T>[] = [], fixed = [...items];
  let over = false;
  for (const [n, item] of fixed.entries()) {
    let status: Status = "skipped", code = 0;
    if (!over && n) await wait(gap, stop);
    for (let tries = 1; !over; tries++) {
      if (stop.aborted || !await Promise.resolve().then(allowed).catch(() => false) || stop.aborted) { over = true; break; }
      try { await send(item); status = "done"; break; } catch (e) {
        const { status: s = 0, retryAfter } = (e ?? {}) as { status?: number; retryAfter?: number | null };
        if (s === 429 && tries < TRIES) { await wait(retryAfter && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** tries, stop); continue; }
        status = s >= 400 && s < 500 ? "refused" : "unknown"; code = status === "refused" ? s : 0; // no answer, or a server error: it may have worked
        if (s === 401) over = true;
        break;
      }
    }
    const r = { item, status, code };
    out.push(r); step?.(r, n + 1);
  }
  return out;
}
