// Roblox Plus price maths. Pure functions only (unit tested in test/unit/plus.test.mjs).
//
// Facts used (create.roblox.com/docs/production/monetization/roblox-plus, fetched 2026-12-15):
//  - 10% off for the first two months, 20% from the third month (resubscribing resets to 10%).
//  - Excluded: items priced above 1,000,000 Robux, marketplace publishing fees, ad credits, group fees.
//  - Example in the doc: a 100 Robux item costs a 10% subscriber 90 and a 20% subscriber 80.
// The doc does NOT state a rounding rule for prices that do not divide evenly, and does not list resale
// as an exclusion (the owner's brief says resold items are excluded, so they are treated as ineligible here).
// UNVERIFIED: ROUNDING. We floor the discounted price (the subscriber is never promised more than they pay).
// If Roblox rounds up or to nearest, the shown with-Plus price can be 1 Robux too low. The one-line change
// is in `plusPrice`, and test/unit/plus.test.mjs has guards that fail if the rule is changed by accident.

export const PLUS_MAX_PRICE = 1_000_000;
export const ASSUMED_PCT = 10;

export type TierSetting = "auto" | "off" | "10" | "20";
export type ShowFor = "member" | "always";

/** Price after a `pct` percent discount. UNVERIFIED rounding: floor. Invalid inputs return the price unchanged. */
export function plusPrice(price: number, pct: number): number {
  if (!Number.isFinite(price) || price < 0) return price;
  if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) return price;
  // price * (100 - pct) is an integer for integer prices and pct, so the division is exact when it divides evenly.
  // The epsilon only guards fractional percentages (e.g. 12.5) against float error such as 0.1*3.
  return Math.floor((price * (100 - pct)) / 100 + 1e-9);
}

export type Ineligible = "resale" | "free" | "no-price" | "over-cap";
export type Eligibility = { ok: true } | { ok: false; reason: Ineligible };

/** Whether Plus applies to this price at all. Resale (limiteds bought from resellers) and prices above 1,000,000 are excluded. */
export function plusEligibility(input: { price: number | null | undefined; resale?: boolean }): Eligibility {
  const p = input.price;
  if (typeof p !== "number" || !Number.isFinite(p)) return { ok: false, reason: "no-price" };
  if (input.resale) return { ok: false, reason: "resale" };
  if (p <= 0) return { ok: false, reason: "free" };
  if (p > PLUS_MAX_PRICE) return { ok: false, reason: "over-cap" };
  return { ok: true };
}

// ── discount data Roblox may send to a Plus viewer ──────────────────────────
export type Detected = {
  pct: number;
  /** Price before the discount, when Roblox says it. */
  original: number | null;
  /** True when the displayed price is already below `original`, i.e. Roblox shows the discounted price. */
  alreadyApplied: boolean;
};

const PLUS_RE = /plus|subscri|premium/i;
const okPct = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 50;

/**
 * Read a Plus discount out of an item-details body (`discountInformation`, schema from RoGold:
 * originalPrice, totalDiscountPercentage, discounts[{robuxDiscountPercentage, discountCampaign,
 * localizedDiscountAttribution}]) or a game-pass product-info body (`PriceDiscountDetails[{Percent, AmountInRobux}]`).
 * UNVERIFIED against a real Plus viewer. In `discountInformation` only entries whose campaign or attribution
 * names Plus/subscription are trusted, so a sale campaign is never mistaken for the Plus tier.
 */
export function detectPlusDiscount(body: unknown, displayedPrice: number): Detected | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const di = b.discountInformation as Record<string, unknown> | null | undefined;
  if (di && typeof di === "object" && Array.isArray(di.discounts)) {
    for (const d of di.discounts as Record<string, unknown>[]) {
      if (!d || typeof d !== "object") continue;
      const tag = `${d.discountCampaign ?? ""} ${d.localizedDiscountAttribution ?? ""}`;
      if (!PLUS_RE.test(tag) || !okPct(d.robuxDiscountPercentage)) continue;
      const original = typeof di.originalPrice === "number" && di.originalPrice > 0 ? di.originalPrice : null;
      return { pct: d.robuxDiscountPercentage, original, alreadyApplied: original !== null && displayedPrice < original };
    }
  }
  const pd = b.PriceDiscountDetails;
  if (Array.isArray(pd)) {
    const first = pd[0] as Record<string, unknown> | undefined;
    if (first && okPct(first.Percent)) {
      const base = typeof b.UserBasePriceInRobux === "number" && b.UserBasePriceInRobux > 0 ? b.UserBasePriceInRobux : null;
      return { pct: first.Percent, original: base, alreadyApplied: base !== null && displayedPrice < base };
    }
  }
  return null;
}

