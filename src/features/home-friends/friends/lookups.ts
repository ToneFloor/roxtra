// What the filters ask Roblox. Fetched with the first filter that needs it.
import type { Ctx } from "../../../core";
import { pages } from "../../../core/net";
import { presences } from "../data/api.shared";
import type { Kind } from "../data/presence";
import { parseTrusted } from "./plan";

export const kinds = async (ctx: Ctx, ids: readonly number[]): Promise<Map<number, Kind>> => new Map([...await presences(ctx, ids)].map(([id, p]) => [id, p.kind]));
/** What Roblox's own friends page asks (24 December 2026). A page missing: "could not load", never a list without somebody. */
export async function trustedFriends(ctx: Ctx, me: number): Promise<Set<number>> {
  const got = await pages(ctx, (cursor) => `https://friends.roblox.com/v1/users/${me}/friends/find?limit=50&cursor=${encodeURIComponent(cursor)}&findFriendsType=FindTrustedFriends`, { max: 40, private: true, retry: false, parse: parseTrusted });
  if (!got.complete) throw got.error ?? new Error("not the whole list");
  return new Set(got.items);
}
