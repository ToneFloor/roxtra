// Not in parse.shared.ts: every profile page loads that at its start, and only parts that come later use these.
import { id, rows, type Obj } from "./parse.shared";

/** A yes/no field in this person's row. null: no such row, or Roblox does not say. */
export function flag(list: Obj[], uid: number, key: string): boolean | null {
  const said = list.find((r) => id(r["userId"]) === uid)?.[key];
  return typeof said === "boolean" ? said : null;
}
/** Does this person follow you? (`isFollowing` is the other way round.) */
export const parseFollows = (v: unknown, uid: number): boolean | null => flag(rows(v, "followings"), uid, "isFollowed");
