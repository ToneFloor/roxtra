// Area tools (scripts/mcp.mjs spreads these). DEFS: tool definitions (tools/shared.mjs live/local/needs).
// UNTRUSTED: names of tools whose results carry user-written text. HELP: [group title, regex on tool names] for roxtra_help.
// Part A, create and sell. Cookie actions run in the browser worker (src/background/mcpCreate.ts); Open Cloud key actions
// of roxtra_cloud_assets and roxtra_creator_store run here (scripts/oc/create.mjs).
import { BOOL, CURSOR, FILE, FORCE, ID, PATH_ID, PATH_STR, ROBUX, STR, STR0, TWO_STEP, action, live, needs, obj } from "./shared.mjs";
import { cloudAssets, creatorStore } from "../oc/create.mjs";

const IDS = { type: "array", items: ID, minItems: 1, maxItems: 100 };
const NAME = { ...STR, maxLength: 100 }, DESC = { ...STR0, maxLength: 1000 }, TOKEN = { ...STR, maxLength: 200 };
const LIMIT = { type: "integer", minimum: 1, maximum: 100 };
const DRY = BOOL;
const SALE = { ...STR, enum: ["ShopAndAllExperiences", "ExperiencesOnly", "ShopOnly", "ShopAndPlaces"] };
const TIME = { ...STR, maxLength: 40 };
const KEY = { ...STR, maxLength: 100 };
const UNKNOWN = "If Roblox gives no clear answer the same call is refused with unknown_outcome: check what the error names, and pass force:true only if it did not go through.";

const upload = live("roxtra_upload", "create.upload",
  'Upload clothing (Shirt, Pants, Tshirt), images, decals or audio with Creator Hub\'s own upload (cookie). Actions: preflight (group access, ID verification, live fee, file check; costs nothing), upload (clothing needs an ID-verified account and SPENDS the fee: 80 Robux, not refunded if moderation rejects it; images, decals and audio: expectedFee 0; pass expectedFee from preflight; the same file to the same creator within 24 h returns the earlier job instead of paying again), status (always check it: only here does Roblox confirm the item and the paid fee, or refuse the upload; jobId, operationId or assetId -> assetId and its moderation state (sellable once it passes); wait up to 45 s; assetIds for a batch; give one of the four). Shirt and Pants images must be 585x559. upload with dryRun needs no expectedFee and returns the live fee. ' + UNKNOWN + ' Example {"action":"upload","groupId":7,"assetType":"Shirt","file":"C:/art/shirt.png","name":"Red Shirt","expectedFee":80}.',
  obj({ action: action("preflight", "upload", "status"), assetType: { ...STR, enum: ["Shirt", "Pants", "Tshirt", "Image", "Decal", "Audio"] }, groupId: ID, file: FILE,
    name: NAME, description: DESC, expectedFee: ROBUX, force: FORCE, jobId: PATH_ID, operationId: PATH_ID, assetId: ID, assetIds: IDS,
    wait: { type: "integer", minimum: 0, maximum: 45 }, twoStepCode: TWO_STEP, dryRun: DRY }, ["action"]));

