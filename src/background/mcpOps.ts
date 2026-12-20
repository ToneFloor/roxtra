// Part C, Open Cloud data, ops and ads: the cookie actions of roxtra_servers, roxtra_configs, roxtra_analytics, roxtra_webhooks
// and roxtra_ads (op "ops.<tool>", one `action` argument). Key actions run in the local helper (scripts/oc/ops.mjs).
// Every param is re-validated here: the bridge is a trust boundary. Writes honour dryRun (method, URL, body; quote for spends).
import { bad, challengeOf, clampLimit, findJob, httpError, isObj, posInt, priceGuard, rbxRequest, requestError, saveJob, type Failure, type RpcResult } from "./mcpRoblox";
import { readActions } from "./mcpLog";

type Obj = Record<string, unknown>;
type Req = { method?: string; url: string; body?: unknown; quote?: unknown };
type Tool = { reads: string[]; build: (p: Obj, a: string, f: typeof fetch) => Req | RpcResult | Promise<Req | RpcResult>; show?: (d: unknown) => unknown };

const AP = "https://apis.roblox.com";
class Bad extends Error {}
const id = (p: Obj, k: string) => { const n = posInt(p[k]); if (n === null) throw new Bad(`${k} must be a positive integer.`); return n; };
const optId = (p: Obj, k: string) => p[k] === undefined ? undefined : id(p, k);
const text = (p: Obj, k: string, max = 200) => {
  const v = p[k];
  if (typeof v !== "string" || !v || v.length > max) throw new Bad(`${k} must be a non-empty string of at most ${max} characters.`);
  return v;
};
const optText = (p: Obj, k: string, max = 200) => p[k] === undefined ? undefined : text(p, k, max);
const seg = (p: Obj, k: string) => encodeURIComponent(text(p, k));
const body = (p: Obj) => { if (!isObj(p.body)) throw new Bad("body must be an object."); return p.body; };
const lim = (p: Obj, max = 100) => p.limit === undefined ? undefined : clampLimit(p.limit, 25, max);
const qs = (o: Obj) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null) s.set(k, String(v));
  const t = s.toString();
  return t ? `?${t}` : "";
};
const oneOf = <T extends string>(p: Obj, k: string, values: readonly T[], def?: T): T => {
  const v = p[k] ?? def;
  if (!values.includes(v as T)) throw new Bad(`${k} must be one of ${values.join(", ")}.`);
  return v as T;
};
const unknown = (a: string): never => { throw new Bad(`Unknown action ${a}.`); };
const isFail = (r: Req | RpcResult): r is RpcResult => "ok" in r;

async function send(p: Obj, r: Req, read: boolean, f: typeof fetch, show: (d: unknown) => unknown = (d) => d): Promise<RpcResult> {
  const method = r.method ?? "GET";
  if (p.dryRun === true && !read) {
    return { ok: true, data: { dryRun: true, method, url: r.url, ...(r.body !== undefined ? { body: show(r.body) } : {}), ...(r.quote !== undefined ? { quote: r.quote } : {}) } };
  }
  const res = await rbxRequest(r.url, { method, ...(r.body !== undefined ? { body: r.body } : {}) }, f);
  if (!res.ok) return challengeOf(res) ?? httpError(res);
  return { ok: true, data: show(res.data) };
}
/** Several reads in one action: {name: data}, or the first failure. */
async function reads(reqs: Record<string, Req>, f: typeof fetch): Promise<RpcResult> {
  const out: Obj = {};
  for (const [k, r] of Object.entries(reqs)) { const x = await send({}, r, true, f); if (!x.ok) return x; out[k] = x.data; }
  return { ok: true, data: out };
}
/** Replaces matching keys anywhere in a result: hides webhook URLs and secrets, and card details. */
const scrub = (hide: (k: string, v: unknown) => unknown) => {
  const walk = (d: unknown): unknown => Array.isArray(d) ? d.map(walk)
    : isObj(d) ? Object.fromEntries(Object.entries(d).map(([k, v]) => { const h = hide(k, v); return [k, h === undefined ? walk(v) : h]; })) : d;
  return walk;
};

