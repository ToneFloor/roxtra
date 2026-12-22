// roxtra_configs: an experience's config repositories and its experiments. roxtra_analytics, the part that uses the browser's login.
import { isObj, type Obj, qs } from "../../worker/value";
import { cursor, maybeText, single, text, wordId } from "../args";
import { type Action, call, idOf, req } from "../kit";
import { AP, body, limit, look, looks } from "./shared";

const universe = (p: Obj) => idOf(p, "universeId"), CONFIGS = `${AP}/creator-configs-public-api/v1`;
const repo = (p: Obj) => `${CONFIGS}/configs/universes/${universe(p)}/repositories/${wordId(p, "repository")}`;
const experiments = (p: Obj) => `${CONFIGS}/experimentation/universes/${universe(p)}/experiments`, experiment = (p: Obj) => `${experiments(p)}/${wordId(p, "experimentId")}`;
/** From draft_get. Roblox refuses the write when someone else changed the draft since. */
const draftHash = (p: Obj) => text(p, "draftHash", 200);
export const configs: Record<string, Action> = {
  get: look((p) => req("GET", repo(p) + (p.full === true ? "/full" : ""))),
  draft_get: look((p) => req("GET", `${repo(p)}/draft`)),
  draft_update: call((p) => req("PATCH", `${repo(p)}/draft`, { ...body(p), draftHash: draftHash(p) })),
  publish: call((p) => req("POST", `${repo(p)}/publish`, { ...(isObj(p.body) ? p.body : {}), draftHash: draftHash(p), message: maybeText(p, "message", 500, 1) })),
  revisions: look((p) => req("GET", `${repo(p)}/revisions${qs({ MaxPageSize: limit(p) })}`)),
  restore: call((p) => req("POST", `${repo(p)}/revisions/${wordId(p, "revisionId")}/restore`)),
  experiments: look((p) => req("GET", p.experimentId !== undefined ? experiment(p) : experiments(p) + qs({ maxPageSize: limit(p) }))),
  experiment_create: call((p) => req("POST", experiments(p), body(p))),
  experiment_schedule: call((p) => req("POST", `${experiment(p)}:schedule`, { scheduledStartTime: text(p, "startTime", 200) })),
  experiment_start: call((p) => req("POST", `${experiment(p)}:start`)),
  experiment_complete: call((p) => req("POST", `${experiment(p)}:complete`, { variantId: text(p, "variantId", 200) })),
  experiment_stats: look((p) => req("GET", `${experiment(p)}/stats`)),
  experiment_mde: look((p) => req("POST", `${experiments(p)}:calculateMde`, body(p))),
};

const alerts = (p: Obj) => `${AP}/analytics-alert-control-plane/v1/resource/Universe/id/${universe(p)}/alerts`, boards = (p: Obj) => `${AP}/analytics-custom-dashboards/v1/universes/${universe(p)}/custom-dashboards`;
const prices = (p: Obj) => `${AP}/price-experimentation-api/v2/universes/${universe(p)}`, insights = (p: Obj) => `${AP}/universe-analytics-insights/v2/universes/${universe(p)}/insights`;
const REVIEWS = `${AP}/player-generated-reviews-service/v1/channels/experience-discovery-page`;
const next = (p: Obj) => qs({ limit: limit(p), cursor: cursor(p) }), tokens = (p: Obj) => qs({ pageSize: limit(p), pageToken: cursor(p) });
export const analytics: Record<string, Action> = {
  insights: look((p) => req("GET", insights(p) + next(p))),
  scorecard: look((p) => req("GET", `${insights(p)}/benchmark-scorecard${qs({ metric: maybeText(p, "metric", 200, 1) })}`)),
  alerts: look((p) => req("GET", alerts(p))),
  alert_create: call((p) => req("POST", alerts(p), body(p))),
  alert_update: call((p) => req("PATCH", `${alerts(p)}/${wordId(p, "alertId")}`, body(p))),
  alert_delete: call((p) => req("DELETE", `${alerts(p)}/${wordId(p, "alertId")}`)),
  incidents: look((p) => req("GET", `${alerts(p)}/incidents${qs({ startTime: text(p, "startTime", 200), endTime: text(p, "endTime", 200) })}`)),
  dashboards: look((p) => req("GET", p.dashboardId !== undefined ? `${boards(p)}/${wordId(p, "dashboardId")}` : boards(p) + tokens(p))),
  dashboard_create: call((p) => req("POST", boards(p), body(p))),
  play_sessions: look((p) => req("POST", `${AP}/universe-session-metadata-service/v1/universes/${universe(p)}/play-sessions/query`, body(p))),
  price_experiments: looks((p) => { const one = `${prices(p)}/experiments/${wordId(p, "experimentId")}`; return { summary: req("GET", `${one}/summary`), products: req("GET", `${one}/product-details${tokens(p)}`) }; }),
  product_volumes: look((p) => req("POST", `${prices(p)}/product-transaction-volumes:batchGet`, body(p))),
  // Guess: this channel's asset is the experience itself. If not, the chat passes assetId.
  reviews: look((p) => { single(p, "assetId", "universeId"); return req("GET", `${REVIEWS}/assets/${idOf(p, p.assetId !== undefined ? "assetId" : "universeId")}/reviews${next(p)}`); }),
  review_report: call((p) => req("POST", `${REVIEWS}/reviews/${wordId(p, "reviewId")}/report`, { category: text(p, "category", 200), description: maybeText(p, "description", 1000, 1) })),
  creator_stats: look((p) => req("GET", `https://economycreatorstats.roblox.com/v1/universes/${universe(p)}/stats${qs({ Type: text(p, "statType", 200), StartTime: maybeText(p, "startTime", 200, 1), EndTime: maybeText(p, "endTime", 200, 1) })}`)),
};
