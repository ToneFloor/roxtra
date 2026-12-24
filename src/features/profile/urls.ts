/** Asked by ask.feature.ts first, so the same words as in the parts that draw. */
export const wornUrl = (uid: number): string => `https://avatar.roblox.com/v1/users/${uid}/avatar`;
export const rolesUrl = (uid: number): string => `https://groups.roblox.com/v1/users/${uid}/groups/roles?includeLocked=true`;
export const tradeUrl = (uid: number): string => `https://trades.roblox.com/v1/users/${uid}/can-trade-with`;
export const followsUrl = "https://friends.roblox.com/v1/user/following-exists";
export const followsBody = (uid: number): unknown => ({ targetUserIds: [uid] });
export type Kind = "tc_info_boost" | "profile_info_boost";
export const insightsUrl = "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights";
export const insightsBody = (uids: readonly number[], kind: Kind): unknown => ({ userIds: uids.map(String), rankingStrategy: kind });
