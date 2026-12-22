// Data about one account: stored under "<key>@<user id>". 0.7 kept these lists without an id; the first signed-in account gets them, once.
// Saving goes through the core's store (one change at a time over all tabs). You pass the account: the one your screen was drawn for, so a switch in another tab never mixes two people's data.

import { adopt, readFor, readKeys, scoped, updateFor, userId } from "../../core/store";
export { userId };

/** Families of keys that move together. Name = the marker "rx.us.mig.<name>". Names and keys are on people's computers: never change them. */
export const FAMILIES = {
  fr: ["roxtra.friends.pins", "roxtra.friends.track"],
  bm: ["roxtra.gameBookmarks"],
  dc: ["roxtra.hiddenGames", "roxtra.playlists"],
  ev: ["roxtra.eventReminders"],
  ps: ["roxtra.searchHistory"],
  pn: ["roxtra.profile.notes"],
  tg: ["roxtra.tags.cats"],
  sv: ["roxtra.servers.recent", "roxtra.servers.private"],
  td: ["roxtra.tradeDates"],
  tr: ["roxtra.tradeRules"],
  of: ["roxtra.outfitRotator", "roxtra.gameOutfits"],
} as const satisfies Record<string, readonly string[]>;
export type Family = keyof typeof FAMILIES;
/** A key that belongs to an account, without its "@<id>". The picture cache is newer than the families: it never had an old key. */
export type UserKey = (typeof FAMILIES)[Family][number] | "roxtra.reveal.img";

const familyOf = (key: string): Family | undefined => (Object.keys(FAMILIES) as Family[]).find((f) => (FAMILIES[f] as readonly string[]).includes(key));

/** The key in chrome.storage.local, for a storage.onChanged listener. null without a real id: there is no "nobody" data. */
export const storageKey = (uid: unknown, key: UserKey): string | null => { const id = userId(uid); return id === null ? null : scoped(key, id); };

const ROTATOR = "roxtra.outfitRotator";
/** Moves a family's old keys to their owner, once. false: nothing to do. */
export async function moveOld(uid: unknown, family: Family, now = Date.now()): Promise<boolean> {
  const mark = `rx.us.mig.${family}`, me = userId(uid);
  if (!me) return false;
  const have = await readKeys([mark, ROTATOR]);
  if (have[mark] !== undefined) return false;
  // outfits belong to the account that started the rotator, not to whoever opens a page first
  const owner = family === "of" ? userId((have[ROTATOR] as { userId?: unknown } | null | undefined)?.userId) : null;
  await adopt(owner ?? me, family, FAMILIES[family], now);
  return true;
}
const moved = new Map<Family, Promise<unknown>>();
function ready(uid: number, key: string): Promise<unknown> {
  const f = familyOf(key);
  if (!f) return Promise.resolve();
  let p = moved.get(f);
  if (!p) { moved.set(f, p = moveOld(uid, f)); p.catch(() => moved.delete(f)); }
  return p;
}

/** What is stored. undefined: nothing, or no account. Rejects when it can't be read: show that, and never save over it. */
export async function readMine(uid: number | null, key: UserKey): Promise<unknown> {
  const id = userId(uid);
  if (!id) return undefined;
  await ready(id, key);
  return (await readFor(id, [key]))[key];
}
/** Read, change and save as one step, so two tabs never lose each other's edit. `change` gets what is stored now and returns the new value;
 *  undefined removes it. It may run twice, so it only computes. false: no account, nothing saved. Rejects when it can't read or save. */
export async function changeMine(uid: number | null, key: UserKey, change: (now: unknown) => unknown): Promise<boolean> {
  const id = userId(uid);
  if (!id) return false;
  await ready(id, key);
  await updateFor(id, [key], (have) => ({ [key]: change(have[key]) ?? null }));
  return true;
}
