// What a Roblox Plus member pays.
// From create.roblox.com/docs/production/monetization/roblox-plus (read 2026-12-15): 10% off for the first two months, 20% from the third;
// nothing above 1,000,000 Robux. Resale is treated as excluded (the owner's brief). The rounding of odd prices is NOT documented: we round down.

export const PLUS_MAX_PRICE = 1_000_000;
export const ASSUMED_PCT = 10;
export const ASSUMED_LABEL = `Plus (${ASSUMED_PCT}% assumed, set your tier in settings)`;

export type TierSetting = "auto" | "off" | "10" | "20";
export type ShowFor = "member" | "always";
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v !== null && typeof v === "object" ? (v as Obj) : null);
const above0 = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

export function plusPrice(price: number, pct: number): number {
  if (!(price >= 0 && Number.isFinite(price)) || !(pct > 0 && pct < 100)) return price;
  return Math.floor((price * (100 - pct)) / 100 + 1e-9); // the 1e-9 is for a percentage like 12.5
}

export type Ineligible = "resale" | "free" | "no-price" | "over-cap";
export type Eligibility = { ok: true } | { ok: false; reason: Ineligible };
export function plusEligibility({ price, resale }: { price: number | null | undefined; resale?: boolean }): Eligibility {
  const no = (reason: Ineligible): Eligibility => ({ ok: false, reason });
  if (typeof price !== "number" || !Number.isFinite(price)) return no("no-price");
  return resale ? no("resale") : price <= 0 ? no("free") : price > PLUS_MAX_PRICE ? no("over-cap") : { ok: true };
}

/** A Plus discount Roblox itself sent. `alreadyApplied`: the price on the page is the discounted one. */
export type Detected = { pct: number; original: number | null; alreadyApplied: boolean };
const believable = (v: unknown): v is number => (above0(v) ?? 99) <= 50;
/** Reads it from an item's details or a pass's product info. A discount whose name doesn't say Plus is a sale, not the Plus tier. */
export function detectPlusDiscount(body: unknown, shown: number): Detected | null {
  const b = obj(body), info = obj(b?.discountInformation);
  const found = (pct: number, base: unknown): Detected => { const original = above0(base); return { pct, original, alreadyApplied: original !== null && shown < original }; };
  for (const d of Array.isArray(info?.discounts) ? info.discounts.map(obj) : []) {
    if (d && /plus|subscri|premium/i.test(`${d.discountCampaign ?? ""} ${d.localizedDiscountAttribution ?? ""}`) && believable(d.robuxDiscountPercentage)) return found(d.robuxDiscountPercentage, info?.originalPrice);
  }
  const pass = Array.isArray(b?.PriceDiscountDetails) ? obj(b.PriceDiscountDetails[0])?.Percent : null;
  return believable(pass) ? found(pass, b?.UserBasePriceInRobux) : null;
}

/** Roblox's profile answer: does this user have Plus? null: it doesn't say. */
export function parsePlusFlag(answer: unknown, userId: number): boolean | null {
  const list = obj(answer)?.profileDetails;
  const row = Array.isArray(list) ? list.map(obj).find((r) => r?.userId === userId) : null;
  return typeof row?.hasRobloxSubscription === "boolean" ? row.hasRobloxSubscription : null;
}

export type Tier = {
  pct: number;
  /** Nobody told us the percentage. */
  assumed: boolean;
  source: "assumed" | "setting" | "roblox";
  /** false only in the "always show" preview. */
  member: boolean;
  label: string;
};
/** Which discount to show, or null for none. The user's own choice wins over what Roblox sent; a non-member only ever sees a preview. */
export function resolveTier(o: { setting: TierSetting; hasPlus: boolean | null; showFor: ShowFor; detected?: Detected | null }): Tier | null {
  const member = o.hasPlus === true;
  if (o.setting === "off" || (!member && o.showFor !== "always")) return null;
  if (o.setting !== "auto") return { pct: Number(o.setting), assumed: false, source: "setting", member, label: `Plus ${o.setting}% (your setting)` };
  if (member && o.detected && believable(o.detected.pct)) return { pct: o.detected.pct, assumed: false, source: "roblox", member, label: `Plus ${o.detected.pct}% (from Roblox)` };
  return { pct: ASSUMED_PCT, assumed: true, source: "assumed", member, label: ASSUMED_LABEL };
}
/** A fixed tier shown to everybody doesn't depend on who has Plus: no request needed. */
export const needsPlusLookup = (setting: TierSetting, showFor: ShowFor): boolean => showFor !== "always" || (setting !== "10" && setting !== "20");

export type Quote = { plus: number; save: number; pct: number; /** Roblox already shows this price discounted. */ applied: boolean };
export function plusQuote(o: { price: number | null | undefined; resale?: boolean; tier: Tier; detected?: Detected | null }): Quote | null {
  if (!plusEligibility(o).ok) return null;
  const price = o.price as number, d = o.detected;
  if (d?.alreadyApplied && d.original !== null) return { plus: price, save: d.original - price, pct: d.pct, applied: true }; // never twice
  const plus = plusPrice(price, o.tier.pct);
  return { plus, save: price - plus, pct: o.tier.pct, applied: false };
}
/** A reseller's price by the English words around it. Only a shortcut that saves a request: other languages are settled by the item's details. */
export const looksResale = (text: string): boolean => /best\s+price|resellers?|resale/i.test(text);
/** The price on the page is a reseller's, by the item's own details: Plus takes nothing off that. `listed`: the price before any discount. */
export function isResale(details: unknown, listed: number): boolean {
  const d = obj(details), marks = Array.isArray(d?.itemRestrictions) ? d.itemRestrictions : [];
  if (marks.includes("Limited") || marks.includes("LimitedUnique")) return true;
  return marks.includes("Collectible") && (d?.price !== listed || d.unitsAvailableForConsumption === 0);
}
