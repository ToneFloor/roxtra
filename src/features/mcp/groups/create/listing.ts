// roxtra_listing: what an item costs to sell, putting it on sale, changing the sale, more copies.
import type { Job } from "../../areas";
import type { Fetch } from "../../worker/roblox";
import { byStatus, floorGuard, priceGuard, priorSpend, shared, type Spend, spend } from "../../worker/spend";
import { fail, type Failure, isObj, type Obj, posInt, qs, robux, stable } from "../../worker/value";
import { given, ids, maybeText, oneOf, some, text } from "../args";
import { type Action, ask, askObject, check, get, me, must, num, type Req, req, stop, str, type Tools, transmit, twoStep, wrong } from "../kit";
import { AP, ASSET_TYPE, first, IC, maybeGroup, orError, say, shown, type Target, target, typeId, unreadable, write } from "./shared";
import { MODERATION } from "./upload";

const COL = `${IC}/collectibles`;
/** 1 shop and every game, 2 games only, 3 shop only, 4 shop and the listed places. */
const PLACES: Readonly<Record<string, number>> = { ShopAndAllExperiences: 1, ExperiencesOnly: 2, ShopOnly: 3, ShopAndPlaces: 4 };
const FOREVER = "resellable:true is permanent and ends restocking. Pass resaleForever:true to confirm.";
const cap = (t: Target): Obj => ({ TargetType: t.type, TargetId: t.id });

type Item = { item: Obj; /** Its sale id; null: never published. */ C: string | null };
async function read(t: Target, f: Fetch): Promise<Item> {
  const d = must(await askObject(`${IC}/items?itemType=${t.type}&itemId=${t.id}`, f)).data, item = isObj(d.item) ? d.item : stop("bad_response", "Roblox did not return the item.");
  return { item, C: str(isObj(item.collectibleDetails) ? item.collectibleDetails.collectibleItemId : null) || null };
}
async function published(t: Target, f: Fetch): Promise<{ item: Obj; url: string }> {
  const { item, C } = await read(t, f);
  return C ? { item, url: `${COL}/${encodeURIComponent(C)}` } : stop("not_published", "This item has no collectible listing yet. Publish it first.");
}
const priceOf = (p: Obj): number | undefined => p.price === undefined ? undefined : robux(p.price) ?? wrong("price must be a whole number of Robux.");
function where(p: Obj): Obj {
  const saleLocationType = p.saleLocation === undefined ? 1 : PLACES[oneOf(p, "saleLocation", Object.keys(PLACES))]!, places = p.placeIds === undefined ? [] : ids(p, "placeIds", 50);
  return { saleLocationType, places: saleLocationType === 2 || saleLocationType === 4 ? places : [] };
}
const resale = (p: Obj): number => p.resellable === true ? p.resaleForever === true ? 1 : wrong(FOREVER) : 2;
/** The sale as the quote and the publish both describe it. */
function sale(p: Obj) {
  const limited = p.limited === true;
  return { publishingType: limited ? 1 : 2, isFree: p.isFree === true, quantity: limited ? posInt(p.quantity) ?? wrong("A limited item needs quantity.") : 0, quantityLimitPerUser: limited ? robux(p.limitPerUser) ?? 0 : 0,
    resaleRestriction: resale(p), optOutFromRegionalPricing: p.regionalPricing === false, saleLocationConfiguration: where(p) };
}
const costs = (t: Target, c: ReturnType<typeof sale>, f: Fetch) => Promise.all([
  askObject(`${COL}/price-floor${qs({ ...cap(t), PublishingType: c.publishingType })}`, f),
  askObject(`${COL}/publishing-fees${qs({ TargetType: t.type, TargetID: t.id, Quantity: c.quantity, SaleLocation: c.saleLocationConfiguration.saleLocationType, ResaleRestriction: c.resaleRestriction, IsFree: c.isFree, PublishingType: c.publishingType })}`, f),
]);
/** Who pays Roblox's fee is not said anywhere: only an item that is clearly a person's own is not paid by a community. */
const community = (item: Obj): boolean => item.creatorType !== "User" && item.creatorType !== 1;
const copies = (item: Obj): number | null => isObj(item.collectibleDetails) ? robux(item.collectibleDetails.totalQuantity) : null;
const added = (p: Obj): number => posInt(p.quantity) ?? wrong("quantity (the number of copies to add) is required.");
const restockCosts = (url: string, add: number, f: Fetch) => Promise.all([askObject(`${url}/restock-eligibility`, f), askObject(`${url}/restocking-fees?AdditionalQuantity=${add}`, f)]);

