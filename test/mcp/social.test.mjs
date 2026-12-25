// Social tools (groups/social, scripts/tools/social.mjs): exact endpoint, method and body per action, dry runs,
// price and target guards, the logout-others re-save, and the node-side launcher and Open Cloud role calls. Fake fetch only; no network.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadOld } from "./old.mjs";

const store = {};
globalThis.chrome = {
  cookies: { get: async () => ({ value: "fake-login" }) },
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => { Object.assign(store, o); } } },
};
globalThis.__accounts = { saveCurrentQueued: (...a) => globalThis.__acct.saveCurrentQueued(...a) };
const S = await loadOld({ more: 'export { run as handleSocialRpc } from "./features/mcp/groups/social/social";' });

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
const WHO = "https://users.roblox.com/v1/users/authenticated";
/** Runs one op with a recording fake fetch. routes: [[url part, method or "*", response object or fn]]. The signed-in user is 1. */
async function run(op, params, routes = []) {
  const calls = [];
  const f = async (url, init = {}) => {
    const method = init.method ?? "GET";
    const body = init.body instanceof FormData ? init.body : typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body });
    for (const [part, m, resp] of routes) if (url.includes(part) && (m === "*" || m === method)) return typeof resp === "function" ? resp(url, init) : json(resp);
    if (url === WHO) return json({ id: 1, name: "me" });
    return json({});
  };
  const r = await S.handleSocialRpc(op, params, f);
  return { r, calls, writes: calls.filter((c) => c.method !== "GET"), last: calls.at(-1) };
}

const FR = "https://friends.roblox.com/v1", BL = "https://apis.roblox.com/user-blocking-api/v1/users", CH = "https://apis.roblox.com/platform-chat-api/v1";
const PM = "https://privatemessages.roblox.com/v1", NT = "https://notifications.roblox.com/v2/stream-notifications", AV = "https://avatar.roblox.com";
const CN = "https://apis.roblox.com/creator-notifications/v1/creator-stream-notifications/users/1/notifications", LK = "https://apis.roblox.com/look-api";
const GR = "https://groups.roblox.com/v1", G7 = `${GR}/groups/7`, AS = "https://accountsettings.roblox.com/v1";
const AVNOW = { avatarModel: { assets: [{ id: 10, meta: { order: 1 } }, { id: 11 }], bodyColors: { headColor: "#111111", torsoColor: "#222222" }, scales: { height: 1, width: 1 }, playerAvatarType: 3 },
  avatarConfigurations: { emotes: [{ assetId: 100, position: 1 }, { assetId: 200, position: 2 }] } };
const avatarRoute = ["/v4/avatar?", "GET", AVNOW];

