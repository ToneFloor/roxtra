// Part C worker side (groups/ops): cookie actions of roxtra_servers, roxtra_configs, roxtra_analytics, roxtra_webhooks
// and roxtra_ads. Each action's method, URL and body, dryRun, param checks, redaction and the ad spend guards. Fake fetch; no network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadOld } from "./old.mjs";

const store = {};
let who = 1; // the signed-in user
globalThis.chrome = {
  cookies: { get: async () => ({ value: `fake-login ${who}` }) },
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => { Object.assign(store, o); } } },
};
const O = await loadOld({ more: 'export { run as handleOpsRpc } from "./features/mcp/groups/ops/ops";' });
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });
const AP = "https://apis.roblox.com";

const LIST = `${AP}/ads-management/v1/campaigns?maxPageSize=100`;
/** reply(url, method). The spend rule's own reads (who is signed in, the campaign list as method "LIST") are answered but not recorded. */
async function call(op, p, reply = () => undefined) {
  const sent = [];
  const f = async (url, init) => {
    if (url === "https://users.roblox.com/v1/users/authenticated") return json({ id: who });
    if (url === LIST) return reply(url, "LIST") ?? json({});
    sent.push({ url, method: init.method, body: typeof init.body === "string" ? JSON.parse(init.body) : undefined }); return reply(url, init.method) ?? json({ ok: 1 });
  };
  return { r: await O.handleOpsRpc(op, p, f), sent };
}
const one = async (op, p, method, url, body) => {
  const { r, sent } = await call(op, p);
  const what = `${op}.${p.action}`;
  assert.equal(r.ok, true, `${what}: ${JSON.stringify(r)}`);
  assert.equal(sent.length, 1, `${what} sends one request`);
  assert.deepEqual([sent[0].method, sent[0].url], [method, url], what);
  if (body !== undefined) assert.deepEqual(sent[0].body, body, `${what} body`);
  return r;
};
const nothingSent = async (op, p, code) => {
  const { r, sent } = await call(op, p);
  assert.deepEqual([r.ok, r.code, sent.length], [false, code, 0], `${op}.${p.action} ${JSON.stringify(r)}`);
  return r;
};

test("servers (cookie part): endpoints, methods and bodies", async () => {
  const S = "ops.servers", SM = `${AP}/server-management/v1/universes/1/places/2`, MM = `${AP}/matchmaking-api/v1/matchmaking`;
  await one(S, { action: "list_public", placeId: 2 }, "GET", "https://games.roblox.com/v1/games/2/servers/0");
  await one(S, { action: "list_public", placeId: 2, serverType: "Friend", limit: 30, excludeFull: true }, "GET", "https://games.roblox.com/v1/games/2/servers/1?limit=50&excludeFullGames=true");
  await one(S, { action: "list_public", placeId: 2, serverType: "VIP" }, "GET", "https://games.roblox.com/v1/games/2/private-servers");
  await one(S, { action: "shutdown_one", placeId: 2, jobId: "a-b-c" }, "POST", `${AP}/matchmaking-api/v1/game-instances/shutdown`, { placeId: 2, gameId: "a-b-c" });
  await one(S, { action: "managed_list", universeId: 1, placeId: 2, placeVersion: 7, limit: 10 }, "GET", `${SM}/versions/7/game-servers?MaxPageSize=10`);
  await one(S, { action: "logs", universeId: 1, placeId: 2, placeVersion: 7, jobId: "j1" }, "GET", `${SM}/versions/7/game-servers/j1/logs`);
  await one(S, { action: "logs", universeId: 1, placeId: 2, jobId: "j1", sessionId: "s1" }, "GET", `${SM}/game-servers/j1/client-sessions/s1/logs`);
  await one(S, { action: "crash_dumps", universeId: 1, placeId: 2 }, "GET", `${AP}/gameserver-datamodel-dumps/v1/crash-dumps?universe_id=1&place_id=2`);
  await one(S, { action: "crash_dumps", dumpId: "d1" }, "GET", `${AP}/gameserver-datamodel-dumps/v1/crash-dumps/d1`);
  await one(S, { action: "matchmaking_get", universeId: 1, kind: "server-attributes" }, "GET", `${MM}/server-attributes/1`);
  await one(S, { action: "matchmaking_set", universeId: 1, kind: "player-attributes", body: { name: "Level" } }, "POST", `${MM}/player-attribute`, { name: "Level", universeId: 1 });
  await one(S, { action: "matchmaking_set", kind: "scoring-configurations", id: "c1", body: { name: "x" } }, "PATCH", `${MM}/scoring-configuration/c1`, { name: "x" });
  await one(S, { action: "matchmaking_set", kind: "server-attributes", id: "a1", remove: true }, "DELETE", `${MM}/server-attribute/a1`);
  // The worker re-checks params: shutdown needs one server's jobId, and IDs must be integers.
  await nothingSent(S, { action: "shutdown_one", placeId: 2 }, "bad_request");
  await nothingSent(S, { action: "list_public", placeId: "2/../x" }, "bad_request");
  await nothingSent(S, { action: "nope" }, "bad_request");
  const d = await call(S, { action: "shutdown_one", placeId: 2, jobId: "a-b-c", dryRun: true });
  assert.deepEqual([d.sent.length, d.r.data.dryRun, d.r.data.method, d.r.data.body.gameId], [0, true, "POST", "a-b-c"]);
});

