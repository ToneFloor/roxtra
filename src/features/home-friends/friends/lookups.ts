// What the filters ask Roblox. Fetched with the first filter that needs it.
import type { Ctx } from "../../../core";
import { read } from "../../../core/net";
import { presences } from "../data/api.shared";
import type { Kind } from "../data/presence";
import { parseTrusted } from "./plan";

export const kinds = async (ctx: Ctx, ids: readonly number[]): Promise<Map<number, Kind>> => new Map([...await presences(ctx, ids)].map(([id, p]) => [id, p.kind]));
/** Guess: this address was not checked on a real account. An answer that is not a list means "could not load", never "nobody". */
export const trustedFriends = (ctx: Ctx, me: number): Promise<Set<number>> => read(ctx, `https://friends.roblox.com/v1/users/${me}/trusted-friends`,
  { private: true, retry: false, parse: (v) => { const s = parseTrusted(v); if (!s) throw new Error("no list"); return s; } });