// [op, params, method, url, body (deepEqual; undefined = none sent), routes]
const CASES = [
  ["social.friends", { action: "list" }, "GET", `${FR}/users/1/friends`],
  ["social.friends", { action: "list", userId: 5 }, "GET", `${FR}/users/5/friends`],
  ["social.friends", { action: "online" }, "GET", `${FR}/users/1/friends/online`],
  ["social.friends", { action: "requests", limit: 30 }, "GET", `${FR}/my/friends/requests?limit=50`],
  ["social.friends", { action: "request_count" }, "GET", `${FR}/user/friend-requests/count`],
  ["social.friends", { action: "send_request", userId: 5 }, "POST", `${FR}/users/5/request-friendship`, { friendshipOriginSourceType: "UserProfile" }],
  ["social.friends", { action: "accept", userId: 5 }, "POST", `${FR}/users/5/accept-friend-request`, {}],
  ["social.friends", { action: "decline", userId: 5 }, "POST", `${FR}/users/5/decline-friend-request`, {}],
  ["social.friends", { action: "unfriend", userId: 5 }, "POST", `${FR}/users/5/unfriend`, {}],
  ["social.friends", { action: "status", userIds: [5, 6] }, "GET", `${FR}/users/1/friends/statuses?userIds=5%2C6`],
  ["social.friends", { action: "follow", userId: 5 }, "POST", `${FR}/users/5/follow`, {}],
  ["social.friends", { action: "unfollow", userId: 5 }, "POST", `${FR}/users/5/unfollow`, {}],
  ["social.friends", { action: "followers", userId: 5, countOnly: true }, "GET", `${FR}/users/5/followers/count`],
  ["social.friends", { action: "followings" }, "GET", `${FR}/users/1/followings?limit=25`],
  ["social.friends", { action: "trusted", kind: "status", userId: 5 }, "GET", `${FR}/my/trusted-friends/5/status`],
  ["social.friends", { action: "trusted", kind: "count" }, "GET", `${FR}/user/trusted-friend-requests/count`],
  ["social.friends", { action: "block", userId: 5 }, "POST", `${BL}/5/block-user`, {}],
  ["social.friends", { action: "unblock", userId: 5 }, "POST", `${BL}/5/unblock-user`],
  ["social.friends", { action: "blocked" }, "GET", `${BL}/get-blocked-users?count=50`],
  ["social.friends", { action: "block_check", userIds: [5] }, "POST", `${BL}/batch-check-reciprocal-block`, { userIds: [5], requesterUserId: 1 }],
  ["social.friends", { action: "alias_get", userIds: [5] }, "POST", "https://contacts.roblox.com/v1/user/get-tags", { targetUserIds: [5] }],
  ["social.friends", { action: "alias_set", userId: 5, alias: "bob" }, "POST", "https://contacts.roblox.com/v1/user/tag", { targetUserId: 5, userTag: "bob" }, [["/tag/validate", "GET", { status: "Success" }]]],

  ["social.messages", { action: "chats" }, "GET", `${CH}/get-user-conversations?include_user_data=true&pageSize=20`],
  ["social.messages", { action: "chat_unread" }, "GET", `${CH}/get-conversation-metadata`],
  ["social.messages", { action: "chat_mark_read", conversationIds: ["a", "b"] }, "POST", `${CH}/mark-conversations`, { conversation_ids: ["a", "b"] }],
  ["social.messages", { action: "chat_messages", conversationId: "c-1", cursor: "n2" }, "GET", `${CH}/get-conversation-messages?conversation_id=c-1&pageSize=20&cursor=n2`],
  ["social.messages", { action: "chat_send", conversationId: "c-1", content: "hi" }, "POST", `${CH}/send-messages`, { conversation_id: "c-1", messages: [{ content: "hi" }] }],
  ["social.messages", { action: "inbox" }, "GET", `${PM}/messages?messageTab=Inbox&pageNumber=0&pageSize=20`],
  ["social.messages", { action: "inbox_get", messageId: 9 }, "GET", `${PM}/messages/9`],
  ["social.messages", { action: "inbox_mark", messageIds: [1, 2], mark: "unread" }, "POST", `${PM}/messages/mark-unread`, { messageIds: [1, 2] }],
  ["social.messages", { action: "notifications" }, "GET", `${NT}/get-recent?startIndex=0&max=10`],
  ["social.messages", { action: "notifications_unread" }, "GET", `${NT}/unread-count`],
  ["social.messages", { action: "notifications_clear" }, "POST", `${NT}/clear-unread`],
  ["social.messages", { action: "creator_notifications" }, "GET", `${CN}?notificationChannel=8&count=20`],
  ["social.messages", { action: "creator_notifications_read" }, "PUT", CN, { "notification-channel": 8 }],

  ["social.play", { action: "presence", userIds: [5] }, "POST", "https://presence.roblox.com/v1/presence/users", { userIds: [5] }],

  ["social.avatar", { action: "get" }, "GET", `${AV}/v4/avatar?selectionTypes=0&selectionTypes=1&selectionTypes=2&selectionTypes=3&selectionTypes=4&selectionTypes=5&selectionTypes=6`, undefined, [avatarRoute]],
  ["social.avatar", { action: "rules" }, "GET", `${AV}/v1/avatar-rules`],
  ["social.avatar", { action: "redraw" }, "POST", `${AV}/v1/avatar/redraw-thumbnail`],
  ["social.avatar", { action: "rig", avatarType: "R6" }, "PATCH", `${AV}/v4/avatar`, { updateTypes: ["UpdateAvatarType"], avatarDefinition: { updateAvatarModel: { playerAvatarType: 1 } } }],
  ["social.avatar", { action: "thumbnail_camera", thumbnails: [{ thumbnailType: 1, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 5, distanceScale: 1 } }] }, "PATCH", `${AV}/v4/avatar`,
    { updateTypes: ["UpdateThumbnailCustomizations"], avatarDefinition: { updateAvatarConfig: { thumbnailCustomizationModels: [{ thumbnailType: 1, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 5, distanceScale: 1 } }] } } }],
  ["social.avatar", { action: "wear", assetIds: [11, 12] }, "PATCH", `${AV}/v4/avatar`,
    { updateTypes: ["UpdateAssets"], avatarDefinition: { updateAvatarModel: { assets: [{ id: 10, meta: { order: 1 } }, { id: 11 }, { id: 12 }] } } }, [avatarRoute]],
  ["social.avatar", { action: "remove", assetIds: [10] }, "PATCH", `${AV}/v4/avatar`, { updateTypes: ["UpdateAssets"], avatarDefinition: { updateAvatarModel: { assets: [{ id: 11 }] } } }, [avatarRoute]],
  ["social.avatar", { action: "body_colors", bodyColors: { headColor: "abcdef" } }, "PATCH", `${AV}/v4/avatar`,
    { updateTypes: ["UpdateBodyColors"], avatarDefinition: { updateAvatarModel: { bodyColors: { headColor: "#ABCDEF", torsoColor: "#222222" } } } }, [avatarRoute]],
  ["social.avatar", { action: "scales", scales: { height: 1.05 } }, "PATCH", `${AV}/v4/avatar`,
    { updateTypes: ["UpdateScales"], avatarDefinition: { updateAvatarModel: { scales: { height: 1.05, width: 1 } } } }, [avatarRoute]],
  ["social.avatar", { action: "emotes", emotes: [{ position: 2, assetId: 0 }, { position: 3, assetId: 300 }] }, "PATCH", `${AV}/v4/avatar`,
    { updateTypes: ["UpdateEmotes"], avatarDefinition: { updateAvatarConfig: { emoteRequestModels: [{ assetId: 100, position: 1 }, { assetId: 300, position: 3 }] } } }, [avatarRoute]],

  ["social.outfits", { action: "list" }, "GET", `${AV}/v2/avatar/users/1/outfits?outfitType=Avatar&page=1&itemsPerPage=50&isEditable=true`],
  ["social.outfits", { action: "get", outfitId: 4 }, "GET", `${AV}/v4/outfits/4/details`],
  ["social.outfits", { action: "create", name: "Fit", assetIds: [10] }, "POST", `${AV}/v4/outfits/create`, { outfitDefinition: { updateOutfitModel: { name: "Fit", assets: [{ id: 10 }] } } }],
  ["social.outfits", { action: "create" }, "POST", `${AV}/v4/outfits/create`,
    { outfitDefinition: { updateOutfitModel: { assets: [{ id: 10, meta: { order: 1 } }, { id: 11 }], bodyColors: AVNOW.avatarModel.bodyColors, scale: AVNOW.avatarModel.scales, playerAvatarType: 3 } } }, [avatarRoute]],
  ["social.outfits", { action: "update", outfitId: 4, name: "New" }, "PATCH", `${AV}/v4/outfits/4`, { updateTypes: ["UpdateName"], outfitDefinition: { updateOutfitModel: { name: "New" } } }],
  ["social.outfits", { action: "delete", outfitId: 4 }, "POST", `${AV}/v1/outfits/4/delete`],
  ["social.outfits", { action: "pin_get", universeId: 3 }, "GET", `${AV}/v4/outfits/pinned-outfit?universeId=3`],
  ["social.outfits", { action: "pin", universeId: 3, outfitId: 4 }, "PUT", `${AV}/v4/outfits/pin`, { universeId: "3", outfitId: "4" }],
  ["social.outfits", { action: "unpin", universeId: 3 }, "DELETE", `${AV}/v4/outfits/pin`, { universeId: "3" }],
  ["social.outfits", { action: "looks" }, "GET", `${LK}/v1/users/1/looks?limit=25`],
  ["social.outfits", { action: "looks", lookId: 8 }, "GET", `${LK}/v2/looks/8`],
  ["social.outfits", { action: "look_update", lookId: 8, description: "d" }, "PATCH", `${LK}/v1/looks/8`, { description: "d" }],
  ["social.outfits", { action: "look_delete", lookId: 8 }, "DELETE", `${LK}/v1/looks/8`],

  ["social.profile", { action: "display_name_check", displayName: "Neo" }, "GET", "https://users.roblox.com/v1/users/1/display-names/validate?displayName=Neo"],
  ["social.profile", { action: "display_name_set", displayName: "Neo" }, "PATCH", "https://users.roblox.com/v1/users/1/display-names", { newDisplayName: "Neo" }],
  ["social.profile", { action: "about_set", description: "hello" }, "POST", "https://users.roblox.com/v1/description", { description: "hello" }],
  ["social.profile", { action: "favorite_games" }, "GET", "https://games.roblox.com/v2/users/1/favorite/games?limit=25"],
  ["social.profile", { action: "username_history", userId: 5 }, "GET", "https://users.roblox.com/v1/users/5/username-history?limit=10"],
  ["social.profile", { action: "badge_dates", badgeIds: [1, 2] }, "GET", "https://badges.roblox.com/v1/users/1/badges/awarded-dates?badgeIds=1%2C2"],
  ["social.profile", { action: "theme_get" }, "GET", `${AS}/themes/User/1`],
  ["social.profile", { action: "theme_set", theme: "Dark" }, "PATCH", `${AS}/themes/User/1`, { themeType: "Dark" }],
  ["social.profile", { action: "locale_get" }, "GET", "https://locale.roblox.com/v1/locales/user-locale"],
  ["social.profile", { action: "locale_set", locale: "fr_fr" }, "POST", "https://locale.roblox.com/v1/locales/set-user-supported-locale", { supportedLocaleCode: "fr_fr" }],
  ["social.profile", { action: "promotion_channels" }, "GET", "https://accountinformation.roblox.com/v1/promotion-channels?alwaysReturnUrls=true"],
  ["social.profile", { action: "promotion_channels_set", youtube: "yt", visibility: "Friends" }, "POST", "https://accountinformation.roblox.com/v1/promotion-channels", { youtube: "yt", promotionChannelsVisibilityPrivacy: "Friends" }],
  ["social.profile", { action: "privacy_get" }, "GET", "https://apis.roblox.com/user-settings-api/v1/user-settings"],
  ["social.profile", { action: "privacy_set", settings: { whoCanWhisperMe: "NoOne" } }, "POST", "https://apis.roblox.com/user-settings-api/v1/user-settings", { whoCanWhisperMe: "NoOne" }],
  ["social.profile", { action: "trade_privacy_get" }, "GET", `${AS}/trade-privacy`],
  ["social.profile", { action: "trade_privacy_set", tradePrivacy: "Friends" }, "POST", `${AS}/trade-privacy`, { tradePrivacy: 3 }],
  ["social.profile", { action: "security_get" }, "GET", "https://twostepverification.roblox.com/v1/users/1/configuration"],

  ["social.group_settings", { action: "shout", groupId: 7, message: "hi" }, "PATCH", `${G7}/status`, { message: "hi" }],
  ["social.group_settings", { action: "settings_get", groupId: 7 }, "GET", `${G7}/settings`],
  ["social.group_settings", { action: "settings_set", groupId: 7, isApprovalRequired: true, slowmode: 0 }, "PATCH", `${G7}/settings`, { isApprovalRequired: true, slowmode: 0 }],
  ["social.group_settings", { action: "description", groupId: 7, description: "d" }, "PATCH", `${G7}/description`, { description: "d" }],
  ["social.group_settings", { action: "social_links", groupId: 7 }, "GET", `${G7}/social-links`],
  ["social.group_settings", { action: "social_link_add", groupId: 7, linkType: "Discord", url: "https://discord.gg/x", title: "D" }, "POST", `${G7}/social-links`, { type: "Discord", url: "https://discord.gg/x", title: "D" }],
  ["social.group_settings", { action: "social_link_update", groupId: 7, linkId: 3, linkType: "Twitter", url: "u", title: "T" }, "PATCH", `${G7}/social-links/3`, { type: "Twitter", url: "u", title: "T" }],
  ["social.group_settings", { action: "social_link_delete", groupId: 7, linkId: 3 }, "DELETE", `${G7}/social-links/3`],
  ["social.group_settings", { action: "notification_pref", groupId: 7, enabled: false, notificationType: 1 }, "PATCH", `${G7}/notification-preference`, { notificationsEnabled: false, type: 1 }],
  ["social.group_settings", { action: "pending" }, "GET", `${GR}/user/groups/pending`],
  ["social.group_settings", { action: "primary_set", groupId: 7 }, "POST", `${GR}/user/groups/primary`, { groupId: 7 }],
  ["social.group_settings", { action: "primary_clear" }, "DELETE", `${GR}/user/groups/primary`],
  ["social.group_settings", { action: "delete_role", groupId: 7, roleId: 9 }, "DELETE", `${G7}/rolesets/9`],
  ["social.group_settings", { action: "deactivate", groupId: 7, expectedGroupName: "Slob" }, "POST", `${G7}/deactivate`, undefined, [[`${G7}`, "GET", { id: 7, name: "Slob" }]]],
  ["social.group_settings", { action: "claim", groupId: 7, expectedGroupName: "Slob" }, "POST", `${G7}/claim-ownership`, undefined, [[`${G7}`, "GET", { id: 7, name: "Slob" }]]],
  ["social.group_settings", { action: "change_owner", groupId: 7, userId: 5, expectedNewOwnerId: 5, expectedGroupName: "Slob" }, "POST", `${G7}/change-owner`, { userId: 5 },
    [[`${GR}/users/5/groups/roles`, "GET", { data: [{ group: { id: 7 } }] }], [`${G7}`, "GET", { id: 7, name: "Slob" }]]],
  ["social.group_settings", { action: "rename", groupId: 7, name: "New", expectedPrice: 100 }, "PATCH", `${G7}/name`, { name: "New" }, [["configuration/metadata", "GET", { groupNameChangeConfiguration: { cost: 100 } }]]],

  ["social.group_moderation", { action: "decline_join", groupId: 7, userId: 5 }, "DELETE", `${G7}/join-requests/users/5`],
  ["social.group_moderation", { action: "decline_join", groupId: 7, userIds: [5, 6] }, "DELETE", `${G7}/join-requests`, { UserIds: [5, 6] }],
  ["social.group_moderation", { action: "bans", groupId: 7 }, "GET", `${G7}/bans?limit=25`],
  ["social.group_moderation", { action: "ban", groupId: 7, userId: 5 }, "POST", `${G7}/bans/5`, {}],
  ["social.group_moderation", { action: "unban", groupId: 7, userId: 5 }, "DELETE", `${G7}/bans/5`],
  ["social.group_moderation", { action: "keywords", groupId: 7 }, "GET", `${G7}/blocked-keywords?limit=25`],
  ["social.group_moderation", { action: "keyword_add", groupId: 7, keyword: "spam" }, "POST", `${G7}/blocked-keywords`, { keywords: "spam", isPrivate: false }],
  ["social.group_moderation", { action: "keyword_update", groupId: 7, keywordId: 4, keyword: "x", isPrivate: true }, "PATCH", `${G7}/blocked-keywords/4`, { keyword: "x", isPrivate: true }],
  ["social.group_moderation", { action: "keyword_delete", groupId: 7, keywordId: 4 }, "DELETE", `${G7}/blocked-keywords/4`],
  ["social.group_moderation", { action: "forums", groupId: 7 }, "GET", `${G7}/forums?archived=false&limit=25`],
  ["social.group_moderation", { action: "forum_posts", groupId: 7, categoryId: "c1", pinned: true }, "GET", `${G7}/forums/c1/posts/pinned?includeCommentCount=true&limit=25`],
  ["social.group_moderation", { action: "forum_comments", groupId: 7, categoryId: "c1", postId: "p1" }, "GET", `${G7}/forums/c1/posts/p1/comments?limit=25`],
  ["social.group_moderation", { action: "announcements", groupId: 7 }, "GET", `${G7}/announcements?limit=25`],
  ["social.group_moderation", { action: "announcement_draft", groupId: 7, title: "T", content: "C" }, "POST", `${G7}/announcements/drafts`, { title: "T", content: "C" }],
  ["social.group_moderation", { action: "announcement_publish", groupId: 7, draftId: "d1", sendNotifications: true }, "POST", `${G7}/announcements/drafts/d1/publish?sendNotifications=true`],
  ["social.group_moderation", { action: "announcement_update", groupId: 7, announcementId: "a1", title: "T", content: "C" }, "PATCH", `${G7}/announcements/a1`, { title: "T", content: "C" }],
  ["social.group_moderation", { action: "announcement_delete", groupId: 7, announcementId: "a1" }, "DELETE", `${G7}/announcements/a1`],
  ["social.group_moderation", { action: "relationships", groupId: 7, relationship: "allies", requests: true }, "GET", `${G7}/relationships/allies/requests?StartRowIndex=0&MaxRows=50`],
  ["social.group_moderation", { action: "relationship_request", groupId: 7, relationship: "enemies", otherGroupId: 8 }, "POST", `${G7}/relationships/enemies/8`],
  ["social.group_moderation", { action: "relationship_accept", groupId: 7, relationship: "allies", otherGroupId: 8 }, "POST", `${G7}/relationships/allies/requests/8`],
  ["social.group_moderation", { action: "relationship_decline", groupId: 7, relationship: "allies", otherGroupId: 8 }, "DELETE", `${G7}/relationships/allies/requests/8`],
  ["social.group_moderation", { action: "relationship_remove", groupId: 7, relationship: "allies", otherGroupId: 8 }, "DELETE", `${G7}/relationships/allies/8`],
];