test("configs: endpoints, methods and bodies; draft writes carry the draftHash", async () => {
  const C = "ops.configs", R = `${AP}/creator-configs-public-api/v1/configs/universes/1/repositories/InExperienceConfig`, X = `${AP}/creator-configs-public-api/v1/experimentation/universes/1/experiments`;
  const r = { universeId: 1, repository: "InExperienceConfig" }, x = { universeId: 1, experimentId: "e1" };
  await one(C, { action: "get", ...r }, "GET", R);
  await one(C, { action: "get", ...r, full: true }, "GET", `${R}/full`);
  await one(C, { action: "draft_get", ...r }, "GET", `${R}/draft`);
  await one(C, { action: "draft_update", ...r, draftHash: "h1", body: { entries: { a: 1 } } }, "PATCH", `${R}/draft`, { entries: { a: 1 }, draftHash: "h1" });
  await one(C, { action: "publish", ...r, draftHash: "h1", message: "go" }, "POST", `${R}/publish`, { draftHash: "h1", message: "go" });
  await one(C, { action: "revisions", ...r, limit: 5 }, "GET", `${R}/revisions?MaxPageSize=5`);
  await one(C, { action: "restore", ...r, revisionId: "r9" }, "POST", `${R}/revisions/r9/restore`);
  await one(C, { action: "experiments", universeId: 1 }, "GET", X);
  await one(C, { action: "experiments", ...x }, "GET", `${X}/e1`);
  await one(C, { action: "experiment_create", universeId: 1, body: { name: "A/B" } }, "POST", X, { name: "A/B" });
  await one(C, { action: "experiment_schedule", ...x, startTime: "2027-01-01T00:00:00Z" }, "POST", `${X}/e1:schedule`, { scheduledStartTime: "2027-01-01T00:00:00Z" });
  await one(C, { action: "experiment_start", ...x }, "POST", `${X}/e1:start`);
  await one(C, { action: "experiment_complete", ...x, variantId: "v2" }, "POST", `${X}/e1:complete`, { variantId: "v2" });
  await one(C, { action: "experiment_stats", ...x }, "GET", `${X}/e1/stats`);
  await one(C, { action: "experiment_mde", universeId: 1, body: { exposurePercent: 50 } }, "POST", `${X}:calculateMde`, { exposurePercent: 50 });
  await nothingSent(C, { action: "draft_update", ...r, body: { entries: {} } }, "bad_request");
  const d = await call(C, { action: "publish", ...r, draftHash: "h1", dryRun: true });
  assert.deepEqual([d.sent.length, d.r.data.url], [0, `${R}/publish`]);
});

