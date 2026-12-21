// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant ("Balance After Purchase").
// Adapted from RoValra (GPL-3.0) content/features/catalog/purchasePrompt.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// The line under the price in Roblox's own purchase dialog. Pure.
import { plusEligibility, plusPrice, type Tier } from "../../trades-money/public.shared";
import { robux } from "./words";

/** An exact amount: "1,234", "R$ 12", "50". "1.2K" and "Free" give null: a shortened number can't be used to calculate. */
export function parseRobuxText(s: string | null | undefined): number | null {
  const t = (s ?? "").replace(/R\$|Robux/gi, "").replace(/\s/g, "");
  return /^(\d{1,3}(,\d{3})+|\d{1,12})$/.test(t) ? Number(t.replace(/,/g, "")) : null;
}
/** Roblox's `{ robux }`. */
export function parseCurrency(v: unknown): number | null {
  const n = (v as { robux?: unknown } | null)?.robux;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}
export function afford(balance: number, price: number): { after: number; short: number; ok: boolean } {
  const after = balance - price;
  return { after, short: after < 0 ? -after : 0, ok: after >= 0 };
}

export type PlusQuote = { plus: number; pct: number; assumed: boolean };
export type Line = { text: string; warn: boolean; plusText: string | null };
export function describePurchase({ balance, price, plus: p }: { balance: number; price: number; plus?: PlusQuote | null }): Line {
  const a = afford(balance, price), pa = p && p.plus < price ? afford(balance, p.plus) : null;
  return {
    text: a.ok ? `Balance after: ${robux(a.after)}` : `Not enough Robux: ${robux(a.short)} short (balance ${robux(balance)})`, warn: !a.ok,
    plusText: p && pa ? `With Plus: ${p.assumed ? "~" : ""}${robux(p.plus)} (${p.pct}% off), ${pa.ok ? `balance after: ${robux(pa.after)}` : `still ${robux(pa.short)} short`}` : null,
  };
}
/** null when Plus does not apply. `alreadyDiscounted`: Roblox's dialog shows the Plus price itself. */
export function dialogPlusQuote(o: { price: number; tier: Tier | null; resale: boolean; alreadyDiscounted: boolean }): PlusQuote | null {
  if (!o.tier || o.alreadyDiscounted || !plusEligibility(o).ok) return null;
  const plus = plusPrice(o.price, o.tier.pct);
  return plus < o.price ? { plus, pct: o.tier.pct, assumed: o.tier.assumed } : null;
}
/** Does a button with this text open a purchase dialog? */
export const looksLikeBuyButton = (text: string): boolean => /^\s*(buy|get|purchase|redeem|unlock|buy now|get now)\b/i.test(text);