const quote: Action = async (p, f) => {
  const t = target(p), price = priceOf(p), c = sale(p), base = { ...cap(t), PublishingType: c.publishingType };
  const [access, [floor, fee], regional, rates, needs] = await Promise.all([
    askObject(`${COL}/check-item-publish-access${qs(base)}`, f), costs(t, c, f), price === undefined ? null : ask(`${COL}/regional-pricing/preview${qs({ ...base, MinimumPrice: price, PriceOffset: 0 })}`, f),
    ask(`${COL}/commission-rates`, f), t.type === 0 ? ask(`${AP}/marketplace-publishing-requirements-api/v1/requirements?AssetId=${t.id}`, f) : null,
  ]);
  const publishingFee = must(fee).data.publishingFeeInRobux, low = floor.ok ? robux(floor.data.priceFloorInRobux) : null;
  check(unreadable(publishingFee, "publishing fee"));
  return {
    target: t, publishAccess: orError(access), priceFloor: low ?? { error: floor.ok ? "Could not read the price floor." : floor.error }, publishingFee,
    ...(price === undefined ? {} : { price, belowFloor: low === null ? null : price < low }), regionalPrices: regional ? orError(regional) : undefined, commissionRates: orError(rates), requirements: needs ? orError(needs) : undefined,
    expectedFee: publishingFee, note: "The publishing fee is an advance, returned through sale rebates. Pass expectedFee to publish.",
  };
};

const publish: Action = async (p, f) => {
  const t = target(p), price = priceOf(p), c = sale(p), G = maybeGroup(p), code = twoStep(p);
  if (!c.isFree && price === undefined) wrong("price is required (or isFree:true).");
  const uid = await me(f);
  const s = await shared({ since: Date.now(), kind: "publish", target: `${t.type}:${t.id}`, check: `roxtra_listing {"action":"get",${say(t)}} (a collectibleItemId or saleStatus on_sale means it went through) and the Robux balance.` });
  // a listing that was not there before the first try proves that the try went through
  const prior = await priorSpend(s, p, async (job) => {
    const now = await read(t, f);
    return (now.C && now.C !== job.ids?.C) || (now.item.saleStatus === 0 && job.ids?.onSale !== true) ? { status: "published", collectibleItemId: now.C, price: now.item.price } : null;
  });
  if (prior) return prior;
  const [it, [floor, feeRead]] = await Promise.all([read(t, f), costs(t, c, f)]), fee = must(feeRead).data.publishingFeeInRobux;
  check(priceGuard(fee, p.expectedFee, "publishing fee", p.dryRun));
  if (!c.isFree) check(floorGuard(price!, must(floor).data.priceFloorInRobux));
  const name = p.name === undefined ? str(it.item.name) || wrong("name (at most 100) is required.") : text(p, "name", 100), description = maybeText(p, "description", 1000) ?? str(it.item.description);
  const body = {
    targetId: t.id, targetType: t.type, publishingType: c.publishingType, ...(G ? { creatorGroupId: G, publisherUserId: uid } : { creatorUserId: uid }), agreedPublishingFee: fee, quantity: c.quantity,
    quantityLimitPerUser: c.quantityLimitPerUser, resaleRestriction: c.resaleRestriction, priceInRobux: c.isFree ? 0 : price, priceOffset: 0, isFree: c.isFree, optOutFromRegionalPricing: c.optOutFromRegionalPricing,
    saleLocationConfiguration: c.saleLocationConfiguration, name, description, ...given(p, ["onSaleTime", "offSaleTime"], (k) => text(p, k, 40)),
  };
  if (p.dryRun === true) return shown(req("POST", COL, { idempotencyToken: "<set when sent>", ...body }), { quote: { publishingFee: fee, priceFloor: floor.ok ? floor.data.priceFloorInRobux : null } });
  // 200 with 0 is published, 1 failed, 2 still busy. Anything else says nothing.
  const x = await spend({ ...s, community: !!G || community(it.item), quote: fee, ids: { C: it.C, onSale: it.item.saleStatus === 0 } }, p, (idempotencyToken) => transmit(req("POST", COL, { idempotencyToken, ...body }), f, code), (r) => {
    const status = isObj(r.data) ? r.data.status : undefined;
    return !r.ok ? byStatus(r) : status === 0 ? "done" : status === 2 ? "pending" : status === 1 ? fail("publish_failed", "Roblox reported that publishing failed.", { result: r.data }) : "unknown";
  });
  if (!x.ok) return x;
  const next = `roxtra_listing {"action":"get",${say(t)},"expectPrice":${body.priceInRobux}}`;
  return x.pending ? { jobId: x.jobId, status: "in_progress", result: x.r.data, note: "Roblox is still publishing. Do not publish again: check with get.", next } : { jobId: x.jobId, status: "published", result: x.r.data, feePaid: fee, next };
};