// ── roxtra_servers (cookie part) ─────────────────────────────────────────────────────────────────────────────
const MM = `${AP}/matchmaking-api/v1/matchmaking`;
const SM = (p: Obj) => `${AP}/server-management/v1/universes/${id(p, "universeId")}/places/${id(p, "placeId")}`;
const smq = (p: Obj) => qs({ MaxPageSize: lim(p), PageToken: optText(p, "cursor", 2000), Filter: optText(p, "filter", 1000) });
const MM_KINDS = ["player-attributes", "server-attributes", "scoring-configurations"] as const;

function servers(p: Obj, a: string): Req {
  switch (a) {
    case "list_public": {
      const type = oneOf(p, "serverType", ["Public", "Friend", "VIP"] as const, "Public");
      // The server browser takes only these page sizes.
      const q = qs({ limit: p.limit === undefined ? undefined : [10, 25, 50, 100].find((n) => n >= clampLimit(p.limit, 25, 100)), cursor: optText(p, "cursor", 2000),
        excludeFullGames: type === "VIP" ? undefined : p.excludeFull === true || undefined });
      return { url: `https://games.roblox.com/v1/games/${id(p, "placeId")}/${type === "VIP" ? "private-servers" : `servers/${type === "Public" ? 0 : 1}`}${q}` };
    }
    // One server only: gameId (the jobId) is required, so this can never close every server.
    case "shutdown_one": return { method: "POST", url: `${AP}/matchmaking-api/v1/game-instances/shutdown`,
      body: { placeId: id(p, "placeId"), gameId: text(p, "jobId", 64), ...(p.privateServerId !== undefined ? { privateServerId: id(p, "privateServerId") } : {}) } };
    case "managed_list": return { url: `${SM(p)}/versions/${id(p, "placeVersion")}/game-servers${smq(p)}` };
    case "logs": return { url: p.sessionId !== undefined
      ? `${SM(p)}/game-servers/${seg(p, "jobId")}/client-sessions/${seg(p, "sessionId")}/logs${smq(p)}`
      : `${SM(p)}/versions/${id(p, "placeVersion")}/game-servers/${seg(p, "jobId")}/logs${smq(p)}` };
    case "crash_dumps": return { url: p.dumpId !== undefined ? `${AP}/gameserver-datamodel-dumps/v1/crash-dumps/${seg(p, "dumpId")}`
      : `${AP}/gameserver-datamodel-dumps/v1/crash-dumps${qs({ universe_id: id(p, "universeId"), place_id: optId(p, "placeId"), start_time: optText(p, "startTime"), end_time: optText(p, "endTime"), limit: lim(p) })}` };
    case "matchmaking_get": return { url: `${MM}/${oneOf(p, "kind", MM_KINDS)}/${id(p, "universeId")}` };
    case "matchmaking_set": {
      const one = `${MM}/${oneOf(p, "kind", MM_KINDS).replace(/s$/, "")}`;
      if (p.remove === true) return { method: "DELETE", url: `${one}/${seg(p, "id")}` };
      if (p.id !== undefined) return { method: "PATCH", url: `${one}/${seg(p, "id")}`, body: body(p) };
      return { method: "POST", url: one, body: { ...body(p), ...(p.universeId !== undefined ? { universeId: id(p, "universeId") } : {}) } };
    }
    default: return unknown(a);
  }
}

