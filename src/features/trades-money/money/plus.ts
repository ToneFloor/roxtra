// What Roblox Plus does to a price.
// From create.roblox.com/docs/production/monetization/roblox-plus (read 2026-12-15): 10% off for the first two months, 20% from the third; nothing
// above 1,000,000 Robux. Roblox's own "Get 10% off with Plus" also leaves out prices below 10 (its page script, 2026-12-20). Resale is treated as
// excluded (the owner's brief). The rounding of odd prices is NOT documented: we round down.

const FROM = 10, UP_TO = 1_000_000;

export type TierSetting = "auto" | "off" | "10" | "20";
export type ShowFor = "member" | "always";
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v !== null && typeof v === "object" ? (v as Obj) : null);
const above0 = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

export type Tier = {
  /** What Plus would take off for someone without it. */
  pct: number;
  /** Nobody chose the percentage. */
  assumed: boolean;
  member: boolean;
  label: string;
};
/** Which discount to show, or null for none. */
export function resolveTier(o: { setting: TierSetting; hasPlus: boolean | null; showFor: ShowFor }): Tier | null {
  const member = o.hasPlus === true, assumed = o.setting === "auto", pct = assumed ? 10 : Number(o.setting);
  if (o.setting === "off" || (!member && o.showFor !== "always")) return null;
  return { pct, assumed, member, label: `${pct}% off, ${assumed ? "as in the first two months of Plus" : "your setting"}` };
}

export type Given = { pct: number; save: number };
/** The Plus discount that is in the price on the page already, by the item's details. One whose name doesn't say Plus is a sale. */
export function givenDiscount(details: unknown, shown: number): Given | null {
  const info = obj(obj(details)?.discountInformation), before = above0(info?.originalPrice);
  if (!before || shown >= before) return null;
  for (const d of Array.isArray(info?.discounts) ? info.discounts.map(obj) : []) {
    const pct = above0(d?.robuxDiscountPercentage);
    if (pct && pct <= 50 && /plus|subscri|premium/i.test(`${d?.discountCampaign ?? ""} ${d?.localizedDiscountAttribution ?? ""}`)) return { pct, save: above0(d?.robuxDiscountAmount) ?? before - shown };
  }
  return null;
}

export type Quote = { plus: number; save: number; pct: number; /** Roblox already shows this price discounted. */ applied: boolean };
export function plusQuote({ price, resale, tier, given }: { price: number | null | undefined; resale?: boolean; tier: Tier; given?: Given | null }): Quote | null {
  if (typeof price !== "number" || !(price > 0) || resale) return null;
  if (given) return { plus: price, save: given.save, pct: given.pct, applied: true };
  // what Roblox shows and sends a member is the price with Plus already: cards, item details, bundles, passes (seen signed in, 2026-12-23)
  if (tier.member || price < FROM || price > UP_TO) return null;
  const plus = Math.floor((price * (100 - tier.pct)) / 100);
  return { plus, save: price - plus, pct: tier.pct, applied: false };
}

/** A reseller's price by the English words around it. Only a shortcut that saves a request: other languages are settled by the item's details. */
export const looksResale = (text: string): boolean => /best\s+price|resellers?|resale/i.test(text);
/** The price on the page is a reseller's, by the item's own details: Plus takes nothing off that. `shown`: the page's price, which is the details' own while the maker sells it. */
export function isResale(details: unknown, shown: number): boolean {
  const d = obj(details), marks = Array.isArray(d?.itemRestrictions) ? d.itemRestrictions : [];
  if (marks.includes("Limited") || marks.includes("LimitedUnique")) return true;
  return marks.includes("Collectible") && (d?.price !== shown || d.unitsAvailableForConsumption === 0);
}