test("analytics (cookie part): endpoints, methods and bodies", async () => {
  const A = "ops.analytics", u = { universeId: 1 }, AL = `${AP}/analytics-alert-control-plane/v1/resource/Universe/id/1/alerts`;
  const IN = `${AP}/universe-analytics-insights/v2/universes/1/insights`, DB = `${AP}/analytics-custom-dashboards/v1/universes/1/custom-dashboards`;
  const PGR = `${AP}/player-generated-reviews-service/v1/channels/experience-discovery-page`, b = { metric: "x" };
  await one(A, { action: "insights", ...u, limit: 5 }, "GET", `${IN}?limit=5`);
  await one(A, { action: "scorecard", ...u, metric: "D1Retention" }, "GET", `${IN}/benchmark-scorecard?metric=D1Retention`);
  await one(A, { action: "alerts", ...u }, "GET", AL);
  await one(A, { action: "alert_create", ...u, body: b }, "POST", AL, b);
  await one(A, { action: "alert_update", ...u, alertId: "a1", body: b }, "PATCH", `${AL}/a1`, b);
  await one(A, { action: "alert_delete", ...u, alertId: "a1" }, "DELETE", `${AL}/a1`);
  await one(A, { action: "incidents", ...u, startTime: "s", endTime: "e" }, "GET", `${AL}/incidents?startTime=s&endTime=e`);
  await one(A, { action: "dashboards", ...u }, "GET", DB);
  await one(A, { action: "dashboards", ...u, dashboardId: "d1" }, "GET", `${DB}/d1`);
  await one(A, { action: "dashboard_create", ...u, body: { name: "n" } }, "POST", DB, { name: "n" });
  await one(A, { action: "play_sessions", ...u, body: b }, "POST", `${AP}/universe-session-metadata-service/v1/universes/1/play-sessions/query`, b);
  await one(A, { action: "product_volumes", ...u, body: { products: [] } }, "POST", `${AP}/price-experimentation-api/v2/universes/1/product-transaction-volumes:batchGet`, { products: [] });
  const GAME = "https://games.roblox.com/v1/games?universeIds=1", rv = (d) => call(A, { action: "reviews", ...u, limit: 10 }, (url) => json(url === GAME ? { data: d } : { reviews: [] }));
  const main = await rv([{ id: 1, rootPlaceId: 77 }]);
  assert.deepEqual([main.r.ok, main.sent.map((s) => s.url)], [true, [GAME, `${PGR}/assets/77/reviews?limit=10`]], "by the main place: Roblox refuses the experience's own id");
  const none = await rv([]);
  assert.deepEqual([none.r.code, none.sent.length], ["bad_response", 1]);
  await one(A, { action: "reviews", assetId: 55 }, "GET", `${PGR}/assets/55/reviews`);
  await one(A, { action: "review_report", reviewId: "r1", category: "Spam", description: "ad" }, "POST", `${PGR}/reviews/r1/report`, { category: "Spam", description: "ad" });
  await one(A, { action: "creator_stats", ...u, statType: "PremiumUpsells", startTime: "2026-12-01" }, "GET",
    "https://economycreatorstats.roblox.com/v1/universes/1/stats?Type=PremiumUpsells&StartTime=2026-12-01");
  const px = await call(A, { action: "price_experiments", ...u, experimentId: "x1" }, (url) => json({ at: url.split("/").pop() }));
  assert.deepEqual(px.sent.map((s) => s.url), [`${AP}/price-experimentation-api/v2/universes/1/experiments/x1/summary`, `${AP}/price-experimentation-api/v2/universes/1/experiments/x1/product-details`]);
  assert.deepEqual(px.r.data, { summary: { at: "summary" }, products: { at: "product-details" } });
  const d = await call(A, { action: "alert_create", ...u, body: b, dryRun: true });
  assert.deepEqual([d.sent.length, d.r.data.method], [0, "POST"]);
});

test("webhooks: endpoints and bodies; URLs and secrets never shown, also in a dry run", async () => {
  const W = "ops.webhooks", WH = `${AP}/webhook-configuration/v1`, h = { name: "Bans", url: "https://discord.com/api/webhooks/123/TOKEN", secret: "S3CRET", eventTypes: ["SampleNotification"] };
  const cfg = { webhookConfiguration: { eventTypes: ["SampleNotification"], webhookConfigurationParameters: { webhookUrl: h.url, sharedSecret: "S3CRET", isEnabled: true, name: "Bans", contentType: "Json" } } };
  await one(W, { action: "list", groupId: 7 }, "GET", `${WH}/groups/7/webhooks`);
  await one(W, { action: "get", webhookId: "w1" }, "GET", `${WH}/webhooks/w1`);
  await one(W, { action: "create", universeId: 1, ...h }, "POST", `${WH}/universes/1/webhooks`, cfg);
  await one(W, { action: "update", webhookId: "w1", ...h }, "PUT", `${WH}/webhooks/w1`, cfg);
  await one(W, { action: "delete", webhookId: "w1" }, "DELETE", `${WH}/webhooks/w1`);
  await one(W, { action: "test", ...h }, "POST", `${WH}/webhooks/event/trigger`, cfg);
  const l = await call(W, { action: "list", userId: 3 }, () => json({ data: [{ webhookConfigurationParameters: { webhookUrl: h.url, sharedSecret: "S3CRET", name: "Bans" } }] }));
  const shown = JSON.stringify(l.r);
  assert.ok(!shown.includes("TOKEN") && !shown.includes("S3CRET"), shown);
  assert.match(shown, /https:\/\/discord\.com\/…/);
  const d = await call(W, { action: "create", userId: 3, ...h, dryRun: true });
  assert.equal(d.sent.length, 0);
  assert.ok(!JSON.stringify(d.r).includes("TOKEN") && !JSON.stringify(d.r).includes("S3CRET"), "dryRun hides them too");
  const e = await call(W, { action: "create", userId: 3, ...h }, () => json(cfg, 400)), err = JSON.stringify(e.r);
  assert.equal(e.r.code, "http_error"); assert.ok(!err.includes("TOKEN") && !err.includes("S3CRET"), "an error that repeats the request hides them too");
  await nothingSent(W, { action: "create", userId: 3, groupId: 7, ...h }, "bad_request");
  await nothingSent(W, { action: "create", userId: 3, ...h, url: "http://insecure.example/x" }, "bad_request");
});

