// How a Robux amount is written, in one place.
import { grouped } from "../../../core/whole";

/** "1,234,567" */
export const whole = (n: number): string => grouped(Math.round(n));
/** "1 trade", "1,234 trades" */
export const plural = (n: number, one: string): string => `${whole(n)} ${one}${n === 1 ? "" : "s"}`;
/** "R$ 1,234,567", "-R$ 50" */
export const robux = (n: number): string => `${Math.round(n) < 0 ? "-" : ""}R$ ${whole(Math.abs(n))}`;
const sign = (n: number): string => (n > 0 ? "+" : n < 0 ? "-" : "");
/** "+R$ 1,200 (+12%)", "-R$ 300 (-5%)", "R$ 0 (0%)" */
export const signed = (diff: number, pct: number | null): string =>
  `${sign(diff)}${robux(Math.abs(diff))}${pct === null ? "" : ` (${pct > 0 ? "+" : ""}${Math.round(pct)}%)`}`;

/** For tight places: 999, 1.23K, 12.3K, 123K, 1.23M. Cut, never rounded up: a total must not look bigger than it is. Put the exact
 *  amount in the tooltip. `from`: written in full below this. */
export function short(n: number, from = 1000): string {
  const a = Math.round(Math.abs(n)), s = n < 0 && a ? "-" : "";
  if (a < from) return s + whole(a);
  const [d, u] = a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : [1e3, "K"];
  const v = a / d, keep = v >= 100 ? 1 : v >= 10 ? 10 : 100;
  return s + Math.floor((a * keep) / d) / keep + u;
}
/** A value in a card or a tile: in full below 100,000, "R$ 123K" from there. */
export const brief = (n: number): string => `R$ ${short(n, 100_000)}`;
/** "+8.2%", "-3.0%", "0.0%" */
export const percent = (n: number): string => `${sign(n)}${Math.abs(n).toFixed(1)}%`;
