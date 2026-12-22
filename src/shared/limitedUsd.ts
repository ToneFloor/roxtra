// US dollar figures next to limited values (limiteds.usd). Fixed rates from robuxconv.ts, nothing is looked up.
// It is what that many Robux cost to buy (or pay out through DevEx), NOT what the item could be sold for: USD_TITLE says so.
import { loadSettings } from "./settingsCore";
import { convert, formatMoney, RATE_USD } from "./robuxconv";

export type UsdMode = "off" | "buy" | "devex";
export const usdMode = (v: unknown): UsdMode => (v === "buy" || v === "devex" ? v : "off");
export const readUsdMode = async (): Promise<UsdMode> => usdMode((await loadSettings())["limiteds.usd"]);

/** "≈ $75.00", without cents from $1,000 up; "" when off or there is no value. */
export function usdText(robux: number | null | undefined, mode: UsdMode): string {
  if (mode === "off" || !robux || robux < 0) return "";
  const c = convert(robux, mode, "USD");
  if (!c) return "";
  return "≈ " + (c.value >= 1000 ? "$" + Math.round(c.value).toLocaleString("en-US") : formatMoney(c.value, "USD"));
}
export const usdTitle = (mode: UsdMode): string => (mode === "devex"
  ? `What this many Robux pay out through DevEx at $${RATE_USD.devexFallback} each. Not a sale price.`
  : `What this many Robux cost to buy at $${RATE_USD.buy} each. Not a sale price.`);
