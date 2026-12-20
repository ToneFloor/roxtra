// Part B, experiences and developer. Cookie actions run in the browser worker (src/background/mcpExperience.ts, ops exp.*);
// Open Cloud key actions (place publish, rollback, instances, translate_text, notify_user) run here (scripts/oc/experience.mjs).
import { BOOL, CURSOR, FILE, ID, INT, PATH_ID, ROBUX, STR, TWO_STEP, action, live, needs, obj } from "./shared.mjs";
import { keyOrBridge } from "../oc/experience.mjs";

const OBJ = { type: "object" };
const ids = (max = 100) => ({ type: "array", items: ID, minItems: 1, maxItems: max });
const strs = (max = 50, min = 1) => ({ type: "array", items: { ...STR, maxLength: 200 }, minItems: min, maxItems: max });
const LANG = { ...STR, maxLength: 12, pattern: "^[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$" };
const PAGE = { limit: { ...INT, maximum: 100 }, cursor: CURSOR };
const BASE = { dryRun: BOOL, twoStepCode: TWO_STEP };
const KEY = { apiKeyId: { ...STR, maxLength: 100 }, groupId: ID };
/** A live def whose key actions run in node and the rest go to the worker op. */
const mixed = (def) => ({ ...def, run: keyOrBridge(def.tool.name, def.op) });

