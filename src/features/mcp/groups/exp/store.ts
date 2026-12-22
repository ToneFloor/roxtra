// roxtra_game_store: passes, products, subscriptions, goods and affiliate links. A new price needs the live one from the chat.
import type { Fetch } from "../../worker/roblox";
import { isObj, type Obj, qs } from "../../worker/value";
import { cursor, single, text, wordId } from "../args";
import { idOf, req, stop, str, type Tools, wrong } from "../kit";
import { AP, atLeastOne, fields, flag, guard, limit, livePrice, lookup, nameId, objectAt, type Plan, price, read, some, upload, write } from "./plan";

const u = (p: Obj): number => idOf(p, "universeId");
const passes = (p: Obj): string => `${AP}/game-passes/v1/universes/${u(p)}/game-passes`, products = (p: Obj): string => `${AP}/developer-products/v2/universes/${u(p)}/developer-products`;
const subs = (p: Obj): string => `${AP}/experience-subscriptions/v1/experiences/${u(p)}/experience-subscriptions`, gifts = (p: Obj): string => `${AP}/developer-products/v1/universes/${u(p)}/gifting-trading`;
const goods = (p: Obj): string => `${AP}/commerce/v1/experiences/${u(p)}/commerce-products`, links = (p: Obj): string => p.groupId === undefined ? `${AP}/affiliate-links/v1/links` : `${AP}/affiliate-links/v1/groups/${idOf(p, "groupId")}/links`;
const list = (base: string, p: Obj): string => `${base}/creator${qs({ pageSize: limit(p), pageToken: cursor(p) })}`;

/** What a pass or a product is made of. The picture goes along as a file. */
function form(p: Obj): Obj {
  if (p.price !== undefined) atLeastOne(price(p, "price"));
  const out: Obj = { ...some(p, ["name", "description", "isForSale", "price", "isManagedPricingEnabled"]), ...(p.file === undefined ? {} : { imageFile: upload(p) }) };
  return Object.keys(out).length ? out : wrong("Give at least one of name, description, price, isForSale, isManagedPricingEnabled or file.");
}
const make = (p: Obj, url: string): Plan => ({ method: "POST", url, form: form({ ...p, name: typeof p.name === "string" ? p.name : wrong("name is required.") }) });
async function change(p: Obj, url: string, f: Fetch): Promise<Plan> {
  const plan: Plan = { method: "PATCH", url, form: form(p) };
  if (p.price === undefined) return plan;
  const d = await objectAt(`${url}/creator`, f), info = d.priceInformation;
  return { ...plan, quote: { newPrice: p.price, ...guard(isObj(info) ? livePrice(info, "defaultPriceInRobux", d.isForSale) : livePrice(d, "priceInformation", d.isForSale), p, "price") } };
}

export const store: Tools[string] = {
  pass_get: read((p) => p.gamePassId === undefined ? list(passes(p), p) : `${passes(p)}/${idOf(p, "gamePassId")}/creator`),
  pass_create: write((p) => make(p, passes(p))),
  pass_update: write((p, f) => change(p, `${passes(p)}/${idOf(p, "gamePassId")}`, f)),
  pass_sales_limit: read((p) => `${AP}/game-passes/v1/game-passes/universes/${u(p)}/sales-limit`),
  /** Takes the pass out of the signed-in account's own inventory. */
  pass_revoke: write((p) => req("POST", `${AP}/game-passes/v1/game-passes/${idOf(p, "gamePassId")}:revokeOwnership`)),
  product_get: read((p) => p.productId === undefined ? list(products(p), p) : `${products(p)}/${idOf(p, "productId")}/creator`),
  product_create: write((p) => p.price === undefined ? wrong("price is required for a developer product.") : make(p, products(p))),
  product_update: write((p, f) => change(p, `${products(p)}/${idOf(p, "productId")}`, f)),
  gifting_get: read(gifts),
  gifting_set: write((p) => req("POST", gifts(p), { hasGiftingTrading: flag(p, "enabled") })),
  subscriptions: read((p) => subs(p) + qs({ ResultsPerPage: limit(p, 50), Cursor: cursor(p) })),
  subscription_get: read((p) => `${subs(p)}/${wordId(p, "subscriptionId")}`),
  subscription_update: write(async (p, f) => {
    const url = `${subs(p)}/${wordId(p, "subscriptionId")}`, body = some(p, ["description", "priceInRobux", "basePriceId"]), plan: Plan = req("PATCH", url, body);
    if (!Object.keys(body).length) wrong("Give description, priceInRobux or basePriceId.");
    if (body.priceInRobux === undefined && body.basePriceId === undefined) return plan;
    if (body.priceInRobux !== undefined) atLeastOne(price(p, "priceInRobux"));
    const live = await objectAt(url, f), want = p.expectedBasePriceId;
    let quote: Obj = body.priceInRobux === undefined ? {} : { newPrice: body.priceInRobux, ...guard(livePrice(live, "priceInRobux"), p, "subscription price") };
    if (body.basePriceId !== undefined) { // a price in real money: the chat names the tier it replaces
      if (want === undefined && p.dryRun !== true) wrong("Pass expectedBasePriceId: the live price tier id (read it with subscription_get or dryRun:true).");
      const tier = str(live.basePriceId) || stop("price_unknown", "Could not read the live price tier. Nothing was changed.");
      if (want !== undefined && tier !== want) stop("price_changed", `The live price tier is ${tier}, not expectedBasePriceId ${String(want)}. Nothing was changed.`, { live: tier });
      quote = { ...quote, newBasePriceId: body.basePriceId, liveBasePriceId: tier };
    }
    return { ...plan, quote };
  }),
  subscription_analytics: lookup((p) => req("POST", `${subs(p)}/analytics`, fields(p, ["metric", "startTime", "endTime", "granularity", "breakdown", "filter", "truncateProductBreakdown"], "query"))),
  subscription_prices: read((p) => `${subs(p)}/prices`),
  commerce: read((p) => goods(p) + qs({ limit: limit(p, 100, 50), cursor: cursor(p) })),
  commerce_status: write((p) => {
    const universeId = u(p), id = idOf(p, "commerceProductId"), newStatus = p.status;
    if (![0, 1, 2, 3, 4, 5].includes(newStatus as number)) wrong("status must be Roblox's status number (0-5).");
    return req("PUT", `${goods(p)}/${id}/status`, { universeId, commerceProductId: { id }, newStatus });
  }),
  shops: read((p) => { single(p, "universeId", "groupId"); const g = p.groupId !== undefined; return `${AP}/shops-api/v1/shops${qs({ "scope.type": g ? "Group" : "Universe", "scope.scopeId": g ? idOf(p, "groupId") : u(p) })}`; }),
  affiliate_links: read((p) => links(p) + qs({ maxPageSize: limit(p), pageToken: cursor(p) })),
  affiliate_create: write((p) => req("POST", links(p), { universeId: u(p), campaignName: text(p, "campaignName", 200, 0), ...some(p, ["launchData", "fallbackType"]) })),
  affiliate_update: write((p) => req("PUT", links(p), { linkId: nameId(p, "linkId"), ...some(p, ["universeId", "launchData", "fallbackType"]) })),
};
