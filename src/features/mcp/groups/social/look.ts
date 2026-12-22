// What is worn now, read whole or not at all. Every change sends a full list back, so a part we could not read would be taken off.
import type { Fetch } from "../../worker/roblox";
import { isObj, type Obj, posInt, qs } from "../../worker/value";
import { get, stop } from "../kit";

export const AV = "https://avatar.roblox.com", AV4 = `${AV}/v4/avatar`;
export type Part = { id: number; meta?: Obj };
export const unread = (what: string): never => stop("lookup_failed", `Could not read ${what}. Nothing was changed.`);

export async function avatar(f: Fetch): Promise<Obj> {
  const d = await get(AV4 + qs({ selectionTypes: [0, 1, 2, 3, 4, 5, 6] }), f);
  return isObj(d) && isObj(d.avatarModel) ? d : unread("your avatar");
}
export const parts = (list: unknown, what: string): Part[] => Array.isArray(list)
  ? list.map((x: unknown) => isObj(x) && posInt(x.id) ? { id: x.id as number, ...(isObj(x.meta) ? { meta: x.meta } : {}) } : unread(what)) : unread(what);
export const worn = (d: Obj): Part[] => parts((d.avatarModel as Obj).assets, "what your avatar wears");
/** Colours or sizes: a group of settings that is written whole. */
export function group(d: Obj, key: "bodyColors" | "scales", what: string): Obj {
  const v = (d.avatarModel as Obj)[key];
  return isObj(v) && Object.keys(v).length ? v : unread(what);
}
/** Slot -> emote. Roblox sends no settings at all for an avatar without any. */
export function emoteSlots(d: Obj): Map<number, number> {
  const all = d.avatarConfigurations, rows = isObj(all) ? all.emotes : all, slots = new Map<number, number>();
  if (rows === null) return slots;
  if (!Array.isArray(rows)) return unread("your emotes");
  for (const x of rows as unknown[]) { const at = isObj(x) ? posInt(x.position) : null, id = isObj(x) ? posInt(x.assetId) : null; if (!at || !id) return unread("your emotes"); slots.set(at, id); }
  return slots;
}
/** R6 is 1 and R15 is 3 in this address. */
export const isRig = (v: unknown): v is 1 | 3 => v === 1 || v === 3;
