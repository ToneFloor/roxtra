// The watch lists, the friend log and the item alerts of one account: reading them and every change to them. For the Watch row and the Activity
// page. The account is always named by the caller, so a change can't land on another one.
import { update, watchFor } from "../../../core/store";
import { posId } from "../lists/clean";
import { change, load } from "../lists/keep";
import { MAX_WATCH, mergeNames, watchList, type LogRow, type Names } from "./friends";
import { addCreator, addWatch, cleanCreators, cleanWatches, itemAlerts, MAX_CREATORS, MAX_ITEMS, removeCreator, removeWatch, type Changed, type Creator, type CreatorType, type ItemAlert, type ItemType, type Watch } from "./items";
import { K } from "./model";
export { parseCreatorInput } from "./items";

export type Activity = { watches: Watch[]; creators: Creator[]; /** Chosen friends; pinned ones come on top while `notify.friendsPinned` is on. */ friends: number[]; /** Oldest first. */ log: LogRow[]; alerts: ItemAlert[] };
export type ActivityOp =
  | { type: "watch"; id: number; item: ItemType; name: string; target?: number | null } | { type: "unwatch"; id: number; item: ItemType }
  | { type: "target"; id: number; item: ItemType; /** Whole Robux, or null for any drop. */ target: number | null }
  | { type: "creator"; id: number; creator: CreatorType; name?: string } | { type: "uncreator"; id: number; creator: CreatorType }
  | { type: "friend"; id: number; name?: string; displayName?: string } | { type: "unfriend"; id: number }
  | { type: "clearLog" } | { type: "clearAlerts" };

const KEYS = [K.items, K.creators, K.extra, K.log, K.alerts];
/** What is no list at all is not "empty": it stays as it is, and the user hears about it. */
const listOf = (v: unknown): unknown[] => { if (v !== undefined && v !== null && !Array.isArray(v)) throw new Error("The saved list couldn't be read. Nothing was changed."); return v as unknown[] ?? []; };
const read = (now: Record<string, unknown>): Activity => ({ watches: cleanWatches(listOf(now[K.items])), creators: cleanCreators(listOf(now[K.creators])), friends: watchList(listOf(now[K.extra]), null, false), log: listOf(now[K.log]) as LogRow[], alerts: itemAlerts(listOf(now[K.alerts]), Date.now()) });

export const readActivity = async (uid: number): Promise<Activity> => read(await load(uid, ...KEYS));
/** `run` after a change from any tab or the background. A list that can't be read is skipped. Returns the way to stop. */
export const onActivity = (uid: number, run: () => void): (() => void) => watchFor(uid, KEYS, run);

const took = <T>(r: Changed<T>, full: string): T[] => { if (!r.ok && r.reason !== "dup") throw new Error(r.reason === "full" ? full : "This can't be watched"); return r.list; };
/** Rejects with a sentence for the user; then nothing was changed. */
export async function changeActivity(uid: number, op: ActivityOp): Promise<Activity> {
  if ("id" in op && !posId(op.id)) throw new Error("This can't be watched");
  const one = (now: Record<string, unknown>): Record<string, unknown> => {
    switch (op.type) {
      case "watch": return { [K.items]: took(addWatch(cleanWatches(listOf(now[K.items])), { id: op.id, type: op.item, name: op.name, target: op.target ?? null }, Date.now()), `You watch ${MAX_ITEMS} items already. Remove one first.`) };
      case "unwatch": return { [K.items]: removeWatch(cleanWatches(listOf(now[K.items])), op.id, op.item) };
      case "target": {
        if (op.target !== null && !(Number.isSafeInteger(op.target) && op.target >= 0)) throw new Error("Enter a whole number of Robux, or nothing for any drop");
        return { [K.items]: cleanWatches(listOf(now[K.items])).map((w) => w.id === op.id && w.type === op.item ? { ...w, target: op.target } : w) };
      }
      case "creator": return { [K.creators]: took(addCreator(cleanCreators(listOf(now[K.creators])), { id: op.id, type: op.creator, ...(op.name ? { name: op.name } : {}) }, Date.now()), `You watch ${MAX_CREATORS} creators already. Remove one first.`) };
      case "uncreator": return { [K.creators]: removeCreator(cleanCreators(listOf(now[K.creators])), op.id, op.creator) };
      case "friend": {
        const have = watchList(listOf(now[K.extra]), null, false);
        if (!have.includes(op.id) && have.length >= MAX_WATCH) throw new Error(`At most ${MAX_WATCH} friends.`);
        return { [K.extra]: have.includes(op.id) ? have : [...have, op.id] };
      }
      case "unfriend": return { [K.extra]: watchList(listOf(now[K.extra]), null, false).filter((id) => id !== op.id) };
      case "clearLog": return { [K.log]: null };
      case "clearAlerts": return { [K.alerts]: null };
    }
  };
  let now!: Activity;
  await change(uid, KEYS, (had) => { const next = one(had); now = read({ ...had, ...next }); return next; }); // not read again after it: that could fail, and what was saved would look refused
  if (op.type === "friend" && op.name) await update([K.names], (have) => ({ [K.names]: mergeNames(have[K.names] as Names ?? {}, { data: [{ id: op.id, name: op.name, displayName: op.displayName || op.name }] }) })).catch(() => {}); // only a name: the background looks it up when it is missing
  return now;
}
