// This area's saved lists on top of core/store: cleaned on the way out, and never written over when what is stored can't be read.
import type { Ctx } from "../../core";
import { type Items, readFor, readKeys, update, updateFor, watchFor, watchKeys } from "../../core/store";

export class Unreadable extends Error { override name = "Unreadable"; }
const kind = (v: unknown): string => (Array.isArray(v) ? "list" : typeof v);
/** undefined: nothing stored yet. Anything else has to be the kind of thing we save: this version, a list where we keep a list. Else saving would wipe it. */
export function opened<T>(raw: unknown, clean: (raw: unknown) => T): T {
  if (raw !== undefined && raw !== null && (typeof raw !== "object" || Array.isArray(raw))) throw new Unreadable("Stored data has another shape");
  const now = clean(raw), have = (raw ?? {}) as Record<string, unknown>;
  for (const [key, v] of Object.entries(now as object)) {
    const old = have[key];
    if (old !== undefined && old !== null && (kind(old) !== kind(v) || (key === "v" && old !== v))) throw new Unreadable(`Stored data has another "${key}"`);
  }
  return now;
}
/** `uid` null: data that belongs to no account. */
export const load = async (uid: number | null, key: string): Promise<unknown> => (uid === null ? await readKeys([key]) : await readFor(uid, [key]))[key];
/** `edit` gets what is stored now and returns the new value, or null to leave it. It may run twice, so it only computes. Resolves to what is stored after it. */
export async function change<T>(uid: number | null, key: string, clean: (raw: unknown) => T, edit: (now: T) => T | null): Promise<T> {
  let out!: T;
  const run = (have: Items): Items | null => { const now = opened(have[key], clean), next = edit(now); out = next ?? now; return next === null || next === now ? null : { [key]: next }; };
  await (uid === null ? update([key], run) : updateFor(uid, [key], run));
  return out;
}
/** `run` with the new value after a change in any tab, this one too. */
export const onChange = (ctx: Pick<Ctx, "undo">, uid: number | null, key: string, run: (raw: unknown) => void): void => {
  const go = (now: Items) => run(now[key]);
  ctx.undo(uid === null ? watchKeys([key], go) : watchFor(uid, [key], go));
};
/** Why a change of saved data did not happen, for the user. */
export const sorrySaved = (e: unknown): string => (e instanceof Unreadable ? "Your saved data can't be read, so nothing was changed." : "Couldn't save that. Nothing was changed. Try again.");
