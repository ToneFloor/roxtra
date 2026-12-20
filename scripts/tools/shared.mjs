// Schema pieces and tool-definition kinds shared by scripts/mcp.mjs and scripts/tools/*.mjs.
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
/** A local file path; mcp.mjs reads and checks it, then sends it to the worker in chunks (see oc/file.mjs). */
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
/** An id that goes into a URL path (mirrors pathId in mcpRoblox.ts). */
export const PATH_ID = { ...STR, maxLength: 100, pattern: "^[\\w-]+$" };
/** Per-action required arguments, checked before anything runs: { upload: ["file", "groupId^userId", "expectedFee|dryRun"] }.
 *  "a|b" = at least one, "a^b" = exactly one (targets), "x|dryRun" = not needed for a dry run. */
export const needs = (def, map) => ({ ...def, needs: map });
/** The actions that use groupId or userId, for tools where not every action does. Any other action refuses the argument: dropping it
 *  would silently answer for the signed-in user instead. test/unit/mcp-dispatch.test.mjs checks this list against what is really sent. */
export const OWNER_ARGS = {
  upload: { groupId: "preflight upload" },
  listing: { groupId: "publish bulk_update" },
  creations: { groupId: "list folders folder_create prefs_get prefs_set prefs_clear bundle_quote bundle_create" },
  cloud_assets: { groupId: "upload operation get update rollback archive restore download quotas generate_speech", userId: "upload quotas" },
  creator_store: { groupId: "get publish update search", userId: "search" },
  experience: { groupId: "create" },
  places: { groupId: "publish rollback instance_update instance_get instance_children instance_operation" },
  game_store: { groupId: "subscription_analytics shops affiliate_links affiliate_create affiliate_update" },
  collaborators: { userId: "teamcreate_remove" },
  localization: { groupId: "translate_text" },
  experience_comms: { groupId: "notify_user", userId: "notify_user" },
  ownership_transfer: { groupId: "eligibility latest invalid_targets start accept acknowledge cancel reject" },
  servers: { groupId: "restart_all test_start test_get test_stop run_on_server server_task logs publish_message" },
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
  outfits: { groupId: "look_create", userId: "list looks" },
  profile: { userId: "favorite_games username_history badge_dates" },
  group_settings: { groupId: "shout settings_get settings_set description rename icon social_links social_link_add social_link_update social_link_delete notification_pref primary_set delete_role change_owner deactivate claim", userId: "change_owner" },
  group_moderation: { userId: "decline_join ban unban assign_role unassign_role" },
};