// ── roxtra_configs ─────────────────────────────────────────────────────────────────────────────────────────
const CF = `${AP}/creator-configs-public-api/v1`;
function configs(p: Obj, a: string): Req {
  const repo = () => `${CF}/configs/universes/${id(p, "universeId")}/repositories/${seg(p, "repository")}`;
  const exps = () => `${CF}/experimentation/universes/${id(p, "universeId")}/experiments`;
  const exp = () => `${exps()}/${seg(p, "experimentId")}`;
  switch (a) {
    case "get": return { url: repo() + (p.full === true ? "/full" : "") };
    case "draft_get": return { url: `${repo()}/draft` };
    // draftHash comes from draft_get: Roblox refuses the write if someone changed the draft since.
    case "draft_update": return { method: "PATCH", url: `${repo()}/draft`, body: { ...body(p), draftHash: text(p, "draftHash") } };
    case "publish": return { method: "POST", url: `${repo()}/publish`, body: { ...(isObj(p.body) ? p.body : {}), draftHash: text(p, "draftHash"), message: optText(p, "message", 500) } };
    case "revisions": return { url: `${repo()}/revisions${qs({ MaxPageSize: lim(p) })}` };
    case "restore": return { method: "POST", url: `${repo()}/revisions/${seg(p, "revisionId")}/restore` };
    case "experiments": return { url: p.experimentId !== undefined ? exp() : `${exps()}${qs({ maxPageSize: lim(p) })}` };
    case "experiment_create": return { method: "POST", url: exps(), body: body(p) };
    case "experiment_schedule": return { method: "POST", url: `${exp()}:schedule`, body: { scheduledStartTime: text(p, "startTime") } };
    case "experiment_start": return { method: "POST", url: `${exp()}:start` };
    case "experiment_complete": return { method: "POST", url: `${exp()}:complete`, body: { variantId: text(p, "variantId") } };
    case "experiment_stats": return { url: `${exp()}/stats` };
    case "experiment_mde": return { method: "POST", url: `${exps()}:calculateMde`, body: body(p) };
    default: return unknown(a);
  }
}

// ── roxtra_analytics (cookie part) ─────────────────────────────────────────────────────────────────────────
function analytics(p: Obj, a: string, f: typeof fetch): Req | Promise<RpcResult> {
  const u = () => id(p, "universeId");
  const alerts = () => `${AP}/analytics-alert-control-plane/v1/resource/Universe/id/${u()}/alerts`;
  const dash = () => `${AP}/analytics-custom-dashboards/v1/universes/${u()}/custom-dashboards`;
  const px = () => `${AP}/price-experimentation-api/v2/universes/${u()}`;
  const pgr = `${AP}/player-generated-reviews-service/v1/channels/experience-discovery-page`;
  const insights = () => `${AP}/universe-analytics-insights/v2/universes/${u()}/insights`;
  switch (a) {
    case "insights": return { url: `${insights()}${qs({ limit: lim(p), cursor: optText(p, "cursor", 2000) })}` };
    case "scorecard": return { url: `${insights()}/benchmark-scorecard${qs({ metric: optText(p, "metric") })}` };
    case "alerts": return { url: alerts() };
    case "alert_create": return { method: "POST", url: alerts(), body: body(p) };
    case "alert_update": return { method: "PATCH", url: `${alerts()}/${seg(p, "alertId")}`, body: body(p) };
    case "alert_delete": return { method: "DELETE", url: `${alerts()}/${seg(p, "alertId")}` };
    case "incidents": return { url: `${alerts()}/incidents${qs({ startTime: text(p, "startTime"), endTime: text(p, "endTime") })}` };
    case "dashboards": return { url: p.dashboardId !== undefined ? `${dash()}/${seg(p, "dashboardId")}` : `${dash()}${qs({ pageSize: lim(p), pageToken: optText(p, "cursor", 2000) })}` };
    case "dashboard_create": return { method: "POST", url: dash(), body: body(p) };
    case "play_sessions": return { method: "POST", url: `${AP}/universe-session-metadata-service/v1/universes/${u()}/play-sessions/query`, body: body(p) };
    case "price_experiments": {
      const e = `${px()}/experiments/${seg(p, "experimentId")}`;
      return reads({ summary: { url: `${e}/summary` }, products: { url: `${e}/product-details${qs({ pageSize: lim(p), pageToken: optText(p, "cursor", 2000) })}` } }, f);
    }
    case "product_volumes": return { method: "POST", url: `${px()}/product-transaction-volumes:batchGet`, body: body(p) };
    // Guess: the review channel's assetId is the universe id; pass assetId to override.
    case "reviews": return { url: `${pgr}/assets/${p.assetId !== undefined ? id(p, "assetId") : u()}/reviews${qs({ limit: lim(p), cursor: optText(p, "cursor", 2000) })}` };
    case "review_report": return { method: "POST", url: `${pgr}/reviews/${seg(p, "reviewId")}/report`, body: { category: text(p, "category"), description: optText(p, "description", 1000) } };
    case "creator_stats": return { url: `https://economycreatorstats.roblox.com/v1/universes/${u()}/stats${qs({ Type: text(p, "statType"), StartTime: optText(p, "startTime"), EndTime: optText(p, "endTime") })}` };
    default: return unknown(a);
  }
}

