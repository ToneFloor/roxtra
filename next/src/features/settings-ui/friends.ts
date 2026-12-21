// Friend pins, categories and titles in a settings file. `home-friends` owns their shape and the merge; this reads and writes them.
import { CATS, collectFriendData, isFriendDataKey, mergeFriendData, PINS } from "../home-friends/public.shared";
import { readKeys, update } from "../../core/store";

/** Names only: the rest of the storage (saved logins among it) has no business in this page's memory. */
async function keys(): Promise<string[]> {
  const area = chrome.storage.local;
  return (area.getKeys ? await area.getKeys() : Object.keys(await area.get(null))).filter(isFriendDataKey);
}
/** Every account's friend data for the export, null when there is none. Rejects when it can't be read. */
export const collect = async (): Promise<unknown> => collectFriendData(await readKeys(await keys()));

/** Add a file's friend data to what is here, in one step: an edit in another tab can't get lost. Rejects when nothing was saved. */
export async function merge(file: Record<string, unknown>): Promise<{ accounts: number; left: readonly string[] }> {
  const users = Object.keys(file["accounts"] as object).filter((u) => /^\d{1,15}$/.test(u)).slice(0, 200);
  let out: { accounts: number; left: readonly string[] } = { accounts: 0, left: [] };
  await update(users.flatMap((u) => [`${PINS}@${u}`, `${CATS}@${u}`]), (have) => {
    const m = mergeFriendData(have, file);
    out = { accounts: m.accounts, left: m.left ?? [] };
    return Object.keys(m.set).length ? m.set : null;
  });
  return out;
}
export type FriendData = { collect: typeof collect; merge: typeof merge };
