// The Activity page's changes. Each reads the newest list, changes one entry and saves, as one step under the lock everybody uses: two quick
// clicks, the item page and the worker can't undo each other. The account is the one that was shown when the button was pressed.
import { adopt, update, updateFor } from "../../../core/store";
import { addCreator, addFriend, addNames, type Creator, creatorsOf, idsOf, itemsOf, K, keyOf, MAX_CREATORS, MAX_FRIENDS, MAX_ITEMS, NAMES, namesOf, putBack, Refused, type Watch } from "./model";

/** What is no list at all is not "empty": it stays as it is, and the user hears about it. */
const listed = (v: unknown): unknown => { if (v !== undefined && v !== null && !Array.isArray(v)) throw new Refused("The saved list could not be read. Nothing was changed."); return v; };
const change = (uid: number, key: string, run: (now: unknown) => unknown): Promise<void> => updateFor(uid, [key], (have) => ({ [key]: run(listed(have[key])) })).then(() => {});
export type Back = () => Promise<void>;

export async function watchFriend(uid: number, usePins: () => boolean, who: { id: number; n: string; u: string }): Promise<void> {
  await updateFor(uid, [K.friends, K.pins], (have) => ({ [K.friends]: addFriend(idsOf(listed(have[K.friends])), idsOf(have[K.pins]), usePins(), who.id) }));
  // only a nicer label: not knowing it is no reason to say the choice was not saved
  if (who.n || who.u) await update([NAMES], (have) => ({ [NAMES]: addNames(namesOf(have[NAMES]), [who]) })).catch(() => {});
}
/** Take one entry out. Gives the way to put it back. */
async function take<T>(uid: number, key: string, read: (v: unknown) => T[], max: number, same: (x: T) => boolean): Promise<Back> {
  let at = 0, was: T | undefined;
  await change(uid, key, (now) => { const list = read(now); at = list.findIndex(same); was = list[at]; return list.filter((x) => !same(x)); });
  return async () => { if (was !== undefined) await change(uid, key, (now) => putBack(read(now), was as T, at, max, same)); };
}
export const dropFriend = (uid: number, who: number): Promise<Back> => take(uid, K.friends, idsOf, MAX_FRIENDS, (x) => x === who);
export const dropItem = (uid: number, w: Pick<Watch, "id" | "type">): Promise<Back> => take(uid, K.items, itemsOf, MAX_ITEMS, (x) => keyOf(x) === keyOf(w));
export const dropCreator = (uid: number, c: Pick<Creator, "id" | "type">): Promise<Back> => take(uid, K.creators, creatorsOf, MAX_CREATORS, (x) => keyOf(x) === keyOf(c));
export const setTarget = (uid: number, w: Pick<Watch, "id" | "type">, target: number | null): Promise<void> => change(uid, K.items, (now) => itemsOf(now).map((x) => (keyOf(x) === keyOf(w) ? { ...x, target } : x)));
export const watchCreator = (uid: number, c: Creator): Promise<void> => change(uid, K.creators, (now) => addCreator(creatorsOf(now), c));
/** The name came later than the entry. */
export const nameCreator = (uid: number, c: Creator, name: string): Promise<void> => change(uid, K.creators, (now) => creatorsOf(now).map((x) => (keyOf(x) === keyOf(c) && !x.name ? { ...x, name } : x)));
export const wipe = (uid: number, key: typeof K.log | typeof K.alerts): Promise<void> => updateFor(uid, [key], () => ({ [key]: null })).then(() => {});
/** Lists from before 0.8.0 kept them per account go to the signed-in one, once. The marks and keys are 0.8.0's. */
export async function adoptOld(uid: number): Promise<void> {
  await adopt(uid, "nt", ["pres", "lastSeen", "log", "seen", "seen.t", "seen.i", "friends", "trades", "items", "isnap"].map((k) => `rx.nt.${k}`));
  await adopt(uid, "fr", ["roxtra.friends.pins", "roxtra.friends.track"]);
}
