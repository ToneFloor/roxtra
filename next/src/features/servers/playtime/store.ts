// Where playtime is kept. Every change is one step with its read, so a delete and a running check can't bring each other's data back.
import { adopt, readFor, update, updateFor } from "../../../core/store";
import { readKeys } from "../../../core/settings/keys";
import { addTick, dayKey, expiredMonthKeys, K_GAMES, K_META, K_MONTH, K_RECENT, mergeMonths, monthKeysBack, monthOf, playtimeKeys, playtimeKeysOfUser, pruneDays, type DayMap, type GameInfo, type Meta, type Session, type Tick } from "./model";

/** Playtime from before accounts were told apart goes to the first account seen, once. Not from a roblox.com script: too many keys. */
export const adoptPlaytime = (uid: number, now: number): Promise<void> => adopt(uid, "pt", [K_RECENT, K_GAMES, ...monthKeysBack(dayKey(now))], now);

const obj = <T extends object>(v: unknown): T => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as T;
const list = (v: unknown): Session[] => Array.isArray(v) ? v : [];
/** One minute more. Gives the month's key. */
export async function addMinute(uid: number, tick: Tick, now: number): Promise<string> {
  const month = K_MONTH + monthOf(dayKey(now));
  await updateFor(uid, [month, K_RECENT, K_GAMES], (have) => {
    const next = addTick({ month: obj<DayMap>(have[month]), recent: list(have[K_RECENT]), games: obj<Record<string, GameInfo>>(have[K_GAMES]) }, tick, now);
    return { [month]: next.month, [K_RECENT]: next.recent, [K_GAMES]: next.games };
  });
  return `${month}@${uid}`;
}
export type Kept = { days: DayMap; recent: Session[]; games: Record<string, GameInfo> };
export async function readPlaytime(uid: number, today: string): Promise<Kept> {
  const got = await readKeys(playtimeKeys(today, uid));
  return { days: mergeMonths(got, uid), recent: list(got[`${K_RECENT}@${uid}`]), games: obj(got[`${K_GAMES}@${uid}`]) };
}
export const readGames = async (uid: number): Promise<Record<string, GameInfo>> => obj((await readFor(uid, [K_GAMES]))[K_GAMES]);
export const readMeta = async (): Promise<Meta> => obj<Meta>((await readKeys([K_META]))[K_META]);

/** All key names. Where the browser can't list names, everything is read, so do this rarely. */
export async function allKeys(): Promise<string[]> {
  const { local } = chrome.storage as { local: chrome.storage.LocalStorageArea & { getKeys?(): Promise<string[]> } };
  return local.getKeys ? local.getKeys() : Object.keys(await local.get(null));
}
/** Everything of one account, and nothing of another. */
export async function deletePlaytime(uid: number): Promise<void> {
  const keys = playtimeKeysOfUser(await allKeys(), uid), today = monthKeysBack(dayKey(Date.now()), 1, uid);
  const mine = [...new Set([...keys, ...today, `${K_RECENT}@${uid}`, `${K_GAMES}@${uid}`])]; // also what a check may write this very moment
  await update(mine, () => Object.fromEntries(mine.map((k) => [k, null])));
}

/** Once a day, for every account: months past the limit go, the oldest one left is trimmed. `known`: month keys from last time, else their
 *  names are looked up. Gives the month keys still there. */
export async function prune(today: string, known?: readonly string[]): Promise<{ shards: string[]; scanned: boolean }> {
  const keys = known ?? (await allKeys()).filter((k) => k.startsWith(K_MONTH)), dead = expiredMonthKeys(keys, today), oldest = monthKeysBack(today).at(-1)!;
  if (dead.length) await update(dead, () => Object.fromEntries(dead.map((k) => [k, null])));
  for (const k of keys.filter((x) => x.replace(/@\d+$/, "") === oldest)) await update([k], (have) => {
    const days = have[k];
    if (days === undefined) return null;
    const kept = pruneDays(obj<DayMap>(days), today);
    return kept === days ? null : { [k]: kept };
  });
  return { shards: [...new Set(keys.filter((k) => !dead.includes(k)))], scanned: !known };
}
