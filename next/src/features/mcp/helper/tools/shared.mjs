// Schema pieces, tool-definition kinds and the action lists. No Node or browser code: the helper (mcp.mjs, tools/*.mjs) and the browser worker both import it.
// A definition is { tool, schema, readOnly } plus either op (runs in the browser worker) or run (runs in this node process).
export const NONE = { type: "object", properties: {}, additionalProperties: false };
export const RO = { readOnlyHint: true, openWorldHint: false };
export const RW = { readOnlyHint: false };

export const STR = { type: "string" }, STR0 = { type: "string", minLength: 0 }, EXPIRY = { type: "string", minLength: 0, nullable: true };
export const INT = { type: "integer", minimum: 1 }, RANK = { type: "integer", minimum: 0, maximum: 255 }, BOOL = { type: "boolean" };
export const PATH_STR = { ...STR, maxLength: 4096 };
export const ID = { type: "integer", minimum: 1 }, CURSOR = { ...STR, maxLength: 2000 };
export const FIELDS = { type: "array", items: STR, minItems: 1, maxItems: 50 };
/** Robux amounts (0 allowed). */
export const ROBUX = { type: "integer", minimum: 0, maximum: 100_000_000 };
/** The 6-digit authenticator code for a 2-step challenge. Passed straight to Roblox, never stored. */
export const TWO_STEP = { type: "string", minLength: 6, maxLength: 6, pattern: "^[0-9]{6}$" };
/** A local file path; mcp.mjs reads and checks it, then sends it to the worker in chunks (oc/file.mjs). */
export const FILE = PATH_STR;

export const obj = (properties = {}, required) => ({ type: "object", properties, additionalProperties: false, ...(required ? { required } : {}) });
export const action = (...names) => ({ type: "string", enum: names });

/** Runs in the browser worker as op (cookie login). */
export const live = (name, op, description, schema, readOnly = false) => ({ tool: { name, description, inputSchema: schema, annotations: readOnly ? RO : RW }, op, schema, readOnly });
/** Runs in this node process: run(args, ctx) returns the result, or {ok:false, code, error} for a failure.
 *  ctx.bridge(op, params) runs a worker op (a path in params.file is staged first) and returns its data, or throws {code, message}.
 *  Use for Open Cloud key actions; a thrown error with a string code becomes {ok:false, code, error}. */
export const local = (name, run, description, schema, readOnly = false) => ({ tool: { name, description, inputSchema: schema, annotations: readOnly ? RO : RW }, run, schema, readOnly });
/** Resend a spend whose earlier outcome is unknown, after checking that it did not go through. */
export const FORCE = BOOL;
/** An id that goes into a URL path (the worker checks it again: pathId). */
export const PATH_ID = { ...STR, maxLength: 100, pattern: "^[\\w-]+$" };
/** Per-action required arguments, checked before anything runs: { upload: ["file", "groupId^userId", "expectedFee|dryRun"] }.
 *  "a|b" = at least one, "a^b" = exactly one (targets), "x|dryRun" = not needed for a dry run. */
export const needs = (def, map) => ({ ...def, needs: map });
/** The actions that change nothing, per tool (the name without roxtra_). Every action that is not here runs alone and counts as a write.
 *  "!" = always asked again: a price, a balance, a status, or something that has to be true now. The others may be answered from the 15 s cache. */
