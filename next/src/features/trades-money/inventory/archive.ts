// Items hidden from our own list on this device: { [whose inventory]: asset ids }, one key for every account, as 0.8.0 saved it. Every change
// is made on what is saved now. A read that fails, or saved data of another shape, refuses the change: nothing is ever replaced by less.
import { readKeys, update, type Items } from "../../../core/store";
import { Unreadable } from "../saved";
import { ARCHIVE_CAP, parseArchive, toggleArchive } from "./rows";

export const ARCHIVE = "roxtra.inventory.archive";
type All = Record<string, unknown>;
const all = (have: Items): All => {
  const v = have[ARCHIVE] ?? {};
  if (typeof v !== "object" || Array.isArray(v)) throw new Unreadable("The archive has another shape");
  return v as All;
};
const mine = (a: All, uid: number): number[] => {
  const v = a[uid];
  if (v !== undefined && !Array.isArray(v)) throw new Unreadable("The archive has another shape");
  return parseArchive(v);
};
export const readArchive = async (uid: number): Promise<number[]> => mine(all(await readKeys([ARCHIVE])), uid);

export class Full extends Error { override name = "Full"; constructor() { super(`The archive holds ${ARCHIVE_CAP.toLocaleString("en-US")} items at most`); } }
/** Hide or show one item. Resolves to the list as it is saved now; rejects when nothing was saved. */
export async function setArchived(uid: number, assetId: number, hide: boolean): Promise<number[]> {
  let out: number[] = [];
  await update([ARCHIVE], (have) => {
    const a = all(have), now = mine(a, uid);
    out = now;
    if (now.includes(assetId) === hide) return null; // another tab did it already
    out = toggleArchive(now, assetId);
    if (out === now) throw new Full();
    const { [uid]: _, ...rest } = a, next = out.length ? { ...rest, [uid]: out } : rest;
    return { [ARCHIVE]: Object.keys(next).length ? next : null };
  });
  return out;
}
/** Every account's archive on this device. */
export const clearArchive = async (): Promise<void> => { await update([ARCHIVE], () => ({ [ARCHIVE]: null })); };
