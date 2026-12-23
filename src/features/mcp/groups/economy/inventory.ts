// roxtra_inventory.
import type { Fetch } from "../../worker/roblox";
import { floorGuard } from "../../worker/spend";
import { clampLimit, type Obj, posInt, qs } from "../../worker/value";
import { type Action, ask, check, get, idOf, me, num, objectOf, pages, pageSize, send, stop, type Tools, twoStep, userOr, uuid, wrong } from "../kit";

const INV = "https://inventory.roblox.com", SALES = "https://apis.roblox.com/marketplace-sales/v1/item";

/** Your copy of a Limited, or stops. */
export async function myCopy(item: string, instance: string, uid: number, f: Fetch): Promise<Obj> {
  const { rows, nextCursor } = await pages(`${SALES}/${item}/resellable-instances${qs({ ownerType: "User", ownerId: uid, limit: 100 })}`, f, 5, "", "itemInstances");
  // Roblox's item page reads collectibleInstanceId here (ItemDetailsLimitedInventory.js); the older name is accepted too
  const id = uuid(instance);
  return (id && rows.find((x) => uuid(x.collectibleInstanceId ?? x.collectibleItemInstanceId) === id)) || (nextCursor
    ? stop("lookup_failed", `That copy is not among the ${rows.length} of yours that could be read, and you have more. Nothing was changed. Try again in a minute, or do it on roblox.com.`)
    : stop("not_owned", "You do not own that copy (or it cannot be resold). Nothing was changed."));
}
const page = (p: Obj): string => qs({ limit: pageSize(p.limit, [10, 25, 50, 100], 25), sortOrder: "Desc", cursor: p.cursor });

/** Put a copy on sale, or take it off. */
const listing = (onSale: boolean): Action => async (p, f) => {
  const item = uuid(p.collectibleItemId), inst = uuid(p.instanceId); if (!item || !inst) return wrong("collectibleItemId and instanceId must be UUIDs.");
  twoStep(p);
  const uid = await me(f), copy = await myCopy(item, inst, uid, f);
  const collectibleProductId = uuid(copy.collectibleProductId) ?? stop("bad_response", "Roblox did not return this copy's product id. Nothing was changed.");
  const url = `${SALES}/${item}/instance/${inst}/resale`, seller = { sellerId: uid, sellerType: "User", collectibleProductId };
  if (!onSale) return send(p, f, "PATCH", url, { isOnSale: false, ...seller });
  const price = posInt(p.price), min = posInt(p.minPrice); if (!price || !min) return wrong("price and minPrice must be positive whole Robux.");
  if (price < min) stop("price_floor", `${price} Robux is below your minPrice of ${min}. Nothing was listed.`);
  const [params, data] = (await Promise.all([ask(`${SALES}/${item}/get-resale-parameters`, f), ask(`${SALES}/${item}/resale-data`, f)])).map(objectOf);
  check(floorGuard(price, params!.priceFloor));
  return send(p, f, "PATCH", url, { price, isOnSale: true, ...seller }, { price, rap: num(data!.recentAveragePrice), priceFloor: params!.priceFloor, feePercent: params!.resalePercentageFee });
};
const collection = (method: "POST" | "DELETE"): Action => (p, f) => {
  const id = posInt(p.id); if (!id || (p.itemType !== "Asset" && p.itemType !== "Bundle")) return wrong("Give itemType (Asset or Bundle) and id.");
  return send(p, f, method, `${INV}/v1/collections/items/${p.itemType}/${id}`);
};

export const inventory: Tools[string] = {
  list: async (p, f) => get(`${INV}/v2/users/${await userOr(p, f)}/inventory/${idOf(p, "assetTypeId")}${page(p)}`, f),
  collectibles: async (p, f) => get(`${INV}/v1/users/${await userOr(p, f)}/assets/collectibles${page(p)}`, f),
  can_view: async (p, f) => get(`${INV}/v1/users/${await userOr(p, f)}/can-view-inventory`, f),
  async resellable_copies(p, f) {
    const item = uuid(p.collectibleItemId) ?? wrong("collectibleItemId must be a UUID."), uid = await me(f);
    const [copies, params] = await Promise.all([get(`${SALES}/${item}/resellable-instances${qs({ ownerType: "User", ownerId: uid, limit: clampLimit(p.limit, 100), cursor: p.cursor })}`, f), ask(`${SALES}/${item}/get-resale-parameters`, f)]);
    return { copies, resaleParameters: params.ok ? params.data : null };
  },
  sell: listing(true), unsell: listing(false),
  delete_item: (p, f) => { const assetId = idOf(p, "assetId"); return send(p, f, "DELETE", `${INV}/v2/inventory/asset/${assetId}`, undefined, { assetId, note: "Removed for good: buy it again to get it back." }); },
  collection_add: collection("POST"), collection_remove: collection("DELETE"),
  cloud_list: () => wrong("cloud_list runs in the local helper with an Open Cloud key."),
};
