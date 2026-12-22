// Area tools (scripts/mcp.mjs spreads these). DEFS: tool definitions (tools/shared.mjs live/local/needs).
// UNTRUSTED: names of tools whose results carry user-written text. HELP: [group title, regex on tool names] for roxtra_help.
// Part E: social, avatar, account and community. Worker side: src/background/mcpSocial.ts (ops social.*).
import { spawn, execFileSync } from "node:child_process";
import { BOOL, CURSOR, FILE, FORCE, ID, INT, PATH_ID, ROBUX, STR, STR0, TWO_STEP, action, live, needs, obj } from "./shared.mjs";
import { ocRequest, pickKey } from "../oc/request.mjs";

const IDS = { type: "array", items: ID, minItems: 1, maxItems: 100 };
const NAT = { type: "integer", minimum: 0 };
const LIMIT = { ...INT, maximum: 100 };
const page = { cursor: CURSOR, limit: LIMIT }, WRITES = { dryRun: BOOL, twoStepCode: TWO_STEP };

const friends = needs(live("roxtra_friends", "social.friends",
  "Friends, followers, blocks and aliases of the active account. Reads: list, online (userId, default you), requests (people waiting for your answer), request_count, status (userIds), followers/followings (countOnly), trusted (kind candidates|requests|count = waiting requests|status + userId), blocked, block_check (userIds), alias_get (userIds). Writes: send_request, accept, decline, unfriend, follow, unfollow, block, unblock (userId), alias_set (userId, alias; empty clears). Bursts of friend or follow writes can hit a captcha (code captcha). dryRun shows a write unsent.",
  obj({ action: action("list", "online", "requests", "request_count", "send_request", "accept", "decline", "unfriend", "status", "follow", "unfollow", "followers", "followings", "trusted", "block", "unblock", "blocked", "block_check", "alias_get", "alias_set"),
    userId: ID, userIds: IDS, kind: action("candidates", "requests", "count", "status"), countOnly: BOOL, alias: { ...STR0, maxLength: 20 }, ...page, ...WRITES }, ["action"])),
{ send_request: ["userId"], accept: ["userId"], decline: ["userId"], unfriend: ["userId"], follow: ["userId"], unfollow: ["userId"], block: ["userId"], unblock: ["userId"],
  status: ["userIds"], block_check: ["userIds"], alias_get: ["userIds"], alias_set: ["userId", "alias"], trusted: ["kind"] });

const messages = needs(live("roxtra_messages", "social.messages",
  "Chat, inbox and notifications of the active account. Reads: chats (cursor), chat_unread, inbox (tab inbox|sent|news|archive, page), inbox_get (messageId), notifications (startIndex, limit), notifications_unread, creator_notifications (Creator Hub's bell; channel 8 by default, 7 is the only other one), chat_messages (conversationId, cursor; does not mark read). Writes: chat_send (content, to conversationId or userId: a new chat is created first), chat_mark_read (conversationIds), inbox_mark (messageIds, mark read|unread|archive|unarchive), notifications_clear, creator_notifications_read (marks that bell read; channel 8 by default). dryRun shows a write unsent.",
  obj({ action: action("chats", "chat_unread", "chat_mark_read", "chat_messages", "chat_send", "inbox", "inbox_get", "inbox_mark", "notifications", "notifications_unread", "notifications_clear", "creator_notifications", "creator_notifications_read"),
    conversationId: { ...STR, maxLength: 200 }, content: { ...STR, maxLength: 1000 }, userId: ID, conversationIds: { type: "array", items: { ...STR, maxLength: 200 }, minItems: 1, maxItems: 100 }, messageId: ID, messageIds: { ...IDS, maxItems: 200 },
    mark: action("read", "unread", "archive", "unarchive"), tab: action("inbox", "sent", "news", "archive"), page: ID, startIndex: NAT, channel: { type: "integer", minimum: 7, maximum: 8 }, ...page, ...WRITES }, ["action"])),
{ chat_messages: ["conversationId"], chat_send: ["content", "conversationId^userId"], chat_mark_read: ["conversationIds"], inbox_get: ["messageId"], inbox_mark: ["messageIds", "mark"] });