// ── roxtra_webhooks ────────────────────────────────────────────────────────────────────────────────────────
const WH = `${AP}/webhook-configuration/v1`;
function owner(p: Obj): string {
  const o = [["users", "userId"], ["groups", "groupId"], ["universes", "universeId"]].filter(([, k]) => p[k] !== undefined);
  if (o.length !== 1) throw new Bad("Give exactly one of userId, groupId or universeId.");
  return `${o[0][0]}/${id(p, o[0][1])}`;
}
function hookConfig(p: Obj) {
  const url = text(p, "url", 2000);
  let u: URL | null = null;
  try { u = new URL(url); } catch { /* checked below */ }
  if (u?.protocol !== "https:") throw new Bad("url must be an https URL.");
  const events = p.eventTypes === undefined ? undefined : Array.isArray(p.eventTypes) && p.eventTypes.length <= 50 && p.eventTypes.every((x) => typeof x === "string" && x && x.length <= 200)
    ? p.eventTypes : (() => { throw new Bad("eventTypes must be a list of event names."); })();
  return { webhookConfiguration: { ...(events ? { eventTypes: events } : {}), webhookConfigurationParameters: {
    webhookUrl: url, ...(p.secret !== undefined ? { sharedSecret: text(p, "secret") } : {}), isEnabled: p.enabled !== false, name: text(p, "name"),
    contentType: oneOf(p, "contentType", ["Json", "FormUrlEncoded"] as const, "Json") } } };
}
// A webhook URL often carries its own token (Discord, Slack): show the host only.
const hideHook = scrub((k, v) => k === "webhookUrl" && typeof v === "string" ? (() => { try { return `${new URL(v).origin}/…`; } catch { return "…"; } })()
  : k === "sharedSecret" && v ? "(hidden)" : undefined);
function webhooks(p: Obj, a: string): Req {
  const one = () => `${WH}/webhooks/${seg(p, "webhookId")}`;
  switch (a) {
    case "list": return { url: `${WH}/${owner(p)}/webhooks` };
    case "get": return { url: one() };
    case "create": return { method: "POST", url: `${WH}/${owner(p)}/webhooks`, body: hookConfig(p) };
    case "update": return { method: "PUT", url: one(), body: hookConfig(p) };
    case "delete": return { method: "DELETE", url: one() };
    case "test": return { method: "POST", url: `${WH}/webhooks/event/trigger`, body: hookConfig(p) };
    default: return unknown(a);
  }
}

// ── roxtra_ads ─────────────────────────────────────────────────────────────────────────────────────────────
const ADS = `${AP}/ads-management/v1`, SPONSOR = "https://adconfiguration.roblox.com/v2/sponsored-campaigns";
const DAY = 86_400_000;
/** Total ad spend in micro-USD: LIFETIME = the amount, DAILY = amount × days. null when it has no end (no bound). */
function totalMicros(c: Obj): number | null {
  const b = isObj(c.budget) ? c.budget : {}, s = isObj(c.schedule) ? c.schedule : {};
  const amount = typeof b.amountMicros === "string" && /^\d{1,15}$/.test(b.amountMicros) ? Number(b.amountMicros) : NaN, days = s.durationInDays;
  if (!Number.isSafeInteger(amount)) return null;
  if (b.type === "LIFETIME") return amount;
  const t = b.type === "DAILY" && Number.isSafeInteger(days) && (days as number) > 0 ? amount * (days as number) : NaN;
  return Number.isSafeInteger(t) ? t : null;
}
function spendGuard(total: number | null, expected: unknown): Failure | null {
  if (total === null) return { ok: false, code: "spend_unbounded", error: "The total ad spend has no limit: set budget.type (DAILY or LIFETIME), budget.amountMicros and schedule.durationInDays above 0. Nothing was changed." };
  if (!Number.isSafeInteger(expected)) return bad(`Pass expectedTotalMicros: the total spend the user agreed to, in micro-USD (this one is ${total}). Get it with dryRun:true.`);
  return total === expected ? null : { ok: false, code: "price_changed", error: `The total ad spend is ${total} micro-USD ($${(total / 1e6).toFixed(2)}), not the expected ${expected}. Nothing was changed.`, details: { live: total, expected } };
}
const quoteOf = (total: number | null) => ({ totalMicros: total, totalUsd: total === null ? null : total / 1e6 });
async function liveCampaign(cid: string, f: typeof fetch): Promise<Obj | Failure> {
  const r = await send({}, { url: `${ADS}/campaigns/${cid}` }, true, f);
  return !r.ok ? r : isObj(r.data) ? r.data : { ok: false, code: "price_unknown", error: "Could not read the campaign's live budget. Nothing was changed." };
}
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const hideCards = scrub((k, v) => k === "paymentMethods" && Array.isArray(v) ? `(${v.length} payment methods hidden)` : /^(card|expiration|last4|displayLabel)/i.test(k) ? "(hidden)" : undefined);

