// Who a cloud tool is about: a community, a user, or the signed-in user.
import type { Fetch } from "../../worker/roblox";
import { isObj, type Obj, posInt } from "../../worker/value";
import { maybeId } from "../args";
import { get, me, stop, str, wrong } from "../kit";

/** Every id that is given is used or refused: a community that was mistyped must never turn into the signed-in user's own keys. */
export function owner(p: Obj): { groupId?: number; userId?: number } {
  const group = maybeId(p, "groupId"), user = maybeId(p, "userId"), creator = maybeId(p, "creatorId"), type = p.creatorType;
  if (type !== undefined && type !== "User" && type !== "Group") wrong("creatorType must be User or Group.");
  if (type === "Group" && !group && !creator) wrong("A group requires groupId or creatorId.");
  if (group && (type === "User" || user || (creator && creator !== group))) wrong("Conflicting owners.");
  if (type === "Group" && user) wrong("Conflicting owners.");
  if (creator && !type && !group) wrong("creatorId needs creatorType.");
  if (user && creator && user !== creator) wrong("Conflicting owners.");
  const groupId = group ?? (type === "Group" ? creator : undefined);
  return groupId ? { groupId } : user ?? creator ? { userId: user ?? creator } : {};
}
/** Keys belong to a community or to the signed-in user: Roblox takes no other user. */
export async function keyOwner(p: Obj, f: Fetch): Promise<number | undefined> {
  const { groupId, userId } = owner(p);
  if (userId && userId !== await me(f)) wrong("creatorId is not the signed-in user. Switch the account first, or use groupId for a community.");
  return groupId;
}
export async function signedIn(f: Fetch): Promise<{ id: number; name: string; displayName: string }> {
  const d = await get("https://users.roblox.com/v1/users/authenticated", f), id = isObj(d) ? posInt(d.id) : null;
  return id ? { id, name: str((d as Obj).name), displayName: str((d as Obj).displayName) } : stop("bad_response", "Roblox did not return an authenticated user.");
}
/** The list under `key`, or the sentence that there was none: a changed answer is never an empty list. */
export function rowsOf(d: unknown, key = "data"): Obj[] {
  return isObj(d) && Array.isArray(d[key]) ? (d[key] as unknown[]).filter(isObj) : stop("bad_response", "Roblox did not return the expected list.");
}