const listing = live("roxtra_listing", "create.listing",
  'Sell an item that passed moderation (assetId or bundleId, never both): quote (publish access, price floor, publishing fee, regional prices, commission; costs nothing), publish (SPENDS the publishing fee, an advance returned through sales: pass expectedFee from quote; price must be at least the floor; groupId for a community item), get (listing, catalog price, thumbnail; expectPrice flags drift), update (only the fields given: onSale, price, isFree, limitPerUser, resellable, regionalPricing, saleLocation, onSaleTime/offSaleTime; going on sale or changing the price needs expectedPrice = the current price from get), unschedule, rename (name/description), restock_quote and restock (quantity to add; restock SPENDS: expectedFee), bulk_update (assetTypes + raw payload, group-wide; priceInRobux needs the same expectedPrice, and turning on resale is permanent: resaleForever:true), delist_permanently (never sellable again; "off sale" is update onSale:false). Every write takes dryRun, which needs no expectedFee or expectedPrice and returns the live one. ' + UNKNOWN + ' A forced restock repeats the same total, never a second increment. Example {"action":"publish","assetId":123,"groupId":7,"price":15,"expectedFee":10}.',
  obj({ action: action("quote", "publish", "get", "update", "unschedule", "rename", "restock_quote", "restock", "bulk_update", "delist_permanently"),
    assetId: ID, bundleId: ID, groupId: ID, price: ROBUX, expectedFee: ROBUX, expectedPrice: ROBUX, expectPrice: ROBUX, isFree: BOOL, onSale: BOOL,
    limited: BOOL, quantity: ID, limitPerUser: ROBUX, resellable: BOOL, resaleForever: BOOL, regionalPricing: BOOL, saleLocation: SALE,
    placeIds: { type: "array", items: ID, minItems: 1, maxItems: 50 }, name: NAME, description: DESC, onSaleTime: TIME, offSaleTime: TIME,
    assetTypes: { type: "array", items: { ...STR, maxLength: 40 }, minItems: 1, maxItems: 20 }, payload: { type: "object" }, force: FORCE, twoStepCode: TWO_STEP, dryRun: DRY }, ["action"]));

const creations = live("roxtra_creations", "create.creations",
  'Browse and organise created items (cookie). Actions: list (assetType name such as Shirt, or all items by creator; groupId; cursor), details (assetIds), folders, folder_create (name, folderId = parent), folder_rename, folder_delete, folder_items, folder_add, folder_remove (folderId, assetIds), prefs_get, prefs_set, prefs_clear (default publishing preferences; a price change needs expectedPrice = the current default), bundle_quote, bundle_create (SPENDS the creation fee: expectedFee; bundleType, name, assetIds), bundle_status (creationStatusId), violations (rejected items; assetId filters), appeal_eligibility and appeal_item (violationId or assetId, not both; appealType appeal|fixed; message), appeal_status and appeal_metadata (content-label appeals: assetId, metadataAppealType). Writes take dryRun (bundle_create then needs no expectedFee). bundle_create: ' + UNKNOWN.replace("If", "if") + ' Example {"action":"appeal_item","assetId":123,"message":"This shirt has no logo.","dryRun":true}.',
  obj({ action: action("list", "details", "folders", "folder_create", "folder_rename", "folder_delete", "folder_items", "folder_add", "folder_remove",
    "prefs_get", "prefs_set", "prefs_clear", "bundle_quote", "bundle_create", "bundle_status", "violations", "appeal_eligibility", "appeal_item", "appeal_status", "appeal_metadata"),
  groupId: ID, assetType: { ...STR, maxLength: 40 }, archived: BOOL, limit: LIMIT, cursor: CURSOR, assetIds: IDS, assetId: ID, bundleId: ID, folderId: PATH_ID,
  name: NAME, description: DESC, price: ROBUX, expectedPrice: ROBUX, saleLocation: SALE, isFree: BOOL, regionalPricing: BOOL, autoPublish: BOOL, limited: BOOL,
  bundleType: { ...STR, enum: ["Body", "DynamicHead", "Shoes", "AvatarAnimations"] }, assetQuantities: { type: "object" }, expectedFee: ROBUX, creationStatusId: PATH_ID,
  violationId: PATH_ID, force: FORCE, appealType: { ...STR, enum: ["appeal", "fixed"] }, message: DESC, optOutOfMessages: BOOL, metadataAppealType: { type: "integer", minimum: 0, maximum: 100 },
  twoStepCode: TWO_STEP, dryRun: DRY }, ["action"]));

