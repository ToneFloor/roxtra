// US dollars next to a Limited's value (limiteds.usd): what that many Robux cost or pay out at fixed rates. Never what the item would sell for.
import { convert, formatMoney, usdRate } from "./fiat";

/** null: off, or no choice of ours. */
const rated = (mode: string) => (mode === "buy" || mode === "devex" ? mode : null);
/** "≈ $75.00", without cents from $1,000 up. "" when it is off or there is no value. */
export function usdText(robux: number | null | undefined, mode: string): string {
  const m = rated(mode), c = robux && m ? convert(robux, m, "USD") : null;
  return !c ? "" : `≈ ${c.value >= 1000 ? formatMoney(Math.round(c.value), "USD").slice(0, -3) : formatMoney(c.value, "USD")}`;
}
export function usdTitle(mode: string): string {
  const m = rated(mode);
  return m ? `What this many Robux ${m === "devex" ? "pay out through DevEx" : "cost to buy"} at $${usdRate(m)} each. Not a sale price.` : "";
}
