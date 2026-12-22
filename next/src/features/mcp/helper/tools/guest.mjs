// What a guest may do: somebody the owner lets use this one account from their own computer (guests.mjs). No Node or browser code: the helper
// checks it before it sends, and the browser's worker checks it again.
// An allow-list. Anything that is not here is refused, also a tool or an action that is added later: put it here on purpose, or leave it out.

/** What the owner can turn on by name. Off for a new guest. @type {Record<string, string>} */
export const SWITCHES = {
  trades: "send, answer, accept and cancel trades (this can give away limiteds, and the Robux limit does not count those; never Robux)",
  payouts: "send out a community's Robux: payouts to people, and payments from its funds (each one counts for the Robux limit)",
  selling: "make and sell items, passes and products, change prices, resell limiteds (Roblox's fees count for the Robux limit)",
  deleting: "delete things for good: items, badges, outfits, events, posts, empty roles, friends",
  kicking: "kick and ban members of communities",
  roles: "change roles, who has them, who can edit your games, and a community's settings (this can hand somebody a role that spends its Robux)",
  joining: "join communities",
  games: "change your games: settings, places, badges, texts, live configs, servers",
  messages: "read private chats, and write as the account: chats, shouts, announcements, profile text",
};

/** Op -> the switches it needs, "" for none, "a+b" for both. With actions: switches -> actions.
 *  Left out on purpose, so never possible: saved accounts, API keys and all that runs with one, raw requests, files on this computer, DevEx (it needs
 *  the password), ownership changes, privacy and login settings, starting Roblox here, and what goes on after the guest is gone: ads, webhooks, recurring payouts,
 *  renewals of private servers.
 *  @type {Record<string, string | Record<string, string>>} */
export const GUEST = {
  "group.info": "", "group.members": "", "group.acceptJoin": "", "group.join": "joining", "group.exile": "kicking",
  "group.createRole": "roles", "group.updateRole": "roles", "group.setRolePermissions": "roles", "group.setMemberRole": "roles",
  batch: "", // each step is checked by itself
  "universes.list": "", "universes.fromPlace": "", "users.byNames": "", "users.get": "", "users.groups": "", "users.groupSearch": "",
  "dev.experiences": "", "dev.games": "", "dev.places": "", "dev.asset": "", "dev.monetization": "", "dev.groupRevenue": "", "dev.groupTransactions": "",
  "dev.auditLog": "", "dev.memberLookup": "", "dev.badges": "", "dev.userLookup": "",

  "create.upload": { "": "preflight status" },
  "create.listing": { "": "quote get restock_quote", selling: "publish update unschedule rename restock bulk_update", "selling+deleting": "delist_permanently" },
  "create.creations": { "": "list details folders folder_items folder_create folder_rename folder_add folder_remove bundle_quote bundle_status violations appeal_eligibility appeal_status",
    selling: "bundle_create", messages: "appeal_item appeal_metadata", deleting: "folder_delete" },
  "create.badge": { "": "quota", games: "create update reorder", deleting: "delete_owned" },
  "create.cloud_assets": { "": "dependencies deep_copy_status audio_metadata share_get package_notes packages", games: "deep_copy set_package_note", roles: "share_grant share_revoke" },
  "create.creator_store": { "": "search seller_ledger" },

  "exp.experience": { "": "get eligibility playability start_place_get age_restriction geo_restriction templates",
    games: "update place_update activate deactivate start_place_set start_place_clear rating_submit age_restriction_set geo_restriction_set create add_place" },
  "exp.experience_media": { "": "icon_get thumbnails home_list home_status home_personalization", games: "thumbnails_order home_personalize", "games+deleting": "thumbnail_delete home_delete" },
  "exp.places": { games: "revert" },
  "exp.game_store": { "": "pass_get pass_sales_limit product_get gifting_get subscriptions subscription_get subscription_analytics subscription_prices commerce shops affiliate_links",
    selling: "pass_create pass_update product_create product_update gifting_set subscription_update commerce_status affiliate_create affiliate_update", "selling+deleting": "pass_revoke" },
  "exp.collaborators": { "": "list teamcreate_get teamcreate_members playtesters playtesters_check", games: "teamcreate_set",
    roles: "grant revoke change teamcreate_remove playtesters_add playtesters_remove" },
  "exp.localization": { "": "languages source_language name_description auto_status table_get localized_media", games: "set_languages source_language_set name_description_set auto_set table_update" },
  "exp.experience_comms": { "": "templates update_history update_filter events", games: "template_create template_update template_archive event_create event_update",
    "games+messages": "update_publish", "games+deleting": "event_delete" },
  "exp.ownership_transfer": { "": "eligibility universe_eligibility groups latest invalid_targets" },

  "ops.servers": { "": "list_public managed_list logs crash_dumps matchmaking_get", games: "shutdown_one matchmaking_set" },
  "ops.configs": { "": "get draft_get revisions experiments experiment_stats experiment_mde",
    games: "draft_update publish restore experiment_create experiment_schedule experiment_start experiment_complete" },
  "ops.analytics": { "": "insights scorecard alerts incidents dashboards play_sessions price_experiments product_volumes reviews creator_stats" },

  "eco.wallet": { "": "balance transactions totals sales_by_item devex_info premium" },
  "eco.trades": { "": "list count get can_trade tradable_items values value_settings_get", trades: "send counter accept decline cancel value_settings_set" },
  "eco.buy": { "": "search details resellers resale_data owners is_owned buy buy_resale" }, // buying stops at the Robux limit
  "eco.inventory": { "": "list collectibles can_view resellable_copies collection_add collection_remove", selling: "sell unsell", deleting: "delete_item" },
  "eco.private_servers": { "": "list_game list_mine get create update rotate_link access" },
  "eco.group_payouts": { "": "restriction eligibility recurring_get", payouts: "one_time" },
  "eco.favorites": { "": "item_get item_add item_remove game_get game_favorite game_unfavorite vote_get vote follow_get follow_game unfollow_game" },

  "social.friends": { "": "list online requests request_count send_request accept decline status follow unfollow followers followings trusted block unblock blocked block_check alias_get alias_set", deleting: "unfriend" },
  "social.messages": { messages: "chats chat_unread chat_mark_read chat_messages chat_send inbox inbox_get inbox_mark notifications notifications_unread notifications_clear creator_notifications creator_notifications_read" },
  "social.play": { "": "presence" },
  "social.avatar": { "": "get rules wear remove body_colors scales rig emotes thumbnail_camera redraw" },
  "social.outfits": { "": "list get create update wear pin_get pin unpin looks look_update", deleting: "delete look_delete" },
  "social.profile": { "": "display_name_check favorite_games username_history badge_dates theme_get theme_set locale_get locale_set promotion_channels",
    messages: "display_name_set about_set promotion_channels_set" },
  "social.group_settings": { "": "settings_get social_links notification_pref pending primary_set primary_clear", messages: "shout description social_link_add social_link_update",
    "messages+deleting": "social_link_delete", roles: "settings_set", "roles+deleting": "delete_role" },
  "social.group_moderation": { "": "bans keywords forums forum_posts forum_comments announcements relationships decline_join",
    kicking: "ban unban", roles: "keyword_add keyword_update relationship_request relationship_accept relationship_decline relationship_remove", "roles+deleting": "keyword_delete", messages: "announcement_draft announcement_publish announcement_update", "messages+deleting": "announcement_delete" },
};

