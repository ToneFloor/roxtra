// Equal reads that run at the same time share one request, and a chat that asks again within 15 s gets the same answer (unless the action is
// marked live in the helper's READS table). Any write or login change empties it. Price checks before a payment never come through here.
import { keeps } from "./calls";
import { isObj, stable } from "./value";

const KEEP = 15_000, MAX = 100;
const kept = new Map<string, { at: number; value: unknown }>(), flying = new Map<string, Promise<unknown>>();
let age = 0;
/** Before and after anything that changes something, so no read from around it survives. */
export const invalidate = (): void => { age++; kept.clear(); flying.clear(); };

export async function cachedRead<T extends { ok: boolean }>(op: string, params: unknown, mark: string | null, run: () => Promise<T>): Promise<T> {
  if (!mark || !keeps(op, params) || (isObj(params) && params.savedAccounts === true)) return run();
  const key = `${mark}\0${op}\0${stable(params)}`, hit = kept.get(key);
  if (hit && Date.now() - hit.at < KEEP) return hit.value as T;
  const same = flying.get(key);
  if (same) return same as Promise<T>;
  const born = age;
  const job: Promise<T> = run().then((v) => {
    if (v.ok && born === age) { kept.set(key, { at: Date.now(), value: v }); if (kept.size > MAX) kept.delete(kept.keys().next().value!); }
    return v;
  }).finally(() => { if (flying.get(key) === job) flying.delete(key); }); // after a write a newer read may stand here: leave it
  flying.set(key, job);
  return job;
}
