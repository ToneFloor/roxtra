import type { Ctx } from "../../core";
// What other areas may use from Profiles.
export { aHash, BOT_SIMILARITY, dHash, grayGrid, hashDistance, scoreBots, similarClusters, type BotScore } from "./bots";
export { changeMine, FAMILIES, readMine, storageKey, userId, type Family, type UserKey } from "./userStore";
export { isDeletedLabel, isPlaceholderSrc, noRealName, profileId } from "./person";
/** The rebuilt picture of a banned account (full body, 420x420). null: not signed in, "friends.revealBanned" is off, Roblox is busy, or the avatar can't
 *  be read. Never rejects. One is built at a time, and each is kept for a day. */
export const bannedPicture = async (ctx: Pick<Ctx, "get">, id: number): Promise<string | null> => ctx.get("friends.revealBanned") ? import("./reveal/pictures").then((m) => m.picture(id), () => null) : null;
export type CopyTarget = { /** Whose look. */ uid: number; /** A saved outfit of theirs; without it, what they wear now. */ outfit?: number };
/** Opens the Copy outfit window. Call it from a real press, and only while "profile.copyOutfit" is on. It closes when `ctx` ends. Rejects when it can't
 *  load. (The window itself lands as soon as catalog-buying and trades-money have their public.ts.) */
export const openCopy = async (_ctx: Ctx, _t: CopyTarget): Promise<void> => { throw new Error("Copy outfit is not there yet."); };
