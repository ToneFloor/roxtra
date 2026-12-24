// The amounts in the confirm window, and the word on a card's button. Computes only.
import { robux } from "../../../core/format";

export type Summary = { price: string; balance: string; /** null: the balance is too small, by `short`. */ after: string | null; short: number; plus: string | null };

/** `after` and `short` count the full price: nobody knows before the purchase whether Roblox applies the Plus price. */
export function summary({ price, balance, plus }: { price: number; balance: number; plus?: { plus: number; pct: number; /** The Plus level is a guess. */ assumed: boolean } | null }): Summary {
  const left = balance - price;
  return {
    price: price === 0 ? "Free" : robux(price), balance: robux(balance), after: left < 0 ? null : robux(left), short: left < 0 ? -left : 0,
    plus: plus && plus.plus < price ? `${plus.assumed ? "~" : ""}${robux(plus.plus)} with Plus (${plus.pct}% off), if Roblox gives you that price at checkout` : null,
  };
}

/** A first guess from the texts on Roblox's card, English only; the check after the press decides. null: no button. */
export function cardLabel(priceText: string | null | undefined, limitedIcon: boolean): "Buy" | "Get" | "View" | null {
  const t = (priceText ?? "").replace(/\s+/g, "").toLowerCase();
  if (limitedIcon) return "View";
  return t === "free" ? "Get" : /offsale|notforsale|unavailable/.test(t) ? null : "Buy";
}