const badge = { ...live("roxtra_badge", "create.badge",
  'Create and edit an experience\'s badges (cookie). Actions: quota (free badges left today and the create fee), create (universeId, name, description, file = icon image; SPENDS 100 Robux once the free quota is used: pass expectedFee from quota; paymentSource User|Group), update (badgeId: name, description, enabled), icon (badgeId, file), reorder (universeId, badgeIds in the new order, optional upperBound/lowerBound badge ids), delete_owned (removes a badge from this account\'s own inventory). Writes take dryRun (create then needs no expectedFee). create: ' + UNKNOWN.replace("If", "if") + ' Example {"action":"create","universeId":123,"name":"Winner","file":"C:/art/badge.png","expectedFee":0}.',
  obj({ action: action("quota", "create", "update", "icon", "reorder", "delete_owned"), universeId: ID, badgeId: ID, name: { ...STR, maxLength: 50 }, description: DESC,
    file: FILE, expectedFee: ROBUX, paymentSource: { ...STR, enum: ["User", "Group"] }, enabled: BOOL, badgeIds: IDS, upperBound: ID, lowerBound: ID, force: FORCE, twoStepCode: TWO_STEP, dryRun: DRY }, ["action"])),
fileKind: () => "Image" };

const cloudAssetsDef = { ...live("roxtra_cloud_assets", "create.cloud_assets",
  'Open Cloud asset work. With a saved API key (apiKeyId, or the first fitting key of groupId or your user): upload (file, assetType Decal|Image|Audio|Model|Animation|Video|Mesh, name; files over 20 MB, video up to 3.75 GB, go in 5 MB parts; expectedFee is the fee you agree to, 0 when left out; Roblox refuses any other; after an unknown_outcome check the items first, then force:true), operation (operationId), get (readMask), update (name, description, or file = a new .fbx for a Model), rollback (version), archive, restore, download (savePath: saves the file and returns its path; an existing file is refused unless overwrite:true; dryRun only shows the destination), quotas (userId), generate_speech (universeId, text). With the browser login: dependencies, deep_copy, deep_copy_status, audio_metadata, share_get, share_grant, share_revoke (subjectType User|Group|Universe, subjectId, permission Use|Edit), package_notes, set_package_note (version, message), packages (universeId). Writes take dryRun. Example {"action":"upload","assetType":"Image","file":"C:/art/logo.png","name":"Logo","userId":15}.',
  obj({ action: action("upload", "operation", "get", "update", "rollback", "archive", "restore", "download", "quotas", "generate_speech",
    "dependencies", "deep_copy", "deep_copy_status", "audio_metadata", "share_get", "share_grant", "share_revoke", "package_notes", "set_package_note", "packages"),
  apiKeyId: KEY, groupId: ID, userId: ID, assetId: ID, assetIds: IDS, file: FILE, assetType: { ...STR, enum: ["Decal", "Image", "Audio", "Model", "Animation", "Video", "Mesh"] },
  name: NAME, description: DESC, expectedFee: ROBUX, operationId: PATH_ID, readMask: { ...STR, maxLength: 300 }, version: ID, savePath: PATH_STR, overwrite: BOOL, force: FORCE, universeId: ID,
  text: { ...STR, maxLength: 2000 }, speechStyle: { type: "object" }, subjectType: { ...STR, enum: ["User", "Group", "Universe"] }, subjectId: ID,
  permission: { ...STR, enum: ["Use", "Edit"] }, withDependencies: BOOL, message: DESC, limit: LIMIT, cursor: CURSOR, twoStepCode: TWO_STEP, dryRun: DRY }, ["action"])),
run: cloudAssets };