const show: Action = async (p, f) => {
  const t = target(p), expect = p.expectPrice === undefined ? undefined : robux(p.expectPrice), pictures = "https://thumbnails.roblox.com/v1";
  const [{ item: i, C }, cat, thumb] = await Promise.all([read(t, f), askObject(`https://catalog.roblox.com/v1/catalog/items/${t.id}/details?itemType=${t.type ? "Bundle" : "Asset"}`, f),
    ask(`${pictures}/${t.type ? "bundles/thumbnails?bundleIds" : "assets?assetIds"}=${t.id}&size=420x420&format=Png`, f)]);
  return {
    target: t, collectibleItemId: C, name: i.name, description: i.description, moderationStatus: MODERATION[i.moderationStatus as number] ?? i.moderationStatus, saleStatus: i.saleStatus === 0 ? "on_sale" : i.saleStatus === 1 ? "off_sale" : i.saleStatus,
    price: i.price, scheduledRelease: i.scheduledRelease, collectibleDetails: i.collectibleDetails, saleLocation: i.saleLocation,
    catalog: cat.ok ? { price: cat.data.price, priceStatus: cat.data.priceStatus, lowestPrice: cat.data.lowestPrice, offSaleDeadline: cat.data.offSaleDeadline } : { error: cat.error }, thumbnail: (thumb.ok && first(thumb.data)?.imageUrl) || null,
    ...(expect === undefined ? {} : { priceMatches: i.price === expect && (!cat.ok || cat.data.price === undefined || cat.data.price === expect) }),
  };
};

const update: Action = async (p, f) => {
  const t = target(p), price = priceOf(p);
  const body = some({
    ...(p.onSale === undefined ? {} : { saleStatus: p.onSale === true ? 0 : 1 }), ...(price === undefined ? {} : { priceInRobux: price, priceOffset: 0 }), ...(p.isFree === undefined ? {} : { isFree: p.isFree === true }),
    ...(p.limitPerUser === undefined ? {} : { quantityLimitPerUser: robux(p.limitPerUser) ?? 0 }), ...(p.resellable === undefined ? {} : { resaleRestriction: resale(p) }),
    ...(p.regionalPricing === undefined ? {} : { optOutFromRegionalPricing: p.regionalPricing === false }), ...(p.saleLocation === undefined ? {} : { saleLocationConfiguration: where(p) }), ...given(p, ["onSaleTime", "offSaleTime"], (k) => text(p, k, 40)),
  }, "Nothing to change: give onSale, price, isFree, limitPerUser, resellable, regionalPricing, saleLocation, onSaleTime or offSaleTime.");
  const { item, url } = await published(t, f);
  if (p.onSale === true || price !== undefined || p.isFree !== undefined) check(priceGuard(item.price, p.expectedPrice, "current price", p.dryRun)); // it sells at a price: the chat must know the live one
  if (price !== undefined && p.isFree !== true) check(floorGuard(price, must(await askObject(`${COL}/price-floor${qs({ ...cap(t), PublishingType: item.collectibleItemType === 1 ? 1 : 2 })}`, f)).data.priceFloorInRobux));
  return write(p, f, req("PATCH", url, body), { current: { price: item.price, saleStatus: item.saleStatus } });
};

