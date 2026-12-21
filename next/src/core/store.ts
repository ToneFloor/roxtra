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

/** Lists that 0.7 kept without an account, by the name of their mark ("rx.us.mig.<name>"). A family moves as a whole: once its mark is set, a
 *  list that was left out would never move. Names and keys are on people's computers: never change them. */
const FAMILIES: Readonly<Record<string, readonly string[]>> = {
  fr: ["roxtra.friends.pins", "roxtra.friends.track"], bm: ["roxtra.gameBookmarks"], dc: ["roxtra.hiddenGames", "roxtra.playlists"], ev: ["roxtra.eventReminders"], ps: ["roxtra.searchHistory"],
  pn: ["roxtra.profile.notes"], tg: ["roxtra.tags.cats"], sv: ["roxtra.servers.recent", "roxtra.servers.private"], td: ["roxtra.tradeDates"], tr: ["roxtra.tradeRules"], of: ["roxtra.outfitRotator", "roxtra.gameOutfits"],
  nt: ["pres", "lastSeen", "log", "seen", "seen.t", "seen.i", "friends", "trades", "items", "isnap"].map((k) => "rx.nt." + k), pt: ["rx.pt.recent", "rx.pt.games"],
};
/** Give a family's old lists to `uid`, the signed-in account, once. Call it before the first read. `more`: keys the table can't know (playtime's
 *  months). A value the account already has always wins, and then the old one stays where it is: nothing is ever dropped. */
export async function adopt(uid: number, family: string, more: readonly string[] = [], now = Date.now()): Promise<void> {
  const mark = `rx.us.mig.${family}`, keys = [...new Set([...FAMILIES[family] ?? [], ...more])];
  const first = await readKeys([mark, ...keys]);
  if (first[mark] !== undefined) return;
  // outfits belong to the account that started the rotator, not to whoever opens a page first
  const to = (family === "of" ? userId((first["roxtra.outfitRotator"] as { userId?: unknown } | null | undefined)?.userId) : null) ?? uid;
  // only what is there: the months alone can be dozens of keys
  const old = keys.filter((k) => first[k] !== undefined);
  for (let i = 0; i === 0 || i < old.length; i += 8) { // the mark goes last, with the last few: stopped halfway, the rest moves next time
    const part = old.slice(i, i + 8), last = i + 8 >= old.length;
    await update([mark, ...part, ...part.map((k) => scoped(k, to))], (have) => {
      if (have[mark] !== undefined) return null;
      const next: Items = last ? { [mark]: { to, at: now } } : {};
      for (const k of part) if (have[k] !== undefined && have[scoped(k, to)] === undefined) { next[scoped(k, to)] = have[k]; next[k] = null; }
      return next;
    });
  }
}