async function ads(p: Obj, a: string, f: typeof fetch): Promise<Req | RpcResult> {
  const group = () => qs({ groupId: optId(p, "groupId") });
  const pageQ = () => ({ maxPageSize: lim(p), pageToken: optText(p, "cursor", 2000) });
  const cid = () => seg(p, "campaignId");
  const real = p.dryRun !== true;
  switch (a) {
    case "campaigns": return { url: p.campaignId !== undefined ? `${ADS}/campaigns/${cid()}` : `${ADS}/campaigns${qs({ groupId: optId(p, "groupId"), ...pageQ() })}` };
    case "ads": return { url: `${ADS}/campaigns/${cid()}/ads${qs(pageQ())}` };
    case "advertisable": return { url: `${ADS}/advertisable-universes${group()}` };
    case "validate": return { method: "POST", url: `${ADS}/campaigns:validate`, body: body(p) };
    case "campaign_create": {
      const b = body(p), total = totalMicros(b);
      if (real) { const g = spendGuard(total, p.expectedTotalMicros); if (g) return g; }
      // The idempotency key lives in a job: a retry of the same request (within Roblox's 24 h window) reuses it, so it cannot create twice.
      const hash = await sha256(JSON.stringify(b));
      let token = typeof b.idempotencyKey === "string" && b.idempotencyKey ? b.idempotencyKey : undefined;
      if (!token) token = (await findJob((j) => j.kind === "ads.campaign_create" && j.fileHash === hash && Date.now() - j.at < 23 * 3_600_000))?.token;
      if (!token) { token = crypto.randomUUID(); if (real) await saveJob({ kind: "ads.campaign_create", state: "sent", fileHash: hash, token, quote: total }); }
      return { method: "POST", url: `${ADS}/campaigns`, body: { ...b, idempotencyKey: token }, quote: quoteOf(total) };
    }
    case "campaign_update": {
      const b = body(p), url = `${ADS}/campaigns/${cid()}`;
      if (!("budget" in b || "schedule" in b || b.status === "ACTIVE" || b.autoReloadAdCreditEnabled === true)) return { method: "PATCH", url, body: b };
      // Spend can rise: re-read the live campaign, apply the change, and check the new total.
      const r = await liveCampaign(cid(), f);
      if (r.ok === false) return r as Failure;
      const live = r as Obj;
      const merged = { ...live, ...b, budget: { ...(isObj(live.budget) ? live.budget : {}), ...(isObj(b.budget) ? b.budget : {}) }, schedule: { ...(isObj(live.schedule) ? live.schedule : {}), ...(isObj(b.schedule) ? b.schedule : {}) } };
      const total = totalMicros(merged);
      if (real) { const g = spendGuard(total, p.expectedTotalMicros); if (g) return g; }
      return { method: "PATCH", url, body: b, quote: quoteOf(total) };
    }
    case "ad_toggle": {
      const status = oneOf(p, "status", ["ACTIVE", "PAUSED"] as const), url = `${ADS}/campaigns/${cid()}/ads/${seg(p, "adId")}`;
      if (status === "PAUSED") return { method: "PATCH", url, body: { status } };
      const r = await liveCampaign(cid(), f);
      if (r.ok === false) return r as Failure;
      const total = totalMicros(r as Obj);
      if (real) { const g = spendGuard(total, p.expectedTotalMicros); if (g) return g; }
      return { method: "PATCH", url, body: { status }, quote: quoteOf(total) };
    }
    case "estimates": return { method: "POST", url: `${ADS}/${oneOf(p, "kind", ["audience", "performance"] as const)}-estimates`, body: body(p) };
    case "options": return { url: `${ADS}/campaign-options${qs({ universeId: optId(p, "universeId"), objective: optText(p, "objective") })}` };
    case "creatives": return { url: p.creativeId !== undefined ? `${ADS}/creatives/${seg(p, "creativeId")}${group()}`
      : `${ADS}/creatives${qs({ groupId: optId(p, "groupId"), universeId: optId(p, "universeId"), isArchived: typeof p.archived === "boolean" ? p.archived : undefined, ...pageQ() })}` };
    case "creative_create": return { method: "POST", url: `${ADS}/creatives${group()}`, body: { assetId: String(id(p, "assetId")), universeId: String(id(p, "universeId")) } };
    case "creative_update": return { method: "PATCH", url: `${ADS}/creatives/${seg(p, "creativeId")}${group()}`, body: body(p) };
    case "billing": {
      if (p.billingAccountId === undefined) return { url: `${ADS}/billing-accounts${qs({ groupId: optId(p, "groupId"), ...pageQ() })}` };
      const acct = `${ADS}/billing-accounts/${seg(p, "billingAccountId")}`;
      return { url: p.ledger === undefined ? acct : `${acct}/payment-activities${qs({ ledger: oneOf(p, "ledger", ["CARD", "AD_CREDIT"] as const), ...pageQ() })}` };
    }
    case "sponsor_targets": return reads({ assetTypeIds: { url: `${SPONSOR}/eligible-asset-type-ids` },
      ...(p.body !== undefined ? { targets: { method: "POST", url: `${SPONSOR}/eligible-campaign-targets`, body: body(p) } } : {}) }, f);
    case "sponsor_create": {
      const b = body(p), bid = b.dailyBidAmountInRobux, start = Date.parse(String(b.startDate)), end = Date.parse(String(b.endDate));
      const days = Math.ceil((end - start) / DAY);
      if (!Number.isSafeInteger(bid) || (bid as number) < 1 || !(days > 0)) throw new Bad("body needs dailyBidAmountInRobux (whole Robux) and a startDate before endDate.");
      const total = (bid as number) * days;
      if (real) { const g = priceGuard(total, p.expectedPrice, "total bid (daily bid × days)"); if (g) return g; }
      return { method: "POST", url: `${SPONSOR}/create`, body: b, quote: { robux: total, dailyBid: bid, days } };
    }
    case "sponsor_stop": return { method: "POST", url: `${SPONSOR}/stop`, body: { adSetId: id(p, "adSetId") } };
    default: return unknown(a);
  }
}

