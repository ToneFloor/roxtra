// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-87.js.
// The numbers and words of a purchase. Pure.
export const robux = (n: number): string => `R$ ${Math.round(n).toLocaleString("en-US")}`;

export type Summary = { price: string; balance: string; after: string | null; short: number; plus: string | null };
/** What the confirm shows. `plus`: a quote, null when Plus does not apply. */
export function summary(o: { price: number; balance: number; plus?: { plus: number; pct: number; assumed: boolean } | null }): Summary {
  const after = o.balance - o.price, p = o.plus && o.plus.plus < o.price ? o.plus : null;
  return {
    price: o.price === 0 ? "Free" : robux(o.price), balance: robux(o.balance), after: after >= 0 ? robux(after) : null, short: after < 0 ? -after : 0,
    plus: p ? `${p.assumed ? "~" : ""}${robux(p.plus)} with Plus (${p.pct}% off) if Roblox applies it at checkout` : null,
  };
}

/** The card button's word before any lookup, from the card's own price text and its Limited icon. null: no button. */
export function cardLabel(priceText: string | null | undefined, limitedIcon: boolean): "Buy" | "Get" | "View" | null {
  if (limitedIcon) return "View";
  const t = (priceText ?? "").trim();
  if (/^free$/i.test(t)) return "Get";
  return /off\s*sale|not\s*for\s*sale|unavailable/i.test(t) ? null : "Buy";
}