test("ads: endpoints, methods and bodies; card details hidden", async () => {
  const D = "ops.ads", A = `${AP}/ads-management/v1`, SP = "https://adconfiguration.roblox.com/v2/sponsored-campaigns";
  await one(D, { action: "campaigns", groupId: 7, limit: 5 }, "GET", `${A}/campaigns?groupId=7&maxPageSize=5`);
  await one(D, { action: "campaigns", campaignId: "c1" }, "GET", `${A}/campaigns/c1`);
  await one(D, { action: "ads", campaignId: "c1" }, "GET", `${A}/campaigns/c1/ads`);
  await one(D, { action: "advertisable", groupId: 7 }, "GET", `${A}/advertisable-universes?groupId=7`);
  await one(D, { action: "validate", body: { name: "x" } }, "POST", `${A}/campaigns:validate`, { name: "x" });
  await one(D, { action: "estimates", kind: "audience", body: { a: 1 } }, "POST", `${A}/audience-estimates`, { a: 1 });
  await one(D, { action: "estimates", kind: "performance", body: { a: 1 } }, "POST", `${A}/performance-estimates`, { a: 1 });
  await one(D, { action: "options", universeId: 1, objective: "PLAYS" }, "GET", `${A}/campaign-options?universeId=1&objective=PLAYS`);
  await one(D, { action: "creatives", universeId: 1, archived: false }, "GET", `${A}/creatives?universeId=1&isArchived=false`);
  await one(D, { action: "creative_create", assetId: 9, universeId: 1, groupId: 7 }, "POST", `${A}/creatives?groupId=7`, { assetId: "9", universeId: "1" });
  await one(D, { action: "creative_update", creativeId: "cr1", body: { isArchived: true } }, "PATCH", `${A}/creatives/cr1`, { isArchived: true });
  await one(D, { action: "billing", groupId: 7 }, "GET", `${A}/billing-accounts?groupId=7`);
  await one(D, { action: "billing", billingAccountId: "b1", ledger: "AD_CREDIT" }, "GET", `${A}/billing-accounts/b1/payment-activities?ledger=AD_CREDIT`);
  await one(D, { action: "ad_toggle", campaignId: "c1", adId: "a1", status: "PAUSED" }, "PATCH", `${A}/campaigns/c1/ads/a1`, { status: "PAUSED" });
  await one(D, { action: "campaign_update", campaignId: "c1", body: { name: "New name" } }, "PATCH", `${A}/campaigns/c1`, { name: "New name" });
  await one(D, { action: "sponsor_stop", adSetId: 4 }, "POST", `${SP}/stop`, { adSetId: 4 });
  const t = await call(D, { action: "sponsor_targets", body: { campaignTargetTypes: [1] } });
  assert.deepEqual(t.sent.map((s) => [s.method, s.url]), [["GET", `${SP}/eligible-asset-type-ids`], ["POST", `${SP}/eligible-campaign-targets`]]);
  const b = await call(D, { action: "billing", billingAccountId: "b1" }, () => json({ id: "b1", paymentMethods: [{ cardBrand: "VISA", displayLabel: "Visa ending in 4242", expirationYear: 2030 }] }));
  assert.equal(b.sent[0].url, `${A}/billing-accounts/b1`);
  assert.ok(!JSON.stringify(b.r).includes("4242") && !JSON.stringify(b.r).includes("2030"), JSON.stringify(b.r));
});