test("every action: exact endpoint, method and body", async () => {
  for (const [op, params, method, url, body, routes] of CASES) {
    const { r, last } = await run(op, params, routes);
    const what = `${op} ${JSON.stringify(params)}`;
    assert.equal(r.ok, true, `${what}: ${JSON.stringify(r)}`);
    assert.equal(last.method, method, what);
    assert.equal(last.url, url, what);
    assert.deepEqual(last.body, body, what);
  }
});

test("friend lists get their names from one lookup, and keep the ids with a note when it fails", async () => {
  const US = "https://users.roblox.com/v1/users", blank = () => json({ data: [{ id: 5, name: "", displayName: "" }, { id: 6, name: "", displayName: "" }] });
  const users = { data: [{ id: 5, name: "ann", displayName: "Ann", hasVerifiedBadge: false }, { id: 6, name: "bob", displayName: "Bob", hasVerifiedBadge: false }] };
  const named = [{ id: 5, name: "ann", displayName: "Ann" }, { id: 6, name: "bob", displayName: "Bob" }];
  const x = await run("social.friends", { action: "list" }, [["/users/1/friends", "GET", blank], [US, "POST", users]]);
  assert.deepEqual(x.r, { ok: true, data: { data: named } });
  assert.deepEqual(x.writes, [{ url: US, method: "POST", body: { userIds: [5, 6], excludeBannedUsers: false } }], "one lookup for the whole list");
  // Followers and requests hold an id only; trusted candidates are PageItems with a userId.
  for (const [p, part, answer, rows] of [[{ action: "followers" }, "/followers", { data: [{ id: 5 }, { id: 6 }] }, (d) => d.data], [{ action: "requests" }, "/friends/requests", { data: [{ friendRequest: { senderId: 5 }, id: 5 }] }, (d) => d.data],
    [{ action: "trusted", kind: "candidates" }, "/candidates", { PageItems: [{ userId: 6, state: "None" }] }, (d) => d.PageItems]]) {
    const { r } = await run("social.friends", p, [[part, "GET", answer], [US, "POST", users]]);
    assert.ok(rows(r.data).every((u) => u.name && u.displayName), JSON.stringify(p)); assert.equal(r.data.note, undefined);
  }
  for (const down of [() => json({}, 500), () => json({ data: [] })]) {
    const { r } = await run("social.friends", { action: "list" }, [["/users/1/friends", "GET", blank], [US, "POST", down]]);
    assert.equal(r.ok, true); assert.deepEqual(r.data.data.map((u) => u.id), [5, 6]); assert.match(r.data.note, /^Names are missing for 2 of 2 users/);
  }
  const many = await run("social.friends", { action: "list" }, [["/users/1/friends", "GET", { data: Array.from({ length: 150 }, (_, i) => ({ id: i + 1, name: "" })) }]]);
  assert.deepEqual(many.writes.map((w) => w.body.userIds.length), [100, 50]);
});

