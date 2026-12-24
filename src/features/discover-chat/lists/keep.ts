// This area's saved data of one account, on the core's store: the lists from before accounts existed get their owner first, a change that
// changes nothing is not written, and `change` gives back what `edit` returned.
import { adopt, readFor, updateFor, watchFor, type Items } from "../../../core/store";

/** 0.7 saved these without an account: the first account that signs in gets them, once. */
const OLD: Record<string, readonly string[]> = { fr: ["roxtra.friends.pins", "roxtra.friends.track"], dc: ["roxtra.hiddenGames", "roxtra.playlists"], bm: ["roxtra.gameBookmarks"], nt: ["rx.nt.pres", "rx.nt.lastSeen", "rx.nt.log", "rx.nt.seen", "rx.nt.seen.t", "rx.nt.seen.i", "rx.nt.friends", "rx.nt.trades", "rx.nt.items", "rx.nt.isnap"] };
const adopted = new Map<string, Promise<void>>();
const ready = (user: number, keys: readonly string[]) => Promise.all(Object.keys(OLD).filter((g) => keys.some((k) => OLD[g]!.includes(k))).map((g) => {
  let p = adopted.get(g);
  if (!p) { adopted.set(g, p = adopt(user, g, OLD[g]!)); p.catch(() => adopted.delete(g)); }
  return p;
}));

/** What is stored, by plain key, all read at the same moment. A missing key is not in the result. */
export async function load(user: number, ...keys: string[]): Promise<Items> { await ready(user, keys); return readFor(user, keys); }
/** The browser hands a stored object back with its keys sorted, so their order says nothing. */
const text = (v: unknown): string => JSON.stringify(v, (_, x: unknown) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([k], [l]) => k < l ? -1 : 1)) : x);
/** `edit` gets what is stored now and returns what to save (null removes a key), or null to leave everything. When it throws nothing is saved.
 *  It may run twice, so it only computes. */
export async function change<R extends Items | null>(user: number, keys: readonly string[], edit: (now: Items) => R): Promise<R> {
  await ready(user, keys);
  let out!: R;
  await updateFor(user, keys, (now) => {
    out = edit(now);
    const next = Object.entries(out ?? {}).filter(([k, v]) => v === null ? now[k] !== undefined : text(v) !== text(now[k]));
    return next.length ? Object.fromEntries(next) : null; // nothing changed: no write, no tab is woken
  });
  return out;
}
/** `run` with the new value after a change from anywhere. Returns the way to stop. */
export const follow = (user: number, key: string, run: (raw: unknown) => void): (() => void) => watchFor(user, [key], (now) => run(now[key]));