const creatorStoreDef = { ...live("roxtra_creator_store", "create.creator_store",
  'Creator Store listings. With a saved API key: get (assetId), publish (assetId, assetType Model|Plugin|Audio|Decal|MeshPart|Video|FontFamily, priceCents, default 0 = free; only for an asset never listed before), update (priceCents needs expectedPrice = the current price in cents from get, or dryRun to see it; published true|false). With the browser login: search (query, category, cursor), seller_ledger (balance|payments|payouts). Paid listings need seller onboarding and ID verification. Writes take dryRun. Example {"action":"update","assetId":123,"published":false}.',
  obj({ action: action("get", "publish", "update", "search", "seller_ledger"), apiKeyId: KEY, groupId: ID, userId: ID, assetId: ID,
    assetType: { ...STR, enum: ["Model", "Plugin", "Audio", "Decal", "MeshPart", "Video", "FontFamily"] }, priceCents: { type: "integer", minimum: 0, maximum: 100_000_000 },
    expectedPrice: { type: "integer", minimum: 0, maximum: 100_000_000 }, published: BOOL, query: { ...STR, maxLength: 200 },
    category: { ...STR, enum: ["Model", "Plugin", "Audio", "Decal", "MeshPart", "Video", "FontFamily"] }, ledger: { ...STR, enum: ["balance", "payments", "payouts"] },
    limit: LIMIT, cursor: CURSOR, dryRun: DRY }, ["action"])),
run: creatorStore };

const ASSET = "assetId^bundleId", FEE = "expectedFee|dryRun";
export const DEFS = [
  needs(upload, { preflight: ["assetType"], upload: ["assetType", "file", "name", FEE], status: ["jobId^operationId^assetId^assetIds"] }),
  needs(listing, { quote: [ASSET], publish: [ASSET, FEE], get: [ASSET], update: [ASSET], unschedule: [ASSET], rename: [ASSET, "name|description"],
    restock_quote: [ASSET, "quantity"], restock: [ASSET, "quantity", FEE], bulk_update: ["assetTypes", "payload"], delist_permanently: [ASSET] }),
  needs(creations, { details: ["assetIds"], folder_create: ["name"], folder_rename: ["folderId", "name"], folder_delete: ["folderId"], folder_items: ["folderId"],
    folder_add: ["folderId", "assetIds"], folder_remove: ["folderId", "assetIds"], bundle_quote: ["bundleType", "name", "assetIds"],
    bundle_create: ["bundleType", "name", "assetIds", FEE], bundle_status: ["creationStatusId"], appeal_eligibility: ["violationId^assetId"],
    appeal_item: ["violationId^assetId"], appeal_status: [ASSET, "metadataAppealType"], appeal_metadata: [ASSET, "metadataAppealType"] }),
  needs(badge, { quota: ["universeId"], create: ["universeId", "name", FEE], update: ["badgeId"], icon: ["badgeId", "file"], reorder: ["universeId", "badgeIds"], delete_owned: ["badgeId"] }),
  needs(cloudAssetsDef, { upload: ["file", "assetType", "name"], operation: ["operationId"], get: ["assetId"], update: ["assetId"], rollback: ["assetId", "version"],
    archive: ["assetId"], restore: ["assetId"], download: ["assetId", "savePath"], generate_speech: ["universeId", "text"], dependencies: ["assetId"], deep_copy: ["assetId"],
    deep_copy_status: ["assetId"], audio_metadata: ["assetId^assetIds"], share_get: ["assetId"], share_grant: ["assetId^assetIds", "subjectType", "subjectId"],
    share_revoke: ["assetId", "subjectType", "subjectId"], package_notes: ["assetId"], set_package_note: ["assetId", "version", "message"], packages: ["universeId"] }),
  needs(creatorStoreDef, { get: ["assetId"], publish: ["assetId", "assetType"], update: ["assetId"] }),
];
export const UNTRUSTED = ["roxtra_upload", "roxtra_listing", "roxtra_creations", "roxtra_cloud_assets", "roxtra_creator_store", "roxtra_badge"];
export const HELP = [["Create and sell (uploads, listings, creations, badges, Creator Store)", /^roxtra_(upload|listing|creations|cloud_assets|creator_store|badge)$/]];