test("ads spend guards: a wrong or missing agreed total refuses and sends nothing; a retry reuses the idempotency key", async () => {
  const D = "ops.ads", A = `${AP}/ads-management/v1`;
  const campaign = { name: "W", objective: "PLAYS", targetUniverseId: "1", budget: { amountMicros: "5000000", type: "DAILY" }, schedule: { startTime: "2027-01-01T00:00:00Z", durationInDays: 7 } };
  // 5 USD a day for 7 days = 35,000,000 micro-USD
  const q = await call(D, { action: "campaign_create", body: campaign, dryRun: true });
  assert.deepEqual([q.sent.length, q.r.data.quote.totalMicros, q.r.data.url], [0, 35_000_000, `${A}/campaigns`]);
  assert.equal(store["mcp.jobs"], undefined, "a dry run saves no job");
  assert.equal((await nothingSent(D, { action: "campaign_create", body: campaign, expectedTotalMicros: 30_000_000 }, "price_changed")).details.live, 35_000_000);
  await nothingSent(D, { action: "campaign_create", body: campaign }, "bad_request");
  await nothingSent(D, { action: "campaign_create", body: { ...campaign, schedule: { startTime: "x", durationInDays: 0 } }, expectedTotalMicros: 5_000_000 }, "spend_unbounded");
  const c1 = await one(D, { action: "campaign_create", body: campaign, expectedTotalMicros: 35_000_000 }, "POST", `${A}/campaigns`);
  assert.equal(c1.ok, true);
  const k1 = (await call(D, { action: "campaign_create", body: campaign, expectedTotalMicros: 35_000_000 })).sent[0].body.idempotencyKey;
  const k2 = (await call(D, { action: "campaign_create", body: campaign, expectedTotalMicros: 35_000_000 })).sent[0].body.idempotencyKey;
  assert.match(k1, /^[0-9a-f-]{36}$/);
  assert.equal(k1, k2, "the same request reuses its idempotency key");
  const other = (await call(D, { action: "campaign_create", body: { ...campaign, name: "Other" }, expectedTotalMicros: 35_000_000 })).sent[0].body.idempotencyKey;
  assert.notEqual(other, k1);

  // Raising a live campaign's budget: re-read, merge, then check the new total. A mismatch only reads.
  const live = { id: "c1", budget: { amountMicros: "5000000", type: "DAILY" }, schedule: { durationInDays: 7 } };
  const liveReply = (url, m) => m === "GET" ? json(live) : json({ ok: 1 });
  const up = await call(D, { action: "campaign_update", campaignId: "c1", body: { budget: { amountMicros: "10000000" } }, expectedTotalMicros: 35_000_000 }, liveReply);
  assert.deepEqual([up.r.code, up.r.details.live, up.sent.map((s) => s.method)], ["price_changed", 70_000_000, ["GET"]]);
  const ok = await call(D, { action: "campaign_update", campaignId: "c1", body: { budget: { amountMicros: "10000000" } }, expectedTotalMicros: 70_000_000 }, liveReply);
  assert.deepEqual(ok.sent.map((s) => [s.method, s.url]), [["GET", `${A}/campaigns/c1`], ["PATCH", `${A}/campaigns/c1`]]);
  assert.deepEqual(ok.sent[1].body, { budget: { amountMicros: "10000000" } });
  // Turning an ad on starts spend: same check against the campaign's total.
  const on = await call(D, { action: "ad_toggle", campaignId: "c1", adId: "a1", status: "ACTIVE", expectedTotalMicros: 1 }, liveReply);
  assert.deepEqual([on.r.code, on.sent.map((s) => s.method)], ["price_changed", ["GET"]]);
  const on2 = await call(D, { action: "ad_toggle", campaignId: "c1", adId: "a1", status: "ACTIVE", expectedTotalMicros: 35_000_000 }, liveReply);
  assert.deepEqual(on2.sent.map((s) => s.method), ["GET", "PATCH"]);

  // Sponsored items: Robux total = daily bid × days.
  const sp = { campaignTargetId: 5, campaignTargetType: 1, dailyBidAmountInRobux: 10, startDate: "2027-01-01T00:00:00Z", endDate: "2027-01-04T00:00:00Z" };
  assert.equal((await nothingSent(D, { action: "sponsor_create", body: sp, expectedPrice: 20 }, "price_changed")).details.live, 30);
  await nothingSent(D, { action: "sponsor_create", body: { ...sp, endDate: sp.startDate }, expectedPrice: 0 }, "bad_request");
  await nothingSent(D, { action: "sponsor_create", body: { ...sp, DailyBidAmountInRobux: 9999 }, expectedPrice: 30 }, "bad_request"); // Roblox may read that one
  await one(D, { action: "sponsor_create", body: sp, expectedPrice: 30 }, "POST", "https://adconfiguration.roblox.com/v2/sponsored-campaigns/create", sp);
});

// ── Review findings of PR #23 ──
const D = "ops.ads", ADS = `${AP}/ads-management/v1`;
const camp = (over = {}) => ({ name: "W", objective: "PLAYS", targetUniverseId: "1", budget: { amountMicros: "1000000", type: "LIFETIME" }, schedule: { startTime: "2027-01-01T00:00:00Z", durationInDays: 7 }, ...over });
const posts = (x) => x.sent.filter((s) => s.method !== "GET");
const fresh = () => { delete store["mcp.jobs"]; };
const down = (url, m) => m === "POST" || m === "PATCH" ? json({ message: "busy" }, 503) : undefined;

test("campaign_create after a 503: the same campaign in any key order, name or budget is refused until force; another universe is not", async () => {
  fresh();
  const go = (body, p = {}, reply) => call(D, { action: "campaign_create", body, expectedTotalMicros: 1_000_000, ...p }, reply);
  const first = await go(camp(), {}, down);
  assert.deepEqual([first.r.code, posts(first).length], ["unknown_outcome", 1]);
  assert.match(first.r.error, /force:true/);
  const c = camp(), reordered = { schedule: c.schedule, budget: { type: "LIFETIME", amountMicros: "1000000" }, targetUniverseId: 1, name: "W", objective: "PLAYS" };
  for (const [body, p] of [[camp(), {}], [reordered, {}], [camp({ name: "Other" }), {}], [camp({ budget: { amountMicros: "2000000", type: "LIFETIME" } }), { expectedTotalMicros: 2_000_000 }], [camp(), { dryRun: true }]]) {
    const x = await go(body, p);
    assert.deepEqual([x.r.code, posts(x).length], ["unknown_outcome", 0], JSON.stringify(x.r));
  }
  assert.equal(posts(await go(camp({ targetUniverseId: "2" }))).length, 1, "another universe is another purchase");
  // Forced with the same body in another order: the same idempotency key, so Roblox can still drop a duplicate.
  const forced = await go(reordered, { force: true });
  assert.equal(forced.r.ok, true, JSON.stringify(forced.r));
  assert.equal(posts(forced)[0].body.idempotencyKey, posts(first)[0].body.idempotencyKey);
});