// ── roxtra_play: presence in the worker; joins get a ticket there and open the Roblox player on this PC ──
/** The OS launcher; tests replace it so nothing opens. */
export const launcher = {
  installed() {
    if (process.platform === "darwin") try { execFileSync("open", ["-Ra", "Roblox"], { stdio: "ignore" }); return true; } catch { return false; }
    if (process.platform !== "win32") try { return !!execFileSync("xdg-mime", ["query", "default", "x-scheme-handler/roblox-player"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return false; } // a server has no xdg-mime
    try { execFileSync("reg", ["query", "HKCU\\Software\\Classes\\roblox-player"], { stdio: "ignore" }); return true; } catch { /* not per-user */ }
    try { execFileSync("reg", ["query", "HKCR\\roblox-player"], { stdio: "ignore" }); return true; } catch { return false; }
  },
  open(uri) {
    // No shell: the URI holds % and + that cmd would mangle.
    const [cmd, args] = process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", uri]] : process.platform === "darwin" ? ["open", [uri]] : ["xdg-open", [uri]];
    spawn(cmd, args, { detached: true, stdio: "ignore" }).on("error", () => {}).unref(); // unheard, an error would end the helper
  },
};
const JOINS = new Set(["join_game", "join_server", "join_user"]);
async function playRun(args, ctx) {
  if (!JOINS.has(args.action) || args.dryRun === true) return ctx.bridge("social.play", args);
  if (!launcher.installed()) return { ok: false, code: "not_installed", error: "Roblox isn't on this computer (nothing here opens roblox-player links), so no game was joined. Join on a computer with Roblox." };
  const d = await ctx.bridge("social.play", args);
  if (typeof d?.uri !== "string" || !d.uri.startsWith("roblox-player:")) return { ok: false, code: "error", error: "The browser did not return a launch link." };
  launcher.open(d.uri);
  // The URI holds a login ticket: never returned.
  return { launched: true, target: d.target };
}
const play = needs({ ...live("roxtra_play", "social.play",
  "Presence and joining games on this PC. presence (userIds) reads. join_game (placeId), join_server (placeId, jobId) and join_user (userId: refuses unless Roblox shows their server) open the Roblox player here as the active account. dryRun shows the target without launching.",
  obj({ action: action("presence", "join_game", "join_server", "join_user"), userIds: IDS, userId: ID, placeId: ID, jobId: { ...STR, maxLength: 200 }, dryRun: BOOL }, ["action"])), run: playRun },
{ presence: ["userIds"], join_game: ["placeId"], join_server: ["placeId", "jobId"], join_user: ["userId"] });

const CAMERA = obj({ fieldOfViewDeg: { type: "number" }, yRotDeg: { type: "number" }, distanceScale: { type: "number" } });
const avatar = needs(live("roxtra_avatar", "social.avatar",
  "The active account's avatar. Reads: get (everything worn and configured), rules. Writes (each reads the live avatar, merges, writes it whole): wear / remove (assetIds), body_colors (bodyColors {headColor:\"#RRGGBB\",...}), scales (scales {height,width,head,depth,proportion,bodyType}), rig (avatarType R6|R15), emotes (emotes [{position 1-8, assetId; 0 empties}]), thumbnail_camera (thumbnails [{thumbnailType, emoteAssetId, camera}]), redraw. Only owned items can be worn. dryRun shows the exact PATCH.",
  obj({ action: action("get", "rules", "wear", "remove", "body_colors", "scales", "rig", "emotes", "thumbnail_camera", "redraw"),
    assetIds: { ...IDS, maxItems: 50 }, bodyColors: { type: "object" }, scales: { type: "object" }, avatarType: action("R6", "R15"),
    emotes: { type: "array", items: obj({ position: { ...INT, maximum: 8 }, assetId: NAT }, ["position", "assetId"]), minItems: 1, maxItems: 8 },
    thumbnails: { type: "array", items: obj({ thumbnailType: { ...NAT, maximum: 2 }, emoteAssetId: NAT, camera: CAMERA }, ["thumbnailType", "emoteAssetId", "camera"]), minItems: 1, maxItems: 3 }, ...WRITES }, ["action"])),
{ wear: ["assetIds"], remove: ["assetIds"], body_colors: ["bodyColors"], scales: ["scales"], rig: ["avatarType"], emotes: ["emotes"], thumbnail_camera: ["thumbnails"] });

const outfits = needs(live("roxtra_outfits", "social.outfits",
  "Outfits and looks. Reads: list (userId, default you), get (outfitId), pin_get (universeId), looks (lookId, else userId's list). Writes: create (name; assetIds, else what you wear now), update (outfitId; name, assetIds or fromCurrent), delete, wear (outfitId: only parts you own), pin / unpin (universeId, outfitId), look_update (lookId; name, description), look_delete. dryRun shows a write unsent.",
  obj({ action: action("list", "get", "create", "update", "delete", "wear", "pin_get", "pin", "unpin", "looks", "look_update", "look_delete"),
    userId: ID, outfitId: ID, universeId: ID, lookId: ID, name: { ...STR, maxLength: 100 }, description: { ...STR0, maxLength: 1000 }, assetIds: { ...IDS, maxItems: 50 },
    fromCurrent: BOOL, ...page, ...WRITES }, ["action"])),
{ get: ["outfitId"], update: ["outfitId"], delete: ["outfitId"], wear: ["outfitId"], pin_get: ["universeId"], pin: ["universeId", "outfitId"], unpin: ["universeId"],
  look_update: ["lookId"], look_delete: ["lookId"] });

const profile = needs(live("roxtra_profile", "social.profile",
  "The active account's profile and settings. Reads: display_name_check (displayName), favorite_games, username_history, badge_dates (userId; badgeIds for award dates), theme_get, locale_get, promotion_channels, privacy_get, trade_privacy_get, security_get (2-step methods; never recovery codes). Writes: display_name_set (7-day cooldown), about_set (description), theme_set (Light|Dark), locale_set (locale like en_us), promotion_channels_set, privacy_set (settings, keys as privacy_get shows), trade_privacy_set, logout_others (signs out every other session, then re-saves this login in ROXTRA). Pass twoStepCode when Roblox asks for 2-step. dryRun shows a write unsent.",
  obj({ action: action("display_name_check", "display_name_set", "about_set", "favorite_games", "username_history", "badge_dates", "theme_get", "theme_set", "locale_get", "locale_set",
    "promotion_channels", "promotion_channels_set", "privacy_get", "privacy_set", "trade_privacy_get", "trade_privacy_set", "security_get", "logout_others"),
    userId: ID, displayName: { ...STR, minLength: 3, maxLength: 20 }, description: { ...STR0, maxLength: 1000 }, badgeIds: IDS, theme: action("Light", "Dark"), locale: { ...STR, maxLength: 10 },
    facebook: { ...STR0, maxLength: 200 }, twitter: { ...STR0, maxLength: 200 }, youtube: { ...STR0, maxLength: 200 }, twitch: { ...STR0, maxLength: 200 }, guilded: { ...STR0, maxLength: 200 },
    visibility: action("NoOne", "Friends", "FriendsAndFollowing", "FriendsFollowingAndFollowers", "AllUsers"), settings: { type: "object" },
    tradePrivacy: action("Disabled", "NoOne", "Friends", "TopFriends", "Following", "Followers", "All"), twoStepCode: TWO_STEP, ...page, dryRun: BOOL }, ["action"])),
{ display_name_check: ["displayName"], display_name_set: ["displayName"], about_set: ["description"], theme_set: ["theme"], locale_set: ["locale"], privacy_set: ["settings"], trade_privacy_set: ["tradePrivacy"] });

const groupSettings = needs({ ...live("roxtra_group_settings", "social.group_settings",
  "Run a community (groupId). Reads: settings_get, social_links, pending (your pending join requests). Writes: shout (message; empty clears), settings_set (isApprovalRequired, areEnemiesAllowed, areGroupFundsVisible, areGroupGamesVisible, isMemberListVisibleToPublic, verificationLevel, accountTenureRequirement, slowmode), description, icon (file), social_link_add/update/delete (linkType, url, title; linkId), notification_pref (enabled, notificationType 0-4), primary_set, primary_clear, delete_role (roleId; must be empty), change_owner (userId, expectedNewOwnerId, expectedGroupName), deactivate / claim (expectedGroupName). Spends Robux: rename (name) and create_group (name, file, description, publicGroup) take expectedPrice (dryRun:true shows the live cost without it) and refuse with price_changed on any difference. With no clear answer from Roblox the same spend is refused (unknown_outcome): check that it did not go through, then repeat with force:true. Pass twoStepCode when Roblox asks for 2-step. dryRun shows a write unsent.",
  obj({ action: action("shout", "settings_get", "settings_set", "description", "rename", "icon", "social_links", "social_link_add", "social_link_update", "social_link_delete", "notification_pref", "pending",
    "primary_set", "primary_clear", "create_group", "delete_role", "change_owner", "deactivate", "claim"),
    groupId: ID, message: { ...STR0, maxLength: 255 }, description: { ...STR0, maxLength: 1000 }, name: { ...STR, maxLength: 50 }, file: FILE, expectedPrice: ROBUX, publicGroup: BOOL,
    isApprovalRequired: BOOL, areEnemiesAllowed: BOOL, areGroupFundsVisible: BOOL, areGroupGamesVisible: BOOL, isMemberListVisibleToPublic: BOOL, verificationLevel: NAT, accountTenureRequirement: NAT, slowmode: NAT,
    linkId: ID, linkType: action("Facebook", "Twitter", "YouTube", "Twitch", "GooglePlus", "Discord", "RobloxGroup", "Amazon", "Guilded"), url: { ...STR, maxLength: 500 }, title: { ...STR, maxLength: 100 },
    enabled: BOOL, notificationType: { ...NAT, maximum: 4 }, roleId: ID, userId: ID, expectedNewOwnerId: ID, expectedGroupName: { ...STR, maxLength: 100 }, force: FORCE, ...WRITES }, ["action"])),
  fileKind: () => "Image" },
{ shout: ["groupId", "message"], settings_get: ["groupId"], settings_set: ["groupId"], description: ["groupId", "description"], rename: ["groupId", "name", "expectedPrice|dryRun"], icon: ["groupId", "file"],
  social_links: ["groupId"], social_link_add: ["groupId", "linkType", "url", "title"], social_link_update: ["groupId", "linkId", "linkType", "url", "title"], social_link_delete: ["groupId", "linkId"],
  notification_pref: ["groupId", "enabled"], primary_set: ["groupId"], create_group: ["name", "file", "expectedPrice|dryRun"], delete_role: ["groupId", "roleId"],
  change_owner: ["groupId", "userId", "expectedNewOwnerId", "expectedGroupName"], deactivate: ["groupId", "expectedGroupName"], claim: ["groupId", "expectedGroupName"] });

// ── roxtra_group_moderation: cookie actions in the worker; assign_role / unassign_role with a saved Open Cloud key ──
async function roleRun(args, ctx, fetchImpl = fetch) {
  if (args.action !== "assign_role" && args.action !== "unassign_role") return ctx.bridge("social.group_moderation", args);
  const { groupId, userId, roleId } = args;
  if (![groupId, userId, roleId].every((x) => Number.isSafeInteger(x) && x > 0)) return { ok: false, code: "bad_params", error: "groupId, userId and roleId must be positive integers." };
  // a user key on purpose: Roblox refuses community keys here ("Only OAuth tokens and User API keys are supported")
  const key = pickKey({ apiKeyId: args.apiKeyId, scope: "group", op: "write" });
  const opts = { scope: "group", op: "write" };
  const list = await ocRequest(key, { path: `/cloud/v2/groups/${groupId}/memberships`, query: { maxPageSize: 1, filter: `user == 'users/${userId}'` }, ...opts }, fetchImpl);
  const path = list.data?.groupMemberships?.[0]?.path;
  if (typeof path !== "string" || !/^groups\/\d+\/memberships\/[\w-]+$/.test(path)) return { ok: false, code: "not_member", error: `User ${userId} is not a member of community ${groupId}.` };
  const req = { method: "POST", path: `/cloud/v2/${path}:${args.action === "assign_role" ? "assignRole" : "unassignRole"}`, body: { role: `groups/${groupId}/roles/${roleId}` } };
  if (args.dryRun === true) return { dryRun: true, method: req.method, url: `https://apis.roblox.com${req.path}`, body: req.body, apiKeyId: key.id };
  const r = await ocRequest(key, { ...req, ...opts }, fetchImpl);
  return { ok: true, membership: r.data };
}
const groupModeration = needs({ ...live("roxtra_group_moderation", "social.group_moderation",
  "Moderate a community (groupId). Reads: bans, keywords, forums (archived), forum_posts (categoryId, pinned), forum_comments (categoryId, postId), announcements, relationships (relationship allies|enemies; requests: true = waiting ally requests). Writes: decline_join (userId or userIds), ban / unban (userId), keyword_add / keyword_update / keyword_delete (keyword, isPrivate; keywordId), announcement_draft (title, content), announcement_publish (draftId, sendNotifications), announcement_update / announcement_delete (announcementId), relationship_request / relationship_accept / relationship_decline / relationship_remove (relationship, otherGroupId; accept and decline: allies only). assign_role / unassign_role (userId, roleId) use a saved Open Cloud key with group:write (apiKeyId optional). dryRun shows a write unsent.",
  obj({ action: action("decline_join", "bans", "ban", "unban", "keywords", "keyword_add", "keyword_update", "keyword_delete", "forums", "forum_posts", "forum_comments",
    "announcements", "announcement_draft", "announcement_publish", "announcement_update", "announcement_delete",
    "relationships", "relationship_request", "relationship_accept", "relationship_decline", "relationship_remove", "assign_role", "unassign_role"),
    groupId: ID, userId: ID, userIds: IDS, roleId: ID, apiKeyId: { ...STR, maxLength: 100 }, keyword: { ...STR, maxLength: 1000 }, keywordId: ID, isPrivate: BOOL, archived: BOOL,
    categoryId: PATH_ID, postId: PATH_ID, pinned: BOOL, title: { ...STR, maxLength: 200 }, content: { ...STR, maxLength: 10000 },
    draftId: PATH_ID, announcementId: PATH_ID, sendNotifications: BOOL, relationship: action("allies", "enemies"), requests: BOOL, otherGroupId: ID, startIndex: NAT,
    ...page, ...WRITES }, ["action", "groupId"])), run: roleRun },
{ decline_join: ["userId^userIds"], ban: ["userId"], unban: ["userId"], keyword_add: ["keyword"], keyword_update: ["keywordId", "keyword"], keyword_delete: ["keywordId"],
  forum_posts: ["categoryId"], forum_comments: ["categoryId", "postId"], announcement_draft: ["title", "content"], announcement_publish: ["draftId"],
  announcement_update: ["announcementId", "title", "content"], announcement_delete: ["announcementId"], relationships: ["relationship"],
  relationship_request: ["relationship", "otherGroupId"], relationship_accept: ["relationship", "otherGroupId"], relationship_decline: ["relationship", "otherGroupId"], relationship_remove: ["relationship", "otherGroupId"],
  assign_role: ["userId", "roleId"], unassign_role: ["userId", "roleId"] });

export const DEFS = [friends, messages, play, avatar, outfits, profile, groupSettings, groupModeration];
// Every Part E result can carry text other users wrote: names, aliases, messages, chat, descriptions, forum posts.
export const UNTRUSTED = DEFS.map((d) => d.tool.name);
export const HELP = [["Social, avatar and account", /^roxtra_(friends|messages|play|avatar|outfits|profile)$/], ["Run and moderate a community", /^roxtra_group_(settings|moderation)$/]];
export { playRun, roleRun };
