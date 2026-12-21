// roxtra_buy.
import type { Payments } from "../../areas";
import { host } from "../../worker/host";
import { type Fetch, request } from "../../worker/roblox";
import { marketVerdict as verdict, priceGuard, priorSpend, type Spend, spend } from "../../worker/spend";
import { clampLimit, fail, type Failure, isFail, isObj, type Obj, onlyOne, posInt, qs, robux } from "../../worker/value";
import { ask, check, dry, get, idList, idOf, me, objectOf, pageSize, stop, str, type Tools, twoStep, userOr, uuid, wrong } from "../kit";
import { myCopy } from "./inventory";

type Found = ReturnType<Payments["offerFromAsset"]>;
type Offer = Extract<Found, { ok: true }>["offer"];
const CATALOG = "https://catalog.roblox.com", SALES = "https://apis.roblox.com/marketplace-sales/v1/item", PASSES = "https://apis.roblox.com/game-passes/v1/game-passes";
const kindOf = (p: Obj): "Asset" | "Bundle" => p.itemType === "Bundle" ? "Bundle" : "Asset";

const bought = (pending: boolean): Obj => pending ? { bought: false, pending: true, note: "Roblox has not finished this purchase. Do not buy again: is_owned shows when it is done." } : { bought: true };

const another = (kind: string, id: number, got: unknown): Failure => fail("bad_response", `Roblox answered about another item (${String(got ?? "no id")}) than ${kind} ${id}. Nothing was bought.`);
/** What Roblox sells right now, for exactly this id: ownership was checked for the asked one. A Failure instead of a throw: an open payment is looked at first. */
async function offerOf(kind: "Asset" | "Bundle" | "GamePass", id: number, f: Fetch): Promise<Offer | Failure> {
  const r = await ask(kind === "GamePass" ? `${PASSES}/${id}/product-info` : host().pay.detailsUrl(kind, id), f); if (!r.ok) return r;
  if (kind !== "GamePass") {
    const o = kind === "Bundle" ? host().pay.offerFromBundle(r.data) : host().pay.offerFromAsset(r.data);
    if (o.ok && o.offer.id !== id) return another(kind, id, o.offer.id);
    return o.ok ? o.offer : fail("not_buyable", o.reason === "limited" ? "This is a Limited: use buy_resale." : `Not buyable on the website (${o.reason}).`, { name: o.name });
  }
  const d = objectOf(r), c = isObj(d.Creator) ? d.Creator : {}, price = robux(d.PriceInRobux), productId = posInt(d.ProductId), sellerId = posInt(c.CreatorTargetId) ?? posInt(c.Id);
  const got = posInt(d.TargetId) ?? posInt(d.GamePassId) ?? posInt(d.AssetId); // TargetId is the pass id (read on Roblox, 2026-12-21; AssetId is 0). The other two in case it moves
  if (got !== id) return another("game pass", id, got);
  if (d.IsForSale !== true) return fail("not_buyable", "This game pass is off sale.");
  if (price === null || !productId || !sellerId) return fail("price_unknown", "Could not read the game pass price.");
  return { kind: "Asset", id, name: str(d.Name), price, sellerId, sellerType: c.CreatorType === "Group" ? "Group" : "User", sellerName: str(c.Name) || null, collectibleItemId: null, collectibleProductId: null, productId };
}
const oneTarget = (p: Obj) => { check(onlyOne(p, "collectibleItemId", "assetId")); check(onlyOne(p, "id", "ids", "gamePassId")); };
/** Limiteds moved to collectible ids: the old addresses by asset id answer 410 or end in January 2025. */
async function collectible(p: Obj, f: Fetch): Promise<string> {
  oneTarget(p);
  const given = uuid(p.collectibleItemId), asset = posInt(p.assetId);
  if (given || !asset) return given ?? wrong("Give collectibleItemId or assetId.");
  const d = await get(`https://economy.roblox.com/v2/assets/${asset}/details`, f);
  return uuid(isObj(d) ? d.CollectibleItemId : null) ?? stop("not_collectible", `Asset ${asset} has no collectibleItemId, so it is not a Limited and has no resellers or resale data.`);
}
const itemId = (p: Obj): string => { oneTarget(p); return uuid(p.collectibleItemId) ?? wrong("collectibleItemId must be a UUID."); };