export const READS = {
  upload: "preflight! status!",
  listing: "quote! get! restock_quote!",
  creations: "list details folders folder_items bundle_quote! bundle_status! appeal_status! violations appeal_eligibility!",
  badge: "quota!",
  cloud_assets: "operation! get! download! dependencies deep_copy_status! quotas! audio_metadata share_get! package_notes packages",
  creator_store: "get! search seller_ledger!",
  experience: "get! eligibility! playability! start_place_get! age_restriction! geo_restriction! templates",
  experience_media: "icon_get! thumbnails! home_list! home_status! home_personalization!",
  places: "instance_get! instance_children! instance_operation!",
  game_store: "pass_get! pass_sales_limit! product_get! gifting_get! subscriptions subscription_get! subscription_analytics subscription_prices! commerce shops affiliate_links",
  collaborators: "list! teamcreate_get! teamcreate_members! playtesters! playtesters_check!",
  localization: "languages! source_language! name_description! auto_status! table_get! localized_media translate_text!",
  experience_comms: "templates! update_history update_filter! events!",
  ownership_transfer: "eligibility! universe_eligibility! groups latest! invalid_targets!",
  datastores: "stores! deleted! keys! get! versions! version! ordered_list! ordered_get!",
  memorystore: "sorted_list! sorted_get! hash_list! hash_get!",
  servers: "list_public! managed_list! logs! crash_dumps! matchmaking_get! test_get! server_task!",
  luau: "task! logs!",
  bans: "list! get! logs!",
  configs: "get! draft_get! revisions! experiments! experiment_stats! experiment_mde",
  analytics: "query! result! dimension_values! benchmarks! insights scorecard alerts! incidents! dashboards play_sessions price_experiments! product_volumes reviews creator_stats",
  webhooks: "list! get!",
  ads: "campaigns! ads! advertisable validate! estimates! options creatives! billing! sponsor_targets",
  secrets: "list! public_key!",
  wallet: "balance! transactions! totals sales_by_item devex_info! premium!",
  trades: "list! count! get! can_trade! tradable_items! values value_settings_get!",
  buy: "search details! resellers! resale_data owners is_owned!",
  inventory: "list! collectibles! can_view resellable_copies! cloud_list!",
  private_servers: "list_game! list_mine! get!",
  group_payouts: "restriction! eligibility! recurring_get!",
  watch: "list!",
  favorites: "item_get! game_get! vote_get! follow_get!",
  friends: "list! online! requests! request_count! status! followers followings trusted! blocked! block_check! alias_get!",
  messages: "chats! chat_unread! chat_messages! inbox! inbox_get! notifications! notifications_unread! creator_notifications!",
  play: "presence!",
  avatar: "get! rules",
  outfits: "list! get! pin_get! looks",
  profile: "display_name_check! favorite_games username_history badge_dates theme_get! locale_get! promotion_channels! privacy_get! trade_privacy_get! security_get!",
  group_settings: "settings_get! social_links! pending!",
  group_moderation: "bans! keywords! forums! forum_posts! forum_comments! announcements! relationships!",
};
/** The actions that use groupId or userId, for tools where not every action does. Any other action refuses the argument: dropping it
 *  would silently answer for the signed-in user instead. dispatch.test.mjs checks this list against what is really sent. */
export const OWNER_ARGS = {
  upload: { groupId: "preflight upload" },
  listing: { groupId: "publish bulk_update" },
  creations: { groupId: "list folders folder_create bundle_quote bundle_create" },
  cloud_assets: { groupId: "upload operation get update rollback archive restore download quotas generate_speech", userId: "upload quotas" },
  creator_store: { groupId: "get publish update search", userId: "search" },
  experience: { groupId: "create" },
  places: { groupId: "publish rollback instance_update instance_get instance_children instance_operation" },
  game_store: { groupId: "shops affiliate_links affiliate_create affiliate_update" },
  collaborators: { userId: "teamcreate_remove" },
  localization: { groupId: "translate_text" },
  experience_comms: { groupId: "notify_user", userId: "notify_user" },
  ownership_transfer: { groupId: "eligibility latest invalid_targets start accept acknowledge cancel reject" },
  servers: { groupId: "restart_all test_start test_get test_stop run_on_server server_task publish_message" },
  bans: { userId: "get set clear" },
  analytics: { groupId: "query result dimension_values benchmarks" },
  webhooks: { groupId: "list create", userId: "list create" },
  ads: { groupId: "campaigns advertisable campaign_create creatives creative_create creative_update billing sponsor_create" },
  trades: { userId: "can_trade tradable_items send counter accept" },
  buy: { userId: "is_owned" },
  inventory: { userId: "list collectibles can_view cloud_list" },
  friends: { userId: "list online send_request accept decline unfriend follow unfollow followers followings block unblock alias_set trusted" },
  messages: { userId: "chat_send" },
  play: { userId: "join_user" },
  outfits: { userId: "list looks" },
  profile: { userId: "favorite_games username_history badge_dates" },
  group_settings: { groupId: "shout settings_get settings_set description rename icon social_links social_link_add social_link_update social_link_delete notification_pref primary_set delete_role change_owner deactivate claim", userId: "change_owner" },
  group_moderation: { userId: "decline_join ban unban assign_role unassign_role" },
};
