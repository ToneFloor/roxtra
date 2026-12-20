// Part C: Open Cloud data, ops and ads. Key actions run in node (scripts/oc/ops.mjs); cookie actions run in the worker as
// ops.<tool> (src/background/mcpOps.ts). Every tool mixes reads and writes; writes honour dryRun.
import { action, BOOL, CURSOR, ID, INT, live, needs, obj, ROBUX, STR } from "./shared.mjs";
import { KEY, opsRun } from "../oc/ops.mjs";

const ANY = {}, OBJ = { type: "object" }, NUM = { type: "number" };
const SINT = { type: "integer", minimum: -Number.MAX_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER };
const SECS = (max) => ({ ...INT, maximum: max });
const LIMIT = { ...INT, maximum: 1000 };
const NAME = { ...STR, maxLength: 200 };
const KEYED = { apiKeyId: STR, groupId: ID, dryRun: BOOL }; // key tools: pick the key by apiKeyId, else by owner (groupId, or you) and scope
const U = ["universeId"];
// One def per tool. Tools with key actions get run(): key actions go from here, cookie actions to the worker op.
const tool = (name, desc, props, need) => {
  const t = name.replace(/^roxtra_/, "");
  return needs({ ...live(name, `ops.${t}`, desc, obj(props, ["action"])), ...(KEY[t] ? { run: opsRun(t) } : {}) }, need);
};