// Break: keep a campaign under the manager who sent it, or give a second manager's own campaign the key of the first.
test("ads after a 503: another manager of the community waits for a clear answer; after it a second campaign is fine", async () => {
  const body = camp({ groupId: "7" }), sp = { campaignTargetId: 5, campaignTargetType: 1, dailyBidAmountInRobux: 10, startDate: "2027-01-01T00:00:00Z", endDate: "2027-01-04T00:00:00Z" };
  const live = (url, m) => m === "GET" ? json({ id: "c1", budget: { amountMicros: "1000000", type: "LIFETIME" }, schedule: { durationInDays: 7 }, status: "PAUSED", ads: [] }) : undefined;
  try {
    for (const p of [{ action: "campaign_create", body, expectedTotalMicros: 1_000_000 }, { action: "campaign_update", campaignId: "c1", body: { status: "ACTIVE" }, expectedTotalMicros: 1_000_000 },
      { action: "ad_toggle", campaignId: "c1", adId: "a1", status: "ACTIVE", expectedTotalMicros: 1_000_000 }, { action: "sponsor_create", body: sp, expectedPrice: 30 }]) {
      fresh(); who = 1; const a = await call(D, p, (url, m) => down(url, m) ?? live(url, m));
      assert.deepEqual([a.r.code, posts(a).length], ["unknown_outcome", 1], p.action);
      who = 2; const b = await call(D, p, live); assert.deepEqual([b.r.code, posts(b).length], ["unknown_outcome", 0], `${p.action}: second manager`);
    }
    fresh(); who = 1; const go = (x = {}, reply) => call(D, { action: "campaign_create", body, expectedTotalMicros: 1_000_000, ...x }, reply), key = (x) => posts(x)[0].body.idempotencyKey;
    const first = await go({}, down); who = 2; const forced = await go({ force: true });
    assert.equal(forced.r.ok, true); assert.equal(key(forced), key(first), "the same try again: Roblox can still drop the copy");
    who = 3; const second = await go(); assert.equal(second.r.ok, true); assert.notEqual(key(second), key(first), "answered: a campaign of its own");
    fresh(); who = 1; const own = (reply) => call(D, { action: "campaign_create", body: camp(), expectedTotalMicros: 1_000_000 }, reply);
    await own(down); who = 2; assert.equal(posts(await own()).length, 1, "somebody's personal campaign blocks nobody else");
  } finally { who = 1; }
});

test("campaign_create settles from the campaign list: only a campaign that was not there before proves it", async () => {
  fresh();
  const row = (id, over = {}) => ({ id, name: "W", targetUniverseId: "1", ...over });
  let list = { campaigns: [row("old")] };
  const reply = (status) => (url, m) => m === "LIST" ? json(list) : m === "POST" ? json({}, status) : undefined;
  const go = (status = 200) => call(D, { action: "campaign_create", body: camp(), expectedTotalMicros: 1_000_000 }, reply(status));
  assert.equal((await go(503)).r.code, "unknown_outcome");
  assert.equal((await go()).r.code, "unknown_outcome", "the older campaign of that name proves nothing");
  list = { campaigns: [row("old"), row("n2", { name: "Z" }), row("n3", { targetUniverseId: "9" })] };
  assert.equal((await go()).r.code, "unknown_outcome");
  list = { campaigns: [row("old"), row("new")] };
  const done = await go();
  assert.deepEqual([done.r.ok, done.r.data?.reconciled, done.r.data?.campaignId, posts(done).length], [true, true, "new", 0], JSON.stringify(done.r));
  // A list that could not be read whole before the send never proves anything.
  fresh(); list = { campaigns: [], nextPageToken: "n" };
  await go(503); list = { campaigns: [row("old")] };
  assert.equal((await go()).r.code, "unknown_outcome");
});

test("sponsor_create: one open try per promoted item, whatever the bid; an unreadable answer is not a success", async () => {
  fresh();
  const sp = { campaignTargetId: 5, campaignTargetType: 1, dailyBidAmountInRobux: 10, startDate: "2027-01-01T00:00:00Z", endDate: "2027-01-04T00:00:00Z" };
  const go = (body, expectedPrice, reply, p = {}) => call(D, { action: "sponsor_create", body, expectedPrice, ...p }, reply);
  const html = await go(sp, 30, (_u, m) => m === "POST" ? new Response("<html>", { status: 200 }) : undefined);
  assert.equal(html.r.code, "unknown_outcome", JSON.stringify(html.r));
  for (const body of [sp, { ...sp, dailyBidAmountInRobux: 20 }]) {
    const x = await go(body, body.dailyBidAmountInRobux * 3);
    assert.deepEqual([x.r.code, posts(x).length], ["unknown_outcome", 0]);
  }
  assert.equal(posts(await go({ ...sp, campaignTargetId: 6 }, 30)).length, 1);
  assert.equal(posts(await go(sp, 30, undefined, { force: true })).length, 1);
  // A clear refusal closes the job: the next call may send.
  const no = await go({ ...sp, campaignTargetId: 7 }, 30, (_u, m) => m === "POST" ? json({ message: "low funds" }, 400) : undefined);
  assert.equal(no.r.code, "http_error");
  assert.equal((await go({ ...sp, campaignTargetId: 7 }, 30)).r.ok, true);
});

