// What other areas may use from Profiles.
export { aHash, BOT_SIMILARITY, dHash, grayGrid, hashDistance, scoreBots, similarClusters, type BotScore } from "./bots";
export { changeMine, FAMILIES, readMine, storageKey, userId, type Family, type UserKey } from "./userStore";
export { isDeletedLabel, isPlaceholderSrc, noRealName, profileId } from "./person";
/** The rebuilt picture of a banned account (full body, 420x420), when "friends.revealBanned" is on. null: none. Builds one at a time and keeps them. */
export { bannedPicture } from "./reveal/picture.shared";
/** Opens the Copy outfit window, on profile pages. Call it from a real press. */
export { openCopy, type CopyTarget } from "./copy.shared";
