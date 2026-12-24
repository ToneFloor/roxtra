/** Our made-up trades ({ id, status, offers: [{ user, robux, userAssets, bundles }] }) as Roblox's v2/trades/<id> gives one: the shape is from its public
 *  description, `id` of a thing is its copy, `assetId` what it is a copy of. */
const items = (itemType, list = []) => list.map((i) => ({ collectibleItemInstanceId: String(i.id), itemTarget: { itemType, targetId: String(i.assetId) }, itemName: i.name, serialNumber: i.serialNumber ?? null, originalPrice: 100, recentAveragePrice: i.recentAveragePrice ?? null, assetStock: null, isOnHold: false }));
const offer = (o) => ({ user: o.user, robux: o.robux, items: [...items("Asset", o.userAssets), ...items("Bundle", o.bundles)] });
export const v2 = (t) => ({ tradeId: t.id, status: t.status ?? "Open", participantAOffer: offer(t.offers[0]), participantBOffer: offer(t.offers[1]) });