test("campaign_update and ad_toggle that can raise spend: refused while a try is open, settled by the live campaign or ad", async () => {
  fresh();
  let live = { id: "c1", budget: { amountMicros: "1000000", type: "LIFETIME" }, schedule: { durationInDays: 7 }, status: "PAUSED" }, ads = [];
  const reply = (ok) => (url, m) => m === "GET" ? json(url.endsWith("/ads") ? { ads } : live) : json({}, ok ? 200 : 503);
  const up = { action: "campaign_update", campaignId: "c1", body: { budget: { amountMicros: "3000000" } }, expectedTotalMicros: 3_000_000 };
  assert.equal((await call(D, up, reply(false))).r.code, "unknown_outcome");
  const again = await call(D, up, reply(true));
  assert.deepEqual([again.r.code, posts(again).length], ["unknown_outcome", 0]);
  live = { ...live, budget: { amountMicros: "3000000", type: "LIFETIME" } };
  const done = await call(D, up, reply(true));
  assert.deepEqual([done.r.data?.reconciled, posts(done).length], [true, 0], JSON.stringify(done.r));
  const on = { action: "ad_toggle", campaignId: "c1", adId: "a1", status: "ACTIVE", expectedTotalMicros: 3_000_000 };
  assert.equal((await call(D, on, reply(false))).r.code, "unknown_outcome");
  assert.equal(posts(await call(D, on, reply(true))).length, 0);
  ads = [{ id: "a1", status: "ACTIVE" }];
  assert.equal((await call(D, on, reply(true))).r.data?.reconciled, true);
  // Pausing stops spend and is never held back by an open try.
  await call(D, { ...on, adId: "a2" }, reply(false));
  assert.equal(posts(await call(D, { action: "ad_toggle", campaignId: "c1", adId: "a2", status: "PAUSED" }, reply(true))).length, 1);
});

test("dryRun shows the ad cost without the expected total, and saves no job", async () => {
  fresh();
  const sp = { campaignTargetId: 5, campaignTargetType: 1, dailyBidAmountInRobux: 10, startDate: "2027-01-01T00:00:00Z", endDate: "2027-01-04T00:00:00Z" };
  const s = await call(D, { action: "sponsor_create", body: sp, dryRun: true });
  assert.deepEqual([s.r.data?.quote?.robux, posts(s).length], [30, 0], JSON.stringify(s.r));
  const c = await call(D, { action: "campaign_create", body: camp(), dryRun: true });
  assert.deepEqual([c.r.data?.quote?.totalMicros, posts(c).length], [1_000_000, 0]);
  for (const p of [{ action: "campaign_create", body: camp(), expectedTotalMicros: 1, dryRun: true }, { action: "sponsor_create", body: sp, expectedPrice: 1, dryRun: true }]) assert.equal((await call(D, p)).r.code, "price_changed");
  assert.equal(store["mcp.jobs"], undefined);
});

test("ids in a URL path and conflicting targets are refused before any request, also for dryRun", async () => {
  const b = { name: "x" }, u = { universeId: 1 }, h = { name: "n", url: "https://example.com/h" };
  for (const v of ["../x", "..", ".", "a/b", "1?x=1", "a#b", "a%2fb"]) for (const [op, p, k] of [
    ["ops.servers", { action: "logs", ...u, placeId: 2, placeVersion: 3 }, "jobId"], ["ops.servers", { action: "logs", ...u, placeId: 2, jobId: "j" }, "sessionId"], ["ops.servers", { action: "crash_dumps" }, "dumpId"],
    ["ops.servers", { action: "matchmaking_set", kind: "server-attributes", remove: true }, "id"], ["ops.servers", { action: "matchmaking_set", kind: "server-attributes", body: b }, "id"],
    ["ops.configs", { action: "publish", ...u, draftHash: "h" }, "repository"], ["ops.configs", { action: "restore", ...u, repository: "R" }, "revisionId"], ["ops.configs", { action: "experiment_start", ...u }, "experimentId"],
    ["ops.analytics", { action: "alert_delete", ...u }, "alertId"], ["ops.analytics", { action: "dashboards", ...u }, "dashboardId"], ["ops.analytics", { action: "price_experiments", ...u }, "experimentId"], ["ops.analytics", { action: "review_report", category: "Spam" }, "reviewId"],
    ["ops.webhooks", { action: "delete" }, "webhookId"], ["ops.webhooks", { action: "update", ...h }, "webhookId"],
    [D, { action: "campaign_update", body: b }, "campaignId"], [D, { action: "ad_toggle", campaignId: "c1", status: "PAUSED" }, "adId"], [D, { action: "creative_update", body: b }, "creativeId"], [D, { action: "billing" }, "billingAccountId"],
  ]) await nothingSent(op, { ...p, [k]: v, dryRun: true }, "bad_request");
  await nothingSent("ops.servers", { action: "crash_dumps", ...u, dumpId: "d" }, "bad_request");
  await nothingSent("ops.servers", { action: "matchmaking_set", kind: "server-attributes", id: "a", body: b, remove: true }, "bad_request");
  await nothingSent("ops.analytics", { action: "reviews", ...u, assetId: 5 }, "bad_request");
  await nothingSent(D, { action: "campaign_create", groupId: 7, body: camp(), expectedTotalMicros: 1_000_000 }, "bad_request");
  await nothingSent(D, { action: "sponsor_create", groupId: 7, body: {}, expectedPrice: 1 }, "bad_request");
});

