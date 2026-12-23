// The sums and sentences of the line in Roblox's purchase dialog. No page, no request. balance.feature.ts draws them.
import { robux } from "../../../core/format";
import { plusEligibility, plusPrice, type Tier } from "../../trades-money/public";

/** Only an exact amount: "1.2K" is never used to calculate. A space counts only as a thousands sign ("1 234"), a line break or tab never. */
export function parseRobuxText(s: string | null | undefined): number | null {
  const digits = /^(?:\s|R\$|robux)*(\d{1,12}|\d{1,3}(?:(?:,\d{3}){1,3}|(?:[ \u00a0\u202f]\d{3}){1,3}))(?:\s|R\$|robux)*$/i.exec(s ?? "")?.[1];
  return digits ? Number(digits.replace(/\D/g, "")) : null;
}
/** Throws on anything but a balance: such an answer is not kept. */
export function parseCurrency(v: unknown): number {
  const n = (v as { robux?: unknown } | null)?.robux;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) throw new Error("No balance in the answer");
  return Math.floor(n);
}
export const afford = (balance: number, price: number): { after: number; short: number; ok: boolean } => ({ after: balance - price, short: Math.max(0, price - balance), ok: balance >= price });

export type PlusQuote = { plus: number; pct: number; assumed: boolean };
export type Line = { text: string; warn: boolean; plusText: string | null };
export function describePurchase({ balance, price, plus }: { balance: number; price: number; plus?: PlusQuote | null }): Line {
  const full = afford(balance, price), less = plus && plus.plus < price ? afford(balance, plus.plus) : null;
  return {
    text: full.ok ? `Balance after: ${robux(full.after)}` : `Not enough Robux: ${robux(full.short)} short (balance ${robux(balance)})`, warn: !full.ok,
    plusText: plus && less ? `${plus.assumed ? "~" : ""}${robux(plus.plus)} with Plus (${plus.pct}% off), ${less.ok ? `balance after: ${robux(less.after)}` : `still ${robux(less.short)} short`}` : null,
  };
}
export function dialogPlusQuote({ price, tier, resale, alreadyDiscounted }: { price: number; tier: Tier | null; resale: boolean; alreadyDiscounted: boolean }): PlusQuote | null {
  return tier && !alreadyDiscounted && plusEligibility({ price, resale }).ok ? { plus: plusPrice(price, tier.pct), pct: tier.pct, assumed: tier.assumed } : null;
}
/** At the start, as a whole word: every word Roblox's English buttons begin with when they open a purchase. */
export const looksLikeBuyButton = (text: string): boolean => /^\s*(?:buy|get|purchase|redeem|unlock)\b/i.test(text);
