// Part B, experiences and developer (roxtra_experience, roxtra_experience_media, roxtra_places, roxtra_game_store, roxtra_collaborators, roxtra_localization, roxtra_experience_comms, roxtra_ownership_transfer).
// Ops "exp.<tool name without roxtra_>", each with an `action` argument. Cookie actions run here; Open Cloud key actions
// (place publish, rollback, instances, translate_text, notify_user) run in the MCP helper (scripts/oc/experience.mjs).
// Each action resolves to one Roblox request (Req), which the shared runner sends, or previews when dryRun:true.
import { readActions } from "./mcpLog";
import { bad, challengeOf, floorGuard, httpError, isObj, onlyOne, pathId, posInt, priceGuard, rbxMultipart, rbxRequest, requestError, takeFile, type Failure, type RpcResult } from "./mcpRoblox";

type Obj = Record<string, unknown>;
type F = typeof fetch;
const DV = "https://develop.roblox.com", AP = "https://apis.roblox.com", GM = "https://games.roblox.com/v1";
const GI = "https://gameinternationalization.roblox.com/v1", PB = "https://publish.roblox.com/v1", LT = "https://localizationtables.roblox.com/v1";

/** One Roblox call. form = multipart fields. quote = live values a guard read (shown by dryRun). after = shapes or extends the answer. */
type Req = { method: string; url: string; body?: unknown; form?: Obj; quote?: Obj; after?: (data: unknown, f: F) => Promise<RpcResult> };
type Act = (p: Obj, f: F) => Promise<Req | RpcResult> | Req | RpcResult;

