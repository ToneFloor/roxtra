// Reads side by side, everything that changes something alone. The lock is the account switcher's, so no request is out while the login changes.
import { accountsForMcp } from "./accounts";

const WIDTH = 6;
export const alone = <T>(run: () => Promise<T>): Promise<T> => accountsForMcp().alone(run);

let active = 0;
const line: (() => void)[] = [];
const slot = async () => { if (active >= WIDTH) await new Promise<void>((go) => line.push(go)); else active++; };
const freeSlot = () => { const next = line.shift(); if (next) next(); else active--; };
/** Resolves inside the readers' lock, with the way out. */
const enter = () => new Promise<() => void>((inside, failed) => {
  accountsForMcp().together(() => new Promise<void>((leave) => inside(leave))).catch(failed);
});

/** A reader's place. `fetching(run)` holds it while a request is out; `pause` gives it back once nothing is out, and the next request takes it again. */
export type Place = { fetching<T>(run: () => Promise<T>): Promise<T>; pause(ms: number): Promise<void> };
export async function together<T>(run: (place: Place) => Promise<T>): Promise<T> {
  let leave: (() => void) | null = null, taking: Promise<void> | null = null, out = 0, paused = 0;
  const takeOne = async () => { await slot(); try { leave = await enter(); } catch (e) { freeSlot(); throw e; } finally { taking = null; } };
  const take = async () => { while (!leave) await (taking ??= takeOne()); };
  const give = () => { if (!leave) return; leave(); leave = null; freeSlot(); };
  const rest = () => { if (paused > 0 && out === 0) give(); };
  try {
    await take();
    return await run({
      async fetching(one) { out++; try { await take(); return await one(); } finally { out--; rest(); } },
      async pause(ms) { paused++; rest(); try { await new Promise((r) => setTimeout(r, ms)); } finally { paused--; } },
    });
  } finally { if (taking) await (taking as Promise<void>).catch(() => undefined); give(); }
}
