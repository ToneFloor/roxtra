// This area's saved data. Every change is "read, change, save" under one lock over all tabs, so two tabs never lose each other's edit.
// What can't be read is left alone and the edit is refused: it is never replaced by an empty one.
import type { Ctx } from "../../core";

export class Unreadable extends Error { override name = "Unreadable"; }
export function mine(key: string, uid: number | null): string {
  if (!uid || !Number.isSafeInteger(uid) || uid < 1) throw new Unreadable("Nobody is signed in");
  return `${key}@${uid}`;
}
const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
/** undefined when nothing was saved yet. Rejects when it can't be read, or holds something we never save. */
export async function saved(key: string): Promise<Record<string, unknown> | undefined> {
  const v: unknown = (await chrome.storage.local.get(key))[key];
  if (v !== undefined && !isRecord(v)) throw new Unreadable("Saved data has another shape");
  return v;
}
/** `edit` gets what is saved now. The same object back, or null, saves nothing. Resolves to what is saved after it. */
export function change<T extends object>(key: string, clean: (raw: Record<string, unknown> | undefined) => T, edit: (now: T) => T | null): Promise<T> {
  return navigator.locks.request(key, { signal: AbortSignal.timeout(5000) }, async () => {
    const now = clean(await saved(key)), next = edit(now);
    if (!next || next === now) return now;
    await chrome.storage.local.set({ [key]: next });
    return next;
  }) as Promise<T>;
}
/** `run` after a change in any tab, this one too. */
export function onSaved(ctx: Pick<Ctx, "undo">, key: string, run: (raw: unknown) => void): void {
  const heard = (c: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === "local" && c[key]) run(c[key].newValue); };
  chrome.storage.onChanged.addListener(heard);
  ctx.undo(() => chrome.storage.onChanged.removeListener(heard));
}