export const DEFS = [
  needs(live("roxtra_experience", "exp.experience",
    'Experience settings and lifecycle (cookie). Reads: get, eligibility (no universeId = can you publish publicly), playability (universeId or universeIds), start_place_get, age_restriction, geo_restriction, templates. '
    + 'Writes: update (settings: name, description, genre, isFriendsOnly, playableDevices, allowPrivateServers, privateServerPrice, isForSale, price, universeAvatarType...; a price change needs expectedPrice = the live price; dryRun:true shows it), '
    + 'place_update (placeId, universeId to check the place is in it, + settings: name, description, maxPlayerCount, socialSlotType...), activate, deactivate, start_place_set (placeId = new-player start place, or only enabled to switch the override), start_place_clear, '
    + 'rating_submit, age_restriction_set (minimumAge), geo_restriction_set (restrictedCountries, 2-letter codes), create (templatePlaceId from templates; groupId for a community), add_place (templatePlaceId). dryRun:true shows the request. '
    + 'Example {"action":"update","universeId":123,"settings":{"privateServerPrice":50},"expectedPrice":25,"dryRun":true}.',
    obj({ action: action("get", "update", "place_update", "activate", "deactivate", "eligibility", "playability", "start_place_get", "start_place_set", "start_place_clear",
      "rating_submit", "age_restriction", "age_restriction_set", "geo_restriction", "geo_restriction_set", "templates", "create", "add_place"),
    universeId: ID, universeIds: ids(50), placeId: ID, groupId: ID, templatePlaceId: ID, isPublish: BOOL, settings: OBJ, expectedPrice: ROBUX, enabled: BOOL, dataStoreLocation: OBJ,
    minimumAge: { type: "integer", minimum: 0, maximum: 99 }, restrictedCountries: strs(300, 0), ...BASE }, ["action"])), {
    get: ["universeId"], update: ["universeId", "settings"], place_update: ["placeId", "settings"], activate: ["universeId"], deactivate: ["universeId"],
    playability: ["universeId^universeIds"], start_place_get: ["universeId"], start_place_set: ["universeId", "placeId^enabled"], start_place_clear: ["universeId"],
    rating_submit: ["universeId"], age_restriction: ["universeId"], age_restriction_set: ["universeId", "minimumAge"], geo_restriction: ["universeId"],
    geo_restriction_set: ["universeId", "restrictedCountries"], create: ["templatePlaceId"], add_place: ["universeId", "templatePlaceId"],
  }),

  { ...needs(live("roxtra_experience_media", "exp.experience_media",
    'Experience icon and thumbnails (cookie; images are moderated). icon_get, icon_set (file), thumbnails, thumbnail_upload (file; languageCode for a translated set), thumbnail_delete (imageId), '
    + 'thumbnails_order (imageIds in order). Per-language actions default to the game\'s source language. Home page thumbnails: home_list, home_upload (file; long: returns operation ids), '
    + 'home_status (operationIds), home_personalization (status), home_personalize (homepageThumbnailIds; personalizationId to update a set), home_delete (homepageThumbnailIds). '
    + 'Example {"action":"thumbnail_upload","universeId":123,"file":"C:/art/thumb.png"}.',
    obj({ action: action("icon_get", "icon_set", "thumbnails", "thumbnail_upload", "thumbnail_delete", "thumbnails_order", "home_list", "home_upload", "home_status", "home_personalization", "home_personalize", "home_delete"),
      universeId: ID, file: FILE, languageCode: LANG, imageId: ID, imageIds: ids(50), operationIds: strs(), homepageThumbnailIds: strs(), status: { ...STR, maxLength: 40 },
      personalizationId: { ...STR, maxLength: 200 }, ...PAGE, ...BASE }, ["action", "universeId"])), {
    icon_set: ["file"], thumbnail_upload: ["file"], thumbnail_delete: ["imageId"], thumbnails_order: ["imageIds"], home_upload: ["file"], home_status: ["operationIds"],
    home_personalization: ["status"], home_personalize: ["homepageThumbnailIds"], home_delete: ["homepageThumbnailIds"],
  }), fileKind: () => "Image" },

  mixed(needs(live("roxtra_places", "exp.places",
    'Place versions and contents. publish (Open Cloud key: file .rbxl/.rbxlx, versionType Saved (default, not live) or Published; the place must be in the universe), rollback (key with asset:write: versionNumber; same universe check), '
    + 'revert (cookie: versionNumber; give universeId to check the place is in it), instance_get, instance_children (instanceId, default root), instance_update (instance = engineInstance fields, updateMask; long: returns an operation), instance_operation (operationId). '
    + 'Key actions use a saved key (apiKeyId, or the first fitting key of the user or groupId). dryRun:true shows the request. Example {"action":"publish","universeId":123,"placeId":456,"file":"C:/game/main.rbxl","dryRun":true}.',
    obj({ action: action("publish", "revert", "rollback", "instance_get", "instance_children", "instance_update", "instance_operation"),
      universeId: ID, placeId: ID, file: FILE, versionType: { ...STR, enum: ["Saved", "Published"] }, versionNumber: ID, instanceId: { ...PATH_ID, maxLength: 64 }, instance: OBJ,
      updateMask: { ...STR, maxLength: 200 }, operationId: PATH_ID, ...PAGE, ...KEY, ...BASE }, ["action", "placeId"])), {
    publish: ["universeId", "file"], revert: ["versionNumber"], rollback: ["universeId", "versionNumber"], instance_get: ["universeId"], instance_children: ["universeId"],
    instance_update: ["universeId", "instance", "updateMask"], instance_operation: ["universeId", "operationId"],
  })),

  { ...needs(live("roxtra_game_store", "exp.game_store",
    'Game passes, developer products, subscriptions and other store settings (cookie). Passes: pass_get (gamePassId, or a list), pass_create (name, price, isForSale, description, file = icon), pass_update, pass_sales_limit, '
    + 'pass_revoke (removes the pass from your own inventory). Products: product_get, product_create (name, price), product_update. A price change needs expectedPrice = the live price (dryRun:true shows it); prices start at 1 Robux. '
    + 'gifting_get, gifting_set (enabled). subscriptions, subscription_get, subscription_update (description, priceInRobux + expectedPrice, basePriceId + expectedBasePriceId), subscription_analytics (query), subscription_prices. '
    + 'commerce, commerce_status (commerceProductId, status 0-5), shops (universeId or groupId), affiliate_links, affiliate_create (campaignName), affiliate_update (linkId). '
    + 'Example {"action":"pass_update","universeId":123,"gamePassId":9,"price":149,"expectedPrice":99,"dryRun":true}.',
    obj({ action: action("pass_get", "pass_create", "pass_update", "pass_sales_limit", "pass_revoke", "product_get", "product_create", "product_update", "gifting_get", "gifting_set",
      "subscriptions", "subscription_get", "subscription_update", "subscription_analytics", "subscription_prices", "commerce", "commerce_status", "shops", "affiliate_links", "affiliate_create", "affiliate_update"),
    universeId: ID, gamePassId: ID, productId: ID, name: { ...STR, maxLength: 200 }, description: { ...STR, minLength: 0, maxLength: 4000 }, price: ROBUX, isForSale: BOOL, isManagedPricingEnabled: BOOL, file: FILE,
    expectedPrice: ROBUX, enabled: BOOL, subscriptionId: PATH_ID, priceInRobux: ROBUX, basePriceId: { ...STR, maxLength: 200 }, expectedBasePriceId: { ...STR, maxLength: 200 },
    query: OBJ, commerceProductId: ID, status: { type: "integer", minimum: 0, maximum: 5 }, groupId: ID, campaignName: { ...STR, maxLength: 200 }, launchData: { ...STR, maxLength: 200 },
    fallbackType: { ...STR, enum: ["Profile", "Home"] }, linkId: { ...STR, maxLength: 200 }, ...PAGE, ...BASE }, ["action"])), {
    pass_get: ["universeId"], pass_create: ["universeId", "name"], pass_update: ["universeId", "gamePassId"], pass_sales_limit: ["universeId"], pass_revoke: ["gamePassId"],
    product_get: ["universeId"], product_create: ["universeId", "name", "price"], product_update: ["universeId", "productId"], gifting_get: ["universeId"], gifting_set: ["universeId", "enabled"],
    subscriptions: ["universeId"], subscription_get: ["universeId", "subscriptionId"], subscription_update: ["universeId", "subscriptionId"], subscription_analytics: ["universeId", "query"],
    subscription_prices: ["universeId"], commerce: ["universeId"], commerce_status: ["universeId", "commerceProductId", "status"], shops: ["universeId^groupId"],
    affiliate_create: ["universeId", "campaignName"], affiliate_update: ["linkId"],
  }), fileKind: () => "Image" },

  needs(live("roxtra_collaborators", "exp.collaborators",
    'Who can edit or test an experience (cookie). list, grant, revoke (permissions: [{action, subjectType, subjectId}], such as {"action":"Edit","subjectType":"User","subjectId":1}; revoke re-reads and names grants a role still gives), '
    + 'change (the listed subjects end with exactly the listed actions; dryRun shows the diff). Team Create: teamcreate_get, teamcreate_set (enabled), teamcreate_members (placeId), teamcreate_remove (userId). '
    + 'Playtesters: playtesters, playtesters_check, playtesters_add, playtesters_remove (userIds). Example {"action":"grant","universeId":123,"permissions":[{"action":"Edit","subjectType":"User","subjectId":1}],"dryRun":true}.',
    obj({ action: action("list", "grant", "revoke", "change", "teamcreate_get", "teamcreate_set", "teamcreate_members", "teamcreate_remove", "playtesters", "playtesters_check", "playtesters_add", "playtesters_remove"),
      universeId: ID, placeId: ID, permissions: { type: "array", items: OBJ, minItems: 1, maxItems: 100 }, enabled: BOOL, userId: ID, userIds: ids(), ...PAGE, ...BASE }, ["action"])), {
    list: ["universeId"], grant: ["universeId", "permissions"], revoke: ["universeId", "permissions"], change: ["universeId", "permissions"], teamcreate_get: ["universeId"],
    teamcreate_set: ["universeId", "enabled"], teamcreate_members: ["placeId"], teamcreate_remove: ["universeId", "userId"], playtesters: ["universeId"],
    playtesters_check: ["universeId", "userIds"], playtesters_add: ["universeId", "userIds"], playtesters_remove: ["universeId", "userIds"],
  }),

  mixed(needs(live("roxtra_localization", "exp.localization",
    'Languages and translations. languages, set_languages (add / remove language codes), source_language, source_language_set (languageCode), name_description, name_description_set (languageCode + name and/or description), '
    + 'auto_status, auto_set (languageCode, enabled), table_get (tableId), table_update (tableId, entries: only these change), localized_media (kind badge|game_pass|developer_product, id), '
    + 'translate_text (Open Cloud key with universe:write: text, targetLanguageCodes). Example {"action":"set_languages","universeId":123,"add":["fr","de"],"dryRun":true}.',
    obj({ action: action("languages", "set_languages", "source_language", "source_language_set", "name_description", "name_description_set", "auto_status", "auto_set",
      "table_get", "table_update", "localized_media", "translate_text"),
    universeId: ID, add: { type: "array", items: LANG, minItems: 1, maxItems: 100 }, remove: { type: "array", items: LANG, minItems: 1, maxItems: 100 }, languageCode: LANG,
    name: { ...STR, maxLength: 100 }, description: { ...STR, minLength: 0, maxLength: 4000 }, enabled: BOOL, tableId: PATH_ID, entries: { type: "array", items: OBJ, minItems: 1, maxItems: 500 },
    kind: { ...STR, enum: ["badge", "game_pass", "developer_product"] }, id: ID, text: { ...STR, maxLength: 4000 }, sourceLanguageCode: LANG,
    targetLanguageCodes: { type: "array", items: LANG, minItems: 1, maxItems: 50 }, cursor: CURSOR, ...KEY, ...BASE }, ["action"])), {
    languages: ["universeId"], set_languages: ["universeId", "add|remove"], source_language: ["universeId"], source_language_set: ["universeId", "languageCode"],
    name_description: ["universeId"], name_description_set: ["universeId", "languageCode", "name|description"], auto_status: ["universeId"], auto_set: ["universeId", "languageCode", "enabled"],
    table_get: ["tableId"], table_update: ["tableId", "entries"], localized_media: ["kind", "id"], translate_text: ["universeId", "text", "targetLanguageCodes"],
  })),

  mixed(needs(live("roxtra_experience_comms", "exp.experience_comms",
    'Tell players about a game. notify_user (Open Cloud key with user.user-notification:write: userId, messageId = a template id, parameters, launchData), notification templates: templates, template_create (name, content), '
    + 'template_update (templateId, name, content), template_archive (templateId). Update posts: update_history, update_filter (text), update_publish (text; refused if Roblox would filter it). '
    + 'Events: events, event_create (event: title, description, startTime, endTime, visibility, placeId...), event_update (eventId, event), event_delete (eventId). '
    + 'Example {"action":"update_publish","universeId":123,"text":"New map is live!","dryRun":true}.',
    obj({ action: action("notify_user", "templates", "template_create", "template_update", "template_archive", "update_history", "update_filter", "update_publish", "events", "event_create", "event_update", "event_delete"),
      universeId: ID, userId: ID, messageId: { ...STR, maxLength: 100 }, parameters: OBJ, launchData: { ...STR, maxLength: 200 }, name: { ...STR, maxLength: 200 }, content: { ...STR, maxLength: 500 },
      templateId: { ...STR, maxLength: 200 }, text: { ...STR, maxLength: 1000 }, eventId: PATH_ID, event: OBJ, ...PAGE, ...KEY, ...BASE }, ["action"])), {
    notify_user: ["universeId", "userId", "messageId"], templates: ["universeId"], template_create: ["universeId", "name", "content"], template_update: ["templateId", "name", "content"],
    template_archive: ["templateId"], update_history: ["universeId"], update_filter: ["text"], update_publish: ["universeId", "text"], events: ["universeId"],
    event_create: ["universeId", "event"], event_update: ["eventId", "event"], event_delete: ["eventId"],
  })),

  needs(live("roxtra_ownership_transfer", "exp.ownership_transfer",
    'Ownership transfers of an experience (universeId) or a community (groupId), cookie. Reads: eligibility (groupId), universe_eligibility, universe_details (universeId; owner only), groups (communities you may transfer to), '
    + 'latest (the current transfer), invalid_targets. Writes: start (currentCreatorType/Id = the owner now, targetCreatorType/Id = the new owner; User or Group), accept (a transfer sent to you), acknowledge (an expired one), cancel, reject. '
    + 'May need twoStepCode. dryRun:true shows the request. Example {"action":"start","universeId":123,"currentCreatorType":"User","currentCreatorId":1,"targetCreatorType":"Group","targetCreatorId":7,"dryRun":true}.',
    obj({ action: action("eligibility", "universe_eligibility", "universe_details", "groups", "latest", "invalid_targets", "start", "accept", "acknowledge", "cancel", "reject"),
      universeId: ID, groupId: ID, currentCreatorType: { ...STR, enum: ["User", "Group"] }, currentCreatorId: ID, targetCreatorType: { ...STR, enum: ["User", "Group"] }, targetCreatorId: ID, ...BASE }, ["action"])), {
    eligibility: ["groupId"], universe_eligibility: ["universeId"], universe_details: ["universeId"], latest: ["universeId^groupId"], invalid_targets: ["universeId^groupId"],
    start: ["universeId^groupId", "currentCreatorType", "currentCreatorId", "targetCreatorType", "targetCreatorId"], accept: ["universeId^groupId"], acknowledge: ["universeId^groupId"],
    cancel: ["universeId^groupId"], reject: ["universeId^groupId"],
  }),
];
export const UNTRUSTED = DEFS.map((d) => d.tool.name);
export const HELP = [["Experiences and developer", /^roxtra_(experience|experience_media|places|game_store|collaborators|localization|experience_comms|ownership_transfer)$/]];
