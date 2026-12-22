// A valid call for every action of the 40 full-control tools, and a Roblox that answers it. From 0.8.0's mcp-dispatch.test.mjs.
import { join } from "node:path";

export const UUID = "11111111-2222-3333-4444-555555555555";
/** One object that answers most lookups, so dry runs get past them. */
export const RICH = { id: 1, userId: 1, name: "n", displayName: "n", description: "d", price: 10, robux: 1000, priceInRobux: 10, priceFloorInRobux: 1, publishingFeeInRobux: 0, priceFloor: 1, canAfford: true, balance: 1000, cost: 0,
  owner: { id: 1, userId: 1, type: "User" }, creator: { id: 1, type: "User", name: "n" }, data: [], items: [], permissions: {}, status: "x", location: "https://assetdelivery.roblox.com/v1/file",
  restockingFeeInRobux: 5, priceInformation: { defaultPriceInRobux: 10 }, basePrice: { quantity: { significand: 299, exponent: -2 } }, groupMemberships: [{ path: "groups/5/memberships/m1" }], usersGroupPayoutEligibility: { 2: "Eligible" },
  decision: { isEligible: true }, canProceedToCashout: true, minRobuxToCashOut: 1, maxRobuxCanCashOut: 1000, eligibleRobux: 1000, shouldDisplayEffectiveO18Robux: false, robuxAt35WatermarkRobux: 1000, robuxAt35ToUsdRate: 0.0035,
  game: { id: 5, rootPlace: { id: 5 } }, subscription: { active: true, price: 10 }, rootPlaceId: 5 };