export const buy: Tools[string] = {
  search: (p, f) => { oneTarget(p); return get(`${CATALOG}/v2/search/items/details${qs({ Keyword: p.keyword, CreatorType: p.creatorType, CreatorTargetId: p.creatorId, MinPrice: p.minPrice, MaxPrice: p.maxPrice, limit: pageSize(p.limit, [10, 28, 30, 50, 60, 100, 120], 30), cursor: p.cursor })}`, f); },
  details(p, f) {
    oneTarget(p);
    const itemType = kindOf(p), pass = posInt(p.gamePassId), ids = idList(p, "ids", 120), id = posInt(p.id);
    if (pass) return get(`${PASSES}/${pass}/product-info`, f);
    if (ids.length) return get(`${CATALOG}/v1/catalog/items/details`, f, { method: "POST", body: { items: ids.map((x) => ({ itemType, id: x })) } });
    return id ? get(`${CATALOG}/v1/catalog/items/${id}/details?itemType=${itemType}`, f) : wrong("Give id, ids or gamePassId.");
  },
  resellers: async (p, f) => get(`${SALES}/${await collectible(p, f)}/resellers${qs({ limit: clampLimit(p.limit, 25), cursor: p.cursor })}`, f),
  resale_data: async (p, f) => get(`${SALES}/${await collectible(p, f)}/resale-data`, f),
  owners: (p, f) => get(`https://inventory.roblox.com/v2/collectible-items/${itemId(p)}/owners${qs({ limit: pageSize(p.limit, [10, 25, 50, 100], 25), cursor: p.cursor, sortOrder: "Asc" })}`, f),
  is_owned: async (p, f) => { oneTarget(p); return get(host().pay.ownedUrl(await userOr(p, f), kindOf(p), idOf(p, "id")), f); },

  async buy(p, f) {
    oneTarget(p);
    const kind = p.gamePassId !== undefined ? "GamePass" : kindOf(p), id = posInt(p.gamePassId ?? p.id) ?? wrong("Give id (with itemType) or gamePassId.");
    const code = twoStep(p), uid = await me(f), since = Date.now();
    const [offer, owned] = await Promise.all([offerOf(kind, id, f), ask(host().pay.ownedUrl(uid, kind as "Asset", id), f)]);
    // the sale ids find a payment that was made by a raw request or from a page
    const s: Spend = { uid, since, kind: "buy", target: `${kind}:${id}`, check: "your inventory and roxtra_wallet transactions (transactionType Purchase).",
      ids: isFail(offer) ? {} : { ...(offer.collectibleItemId ? { item: offer.collectibleItemId } : {}), ...(offer.productId ? { product: offer.productId } : {}) } };
    const prior = await priorSpend(s, p, async () => owned.ok && owned.data === true ? { bought: true, alreadyOwned: true } : null);
    if (prior) return prior;
    if (isFail(offer)) return offer;
    check(priceGuard(offer.price, p.expectedPrice, "price", p.dryRun));
    if (!owned.ok) return owned;
    if (owned.data === true) return { bought: false, alreadyOwned: true };
    if (owned.data !== false) stop("bad_response", "Could not read whether you own this. Nothing was bought.");
    const quote = { name: offer.name, price: offer.price, sellerId: offer.sellerId, sellerType: offer.sellerType };
    if (p.dryRun === true) { const q = host().pay.purchaseRequest(offer, uid, crypto.randomUUID()); return dry("POST", q.url, q.body, { quote }); }
    const x = await spend({ ...s, quote: offer.price }, p, (token) => { const q = host().pay.purchaseRequest(offer, uid, token); return request(q.url, { method: "POST", body: q.body, ...code }, f); }, verdict);
    return x.ok ? { ...bought(x.pending), ...quote } : x;
  },

  async buy_resale(p, f) {
    const item = itemId(p), code = twoStep(p), uid = await me(f);
    const s: Spend = { uid, since: Date.now(), kind: "buy_resale", target: item, check: "roxtra_inventory resellable_copies and roxtra_wallet transactions (transactionType Purchase)." };
    // Keyed by the item, not the copy: the next cheapest listing is another copy, so buying that would be a second purchase.
    const prior = await priorSpend(s, p, async (job) => { await myCopy(item, str(job.ids?.instance), uid, f); return { bought: true, collectibleItemInstanceId: job.ids?.instance }; });
    if (prior) return prior;
    const l = host().pay.cheapestListing(await get(`${SALES}/${item}/resellers?limit=100`, f)) ?? stop("not_buyable", "No resale listing right now. Nothing was bought.");
    check(priceGuard(l.price, p.expectedPrice, "cheapest resale price", p.dryRun));
    if (p.expectedSellerId !== undefined && l.sellerId !== p.expectedSellerId) stop("price_changed", `The cheapest seller is now ${l.sellerId}, not ${p.expectedSellerId}. Nothing was bought.`);
    const quote = { price: l.price, sellerId: l.sellerId, collectibleItemInstanceId: l.collectibleItemInstanceId };
    if (p.dryRun === true) { const q = host().pay.resaleRequest(item, l, uid, crypto.randomUUID()); return dry("POST", q.url, q.body, { quote }); }
    const x = await spend({ ...s, quote: l.price, ids: { instance: l.collectibleItemInstanceId } }, p, (token) => { const q = host().pay.resaleRequest(item, l, uid, token); return request(q.url, { method: "POST", body: q.body, ...code }, f); }, verdict);
    return x.ok ? { ...bought(x.pending), ...quote } : x;
  },
};