const rename: Action = async (p, f) => {
  const t = target(p), name = maybeText(p, "name", 100, 1), description = maybeText(p, "description", 1000);
  if (name === undefined && description === undefined) wrong("Give name and/or description.");
  const it = name === undefined || description === undefined ? (await read(t, f)).item : {}; // Roblox takes both, so the other one is sent as it is
  return write(p, f, req("PATCH", `${COL}/update-item-display-information`, { targetType: t.type, targetId: String(t.id), name: name ?? (str(it.name) || stop("bad_response", "Could not read the item's name. Nothing was changed.")), description: description ?? str(it.description) }));
};

const restockQuote: Action = async (p, f) => {
  const { item, url } = await published(target(p), f), [can, fee] = await restockCosts(url, added(p), f), cost = must(fee).data.restockingFeeInRobux;
  check(unreadable(cost, "restocking fee"));
  return { eligibility: can.ok ? can.data : { error: can.error }, restockingFee: cost, unitFee: must(fee).data.unitRestockingFeeInRobux, currentTotal: copies(item), expectedFee: cost };
};
const restock: Action = async (p, f) => {
  const t = target(p), add = added(p), code = twoStep(p);
  await me(f); // signed in? The record is the item's: another manager's repeat would add the copies twice
  const s = await shared({ since: Date.now(), kind: "restock", target: `${t.type}:${t.id}`, check: `roxtra_listing {"action":"get",${say(t)}} (collectibleDetails.totalQuantity) and the Robux balance.` });
  let open = null as Job | null;
  // a restock sets the total: a live total at or above it proves the first one
  const prior = await priorSpend(s, p, async (job) => {
    open = job;
    const live = copies((await read(t, f)).item), to = robux(job.ids?.to);
    return live !== null && to !== null && live >= to ? { newTotalQuantity: to, currentTotal: live, note: `The earlier restock to ${to} copies went through. Nothing new was sent. Call again to add more.` } : null;
  });
  if (prior) return prior;
  const { item, url } = await published(t, f), total = copies(item), again = open as Job | null;
  if (again) { // force sends the same total again, and only from where the first one started
    const from = robux(again.ids?.from), to = robux(again.ids?.to);
    if (from === null || to === null || total !== from) stop("unknown_outcome", `The copies on sale changed since the open restock to ${to ?? "an unknown total"}. Nothing was sent. Finish that restock on Creator Hub, then call again.`, { jobId: again.id, from, to, currentTotal: total });
    if (add !== to! - from!) wrong(`The open restock adds ${to! - from!} copies (total ${to}). Force can only repeat that one: pass quantity:${to! - from!}.`);
  }
  const [can, feeRead] = await restockCosts(url, add, f), fee = must(feeRead).data.restockingFeeInRobux;
  check(unreadable(fee, "restocking fee"));
  if (can.ok && can.data.isEligible === false) stop("not_eligible", "Roblox says this item cannot be restocked now.", can.data);
  check(priceGuard(fee, p.expectedFee, "restocking fee", p.dryRun));
  if (total === null) return stop("bad_response", "Could not read the item's current total quantity. Nothing was spent.");
  const to = total + add, r = req("POST", `${url}/restock`, { newTotalQuantity: to, agreedRestockingFee: fee });
  if (p.dryRun === true) return shown(r, { quote: { restockingFee: fee, currentTotal: total } });
  const x = await spend({ ...s, community: community(item), quote: fee, ids: { from: total, to } }, p, () => transmit(r, f, code));
  if (!x.ok) return x;
  const now = await read(t, f).then((v) => copies(v.item), () => null);
  return { jobId: x.jobId, ...(now === to ? { newTotalQuantity: now, feePaid: fee } : { agreedTotal: to, agreedFee: fee, note: "Roblox accepted the restock, but the new total does not show yet. Check it with the get action." }), result: x.r.data };
};

