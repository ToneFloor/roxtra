// Sales of the items somebody offers, for the risk score. Asks the endpoint that is still updated: 0.8.0 read one that stopped in January 2025.
// Its id for an item is in the item's catalog details.
import { item } from "../../../core/lookups";
import { ApiError, read, type Life } from "../net";
import type { Point } from "../money/market";
import { assessTrade, calculateItemRisk, type ItemRisk, type TradeRisk } from "./risk";
import { isProjected, myId, sidesOf, type TradeDetail, type View } from "./store.shared";

type Obj = Record<string, unknown>;
const points = (v: unknown): Point[] => (Array.isArray(v) ? v.slice(0, 5000) : []).filter((p: Point | null): p is Point => typeof p?.value === "number" && Number.isFinite(p.value) && typeof p.date === "string");
const above0 = (v: unknown): number | null => (typeof v === "number" && v > 0 ? v : null);
export function parseSales(raw: unknown): { rap: number | null; prices: Point[]; volumes: Point[] } {
  const o = raw as Obj | null;
  if (!o || !Array.isArray(o.priceDataPoints)) throw new Error("Not a sales history");
  return { rap: above0(o.recentAveragePrice), prices: points(o.priceDataPoints), volumes: points(o.volumeDataPoints) };
}

/** null: Roblox has no sales for it. Missing: not asked, or the request failed. */
const scores = new Map<number, ItemRisk | null>();
const received = (d: TradeDetail): number[] => (sidesOf(d, myId())?.theirs.userAssets ?? []).filter((a) => (a.recentAveragePrice ?? 0) > 0).map((a) => a.assetId);
async function salesOf(life: Life, id: number): Promise<ReturnType<typeof parseSales> & { best: number | null } | null> {
  const d = await item(life, `Asset:${id}`), cid = d?.["collectibleItemId"];
  if (typeof cid !== "string" || !/^[\w-]{8,64}$/.test(cid)) return null;
  try {
    return { ...await read(life, `https://apis.roblox.com/marketplace-sales/v1/item/${cid}/resale-data`, { parse: parseSales, maxAge: 600_000, keep: true }), best: above0(d?.["lowestResalePrice"]) };
  } catch (e) {
    if (!(e instanceof ApiError && (e.status === 400 || e.status === 404))) throw e; // not an answer about the item: ask again later
    return null;
  }
}
export const rapOf = async (life: Life, id: number): Promise<number | null> => (await salesOf(life, id))?.rap ?? null;
async function score(view: View, id: number): Promise<void> {
  const s = await salesOf(view, id);
  scores.set(id, s && calculateItemRisk(s.prices, { rap: s.rap, bestPrice: s.best }, s.volumes));
}
/** The trade's risk, or null when it can't be told now. Throws when Roblox limits us or doesn't answer: then nothing is shown as scored. */
export async function riskOf(view: View, d: TradeDetail): Promise<TradeRisk | null> {
  await Promise.all([...new Set(received(d))].filter((id) => !scores.has(id)).map((id) => score(view, id)));
  return assessTrade(d, myId(), scores, { projected: isProjected });
}
