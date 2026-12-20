// Part D tools: wallet, trades, buying, inventory, private servers, group payouts, watches and favorites.
// All run in the browser worker as op "eco.<name>" (cookie login), except inventory cloud_list and the DevEx password read (node side).
import { readFileSync } from "node:fs";
import { BOOL, CURSOR, FORCE, ID, INT, PATH_STR, ROBUX, STR, TWO_STEP, action, live, needs, obj } from "./shared.mjs";
import { ocRequest, pickKey } from "../oc/request.mjs";

const UUID = { ...STR, pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$" };
const UUIDS = { type: "array", items: UUID, minItems: 0, maxItems: 40 };
const IDS = { type: "array", items: ID, minItems: 1, maxItems: 100 };
const LIMIT = { ...INT, maximum: 100 }, PAGES = { ...INT, maximum: 10 };
const ITEM = { ...STR, enum: ["Asset", "Bundle"] };
const DRY = { dryRun: BOOL }, SPEND = { twoStepCode: TWO_STEP, force: FORCE, ...DRY };
const OPEN = " An unknown_outcome answer means it may have gone through: check what the error names, and pass force:true only if it did not.";

const wallet = needs(live("roxtra_wallet", "eco.wallet",
  "Robux, transactions and DevEx. Reads: balance, transactions (transactionType Sale|Purchase|...), totals (timeFrame Day|Week|Month|Year); pass groupId for a community's. "
  + "sales_by_item (Sale rows grouped by item and day, user or groupId), devex_info (eligibility, cashable Robux = the lowest of balance, eligible Robux and Roblox's limit, rate, cash value of robux), premium. "
  + "devex_request cashes Robux out for real money: pass expectedRobux and expectedCash (USD) exactly as devex_info showed them, your DevEx name and email, "
  + "and passwordFile (a local file holding your Roblox password; Roblox requires it, it never enters the chat). dryRun shows the quote first (no expected values needed)." + OPEN,
  obj({
    action: action("balance", "transactions", "totals", "sales_by_item", "devex_info", "premium", "devex_request"),
    groupId: ID, transactionType: { ...STR, maxLength: 40 }, timeFrame: { ...STR, enum: ["Day", "Week", "Month", "Year"] },
    limit: LIMIT, pages: PAGES, cursor: CURSOR, robux: ID, expectedRobux: ID, expectedCash: { type: "number", minimum: 0 },
    firstName: { ...STR, maxLength: 100 }, lastName: { ...STR, maxLength: 100 }, email: { ...STR, maxLength: 254 }, passwordFile: PATH_STR, ...SPEND,
  }, ["action"])),
{ devex_request: ["expectedRobux|dryRun", "expectedCash|dryRun", "firstName", "lastName", "email", "passwordFile|dryRun"] });
// The password goes from a local file straight to the worker: never through the chat, a job or a log.
wallet.run = async (args, ctx) => {
  if (args.action !== "devex_request" || args.dryRun === true) return ctx.bridge(wallet.op, args);
  const { passwordFile, ...rest } = args;
  let password;
  try { password = readFileSync(passwordFile, "utf8").replace(/^\uFEFF|\r?\n$/g, ""); } catch { return { ok: false, code: "bad_file", error: "Could not read passwordFile." }; }
  if (!password || password.length > 200 || /[\r\n]/.test(password)) return { ok: false, code: "bad_file", error: "passwordFile must hold only your Roblox password on one line." };
  return ctx.bridge(wallet.op, { ...rest, password });
};

const OFFER = { userId: ID, give: UUIDS, get: UUIDS, robuxGive: ROBUX, robuxGet: ROBUX };
const trades = needs(live("roxtra_trades", "eco.trades",
  "Trades (Premium needed to trade). Reads: list/count (tradeType Inbound|Outbound|Completed|Inactive), get (both sides with Rolimons value and RAP), "
  + "can_trade (userId = can trade with them), tradable_items (userId, default you), values (Rolimons by assetIds), value_settings_get. "
  + "Writes: send (userId, give/get = collectibleItemInstanceIds, robuxGive/robuxGet; ownership re-checked), counter (tradeId + the same), "
  + "accept (tradeId + give/get/robuxGive/robuxGet exactly as get showed them: refuses trade_changed on any difference), decline, cancel (declines your outbound trade), "
  + "value_settings_set (tradeValue None|Low|Medium|High). Writes take twoStepCode when Roblox asks.",
  obj({
    action: action("list", "count", "get", "can_trade", "tradable_items", "values", "value_settings_get", "send", "counter", "accept", "decline", "cancel", "value_settings_set"),
    tradeType: { ...STR, enum: ["Inbound", "Outbound", "Completed", "Inactive"] }, tradeId: ID, assetIds: IDS, ...OFFER,
    tradeValue: { ...STR, enum: ["None", "Low", "Medium", "High"] }, limit: LIMIT, cursor: CURSOR, twoStepCode: TWO_STEP, ...DRY,
  }, ["action"])),
{ list: ["tradeType"], count: ["tradeType"], get: ["tradeId"], values: ["assetIds"], send: ["userId"], counter: ["tradeId"],
  accept: ["tradeId", "give|dryRun", "get|dryRun", "robuxGive|dryRun", "robuxGet|dryRun"], decline: ["tradeId"], cancel: ["tradeId"], value_settings_set: ["tradeValue"] });

const buy = needs(live("roxtra_buy", "eco.buy",
  "Catalog and buying. Reads: search (keyword, creatorType/creatorId, minPrice/maxPrice), details (itemType Asset|Bundle + id or ids; gamePassId), "
  + "resellers / resale_data (collectibleItemId, or assetId for a classic Limited), owners (collectibleItemId), is_owned (itemType + id, userId default you). "
  + "Writes spend Robux: buy (itemType + id, or gamePassId; expectedPrice = the price details showed), buy_resale (collectibleItemId + expectedPrice of the cheapest "
  + "listing, optional expectedSellerId). Both re-read the live price and refuse price_changed on any difference; dryRun shows the quote and exact request (no expectedPrice needed)." + OPEN,
  obj({
    action: action("search", "details", "resellers", "resale_data", "owners", "is_owned", "buy", "buy_resale"),
    keyword: { ...STR, maxLength: 100 }, creatorType: { ...STR, enum: ["User", "Group"] }, creatorId: ID, minPrice: ROBUX, maxPrice: ROBUX,
    itemType: ITEM, id: ID, ids: IDS, gamePassId: ID, assetId: ID, collectibleItemId: UUID, userId: ID,
    expectedPrice: ROBUX, expectedSellerId: ID, limit: LIMIT, cursor: CURSOR, ...SPEND,
  }, ["action"])),
{ details: ["id^ids^gamePassId"], resellers: ["collectibleItemId^assetId"], resale_data: ["collectibleItemId^assetId"], owners: ["collectibleItemId"],
  is_owned: ["itemType", "id"], buy: ["id^gamePassId", "expectedPrice|dryRun"], buy_resale: ["collectibleItemId", "expectedPrice|dryRun"] });

const inventory = needs(live("roxtra_inventory", "eco.inventory",
  "Inventory. Reads: list (assetTypeId, userId default you), collectibles (Limiteds with RAP), can_view, resellable_copies (collectibleItemId: your copies, "
  + "price floor and fee), cloud_list (Open Cloud key; userId, filter). Writes: sell (collectibleItemId + instanceId + price + minPrice: refuses below minPrice "
  + "or Roblox's floor), unsell, delete_item (assetId; removes it from your inventory for good), collection_add / collection_remove (itemType + id). "
  + "sell/unsell take twoStepCode when Roblox asks.",
  obj({
    action: action("list", "collectibles", "can_view", "resellable_copies", "cloud_list", "sell", "unsell", "delete_item", "collection_add", "collection_remove"),
    userId: ID, assetTypeId: ID, collectibleItemId: UUID, instanceId: UUID, price: ID, minPrice: ID, assetId: ID, itemType: ITEM, id: ID,
    filter: { ...STR, maxLength: 500 }, apiKeyId: STR, limit: LIMIT, cursor: CURSOR, twoStepCode: TWO_STEP, ...DRY,
  }, ["action"])),
{ list: ["assetTypeId"], resellable_copies: ["collectibleItemId"], cloud_list: ["userId"], sell: ["collectibleItemId", "instanceId", "price", "minPrice"],
  unsell: ["collectibleItemId", "instanceId"], delete_item: ["assetId"], collection_add: ["itemType", "id"], collection_remove: ["itemType", "id"] });
// cloud_list uses a saved Open Cloud key from this process; every other action runs in the worker.
inventory.run = async (args, ctx) => {
  if (args.action !== "cloud_list") return ctx.bridge(inventory.op, args);
  const key = pickKey({ apiKeyId: args.apiKeyId, scope: "user.inventory-item", op: "read" });
  const r = await ocRequest(key, { path: `/cloud/v2/users/${args.userId}/inventory-items`, query: { maxPageSize: args.limit ?? 100, pageToken: args.cursor, filter: args.filter },
    scope: "user.inventory-item", op: "read" });
  return { ok: true, data: r.data };
};

const privateServers = needs(live("roxtra_private_servers", "eco.private_servers",
  "Private servers. Reads: list_game (placeId), list_mine (tab 0|1), get (privateServerId: settings, subscription, link). Writes: create (universeId + name + "
  + "expectedPrice: Roblox refuses if the price differs), update (name and/or active), rotate_link (new join link), access (friendsAllowed, usersToAdd, usersToRemove), "
  + "subscription (active; turning renewal on needs expectedPrice = the live renewal price)." + OPEN,
  obj({
    action: action("list_game", "list_mine", "get", "create", "update", "rotate_link", "access", "subscription"),
    placeId: ID, universeId: ID, privateServerId: ID, tab: { type: "integer", minimum: 0, maximum: 1 }, name: { ...STR, maxLength: 50 }, active: BOOL,
    friendsAllowed: BOOL, usersToAdd: IDS, usersToRemove: IDS, expectedPrice: ROBUX, cursor: CURSOR, ...SPEND,
  }, ["action"])),
{ list_game: ["placeId"], get: ["privateServerId"], create: ["universeId", "name", "expectedPrice|dryRun"], update: ["privateServerId", "name|active"],
  rotate_link: ["privateServerId"], access: ["privateServerId", "friendsAllowed|usersToAdd|usersToRemove"], subscription: ["privateServerId", "active"] });

const RECIPIENTS = { type: "array", minItems: 1, maxItems: 20, items: obj({ userId: ID, amount: ID, percent: { type: "integer", minimum: 0, maximum: 100 } }, ["userId"]) };
const payouts = needs(live("roxtra_group_payouts", "eco.group_payouts",
  "Community payouts. Reads: restriction, eligibility (userIds), recurring_get. Writes move Robux: one_time (recipients [{userId, amount}] + expectedTotal = the sum; "
  + "funds and eligibility are checked first, dryRun shows them), set_recurring (recipients [{userId, percent}]: merged into the current split, percent 0 removes one; replaceAll:true "
  + "replaces the whole list). Recipients usually need about 14 days in the community. twoStepCode when Roblox asks." + OPEN,
  obj({
    action: action("restriction", "eligibility", "recurring_get", "one_time", "set_recurring"),
    groupId: ID, userIds: IDS, recipients: RECIPIENTS, expectedTotal: ID, replaceAll: BOOL, ...SPEND,
  }, ["action", "groupId"])),
{ eligibility: ["userIds"], one_time: ["recipients", "expectedTotal|dryRun"], set_recurring: ["recipients"] });

const watch = needs(live("roxtra_watch", "eco.watch",
  "Remembered watches; schedule re-checks with room-cli wake or a loop. add (kind item: itemType + id, catalog price and sale state; kind asset: assetId, your asset's "
  + "moderation status; kind trades: the inbound trade inbox), list, remove (watchId), check (re-reads every watch and returns only what changed since the last check; dryRun keeps the old baseline).",
  obj({ action: action("add", "list", "remove", "check"), kind: { ...STR, enum: ["item", "asset", "trades"] }, itemType: ITEM, id: ID, assetId: ID, watchId: { ...STR, maxLength: 60 }, ...DRY }, ["action"])),
{ add: ["kind"], remove: ["watchId"] });

const favorites = needs(live("roxtra_favorites", "eco.favorites",
  "Favorites, votes and follows as the active account. Reads: item_get (itemType + id), game_get, vote_get, follow_get (universeId). Writes: item_add, item_remove, "
  + "game_favorite, game_unfavorite, vote (vote true = like, false = dislike, null = clear), follow_game, unfollow_game.",
  obj({
    action: action("item_get", "item_add", "item_remove", "game_get", "game_favorite", "game_unfavorite", "vote_get", "vote", "follow_get", "follow_game", "unfollow_game"),
    itemType: ITEM, id: ID, universeId: ID, vote: { type: "boolean", nullable: true }, ...DRY,
  }, ["action"])),
{ item_get: ["itemType", "id"], item_add: ["itemType", "id"], item_remove: ["itemType", "id"], game_get: ["universeId"], game_favorite: ["universeId"],
  game_unfavorite: ["universeId"], vote_get: ["universeId"], vote: ["universeId", "vote"], follow_get: ["universeId"], follow_game: ["universeId"], unfollow_game: ["universeId"] });

export const DEFS = [wallet, trades, buy, inventory, privateServers, payouts, watch, favorites];
// Item names, descriptions, seller and trade partner names, server names come from Roblox users.
export const UNTRUSTED = ["roxtra_wallet", "roxtra_trades", "roxtra_buy", "roxtra_inventory", "roxtra_private_servers", "roxtra_group_payouts", "roxtra_watch", "roxtra_favorites"];
export const HELP = [["Economy, trades and buying", /^roxtra_(wallet|trades|buy|inventory|private_servers|group_payouts|watch|favorites)$/]];
