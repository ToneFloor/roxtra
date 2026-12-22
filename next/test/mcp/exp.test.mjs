// Part B tools (roxtra_experience ... roxtra_ownership_transfer): every action's endpoint, method and key body fields,
// price guards, dryRun, and the node-side Open Cloud key actions. Fake fetch and a throwaway keys file; no network.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadOld } from "./old.mjs";

const dir = mkdtempSync(join(tmpdir(), "rx-exp-"));
after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
process.env.ROXTRA_KEYS = join(dir, "keys.json");
const scope = (scopeType) => ({ scopeType, targetParts: ["*"], allowAllOperations: true });
process.umask(0o077); // a keys file that others can read is refused
writeFileSync(process.env.ROXTRA_KEYS, JSON.stringify({ keys: [{ creatorType: "User", creatorId: 1, apikeySecret: "sek-123",
  cloudAuthInfo: { id: "k1", name: "test", scopes: ["asset", "universe-places", "universe.place.instance", "universe", "user.user-notification"].map(scope) } }] }));

const store = {};
globalThis.chrome = {
  cookies: { get: async () => ({ value: "fake-login" }) },
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => { Object.assign(store, o); } } },
};
const X = await loadOld({ more: 'export { run as handleExperienceRpc } from "./features/mcp/groups/exp/exp";' });
const { DEFS } = await import("../../src/features/mcp/helper/tools/experience.mjs");
const { KEY_ACTIONS } = await import("../../src/features/mcp/helper/oc/experience.mjs");

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
let n = 0;
const stage = () => {
  const bytes = Buffer.from(`png-${++n}`), fileId = n.toString(16).padStart(24, "0");
  X.stageChunk({ fileId, index: 0, count: 1, data: bytes.toString("base64") });
  return { fileId, name: `pic${n}.png`, mime: "image/png", size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
};

/** Fake Roblox: live values the guards read, and a record of every call. */
function roblox(over = {}) {
  const calls = [];
  const f = async (url, init = {}) => {
    const method = init.method ?? "GET";
    let body = init.body;
    if (typeof body === "string") body = JSON.parse(body);
    calls.push({ url, method, body });
    for (const [part, res] of Object.entries(over)) if (url.includes(part)) return res(method);
    if (method === "GET" && url.includes("/source-language/games/")) return json({ languageCode: "en" });
    if (url.endsWith("/game-update-notifications/v1/filter")) return json({ isFiltered: false, filteredGameUpdateText: "hi" });
    if (method === "GET" && /\/(game-passes|developer-products)\/\d+\/creator$/.test(url)) return json({ priceInformation: { defaultPriceInRobux: 99 } });
    if (method === "GET" && /experience-subscriptions\/EXP-1$/.test(url)) return json({ priceInRobux: 99, basePriceId: "tier-1" });
    if (method === "GET" && url.endsWith("/v1/universes/1/configuration")) return json({ privateServerPrice: 25, price: null });
    if (method === "GET" && url.endsWith("/v2/universes/1/permissions")) return json({ data: [{ action: "Play", subjectType: "User", subjectId: 5 }] });
    return json({});
  };
  f.calls = calls;
  f.writes = () => calls.filter((c) => c.method !== "GET");
  return f;
}
const run = (op, p, f = roblox()) => X.handleExperienceRpc(op, p, f).then((r) => ({ r, f }));

/** Asserts a call with this method and URL was sent, with these body fields (FormData fields as strings; "FILE" = a file part). */
function sent(f, method, url, body) {
  const c = f.calls.find((x) => x.method === method && x.url === url);
  assert.ok(c, `expected ${method} ${url}; sent ${f.calls.map((x) => `${x.method} ${x.url}`).join(" | ")}`);
  if (body === undefined) return;
  if (c.body instanceof FormData) {
    for (const [k, v] of Object.entries(body)) v === "FILE" ? assert.ok(c.body.get(k) instanceof Blob, `${k} is a file`) : assert.equal(c.body.get(k), v, k);
  } else if (body && typeof body === "object" && !Array.isArray(body)) {
    for (const [k, v] of Object.entries(body)) assert.deepEqual(c.body?.[k], v, k);
  } else assert.deepEqual(c.body, body);
}

const DV = "https://develop.roblox.com", AP = "https://apis.roblox.com", GI = "https://gameinternationalization.roblox.com/v1";
const GM = "https://games.roblox.com/v1", PB = "https://publish.roblox.com/v1", LT = "https://localizationtables.roblox.com/v1";
const EG = `${AP}/experience-guidelines-service/v1beta1`, SP = `${AP}/matchmaking-api/v1/matchmaking/universe/1/start-place`, TP = `${AP}/thumbnail-personalization-api/v1/universes/1`;
const GP = `${AP}/game-passes/v1/universes/1/game-passes`, DP = `${AP}/developer-products/v2/universes/1/developer-products`, SUB = `${AP}/experience-subscriptions/v1/experiences/1/experience-subscriptions`;
const PERM = `${DV}/v2/universes/1/permissions`, NOTE = `${AP}/notifications/v1/developer-configuration`, GUN = `${AP}/game-update-notifications/v1`, OT = `${AP}/ownership-transfer/v1`;
const u = { universeId: 1 }, grant = [{ action: "Edit", subjectType: "User", subjectId: 5 }], G = [{ Action: "Edit", SubjectType: "User", SubjectId: 5 }];

// [op, action, params, method, url, body fields]
const CASES = [
  ["exp.experience", "get", u, "GET", `${DV}/v1/universes/1`],
  ["exp.experience", "update", { ...u, settings: { name: "N", isFriendsOnly: true } }, "PATCH", `${DV}/v2/universes/1/configuration`, { name: "N", isFriendsOnly: true }],
  ["exp.experience", "update", { ...u, settings: { privateServerPrice: 50 }, expectedPrice: 25 }, "PATCH", `${DV}/v2/universes/1/configuration`, { privateServerPrice: 50 }],
  ["exp.experience", "place_update", { placeId: 2, settings: { maxPlayerCount: 10 } }, "PATCH", `${DV}/v2/places/2`, { maxPlayerCount: 10 }],
  ["exp.experience", "activate", u, "POST", `${DV}/v1/universes/1/activate`],
  ["exp.experience", "deactivate", u, "POST", `${DV}/v1/universes/1/deactivate`],
  ["exp.experience", "eligibility", {}, "GET", `${DV}/v1/universes/user-public-publish-eligibility`],
  ["exp.experience", "eligibility", u, "GET", `${DV}/v1/universes/1/activation-eligibility`],
  ["exp.experience", "playability", { universeIds: [1, 2] }, "GET", `${GM}/games/multiget-playability-status?universeIds=1%2C2`],
  ["exp.experience", "start_place_get", u, "GET", SP],
  ["exp.experience", "start_place_set", { ...u, placeId: 3 }, "POST", SP, { newPlayerPlaceId: 3 }],
  ["exp.experience", "start_place_set", { ...u, enabled: false }, "PATCH", SP, { enabled: false }],
  ["exp.experience", "start_place_clear", u, "DELETE", SP],
  ["exp.experience", "rating_submit", u, "POST", `${EG}/simplified-rating/submit`, { universeId: 1 }],
  ["exp.experience", "age_restriction", u, "GET", `${EG}/creator-controls-age-restriction/1`],
  ["exp.experience", "age_restriction_set", { ...u, minimumAge: 13 }, "POST", `${EG}/creator-controls-age-restriction/1`, { ageRestriction: { minimumAge: 13 } }],
  ["exp.experience", "geo_restriction", u, "GET", `${EG}/creator-controls-geo-restriction/1`],
  ["exp.experience", "geo_restriction_set", { ...u, restrictedCountries: ["DE"] }, "POST", `${EG}/creator-controls-geo-restriction/1`, { geoRestriction: { restrictedCountries: ["DE"] } }],
  ["exp.experience", "templates", {}, "GET", `${DV}/v1/gametemplates`],
  ["exp.experience", "create", { templatePlaceId: 5, groupId: 7 }, "POST", `${AP}/universes/v1/universes/create?groupId=7`, { templatePlaceId: 5 }],
  ["exp.experience", "add_place", { ...u, templatePlaceId: 5 }, "POST", `${AP}/universes/v1/user/universes/1/places`, { templatePlaceId: 5 }],

  ["exp.experience_media", "icon_get", u, "GET", `${GI}/game-icon/games/1`],
  ["exp.experience_media", "icon_set", { ...u, file: "STAGE" }, "POST", `${GI}/game-icon/games/1/language-codes/en`, { Files: "FILE" }],
  ["exp.experience_media", "thumbnails", u, "GET", `${GI}/game-thumbnails/games/1/images`],
  ["exp.experience_media", "thumbnail_upload", { ...u, file: "STAGE" }, "POST", `${PB}/games/1/thumbnail/image`, { Files: "FILE" }],
  ["exp.experience_media", "thumbnail_upload", { ...u, file: "STAGE", languageCode: "fr" }, "POST", `${GI}/game-thumbnails/games/1/language-codes/fr/image`, { Files: "FILE" }],
  ["exp.experience_media", "thumbnail_delete", { ...u, imageId: 9 }, "DELETE", `${GI}/game-thumbnails/games/1/language-codes/en/images/9`],
  ["exp.experience_media", "thumbnails_order", { ...u, imageIds: [3, 2] }, "POST", `${GI}/game-thumbnails/games/1/language-codes/en/images/order`, { mediaAssetIds: [3, 2] }],
  ["exp.experience_media", "home_list", u, "GET", `${TP}/thumbnails`],
  ["exp.experience_media", "home_upload", { ...u, file: "STAGE" }, "POST", `${TP}/thumbnails/uploads`, { files: "FILE" }],
  ["exp.experience_media", "home_status", { ...u, operationIds: ["a", "b"] }, "GET", `${TP}/thumbnails/uploads/status?operationIds=a%2Cb`],
  ["exp.experience_media", "home_personalization", { ...u, status: "Active" }, "GET", `${TP}/personalization?status=Active`],
  ["exp.experience_media", "home_personalize", { ...u, homepageThumbnailIds: ["x"] }, "POST", `${TP}/personalization/create`, { homepageThumbnailIds: ["x"] }],
  ["exp.experience_media", "home_personalize", { ...u, homepageThumbnailIds: ["x"], personalizationId: "p1" }, "POST", `${TP}/personalization/update`, { id: "p1" }],
  ["exp.experience_media", "home_delete", { ...u, homepageThumbnailIds: ["x", "y"] }, "DELETE", `${TP}/thumbnails?homepageThumbnailIds=x%2Cy`],

  ["exp.places", "revert", { placeId: 2, versionNumber: 4 }, "POST", `${DV}/v1/assets/2/revert-version?assetVersionNumber=4`],

  ["exp.game_store", "pass_get", u, "GET", `${GP}/creator`],
  ["exp.game_store", "pass_get", { ...u, gamePassId: 9 }, "GET", `${GP}/9/creator`],
  ["exp.game_store", "pass_create", { ...u, name: "VIP", price: 100, isForSale: true, file: "STAGE" }, "POST", GP, { name: "VIP", price: "100", isForSale: "true", imageFile: "FILE" }],
  ["exp.game_store", "pass_update", { ...u, gamePassId: 9, price: 149, expectedPrice: 99 }, "PATCH", `${GP}/9`, { price: "149" }],
  ["exp.game_store", "pass_update", { ...u, gamePassId: 9, isForSale: false }, "PATCH", `${GP}/9`, { isForSale: "false" }],
  ["exp.game_store", "pass_sales_limit", u, "GET", `${AP}/game-passes/v1/game-passes/universes/1/sales-limit`],
  ["exp.game_store", "pass_revoke", { gamePassId: 9 }, "POST", `${AP}/game-passes/v1/game-passes/9:revokeOwnership`],
  ["exp.game_store", "product_get", u, "GET", `${DP}/creator`],
  ["exp.game_store", "product_get", { ...u, productId: 8 }, "GET", `${DP}/8/creator`],
  ["exp.game_store", "product_create", { ...u, name: "Coins", price: 5 }, "POST", DP, { name: "Coins", price: "5" }],
  ["exp.game_store", "product_update", { ...u, productId: 8, price: 10, expectedPrice: 99 }, "PATCH", `${DP}/8`, { price: "10" }],
  ["exp.game_store", "gifting_get", u, "GET", `${AP}/developer-products/v1/universes/1/gifting-trading`],
  ["exp.game_store", "gifting_set", { ...u, enabled: true }, "POST", `${AP}/developer-products/v1/universes/1/gifting-trading`, { hasGiftingTrading: true }],
  ["exp.game_store", "subscriptions", u, "GET", SUB],
  ["exp.game_store", "subscription_get", { ...u, subscriptionId: "EXP-1" }, "GET", `${SUB}/EXP-1`],
  ["exp.game_store", "subscription_update", { ...u, subscriptionId: "EXP-1", priceInRobux: 200, expectedPrice: 99 }, "PATCH", `${SUB}/EXP-1`, { priceInRobux: 200 }],
  ["exp.game_store", "subscription_update", { ...u, subscriptionId: "EXP-1", basePriceId: "tier-2", expectedBasePriceId: "tier-1" }, "PATCH", `${SUB}/EXP-1`, { basePriceId: "tier-2" }],
  ["exp.game_store", "subscription_analytics", { ...u, query: { metric: "DeveloperSubscriptionSales", granularity: "Day" } }, "POST", `${SUB}/analytics`, { metric: "DeveloperSubscriptionSales" }],
  ["exp.game_store", "subscription_prices", u, "GET", `${SUB}/prices`],
  ["exp.game_store", "commerce", u, "GET", `${AP}/commerce/v1/experiences/1/commerce-products?limit=50`],
  ["exp.game_store", "commerce_status", { ...u, commerceProductId: 4, status: 2 }, "PUT", `${AP}/commerce/v1/experiences/1/commerce-products/4/status`, { newStatus: 2, commerceProductId: { id: 4 } }],
  ["exp.game_store", "shops", u, "GET", `${AP}/shops-api/v1/shops?scope.type=Universe&scope.scopeId=1`],
  ["exp.game_store", "affiliate_links", {}, "GET", `${AP}/affiliate-links/v1/links`],
  ["exp.game_store", "affiliate_links", { groupId: 7 }, "GET", `${AP}/affiliate-links/v1/groups/7/links`],
  ["exp.game_store", "affiliate_create", { ...u, campaignName: "c" }, "POST", `${AP}/affiliate-links/v1/links`, { universeId: 1, campaignName: "c" }],
  ["exp.game_store", "affiliate_update", { linkId: "L1", launchData: "x" }, "PUT", `${AP}/affiliate-links/v1/links`, { linkId: "L1", launchData: "x" }],

  ["exp.collaborators", "list", u, "GET", PERM],
  ["exp.collaborators", "grant", { ...u, permissions: grant }, "POST", PERM, G],
  ["exp.collaborators", "revoke", { ...u, permissions: grant }, "DELETE", PERM, G],
  ["exp.collaborators", "teamcreate_get", u, "GET", `${DV}/v1/universes/1/teamcreate`],
  ["exp.collaborators", "teamcreate_set", { ...u, enabled: true }, "PATCH", `${DV}/v1/universes/1/teamcreate`, { isEnabled: true }],
  ["exp.collaborators", "teamcreate_members", { placeId: 2 }, "GET", `${DV}/v1/places/2/teamcreate/active_session/members`],
  ["exp.collaborators", "teamcreate_remove", { ...u, userId: 5 }, "DELETE", `${DV}/v1/universes/1/teamcreate/memberships`, { userId: 5 }],
  ["exp.collaborators", "playtesters", u, "GET", `${DV}/v1/universes/1/configuration/playtesters`],
  ["exp.collaborators", "playtesters_check", { ...u, userIds: [5] }, "POST", `${DV}/v1/universes/1/configuration/playtesters/eligibility`, { playtesters: [5] }],
  ["exp.collaborators", "playtesters_add", { ...u, userIds: [5] }, "POST", `${DV}/v1/universes/1/configuration/playtesters`, { playtesters: [5] }],
  ["exp.collaborators", "playtesters_remove", { ...u, userIds: [5] }, "DELETE", `${DV}/v1/universes/1/configuration/playtesters`, { playtesters: [5] }],

  ["exp.localization", "languages", u, "GET", `${GI}/supported-languages/games/1`],
  ["exp.localization", "set_languages", { ...u, add: ["fr"], remove: ["pt-br"] }, "PATCH", `${GI}/supported-languages/games/1`,
    [{ languageCodeType: "Language", languageCode: "fr", delete: false }, { languageCodeType: "Locale", languageCode: "pt-br", delete: true }]],
  ["exp.localization", "source_language", u, "GET", `${GI}/source-language/games/1`],
  ["exp.localization", "source_language_set", { ...u, languageCode: "fr" }, "PATCH", `${GI}/source-language/games/1?languageCode=fr`],
  ["exp.localization", "name_description", u, "GET", `${GI}/name-description/games/1`],
  ["exp.localization", "name_description_set", { ...u, languageCode: "fr", name: "Jeu" }, "PATCH", `${GI}/name-description/games/1`, { data: [{ name: "Jeu", updateType: "Name", languageCode: "fr" }] }],
  ["exp.localization", "auto_status", u, "GET", `${GI}/supported-languages/games/1/automatic-translation-status`],
  ["exp.localization", "auto_set", { ...u, languageCode: "fr", enabled: true }, "PATCH", `${GI}/supported-languages/games/1/languages/fr/automatic-translation-status`, true],
  ["exp.localization", "table_get", { tableId: "abc-1" }, "GET", `${LT}/localization-table/tables/abc-1/entries`],
  ["exp.localization", "table_update", { tableId: "abc-1", entries: [{ identifier: { key: "k" } }] }, "PATCH", `${LT}/localization-table/tables/abc-1`, { entries: [{ identifier: { key: "k" } }] }],
  ["exp.localization", "localized_media", { kind: "badge", id: 3 }, "GET", `${GI}/badges/3/name-description`],

  ["exp.experience_comms", "templates", u, "GET", `${NOTE}/experience-notifications-list?UniverseId=1&Count=50`],
  ["exp.experience_comms", "template_create", { ...u, name: "n", content: "c" }, "POST", `${NOTE}/create-notification`, { name: "n", content: "c", universeId: 1 }],
  ["exp.experience_comms", "template_update", { templateId: "t1", name: "n", content: "c" }, "POST", `${NOTE}/update-notification`, { id: "t1", name: "n" }],
  ["exp.experience_comms", "template_archive", { templateId: "t1" }, "POST", `${NOTE}/archive-notification`, { id: "t1" }],
  ["exp.experience_comms", "update_history", u, "GET", `${GUN}/history/1`],
  ["exp.experience_comms", "update_filter", { text: "hi" }, "POST", `${GUN}/filter`, "hi"],
  ["exp.experience_comms", "update_publish", { ...u, text: "hi" }, "POST", `${GUN}/publish/1`, "hi"],
  ["exp.experience_comms", "events", u, "GET", `${AP}/virtual-events/v3/universes/1/game-events`],
  ["exp.experience_comms", "event_create", { ...u, event: { title: "T" } }, "POST", `${AP}/virtual-events/v3/universes/1/game-events`, { title: "T" }],
  ["exp.experience_comms", "event_update", { eventId: "e1", event: { title: "U" } }, "PATCH", `${AP}/virtual-events/v3/game-events/e1`, { title: "U" }],
  ["exp.experience_comms", "event_delete", { eventId: "e1" }, "DELETE", `${AP}/virtual-events/v3/game-events/e1`],

  ["exp.ownership_transfer", "eligibility", { groupId: 7 }, "GET", `${OT}/transfers/resource/group/7/eligibility`],
  ["exp.ownership_transfer", "groups", {}, "GET", `${OT}/users/permissibleGroups`],
  ["exp.ownership_transfer", "latest", u, "POST", `${OT}/transfers/resource`, { resource: { resourceType: "Universe", resourceId: 1 } }],
  ["exp.ownership_transfer", "cancel", { groupId: 7 }, "POST", `${OT}/transfers/cancel`, { resource: { resourceType: "Group", resourceId: 7 } }],
  ["exp.ownership_transfer", "reject", u, "POST", `${OT}/transfers/reject`, { resource: { resourceType: "Universe", resourceId: 1 } }],
  ["exp.ownership_transfer", "universe_eligibility", u, "GET", `${OT}/transfers/resource/universe/1/eligibility`],
  ["exp.ownership_transfer", "invalid_targets", u, "POST", `${OT}/transfers/invalidTargets`, { resource: { resourceType: "Universe", resourceId: 1 } }],
  ["exp.ownership_transfer", "start", { ...u, currentCreatorType: "User", currentCreatorId: 1, targetCreatorType: "Group", targetCreatorId: 7 }, "POST", `${OT}/transfers`,
    { currentCreator: { creatorType: "User", creatorId: 1 }, targetCreator: { creatorType: "Group", creatorId: 7 }, resource: { resourceType: "Universe", resourceId: 1 } }],
  ["exp.ownership_transfer", "accept", { groupId: 7 }, "POST", `${OT}/transfers/accept`, { resource: { resourceType: "Group", resourceId: 7 } }],
  ["exp.ownership_transfer", "acknowledge", u, "POST", `${OT}/transfers/acknowledge`, { resource: { resourceType: "Universe", resourceId: 1 } }],
];

test("every cookie action sends the right method, URL and body", async () => {
  for (const [op, action, params, method, url, body] of CASES) {
    const p = { action, ...params, ...(params.file ? { file: stage() } : {}) };
    const { r, f } = await run(op, p);
    assert.equal(r.ok, true, `${op} ${action}: ${JSON.stringify(r)}`);
    sent(f, method, url, body);
  }
});

test("commerce and templates pass a caller's limit, at most 100; universe_details is gone (403 for the owner too)", async () => {
  for (const [op, action, key] of [["exp.game_store", "commerce", "limit"], ["exp.experience_comms", "templates", "Count"]]) for (const [limit, want] of [[10, "10"], [100, "100"], [900, "100"]]) {
    const { f } = await run(op, { action, ...u, limit });
    assert.equal(new URL(f.calls.at(-1).url).searchParams.get(key), want, `${action} ${limit}`);
  }
  const gone = await run("exp.ownership_transfer", { action: "universe_details", ...u });
  assert.equal(gone.r.ok, false); assert.equal(gone.f.calls.length, 0);
});

test("every action of every tool is covered: by the cookie cases, a key test, or a named test below", () => {
  const covered = new Set(CASES.map((c) => `${c[0]}:${c[1]}`));
  for (const [tool, acts] of Object.entries(KEY_ACTIONS)) for (const a of Object.keys(acts)) covered.add(`${DEFS.find((d) => d.tool.name === tool).op}:${a}`);
  covered.add("exp.collaborators:change");
  for (const d of DEFS) for (const a of d.schema.properties.action.enum) assert.ok(covered.has(`${d.op}:${a}`), `${d.op} ${a} has no test`);
});

test("read actions are reads; writes are writes (log and cache)", () => {
  assert.equal(X.isWrite("exp.game_store", { action: "pass_get" }), false);
  assert.equal(X.isWrite("exp.game_store", { action: "pass_update" }), true);
  assert.equal(X.isWrite("exp.game_store", { action: "pass_update", dryRun: true }), false);
  assert.equal(X.isWrite("exp.collaborators", { action: "playtesters_check" }), false);
});

test("get adds the configuration; localized_media adds badge icons", async () => {
  let { f } = await run("exp.experience", { action: "get", ...u });
  sent(f, "GET", `${DV}/v1/universes/1/configuration`);
  ({ f } = await run("exp.localization", { action: "localized_media", kind: "badge", id: 3 }));
  sent(f, "GET", `${GI}/badges/3/icons`);
});

test("money: a price that differs from the live one refuses and sends nothing", async () => {
  const refuse = async (op, p, code = "price_changed") => {
    const { r, f } = await run(op, p);
    assert.equal(r.code, code, `${op} ${p.action}: ${JSON.stringify(r)}`);
    assert.equal(f.writes().length, 0, `${op} ${p.action} sent a write`);
  };
  await refuse("exp.game_store", { action: "pass_update", ...u, gamePassId: 9, price: 149, expectedPrice: 50 });
  await refuse("exp.game_store", { action: "pass_update", ...u, gamePassId: 9, price: 149, expectedPrice: 120 }, "price_changed"); // a higher quote is stale too
  await refuse("exp.game_store", { action: "pass_update", ...u, gamePassId: 9, price: 149 }, "bad_request"); // no expectedPrice
  await refuse("exp.game_store", { action: "product_update", ...u, productId: 8, price: 10, expectedPrice: 98 });
  await refuse("exp.game_store", { action: "subscription_update", ...u, subscriptionId: "EXP-1", priceInRobux: 200, expectedPrice: 100 });
  await refuse("exp.game_store", { action: "subscription_update", ...u, subscriptionId: "EXP-1", basePriceId: "tier-2", expectedBasePriceId: "tier-9" });
  await refuse("exp.experience", { action: "update", ...u, settings: { privateServerPrice: 50 }, expectedPrice: 30 });
  await refuse("exp.experience", { action: "update", ...u, settings: { price: 100 }, expectedPrice: 5 }); // live null reads as 0
  await refuse("exp.experience", { action: "update", ...u, settings: { price: 100, privateServerPrice: 5 }, expectedPrice: 0 }, "bad_request");
  // Roblox's floor: 1 Robux
  await refuse("exp.game_store", { action: "product_create", ...u, name: "Free", price: 0 }, "price_floor");
  await refuse("exp.game_store", { action: "pass_update", ...u, gamePassId: 9, price: 0, expectedPrice: 99 }, "price_floor");
});

test("dryRun: one write per tool returns the request and sends nothing", async () => {
  const dry = async (op, p, check) => {
    const { r, f } = await run(op, { ...p, dryRun: true });
    assert.equal(r.ok, true, `${op} ${p.action}: ${JSON.stringify(r)}`);
    assert.equal(r.data.dryRun, true);
    assert.equal(f.writes().filter((c) => !c.url.endsWith("/filter")).length, 0, `${op} ${p.action} sent a write`);
    check?.(r.data);
  };
  await dry("exp.experience", { action: "update", ...u, settings: { privateServerPrice: 50 }, expectedPrice: 25 }, (d) => {
    assert.equal(d.method, "PATCH"); assert.deepEqual(d.quote, { field: "privateServerPrice", newPrice: 50, livePrice: 25, expectedPrice: 25 });
  });
  await dry("exp.experience_media", { action: "thumbnail_delete", ...u, imageId: 9 }, (d) => assert.equal(d.url, `${GI}/game-thumbnails/games/1/language-codes/en/images/9`));
  await dry("exp.places", { action: "revert", placeId: 2, versionNumber: 4 });
  await dry("exp.game_store", { action: "pass_update", ...u, gamePassId: 9, price: 149, expectedPrice: 99, file: stage(), twoStepCode: "123456" }, (d) => {
    assert.equal(d.form.price, 149); assert.match(d.form.imageFile.file, /^pic\d+\.png$/); assert.equal(d.quote.livePrice, 99);
    assert.ok(!JSON.stringify(d).includes("123456"), "the 2-step code is never echoed");
  });
  await dry("exp.collaborators", { action: "change", ...u, permissions: grant }, (d) => {
    assert.deepEqual(d.add.body, G); assert.deepEqual(d.remove.body, [{ Action: "Play", SubjectType: "User", SubjectId: 5 }]);
  });
  await dry("exp.localization", { action: "set_languages", ...u, add: ["fr"] });
  await dry("exp.experience_comms", { action: "update_publish", ...u, text: "hi" }, (d) => assert.equal(d.url, `${GUN}/publish/1`));
  await dry("exp.ownership_transfer", { action: "start", ...u, currentCreatorType: "User", currentCreatorId: 1, targetCreatorType: "User", targetCreatorId: 2, twoStepCode: "654321" }, (d) => {
    assert.deepEqual(d.body, { currentCreator: { creatorType: "User", creatorId: 1 }, targetCreator: { creatorType: "User", creatorId: 2 }, resource: { resourceType: "Universe", resourceId: 1 } });
    assert.ok(!JSON.stringify(d).includes("654321"));
  });
});

test("collaborators change: adds missing grants, removes the subject's others, re-reads", async () => {
  const { r, f } = await run("exp.collaborators", { action: "change", ...u, permissions: grant });
  assert.equal(r.ok, true, JSON.stringify(r));
  sent(f, "POST", PERM, G);
  sent(f, "DELETE", PERM, [{ Action: "Play", SubjectType: "User", SubjectId: 5 }]);
  assert.equal(f.calls.at(-1).method, "GET", "re-reads after the change");
  assert.equal(r.data.mismatch, true, "the fake still lists the old grant, so the re-read reports it");
});

test("revoke names grants that remain after the re-read", async () => {
  const { r } = await run("exp.collaborators", { action: "revoke", ...u, permissions: [{ action: "Play", subjectType: "User", subjectId: 5 }] });
  assert.deepEqual(r.data.stillGranted, ["Play:User:5"]);
});

test("update_publish refuses text Roblox would filter; bad input never reaches Roblox", async () => {
  let { r, f } = await run("exp.experience_comms", { action: "update_publish", ...u, text: "bad" }, roblox({ "/filter": () => json({ isFiltered: true }) }));
  assert.equal(r.code, "filtered");
  assert.ok(!f.calls.some((c) => c.url.includes("/publish/")));
  for (const [op, p] of [["exp.experience", { action: "update", ...u, settings: { secretField: 1 } }], ["exp.experience_comms", { action: "event_delete", eventId: "../x" }],
    ["exp.localization", { action: "auto_set", ...u, languageCode: "fr/../x", enabled: true }], ["exp.experience", { action: "nope" }], ["exp.places", { action: "publish", placeId: 2 }],
    ["exp.ownership_transfer", { action: "start", ...u, currentCreatorType: "Robot", currentCreatorId: 1, targetCreatorType: "Group", targetCreatorId: 7 }],
    ["exp.ownership_transfer", { action: "cancel", ...u, groupId: 7 }]]) {
    ({ r, f } = await run(op, p));
    assert.equal(r.code, "bad_request", JSON.stringify([op, p, r]));
    assert.equal(f.calls.length, 0);
  }
});

test("a Roblox 2-step challenge comes back as code challenge", async () => {
  const meta = Buffer.from(JSON.stringify({ userId: "5", challengeId: "in", actionType: "Generic" })).toString("base64");
  const { r } = await run("exp.collaborators", { action: "grant", ...u, permissions: grant },
    roblox({ "/permissions": () => new Response("{}", { status: 403, headers: { "rblx-challenge-id": "c1", "rblx-challenge-type": "twostepverification", "rblx-challenge-metadata": meta } }) }));
  assert.equal(r.code, "challenge");
});

// ── Node side: Open Cloud key actions ──
function oc() {
  const calls = [];
  const f = async (url, init) => { calls.push({ url, ...init }); return json({ versionNumber: 7, path: "operations/1" }); };
  f.calls = calls;
  return f;
}
const ctx = (f, places = [{ placeId: 456 }]) => ({ fetch: f, bridge: async (op, p) => { ctx.last = [op, p]; return { places }; } });
const rbxl = (() => { const p = join(dir, "main.rbxl"); writeFileSync(p, Buffer.from("<roblox!binary")); return p; })();
const K = KEY_ACTIONS;

test("publish: checks the place is in the universe, sends the file bytes with the key, Saved by default", async () => {
  const f = oc();
  const r = await K.roxtra_places.publish({ action: "publish", universeId: 123, placeId: 456, file: rbxl }, ctx(f), f);
  assert.deepEqual(ctx.last, ["dev.places", { universeId: 123, all: true }]);
  assert.equal(f.calls[0].url, "https://apis.roblox.com/universes/v1/123/places/456/versions?versionType=Saved");
  assert.equal(f.calls[0].method, "POST");
  assert.equal(f.calls[0].headers["x-api-key"], "sek-123");
  assert.equal(f.calls[0].headers["content-type"], "application/octet-stream");
  assert.equal(Buffer.from(f.calls[0].body).toString(), "<roblox!binary");
  assert.equal(r.versionNumber, 7);
  assert.ok(!JSON.stringify(r).includes("sek-123"));
});

test("publish refuses a place outside the universe, a wrong file type, and dryRun sends nothing", async () => {
  const f = oc();
  await assert.rejects(K.roxtra_places.publish({ universeId: 123, placeId: 9, file: rbxl }, ctx(f), f), (e) => e.code === "bad_request" && /not in universe/.test(e.message));
  const txt = join(dir, "x.txt"); writeFileSync(txt, "x");
  await assert.rejects(K.roxtra_places.publish({ universeId: 123, placeId: 456, file: txt }, ctx(f), f), (e) => e.code === "bad_file");
  const d = await K.roxtra_places.publish({ universeId: 123, placeId: 456, file: rbxl, versionType: "Published", dryRun: true }, ctx(f), f);
  assert.equal(d.url, "https://apis.roblox.com/universes/v1/123/places/456/versions?versionType=Published");
  assert.equal(f.calls.length, 0);
});

test("rollback, instances, translate_text and notify_user hit the documented endpoints", async () => {
  const f = oc(), c = ctx(f, [{ placeId: 2 }]), base = "https://apis.roblox.com/cloud/v2/universes/1/places/2/instances";
  await K.roxtra_places.rollback({ universeId: 1, placeId: 2, versionNumber: 3 }, c, f);
  assert.equal(f.calls.at(-1).url, "https://apis.roblox.com/assets/v1/assets/2/versions:rollback");
  assert.deepEqual(JSON.parse(f.calls.at(-1).body), { assetVersion: "assets/2/versions/3" });
  await K.roxtra_places.instance_get({ universeId: 1, placeId: 2 }, c, f);
  assert.equal(f.calls.at(-1).url, `${base}/root`);
  await K.roxtra_places.instance_children({ universeId: 1, placeId: 2, instanceId: "ab-12", limit: 5 }, c, f);
  assert.equal(f.calls.at(-1).url, `${base}/ab-12:listChildren?maxPageSize=5`);
  await K.roxtra_places.instance_update({ universeId: 1, placeId: 2, instanceId: "ab-12", instance: { Details: { Script: { Source: "print(1)" } } }, updateMask: "engineInstance.Details.Script.Source" }, c, f);
  assert.equal(f.calls.at(-1).method, "PATCH");
  assert.equal(f.calls.at(-1).url, `${base}/ab-12?updateMask=engineInstance.Details.Script.Source`);
  assert.deepEqual(JSON.parse(f.calls.at(-1).body).engineInstance.Details.Script.Source, "print(1)");
  await K.roxtra_places.instance_operation({ universeId: 1, placeId: 2, operationId: "op-1" }, c, f);
  assert.equal(f.calls.at(-1).url, `${base}/root/operations/op-1`);
  await K.roxtra_localization.translate_text({ universeId: 1, text: "Hello", targetLanguageCodes: ["fr"] }, c, f);
  assert.equal(f.calls.at(-1).url, "https://apis.roblox.com/cloud/v2/universes/1:translateText");
  assert.deepEqual(JSON.parse(f.calls.at(-1).body), { text: "Hello", targetLanguageCodes: ["fr"] });
  await K.roxtra_experience_comms.notify_user({ universeId: 1, userId: 5, messageId: "m-1", parameters: { egg: { stringValue: "royal" } } }, c, f);
  assert.equal(f.calls.at(-1).url, "https://apis.roblox.com/cloud/v2/users/5/notifications");
  const nb = JSON.parse(f.calls.at(-1).body);
  assert.deepEqual([nb.source.universe, nb.payload.type, nb.payload.messageId, nb.payload.parameters.egg.stringValue], ["universes/1", "MOMENT", "m-1", "royal"]);
  const n0 = f.calls.length;
  for (const a of [K.roxtra_places.rollback({ universeId: 1, placeId: 2, versionNumber: 3, dryRun: true }, c, f),
    K.roxtra_places.instance_update({ universeId: 1, placeId: 2, instance: {}, updateMask: "engineInstance", dryRun: true }, c, f),
    K.roxtra_experience_comms.notify_user({ universeId: 1, userId: 5, messageId: "m-1", dryRun: true }, c, f)]) assert.equal((await a).dryRun, true);
  assert.equal(f.calls.length, n0, "dryRun sends nothing");
});

test("mixed tools: key actions run in node, cookie actions go to the worker op", async () => {
  const places = DEFS.find((d) => d.tool.name === "roxtra_places"), seen = [];
  await places.run({ action: "revert", placeId: 2, versionNumber: 4 }, { bridge: async (op, p) => { seen.push([op, p.action]); return {}; } });
  assert.deepEqual(seen, [["exp.places", "revert"]]);
  const f = oc();
  await places.run({ action: "instance_get", universeId: 1, placeId: 2 }, { fetch: f, bridge: async () => assert.fail("key action went to the worker") });
  assert.equal(f.calls.length, 1);
});

// ── Review findings of PR #23 ──
test("a missing or unreadable live price refuses (price_unknown); an explicit 'no price' still reads as 0", async () => {
  const store = (p) => ["exp.game_store", p], pass = { action: "pass_update", ...u, gamePassId: 9, price: 15, expectedPrice: 0 };
  const prod = { action: "product_update", ...u, productId: 8, price: 15, expectedPrice: 0 }, sub = { ...u, action: "subscription_update", subscriptionId: "EXP-1" };
  const price = { ...u, action: "update", settings: { price: 15 }, expectedPrice: 0 }, ps = { ...price, settings: { privateServerPrice: 15 } };
  const creator = (d) => ({ "/creator": () => json(d) }), conf = (d) => ({ "/v1/universes/1/configuration": () => json(d) }), subs = (d) => ({ "/EXP-1": (m) => json(m === "GET" ? d : {}) });
  for (const [[op, p], over] of [
    [store(pass), creator({})], [store(pass), creator({ priceInformation: {} })], [store(pass), creator({ priceInformation: null, isForSale: true })], [store(pass), creator("<html>")],
    [store(prod), creator({})], [store(prod), creator({ priceInformation: { defaultPriceInRobux: "0" } })],
    [["exp.experience", price], conf({})], [["exp.experience", price], conf({ price: null, isForSale: true })], [["exp.experience", ps], conf({})],
    [store({ ...sub, priceInRobux: 15, expectedPrice: 0 }), subs({})],
    [store({ ...sub, basePriceId: "t2", expectedBasePriceId: "t1" }), subs({})], [store({ ...sub, basePriceId: "t2", expectedBasePriceId: "undefined" }), subs({})],
  ]) {
    const { r, f } = await run(op, p, roblox(over));
    assert.equal(r.code, "price_unknown", JSON.stringify([p, r]));
    assert.equal(f.writes().length, 0, `${p.action} sent a write`);
  }
  // A tier change needs both tier ids, also when the live tier is unreadable.
  for (const over of [{}, subs({})]) {
    const { r, f } = await run(...store({ ...sub, basePriceId: "t2" }), roblox(over));
    assert.equal(r.code, "bad_request"); assert.match(r.error, /expectedBasePriceId/); assert.equal(f.writes().length, 0);
  }
  // Stated "no price": null, or off sale.
  for (const [[op, p], over] of [[store(pass), creator({ priceInformation: null, isForSale: false })], [store(pass), creator({ isForSale: false })], [["exp.experience", price], conf({ price: null })], [["exp.experience", ps], conf({ privateServerPrice: null })]]) {
    const { r } = await run(op, p, roblox(over));
    assert.equal(r.ok, true, JSON.stringify([p, r]));
  }
});

test("dryRun shows the live price without an expectedPrice; a wrong expectedPrice still refuses", async () => {
  for (const [op, p, live] of [["exp.game_store", { action: "pass_update", ...u, gamePassId: 9, price: 149 }, 99], ["exp.game_store", { action: "product_update", ...u, productId: 8, price: 10 }, 99],
    ["exp.game_store", { action: "subscription_update", ...u, subscriptionId: "EXP-1", priceInRobux: 200 }, 99], ["exp.experience", { action: "update", ...u, settings: { privateServerPrice: 50 } }, 25]]) {
    const { r, f } = await run(op, { ...p, dryRun: true });
    assert.equal(r.data?.quote?.livePrice, live, JSON.stringify(r)); assert.equal(f.writes().length, 0);
    assert.equal((await run(op, { ...p, dryRun: true, expectedPrice: 1 })).r.code, "price_changed");
  }
  const t = await run("exp.game_store", { action: "subscription_update", ...u, subscriptionId: "EXP-1", basePriceId: "tier-2", dryRun: true });
  assert.equal(t.r.data?.quote?.liveBasePriceId, "tier-1", JSON.stringify(t.r));
});

test("a failed lookup or guard never leaves the staged file behind (4 slots)", async () => {
  const deny = { "/source-language/": () => json({}, 403) };
  for (let i = 0; i < 5; i++) {
    const file = stage();
    assert.equal((await run("exp.experience_media", { action: "icon_set", ...u, file }, roblox(deny))).r.ok, false);
    // The same file again: gone, so its slot is free.
    assert.equal((await run("exp.experience_media", { action: "icon_set", ...u, languageCode: "en", file })).r.code, "bad_file", `icon_set ${i}`);
  }
  for (const [op, p] of [["exp.game_store", { action: "pass_create", ...u, name: "VIP", price: 0 }], ["exp.game_store", { action: "pass_create", name: "VIP" }], ["exp.game_store", { action: "pass_update", ...u, file: 1 }],
    ["exp.game_store", { action: "product_create", ...u, name: "Coins" }], ["exp.game_store", { action: "pass_create", ...u }], ["exp.experience_media", { action: "thumbnail_upload", ...u, languageCode: "x/y" }], ["exp.experience_media", { action: "home_upload" }]]) {
    const file = stage();
    assert.equal((await run(op, { ...p, file })).r.ok, false, p.action);
    assert.equal((await run("exp.experience_media", { action: "icon_set", ...u, languageCode: "en", file })).r.code, "bad_file", p.action);
  }
});

test("ids in a URL path: anything that could change the path is refused before a request", async () => {
  for (const v of ["../x", "..", ".", "a/b", "1?x=1", "a#b", "a.b", "a:b", "", "x".repeat(101)]) for (const [op, p, k] of [
    ["exp.experience_comms", { action: "event_update", event: { title: "T" } }, "eventId"], ["exp.experience_comms", { action: "event_delete" }, "eventId"],
    ["exp.localization", { action: "table_get" }, "tableId"], ["exp.localization", { action: "table_update", entries: [{}] }, "tableId"],
    ["exp.game_store", { action: "subscription_get", ...u }, "subscriptionId"], ["exp.game_store", { action: "subscription_update", ...u, description: "d" }, "subscriptionId"]]) {
    const { r, f } = await run(op, { ...p, [k]: v, dryRun: true });
    assert.equal(r.code, "bad_request", JSON.stringify([p.action, v, r])); assert.equal(f.calls.length, 0);
  }
  const f = oc();
  for (const v of ["../x", "..", "a/b", "1?x=1"]) {
    await assert.rejects(K.roxtra_places.instance_get({ universeId: 1, placeId: 2, instanceId: v }, ctx(f), f), (e) => e.code === "bad_request");
    await assert.rejects(K.roxtra_places.instance_operation({ universeId: 1, placeId: 2, operationId: v }, ctx(f), f), (e) => e.code === "bad_request");
    await assert.rejects(K.roxtra_places.rollback({ universeId: 1, placeId: v, versionNumber: 1 }, ctx(f), f), (e) => e.code === "bad_request");
  }
  assert.equal(f.calls.length, 0);
});

test("conflicting targets refuse", async () => {
  for (const [op, p] of [["exp.experience", { action: "playability", ...u, universeIds: [2] }], ["exp.experience", { action: "start_place_set", ...u, placeId: 3, enabled: false }],
    ["exp.game_store", { action: "shops", ...u, groupId: 7 }], ["exp.ownership_transfer", { action: "start", ...u, groupId: 7, currentCreatorType: "User", currentCreatorId: 1, targetCreatorType: "User", targetCreatorId: 2 }]]) {
    const { r, f } = await run(op, p);
    assert.equal(r.code, "bad_request", JSON.stringify([p.action, r])); assert.equal(f.calls.length, 0);
  }
  // revert and place_update: a named universe must hold the place.
  for (const p of [{ action: "revert", placeId: 2, versionNumber: 4, op: "exp.places" }, { action: "place_update", placeId: 2, settings: { name: "N" }, op: "exp.experience" }]) {
    for (const answer of [{ universeId: 5 }, {}]) {
      const { r, f } = await run(p.op, { ...p, ...u }, roblox({ "/places/2/universe": () => json(answer) }));
      assert.equal(r.code, "target_mismatch", JSON.stringify(r)); assert.equal(f.writes().length, 0);
    }
    assert.equal((await run(p.op, { ...p, ...u }, roblox({ "/places/2/universe": () => json({ universeId: 1 }) }))).r.ok, true);
  }
});

test("rollback: checks the place is in the universe (also for dryRun) and uses an asset:write key", async () => {
  const f = oc();
  for (const dryRun of [undefined, true])
    await assert.rejects(K.roxtra_places.rollback({ universeId: 1, placeId: 999, versionNumber: 3, dryRun }, ctx(f), f), (e) => e.code === "bad_request" && /not in universe 1/.test(e.message));
  assert.equal(f.calls.length, 0, "nothing was posted to asset 999");
  // Only a key with asset:write fits, and a 403 names that scope.
  const keys = process.env.ROXTRA_KEYS, saved = readFileSync(keys, "utf8");
  const only = (...scopes) => writeFileSync(keys, JSON.stringify({ keys: [{ creatorType: "User", creatorId: 1, apikeySecret: "s", cloudAuthInfo: { id: "k2", scopes: scopes.map(scope) } }] }));
  try {
    const go = (g) => K.roxtra_places.rollback({ universeId: 1, placeId: 456, versionNumber: 3 }, ctx(g), g);
    only("universe-places");
    await assert.rejects(go(f), (e) => e.code === "no_key" && /asset:write/.test(e.message));
    only("asset");
    assert.ok(await go(f));
    await assert.rejects(go(async () => json({}, 403)), (e) => e.code === "missing_scope" && /"scopeType":"asset"/.test(e.message));
  } finally { writeFileSync(keys, saved); }
});

test("place membership: follows nextCursor to the end; a lookup that fails or cannot finish is lookup_failed, not 'not in this universe'", async () => {
  const f = oc(), pages = { undefined: { places: [{ placeId: 1 }], nextCursor: "c2" }, c2: { places: [{ placeId: 777 }] } };
  const seen = [], paged = { bridge: async (_op, p) => { seen.push(p.cursor); return pages[p.cursor]; } };
  const pub = (placeId, c) => K.roxtra_places.publish({ universeId: 1, placeId, file: rbxl, dryRun: true }, c, f);
  assert.equal((await pub(777, paged)).dryRun, true);
  assert.deepEqual(seen, [undefined, "c2"]);
  await assert.rejects(pub(888, paged), (e) => e.code === "bad_request" && /not in universe/.test(e.message));
  const failed = (bridge) => Promise.all([pub(888, { bridge }), K.roxtra_places.rollback({ universeId: 1, placeId: 888, versionNumber: 1 }, { bridge }, f)]
    .map((x) => assert.rejects(x, (e) => e.code === "lookup_failed" && !/is not in universe/.test(e.message))));
  await failed(async () => { throw Object.assign(new Error("Roblox answered 500."), { code: "http_error" }); });
  await failed(async () => ({}));
  await failed(async () => ({ places: [{ placeId: 1 }], nextCursor: "same" }));
  assert.equal(f.calls.length, 0);
});

// ── new in the rewrite ──
// Break: skip rows that cannot be read, or read a missing list as an empty one.
test("collaborators change: an access list that cannot be read whole changes nothing", async () => {
  for (const data of [{}, { data: "x" }, { data: [{ action: "Play", subjectType: "User" }] }]) {
    const { r, f } = await run("exp.collaborators", { action: "change", ...u, permissions: grant }, roblox({ "/v2/universes/1/permissions": () => json(data) }));
    assert.equal(r.code, "bad_response", JSON.stringify(r)); assert.ok(f.calls.every((c) => c.method === "GET"));
  }
});
// Break: let the second look decide.
test("grant: Roblox accepted it, only the look afterwards failed: done, with a note", async () => {
  const { r } = await run("exp.collaborators", { action: "grant", ...u, permissions: grant }, roblox({ "/v2/universes/1/permissions": (m) => m === "GET" ? json({}, 500) : json({}) }));
  assert.equal(r.ok, true, JSON.stringify(r)); assert.match(r.data.note, /could not be read again/);
});

// Break: send the text although dryRun was asked (0.8.0).
test("translate_text with dryRun shows its request and sends nothing", async () => {
  const r = await KEY_ACTIONS.roxtra_localization.translate_text({ universeId: 1, text: "Hello", targetLanguageCodes: ["fr"], dryRun: true }, {}, () => assert.fail("sent"));
  assert.equal(r.dryRun, true); assert.match(JSON.stringify(r), /1:translateText/);
});
