// Saved data of this area in chrome.storage.local. Every change is "read, change, save" under one lock over all open tabs, so two tabs never lose
// each other's edit. Something stored that can't be read is left alone and the edit is refused: it is never replaced by an empty list.
import type { Ctx } from "../../core";

/** Data of one account: "<key>@<user id>". */
export const mine = (key: string, userId: number): string => { if (!(Number.isSafeInteger(userId) && userId > 0)) throw new Error("No account"); return `${key}@${userId}`; };
export class Unreadable extends Error { override name = "Unreadable"; }
/** undefined: nothing stored yet. Anything else has to be the kind of thing we save. */
export function opened<T>(raw: unknown, clean: (raw: unknown) => T): T {
  if (raw !== undefined && (raw === null || typeof raw !== "object" || Array.isArray(raw))) throw new Unreadable("Stored data has another shape");
  return clean(raw);
}
export const load = async (key: string): Promise<unknown> => (await chrome.storage.local.get(key))[key];
/** `edit` gets what is stored now and returns the new value, or null to leave it. Resolves to what is stored after it. Rejects when it can't read or save. */
export function change<T>(key: string, clean: (raw: unknown) => T, edit: (now: T) => T | null): Promise<T> {
  return navigator.locks.request(key, { signal: AbortSignal.timeout(5000) }, async () => {
    const now = opened(await load(key), clean), next = edit(now);
    if (next === null || next === now) return now;
    await chrome.storage.local.set({ [key]: next });
    return next;
  }) as Promise<T>;
}
/** `run` with the new value after a change in any tab, this one too. */
export function onChange(ctx: Pick<Ctx, "undo">, key: string, run: (raw: unknown) => void): void {
  const changed = (c: Record<string, chrome.storage.StorageChange>, area: string) => { const x = area === "local" ? c[key] : undefined; if (x) run(x.newValue); };
  chrome.storage.onChanged.addListener(changed);
  ctx.undo(() => chrome.storage.onChanged.removeListener(changed));
}
/** Why a change of saved data did not happen, for the user. */
export const sorrySaved = (e: unknown): string => (e instanceof Unreadable ? "Your saved data can't be read, so nothing was changed." : "Couldn't save that. Nothing was changed. Try again.");