class Bad extends Error {}
const fail = (m: string): never => { throw new Bad(m); };
const id = (p: Obj, k: string) => posInt(p[k]) ?? fail(`${k} must be a positive integer.`);
const text = (p: Obj, k: string, max = 4000) => typeof p[k] === "string" && (p[k] as string).length <= max ? p[k] as string : fail(`${k} must be a string of at most ${max} characters.`);
const refuse = (failure: Failure): never => { throw Object.assign(new Error(failure.code), { failure }); };
/** Refuses conflicting targets. */
const single = (p: Obj, ...keys: string[]) => { const x = onlyOne(p, ...keys); if (x) refuse(x); };
/** A string id that goes into a URL path (event, table and subscription ids). */
const pid = (p: Obj, k: string) => pathId(p[k]) ?? fail(`${k} must be an id (letters, digits, _ and -).`);
/** A string id sent in a body (template, link and personalization ids). */
const sid = (p: Obj, k: string) => typeof p[k] === "string" && /^[\w.:-]{1,200}$/.test(p[k] as string) ? p[k] as string : fail(`${k} must be an id (letters, digits, _ . : -).`);
const LANG = /^[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/;
const langOf = (v: unknown, k = "languageCode") => typeof v === "string" && LANG.test(v) ? v : fail(`${k} must be a language code such as "en" or "pt-br".`);
const idList = (p: Obj, k: string, max = 100) => Array.isArray(p[k]) && (p[k] as unknown[]).length && (p[k] as unknown[]).length <= max && (p[k] as unknown[]).every((x) => posInt(x))
  ? (p[k] as number[]) : fail(`${k} must be a list of 1-${max} positive integers.`);
const bool = (p: Obj, k: string) => typeof p[k] === "boolean" ? p[k] as boolean : fail(`${k} must be true or false.`);
/** Copies the given keys of p that are set. */
const pick = (p: Obj, keys: string[]) => Object.fromEntries(keys.filter((k) => p[k] !== undefined).map((k) => [k, p[k]]));
/** A settings object limited to the fields Roblox's endpoint documents. */
const settingsOf = (p: Obj, allowed: string[], k = "settings") => {
  const s = p[k];
  if (!isObj(s) || !Object.keys(s).length) return fail(`${k} must be a non-empty object.`);
  const extra = Object.keys(s).filter((x) => !allowed.includes(x));
  return extra.length ? fail(`${k} cannot set ${extra.join(", ")}. Allowed: ${allowed.join(", ")}.`) : s;
};
const q = (url: string, query: Obj) => {
  const u = new URL(url);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
  return u.toString();
};
const page = (p: Obj, max = 100) => ({ limit: posInt(p.limit) ? Math.min(p.limit as number, max) : undefined, cursor: typeof p.cursor === "string" ? p.cursor : undefined });
const get = (url: string, after?: Req["after"]): Req => ({ method: "GET", url, after });
const ok = (data: unknown): RpcResult => ({ ok: true, data });
async function read(url: string, f: F): Promise<Obj> {
  const r = await rbxRequest(url, {}, f);
  if (!r.ok) refuse(challengeOf(r) ?? httpError(r));
  return isObj(r.data) ? r.data : { data: r.data };
}
/** The live price in o[k]. "No price" (an explicit null, or the item is off sale) reads as 0; a missing field stays undefined, which every guard refuses. */
const livePrice = (o: Obj, k: string, onSale?: unknown) => (o[k] === null && onSale !== true) || (o[k] === undefined && onSale === false) ? 0 : o[k];
function guard(live: unknown, p: Obj, what: string): Obj {
  const g = priceGuard(live, p.expectedPrice, what, p.dryRun);
  if (g) refuse(g);
  return { livePrice: live, expectedPrice: p.expectedPrice };
}
const floor = (price: number, min: number) => { const g = floorGuard(price, min); if (g) refuse(g); };
const priceArg = (p: Obj, k = "price") => Number.isSafeInteger(p[k]) && (p[k] as number) >= 0 ? p[k] as number : fail(`${k} must be a whole number of Robux.`);
/** The game's source language, the default for per-language media endpoints. */
async function sourceLang(p: Obj, u: number, f: F) {
  if (p.languageCode !== undefined) return langOf(p.languageCode);
  const d = await read(`${GI}/source-language/games/${u}`, f);
  return langOf(d.languageCode, "the game's source language");
}
/** The upload, which handleExperienceRpc already took out of staging. */
const file = (p: Obj) => Array.isArray(p.file) ? p.file as [Blob, string] : fail("file must be a local file path.");
/** When the caller names a universe next to the place, the place must belong to it. */
async function placeIn(p: Obj, f: F): Promise<number> {
  const placeId = id(p, "placeId");
  if (p.universeId === undefined) return placeId;
  const u = id(p, "universeId"), live = posInt((await read(`${AP}/universes/v1/places/${placeId}/universe`, f)).universeId);
  if (live !== u) refuse({ ok: false, code: "target_mismatch", error: `Place ${placeId} is in universe ${live ?? "(unreadable)"}, not ${u}. Nothing was changed.` });
  return placeId;
}

// ── roxtra_experience ─────────────────────────────────────────────────────
// develop v2 UniverseSettingsRequestV2 fields. shortcut: fiat paid access (fiatBasePriceId) left out, it has no Robux guard; add with a fiat quote.
const UNIVERSE_FIELDS = ["allowPrivateServers", "privateServerPrice", "name", "description", "promotionalText", "universeAvatarType", "universeAnimationType",
  "universeCollisionType", "universeJointPositioningType", "engineAvatarSettings", "isArchived", "isFriendsOnly", "genre", "playableDevices", "isForSale", "price",
  "universeAvatarAssetOverrides", "universeAvatarMinScales", "universeAvatarMaxScales", "studioAccessToApisAllowed", "permissions", "optInRegions", "optOutRegions",
  "isMeshTextureApiAccessAllowed", "isRewardedOnDemandAdsAllowed", "audiences", "demoModeEnabled"];
const PLACE_FIELDS = ["name", "description", "maxPlayerCount", "socialSlotType", "customSocialSlotsCount", "allowCopying", "allowedGearTypes", "isAllGenresAllowed"];
const EG = `${AP}/experience-guidelines-service/v1beta1`;
const startPlace = (u: number) => `${AP}/matchmaking-api/v1/matchmaking/universe/${u}/start-place`;

const EXPERIENCE: Record<string, Act> = {
  get: (p) => get(`${DV}/v1/universes/${id(p, "universeId")}`, async (universe, f) => ok({ universe, configuration: await read(`${DV}/v1/universes/${p.universeId}/configuration`, f) })),
  update: async (p, f) => {
    const u = id(p, "universeId"), s = settingsOf(p, UNIVERSE_FIELDS);
    // Private server and paid-access prices hit live revenue: re-read the live one and compare with expectedPrice.
    const priced = ["privateServerPrice", "price"].filter((k) => s[k] !== undefined);
    if (priced.length > 1) fail("Change privateServerPrice and price in separate calls (each needs its own expectedPrice).");
    let quote: Obj | undefined;
    if (priced.length) {
      priceArg(s, priced[0]);
      const live = await read(`${DV}/v1/universes/${u}/configuration`, f);
      // Guess: a null privateServerPrice means none is set even while private servers are allowed.
      const onSale = priced[0] === "price" ? live.isForSale : live.allowPrivateServers === false ? false : undefined;
      quote = { field: priced[0], newPrice: s[priced[0]], ...guard(livePrice(live, priced[0], onSale), p, priced[0]) };
    }
    return { method: "PATCH", url: `${DV}/v2/universes/${u}/configuration`, body: s, quote };
  },
  place_update: async (p, f) => { const body = settingsOf(p, PLACE_FIELDS); return { method: "PATCH", url: `${DV}/v2/places/${await placeIn(p, f)}`, body }; },
  activate: (p) => ({ method: "POST", url: `${DV}/v1/universes/${id(p, "universeId")}/activate` }),
  deactivate: (p) => ({ method: "POST", url: `${DV}/v1/universes/${id(p, "universeId")}/deactivate` }),
  eligibility: (p) => get(p.universeId === undefined ? `${DV}/v1/universes/user-public-publish-eligibility` : `${DV}/v1/universes/${id(p, "universeId")}/activation-eligibility`),
  playability: (p) => {
    single(p, "universeId", "universeIds");
    return get(q(`${GM}/games/multiget-playability-status`, { universeIds: (p.universeIds === undefined ? [id(p, "universeId")] : idList(p, "universeIds", 50)).join(",") }));
  },
  start_place_get: (p) => get(startPlace(id(p, "universeId"))),
  // With placeId: set the new-player start place (POST). With only enabled: switch the override on or off (PATCH).
  start_place_set: (p) => (single(p, "placeId", "enabled"), p.placeId === undefined)
    ? { method: "PATCH", url: startPlace(id(p, "universeId")), body: { enabled: bool(p, "enabled") } }
    : { method: "POST", url: startPlace(id(p, "universeId")), body: { newPlayerPlaceId: id(p, "placeId"), ...(p.dataStoreLocation !== undefined ? { dataStoreLocation: settingsOf(p, ["dataStoreName", "scope", "keyTemplate", "valuePath"], "dataStoreLocation") } : {}) } },
  start_place_clear: (p) => ({ method: "DELETE", url: startPlace(id(p, "universeId")) }),
  // Creator Hub's "submit simplified rating" call (CH:248uexr0ptqgp): its body is only the universe.
  rating_submit: (p) => ({ method: "POST", url: `${EG}/simplified-rating/submit`, body: { universeId: id(p, "universeId") } }),
  age_restriction: (p) => get(`${EG}/creator-controls-age-restriction/${id(p, "universeId")}`),
  age_restriction_set: (p) => {
    const u = id(p, "universeId"), minimumAge = p.minimumAge;
    if (!Number.isSafeInteger(minimumAge) || (minimumAge as number) < 0 || (minimumAge as number) > 99) fail("minimumAge must be an age from 0 to 99.");
    return { method: "POST", url: `${EG}/creator-controls-age-restriction/${u}`, body: { universeId: u, ageRestriction: { minimumAge } } };
  },
  geo_restriction: (p) => get(`${EG}/creator-controls-geo-restriction/${id(p, "universeId")}`),
  geo_restriction_set: (p) => {
    const u = id(p, "universeId"), c = p.restrictedCountries;
    if (!Array.isArray(c) || c.length > 300 || !c.every((x) => typeof x === "string" && /^[A-Za-z]{2}$/.test(x))) fail("restrictedCountries must be a list of 2-letter country codes ([] lifts every restriction).");
    return { method: "POST", url: `${EG}/creator-controls-geo-restriction/${u}`, body: { universeId: u, geoRestriction: { restrictedCountries: c } } };
  },
  templates: () => get(`${DV}/v1/gametemplates`),
  create: (p) => ({ method: "POST", url: q(`${AP}/universes/v1/universes/create`, { groupId: p.groupId === undefined ? undefined : id(p, "groupId") }),
    body: { templatePlaceId: id(p, "templatePlaceId"), ...(p.isPublish !== undefined ? { isPublish: bool(p, "isPublish") } : {}) } }),
  add_place: (p) => ({ method: "POST", url: `${AP}/universes/v1/user/universes/${id(p, "universeId")}/places`, body: { templatePlaceId: id(p, "templatePlaceId") } }),
};

// ── roxtra_experience_media ───────────────────────────────────────────────
const TP = (u: number) => `${AP}/thumbnail-personalization-api/v1/universes/${u}`;
const MEDIA: Record<string, Act> = {
  icon_get: (p) => get(`${GI}/game-icon/games/${id(p, "universeId")}`),
  icon_set: async (p, f) => {
    const u = id(p, "universeId");
    return { method: "POST", url: `${GI}/game-icon/games/${u}/language-codes/${await sourceLang(p, u, f)}`, form: { Files: file(p) } };
  },
  thumbnails: (p) => get(`${GI}/game-thumbnails/games/${id(p, "universeId")}/images`),
  // No languageCode: the game's main thumbnails (publish API). With one: that language's set.
  thumbnail_upload: (p) => {
    const u = id(p, "universeId");
    return { method: "POST", url: p.languageCode === undefined ? `${PB}/games/${u}/thumbnail/image` : `${GI}/game-thumbnails/games/${u}/language-codes/${langOf(p.languageCode)}/image`, form: { Files: file(p) } };
  },
  thumbnail_delete: async (p, f) => {
    const u = id(p, "universeId");
    return { method: "DELETE", url: `${GI}/game-thumbnails/games/${u}/language-codes/${await sourceLang(p, u, f)}/images/${id(p, "imageId")}` };
  },
  thumbnails_order: async (p, f) => {
    const u = id(p, "universeId");
    return { method: "POST", url: `${GI}/game-thumbnails/games/${u}/language-codes/${await sourceLang(p, u, f)}/images/order`, body: { mediaAssetIds: idList(p, "imageIds", 50) } };
  },
  home_list: (p) => get(q(`${TP(id(p, "universeId"))}/thumbnails`, { limit: page(p).limit, nextCursor: page(p).cursor })),
  // Long: returns operation ids at once; home_status reads them.
  home_upload: (p) => ({ method: "POST", url: `${TP(id(p, "universeId"))}/thumbnails/uploads`, form: { files: file(p) } }),
  home_status: (p) => get(q(`${TP(id(p, "universeId"))}/thumbnails/uploads/status`, { operationIds: strList(p, "operationIds").join(",") })),
  home_personalization: (p) => get(q(`${TP(id(p, "universeId"))}/personalization`, { status: text(p, "status", 40), limit: page(p).limit, cursor: page(p).cursor })),
  // Without personalizationId: create a set; with it: update that set.
  home_personalize: (p) => {
    const u = id(p, "universeId"), homepageThumbnailIds = strList(p, "homepageThumbnailIds");
    return p.personalizationId === undefined
      ? { method: "POST", url: `${TP(u)}/personalization/create`, body: { homepageThumbnailIds } }
      : { method: "POST", url: `${TP(u)}/personalization/update`, body: { homepageThumbnailIds, id: sid(p, "personalizationId") } };
  },
  home_delete: (p) => ({ method: "DELETE", url: q(`${TP(id(p, "universeId"))}/thumbnails`, { homepageThumbnailIds: strList(p, "homepageThumbnailIds").join(",") }) }),
};
function strList(p: Obj, k: string, max = 50) {
  const v = p[k];
  return Array.isArray(v) && v.length && v.length <= max && v.every((x) => typeof x === "string" && /^[\w.:-]{1,200}$/.test(x)) ? v as string[] : fail(`${k} must be a list of 1-${max} ids.`);
}

// ── roxtra_places (cookie part; publish, rollback and instances use a key in the MCP helper) ──
const PLACES: Record<string, Act> = {
  // shortcut: path from the GPT and Gemini dives (not in a public swagger); Open Cloud rollback is the documented route.
  revert: async (p, f) => { const n = id(p, "versionNumber"); return { method: "POST", url: q(`${DV}/v1/assets/${await placeIn(p, f)}/revert-version`, { assetVersionNumber: n }) }; },
};

// ── roxtra_game_store ─────────────────────────────────────────────────────
const GP = (u: number) => `${AP}/game-passes/v1/universes/${u}/game-passes`;
const DP = (u: number) => `${AP}/developer-products/v2/universes/${u}/developer-products`;
const SUBS = (u: number) => `${AP}/experience-subscriptions/v1/experiences/${u}/experience-subscriptions`;
const COMMERCE = (u: number) => `${AP}/commerce/v1/experiences/${u}/commerce-products`;
const MIN_PRICE = 1; // developer products: creator-docs developer-products.md ("minimum price is 1 Robux"); game passes: Guess, same floor.
/** Multipart fields of a pass or product create/edit; the image rides as imageFile. */
function storeForm(p: Obj, create: boolean) {
  const form: Obj = pick(p, ["name", "description", "isForSale", "price", "isManagedPricingEnabled"]);
  if (create && typeof p.name !== "string") fail("name is required.");
  if (p.price !== undefined) floor(priceArg(p), MIN_PRICE);
  if (p.file !== undefined) form.imageFile = file(p);
  if (!Object.keys(form).length) fail("Give at least one of name, description, price, isForSale, isManagedPricingEnabled or file.");
  return form;
}
/** A price change re-reads the live default price (priceInformation.defaultPriceInRobux) and needs expectedPrice to match it. */
async function priceQuote(p: Obj, url: string, f: F) {
  if (p.price === undefined) return undefined;
  const live = await read(url, f), info = live.priceInformation;
  return { newPrice: p.price, ...guard(isObj(info) ? livePrice(info, "defaultPriceInRobux", live.isForSale) : livePrice(live, "priceInformation", live.isForSale), p, "price") };
}
const STORE: Record<string, Act> = {
  pass_get: (p) => p.gamePassId !== undefined ? get(`${GP(id(p, "universeId"))}/${id(p, "gamePassId")}/creator`)
    : get(q(`${GP(id(p, "universeId"))}/creator`, { pageSize: page(p, 100).limit, pageToken: page(p).cursor })),
  pass_create: (p) => ({ method: "POST", url: GP(id(p, "universeId")), form: storeForm(p, true) }),
  pass_update: async (p, f) => {
    const u = id(p, "universeId"), g = id(p, "gamePassId"), form = storeForm(p, false);
    return { method: "PATCH", url: `${GP(u)}/${g}`, form, quote: await priceQuote(p, `${GP(u)}/${g}/creator`, f) };
  },
  pass_sales_limit: (p) => get(`${AP}/game-passes/v1/game-passes/universes/${id(p, "universeId")}/sales-limit`),
  // Removes the pass from the signed-in account's own inventory (scope user.inventory-item:delete).
  pass_revoke: (p) => ({ method: "POST", url: `${AP}/game-passes/v1/game-passes/${id(p, "gamePassId")}:revokeOwnership` }),
  product_get: (p) => p.productId !== undefined ? get(`${DP(id(p, "universeId"))}/${id(p, "productId")}/creator`)
    : get(q(`${DP(id(p, "universeId"))}/creator`, { pageSize: page(p).limit, pageToken: page(p).cursor })),
  product_create: (p) => {
    if (p.price === undefined) fail("price is required for a developer product.");
    return { method: "POST", url: DP(id(p, "universeId")), form: storeForm(p, true) };
  },
  product_update: async (p, f) => {
    const u = id(p, "universeId"), d = id(p, "productId"), form = storeForm(p, false);
    return { method: "PATCH", url: `${DP(u)}/${d}`, form, quote: await priceQuote(p, `${DP(u)}/${d}/creator`, f) };
  },
  gifting_get: (p) => get(`${AP}/developer-products/v1/universes/${id(p, "universeId")}/gifting-trading`),
  gifting_set: (p) => ({ method: "POST", url: `${AP}/developer-products/v1/universes/${id(p, "universeId")}/gifting-trading`, body: { hasGiftingTrading: bool(p, "enabled") } }),
  subscriptions: (p) => get(q(SUBS(id(p, "universeId")), { ResultsPerPage: page(p, 50).limit, Cursor: page(p).cursor })),
  subscription_get: (p) => get(`${SUBS(id(p, "universeId"))}/${pid(p, "subscriptionId")}`),
  subscription_update: async (p, f) => {
    const u = id(p, "universeId"), s = pid(p, "subscriptionId"), body = pick(p, ["description", "priceInRobux", "basePriceId"]);
    if (!Object.keys(body).length) fail("Give description, priceInRobux or basePriceId.");
    let quote: Obj | undefined;
    if (body.priceInRobux !== undefined || body.basePriceId !== undefined) {
      const live = await read(`${SUBS(u)}/${s}`, f);
      if (body.priceInRobux !== undefined) { floor(priceArg(p, "priceInRobux"), MIN_PRICE); quote = { newPrice: body.priceInRobux, ...guard(livePrice(live, "priceInRobux"), p, "subscription price") }; }
      // A fiat price tier: the chat must name the live tier it is replacing (a dry run may leave it out to read it).
      if (body.basePriceId !== undefined) {
        const tier = live.basePriceId, want = p.expectedBasePriceId;
        if (want === undefined && p.dryRun !== true) fail("Pass expectedBasePriceId: the live price tier id (read it with subscription_get or dryRun:true).");
        if (typeof tier !== "string" || !tier) refuse({ ok: false, code: "price_unknown", error: "Could not read the live price tier. Nothing was changed." });
        if (want !== undefined && tier !== want) refuse({ ok: false, code: "price_changed", error: `The live price tier is ${tier}, not expectedBasePriceId ${String(want)}. Nothing was changed.`, details: { live: tier } });
        quote = { ...quote, newBasePriceId: body.basePriceId, liveBasePriceId: tier };
      }
    }
    return { method: "PATCH", url: `${SUBS(u)}/${s}`, body, quote };
  },
  subscription_analytics: (p) => ({ method: "POST", url: `${SUBS(id(p, "universeId"))}/analytics`,
    body: settingsOf(p, ["metric", "startTime", "endTime", "granularity", "breakdown", "filter", "truncateProductBreakdown"], "query") }),
  subscription_prices: (p) => get(`${SUBS(id(p, "universeId"))}/prices`),
  commerce: (p) => get(q(COMMERCE(id(p, "universeId")), { limit: page(p).limit, cursor: page(p).cursor })),
  commerce_status: (p) => {
    const u = id(p, "universeId"), c = id(p, "commerceProductId"), s = p.status;
    if (!Number.isSafeInteger(s) || (s as number) < 0 || (s as number) > 5) fail("status must be Roblox's status number (0-5).");
    return { method: "PUT", url: `${COMMERCE(u)}/${c}/status`, body: { universeId: u, commerceProductId: { id: c }, newStatus: s } };
  },
  shops: (p) => {
    single(p, "universeId", "groupId");
    return get(q(`${AP}/shops-api/v1/shops`, { "scope.type": p.groupId !== undefined ? "Group" : "Universe", "scope.scopeId": p.groupId !== undefined ? id(p, "groupId") : id(p, "universeId") }));
  },
  affiliate_links: (p) => get(q(p.groupId !== undefined ? `${AP}/affiliate-links/v1/groups/${id(p, "groupId")}/links` : `${AP}/affiliate-links/v1/links`, { maxPageSize: page(p).limit, pageToken: page(p).cursor })),
  affiliate_create: (p) => ({ method: "POST", url: p.groupId !== undefined ? `${AP}/affiliate-links/v1/groups/${id(p, "groupId")}/links` : `${AP}/affiliate-links/v1/links`,
    body: { universeId: id(p, "universeId"), campaignName: text(p, "campaignName", 200), ...pick(p, ["launchData", "fallbackType"]) } }),
  affiliate_update: (p) => ({ method: "PUT", url: p.groupId !== undefined ? `${AP}/affiliate-links/v1/groups/${id(p, "groupId")}/links` : `${AP}/affiliate-links/v1/links`,
    body: { linkId: sid(p, "linkId"), ...pick(p, ["universeId", "launchData", "fallbackType"]) } }),
};

// ── roxtra_collaborators ──────────────────────────────────────────────────
type Grant = { Action: string; SubjectType: string; SubjectId: number };
const WORD = /^[A-Za-z]{1,40}$/;
function grants(p: Obj): Grant[] {
  const v = p.permissions;
  if (!Array.isArray(v) || !v.length || v.length > 100) fail("permissions must be a list of 1-100 {action, subjectType, subjectId}.");
  return (v as unknown[]).map((x) => isObj(x) && typeof x.action === "string" && WORD.test(x.action) && typeof x.subjectType === "string" && WORD.test(x.subjectType) && posInt(x.subjectId)
    ? { Action: x.action, SubjectType: x.subjectType, SubjectId: x.subjectId as number } : fail("Each permission is {action, subjectType, subjectId}, such as {\"action\":\"Edit\",\"subjectType\":\"User\",\"subjectId\":1}."));
}
const key = (g: Grant) => `${g.Action}:${g.SubjectType}:${g.SubjectId}`;
/** The universe's current grants (develop v2; field case varies). */
async function currentGrants(u: number, f: F): Promise<Grant[]> {
  const d = await read(`${DV}/v2/universes/${u}/permissions`, f);
  return (Array.isArray(d.data) ? d.data : []).filter(isObj).map((x) => ({ Action: String(x.action ?? x.Action), SubjectType: String(x.subjectType ?? x.SubjectType), SubjectId: Number(x.subjectId ?? x.SubjectId) }));
}
/** Re-reads after a change; reports asked-for grants still present (revoke) or missing (grant). */
const recheck = (u: number, want: Grant[], present: boolean) => async (_: unknown, f: F) => {
  const now = new Set((await currentGrants(u, f)).map(key));
  const off = want.filter((g) => now.has(key(g)) !== present).map(key);
  return ok({ done: true, ...(off.length ? { [present ? "missing" : "stillGranted"]: off, note: present ? "Roblox did not keep these grants." : "These remain (a role or group may grant them). Check community roles." } : {}) });
};
const COLLAB: Record<string, Act> = {
  list: (p) => get(`${DV}/v2/universes/${id(p, "universeId")}/permissions`),
  grant: (p) => { const u = id(p, "universeId"), g = grants(p); return { method: "POST", url: `${DV}/v2/universes/${u}/permissions`, body: g, after: recheck(u, g, true) }; },
  revoke: (p) => { const u = id(p, "universeId"), g = grants(p); return { method: "DELETE", url: `${DV}/v2/universes/${u}/permissions`, body: g, after: recheck(u, g, false) }; },
  // The listed subjects end with exactly the listed actions; other subjects are left alone.
  change: async (p, f) => {
    const u = id(p, "universeId"), want = grants(p), subjects = new Set(want.map((g) => `${g.SubjectType}:${g.SubjectId}`));
    const cur = (await currentGrants(u, f)).filter((g) => subjects.has(`${g.SubjectType}:${g.SubjectId}`));
    const curKeys = new Set(cur.map(key)), wantKeys = new Set(want.map(key));
    const add = want.filter((g) => !curKeys.has(key(g))), remove = cur.filter((g) => !wantKeys.has(key(g)));
    const url = `${DV}/v2/universes/${u}/permissions`;
    if (p.dryRun === true) return ok({ dryRun: true, add: { method: "POST", url, body: add }, remove: { method: "DELETE", url, body: remove } });
    for (const [method, body] of [["POST", add], ["DELETE", remove]] as const) {
      if (!body.length) continue;
      const r = await rbxRequest(url, { method, body, twoStepCode: twoStep(p) }, f);
      if (!r.ok) return challengeOf(r) ?? httpError(r, { step: method === "POST" ? "add" : "remove" });
    }
    const after = new Set((await currentGrants(u, f)).map(key));
    return ok({ added: add.map(key), removed: remove.map(key), ...(want.some((g) => !after.has(key(g))) || remove.some((g) => after.has(key(g))) ? { mismatch: true, now: [...after] } : {}) });
  },
  teamcreate_get: (p) => get(`${DV}/v1/universes/${id(p, "universeId")}/teamcreate`),
  teamcreate_set: (p) => ({ method: "PATCH", url: `${DV}/v1/universes/${id(p, "universeId")}/teamcreate`, body: { isEnabled: bool(p, "enabled") } }),
  teamcreate_members: (p) => get(q(`${DV}/v1/places/${id(p, "placeId")}/teamcreate/active_session/members`, { limit: page(p).limit, cursor: page(p).cursor })),
  teamcreate_remove: (p) => ({ method: "DELETE", url: `${DV}/v1/universes/${id(p, "universeId")}/teamcreate/memberships`, body: { userId: id(p, "userId") } }),
  playtesters: (p) => get(`${DV}/v1/universes/${id(p, "universeId")}/configuration/playtesters`),
  playtesters_check: (p) => ({ method: "POST", url: `${DV}/v1/universes/${id(p, "universeId")}/configuration/playtesters/eligibility`, body: { playtesters: idList(p, "userIds") } }),
  playtesters_add: (p) => ({ method: "POST", url: `${DV}/v1/universes/${id(p, "universeId")}/configuration/playtesters`, body: { playtesters: idList(p, "userIds") } }),
  playtesters_remove: (p) => ({ method: "DELETE", url: `${DV}/v1/universes/${id(p, "universeId")}/configuration/playtesters`, body: { playtesters: idList(p, "userIds") } }),
};

// ── roxtra_localization (translate_text uses a key in the MCP helper) ─────
const langList = (p: Obj, k: string) => p[k] === undefined ? [] : Array.isArray(p[k]) && (p[k] as unknown[]).length <= 100 ? (p[k] as unknown[]).map((x) => langOf(x, k)) : fail(`${k} must be a list of language codes.`);
const MEDIA_KIND: Record<string, string> = { badge: "badges", game_pass: "game-passes", developer_product: "developer-products" };
const LOCALIZE: Record<string, Act> = {
  languages: (p) => get(`${GI}/supported-languages/games/${id(p, "universeId")}`),
  set_languages: (p) => {
    // A code with a region (pt-br) is a Locale; a bare code is a Language.
    const row = (c: string, del: boolean) => ({ languageCodeType: /[-_]/.test(c) ? "Locale" : "Language", languageCode: c, delete: del });
    const body = [...langList(p, "add").map((c) => row(c, false)), ...langList(p, "remove").map((c) => row(c, true))];
    if (!body.length) fail("Give add and/or remove (language codes).");
    return { method: "PATCH", url: `${GI}/supported-languages/games/${id(p, "universeId")}`, body };
  },
  source_language: (p) => get(`${GI}/source-language/games/${id(p, "universeId")}`),
  source_language_set: (p) => ({ method: "PATCH", url: q(`${GI}/source-language/games/${id(p, "universeId")}`, { languageCode: langOf(p.languageCode) }) }),
  name_description: (p) => get(`${GI}/name-description/games/${id(p, "universeId")}`),
  // One language's name and/or description; other languages are untouched.
  name_description_set: (p) => {
    const languageCode = langOf(p.languageCode), rows = [];
    if (p.name !== undefined) rows.push({ name: text(p, "name", 100), updateType: "Name", languageCode });
    if (p.description !== undefined) rows.push({ description: text(p, "description", 4000), updateType: "Description", languageCode });
    if (!rows.length) fail("Give name and/or description.");
    return { method: "PATCH", url: `${GI}/name-description/games/${id(p, "universeId")}`, body: { data: rows } };
  },
  auto_status: (p) => get(`${GI}/supported-languages/games/${id(p, "universeId")}/automatic-translation-status`),
  auto_set: (p) => ({ method: "PATCH", url: `${GI}/supported-languages/games/${id(p, "universeId")}/languages/${langOf(p.languageCode)}/automatic-translation-status`, body: bool(p, "enabled") }),
  table_get: (p) => get(q(`${LT}/localization-table/tables/${pid(p, "tableId")}/entries`, { cursor: page(p).cursor, gameId: p.universeId === undefined ? undefined : id(p, "universeId") })),
  // Sends only the given entries; Roblox keeps the rest. An entry with delete:true removes it.
  table_update: (p) => {
    const e = p.entries;
    if (!Array.isArray(e) || !e.length || e.length > 500 || !e.every(isObj)) fail("entries must be a list of 1-500 entry objects ({identifier, translations, metadata?, delete?}).");
    return { method: "PATCH", url: q(`${LT}/localization-table/tables/${pid(p, "tableId")}`, { gameId: p.universeId === undefined ? undefined : id(p, "universeId") }), body: { entries: e } };
  },
  localized_media: (p) => {
    const kind = MEDIA_KIND[String(p.kind)] ?? fail(`kind must be one of ${Object.keys(MEDIA_KIND).join(", ")}.`), i = id(p, "id");
    return get(`${GI}/${kind}/${i}/name-description`, async (names, f) => ok({ nameDescription: names, ...(kind === "badges" ? { icons: await read(`${GI}/badges/${i}/icons`, f) } : {}) }));
  },
};

// ── roxtra_experience_comms (notify_user uses a key in the MCP helper) ────
const NOTE = `${AP}/notifications/v1/developer-configuration`, GUN = `${AP}/game-update-notifications/v1`;
const EVENT_FIELDS = ["title", "subtitle", "description", "tagline", "startTime", "endTime", "visibility", "groupId", "placeId", "categories", "thumbnails", "scheduledConfigs", "featuringStatus"];
const COMMS: Record<string, Act> = {
  templates: (p) => get(q(`${NOTE}/experience-notifications-list`, { UniverseId: id(p, "universeId"), Count: page(p, 50).limit, Cursor: page(p).cursor })),
  template_create: (p) => ({ method: "POST", url: `${NOTE}/create-notification`, body: { name: text(p, "name", 200), content: text(p, "content", 500), universeId: id(p, "universeId") } }),
  template_update: (p) => ({ method: "POST", url: `${NOTE}/update-notification`, body: { id: sid(p, "templateId"), name: text(p, "name", 200), content: text(p, "content", 500) } }),
  template_archive: (p) => ({ method: "POST", url: `${NOTE}/archive-notification`, body: { id: sid(p, "templateId") } }),
  update_history: (p) => get(`${GUN}/history/${id(p, "universeId")}`),
  update_filter: (p) => ({ method: "POST", url: `${GUN}/filter`, body: text(p, "text", 1000) }),
  // Runs Roblox's text filter first and refuses text it would filter, so players never get a hashed update.
  update_publish: async (p, f) => {
    const t = text(p, "text", 1000), u = id(p, "universeId");
    const r = await rbxRequest(`${GUN}/filter`, { method: "POST", body: t }, f);
    if (!r.ok) return challengeOf(r) ?? httpError(r, { step: "filter" });
    if (!isObj(r.data) || r.data.isFiltered !== false) return { ok: false, code: "filtered", error: "Roblox's filter changed this text. Nothing was published: reword it and retry.", details: r.data };
    return { method: "POST", url: `${GUN}/publish/${u}`, body: t, quote: { filter: r.data } };
  },
  events: (p) => get(q(`${AP}/virtual-events/v3/universes/${id(p, "universeId")}/game-events`, { pageSize: page(p).limit, pageToken: page(p).cursor })),
  event_create: (p) => ({ method: "POST", url: `${AP}/virtual-events/v3/universes/${id(p, "universeId")}/game-events`, body: settingsOf(p, EVENT_FIELDS, "event") }),
  event_update: (p) => ({ method: "PATCH", url: `${AP}/virtual-events/v3/game-events/${pid(p, "eventId")}`, body: settingsOf(p, EVENT_FIELDS, "event") }),
  event_delete: (p) => ({ method: "DELETE", url: `${AP}/virtual-events/v3/game-events/${pid(p, "eventId")}` }),
};

// ── roxtra_ownership_transfer ─────────────────────────────────────────────
const OT = `${AP}/ownership-transfer/v1`;
const resource = (p: Obj) => (single(p, "universeId", "groupId"), { resource: p.groupId !== undefined ? { resourceType: "Group", resourceId: id(p, "groupId") } : { resourceType: "Universe", resourceId: id(p, "universeId") } });
const creator = (p: Obj, side: "current" | "target") => {
  const t = p[`${side}CreatorType`];
  if (t !== "User" && t !== "Group") fail(`${side}CreatorType must be User or Group.`);
  return { creatorType: t, creatorId: id(p, `${side}CreatorId`) };
};
const TRANSFER: Record<string, Act> = {
  eligibility: (p) => get(`${OT}/transfers/resource/group/${id(p, "groupId")}/eligibility`),
  universe_eligibility: (p) => get(`${OT}/transfers/resource/universe/${id(p, "universeId")}/eligibility`),
  universe_details: (p) => get(`${OT}/transfers/resource/universe/${id(p, "universeId")}/details`),
  groups: () => get(`${OT}/users/permissibleGroups`),
  latest: (p) => ({ method: "POST", url: `${OT}/transfers/resource`, body: resource(p) }),
  invalid_targets: (p) => ({ method: "POST", url: `${OT}/transfers/invalidTargets`, body: resource(p) }),
  // From Creator Hub's generated ownership-transfer client (chunk 130_wxgwub0ln.js), not a live capture of this POST.
  // Creator Hub sends application/json-patch+json; Guess: plain application/json (what rbxRequest sends) is accepted too.
  start: (p) => ({ method: "POST", url: `${OT}/transfers`, body: { currentCreator: creator(p, "current"), targetCreator: creator(p, "target"), ...resource(p) } }),
  accept: (p) => ({ method: "POST", url: `${OT}/transfers/accept`, body: resource(p) }),
  acknowledge: (p) => ({ method: "POST", url: `${OT}/transfers/acknowledge`, body: resource(p) }),
  cancel: (p) => ({ method: "POST", url: `${OT}/transfers/cancel`, body: resource(p) }),
  reject: (p) => ({ method: "POST", url: `${OT}/transfers/reject`, body: resource(p) }),
};

const TOOLS: Record<string, Record<string, Act>> = {
  "exp.experience": EXPERIENCE, "exp.experience_media": MEDIA, "exp.places": PLACES, "exp.game_store": STORE,
  "exp.collaborators": COLLAB, "exp.localization": LOCALIZE, "exp.experience_comms": COMMS, "exp.ownership_transfer": TRANSFER,
};
/** Read-only actions per op; every other action is a write (logged, cache-clearing, honours dryRun). Key-only reads are listed too. */
export const READS: Record<string, string[]> = {
  "exp.experience": ["get", "eligibility", "playability", "start_place_get", "age_restriction", "geo_restriction", "templates"],
  "exp.experience_media": ["icon_get", "thumbnails", "home_list", "home_status", "home_personalization"],
  "exp.places": ["instance_get", "instance_children", "instance_operation"],
  "exp.game_store": ["pass_get", "pass_sales_limit", "product_get", "gifting_get", "subscriptions", "subscription_get", "subscription_analytics", "subscription_prices", "commerce", "shops", "affiliate_links"],
  "exp.collaborators": ["list", "teamcreate_get", "teamcreate_members", "playtesters", "playtesters_check"],
  "exp.localization": ["languages", "source_language", "name_description", "auto_status", "table_get", "localized_media", "translate_text"],
  "exp.experience_comms": ["templates", "update_history", "update_filter", "events"],
  "exp.ownership_transfer": ["eligibility", "universe_eligibility", "universe_details", "groups", "latest", "invalid_targets"],
};
for (const [op, acts] of Object.entries(READS)) readActions(op, acts);

const twoStep = (p: Obj) => typeof p.twoStepCode === "string" ? p.twoStepCode : undefined;
/** dryRun view of multipart fields: files as name and size. */
const formView = (form: Obj) => Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Array.isArray(v) && v[0] instanceof Blob ? { file: v[1], size: v[0].size } : v]));

