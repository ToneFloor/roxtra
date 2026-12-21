// This area's saved lists, one key per account. Every change is made on what is saved now (the core's store), so two tabs never lose each
// other's edit. What has a shape we never save is left alone: the change is refused, never replaced by an empty one.
import { adopt, readFor, updateFor, watchFor } from "../../core/store";

export class Unreadable extends Error { override name = "Unreadable"; }
type Raw = Record<string, unknown> | undefined;
const record = (v: unknown): Raw => {
  if (v !== undefined && (v === null || typeof v !== "object" || Array.isArray(v))) throw new Unreadable("Saved data has another shape");
  return v as Raw;
};
/** undefined when nothing was saved yet. `group`: 0.8.0's name for its one-time move of what was saved before accounts existed. */
export async function saved(uid: number, key: string, group?: string): Promise<Raw> {
  if (group) await adopt(uid, group, [key]);
  return record((await readFor(uid, [key]))[key]);
}
/** `edit` gets what is saved now and may run twice. The same object back, or null, saves nothing. Resolves to what is saved after it.
 *  `group`: as in saved(). When that move fails nothing is written, or the old data would never move. */
export async function change<T extends object>(uid: number | null, key: string, clean: (raw: Raw) => T, edit: (now: T) => T | null, group?: string): Promise<T> {
  if (!uid) throw new Unreadable("Nobody is signed in");
  if (group) await adopt(uid, group, [key]);
  let out!: T;
  await updateFor(uid, [key], (have) => {
    const now = clean(record(have[key])), next = edit(now);
    out = next ?? now;
    return !next || next === now ? null : { [key]: next };
  });
  return out;
}
/** `run` after a change in any tab, this one too. */
export const onSaved = (ctx: { undo(run: () => void): void }, uid: number, key: string, run: (raw: unknown) => void): void => ctx.undo(watchFor(uid, [key], (now) => run(now[key])));
