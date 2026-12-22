// One Roblox answer that several features show and that must stay fresh: one read for all of them, as often as the most eager one asks.
import type { Ctx } from "../../../core";

type Life = Pick<Ctx, "every" | "undo" | "signal">;
export type Feed<T, C extends Life = Ctx> = {
  readonly value: T | null;
  /** `run` with the value now and after every read. `every` 0: read once, then only listen. Everything ends with `ctx`. */
  follow(ctx: C, every: number, run: (v: T) => void): void;
};
const RETRY = 15_000;

/** `get` reads and checks; it rejects when the answer is unreadable. A failed read keeps the last value. */
export function feed<C extends Life, T>(get: (ctx: C, maxAge: number) => Promise<T>, now: () => number = Date.now): Feed<T, C> {
  type Reader = { ctx: C; load(): void };
  const readers = new Set<Reader>(), runs = new Set<(v: T) => void>();
  let value: T | null = null, started = -Infinity, busy = false, fails = 0;

  const load = async (ctx: C, maxAge: number): Promise<void> => {
    if (busy || ctx.signal.aborted || (value !== null && now() - started < maxAge)) return;
    busy = true; started = now();
    try {
      const v = await get(ctx, maxAge);
      value = v; fails = 0; busy = false;
      for (const run of [...runs]) run(v);
    } catch {
      busy = false;
      if (value !== null) return; // the next turn tries again
      const next = [...readers].find((r) => !r.ctx.signal.aborted);
      if (!next) return;
      if (ctx.signal.aborted) { next.load(); return; } // the reader left in the middle: the next one takes over at once
      const stop = next.ctx.every(Math.min(4, 2 ** fails++) * RETRY, () => { stop(); next.load(); });
    }
  };
  return {
    get value() { return value; },
    follow(ctx, every, run) {
      const maxAge = every ? every - 5000 : 5 * 60_000, me: Reader = { ctx, load: () => void load(ctx, maxAge) };
      readers.add(me); runs.add(run);
      ctx.undo(() => { readers.delete(me); runs.delete(run); });
      if (value !== null) run(value);
      me.load();
      if (every) ctx.every(every, me.load);
    },
  };
}