test("list sizes stay inside what Roblox accepts (live 2026-12-20)", async () => {
  const size = async (op, p) => { const { calls } = await run(op, p); return Number(new URL(calls.at(-1).url).searchParams.get(p.action === "blocked" ? "count" : "limit")); };
  for (const [p, max] of [[{ action: "trusted", kind: "candidates" }, 50], [{ action: "blocked" }, 50], [{ action: "followers" }, 100]]) assert.equal(await size("social.friends", { ...p, limit: 100 }), max, p.action);
  for (const p of [{ action: "forums" }, { action: "forum_posts", categoryId: "c" }, { action: "forum_comments", categoryId: "c", postId: "p" }, { action: "announcements" }]) {
    assert.equal(await size("social.group_moderation", { ...p, groupId: 7, limit: 100 }), 25, p.action);
  }
});

test("enemy requests do not exist: refused before any request; a wrong notification channel too", async () => {
  for (const [op, p] of [["social.group_moderation", { action: "relationships", groupId: 7, relationship: "enemies", requests: true }], ["social.group_moderation", { action: "relationship_accept", groupId: 7, relationship: "enemies", otherGroupId: 8 }],
    ["social.group_moderation", { action: "relationship_decline", groupId: 7, relationship: "enemies", otherGroupId: 8 }]]) {
    const { r, calls } = await run(op, p);
    assert.equal(r.code, "bad_request", p.action); assert.match(r.error, /Only allies have requests/); assert.equal(calls.length, 0);
  }
  const bad = await run("social.messages", { action: "creator_notifications", channel: 2 });
  assert.match(bad.r.error, /channel must be 8/); assert.ok(!bad.calls.some((c) => c.url.startsWith(CN)));
});

test("look_preview and look_create are gone: Roblox answers 403 to the preview, and create sends the same body", async () => {
  for (const action of ["look_preview", "look_create"]) {
    const { r, calls } = await run("social.outfits", { action, name: "L", assetIds: [10] });
    assert.equal(r.ok, false); assert.equal(calls.length, 0);
    assert.ok(!T.DEFS.find((d) => d.tool.name === "roxtra_outfits").schema.properties.action.enum.includes(action));
  }
});

test("dryRun: a write per tool returns the exact request and sends nothing", async () => {
  const dry = [
    ["social.friends", { action: "unfriend", userId: 5 }], ["social.messages", { action: "chat_send", conversationId: "c-1", content: "hi" }],
    ["social.play", { action: "join_game", placeId: 3 }], ["social.avatar", { action: "wear", assetIds: [12] }, [avatarRoute]],
    ["social.outfits", { action: "delete", outfitId: 4 }], ["social.profile", { action: "about_set", description: "x" }],
    ["social.group_settings", { action: "shout", groupId: 7, message: "m" }], ["social.group_moderation", { action: "ban", groupId: 7, userId: 5 }],
    ["social.messages", { action: "inbox_mark", messageIds: [1], mark: "read" }],
  ];
  for (const [op, params, routes] of dry) {
    const { r, writes } = await run(op, { ...params, dryRun: true }, routes);
    assert.equal(r.ok, true, op);
    assert.equal(r.data.dryRun, true, op);
    assert.equal(writes.length, 0, `${op} sent nothing`);
  }
  const { r } = await run("social.friends", { action: "unfriend", userId: 5, dryRun: true });
  assert.deepEqual([r.data.method, r.data.url, r.data.body], ["POST", `${FR}/users/5/unfriend`, {}]);
});