const TEXT = ["abc", "5", UUID, "a".repeat(64), "2026-12-20", "2026-12-20T00:00:00Z", "https://example.com/hook", "123456", "a@b.co", "en-us", "#ffffff"];
const TASK = "universes/5/places/5/versions/1/luau-execution-sessions/s1/tasks/t1";
/** What some actions need beyond their required arguments, so the dry run gets as far as the request it would send. */
const OTHER = "22222222-3333-4444-5555-666666666666";
const perms = { permissions: [{ action: "Edit", subjectType: "User", subjectId: 2 }] }, hook = { url: "https://example.com/hook" };
const ARGS = {
  "listing publish": { price: 10 }, "listing update": { price: 12 }, "listing restock": { quantity: 20 }, "listing bulk_update": { assetTypes: ["Hat"], payload: { isForSale: false } },
  "badge update": { name: "b" }, "cloud_assets upload": { userId: 1 }, "cloud_assets update": { name: "b" }, "creator_store publish": { assetId: 6 }, "creator_store update": { priceCents: 499 },
  "experience update": { settings: { name: "b" } }, "experience place_update": { settings: { name: "b" } }, "experience geo_restriction_set": { restrictedCountries: ["FR"] },
  "places publish": { file: "place.rbxl" }, "game_store pass_update": { price: 12 }, "game_store product_update": { price: 12 }, "game_store subscription_update": { priceInRobux: 12 },
  "collaborators grant": perms, "collaborators revoke": perms, "collaborators change": perms, "experience_comms event_create": { event: { title: "t" } }, "experience_comms event_update": { event: { title: "t" } },
  "webhooks create": hook, "webhooks update": hook, "webhooks test": hook, "ads sponsor_create": { body: { dailyBidAmountInRobux: 5, startDate: "2030-01-01", endDate: "2030-01-03" } },
  "wallet devex_request": { firstName: "a", lastName: "b", email: "a@b.co" }, "trades send": { userId: 2, give: [UUID], get: [OTHER] }, "trades counter": { give: [UUID], get: [OTHER] },
  "group_payouts one_time": { recipients: [{ userId: 2, amount: 5 }] }, "group_payouts set_recurring": { recipients: [{ userId: 2, percent: 5 }] }, "watch add": { itemType: "Asset", id: 6 }, "watch remove": { watchId: "w1" },
  "avatar body_colors": { bodyColors: Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((x) => [x + "Color", "#ffffff"])) },
  "avatar scales": { scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 } },
  "avatar thumbnail_camera": { thumbnails: [{ thumbnailType: 1, emoteAssetId: 0, camera: { fieldOfViewDeg: 30, yRotDeg: 0, distanceScale: 1 } }] },
  "outfits update": { name: "b" }, "outfits look_update": { name: "b" }, "profile promotion_channels_set": { twitter: "@b" }, "group_settings settings_set": { isApprovalRequired: true },
  "group_settings change_owner": { userId: 2, expectedNewOwnerId: 2, expectedGroupName: "n" }, "group_settings deactivate": { expectedGroupName: "n" }, "group_settings claim": { expectedGroupName: "n" },
};
/** Live reads whose answer needs its own shape. */
const LOOK = { assets: [{ id: 9 }], bodyColors: { headColor: "#ffffff" }, scales: { height: 1 }, scale: { height: 1 }, playerAvatarType: 3 };
export const DRY_ROUTES = [
  // new: what you wear and own is read whole before a change is shown
  [/avatar\.roblox\.com\/v4\/avatar(\?|$)/, { avatarModel: LOOK, avatarConfigurations: { emotes: [] } }], [/v4\/outfits\/\d+\/details/, { outfitModel: LOOK }],
  ["/Asset/9/is-owned", true], ["/is-owned", false],
  [/itemconfiguration[^?]*\/items\?/, { item: { name: "n", price: 10, saleStatus: 0, collectibleDetails: { collectibleItemId: UUID, totalQuantity: 10 } } }],
  ["free-badges-quota", 0],
  [/source-language/, { languageCode: "en" }],
  ["game-update-notifications/v1/filter", { isFiltered: false }],
  [/\/trades\/5$/, { status: "Open", participantAOffer: { user: { id: 1 }, robux: 0, items: [{ collectibleItemInstanceId: UUID }] }, participantBOffer: { user: { id: 2 }, robux: 0, items: [{ collectibleItemInstanceId: OTHER }] } }],
  [/resellable-instances/, { itemInstances: [{ collectibleInstanceId: UUID, collectibleProductId: UUID }] }],
  [/tradableItems/, { items: [{ instances: [{ collectibleItemInstanceId: UUID }, { collectibleItemInstanceId: OTHER }] }] }],
  [/\/resellers/, { data: [{ collectibleProductId: UUID, collectibleItemInstanceId: OTHER, seller: { sellerId: 2, sellerType: "User", name: "s" }, price: 10 }] }],
  ["catalog/items/details", { data: [{ id: 6, itemType: "Asset", name: "n", price: 10 }] }],
  ["v1/presence/users", { userPresences: [{ userId: 5, placeId: 5, gameId: UUID }] }],
  ["groups/configuration/metadata", { groupConfiguration: { cost: 100 }, groupNameChangeConfiguration: { cost: 100 } }],
  ["users/2/groups/roles", { data: [{ group: { id: 5 }, role: { rank: 1 } }] }],
  [/v2\/assets\/5\/details/, { AssetId: 5, Name: "n", IsForSale: true, PriceInRobux: 10, ProductId: 5, Creator: { CreatorTargetId: 2, CreatorType: "User", Name: "s" } }],
  [/universes\/5\/places/, { data: [{ id: 5, name: "n", universeId: 5 }] }],
];
/** A valid value for one argument, from its schema. */
export function sample(k, s) {
  if (k === "taskPath") return TASK;
  if (s.enum) return s.enum[0];
  if (s.type === "integer") return Math.min(s.maximum ?? 5, Math.max(s.minimum ?? 1, 5));
  if (s.type === "number") return Math.max(s.minimum ?? 1, 1);
  if (s.type === "boolean") return true;
  if (s.type === "array") return Array.from({ length: Math.max(1, s.minItems ?? 1) }, () => sample(k, s.items ?? { type: "string" }));
  if (s.type === "object") return s.properties ? Object.fromEntries((s.required ?? []).map((r) => [r, sample(r, s.properties[r])])) : { a: 1 };
  return TEXT.find((t) => t.length >= (s.minLength ?? 1) && t.length <= (s.maxLength ?? 1e4) && (!s.pattern || new RegExp(s.pattern).test(t))) ?? "abc";
}
/** The smallest valid call: required arguments, the first alternative of each need, and no expected price where dryRun stands in for it. */
export function dryArgs(def, action, work) {
  const P = def.schema.properties, args = { action, dryRun: true };
  for (const n of [...(def.schema.required ?? []).map((k) => [k]), ...(def.needs?.[action] ?? []).map((x) => x.split(/[|^]/))]) {
    if (n.includes("dryRun") || n.some((k) => k in args)) continue;
    args[n[0]] = /^(file|icon|image)$/i.test(n[0]) ? join(work, "shirt.png") : /^savePath$/.test(n[0]) ? join(work, "existing.bin") : sample(n[0], P[n[0]]);
  }
  Object.assign(args, ARGS[`${def.tool.name.slice(7)} ${action}`]);
  if (args.file === "place.rbxl") args.file = join(work, "place.rbxl");
  return args;
}
