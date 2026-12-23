// The questions about an item that more than one part asks. The request layer sends the same question once.
import type { Ctx } from "../../core";
import { statusOf, type Ask } from "./ask";
import { itemKey, manyItems, normalizeBundles, oneItem, type BundleRef, type ItemDetails, type ItemRef } from "./parse.shared";

/** Rejects when Roblox does not answer, or answers with something else than this item. */
export const detailsOf = async (ask: Ask, item: ItemRef, maxAge = 300_000): Promise<ItemDetails> => {
  const d = await ask(`https://catalog.roblox.com/v1/catalog/items/${item.id}/details?itemType=${item.type}`, { parse: oneItem, private: true, maxAge });
  if (d.id !== item.id) throw new Error("another item");
  return d;
};
/** `look` with new details each time the item may have become yours: bought with Roblox's own button (twice: its answer can be behind), or in another tab. */
export const whenBought = (ctx: Ctx, ask: Ask, item: ItemRef, look: (d: ItemDetails) => unknown): void => {
  const run = () => void ctx.again(async () => { await look(await detailsOf(ask, item, 2000)); });
  ctx.on(window, "navigation-update-user-currency", () => { run(); ctx.after(5000, run); });
  ctx.back(60_000, run);
};
/** The same from Roblox's list question, when the question about one item fails: the prices of a Limited are worth a second way. Not when Roblox says "too many". */
export const detailsAnyway = (ask: Ask, item: ItemRef): Promise<ItemDetails> => detailsOf(ask, item).catch(async (e: unknown) => {
  if (statusOf(e) === 429 || (e as Error | null)?.name === "AbortError") throw e;
  const d = (await ask("https://catalog.roblox.com/v1/catalog/items/details", { parse: manyItems, body: { items: [{ itemType: item.type, id: item.id }] }, private: true, maxAge: 120_000 })).get(itemKey(item));
  if (!d) throw e;
  return d;
});
/** The bundles an asset comes in. */
export const bundlesOf = (ask: Ask, id: number): Promise<BundleRef[]> => ask(`https://catalog.roblox.com/v1/assets/${id}/bundles?limit=25&sortOrder=Asc`, { parse: normalizeBundles, maxAge: 600_000 });
/** Creator, dates and sales of an asset. */
export const economyOf = (ask: Ask, id: number): Promise<unknown> => ask(`https://economy.roblox.com/v2/assets/${id}/details`, { parse: (x) => { if (typeof (x as { AssetTypeId?: unknown } | null)?.AssetTypeId !== "number") throw new Error("not an asset"); return x; }, maxAge: 300_000 });

export type Point = { value: number; date: string };
/** `old`: this item is only in the list Roblox stopped updating on January 31, 2025. */
export type Resale = { rap: number | null; prices: Point[]; volumes: Point[]; old: boolean };
export function parseResale(json: unknown): Omit<Resale, "old"> {
  const o = json as { recentAveragePrice?: unknown; priceDataPoints?: unknown; volumeDataPoints?: unknown } | null;
  if (!o || typeof o !== "object") throw new Error("not a sales history");
  const points = (v: unknown): Point[] => (Array.isArray(v) ? v.slice(0, 5000) : []).flatMap((p: Partial<Point> | null) => {
    const at = typeof p?.date === "string" ? Date.parse(p.date) : NaN; // read once: sorting would read each date again and again
    return typeof p?.value === "number" && Number.isFinite(p.value) && p.value >= 0 && !isNaN(at) ? [{ at, p: { value: p.value, date: p.date! } }] : [];
  }).sort((a, b) => a.at - b.at).map((x) => x.p);
  const rap = o.recentAveragePrice;
  return { rap: typeof rap === "number" && rap > 0 ? rap : null, prices: points(o.priceDataPoints), volumes: points(o.volumeDataPoints) };
}
/** Only for a Limited: other items have no resale, and asking would be a wasted request. */
export const resaleOf = async (ask: Ask, id: number, d: ItemDetails): Promise<Resale> => {
  const cid = d.collectibleItemId;
  return { ...await ask(cid ? `https://apis.roblox.com/marketplace-sales/v1/item/${cid}/resale-data` : `https://economy.roblox.com/v1/assets/${id}/resale-data`, { parse: parseResale, maxAge: 600_000 }), old: !cid };
};