test("chat_send to a userId creates the conversation first, then sends to its id; dryRun shows both", async () => {
  const { r, writes } = await run("social.messages", { action: "chat_send", userId: 5, content: "yo" }, [["create-conversations", "POST", { conversations: [{ id: "uuid-9" }] }]]);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(writes.map((w) => w.url), [`${CH}/create-conversations`, `${CH}/send-messages`]);
  assert.deepEqual(writes[0].body, { conversations: [{ type: "one_to_one", participant_user_ids: [5] }], include_user_data: true });
  assert.deepEqual(writes[1].body, { conversation_id: "uuid-9", messages: [{ content: "yo" }] });
  const noId = await run("social.messages", { action: "chat_send", userId: 5, content: "yo" }, [["create-conversations", "POST", { conversations: [] }]]);
  assert.equal(noId.r.ok, false); assert.equal(noId.writes.length, 1, "nothing sent without a conversation id");
  const d = await run("social.messages", { action: "chat_send", userId: 5, content: "yo", dryRun: true });
  assert.equal(d.writes.length, 0); assert.equal(d.r.data.requests.length, 2);
});

test("money and target guards refuse a mismatch and send nothing", async () => {
  const meta = ["configuration/metadata", "GET", { groupConfiguration: { cost: 100 }, groupNameChangeConfiguration: { cost: 100 } }];
  let x = await run("social.group_settings", { action: "rename", groupId: 7, name: "N", expectedPrice: 80 }, [meta]);
  assert.equal(x.r.code, "price_changed"); assert.equal(x.writes.length, 0);
  x = await run("social.group_settings", { action: "rename", groupId: 7, name: "N", expectedPrice: 100, dryRun: true }, [meta]);
  assert.equal(x.r.data.quote.cost, 100); assert.equal(x.writes.length, 0);
  x = await run("social.group_settings", { action: "deactivate", groupId: 7, expectedGroupName: "Other" }, [[G7, "GET", { name: "Slob" }]]);
  assert.equal(x.r.code, "target_mismatch"); assert.equal(x.writes.length, 0);
  x = await run("social.group_settings", { action: "change_owner", groupId: 7, userId: 5, expectedNewOwnerId: 6, expectedGroupName: "Slob" });
  assert.equal(x.r.code, "target_mismatch"); assert.equal(x.writes.length, 0);
  x = await run("social.group_settings", { action: "change_owner", groupId: 7, userId: 5, expectedNewOwnerId: 5, expectedGroupName: "Slob" },
    [[`${GR}/users/5/groups/roles`, "GET", { data: [{ group: { id: 99 } }] }], [G7, "GET", { name: "Slob" }]]);
  assert.equal(x.r.code, "target_mismatch", "not a member"); assert.equal(x.writes.length, 0);
});

const stage = (bytes) => {
  const fileId = createHash("md5").update(String(Math.random())).digest("hex").slice(0, 24);
  S.stageChunk({ fileId, index: 0, count: 1, data: Buffer.from(bytes).toString("base64") });
  return { fileId, name: "icon.png", mime: "image/png", size: bytes.length, sha256: createHash("sha256").update(Buffer.from(bytes)).digest("hex") };
};
test("create_group: multipart with the icon after the cost guard; a wrong price sends nothing; icon is a PATCH multipart", async () => {
  const meta = ["configuration/metadata", "GET", { groupConfiguration: { cost: 100 } }];
  let x = await run("social.group_settings", { action: "create_group", name: "G", file: stage([1, 2, 3]), expectedPrice: 99 }, [meta]);
  assert.equal(x.r.code, "price_changed"); assert.equal(x.writes.length, 0);
  x = await run("social.group_settings", { action: "create_group", name: "G", description: "d", file: stage([1, 2, 3]), expectedPrice: 100 }, [meta]);
  assert.equal(x.r.ok, true, JSON.stringify(x.r));
  assert.equal(x.last.url, `${GR}/groups/create`); assert.equal(x.last.method, "POST");
  assert.equal(x.last.body.get("name"), "G"); assert.equal(x.last.body.get("Files").name, "icon.png"); assert.equal(x.last.body.get("publicGroup"), "true");
  x = await run("social.group_settings", { action: "icon", groupId: 7, file: stage([4, 5]) });
  assert.deepEqual([x.last.method, x.last.url, x.last.body.get("Files").size], ["PATCH", `${GR}/groups/icon?groupId=7`, 2]);
});

test("avatar and outfit wear: outfit wear sends only the owned parts", async () => {
  const x = await run("social.outfits", { action: "wear", outfitId: 4 }, [
    ["/v4/outfits/4/details", "GET", { outfitModel: { assets: [{ id: 10 }, { id: 11 }], bodyColors: { headColor: "#111111" }, playerAvatarType: 1 } }],
    ["/items/Asset/10/is-owned", "GET", true], ["/items/Asset/11/is-owned", "GET", false]]);
  assert.equal(x.r.ok, true, JSON.stringify(x.r));
  assert.deepEqual(x.r.data.skippedNotOwned, [11]);
  assert.deepEqual(x.last.body, { updateTypes: ["UpdateAssets", "UpdateBodyColors", "UpdateAvatarType"], avatarDefinition: { updateAvatarModel: { assets: [{ id: 10 }], bodyColors: { headColor: "#111111" }, playerAvatarType: 1 } } });
  assert.equal((await run("social.avatar", { action: "body_colors", bodyColors: { headColor: "red" } })).r.code, "bad_request");
});

/** The browser's tabs. says: tab id -> what its page answers; a tab that is not in it has nobody who listens. */
function tabs(open, says) {
  const asked = [], made = [], gone = [];
  chrome.tabs = {
    query: async () => open, create: async (o) => { made.push(o); return { id: 99 }; }, remove: async (id) => { gone.push(id); },
    sendMessage: async (id, m) => { asked.push([id, m.type]); const v = says[id]; const now = typeof v === "function" ? v() : v; if (now === undefined) throw new Error("nobody"); return { ok: true, value: now }; },
  };
  return { asked, made, gone };
}
const T40 = "T".repeat(40), FAR = [["authentication-ticket", "POST", () => assert.fail("the worker has no key: it must not ask itself")]];

// Break: ask for the ticket with the worker's own fetch again.
test("play: join_user refuses without a server; joins return a roblox-player URI built from a ticket that a Roblox page asked for", async () => {
  let x = await run("social.play", { action: "join_user", userId: 5 }, [["presence/users", "POST", { userPresences: [{ userId: 5, userPresenceType: 1 }] }]]);
  assert.equal(x.r.code, "not_joinable");
  const t = tabs([{ id: 7, incognito: true }, { id: 8 }, { id: 9 }], { 7: "wrong", 9: T40 });
  x = await run("social.play", { action: "join_user", userId: 5 }, [["presence/users", "POST", { userPresences: [{ userId: 5, placeId: 3, gameId: "job-1" }] }], ...FAR]);
  assert.equal(x.r.ok, true, JSON.stringify(x.r));
  assert.deepEqual(x.r.data.target, { kind: "server", placeId: 3, jobId: "job-1" });
  assert.match(x.r.data.uri, /^roblox-player:1\+launchmode:play\+gameinfo:T{40}\+/);
  assert.match(decodeURIComponent(x.r.data.uri), /request=RequestGameJob&.*placeId=3&gameId=job-1/);
  assert.deepEqual([t.asked, t.made], [[[8, "rx-ticket"], [9, "rx-ticket"]], []], "an old page that does not listen is passed over");
});