// ── the viewer's flag ───────────────────────────────────────────────────────
/** `POST user-profile-api/v1/user/profiles/get-profiles` body -> hasRobloxSubscription (true/false), or null if absent. */
export function parsePlusFlag(resp: unknown, userId: number): boolean | null {
  const list = (resp as { profileDetails?: unknown } | null)?.profileDetails;
  if (!Array.isArray(list)) return null;
  const row = (list.find((r) => (r as { userId?: unknown })?.userId === userId) ?? list[0]) as Record<string, unknown> | undefined;
  return typeof row?.hasRobloxSubscription === "boolean" ? row.hasRobloxSubscription : null;
}

// ── tier resolution ─────────────────────────────────────────────────────────
export type Tier = {
  pct: number;
  /** The percentage is a guess (Auto without a Roblox-provided discount). */
  assumed: boolean;
  source: "assumed" | "setting" | "roblox";
  /** The viewer has Plus. False only in "always show" preview mode. */
  member: boolean;
  label: string;
};

export const ASSUMED_LABEL = `Plus (${ASSUMED_PCT}% assumed, set your tier in settings)`;

/**
 * Decide whether to show a with-Plus price and at what percentage.
 *  - setting "off": never.
 *  - hasPlus true: use the manual 10/20, or (Auto) the percentage Roblox returned, else assume 10%.
 *  - hasPlus false/unknown: nothing, unless showFor is "always" (a preview: manual tier if set, else the assumed 10%).
 */
export function resolveTier(o: { setting: TierSetting; hasPlus: boolean | null; showFor: ShowFor; detected?: Detected | null }): Tier | null {
  if (o.setting === "off") return null;
  const member = o.hasPlus === true;
  if (!member && o.showFor !== "always") return null;
  if (o.setting === "10" || o.setting === "20") {
    const pct = Number(o.setting);
    return { pct, assumed: false, source: "setting", member, label: `Plus ${pct}% (your setting)` };
  }
  if (member && o.detected && okPct(o.detected.pct)) {
    return { pct: o.detected.pct, assumed: false, source: "roblox", member, label: `Plus ${o.detected.pct}% (from Roblox)` };
  }
  return { pct: ASSUMED_PCT, assumed: true, source: "assumed", member, label: ASSUMED_LABEL };
}

/** Does the answer depend on whether the viewer has Plus? Not when a manual tier (10 or 20) is set and "always" is chosen: the line then shows for everyone
 *  at that tier, so the subscription lookup (which can be a live request) is not worth waiting for. */
export const needsPlusLookup = (setting: TierSetting, showFor: ShowFor): boolean => !(showFor === "always" && (setting === "10" || setting === "20"));

export type Quote = { plus: number; save: number; pct: number; /** Roblox already shows this price discounted. */ applied: boolean };

/** With-Plus price and savings for one displayed price, or null when Plus does not apply. */
export function plusQuote(o: { price: number | null | undefined; resale?: boolean; tier: Tier; detected?: Detected | null }): Quote | null {
  const e = plusEligibility({ price: o.price, resale: o.resale });
  if (!e.ok) return null;
  const price = o.price as number;
  // If Roblox already shows the discounted price, do not discount it a second time.
  if (o.detected?.alreadyApplied && o.detected.original !== null) {
    return { plus: price, save: o.detected.original - price, pct: o.detected.pct, applied: true };
  }
  const plus = plusPrice(price, o.tier.pct);
  return { plus, save: price - plus, pct: o.tier.pct, applied: false };
}

/** Does the price block's text describe a reseller price (Limited items show "Best Price ... See More Resellers")? */
export function looksResale(blockText: string): boolean {
  return /best\s+price|resellers?|resale/i.test(blockText);
}