export const DEFS = [
  tool("roxtra_datastores",
    "Data stores with an Open Cloud key (live player data). stores/deleted/undelete/snapshot; standard entries keys/get/versions/version/set/delete/increment " +
    "(set and delete return `previous`, the value before the write); ordered_list/get/set/increment. scope defaults to global. A retry can double-count an increment: read first. " +
    'Example {"action":"get","universeId":1,"datastore":"Coins","entryKey":"Player_1"}.',
    { action: action("stores", "deleted", "undelete", "snapshot", "keys", "get", "versions", "version", "set", "delete", "increment", "ordered_list", "ordered_get", "ordered_set", "ordered_increment"),
      universeId: ID, datastore: NAME, entryKey: { ...STR, maxLength: 50 }, scope: { ...STR, maxLength: 50 }, allScopes: BOOL, prefix: STR, filter: { ...STR, maxLength: 1000 },
      orderBy: STR, versionId: STR, matchVersion: STR, exclusiveCreate: BOOL, value: ANY, attributes: OBJ, userIds: { type: "array", items: ID, minItems: 1, maxItems: 4 },
      amount: SINT, startTime: STR, endTime: STR, sortOrder: { ...STR, enum: ["Ascending", "Descending"] }, limit: LIMIT, cursor: CURSOR, ...KEYED },
    { stores: U, deleted: U, undelete: [...U, "datastore"], snapshot: U, keys: [...U, "datastore|allScopes"], get: [...U, "datastore", "entryKey"],
      versions: [...U, "datastore", "entryKey"], version: [...U, "datastore", "entryKey", "versionId"], set: [...U, "datastore", "entryKey", "value"],
      delete: [...U, "datastore", "entryKey"], increment: [...U, "datastore", "entryKey", "amount"], ordered_list: [...U, "datastore"],
      ordered_get: [...U, "datastore", "entryKey"], ordered_set: [...U, "datastore", "entryKey", "value"], ordered_increment: [...U, "datastore", "entryKey", "amount"] }),

  tool("roxtra_memorystore",
    "Memory stores with an Open Cloud key: sorted maps (sorted_*), queues (queue_add, queue_read reserves items, queue_discard), hash maps (hash_*), flush. " +
    'name = the map or queue. Example {"action":"hash_get","universeId":1,"name":"Lobby","itemId":"host"}.',
    { action: action("sorted_list", "sorted_get", "sorted_set", "sorted_update", "sorted_delete", "queue_add", "queue_read", "queue_discard",
      "hash_list", "hash_get", "hash_set", "hash_update", "hash_delete", "flush"),
    universeId: ID, name: NAME, itemId: { ...STR, maxLength: 128 }, value: ANY, ttlSeconds: SECS(3_888_000), sortKey: ANY, priority: NUM, allowMissing: BOOL,
    allOrNothing: BOOL, invisibilitySeconds: SECS(43_200), readId: STR, orderBy: STR, filter: { ...STR, maxLength: 1000 }, limit: LIMIT, cursor: CURSOR, ...KEYED },
    { sorted_list: [...U, "name"], sorted_get: [...U, "name", "itemId"], sorted_set: [...U, "name", "itemId", "value"], sorted_update: [...U, "name", "itemId"],
      sorted_delete: [...U, "name", "itemId"], queue_add: [...U, "name", "value"], queue_read: [...U, "name"], queue_discard: [...U, "name", "readId"],
      hash_list: [...U, "name"], hash_get: [...U, "name", "itemId"], hash_set: [...U, "name", "itemId", "value"], hash_update: [...U, "name", "itemId"],
      hash_delete: [...U, "name", "itemId"], flush: U }),

  tool("roxtra_servers",
    "Live and test servers. Cookie: list_public (Public/Friend/VIP), shutdown_one (one server by jobId), managed_list, logs, crash_dumps, matchmaking_get/_set. " +
    "Key: restart_all, test_start/test_get/test_stop, run_on_server (returns the task id at once) and server_task, publish_message. " +
    'Example {"action":"list_public","placeId":1818}.',
    { action: action("list_public", "shutdown_one", "restart_all", "managed_list", "test_start", "test_get", "test_stop", "run_on_server", "server_task",
      "logs", "crash_dumps", "publish_message", "matchmaking_get", "matchmaking_set"),
    universeId: ID, placeId: ID, placeVersion: ID, placeIds: { type: "array", items: ID, minItems: 1, maxItems: 50 }, jobId: { ...STR, maxLength: 64 },
    sessionId: { ...STR, maxLength: 64 }, taskId: { ...STR, maxLength: 64 }, dumpId: { ...STR, maxLength: 64 }, privateServerId: ID,
    serverType: { ...STR, enum: ["Public", "Friend", "VIP", "TEAM_TEST", "TEAM_CREATE"] }, excludeFull: BOOL, closeAllVersions: BOOL, bleedOffMinutes: SECS(60),
    script: { ...STR, maxLength: 100_000 }, timeoutSeconds: SECS(300), logs: BOOL, topic: { ...STR, maxLength: 80 }, message: { ...STR, maxLength: 1024 },
    kind: { ...STR, enum: ["player-attributes", "server-attributes", "scoring-configurations"] }, id: { ...STR, maxLength: 100 }, remove: BOOL, body: OBJ,
    startTime: STR, endTime: STR, filter: { ...STR, maxLength: 1000 }, limit: LIMIT, cursor: CURSOR, ...KEYED },
    { list_public: ["placeId"], shutdown_one: ["placeId", "jobId"], restart_all: U, managed_list: [...U, "placeId", "placeVersion"],
      test_start: [...U, "placeId"], test_get: [...U, "placeId"], test_stop: [...U, "placeId", "jobId"], run_on_server: [...U, "placeId", "jobId", "script"],
      server_task: [...U, "placeId", "jobId"], logs: [...U, "placeId", "jobId"], crash_dumps: ["universeId|dumpId"], publish_message: [...U, "topic", "message"],
      matchmaking_get: [...U, "kind"], matchmaking_set: ["kind", "body|remove"] }),

  tool("roxtra_luau",
    "Run Luau in a headless server with an Open Cloud key. run returns the task at once (its path is taskPath); task reads state and output, logs reads its log. " +
    'Example {"action":"run","universeId":1,"placeId":2,"script":"return 1+1"}.',
    { action: action("run", "task", "logs"), universeId: ID, placeId: ID, placeVersion: ID, script: { ...STR, maxLength: 4_000_000 }, timeoutSeconds: SECS(300),
      taskPath: { ...STR, maxLength: 300 }, limit: LIMIT, cursor: CURSOR, ...KEYED },
    { run: [...U, "placeId", "script"], task: ["taskPath"], logs: ["taskPath"] }),

  tool("roxtra_bans",
    "Experience bans (user restrictions) with an Open Cloud key. With placeId, list/get/set/clear act on that place only. set needs displayReason and privateReason; " +
    'durationSeconds omitted = permanent. Example {"action":"set","universeId":1,"userId":2,"durationSeconds":3600,"displayReason":"Exploiting","privateReason":"speed hack"}.',
    { action: action("list", "get", "logs", "set", "clear"), universeId: ID, placeId: ID, userId: ID, durationSeconds: SECS(315_576_000_000),
      displayReason: { ...STR, maxLength: 400 }, privateReason: { ...STR, maxLength: 1000 }, excludeAltAccounts: BOOL, filter: { ...STR, maxLength: 1000 },
      limit: LIMIT, cursor: CURSOR, ...KEYED },
    { list: U, get: [...U, "userId"], logs: U, set: [...U, "userId", "displayReason", "privateReason"], clear: [...U, "userId"] }),

  tool("roxtra_configs",
    "Experience configs and A/B experiments (cookie). draft_update and publish need the draftHash from draft_get, so they never overwrite someone else's draft. " +
    'body = the request body Roblox documents for that action. Example {"action":"draft_get","universeId":1,"repository":"InExperienceConfig"}.',
    { action: action("get", "draft_get", "draft_update", "publish", "revisions", "restore", "experiments", "experiment_create", "experiment_schedule",
      "experiment_start", "experiment_complete", "experiment_stats", "experiment_mde"),
    universeId: ID, repository: NAME, full: BOOL, draftHash: STR, revisionId: STR, experimentId: STR, startTime: STR, variantId: STR, message: { ...STR, maxLength: 500 },
    body: OBJ, limit: LIMIT, dryRun: BOOL },
    { get: [...U, "repository"], draft_get: [...U, "repository"], draft_update: [...U, "repository", "draftHash", "body"], publish: [...U, "repository", "draftHash"],
      revisions: [...U, "repository"], restore: [...U, "repository", "revisionId"], experiments: U, experiment_create: [...U, "body"],
      experiment_schedule: [...U, "experimentId", "startTime"], experiment_start: [...U, "experimentId"], experiment_complete: [...U, "experimentId", "variantId"],
      experiment_stats: [...U, "experimentId"], experiment_mde: [...U, "body"] }),

  tool("roxtra_analytics",
    "Analytics. Key: query and dimension_values (return an operation; result reads it, kind metrics|dimension-values), benchmarks. Cookie: insights, scorecard, " +
    "alerts/alert_create/alert_update/alert_delete/incidents, dashboards/dashboard_create, play_sessions, price_experiments, product_volumes, reviews, review_report, creator_stats. " +
    'body = the request body Roblox documents. Example {"action":"query","universeId":1,"body":{"metric":"DailyActiveUsers","granularity":"OneDay","startTime":"2026-12-01T00:00:00Z","endTime":"2026-12-08T00:00:00Z"}}.',
    { action: action("query", "result", "dimension_values", "benchmarks", "insights", "scorecard", "alerts", "alert_create", "alert_update", "alert_delete", "incidents",
      "dashboards", "dashboard_create", "play_sessions", "price_experiments", "product_volumes", "reviews", "review_report", "creator_stats"),
    universeId: ID, operationId: STR, kind: { ...STR, enum: ["metrics", "dimension-values"] }, alertId: STR, dashboardId: STR, experimentId: STR, assetId: ID,
    reviewId: STR, metric: STR, statType: STR, startTime: STR, endTime: STR, category: STR, description: { ...STR, maxLength: 1000 }, body: OBJ,
    limit: LIMIT, cursor: CURSOR, ...KEYED },
    { query: [...U, "body"], result: [...U, "operationId"], dimension_values: [...U, "body"], benchmarks: [...U, "body"], insights: U, scorecard: U, alerts: U,
      alert_create: [...U, "body"], alert_update: [...U, "alertId", "body"], alert_delete: [...U, "alertId"], incidents: [...U, "startTime", "endTime"], dashboards: U,
      dashboard_create: [...U, "body"], play_sessions: [...U, "body"], price_experiments: [...U, "experimentId"], product_volumes: [...U, "body"],
      reviews: ["assetId|universeId"], review_report: ["reviewId", "category"], creator_stats: [...U, "statType"] }),

  tool("roxtra_webhooks",
    "Webhooks of a user, community or experience (cookie). Give one of userId, groupId or universeId for list and create. update replaces the whole configuration. " +
    "test sends Roblox's sample event to url. Output never shows a webhook's full URL or its secret. " +
    'Example {"action":"create","universeId":1,"name":"Bans","url":"https://example.com/hook","eventTypes":["SampleNotification"]}.',
    { action: action("list", "get", "create", "update", "delete", "test"), userId: ID, groupId: ID, universeId: ID, webhookId: STR, name: NAME,
      url: { ...STR, maxLength: 2000 }, secret: { ...STR, maxLength: 200 }, enabled: BOOL, contentType: { ...STR, enum: ["Json", "FormUrlEncoded"] },
      eventTypes: { type: "array", items: STR, minItems: 1, maxItems: 50 }, dryRun: BOOL },
    { list: ["userId|groupId|universeId"], get: ["webhookId"], create: ["userId|groupId|universeId", "name", "url"], update: ["webhookId", "name", "url"],
      delete: ["webhookId"], test: ["name", "url"] }),

  tool("roxtra_ads",
    "Ad campaigns and sponsored items (cookie). Reads: campaigns, ads, advertisable, options, creatives, billing (card details hidden), validate, estimates, sponsor_targets. " +
    "Spending writes need the agreed total: campaign_create, campaign_update (budget, schedule, status ACTIVE or auto-reload) and ad_toggle to ACTIVE take " +
    "expectedTotalMicros (micro-USD: budget × days for DAILY); sponsor_create takes expectedPrice (Robux: daily bid × days). Any difference refuses. dryRun shows the quote. " +
    'Example {"action":"validate","body":{"name":"Winter","objective":"PLAYS","targetUniverseId":"1","budget":{"amountMicros":"5000000","type":"DAILY"},"schedule":{"startTime":"2027-01-01T00:00:00Z","durationInDays":7},"creativeAssetIds":["2"],"paymentType":"ADS_CREDIT"}}.',
    { action: action("campaigns", "ads", "advertisable", "validate", "campaign_create", "campaign_update", "ad_toggle", "estimates", "options", "creatives",
      "creative_create", "creative_update", "billing", "sponsor_targets", "sponsor_create", "sponsor_stop"),
    groupId: ID, universeId: ID, campaignId: STR, adId: STR, creativeId: STR, assetId: ID, billingAccountId: STR, ledger: { ...STR, enum: ["CARD", "AD_CREDIT"] },
    status: { ...STR, enum: ["ACTIVE", "PAUSED", "CANCELLED"] }, kind: { ...STR, enum: ["audience", "performance"] }, objective: STR, archived: BOOL, adSetId: ID,
    expectedTotalMicros: { ...INT, minimum: 0 }, expectedPrice: ROBUX, body: OBJ, limit: LIMIT, cursor: CURSOR, dryRun: BOOL },
    { ads: ["campaignId"], validate: ["body"], campaign_create: ["body", "expectedTotalMicros"], campaign_update: ["campaignId", "body"], ad_toggle: ["campaignId", "adId", "status"],
      estimates: ["kind", "body"], creative_create: ["assetId", "universeId"], creative_update: ["creativeId", "body"], sponsor_create: ["body", "expectedPrice"],
      sponsor_stop: ["adSetId"] }),

  tool("roxtra_secrets",
    "Experience secrets (HttpService:GetSecret) with an Open Cloud key. create/update seal value with the experience's public key before sending; " +
    "no result ever contains a secret value. secretId: letters, digits, underscore. domain limits where it can be sent (\"*\" = anywhere). " +
    'Example {"action":"create","universeId":1,"secretId":"discord","value":"…","domain":"discord.com"}.',
    { action: action("list", "public_key", "create", "update", "delete"), universeId: ID, secretId: { ...STR, maxLength: 64, pattern: "^[A-Za-z_][A-Za-z0-9_]{0,63}$" },
      value: { ...STR, maxLength: 8192 }, domain: { ...STR, minLength: 0, maxLength: 253 }, limit: LIMIT, cursor: CURSOR, ...KEYED },
    { list: U, public_key: U, create: [...U, "secretId", "value"], update: [...U, "secretId", "value"], delete: [...U, "secretId"] }),
];

// Data store and memory store values, server logs, Luau output and player reviews carry text written by players.
export const UNTRUSTED = ["roxtra_datastores", "roxtra_memorystore", "roxtra_servers", "roxtra_luau", "roxtra_analytics"];
export const HELP = [
  ["Experience data and servers (Open Cloud key)", /^roxtra_(datastores|memorystore|servers|luau|bans|secrets)$/],
  ["Live config, analytics, webhooks and ads", /^roxtra_(configs|analytics|webhooks|ads)$/],
];