// Break: ask the next tab after a no, or leave the tab we opened.
test("play: a no is not asked twice; without a Roblox page one is opened for it, and closed", async () => {
  let t = tabs([{ id: 8 }, { id: 9 }], { 8: null, 9: T40 });
  assert.equal((await run("social.play", { action: "join_game", placeId: 3 }, FAR)).r.code, "no_ticket"); assert.equal(t.asked.length, 1);
  let tries = 0; t = tabs([], { 99: () => ++tries < 3 ? undefined : T40 });
  assert.equal((await run("social.play", { action: "join_game", placeId: 3 }, FAR)).r.ok, true);
  assert.deepEqual([tries, t.made, t.gone], [3, [{ url: "https://www.roblox.com/home", active: false }], [99]]);
  t = tabs([], { 99: null }); assert.equal((await run("social.play", { action: "join_game", placeId: 3 }, FAR)).r.code, "no_ticket"); assert.deepEqual([t.asked.length, t.gone], [1, [99]]);
});

test("logout_others: logs out, checks the session, then re-saves; locked vault and signed-out paths", async () => {
  const realFetch = globalThis.fetch;
  const order = [];
  globalThis.__acct = { saveCurrentQueued: async () => { order.push("resave"); return { action: "updated", account: { userId: 1 } }; } };
  const logoutRoute = ["logoutfromallsessionsandreauthenticate", "POST", () => { order.push("logout"); return json({}); }];
  try {
    globalThis.fetch = async (url) => { order.push("check"); assert.equal(url, WHO); return json({ id: 1 }); };
    let x = await run("social.profile", { action: "logout_others" }, [logoutRoute]);
    assert.equal(x.r.ok, true, JSON.stringify(x.r));
    assert.deepEqual(order, ["logout", "check", "resave"], "the re-save runs after the logout and the session check");
    assert.equal(x.r.data.resaved, true);
    assert.equal(x.writes[0].url, "https://auth.roblox.com/v2/logoutfromallsessionsandreauthenticate");

    order.length = 0;
    globalThis.__acct = { saveCurrentQueued: async () => { order.push("resave"); throw Object.assign(new Error("Accounts are locked."), { code: "locked" }); } };
    x = await run("social.profile", { action: "logout_others" }, [logoutRoute]);
    assert.deepEqual(order, ["logout", "check", "resave"]);
    assert.equal(x.r.ok, true); assert.equal(x.r.data.resaved, false); assert.match(x.r.data.note, /locked/);

    order.length = 0;
    globalThis.fetch = async () => { order.push("check"); return json({}, 401); };
    x = await run("social.profile", { action: "logout_others" }, [logoutRoute]);
    assert.equal(x.r.code, "signed_out"); assert.deepEqual(order, ["logout", "check"], "no re-save when signed out");

    order.length = 0;
    x = await run("social.profile", { action: "logout_others", dryRun: true }, [logoutRoute]);
    assert.equal(x.r.data.dryRun, true); assert.equal(x.writes.length, 0); assert.deepEqual(order, []);
  } finally { globalThis.fetch = realFetch; }
});

test("bad params are refused before any request", async () => {
  for (const [op, params] of [["social.friends", { action: "unfriend" }], ["social.friends", { action: "nope" }], ["social.messages", { action: "chat_send", content: "x" }],
    ["social.avatar", { action: "emotes", emotes: [{ position: 9, assetId: 1 }] }], ["social.group_moderation", { action: "bans" }], ["social.unknown", { action: "x" }]]) {
    const { r, calls } = await run(op, params);
    assert.equal(r.ok, false, op); assert.equal(calls.filter((c) => c.method !== "GET").length, 0);
  }
});

// ── node side ──
const dir = mkdtempSync(join(tmpdir(), "rx-social-"));
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
process.umask(0o077); // a keys file that others can read is refused
process.env.ROXTRA_KEYS = join(dir, "keys.json");
writeFileSync(process.env.ROXTRA_KEYS, JSON.stringify({ keys: [{ apiKeyId: "k-g", creatorType: "Group", creatorId: 7, apikeySecret: "s3cret", cloudAuthInfo: { id: "k-g", scopes: [{ scopeType: "group", operations: ["write"], targetParts: ["*"] }] } },
  { creatorType: "User", creatorId: 5, apikeySecret: "u3cret", cloudAuthInfo: { id: "k-u", scopes: [{ scopeType: "group", operations: ["write"], targetParts: ["*"] }] } }] }));
const T = await import("../../scripts/tools/social.mjs");

test("roxtra_play run: opens the URI through the launcher only for a real join; not installed refuses before the bridge", async () => {
  const opened = [], bridged = [];
  T.launcher.open = (u) => opened.push(u);
  T.launcher.installed = () => true;
  const ctx = { bridge: async (op, p) => { bridged.push([op, p.action]); return { target: { kind: "public", placeId: 3 }, uri: "roblox-player:1+x" }; } };
  const r = await T.playRun({ action: "join_game", placeId: 3 }, ctx);
  assert.deepEqual(r, { launched: true, target: { kind: "public", placeId: 3 } }, "the ticket URI is never returned");
  assert.deepEqual(opened, ["roblox-player:1+x"]);
  await T.playRun({ action: "join_game", placeId: 3, dryRun: true }, ctx);
  await T.playRun({ action: "presence", userIds: [1] }, ctx);
  assert.equal(opened.length, 1, "dry runs and presence launch nothing");
  T.launcher.installed = () => false;
  bridged.length = 0;
  assert.equal((await T.playRun({ action: "join_game", placeId: 3 }, ctx)).code, "not_installed");
  assert.equal(bridged.length, 0, "no ticket is fetched when Roblox is not installed");
});

test("assign_role / unassign_role: finds the membership, then POSTs :assignRole with the role path; dryRun sends no write", async () => {
  const seen = [];
  const f = async (url, init) => {
    seen.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined, key: init.headers["x-api-key"] });
    if (url.includes("/memberships?")) return json({ groupMemberships: [{ path: "groups/7/memberships/abc" }] });
    return json({ path: "groups/7/memberships/abc" });
  };
  const r = await T.roleRun({ action: "assign_role", groupId: 7, userId: 5, roleId: 9 }, {}, f);
  assert.equal(r.ok, true);
  assert.equal(new URL(seen[0].url).searchParams.get("filter"), "user == 'users/5'");
  assert.deepEqual([seen[1].method, seen[1].url, seen[1].body], ["POST", "https://apis.roblox.com/cloud/v2/groups/7/memberships/abc:assignRole", { role: "groups/7/roles/9" }]);
  assert.equal(seen[1].key, "u3cret", "a user key: Roblox refuses community keys for roles");
  assert.equal(JSON.stringify(r).includes("3cret"), false);
  seen.length = 0;
  const d = await T.roleRun({ action: "unassign_role", groupId: 7, userId: 5, roleId: 9, dryRun: true }, {}, f);
  assert.equal(d.url, "https://apis.roblox.com/cloud/v2/groups/7/memberships/abc:unassignRole");
  assert.equal(seen.filter((s) => s.method === "POST").length, 0);
  let bridged = null;
  await T.roleRun({ action: "bans", groupId: 7 }, { bridge: async (op, p) => { bridged = [op, p.action]; return {}; } }, f);
  assert.deepEqual(bridged, ["social.group_moderation", "bans"]);
});

