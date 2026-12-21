// Reads together, everything that changes something alone. Built on the account switcher's own queue, which only knows "alone": the first
// reader takes it for the whole group and the last one gives it back. So no request is ever in flight while the login is swapped.
import { serialAccountOp } from "./accounts";

const WIDTH = 6, GROUP_MS = 5_000; // after 5 s a group takes no new readers, so a switch in the browser is never kept waiting by a busy chat
type Group = { ready: Promise<void>; members: number; end(): void; began: number; age: number };
let group: Group | null = null, age = 0; // age: how many writes were ever queued

export function alone<T>(run: () => Promise<T>): Promise<T> {
  age++; // readers from now on wait behind this
  return serialAccountOp(run);
}
/** The newest group while it still takes readers, else a new one at the end of the queue. */
function join(): Group {
  if (!group || group.age !== age || (group.began && Date.now() - group.began > GROUP_MS)) {
    let end!: () => void, begin!: () => void;
    const over = new Promise<void>((r) => { end = r; }), ready = new Promise<void>((r) => { begin = r; });
    const mine: Group = group = { ready, members: 0, began: 0, age, end: () => { if (group === mine) group = null; end(); } };
    void serialAccountOp(() => { mine.began = Date.now(); begin(); return over; });
  }
  group.members++;
  return group;
}

let active = 0;
const line: (() => void)[] = [];
const slot = async () => { if (active >= WIDTH) await new Promise<void>((go) => line.push(go)); else active++; };
const freeSlot = () => { const next = line.shift(); if (next) next(); else active--; };

/** A reader's place. `fetching(run)` holds it while a request is out; `pause` gives it back once nothing is out, and the next request takes it again. */
export type Place = { fetching<T>(run: () => Promise<T>): Promise<T>; pause(ms: number): Promise<void> };
export async function together<T>(run: (place: Place) => Promise<T>): Promise<T> {
  let held: Group | null = null, taking: Promise<void> | null = null, out = 0, paused = 0;
  const take = async () => { while (!held) await (taking ??= (async () => { await slot(); const g = join(); await g.ready; held = g; taking = null; })()); };
  const give = () => { if (!held) return; const g: Group = held; held = null; if (--g.members === 0) g.end(); freeSlot(); };
  const rest = () => { if (paused > 0 && out === 0) give(); };
  try {
    await take();
    return await run({
      async fetching(one) { out++; try { await take(); return await one(); } finally { out--; rest(); } },
      async pause(ms) { paused++; rest(); try { await new Promise((r) => setTimeout(r, ms)); } finally { paused--; } },
    });
  } finally { if (taking) await taking; give(); }
}