test("twoStepCode answers a 2-step challenge on webhooks, ads, configs, analytics and servers; it is never in a job, dry run or reply", async () => {
  fresh();
  const meta = Buffer.from(JSON.stringify({ userId: "55", challengeId: "in", actionType: "Generic" })).toString("base64");
  const sp = { campaignTargetId: 5, campaignTargetType: 1, dailyBidAmountInRobux: 10, startDate: "2027-01-01T00:00:00Z", endDate: "2027-01-04T00:00:00Z" };
  for (const [op, p] of [["ops.webhooks", { action: "delete", webhookId: "w1" }], [D, { action: "sponsor_create", body: sp, expectedPrice: 30 }], [D, { action: "campaign_create", body: camp(), expectedTotalMicros: 1_000_000 }],
    [D, { action: "sponsor_stop", adSetId: 4 }], ["ops.configs", { action: "experiment_start", universeId: 1, experimentId: "e1" }], ["ops.analytics", { action: "alert_delete", universeId: 1, alertId: "a1" }],
    ["ops.servers", { action: "shutdown_one", placeId: 2, jobId: "j1" }]]) {
    let asked = 0;
    const x = await call(op, { ...p, twoStepCode: "123456" }, (url, m) => url.includes("/authenticator/verify") ? json({ verificationToken: "vt" }) : url.endsWith("/challenge/v1/continue") ? json({})
      : m !== "GET" && m !== "LIST" && !asked++ ? json({}, 403, { "rblx-challenge-id": "c", "rblx-challenge-type": "twostepverification", "rblx-challenge-metadata": meta }) : undefined);
    assert.equal(x.r.ok, true, `${op} ${p.action}: ${JSON.stringify(x.r)}`);
    assert.equal(x.sent.find((s) => s.url.includes("/verify")).body.code, "123456");
    const dry = await call(op, { ...p, twoStepCode: "123456", dryRun: true });
    assert.ok(!JSON.stringify([x.r, dry.r, store]).includes("123456"), `${op} ${p.action} leaks the code`);
  }
  await nothingSent("ops.webhooks", { action: "delete", webhookId: "w1", twoStepCode: "12" }, "bad_request");
});

// ── New ──
test("ads: a money field in another spelling, a budget that is no object, or an unknown status never slips past the total", async () => {
  fresh();
  const live = { id: "c1", budget: { amountMicros: "1000000", type: "LIFETIME" }, schedule: { durationInDays: 7 } }, reply = (_u, m) => m === "GET" ? json(live) : undefined;
  for (const body of [{ Budget: { amountMicros: "9000000" } }, { Status: "ACTIVE" }, { budget: null }, { schedule: null }]) {
    const x = await call(D, { action: "campaign_update", campaignId: "c1", body }, reply);
    assert.deepEqual([x.r.code, posts(x).length], ["bad_request", 0], JSON.stringify(body));
  }
  for (const status of ["active", "RESUMED", 1]) {
    const x = await call(D, { action: "campaign_update", campaignId: "c1", body: { status } }, reply);
    assert.deepEqual([x.r.code, posts(x).length], ["bad_request", 0], `status ${status} asks for the agreed total`);
  }
  assert.equal(posts(await call(D, { action: "campaign_update", campaignId: "c1", body: { status: "PAUSED" } }, reply)).length, 1, "stopping is free");
  // the live budget can't be read: nothing is sent
  const x = await call(D, { action: "campaign_update", campaignId: "c1", body: { budget: { amountMicros: "3000000" } }, expectedTotalMicros: 3_000_000 }, () => json({}, 403));
  assert.deepEqual([x.r.ok, posts(x).length], [false, 0]);
});