/** Every field of a payload, the ones inside too. Roblox reads names without regard to case. */
const fieldsOf = (v: unknown): [string, unknown][] => Array.isArray(v) ? v.flatMap(fieldsOf) : isObj(v) ? Object.entries(v).flatMap(([k, x]) => [[k, x] as [string, unknown], ...fieldsOf(x)]) : [];
const bulk: Action = async (p, f) => {
  const types = Array.isArray(p.assetTypes) ? p.assetTypes.map(typeId) : [], G = maybeGroup(p), code = twoStep(p);
  if (!types.length || types.includes(null)) wrong(`assetTypes must list asset type names (${Object.keys(ASSET_TYPE).slice(0, 12).join(", ")}, …).`);
  const updatePayload = some(p.payload as Obj, "payload (the fields to set on every item) is required."), fields = fieldsOf(updatePayload);
  if (p.resaleForever !== true && fields.some(([k, v]) => /resal|resell/i.test(k) && v !== 2 && v !== false)) wrong("payload turns on resale, which is permanent and ends restocking on every item. Pass resaleForever:true to confirm (resaleRestriction 2 = no resale).");
  // many items have no single live price to compare with, so the chat confirms the exact price it sets
  const prices = fields.filter(([k]) => k.toLowerCase() === "priceinrobux").map(([, v]) => v);
  if (prices.some((v) => robux(v) === null)) wrong("payload.priceInRobux must be a whole number of Robux.");
  if (prices.some((v) => v !== p.expectedPrice) && !(p.dryRun === true && p.expectedPrice === undefined)) wrong("payload sets priceInRobux: pass the same number as expectedPrice to confirm it.");
  const s: Spend = { uid: await me(f), since: Date.now(), kind: "bulk", target: `${G ? `group:${G}` : "own"}:${[...new Set(types as number[])].sort((a, b) => a - b).join(",")}`,
    check: `roxtra_creations {"action":"list"${G ? `,"groupId":${G}` : ""}} and roxtra_listing get on a few of the items (did the fields change?).` };
  let open = null as Job | null;
  const prior = await priorSpend(s, p, async (job) => { open = job; return null; }); if (prior) return prior;
  const make = (idempotencyKey: unknown): Req => req("PATCH", `${COL}/bulk-update`, { idempotencyKey, ...(G ? { groupId: G } : {}), updateTargets: { assetType: types }, updatePayload });
  if (p.dryRun === true) return shown(make("<set when sent>"));
  // one key belongs to one payload: other fields under the old key could be taken for the old call
  const payload = stable(updatePayload), had = (open as Job | null)?.ids, key = had?.payload === payload ? had.key : crypto.randomUUID();
  const x = await spend({ ...s, ids: { payload, key } }, p, () => transmit(make(key), f, code));
  return x.ok ? { jobId: x.jobId, result: x.r.data } : x;
};

export const listing: Tools[string] = {
  quote, publish, get: show, update, rename, restock_quote: restockQuote, restock, bulk_update: bulk,
  unschedule: async (p, f) => write(p, f, req("DELETE", `${(await published(target(p), f)).url}/sale-schedule`)),
  delist_permanently: (p, f) => { const t = target(p); return write(p, f, req("POST", `${IC}/delist-item${qs(cap(t))}`), { warning: "Permanent: the item can never be sold again." }); },
};