test("registry: 8 tools, write tools are not read-only", () => {
  assert.equal(T.DEFS.length, 8);
  assert.ok(T.DEFS.every((d) => d.tool.annotations.readOnlyHint === false));
  assert.equal(T.DEFS.find((d) => d.tool.name === "roxtra_group_settings").fileKind(), "Image");
});

// ── Review findings of PR #23 ──
const GS = "social.group_settings", GM = "social.group_moderation";
const META = ["configuration/metadata", "GET", { groupConfiguration: { cost: 100 }, groupNameChangeConfiguration: { cost: 100 } }];
const fresh = () => { delete store["mcp.jobs"]; };
const busy = () => json({}, 503);

test("rename after a 503: refused whatever the name or price, settled by the live name, resent only with force", async () => {
  fresh();
  let name = "Old";
  const routes = (status) => [META, ["/groups/7/name", "PATCH", () => json({}, status)], [G7, "GET", () => json({ id: 7, name })]];
  const go = (p = {}, status = 200, meta) => run(GS, { action: "rename", groupId: 7, name: "New", expectedPrice: 100, ...p }, meta ? [meta, ...routes(status)] : routes(status));
  const first = await go({}, 503);
  assert.deepEqual([first.r.code, first.writes.length], ["unknown_outcome", 1]); assert.match(first.r.error, /force:true/);
  const pricier = ["configuration/metadata", "GET", { groupNameChangeConfiguration: { cost: 200 } }];
  for (const x of [await go(), await go({ name: "Newer" }), await go({ expectedPrice: 200 }, 200, pricier), await go({ dryRun: true })])
    assert.deepEqual([x.r.code, x.writes.length], ["unknown_outcome", 0], JSON.stringify(x.r));
  assert.equal((await go({ groupId: 8 })).writes.length, 1, "another community is another purchase");
  name = "New";
  const done = await go();
  assert.deepEqual([done.r.data?.reconciled, done.r.data?.name, done.writes.length], [true, "New", 0], JSON.stringify(done.r));
  name = "Old"; await go({}, 503);
  assert.equal((await go({ force: true })).writes.length, 1);
  // An answer that is not JSON confirms nothing.
  const html = await run(GS, { action: "rename", groupId: 9, name: "N", expectedPrice: 100 }, [META, ["/name", "PATCH", () => new Response("<html>", { status: 200 })]]);
  assert.equal(html.r.code, "unknown_outcome");
});

test("create_group after a 503: one open try per user, settled only by an owned community of that name created after it", async () => {
  fresh();
  let roles = [], created = new Date().toISOString();
  const routes = (create) => [META, ["/groups/create", "POST", create], ["/users/1/groups/roles", "GET", () => json({ data: roles })], ["/v2/groups?groupIds=50", "GET", () => json({ data: [{ id: 50, created }] })]];
  const go = (p = {}, create = () => json({ id: 50 })) => run(GS, { action: "create_group", name: "G", file: stage([1, 2, 3]), expectedPrice: 100, ...p }, routes(create));
  assert.equal((await go({}, busy)).r.code, "unknown_outcome");
  const refused = async (p) => { const x = await go(p); assert.deepEqual([x.r.code, x.writes.length], ["unknown_outcome", 0], JSON.stringify(x.r)); };
  await refused(); await refused({ name: "Other" });
  roles = [{ group: { id: 50, name: "G" }, role: { rank: 1 } }]; await refused(); // a member, not the owner
  roles = [{ group: { id: 50, name: "G" }, role: { rank: 255 } }];
  created = "2020-01-01T00:00:00Z"; await refused(); // an older community
  created = new Date().toISOString();
  const done = await go();
  assert.deepEqual([done.r.data?.reconciled, done.r.data?.groupId, done.writes.length], [true, 50, 0], JSON.stringify(done.r));
  assert.equal((await go()).writes.length, 1, "settled: the next one is a new purchase");
});

test("dryRun shows the community costs without expectedPrice; an unreadable cost still refuses", async () => {
  fresh();
  for (const p of [{ action: "rename", groupId: 7, name: "N" }, { action: "create_group", name: "G" }]) {
    const go = (meta, extra = {}) => run(GS, { ...p, ...(p.action === "create_group" ? { file: stage([1]) } : {}), dryRun: true, ...extra }, [meta]);
    const x = await go(META);
    assert.deepEqual([x.r.data?.quote?.cost, x.writes.length], [100, 0], JSON.stringify(x.r));
    assert.equal((await go(META, { expectedPrice: 5 })).r.code, "price_changed");
    assert.equal((await go(["configuration/metadata", "GET", {}])).r.code, "price_unknown");
    assert.equal((await go(META, { dryRun: undefined })).r.code, "bad_request", "a real call still needs the price");
  }
  assert.equal(store["mcp.jobs"], undefined);
});

test("moderation ids cannot reach another endpoint: the two reported triggers and every path id", async () => {
  const T = { title: "T", content: "C" };
  for (const p of [{ action: "announcement_publish", draftId: "../../deactivate#" }, { action: "announcement_delete", announcementId: "../rolesets/9" }]) {
    const x = await run(GM, { groupId: 7, ...p });
    assert.deepEqual([x.r.code, x.calls.length], ["bad_request", 0], JSON.stringify(x.r));
  }
  for (const v of ["../x", "..", ".", "a/b", "1?x=1", "a%2fb", ""]) for (const [p, k] of [[{ action: "forum_posts" }, "categoryId"], [{ action: "forum_comments", postId: "p" }, "categoryId"], [{ action: "forum_comments", categoryId: "c" }, "postId"],
    [{ action: "announcement_publish" }, "draftId"], [{ action: "announcement_update", ...T }, "announcementId"], [{ action: "announcement_delete" }, "announcementId"]]) {
    const x = await run(GM, { groupId: 7, ...p, [k]: v, dryRun: true });
    assert.deepEqual([x.r.code, x.calls.length], ["bad_request", 0], JSON.stringify([p, v, x.r]));
  }
});

test("conflicting targets refuse before any request", async () => {
  for (const [op, p] of [["social.messages", { action: "chat_send", content: "x", conversationId: "c-1", userId: 5 }], [GM, { action: "decline_join", groupId: 7, userId: 5, userIds: [6] }],
    ["social.outfits", { action: "looks", lookId: 8, userId: 5 }], ["social.outfits", { action: "update", outfitId: 4, assetIds: [10], fromCurrent: true }]]) {
    const x = await run(op, p);
    assert.deepEqual([x.r.code, x.calls.length], ["bad_request", 0], JSON.stringify([p, x.r]));
  }
});

