// Which friends played this game. The line and its list use the same answer.
import type { Ctx } from "../../core";
import { read } from "../../core/net";
import { normalizeFriendsPlayed, type FriendPlayed } from "./logic/places";
import { rows } from "./logic/read";

export const friendsPlayed = (ctx: Ctx, uid: number, universeId: number): Promise<FriendPlayed[]> => read(ctx, `https://friends.roblox.com/v1/users/${uid}/friendsWhoPlayed`, {
  private: true, maxAge: 300_000, retry: false, headers: { "Roblox-Universe-Id": String(universeId) }, parse: (r) => { rows(r); return normalizeFriendsPlayed(r); },
});
