import type { Ctx } from "../../core";
import type { Life } from "../../core/net";
// What other areas may use from Profiles.
export { aHash, BOT_SIMILARITY, dHash, grayGrid, hashDistance, scoreBots, similarClusters, type BotScore } from "./bots";
export { changeMine, FAMILIES, readMine, storageKey, userId, type Family, type UserKey } from "./userStore";
export { isDeletedLabel, isPlaceholderSrc, noRealName, profileId } from "./person";
export { profilePart } from "./parts.shared";
/** The rebuilt picture of a banned account (full body, 420x420). null: not signed in, "friends.revealBanned" is off, Roblox is busy, or the avatar can't
 *  be read. Never rejects. One is built at a time, and each is kept for a day. */
export const bannedPicture = async (ctx: Pick<Ctx, "get">, id: number): Promise<string | null> => ctx.get("friends.revealBanned") ? import("./reveal/pictures").then((m) => m.picture(id), () => null) : null;
export type CopyTarget = { /** Whose look. */ uid: number; /** A saved outfit of theirs; without it, what they wear now. */ outfit?: number };
/** Opens the Copy outfit window. Call it from a real press, and only while "profile.copyOutfit" is on. It closes when `ctx` ends. Rejects when it can't load. */
export const openCopy = async (ctx: Ctx, t: CopyTarget): Promise<void> => (await import("./copy/panel")).openCopy(ctx, t);
/** Somebody's status message, plain text by a stranger, 128 letters at most; "" when there is none. Rejects when Roblox does not answer. Ask only while "profile.status" is on. */
export const readStatus = async (life: Life, uid: number): Promise<string> => (await import("./statusText")).readStatus(life, uid);
/** Your element as a pill beside the friend counts, so every button there looks alike. Order: 1 friends since, 2 Trade, 3 free (Send Robux), 4 Explore. */
export const headerPill = async (ctx: Ctx, el: HTMLElement, order: number): Promise<void> => (await import("./pill.shared")).pill(ctx, el, order);
