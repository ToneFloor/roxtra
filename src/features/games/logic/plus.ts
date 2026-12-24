// The price with Roblox Plus for one pass or product.
import { plusQuote, type Quote, type Tier } from "../../trades-money/public";
import type { StoreItem } from "./items";

/** null: Plus does not apply (off sale, owned, free, too expensive, no tier). A price Roblox already cut is never cut twice. */
export function plusFor(i: StoreItem, tier: Tier | null): Quote | null {
  if (!tier || !i.forSale || i.price === null || i.owned) return null; // an owned pass is never bought again
  return plusQuote({ price: i.price, tier, given: i.base !== null && i.price < i.base ? { pct: i.discountPct ?? tier.pct, save: i.base - i.price } : null });
}
