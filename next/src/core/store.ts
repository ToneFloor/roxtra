// Data that belongs to one Roblox account: stored under "<key>@<user id>", as 0.8.0 does. An unknown account has no key, so nothing is read
// or written for it, and one account's data is never shown to another.
import { type Items, readKeys, watchKeys } from "./settings/keys";
import { update } from "./lock";
export { type Items, readKeys, watchKeys } from "./settings/keys";
export { update } from "./lock";

/** A real user id, else null. Digits as text are fine. */
export function userId(v: unknown): number | null {
  const n = typeof v === "string" && /^\d{1,15}$/.test(v) ? Number(v) : v;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
}
export const scoped = (key: string, uid: number): string => {
  if (userId(uid) === null) throw new Error("No account");
  return `${key}@${uid}`;
};
/** "rx.pt.recent@42" to its two halves; null when it belongs to nobody. */
export function unscoped(full: string): { key: string; uid: number } | null {
  const m = /^(.+)@(\d{1,15})$/.exec(full), uid = userId(m?.[2]);
  return m && uid !== null ? { key: m[1]!, uid } : null;
}
const strip = (uid: number, items: Items): Items => Object.fromEntries(Object.entries(items).map(([k, v]) => [k.slice(0, -`@${uid}`.length), v]));
const dress = (uid: number, items: Items): Items => Object.fromEntries(Object.entries(items).map(([k, v]) => [scoped(k, uid), v]));

/** One account's values, by plain key. Rejects when storage can't be read. */
export const readFor = async (uid: number, keys: readonly string[]): Promise<Items> => strip(uid, await readKeys(keys.map((k) => scoped(k, uid))));
/** `update()` for one account, by plain key. */
export async function updateFor(uid: number, keys: readonly string[], change: (have: Items) => Items | null): Promise<Items | null> {
  const next = await update(keys.map((k) => scoped(k, uid)), (have) => { const n = change(strip(uid, have)); return n && dress(uid, n); });
  return next && strip(uid, next);
}
export const watchFor = (uid: number, keys: readonly string[], run: (now: Items) => void): () => void => watchKeys(keys.map((k) => scoped(k, uid)), (now) => run(strip(uid, now)));

/** 0.8.0 and older kept some lists without an account. Give them to `uid`, once per group (the mark is the same as before). A value the account
 *  already has always wins, and then the old one stays where it is: nothing is ever dropped. */
export async function adopt(uid: number, group: string, keys: readonly string[], now = Date.now()): Promise<void> {
  const mark = `rx.us.mig.${group}`;
  if ((await readKeys([mark]))[mark] !== undefined) return;
  await update([mark, ...keys, ...keys.map((k) => scoped(k, uid))], (have) => {
    if (have[mark] !== undefined) return null;
    const next: Items = { [mark]: { to: uid, at: now } };
    for (const k of keys) if (have[k] !== undefined && have[scoped(k, uid)] === undefined) { next[scoped(k, uid)] = have[k]; next[k] = null; }
    return next;
  });
}