export async function handleExperienceRpc(op: string, params: Record<string, unknown>, fetchImpl: typeof fetch): Promise<RpcResult> {
  const p: Obj = isObj(params) ? { ...params } : {};
  const acts = TOOLS[op];
  if (!acts) return bad(`Unknown op ${op}.`);
  const action = typeof p.action === "string" ? p.action : "";
  if (!Object.hasOwn(acts, action)) return bad(`Unknown action "${action}". ${op} takes: ${Object.keys(acts).join(", ")}.`);
  try {
    // Before any lookup or guard: whatever fails next, the staging slot is free again.
    if (p.file !== undefined) { const s = await takeFile(p.file); if ("ok" in s) return s; p.file = [s.blob, s.name]; }
    const req = await acts[action](p, fetchImpl);
    if ("ok" in req) return req;
    if (p.dryRun === true && !READS[op].includes(action)) {
      return ok({ dryRun: true, action, method: req.method, url: req.url, ...(req.form ? { form: formView(req.form) } : req.body !== undefined ? { body: req.body } : {}), ...(req.quote ? { quote: req.quote } : {}) });
    }
    const init = { method: req.method, twoStepCode: twoStep(p) };
    const r = req.form ? await rbxMultipart(req.url, req.form, fetchImpl, init) : await rbxRequest(req.url, { ...init, body: req.body }, fetchImpl);
    if (!r.ok) return challengeOf(r) ?? httpError(r);
    return req.after ? await req.after(r.data, fetchImpl) : ok(r.data ?? { done: true });
  } catch (e) {
    if (e instanceof Bad) return bad(e.message);
    const failure = (e as { failure?: Failure })?.failure;
    return failure ?? requestError(e);
  }
}
