// Part C worker side (src/background/mcpOps.ts): cookie actions of roxtra_servers, roxtra_configs, roxtra_analytics, roxtra_webhooks
// and roxtra_ads. Each action's method, URL and body, dryRun, param checks, redaction and the ad spend guards. Fake fetch; no network.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as esbuild from "esbuild";

const store = {};
globalThis.chrome = {
  cookies: { get: async () => ({ value: "fake-login" }) },
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => { Object.assign(store, o); } } },
};
const load = async (entry) => {
  const b = await esbuild.build({ entryPoints: [entry], bundle: true, format: "esm", write: false });
  return import("data:text/javascript;base64," + Buffer.from(b.outputFiles[0].text).toString("base64"));
};
const O = await load("src/background/mcpOps.ts");
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const AP = "https://apis.roblox.com";

async function call(op, p, reply = () => undefined) {
  const sent = [];
  const f = async (url, init) => { sent.push({ url, method: init.method, body: typeof init.body === "string" ? JSON.parse(init.body) : undefined }); return reply(url, init.method) ?? json({ ok: 1 }); };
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
  await one(A, { action: "reviews", ...u, limit: 10 }, "GET", `${PGR}/assets/1/reviews?limit=10`);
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
  await one(D, { action: "sponsor_create", body: sp, expectedPrice: 30 }, "POST", "https://adconfiguration.roblox.com/v2/sponsored-campaigns/create", sp);
});