test("twoStepCode answers a 2-step challenge on every social write, and is never in a job, dry run or reply", async () => {
  fresh();
  const meta = Buffer.from(JSON.stringify({ userId: "55", challengeId: "in", actionType: "Generic" })).toString("base64");
  for (const [op, p] of [["social.friends", { action: "follow", userId: 5 }], ["social.friends", { action: "alias_set", userId: 5, alias: "" }], ["social.messages", { action: "chat_send", conversationId: "c-1", content: "hi" }],
    ["social.messages", { action: "chat_mark_read", conversationIds: ["a"] }], ["social.messages", { action: "inbox_mark", messageIds: [1], mark: "read" }], ["social.avatar", { action: "redraw" }], ["social.outfits", { action: "delete", outfitId: 4 }],
    ["social.outfits", { action: "wear", outfitId: 4 }], ["social.profile", { action: "about_set", description: "x" }], ["social.profile", { action: "trade_privacy_set", tradePrivacy: "Friends" }], [GS, { action: "shout", groupId: 7, message: "m" }],
    [GS, { action: "rename", groupId: 7, name: "N", expectedPrice: 100 }], [GM, { action: "ban", groupId: 7, userId: 5 }]]) {
    let asked = 0, code;
    const routes = [META, ["/v4/outfits/4/details", "GET", { outfitModel: { assets: [] } }], ["/authenticator/verify", "POST", (_u, i) => { code = JSON.parse(i.body).code; return json({ verificationToken: "vt" }); }], ["/challenge/v1/continue", "POST", {}],
      ...["POST", "PATCH", "DELETE", "PUT"].map((m) => ["", m, () => asked++ ? json({}) : json({}, 403, { "rblx-challenge-id": "c", "rblx-challenge-type": "twostepverification", "rblx-challenge-metadata": meta })])];
    const x = await run(op, { ...p, twoStepCode: "123456" }, routes);
    assert.deepEqual([x.r.ok, code], [true, "123456"], `${op} ${p.action}: ${JSON.stringify(x.r)}`);
    const d = await run(op, { ...p, twoStepCode: "123456", dryRun: true }, [META]);
    assert.ok(!JSON.stringify([x.r, d.r, store]).includes("123456"), `${op} ${p.action} leaks the code`);
  }
});

test("a refused community icon call does not keep its staged file", async () => {
  const file = stage([7, 8, 9]);
  assert.equal((await run(GS, { action: "icon", file })).r.code, "bad_request", "no groupId");
  assert.equal((await run(GS, { action: "icon", groupId: 7, file })).r.code, "bad_file", "the file was taken by the first call");
});

// ── new in the rewrite ──
// Break: let parts() or avatar() give an empty list for an answer it cannot read.
test("an avatar or outfit that cannot be read whole is never changed", async () => {
  const changed = (over) => ["/v4/avatar?", "GET", { ...AVNOW, ...over }], model = (over) => changed({ avatarModel: { ...AVNOW.avatarModel, ...over } });
  const wear = ["social.avatar", { action: "wear", assetIds: [12] }], remove = ["social.avatar", { action: "remove", assetIds: [10] }], save = ["social.outfits", { action: "create" }];
  for (const [[op, p], route] of [
    ...[wear, remove, save, ["social.outfits", { action: "update", outfitId: 4, fromCurrent: true }]].flatMap((x) => [["/v4/avatar?", "GET", {}], ["/v4/avatar?", "GET", () => new Response("<html>")], model({ assets: undefined }), model({ assets: {} }), model({ assets: [{ id: 10 }, { assetId: 11 }] })].map((r) => [x, r])),
    [["social.avatar", { action: "body_colors", bodyColors: { headColor: "#ABCDEF" } }], model({ bodyColors: null })], [["social.avatar", { action: "scales", scales: { height: 1 } }], model({ scales: {} })],
    [save, model({ bodyColors: undefined })], [save, model({ scales: undefined })], [save, model({ playerAvatarType: undefined })],
    ...[{ emotes: "x" }, {}, { emotes: [{ assetId: 100, position: 1 }, { id: 200 }] }, "x"].map((c) => [["social.avatar", { action: "emotes", emotes: [{ position: 3, assetId: 300 }] }], changed({ avatarConfigurations: c })]),
    [["social.outfits", { action: "wear", outfitId: 4 }], ["/v4/outfits/4/details", "GET", {}]], [["social.outfits", { action: "wear", outfitId: 4 }], ["/v4/outfits/4/details", "GET", { outfitModel: { assets: "x" } }]],
  ]) {
    const x = await run(op, p, [route]);
    assert.deepEqual([x.r.code, x.writes.length], ["lookup_failed", 0], JSON.stringify([p, x.r]));
  }
  const none = await run("social.avatar", { action: "emotes", emotes: [{ position: 3, assetId: 300 }] }, [changed({ avatarConfigurations: null })]);
  assert.deepEqual(none.last.body.avatarDefinition.updateAvatarConfig.emoteRequestModels, [{ assetId: 300, position: 3 }], "an avatar without any settings has no emotes");
});
// Break: count an unreadable ownership answer as "not owned"; send the outfit when nothing of it is owned; drop the limit of 4.
test("outfit wear: 4 ownership reads at a time; an unreadable one or an outfit you own nothing of changes nothing", async () => {
  const outfit = ["/v4/outfits/4/details", "GET", { outfitModel: { assets: Array.from({ length: 12 }, (_, i) => ({ id: i + 1 })) } }];
  let out = 0, most = 0;
  const owned = (answer) => ["/is-owned", "GET", async (u) => { most = Math.max(most, ++out); await new Promise((r) => setTimeout(r, 2)); out--; return json(answer(u)); }];
  const go = (answer) => run("social.outfits", { action: "wear", outfitId: 4 }, [outfit, owned(answer)]);
  assert.equal((await go(() => true)).r.data.worn, 12); assert.equal(most, 4);
  let x = await go((u) => u.includes("/7/") ? {} : true); assert.deepEqual([x.r.code, x.writes.length], ["lookup_failed", 0]);
  x = await go(() => false); assert.deepEqual([x.r.code, x.writes.length], ["not_owned", 0]);
});
// Break: give the first error as it is.
test("marking a long list: a part that fails says how much was done before", async () => {
  let n = 0;
  const x = await run("social.messages", { action: "inbox_mark", mark: "read", messageIds: Array.from({ length: 50 }, (_, i) => i + 1) }, [["mark-read", "POST", () => ++n === 3 ? json({}, 400) : json({ failedMessages: [] })]]);
  assert.deepEqual(x.writes.map((w) => w.body.messageIds.length), [20, 20, 10]);
  assert.equal(x.r.ok, false); assert.match(x.r.error, /2 of 3 parts were done/);
});
// Break: retry a chat message by itself.
test("a chat message whose answer is lost is sent once and reported as unclear", async () => {
  const x = await run("social.messages", { action: "chat_send", conversationId: "c-1", content: "hi" }, [["send-messages", "POST", () => { throw new TypeError("Failed to fetch"); }]]);
  assert.equal(x.r.ok, false); assert.equal(x.writes.length, 1);
});