/** Arguments no guest may give, whatever the tool: files on this computer, saved keys and other accounts, the owner's 2-step codes, and sending a
 *  payment again whose end nobody knows. */
export const NEVER_ARGS = ["file", "savePath", "passwordFile", "password", "passphrase", "apiKeyId", "savedAccounts", "twoStepCode", "force"];
const PRICES = ["price", "privateServerPrice", "isForSale"];

const NEVER = "A guest can never do this.";
/** The switches an op needs, "" for none. null: never. @param {string} op @param {any} p */
export function neededFor(op, p) {
  const rule = Object.hasOwn(GUEST, op) ? GUEST[op] : undefined;
  if (typeof rule === "string") return rule;
  if (!rule || typeof p?.action !== "string" || !p.action) return null;
  return Object.keys(rule).find((k) => /** @type {string} */ (rule[k]).split(" ").includes(p.action)) ?? null;
}
/** Why a guest may not make this call, null when they may.
 *  @param {readonly string[]} allow the switches that are on @param {string} op @param {any} p
 *  @param {(step: any) => string | null | undefined} stepOp the op a batch step names @returns {string | null} */
export function whyNot(allow, op, p, stepOp) {
  if (!p || typeof p !== "object" || Array.isArray(p)) return "Give the arguments as an object.";
  const rule = neededFor(op, p); if (rule === null) return NEVER;
  const bad = NEVER_ARGS.find((k) => p[k] !== undefined); if (bad) return `A guest can never use ${bad}.`;
  const need = rule ? rule.split("+") : [];
  if ((p.usingGroupFunds !== undefined && p.usingGroupFunds !== false) || (p.paymentSource !== undefined && p.paymentSource !== "User")) need.push("payouts");
  if (p.groupId !== undefined && ["publish", "bundle_create"].includes(p.action)) need.push("payouts"); // a fee for a community's item
  if (op === "exp.experience" && PRICES.some((k) => p.settings?.[k] !== undefined)) need.push("selling");
  if (op === "eco.trades" && p.robuxGive !== undefined && p.robuxGive !== 0) return "A guest can never give Robux in a trade.";
  const off = [...new Set(need)].filter((k) => !allow.includes(k));
  if (off.length) return `The owner has not turned on: ${off.join(", ")}.`;
  if (op !== "batch") return null;
  if (!Array.isArray(p.steps)) return "Give the steps as a list.";
  for (const [i, s] of p.steps.entries()) {
    const of = s && typeof s === "object" ? stepOp(s) : null, why = !of || of === "batch" ? NEVER : whyNot(allow, of, s.params, stepOp);
    if (why) return `Step ${i}: ${why}`;
  }
  return null;
}