const TOOLS: Record<string, Tool> = {
  "ops.servers": { reads: ["list_public", "managed_list", "logs", "crash_dumps", "matchmaking_get", "test_get", "server_task"], build: servers },
  "ops.configs": { reads: ["get", "draft_get", "revisions", "experiments", "experiment_stats", "experiment_mde"], build: configs },
  "ops.analytics": { reads: ["query", "result", "dimension_values", "benchmarks", "insights", "scorecard", "alerts", "incidents", "dashboards", "play_sessions",
    "price_experiments", "product_volumes", "reviews", "creator_stats"], build: analytics },
  "ops.webhooks": { reads: ["list", "get"], build: webhooks, show: hideHook },
  "ops.ads": { reads: ["campaigns", "ads", "advertisable", "validate", "estimates", "options", "creatives", "billing", "sponsor_targets"], build: ads, show: hideCards },
};
for (const [op, t] of Object.entries(TOOLS)) readActions(op, t.reads);

export async function handleOpsRpc(op: string, p: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcResult> {
  const t = TOOLS[op];
  if (!t) return bad(`Unknown op ${op}.`);
  if (!isObj(p)) return bad("params must be an object.");
  const a = typeof p.action === "string" ? p.action : "";
  try {
    const r = await t.build(p, a, fetchImpl);
    return isFail(r) ? r : await send(p, r, t.reads.includes(a), fetchImpl, t.show);
  } catch (e) {
    return e instanceof Bad ? bad(e.message) : requestError(e);
  }
}
